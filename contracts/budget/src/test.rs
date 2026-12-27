extern crate std;

use soroban_sdk::{
    contract, contractimpl, contracttype, panic_with_error,
    testutils::{Address as _, Ledger, MockAuth, MockAuthInvoke},
    vec, Address, Bytes, BytesN, Env, Error, IntoVal, Val, Vec,
};

use crate::{AgentBudget, AgentBudgetClient, BudgetError, DataKey, Payment, Receipt, DELEGATION_NOT_FOUND, MAX_PAYEES};

/// Stands in for the confidential token: records calls and enforces the same auth the real entry points do.
#[contract]
pub struct MockToken;

#[contracttype]
enum MockKey {
    Registered(Address),
    Transfers,
    Delegation(Address, Address),
}

#[contractimpl]
impl MockToken {
    pub fn register(e: Env, account: Address, auditor_id: u32, _data: Bytes) {
        account.require_auth();
        e.storage().instance().set(&MockKey::Registered(account), &auditor_id);
    }

    pub fn set_spender(e: Env, account: Address, spender: Address, live_until_ledger: u32, _data: Bytes) {
        account.require_auth();
        let key = MockKey::Delegation(account, spender);
        assert!(!e.storage().instance().has(&key), "the delegation already exists");
        e.storage().instance().set(&key, &live_until_ledger);
    }

    pub fn confidential_transfer_from(e: Env, spender: Address, from: Address, to: Address, data: Bytes) {
        spender.require_auth();
        assert!(data != bad_proof(&e), "the payment proof does not verify");
        let live_until = Self::get_spender_delegation(e.clone(), from.clone(), spender.clone());
        assert!(live_until >= e.ledger().sequence(), "the delegation expired");
        let mut transfers = Self::test_transfers(e.clone());
        transfers.push_back((spender, from, to));
        e.storage().instance().set(&MockKey::Transfers, &transfers);
    }

    pub fn revoke_spender(e: Env, account: Address, spender: Address) {
        account.require_auth();
        Self::get_spender_delegation(e.clone(), account.clone(), spender.clone());
        e.storage().instance().remove(&MockKey::Delegation(account, spender));
    }

    /// The ledger the delegation lives until; like the real token, an expired one stays until it is revoked.
    pub fn get_spender_delegation(e: Env, account: Address, spender: Address) -> u32 {
        match e.storage().instance().get(&MockKey::Delegation(account, spender)) {
            Some(live_until_ledger) => live_until_ledger,
            None => panic_with_error!(e, Error::from_contract_error(DELEGATION_NOT_FOUND)),
        }
    }

    pub fn test_live_until(e: Env, account: Address, spender: Address) -> Option<u32> {
        e.storage().instance().get(&MockKey::Delegation(account, spender))
    }

    pub fn test_transfers(e: Env) -> Vec<(Address, Address, Address)> {
        e.storage().instance().get(&MockKey::Transfers).unwrap_or(Vec::new(&e))
    }
}

const NOW: u64 = 1_000_000;
const DAY: u64 = 86_400;
const AUDITOR_ID: u32 = 9;

struct Setup {
    e: Env,
    owner: Address,
    agent: Address,
    token: MockTokenClient<'static>,
    budget: AgentBudgetClient<'static>,
}

fn setup() -> Setup {
    let e = Env::default();
    e.ledger().set_timestamp(NOW);
    let (owner, agent) = (Address::generate(&e), Address::generate(&e));
    let token = MockTokenClient::new(&e, &e.register(MockToken, ()));
    // No auth is mocked before this line, so it also shows that creating a budget contract needs no signature.
    let id = e.register(AgentBudget, (owner.clone(), agent.clone(), token.address.clone(), AUDITOR_ID, Bytes::new(&e)));
    e.mock_all_auths();
    Setup { budget: AgentBudgetClient::new(&e, &id), owner, agent, token, e }
}

fn bad_proof(e: &Env) -> Bytes {
    Bytes::from_array(e, &[0xff])
}

fn bytes(e: &Env, value: u8) -> Bytes {
    Bytes::from_array(e, &[value])
}

fn people(e: &Env, count: u32) -> Vec<Address> {
    let mut payees = Vec::new(e);
    for _ in 0..count {
        payees.push_back(Address::generate(e));
    }
    payees
}

fn payment(e: &Env, payee: &Address, reference: u8) -> Payment {
    Payment {
        payee: payee.clone(),
        data: bytes(e, 1),
        reference: BytesN::from_array(e, &[reference; 32]),
        note: bytes(e, reference),
    }
}

/// Sets a budget for `count` new people that ends in a day.
fn set_budget(s: &Setup, count: u32) -> Vec<Address> {
    let payees = people(&s.e, count);
    s.budget.set(&payees, &(NOW + DAY), &bytes(&s.e, 1), &bytes(&s.e, 2));
    payees
}

fn refused<T, U>(error: BudgetError) -> Result<T, Result<Error, U>> {
    Err(Ok(error.into()))
}

/// Accepts only the signature of `who`, for exactly this call.
fn sign_only_as(s: &Setup, who: &Address, fn_name: &str, args: Vec<Val>) {
    let invoke = MockAuthInvoke { contract: &s.budget.address, fn_name, args, sub_invokes: &[] };
    s.e.mock_auths(&[MockAuth { address: who, invoke: &invoke }]);
}

#[test]
fn the_agent_pays_chosen_people_and_leaves_receipts() {
    let s = setup();
    let payees = set_budget(&s, 3);
    assert_eq!(s.e.auths()[0].0, s.owner);

    let (first, second) = (payees.get_unchecked(2), payees.get_unchecked(0));
    s.budget.pay(&vec![&s.e, payment(&s.e, &first, 1), payment(&s.e, &second, 2)]);
    let auths = s.e.auths();
    assert_eq!((auths.len(), &auths[0].0), (1, &s.agent));

    let budget = s.budget.address.clone();
    assert_eq!(
        s.token.test_transfers(),
        vec![&s.e, (budget.clone(), s.owner.clone(), first), (budget.clone(), s.owner.clone(), second.clone())]
    );
    assert_eq!(s.budget.receipt_count(), 2);
    let receipt: Receipt = s.e.as_contract(&budget, || s.e.storage().temporary().get(&DataKey::Receipt(1)).unwrap());
    assert_eq!(receipt, Receipt { payee: second, paid_at: NOW, note: bytes(&s.e, 2) });
    assert_eq!((s.budget.owner(), s.budget.agent(), s.budget.token()), (s.owner, s.agent, s.token.address));
}

#[test]
fn nobody_else_is_paid_and_a_batch_is_all_or_nothing() {
    let s = setup();
    let payees = set_budget(&s, 2);
    let good = payment(&s.e, &payees.get_unchecked(0), 1);

    let outsider = payment(&s.e, &Address::generate(&s.e), 2);
    assert_eq!(s.budget.try_pay(&vec![&s.e, good.clone(), outsider]), refused(BudgetError::NotAPayee));
    let unproven = Payment { data: bad_proof(&s.e), ..payment(&s.e, &payees.get_unchecked(1), 3) };
    assert!(s.budget.try_pay(&vec![&s.e, good.clone(), unproven]).is_err());
    assert_eq!((s.token.test_transfers().len(), s.budget.receipt_count()), (0, 0));

    // The refused batches did not use up the reference.
    s.budget.pay(&vec![&s.e, good]);
    assert_eq!(s.budget.try_pay(&Vec::new(&s.e)), refused(BudgetError::NoPayments));
}

#[test]
fn a_reference_is_paid_once_even_after_the_budget_changes() {
    let s = setup();
    let payees = set_budget(&s, 2);
    let first = payment(&s.e, &payees.get_unchecked(0), 1);
    let set_again = || s.budget.set(&payees, &(NOW + 2 * DAY), &bytes(&s.e, 1), &bytes(&s.e, 2));
    let pay_again = || s.budget.try_pay(&vec![&s.e, first.clone()]);

    assert_eq!(s.budget.try_pay(&vec![&s.e, first.clone(), first.clone()]), refused(BudgetError::AlreadyPaid));
    s.budget.pay(&vec![&s.e, first.clone()]);
    assert_eq!(pay_again(), refused(BudgetError::AlreadyPaid));
    set_again();
    assert_eq!(pay_again(), refused(BudgetError::AlreadyPaid));
    s.budget.end();
    set_again();
    assert_eq!(pay_again(), refused(BudgetError::AlreadyPaid));

    // The mark is long archived by then.
    s.e.ledger().with_mut(|ledger| ledger.sequence_number += ledger.max_entry_ttl);
    s.budget.end();
    set_again();
    assert_eq!(pay_again(), refused(BudgetError::AlreadyPaid));
}

#[test]
fn payments_stop_at_the_expiry_and_when_the_budget_ends() {
    let s = setup();
    let payee = set_budget(&s, 1).get_unchecked(0);
    s.e.ledger().set_timestamp(NOW + DAY);
    s.budget.pay(&vec![&s.e, payment(&s.e, &payee, 1)]);
    s.e.ledger().set_timestamp(NOW + DAY + 1);
    assert_eq!(s.budget.try_pay(&vec![&s.e, payment(&s.e, &payee, 2)]), refused(BudgetError::Expired));

    assert!(s.token.test_live_until(&s.owner, &s.budget.address).is_some());
    s.budget.end();
    assert_eq!(s.token.test_live_until(&s.owner, &s.budget.address), None);
    assert_eq!(s.budget.budget(), None);
    assert_eq!(s.budget.try_pay(&vec![&s.e, payment(&s.e, &payee, 3)]), refused(BudgetError::NoBudget));
    // Ending it twice is allowed.
    s.budget.end();
}

#[test]
fn a_change_replaces_the_list_at_once() {
    let s = setup();
    let removed = set_budget(&s, 1).get_unchecked(0);
    let added = set_budget(&s, 1).get_unchecked(0);
    assert_eq!(s.budget.try_pay(&vec![&s.e, payment(&s.e, &removed, 1)]), refused(BudgetError::NotAPayee));
    s.budget.pay(&vec![&s.e, payment(&s.e, &added, 1)]);
}

#[test]
fn invalid_budgets_are_refused_and_leave_the_old_one() {
    let s = setup();
    let payees = set_budget(&s, 1);
    let payee = payees.get_unchecked(0);
    let try_set = |payees: &Vec<Address>, expires_at: u64| {
        s.budget.try_set(payees, &expires_at, &bytes(&s.e, 1), &bytes(&s.e, 2)).map(|_| ())
    };

    assert_eq!(try_set(&Vec::new(&s.e), NOW + DAY), refused(BudgetError::NoPayees));
    assert_eq!(try_set(&people(&s.e, MAX_PAYEES + 1), NOW + DAY), refused(BudgetError::TooManyPayees));
    assert_eq!(try_set(&vec![&s.e, payee.clone(), payee], NOW + DAY), refused(BudgetError::DuplicatePayee));
    for expires_at in [0, NOW, NOW + 400 * DAY, u64::MAX] {
        assert_eq!(try_set(&payees, expires_at), refused(BudgetError::InvalidExpiry));
    }
    assert_eq!(s.budget.budget().unwrap().payees, payees);

    // The largest budget that the SDK offers, `MAX_BUDGET_DAYS` there.
    assert_eq!(try_set(&people(&s.e, MAX_PAYEES), NOW + 170 * DAY), Ok(()));
}

#[test]
fn only_the_owner_sets_and_ends_and_only_the_agent_pays() {
    let s = setup();
    let payees = set_budget(&s, 1);
    let payments = vec![&s.e, payment(&s.e, &payees.get_unchecked(0), 1)];

    for who in [s.owner.clone(), Address::generate(&s.e), payees.get_unchecked(0)] {
        sign_only_as(&s, &who, "pay", (payments.clone(),).into_val(&s.e));
        assert!(s.budget.try_pay(&payments).is_err());
    }
    for who in [s.agent.clone(), Address::generate(&s.e)] {
        sign_only_as(&s, &who, "end", ().into_val(&s.e));
        assert!(s.budget.try_end().is_err());
        let (expires_at, proof, note) = (NOW + DAY, bytes(&s.e, 1), bytes(&s.e, 2));
        sign_only_as(&s, &who, "set", (payees.clone(), expires_at, proof.clone(), note.clone()).into_val(&s.e));
        assert!(s.budget.try_set(&payees, &expires_at, &proof, &note).is_err());
    }

    sign_only_as(&s, &s.agent, "pay", (payments.clone(),).into_val(&s.e));
    s.budget.pay(&payments);
    assert_eq!(s.token.test_transfers().len(), 1);
}
