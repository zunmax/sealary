//! What an AI agent may spend for its owner on a confidential token, as the owner's *spender*. The token holds the agent to
//! the total, whose amount this contract cannot see. The contract enforces who may be paid, until when, and that nobody
//! is paid twice for the same reference. Only the owner sets, changes and ends the budget.
#![no_std]

use soroban_sdk::{
    contract, contractclient, contracterror, contractevent, contractimpl, contracttype, panic_with_error, Address, Bytes,
    BytesN, Env, Error, Map, Val, Vec,
};

/// The subset of the confidential token's interface this contract calls.
#[contractclient(name = "ConfidentialTokenClient")]
pub trait ConfidentialTokenInterface {
    fn register(e: Env, account: Address, auditor_id: u32, data: Bytes);
    fn set_spender(e: Env, account: Address, spender: Address, live_until_ledger: u32, data: Bytes);
    fn confidential_transfer_from(e: Env, spender: Address, from: Address, to: Address, data: Bytes);
    fn revoke_spender(e: Env, account: Address, spender: Address);
    /// Fails with [`DELEGATION_NOT_FOUND`] when there is none; an expired one is returned until it is revoked.
    fn get_spender_delegation(e: Env, account: Address, spender: Address) -> Val;
}

/// The token's `DelegationNotFound` error code.
const DELEGATION_NOT_FOUND: u32 = 3504;

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum BudgetError {
    /// The owner did not choose this address.
    NotAPayee = 1,
    /// A payment with this reference was already made.
    AlreadyPaid = 2,
    NoBudget = 3,
    Expired = 4,
    NoPayees = 5,
    TooManyPayees = 6,
    DuplicatePayee = 7,
    InvalidExpiry = 8,
    NoPayments = 9,
}

/// The budget in force. How much of it is left is known only to the token, encrypted.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Budget {
    /// The only addresses the agent can pay.
    pub payees: Vec<Address>,
    /// Unix seconds; payments are accepted until then.
    pub expires_at: u64,
    /// Encrypted for the agent and the owner, such as the payees' names.
    pub note: Bytes,
}

/// One payment, as the agent sends it.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Payment {
    pub payee: Address,
    /// The SpenderTransfer proof.
    pub data: Bytes,
    /// A keyed hash of the payee and what the payment is for, such as an invoice number.
    pub reference: BytesN<32>,
    /// Encrypted for the agent and the owner.
    pub note: Bytes,
}

/// A payment that was made.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Receipt {
    pub payee: Address,
    /// Unix seconds.
    pub paid_at: u64,
    pub note: Bytes,
}

#[contracttype]
enum DataKey {
    Owner,
    Agent,
    Token,
    ReceiptCount,
    /// The [`Budget`] in force, if any.
    Budget,
    /// In temporary storage, which costs half the rent and is deleted when its time is over.
    Receipt(u32),
    /// Marks a reference that was paid. It is never extended, because a persistent entry that ran out is archived and
    /// still counts as present.
    Reference(BytesN<32>),
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct BudgetSet {
    pub payees: u32,
    pub expires_at: u64,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct BudgetPaid {
    #[topic]
    pub payee: Address,
    pub receipt: u32,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct BudgetEnded {}

/// Bounds the payee list so it fits comfortably in one ledger entry.
pub const MAX_PAYEES: u32 = 200;

const DAY_IN_LEDGERS: u32 = 17280;
const RECEIPT_LIFETIME: u32 = 90 * DAY_IN_LEDGERS;
/// Stellar closes a ledger about every 5 seconds; used to turn an expiry into a storage lifetime.
const LEDGER_SECONDS: u64 = 5;
/// How long storage and the token's allowance outlive the expiry, which this contract checks itself to the second.
const GRACE_LEDGERS: u32 = 7 * DAY_IN_LEDGERS;

#[contract]
pub struct AgentBudget;

#[contractimpl]
impl AgentBudget {
    /// Registers this contract as a confidential account on the token, so it can be named as a spender. `agent` is the
    /// address that signs the agent's payments, and `register_data` the register proof built with this contract's own
    /// spending key, which the agent holds.
    pub fn __constructor(e: &Env, owner: Address, agent: Address, token: Address, auditor_id: u32, register_data: Bytes) {
        e.storage().instance().set(&DataKey::Owner, &owner);
        e.storage().instance().set(&DataKey::Agent, &agent);
        e.storage().instance().set(&DataKey::Token, &token);
        ConfidentialTokenClient::new(e, &token).register(&e.current_contract_address(), &auditor_id, &register_data);
    }

    /// Sets the budget, replacing the one in force. `escrow` is the SetSpender proof that moves the new total to this
    /// contract's allowance, made as if what is left of the old one were back in the owner's balance.
    pub fn set(e: &Env, payees: Vec<Address>, expires_at: u64, escrow: Bytes, note: Bytes) {
        let owner = owner(e);
        owner.require_auth();
        let now = e.ledger().timestamp();
        // Storage must outlive the budget, or the payee list could disappear while the agent can still pay.
        let longest = e.storage().max_ttl().saturating_sub(GRACE_LEDGERS) as u64 * LEDGER_SECONDS;
        if expires_at <= now || expires_at - now > longest {
            panic_with_error!(e, BudgetError::InvalidExpiry);
        }
        if payees.is_empty() {
            panic_with_error!(e, BudgetError::NoPayees);
        }
        if payees.len() > MAX_PAYEES {
            panic_with_error!(e, BudgetError::TooManyPayees);
        }
        let mut seen: Map<Address, ()> = Map::new(e);
        for payee in payees.iter() {
            if seen.contains_key(payee.clone()) {
                panic_with_error!(e, BudgetError::DuplicatePayee);
            }
            seen.set(payee, ());
        }
        return_allowance(e, &owner);
        let count = payees.len();
        let lifetime = ((expires_at - now) / LEDGER_SECONDS) as u32 + GRACE_LEDGERS;
        e.storage().persistent().set(&DataKey::Budget, &Budget { payees, expires_at, note });
        e.storage().persistent().extend_ttl(&DataKey::Budget, lifetime, lifetime);
        // The app looks for the owner's newest budget contract, so one whose budget has ended must stay findable. This
        // leaves out the code, whose rent is far higher.
        let longest = e.storage().max_ttl();
        e.deployer().extend_ttl_for_contract_instance(e.current_contract_address(), longest, longest);
        let live_until = e.ledger().sequence() + lifetime;
        token(e).set_spender(&owner, &e.current_contract_address(), &live_until, &escrow);
        BudgetSet { payees: count, expires_at }.publish(e);
    }

    /// Pays people out of the budget, in the order given, all or none. Each `data` is a SpenderTransfer proof built with
    /// this contract's spending key against the allowance the payment before it leaves.
    pub fn pay(e: &Env, payments: Vec<Payment>) {
        agent(e).require_auth();
        if payments.is_empty() {
            panic_with_error!(e, BudgetError::NoPayments);
        }
        let Some(budget) = Self::budget(e) else { panic_with_error!(e, BudgetError::NoBudget) };
        let now = e.ledger().timestamp();
        if now > budget.expires_at {
            panic_with_error!(e, BudgetError::Expired);
        }
        let (owner, token, me) = (owner(e), token(e), e.current_contract_address());
        let mut receipt = Self::receipt_count(e);
        for Payment { payee, data, reference, note } in payments.iter() {
            if !budget.payees.contains(&payee) {
                panic_with_error!(e, BudgetError::NotAPayee);
            }
            let paid = DataKey::Reference(reference);
            if e.storage().persistent().has(&paid) {
                panic_with_error!(e, BudgetError::AlreadyPaid);
            }
            e.storage().persistent().set(&paid, &());
            let key = DataKey::Receipt(receipt);
            e.storage().temporary().set(&key, &Receipt { payee: payee.clone(), paid_at: now, note });
            e.storage().temporary().extend_ttl(&key, RECEIPT_LIFETIME, RECEIPT_LIFETIME);
            BudgetPaid { payee: payee.clone(), receipt }.publish(e);
            receipt += 1;
            e.storage().instance().set(&DataKey::ReceiptCount, &receipt);
            token.confidential_transfer_from(&me, &owner, &payee, &data);
        }
    }

    /// Ends the budget and returns what is left of it to the owner's balance.
    pub fn end(e: &Env) {
        let owner = owner(e);
        owner.require_auth();
        return_allowance(e, &owner);
        e.storage().persistent().remove(&DataKey::Budget);
        BudgetEnded {}.publish(e);
    }

    // ---------- reads ----------

    pub fn owner(e: &Env) -> Address {
        owner(e)
    }

    pub fn agent(e: &Env) -> Address {
        agent(e)
    }

    pub fn token(e: &Env) -> Address {
        token(e).address
    }

    /// The budget in force, also after it expired; `None` before the first one and once it has ended.
    pub fn budget(e: &Env) -> Option<Budget> {
        e.storage().persistent().get(&DataKey::Budget)
    }

    /// How many payments were made, over all budgets.
    pub fn receipt_count(e: &Env) -> u32 {
        e.storage().instance().get(&DataKey::ReceiptCount).unwrap_or(0)
    }
}

fn owner(e: &Env) -> Address {
    e.storage().instance().get(&DataKey::Owner).expect("set in constructor")
}

fn agent(e: &Env) -> Address {
    e.storage().instance().get(&DataKey::Agent).expect("set in constructor")
}

fn token(e: &Env) -> ConfidentialTokenClient<'_> {
    let id: Address = e.storage().instance().get(&DataKey::Token).expect("set in constructor");
    ConfidentialTokenClient::new(e, &id)
}

/// Moves what is left of this contract's allowance back to `owner`, when there is one.
fn return_allowance(e: &Env, owner: &Address) {
    let token = token(e);
    let me = e.current_contract_address();
    // Not `is_spender`: that is false once the allowance expires, while the token still holds its money.
    match token.try_get_spender_delegation(owner, &me) {
        Ok(_) => token.revoke_spender(owner, &me),
        Err(Ok(error)) if error == Error::from_contract_error(DELEGATION_NOT_FOUND) => {}
        Err(Ok(error)) => panic_with_error!(e, error),
        Err(Err(_)) => panic!("the token's delegation could not be read"),
    }
}

#[cfg(test)]
mod test;
