//! One company's payroll on a confidential token, as the company's *spender*: opening a run escrows its total here, and
//! each payment forwards up to 25 salaries whose amounts the contract cannot see. It enforces who may be paid, when, and
//! only once. A payee is a lock that was made for one salary and fits one Stellar address, so nothing here names a person.
#![no_std]

use soroban_sdk::{
    contract, contractclient, contracterror, contractevent, contractimpl, contracttype, panic_with_error, xdr::ToXdr,
    Address, Bytes, BytesN, Env, Error, Map, Val, Vec,
};

/// The subset of the confidential token's interface this contract calls.
#[contractclient(name = "ConfidentialTokenClient")]
pub trait ConfidentialTokenInterface {
    fn register(e: Env, account: Address, auditor_id: u32, data: Bytes);
    fn set_spender(e: Env, account: Address, spender: Address, live_until_ledger: u32, data: Bytes);
    fn pay_salaries(e: Env, spender: Address, from: Address, locks: Vec<BytesN<32>>, data: Bytes);
    fn revoke_spender(e: Env, account: Address, spender: Address);
    /// Fails with [`DELEGATION_NOT_FOUND`] when there is none; an expired one is returned until it is revoked.
    fn get_spender_delegation(e: Env, account: Address, spender: Address) -> Val;
}

/// What this contract needs of Sealary's auditor registry: the token reads every auditor key from it.
#[contractclient(name = "AuditorRegistryClient")]
pub trait AuditorRegistryInterface {
    fn use_keys(e: Env, payroll: Address, employer: Address, keys: Vec<(u32, BytesN<64>)>);
    fn restore_keys(e: Env, payroll: Address, keys: Vec<(u32, BytesN<64>)>);
}

/// The token's `DelegationNotFound` error code.
const DELEGATION_NOT_FOUND: u32 = 3504;

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum PayrollError {
    NotInRun = 1,
    AlreadyPaid = 2,
    RunClosed = 3,
    OutsideWindow = 4,
    RunNotFound = 5,
    /// The employer did not prepare this payment, or the run has no schedule.
    NotScheduled = 6,
    RunStillOpen = 7,
    DuplicatePayee = 8,
    NoPayees = 9,
    InvalidWindow = 10,
    TooManyPayees = 11,
    /// A payment pays nobody.
    EmptyPayment = 12,
    /// A schedule has more payments than the run has payees.
    ScheduleTooLong = 13,
    /// The run was prepared with a number that is not the next one.
    WrongRunId = 14,
}

/// A run's summary, kept after the run closes.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Run {
    /// Unix seconds; payments are accepted while `opens_at <= now <= closes_at`.
    pub opens_at: u64,
    pub closes_at: u64,
    /// How many people the run pays.
    pub payees: u32,
    pub paid: u32,
    /// Whether the employer prepared every payment in advance, for anyone to submit with `pay_scheduled`.
    pub scheduled: bool,
    pub closed: bool,
}

/// The locks the employer approved for a run, and which of them are paid: bit `i` of `paid` is `payees[i]`.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
struct PayeeList {
    payees: Vec<BytesN<32>>,
    paid: Bytes,
}

/// A payment of up to 25 salaries that the employer proved when opening a run, to be sent later.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct PreparedPayment {
    pub locks: Vec<BytesN<32>>,
    /// The hidden salaries and their proof, as the token's `pay_salaries` takes them.
    pub data: Bytes,
    /// The auditor keys `data` was proven with, by auditor id. The employer may have replaced them since.
    pub keys: Vec<(u32, BytesN<64>)>,
}

#[contracttype]
enum DataKey {
    Employer,
    Token,
    /// The auditor registry that the token reads keys from.
    Registry,
    RunCount,
    /// The id of the run that is not closed yet, if any.
    OpenRun,
    Run(u32),
    /// Needed only while the run is open; it is never read after closing and expires on its own.
    Payees(u32),
    /// The SHA-256 of each [`PreparedPayment`] of the run as XDR; expires like the payee list.
    Schedule(u32),
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct RunOpened {
    #[topic]
    pub run_id: u32,
    pub opens_at: u64,
    pub closes_at: u64,
    pub payees: u32,
    pub scheduled: bool,
}

/// The token has an event of its own for each salary.
#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct SalariesPaid {
    #[topic]
    pub run_id: u32,
    pub count: u32,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct RunClosed {
    #[topic]
    pub run_id: u32,
    pub paid: u32,
    pub payees: u32,
}

/// Bounds a run's payee list so it fits comfortably in one ledger entry.
pub const MAX_PAYEES: u32 = 200;
/// Bounds one `runs` page below the number of ledger entries a transaction may read.
pub const MAX_RUNS_PAGE: u32 = 100;

const DAY_IN_LEDGERS: u32 = 17280;
const INSTANCE_EXTEND_AMOUNT: u32 = 30 * DAY_IN_LEDGERS;
const INSTANCE_TTL_THRESHOLD: u32 = INSTANCE_EXTEND_AMOUNT - DAY_IN_LEDGERS;
const ENTRY_EXTEND_AMOUNT: u32 = 90 * DAY_IN_LEDGERS;
const ENTRY_TTL_THRESHOLD: u32 = ENTRY_EXTEND_AMOUNT - DAY_IN_LEDGERS;
/// Stellar closes a ledger about every 5 seconds; used to turn a run's closing time into a storage lifetime.
const LEDGER_SECONDS: u64 = 5;
/// How long a run's storage outlives its window, so a slow last payment or a late close still finds it.
const RUN_GRACE_LEDGERS: u32 = 7 * DAY_IN_LEDGERS;

#[contract]
pub struct Payroll;

#[contractimpl]
impl Payroll {
    /// Registers this contract as a confidential account on the token, so it can be named as a spender.
    /// `register_data` is the register proof built with the contract's own spending key; the token
    /// authorizes the contract as its direct caller. `registry` is the auditor registry the token was created with.
    pub fn __constructor(
        e: &Env,
        employer: Address,
        token: Address,
        registry: Address,
        auditor_id: u32,
        register_data: Bytes,
    ) {
        e.storage().instance().set(&DataKey::Employer, &employer);
        e.storage().instance().set(&DataKey::Token, &token);
        e.storage().instance().set(&DataKey::Registry, &registry);
        e.storage().instance().set(&DataKey::RunCount, &0u32);
        ConfidentialTokenClient::new(e, &token).register(&e.current_contract_address(), &auditor_id, &register_data);
    }

    // ---------- runs ----------

    /// Opens a run that can pay each of `payees` once, once the previous run is closed. `run_id` is the number that the locks
    /// in it were made for. `escrow` is the SetSpender proof that moves the total and the token's fee for each salary to this
    /// contract's allowance, made against the balance that already holds what the last run left there. `schedule` is the
    /// SHA-256 of each [`PreparedPayment`] as XDR, or empty.
    pub fn open_run(
        e: &Env,
        run_id: u32,
        opens_at: u64,
        closes_at: u64,
        payees: Vec<BytesN<32>>,
        escrow: Bytes,
        schedule: Vec<BytesN<32>>,
    ) {
        let employer = employer(e);
        employer.require_auth();
        // With the number of an earlier run, the same person would get the same lock twice, and everyone could see it.
        if run_id != run_count(e) {
            panic_with_error!(e, PayrollError::WrongRunId);
        }
        let now = e.ledger().timestamp();
        // Storage must outlive the window, or a run could expire while open and never close.
        let longest = e.storage().max_ttl().saturating_sub(RUN_GRACE_LEDGERS) as u64 * LEDGER_SECONDS;
        if closes_at <= opens_at || closes_at <= now || closes_at - now > longest {
            panic_with_error!(e, PayrollError::InvalidWindow);
        }
        if e.storage().instance().has(&DataKey::OpenRun) {
            panic_with_error!(e, PayrollError::RunStillOpen);
        }
        if payees.is_empty() {
            panic_with_error!(e, PayrollError::NoPayees);
        }
        if payees.len() > MAX_PAYEES {
            panic_with_error!(e, PayrollError::TooManyPayees);
        }
        let scheduled = !schedule.is_empty();
        if schedule.len() > payees.len() {
            panic_with_error!(e, PayrollError::ScheduleTooLong);
        }
        let mut seen: Map<BytesN<32>, ()> = Map::new(e);
        for payee in payees.iter() {
            if seen.contains_key(payee.clone()) {
                panic_with_error!(e, PayrollError::DuplicatePayee);
            }
            seen.set(payee, ());
        }
        let mut paid = Bytes::new(e);
        for _ in 0..payees.len().div_ceil(8) {
            paid.push_back(0);
        }
        let run = Run { opens_at, closes_at, payees: payees.len(), paid: 0, scheduled, closed: false };
        write_run(e, run_id, &run);
        write_payees(e, run_id, &run, &PayeeList { payees, paid });
        if scheduled {
            let key = DataKey::Schedule(run_id);
            let lifetime = run_lifetime(e, &run);
            e.storage().persistent().set(&key, &schedule);
            e.storage().persistent().extend_ttl(&key, lifetime, lifetime);
        }
        e.storage().instance().set(&DataKey::RunCount, &(run_id + 1));
        e.storage().instance().set(&DataKey::OpenRun, &run_id);
        // The allowance outlives the window by the grace period, so a payment sent at the last minute still lands.
        let live_until = e.ledger().sequence() + run_lifetime(e, &run);
        return_allowance(e, &employer);
        token(e).set_spender(&employer, &e.current_contract_address(), &live_until, &escrow);
        RunOpened { run_id, opens_at, closes_at, payees: run.payees, scheduled }.publish(e);
    }

    /// Pays the salaries of up to 25 `locks` of an open run, all or none, and closes the run once all are paid. `data` is what
    /// the token's `pay_salaries` takes: the hidden salaries, in the same order, and one proof made with this contract's
    /// spending key against what is left in escrow.
    pub fn pay(e: &Env, run_id: u32, locks: Vec<BytesN<32>>, data: Bytes) {
        employer(e).require_auth();
        settle(e, run_id, locks, data);
    }

    /// Pays like `pay`, with a payment the employer prepared when opening the run. Prepared payments only verify in the
    /// order they were proven. It needs no authorization, because the payment must hash to one the employer approved.
    /// An employer that replaced its auditor key since then still pays, with the key the payment was proven with.
    pub fn pay_scheduled(e: &Env, run_id: u32, payment: PreparedPayment) {
        let schedule: Vec<BytesN<32>> =
            e.storage().persistent().get(&DataKey::Schedule(run_id)).unwrap_or(Vec::new(e));
        if !schedule.contains(e.crypto().sha256(&payment.clone().to_xdr(e)).to_bytes()) {
            panic_with_error!(e, PayrollError::NotScheduled);
        }
        let PreparedPayment { locks, data, keys } = payment;
        let registry = AuditorRegistryClient::new(
            e,
            &e.storage().instance().get::<_, Address>(&DataKey::Registry).expect("set in constructor"),
        );
        let me = e.current_contract_address();
        registry.use_keys(&me, &employer(e), &keys);
        settle(e, run_id, locks, data);
        // Nothing above may return early without failing, or the old keys would stay in use.
        registry.restore_keys(&me, &keys);
    }

    /// Ends a run before everyone in it is paid, and returns what is left in escrow to the employer's balance.
    pub fn close_run(e: &Env, run_id: u32) {
        let employer = employer(e);
        employer.require_auth();
        let mut run = read_run(e, run_id);
        if run.closed {
            panic_with_error!(e, PayrollError::RunClosed);
        }
        return_allowance(e, &employer);
        close(e, run_id, &mut run);
        write_run(e, run_id, &run);
    }

    // ---------- reads ----------

    pub fn employer(e: &Env) -> Address {
        employer(e)
    }

    pub fn token(e: &Env) -> Address {
        extend_instance(e);
        e.storage().instance().get(&DataKey::Token).expect("set in constructor")
    }

    pub fn run_count(e: &Env) -> u32 {
        run_count(e)
    }

    /// Runs `start`, `start + 1`, … in order: at most `limit` of them, and never more than `MAX_RUNS_PAGE`.
    pub fn runs(e: &Env, start: u32, limit: u32) -> Vec<Run> {
        let end = start.saturating_add(limit.min(MAX_RUNS_PAGE)).min(run_count(e));
        let mut out = Vec::new(e);
        for run_id in start..end {
            out.push_back(read_run(e, run_id));
        }
        out
    }

    pub fn run(e: &Env, run_id: u32) -> Run {
        read_run(e, run_id)
    }

    /// The payees of an open run, each with whether they are paid yet.
    pub fn payees(e: &Env, run_id: u32) -> Vec<(BytesN<32>, bool)> {
        let list = open_payees(e, run_id);
        let mut out = Vec::new(e);
        for (index, payee) in list.payees.iter().enumerate() {
            out.push_back((payee, is_set(&list.paid, index as u32)));
        }
        out
    }
}

// ---------- storage helpers ----------

fn extend_instance(e: &Env) {
    e.storage().instance().extend_ttl(INSTANCE_TTL_THRESHOLD, INSTANCE_EXTEND_AMOUNT);
}

fn employer(e: &Env) -> Address {
    extend_instance(e);
    e.storage().instance().get(&DataKey::Employer).expect("set in constructor")
}

fn token(e: &Env) -> ConfidentialTokenClient<'_> {
    let id: Address = e.storage().instance().get(&DataKey::Token).expect("set in constructor");
    ConfidentialTokenClient::new(e, &id)
}

/// Returns this contract's allowance to the balance of `employer`, who must have signed the call. A run that closes with its
/// last payment leaves an allowance behind, usually of nothing, because a scheduled payment carries no such signature.
fn return_allowance(e: &Env, employer: &Address) {
    let token = token(e);
    let me = e.current_contract_address();
    // Not `is_spender`: that is false once the escrow expires, while the token still holds its money.
    match token.try_get_spender_delegation(employer, &me) {
        Ok(_) => token.revoke_spender(employer, &me),
        Err(Ok(error)) if error == Error::from_contract_error(DELEGATION_NOT_FOUND) => {}
        Err(Ok(error)) => panic_with_error!(e, error),
        Err(Err(_)) => panic!("the token's delegation could not be read"),
    }
}

/// Makes `run` take no more payments and lets the next one open. The caller stores `run`.
fn close(e: &Env, run_id: u32, run: &mut Run) {
    run.closed = true;
    e.storage().instance().remove(&DataKey::OpenRun);
    RunClosed { run_id, paid: run.paid, payees: run.payees }.publish(e);
}

/// Marks each of `locks` paid, then pays them.
fn settle(e: &Env, run_id: u32, locks: Vec<BytesN<32>>, data: Bytes) {
    if locks.is_empty() {
        panic_with_error!(e, PayrollError::EmptyPayment);
    }
    let mut run = read_run(e, run_id);
    if run.closed {
        panic_with_error!(e, PayrollError::RunClosed);
    }
    let now = e.ledger().timestamp();
    if now < run.opens_at || now > run.closes_at {
        panic_with_error!(e, PayrollError::OutsideWindow);
    }
    let mut list = read_payees(e, run_id);
    for lock in locks.iter() {
        let Some(index) = list.payees.first_index_of(&lock) else {
            panic_with_error!(e, PayrollError::NotInRun);
        };
        let (byte, bit) = (index / 8, 1u8 << (index % 8));
        let flags = list.paid.get(byte).expect("one bit per payee");
        if flags & bit != 0 {
            panic_with_error!(e, PayrollError::AlreadyPaid);
        }
        list.paid.set(byte, flags | bit);
        run.paid += 1;
    }
    if run.paid == run.payees {
        close(e, run_id, &mut run);
    }
    write_payees(e, run_id, &run, &list);
    write_run(e, run_id, &run);

    token(e).pay_salaries(&e.current_contract_address(), &employer(e), &locks, &data);
    SalariesPaid { run_id, count: locks.len() }.publish(e);
}

fn run_count(e: &Env) -> u32 {
    extend_instance(e);
    e.storage().instance().get(&DataKey::RunCount).unwrap_or(0)
}

fn read_run(e: &Env, run_id: u32) -> Run {
    let key = DataKey::Run(run_id);
    match e.storage().persistent().get::<_, Run>(&key) {
        Some(run) => {
            e.storage().persistent().extend_ttl(&key, ENTRY_TTL_THRESHOLD, ENTRY_EXTEND_AMOUNT);
            run
        }
        None => panic_with_error!(e, PayrollError::RunNotFound),
    }
}

/// Ledgers from now until `run`'s window ends plus the grace period.
fn run_lifetime(e: &Env, run: &Run) -> u32 {
    let remaining = run.closes_at.saturating_sub(e.ledger().timestamp()) / LEDGER_SECONDS;
    (remaining as u32).saturating_add(RUN_GRACE_LEDGERS).min(e.storage().max_ttl())
}

/// The summary lives at least 90 days, and always past the run's window.
fn write_run(e: &Env, run_id: u32, run: &Run) {
    let key = DataKey::Run(run_id);
    let lifetime = run_lifetime(e, run).max(ENTRY_EXTEND_AMOUNT);
    e.storage().persistent().set(&key, run);
    e.storage().persistent().extend_ttl(&key, lifetime, lifetime);
}

/// The payee list lives only until the window ends plus the grace period, which keeps its rent small.
fn write_payees(e: &Env, run_id: u32, run: &Run, list: &PayeeList) {
    let key = DataKey::Payees(run_id);
    let lifetime = run_lifetime(e, run);
    e.storage().persistent().set(&key, list);
    e.storage().persistent().extend_ttl(&key, lifetime, lifetime);
}

fn read_payees(e: &Env, run_id: u32) -> PayeeList {
    e.storage().persistent().get(&DataKey::Payees(run_id)).expect("an open run keeps its payees")
}

/// The payees of `run_id`, which must be open: a closed run's list may already have expired.
fn open_payees(e: &Env, run_id: u32) -> PayeeList {
    if read_run(e, run_id).closed {
        panic_with_error!(e, PayrollError::RunClosed);
    }
    read_payees(e, run_id)
}

fn is_set(flags: &Bytes, index: u32) -> bool {
    flags.get(index / 8).expect("one bit per payee") & (1u8 << (index % 8)) != 0
}

#[cfg(test)]
mod test;
