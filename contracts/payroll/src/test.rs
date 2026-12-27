extern crate std;

use sealary_auditor_registry::{AuditorRegistry, AuditorRegistryClient};
use soroban_sdk::{
    bytesn, contract, contractimpl, contracttype,
    testutils::{Address as _, AuthorizedFunction, EnvTestConfig, Ledger, MockAuth, MockAuthInvoke},
    panic_with_error, vec, xdr::ToXdr, Address, Bytes, BytesN, ContractExecutable, Env, Error, IntoVal, Symbol, Val, Vec,
};

use crate::{Payroll, PayrollClient, PayrollError, PreparedPayment, DELEGATION_NOT_FOUND, MAX_PAYEES, MAX_RUNS_PAGE};

/// Stands in for the confidential token: records calls and enforces the same auth the real entry points do.
#[contract]
pub struct MockToken;

#[contracttype]
enum MockKey {
    Registered(Address),
    Transfers,
    Delegation(Address, Address),
    /// The auditor registry to read [`AUDITOR_ID`]'s key from, when a test sets one.
    Registry,
    /// The key each payment was checked with.
    KeysRead,
}

#[contractimpl]
impl MockToken {
    pub fn register(e: Env, account: Address, auditor_id: u32, _data: Bytes) {
        account.require_auth();
        e.storage().instance().set(&MockKey::Registered(account), &auditor_id);
    }

    pub fn set_spender(e: Env, account: Address, spender: Address, live_until_ledger: u32, data: Bytes) {
        account.require_auth();
        assert!(data != bad_proof(&e), "the escrow proof does not verify");
        let key = MockKey::Delegation(account, spender);
        assert!(!e.storage().instance().has(&key), "the delegation already exists");
        e.storage().instance().set(&key, &live_until_ledger);
    }

    pub fn pay_salaries(e: Env, spender: Address, from: Address, locks: Vec<BytesN<32>>, data: Bytes) {
        spender.require_auth();
        let live_until = Self::get_spender_delegation(e.clone(), from.clone(), spender.clone());
        assert!(live_until >= e.ledger().sequence(), "the delegation expired");
        let mut transfers: Vec<(Address, Address, BytesN<32>)> =
            e.storage().instance().get(&MockKey::Transfers).unwrap_or(Vec::new(&e));
        for lock in locks.iter() {
            transfers.push_back((spender.clone(), from.clone(), lock));
        }
        e.storage().instance().set(&MockKey::Transfers, &transfers);
        if let Some(registry) = e.storage().instance().get::<_, Address>(&MockKey::Registry) {
            let mut keys = Self::test_keys_read(e.clone());
            keys.push_back(AuditorRegistryClient::new(&e, &registry).get_key(&AUDITOR_ID));
            e.storage().instance().set(&MockKey::KeysRead, &keys);
        }
        assert!(data != bad_proof(&e), "the payment proof does not verify");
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

    pub fn test_registered(e: Env, account: Address) -> Option<u32> {
        e.storage().instance().get(&MockKey::Registered(account))
    }

    pub fn test_transfers(e: Env) -> Vec<(Address, Address, BytesN<32>)> {
        e.storage().instance().get(&MockKey::Transfers).unwrap_or(Vec::new(&e))
    }

    pub fn test_set_registry(e: Env, registry: Address) {
        e.storage().instance().set(&MockKey::Registry, &registry);
    }

    pub fn test_keys_read(e: Env) -> Vec<BytesN<64>> {
        e.storage().instance().get(&MockKey::KeysRead).unwrap_or(Vec::new(&e))
    }
}

/// Stands in for the auditor registry, which has its own tests: it only enforces who may call.
#[contract]
pub struct MockRegistry;

#[contractimpl]
impl MockRegistry {
    pub fn use_keys(_e: Env, payroll: Address, _employer: Address, _keys: Vec<(u32, BytesN<64>)>) {
        payroll.require_auth();
    }

    pub fn restore_keys(_e: Env, payroll: Address, _keys: Vec<(u32, BytesN<64>)>) {
        payroll.require_auth();
    }
}

struct Setup {
    e: Env,
    employer: Address,
    token: MockTokenClient<'static>,
    payroll: PayrollClient<'static>,
}

const T0: u64 = 1_000_000;
const DAY: u32 = 17280;
const AUDITOR_ID: u32 = 9;

fn setup() -> Setup {
    setup_in(Env::default())
}

fn setup_in(e: Env) -> Setup {
    e.mock_all_auths();
    e.ledger().set_timestamp(T0);
    let employer = Address::generate(&e);
    let token_id = e.register(MockToken, ());
    let payroll_id = register_payroll(&e, &employer, &token_id);
    Setup {
        token: MockTokenClient::new(&e, &token_id),
        payroll: PayrollClient::new(&e, &payroll_id),
        employer,
        e,
    }
}

fn register_payroll(e: &Env, employer: &Address, token: &Address) -> Address {
    let registry = e.register(MockRegistry, ());
    e.register(Payroll, (employer.clone(), token.clone(), registry, AUDITOR_ID, proof(e)))
}

fn proof(e: &Env) -> Bytes {
    Bytes::from_array(e, &[1, 2, 3])
}

fn bad_proof(e: &Env) -> Bytes {
    Bytes::from_array(e, &[0xff])
}

/// A prepared payment for `locks`, with a proof that differs for each `number`.
fn prepared(e: &Env, locks: &Vec<BytesN<32>>, number: usize) -> PreparedPayment {
    PreparedPayment {
        locks: locks.clone(),
        data: Bytes::from_array(e, &[7, number as u8]),
        keys: vec![e, (AUDITOR_ID, BytesN::from_array(e, &[number as u8; 64]))],
    }
}

/// The hash the employer approves `payment` with.
fn hash_of(e: &Env, payment: &PreparedPayment) -> BytesN<32> {
    e.crypto().sha256(&payment.clone().to_xdr(e)).to_bytes()
}

fn hashes_of(e: &Env, payments: &[PreparedPayment]) -> Vec<BytesN<32>> {
    Vec::from_iter(e, payments.iter().map(|payment| hash_of(e, payment)))
}

/// [`prepared`] payments that together pay all of `payees`, `size` at a time.
fn groups(e: &Env, payees: &Vec<BytesN<32>>, size: usize) -> std::vec::Vec<PreparedPayment> {
    let payees: std::vec::Vec<BytesN<32>> = payees.iter().collect();
    payees.chunks(size).enumerate().map(|(i, group)| prepared(e, &list(e, group), i)).collect()
}

fn list(e: &Env, people: &[BytesN<32>]) -> Vec<BytesN<32>> {
    Vec::from_iter(e, people.iter().cloned())
}

/// The lock of a salary for someone new.
fn someone(e: &Env) -> BytesN<32> {
    e.crypto().sha256(&Address::generate(e).to_xdr(e)).to_bytes()
}

fn people(e: &Env, n: u32) -> Vec<BytesN<32>> {
    Vec::from_iter(e, (0..n).map(|_| someone(e)))
}

/// Opens the next run of `payroll` for `payees`, and returns its number.
fn open_next(payroll: &PayrollClient, (opens_at, closes_at): (u64, u64), payees: &Vec<BytesN<32>>, schedule: &Vec<BytesN<32>>) -> u32 {
    let run_id = payroll.run_count();
    payroll.open_run(&run_id, &opens_at, &closes_at, payees, &proof(&payroll.env), schedule);
    run_id
}

/// Opens an unscheduled run.
fn open(s: &Setup, opens_at: u64, closes_at: u64, payees: &Vec<BytesN<32>>) -> u32 {
    open_next(&s.payroll, (opens_at, closes_at), payees, &Vec::new(&s.e))
}

/// Opens a run for `n` new people covering [T0, T0 + 3600].
fn with_run(s: &Setup, n: u32) -> (u32, std::vec::Vec<BytesN<32>>) {
    let payees = people(&s.e, n);
    let run_id = open(s, T0, T0 + 3600, &payees);
    (run_id, payees.iter().collect())
}

/// Opens a run for `n` new people covering [T0 + 100, T0 + 3600], and returns the [`groups`] of `size` it prepared.
fn with_scheduled_run(s: &Setup, n: u32, size: usize) -> (u32, std::vec::Vec<PreparedPayment>) {
    let payees = people(&s.e, n);
    let groups = groups(&s.e, &payees, size);
    let run_id = open_next(&s.payroll, (T0 + 100, T0 + 3600), &payees, &hashes_of(&s.e, &groups));
    (run_id, groups)
}

/// Pays `who` alone.
fn pay(s: &Setup, run_id: u32, who: &BytesN<32>) {
    s.payroll.pay(&run_id, &vec![&s.e, who.clone()], &proof(&s.e));
}

/// Whether the contract accepts a payment to `who` alone.
fn can_pay(s: &Setup, run_id: u32, who: &BytesN<32>) -> bool {
    s.payroll.try_pay(&run_id, &vec![&s.e, who.clone()], &proof(&s.e)).is_ok()
}

/// Whether `who` is paid in the open run `run_id`.
fn is_paid(s: &Setup, run_id: u32, who: &BytesN<32>) -> bool {
    s.payroll.payees(&run_id).iter().find(|(payee, _)| payee == who).unwrap().1
}

/// Who the token was asked to pay, in order.
fn paid_to(s: &Setup) -> std::vec::Vec<BytesN<32>> {
    s.token.test_transfers().iter().map(|(_, _, lock)| lock).collect()
}

#[test]
fn constructor_stores_setup() {
    let s = setup();
    assert_eq!(s.payroll.employer(), s.employer);
    assert_eq!(s.payroll.token(), s.token.address);
    assert_eq!(s.payroll.run_count(), 0);
}

#[test]
fn constructor_registers_the_contract_without_a_signature() {
    let e = Env::default();
    let token = MockTokenClient::new(&e, &e.register(MockToken, ()));
    let payroll = register_payroll(&e, &Address::generate(&e), &token.address);
    assert_eq!(token.test_registered(&payroll), Some(AUDITOR_ID));
}

#[test]
fn open_run_stores_the_employers_payees() {
    let s = setup();
    let payees = people(&s.e, 3);
    let run_id = open(&s, T0, T0 + 3600, &payees);
    assert_eq!(s.e.auths()[0].0, s.employer);
    let run = s.payroll.run(&run_id);
    assert_eq!((run.payees, run.scheduled), (3, false));
    let listed: std::vec::Vec<(BytesN<32>, bool)> = s.payroll.payees(&run_id).iter().collect();
    let expected: std::vec::Vec<(BytesN<32>, bool)> = payees.iter().map(|p| (p, false)).collect();
    assert_eq!(listed, expected);
}

#[test]
fn open_run_escrows_until_a_week_after_the_window() {
    let s = setup();
    let start = s.e.ledger().sequence();
    with_run(&s, 1);
    assert_eq!(s.token.test_live_until(&s.employer, &s.payroll.address), Some(start + 3600 / 5 + 7 * DAY));
}

#[test]
fn a_run_whose_escrow_fails_does_not_open() {
    let s = setup();
    let result = s.payroll.try_open_run(&0, &T0, &(T0 + 3600), &people(&s.e, 1), &bad_proof(&s.e), &Vec::new(&s.e));
    assert!(result.is_err());
    assert_eq!(s.payroll.run_count(), 0);
    with_run(&s, 1);
}

#[test]
fn payees_shows_who_is_paid() {
    let s = setup();
    let (run_id, people) = with_run(&s, 10);
    pay(&s, run_id, &people[8]);
    let flags: std::vec::Vec<bool> = s.payroll.payees(&run_id).iter().map(|(_, paid)| paid).collect();
    assert_eq!(flags, (0..10).map(|i| i == 8).collect::<std::vec::Vec<_>>());
}

#[test]
#[should_panic(expected = "Error(Contract, #3)")]
fn a_closed_run_hides_its_payee_list() {
    let s = setup();
    let (run_id, _) = with_run(&s, 1);
    s.payroll.close_run(&run_id);
    s.payroll.payees(&run_id);
}

#[test]
#[should_panic(expected = "Error(Contract, #10)")]
fn open_run_rejects_a_window_longer_than_storage_lives() {
    let s = setup();
    let longest = (s.e.storage().max_ttl() - 7 * DAY) as u64 * 5;
    open(&s, T0, T0 + longest + 1, &people(&s.e, 1));
}

#[test]
fn a_run_closes_after_its_payee_list_expired() {
    let s = setup();
    let (run_id, _) = with_run(&s, 1);
    s.e.ledger().with_mut(|l| {
        l.sequence_number += 8 * DAY;
        l.timestamp += 8 * 86400;
    });
    s.payroll.close_run(&run_id);
    assert!(s.payroll.run(&run_id).closed);
    let now = s.e.ledger().timestamp();
    assert_eq!(open(&s, now, now + 3600, &people(&s.e, 1)), 1);
}

#[test]
#[should_panic(expected = "Error(Contract, #8)")]
fn open_run_rejects_duplicate_payees() {
    let s = setup();
    let a = someone(&s.e);
    open(&s, T0, T0 + 3600, &vec![&s.e, a.clone(), someone(&s.e), a]);
}

#[test]
#[should_panic(expected = "Error(Contract, #11)")]
fn open_run_caps_the_payee_list() {
    let s = setup();
    open(&s, T0, T0 + 3600, &people(&s.e, MAX_PAYEES + 1));
}

#[test]
fn open_run_accepts_the_largest_payee_list() {
    let s = setup();
    let (run_id, _) = with_scheduled_run(&s, MAX_PAYEES, 1);
    assert_eq!(s.payroll.run(&run_id).payees, MAX_PAYEES);
    assert_eq!(s.payroll.payees(&run_id).len(), MAX_PAYEES);
}

#[test]
#[should_panic(expected = "Error(Contract, #9)")]
fn open_run_needs_people() {
    let s = setup();
    open(&s, T0, T0 + 3600, &Vec::new(&s.e));
}

#[test]
#[should_panic(expected = "Error(Contract, #10)")]
fn open_run_rejects_backwards_window() {
    let s = setup();
    open(&s, T0 + 10, T0, &people(&s.e, 1));
}

#[test]
#[should_panic(expected = "Error(Contract, #10)")]
fn open_run_rejects_window_already_over() {
    let s = setup();
    open(&s, T0 - 100, T0 - 1, &people(&s.e, 1));
}

#[test]
#[should_panic(expected = "Error(Contract, #7)")]
fn one_open_run_at_a_time() {
    let s = setup();
    with_run(&s, 1);
    open(&s, T0, T0 + 7200, &people(&s.e, 1));
}

#[test]
fn runs_lists_a_page_in_order() {
    let s = setup();
    for size in 1..=3 {
        let (run_id, _) = with_run(&s, size);
        s.payroll.close_run(&run_id);
    }
    let sizes = |start: u32, limit: u32| -> std::vec::Vec<u32> { s.payroll.runs(&start, &limit).iter().map(|r| r.payees).collect() };
    assert_eq!(sizes(0, 2), [1, 2]);
    assert_eq!(sizes(2, MAX_RUNS_PAGE + 1), [3]);
    assert!(sizes(3, 10).is_empty());
}

#[test]
fn pay_forwards_the_salaries_and_marks_everyone_paid() {
    let s = setup();
    let (run_id, people) = with_run(&s, 4);
    let group = [people[2].clone(), people[0].clone(), people[3].clone()];

    s.payroll.pay(&run_id, &list(&s.e, &group), &proof(&s.e));

    assert_eq!(s.e.auths()[0].0, s.employer);
    let (spender, from, _) = s.token.test_transfers().get(0).unwrap();
    assert_eq!((spender, from), (s.payroll.address.clone(), s.employer.clone()));
    assert_eq!(paid_to(&s), group);
    let flags: std::vec::Vec<bool> = s.payroll.payees(&run_id).iter().map(|(_, paid)| paid).collect();
    assert_eq!(flags, std::vec![true, false, true, true]);
    assert_eq!(s.payroll.run(&run_id).paid, 3);
}

#[test]
fn a_payment_that_names_a_stranger_pays_nobody() {
    let s = setup();
    let (run_id, people) = with_run(&s, 2);
    let group = vec![&s.e, people[0].clone(), someone(&s.e)];

    assert!(s.payroll.try_pay(&run_id, &group, &proof(&s.e)).is_err());

    assert!(s.token.test_transfers().is_empty());
    assert!(!is_paid(&s, run_id, &people[0]));
    assert_eq!(s.payroll.run(&run_id).paid, 0);
}

#[test]
#[should_panic(expected = "Error(Contract, #2)")]
fn a_payment_cannot_name_someone_twice() {
    let s = setup();
    let (run_id, people) = with_run(&s, 2);
    s.payroll.pay(&run_id, &vec![&s.e, people[1].clone(), people[1].clone()], &proof(&s.e));
}

#[test]
#[should_panic(expected = "Error(Contract, #12)")]
fn a_payment_names_at_least_one_person() {
    let s = setup();
    let (run_id, _) = with_run(&s, 1);
    s.payroll.pay(&run_id, &Vec::new(&s.e), &proof(&s.e));
}

#[test]
#[should_panic(expected = "Error(Contract, #2)")]
fn nobody_is_paid_twice_in_a_run() {
    let s = setup();
    let (run_id, people) = with_run(&s, 2);
    pay(&s, run_id, &people[0]);
    pay(&s, run_id, &people[0]);
}

#[test]
#[should_panic(expected = "Error(Contract, #1)")]
fn pay_rejects_someone_not_in_the_run() {
    let s = setup();
    let (run_id, _) = with_run(&s, 1);
    pay(&s, run_id, &someone(&s.e));
}

#[test]
#[should_panic(expected = "Error(Contract, #1)")]
fn a_run_pays_only_its_own_payees() {
    let s = setup();
    let (first, people) = with_run(&s, 1);
    s.payroll.close_run(&first);
    let (second, _) = with_run(&s, 1);
    pay(&s, second, &people[0]);
}

#[test]
#[should_panic(expected = "Error(Contract, #4)")]
fn pay_rejects_before_the_window() {
    let s = setup();
    let payees = people(&s.e, 1);
    let run_id = open(&s, T0 + 100, T0 + 3600, &payees);
    pay(&s, run_id, &payees.get(0).unwrap());
}

#[test]
#[should_panic(expected = "Error(Contract, #4)")]
fn pay_rejects_after_the_window() {
    let s = setup();
    let (run_id, people) = with_run(&s, 1);
    s.e.ledger().set_timestamp(T0 + 3601);
    pay(&s, run_id, &people[0]);
}

#[test]
fn only_the_employer_can_pay() {
    let s = setup();
    let (run_id, people) = with_run(&s, 1);
    s.e.set_auths(&[]);
    assert!(!can_pay(&s, run_id, &people[0]));
}

#[test]
fn anyone_can_submit_the_scheduled_payments() {
    let s = setup();
    let (run_id, groups) = with_scheduled_run(&s, 3, 2);
    assert!(s.payroll.run(&run_id).scheduled);
    s.e.set_auths(&[]);
    s.e.ledger().set_timestamp(T0 + 100);

    for group in &groups {
        s.payroll.pay_scheduled(&run_id, group);
    }

    assert!(s.e.auths().is_empty());
    assert_eq!((groups.len(), s.token.test_transfers().len()), (2, 3));
    assert_eq!(s.payroll.run(&run_id).paid, 3);
}

#[test]
fn scheduled_salaries_go_out_after_an_accountant_was_revoked() {
    let e = Env::default();
    e.mock_all_auths();
    e.ledger().set_timestamp(T0);
    // Valid points on the auditor curve, which the registry checks.
    let old: BytesN<64> = bytesn!(&e, 0x054aa86a73cb8a34525e5bbed6e43ba1198e860f5f3950268f71df4591bde402209dcfbf2cfb57f9f6046f44d71ac6faf87254afc7407c04eb621a6287cac126);
    let new: BytesN<64> = bytesn!(&e, 0x1a1c12fbdc3d5a8840548ba633d8768b18a475f14de731b0297b327681566dbf117e3368903c553844411ccf849d257d94e880635475b150c9b4cb429210b511);
    let employer = Address::generate(&e);
    let token = MockTokenClient::new(&e, &e.register(MockToken, ()));
    let code = e.upload(Payroll);
    let registry = AuditorRegistryClient::new(&e, &e.register(AuditorRegistry, (code.clone(),)));
    registry.register_key(&AUDITOR_ID, &old, &employer);
    token.test_set_registry(&registry.address);
    let args = (employer.clone(), token.address.clone(), registry.address.clone(), AUDITOR_ID, proof(&e));
    let deployer = e.deployer().with_address(employer.clone(), BytesN::from_array(&e, &[1; 32]));
    let payroll = PayrollClient::new(&e, &deployer.deploy_contract(ContractExecutable::Wasm(code), args));
    let payees = people(&e, 3);
    let groups: std::vec::Vec<PreparedPayment> = groups(&e, &payees, 2)
        .into_iter()
        .map(|group| PreparedPayment { keys: vec![&e, (AUDITOR_ID, old.clone())], ..group })
        .collect();
    let run_id = open_next(&payroll, (T0 + 100, T0 + 3600), &payees, &hashes_of(&e, &groups));

    registry.rotate_key(&AUDITOR_ID, &new, &employer);
    e.set_auths(&[]);
    e.ledger().set_timestamp(T0 + 100);
    for group in &groups {
        payroll.pay_scheduled(&run_id, group);
    }

    assert_eq!(payroll.run(&run_id).paid, 3);
    assert_eq!(token.test_keys_read(), vec![&e, old.clone(), old]);
    assert_eq!(registry.get_key(&AUDITOR_ID), new);
}

#[test]
#[should_panic(expected = "Error(Contract, #6)")]
fn a_scheduled_payment_cannot_be_changed() {
    let s = setup();
    let (run_id, groups) = with_scheduled_run(&s, 2, 1);
    s.e.ledger().set_timestamp(T0 + 100);
    s.payroll.pay_scheduled(&run_id, &prepared(&s.e, &groups[0].locks, 1));
}

#[test]
#[should_panic(expected = "Error(Contract, #4)")]
fn scheduled_payments_wait_for_the_window() {
    let s = setup();
    let (run_id, groups) = with_scheduled_run(&s, 1, 1);
    s.payroll.pay_scheduled(&run_id, &groups[0]);
}

#[test]
#[should_panic(expected = "Error(Contract, #2)")]
fn a_scheduled_payment_lands_once() {
    let s = setup();
    let (run_id, groups) = with_scheduled_run(&s, 2, 1);
    s.e.ledger().set_timestamp(T0 + 100);
    s.payroll.pay_scheduled(&run_id, &groups[0]);
    s.payroll.pay_scheduled(&run_id, &groups[0]);
}

#[test]
#[should_panic(expected = "Error(Contract, #6)")]
fn a_run_without_a_schedule_takes_no_scheduled_payments() {
    let s = setup();
    let (run_id, people) = with_run(&s, 1);
    s.payroll.pay_scheduled(&run_id, &prepared(&s.e, &list(&s.e, &people), 0));
}

#[test]
#[should_panic(expected = "Error(Contract, #3)")]
fn a_closed_run_takes_no_scheduled_payments() {
    let s = setup();
    let (run_id, groups) = with_scheduled_run(&s, 1, 1);
    s.payroll.close_run(&run_id);
    s.e.ledger().set_timestamp(T0 + 100);
    s.payroll.pay_scheduled(&run_id, &groups[0]);
}

#[test]
#[should_panic(expected = "Error(Contract, #13)")]
fn a_schedule_has_no_more_payments_than_payees() {
    let s = setup();
    let schedule = vec![&s.e, BytesN::from_array(&s.e, &[0; 32]), BytesN::from_array(&s.e, &[1; 32])];
    s.payroll.open_run(&0, &T0, &(T0 + 3600), &people(&s.e, 1), &proof(&s.e), &schedule);
}

#[test]
#[should_panic(expected = "Error(Contract, #5)")]
fn unknown_run() {
    let s = setup();
    s.payroll.run(&3);
}

#[test]
fn close_run_returns_the_allowance_and_allows_the_next_run() {
    let s = setup();
    let (run_id, people) = with_run(&s, 2);
    pay(&s, run_id, &people[0]);

    s.payroll.close_run(&run_id);

    assert_eq!(s.token.test_live_until(&s.employer, &s.payroll.address), None);
    let run = s.payroll.run(&run_id);
    assert!(run.closed);
    assert_eq!(run.paid, 1);
    assert_eq!(with_run(&s, 1).0, 1);
}

#[test]
fn close_run_returns_an_expired_allowance() {
    let s = setup();
    let (run_id, _) = with_run(&s, 1);
    let live_until = s.token.test_live_until(&s.employer, &s.payroll.address).unwrap();
    s.e.ledger().with_mut(|l| {
        l.sequence_number = live_until + 1;
        l.timestamp += 8 * 86400;
    });

    s.payroll.close_run(&run_id);

    assert_eq!(s.token.test_live_until(&s.employer, &s.payroll.address), None);
}

/// The employer owns the allowance, so it can revoke it on the token directly; the run must still close.
#[test]
fn close_run_without_an_allowance_still_closes() {
    let s = setup();
    let (run_id, _) = with_run(&s, 1);
    s.token.revoke_spender(&s.employer, &s.payroll.address);
    s.payroll.close_run(&run_id);
    assert!(s.payroll.run(&run_id).closed);
}

#[test]
fn a_run_closes_with_its_last_payment() {
    let s = setup();
    let (by_hand, people) = with_run(&s, 3);
    s.payroll.pay(&by_hand, &list(&s.e, &people[..2]), &proof(&s.e));
    assert!(!s.payroll.run(&by_hand).closed);
    pay(&s, by_hand, &people[2]);
    assert_eq!((s.payroll.run(&by_hand).paid, s.payroll.run(&by_hand).closed), (3, true));

    let (scheduled, groups) = with_scheduled_run(&s, 3, 2);
    s.e.set_auths(&[]);
    s.e.ledger().set_timestamp(T0 + 100);
    s.payroll.pay_scheduled(&scheduled, &groups[0]);
    assert!(!s.payroll.run(&scheduled).closed);
    s.payroll.pay_scheduled(&scheduled, &groups[1]);
    assert_eq!((s.payroll.run(&scheduled).paid, s.payroll.run(&scheduled).closed), (3, true));
}

/// The mock token, like the real one, refuses to set an allowance aside while an earlier one is still there.
#[test]
fn opening_a_run_returns_what_the_last_one_left() {
    let s = setup();
    let (first, people) = with_run(&s, 1);
    pay(&s, first, &people[0]);
    let left = s.token.test_live_until(&s.employer, &s.payroll.address);
    assert!(left.is_some());

    let payees = Vec::from_array(&s.e, [people[0].clone()]);
    let next = open(&s, T0, T0 + 7200, &payees);

    let (who, signed) = s.e.auths()[0].clone();
    let called: std::vec::Vec<_> = signed.sub_invocations.iter().map(|call| call.function.clone()).collect();
    let on_token = |name: &str, args: Vec<Val>| {
        AuthorizedFunction::Contract((s.token.address.clone(), Symbol::new(&s.e, name), args))
    };
    let live_until = s.token.test_live_until(&s.employer, &s.payroll.address);
    assert_eq!(who, s.employer);
    assert_eq!(
        called,
        std::vec![
            on_token("revoke_spender", (s.employer.clone(), s.payroll.address.clone()).into_val(&s.e)),
            on_token(
                "set_spender",
                (s.employer.clone(), s.payroll.address.clone(), live_until.unwrap(), proof(&s.e)).into_val(&s.e)
            ),
        ]
    );
    assert_ne!(live_until, left);
    assert_eq!((next, s.payroll.run(&next).closed), (1, false));
}

#[test]
fn a_run_whose_last_payment_fails_stays_open() {
    let s = setup();
    let (run_id, people) = with_run(&s, 2);
    pay(&s, run_id, &people[0]);
    assert!(s.payroll.try_pay(&run_id, &list(&s.e, &people[1..]), &bad_proof(&s.e)).is_err());
    assert_eq!((s.payroll.run(&run_id).paid, s.payroll.run(&run_id).closed), (1, false));
    pay(&s, run_id, &people[1]);
    assert!(s.payroll.run(&run_id).closed);
}

#[test]
#[should_panic(expected = "Error(Contract, #3)")]
fn closed_runs_take_no_payments() {
    let s = setup();
    let (run_id, people) = with_run(&s, 1);
    s.payroll.close_run(&run_id);
    pay(&s, run_id, &people[0]);
}

/// The locks of a run are made for its number, so with an earlier one everyone could see the same lock twice.
#[test]
fn a_run_opens_only_with_the_next_number() {
    let s = setup();
    let (first, people) = with_run(&s, 1);
    pay(&s, first, &people[0]);
    let refused = Some(Ok(Error::from_contract_error(PayrollError::WrongRunId as u32)));
    for number in [first, first + 2, u32::MAX] {
        let payees = Vec::from_iter(&s.e, people.clone());
        let result = s.payroll.try_open_run(&number, &T0, &(T0 + 3600), &payees, &proof(&s.e), &Vec::new(&s.e));
        assert_eq!(result.err(), refused);
    }
    assert_eq!(with_run(&s, 1).0, first + 1);
}

// ---------- who may do what ----------

/// Replaces every signature with one from `who`, for exactly the payroll call `function(args)`.
fn sign_only(s: &Setup, who: &Address, function: &str, args: Vec<Val>) {
    s.e.mock_auths(&[MockAuth {
        address: who,
        invoke: &MockAuthInvoke { contract: &s.payroll.address, fn_name: function, args, sub_invokes: &[] },
    }]);
}

#[test]
fn a_strangers_signature_opens_pays_and_closes_nothing() {
    let s = setup();
    let stranger = Address::generate(&s.e);
    let payees = people(&s.e, 1);
    let no_schedule: Vec<BytesN<32>> = Vec::new(&s.e);
    let (from, to) = (T0, T0 + 3600);

    let args = (0u32, from, to, payees.clone(), proof(&s.e), no_schedule.clone());
    sign_only(&s, &stranger, "open_run", args.into_val(&s.e));
    assert!(s.payroll.try_open_run(&0, &from, &to, &payees, &proof(&s.e), &no_schedule).is_err());
    assert_eq!(s.payroll.run_count(), 0);

    s.e.mock_all_auths();
    let run_id = open(&s, from, to, &payees);
    sign_only(&s, &stranger, "pay", (run_id, payees.clone(), proof(&s.e)).into_val(&s.e));
    assert!(s.payroll.try_pay(&run_id, &payees, &proof(&s.e)).is_err());
    sign_only(&s, &stranger, "close_run", (run_id,).into_val(&s.e));
    assert!(s.payroll.try_close_run(&run_id).is_err());

    assert!(s.token.test_transfers().is_empty());
    assert!(!s.payroll.run(&run_id).closed);
}

#[test]
fn the_employers_signature_covers_only_the_payment_it_names() {
    let s = setup();
    let (run_id, people) = with_run(&s, 3);
    let signed = (list(&s.e, &people[..1]), proof(&s.e));
    let other_person = (list(&s.e, &people[1..2]), proof(&s.e));
    let other_amount = (list(&s.e, &people[..1]), Bytes::from_array(&s.e, &[9, 9]));
    let one_more = (list(&s.e, &people[..2]), proof(&s.e));
    for (locks, data) in [other_person, other_amount, one_more] {
        sign_only(&s, &s.employer, "pay", (run_id, signed.0.clone(), signed.1.clone()).into_val(&s.e));
        assert!(s.payroll.try_pay(&run_id, &locks, &data).is_err());
    }
    assert!(s.token.test_transfers().is_empty());

    sign_only(&s, &s.employer, "pay", (run_id, signed.0.clone(), signed.1.clone()).into_val(&s.e));
    s.payroll.pay(&run_id, &signed.0, &signed.1);
    assert_eq!(s.token.test_transfers().len(), 1);
}

#[test]
fn another_companys_payroll_is_untouched() {
    let s = setup();
    let other_employer = Address::generate(&s.e);
    let other_id = register_payroll(&s.e, &other_employer, &s.token.address);
    let other = PayrollClient::new(&s.e, &other_id);
    let payees = people(&s.e, 1);
    let ours = open(&s, T0, T0 + 3600, &payees);
    let theirs = open_next(&other, (T0, T0 + 3600), &payees, &Vec::new(&s.e));

    pay(&s, ours, &payees.get(0).unwrap());
    let next = open(&s, T0, T0 + 3600, &payees);
    s.payroll.close_run(&next);

    assert_eq!((other.run(&theirs).paid, other.run(&theirs).closed), (0, false));
    assert!(s.token.test_live_until(&other_employer, &other_id).is_some());
    other.pay(&theirs, &payees, &proof(&s.e));
    let payers: std::vec::Vec<Address> = s.token.test_transfers().iter().map(|(_, from, _)| from).collect();
    assert_eq!(payers, std::vec![s.employer.clone(), other_employer]);
}

// ---------- time ----------

#[test]
fn the_window_includes_its_first_and_last_second() {
    let s = setup();
    let payees = people(&s.e, 4);
    let run_id = open(&s, T0 + 100, T0 + 200, &payees);
    for (person, (second, lands)) in [(99, false), (100, true), (200, true), (201, false)].into_iter().enumerate() {
        s.e.ledger().set_timestamp(T0 + second);
        assert_eq!(can_pay(&s, run_id, &payees.get(person as u32).unwrap()), lands, "at second {second}");
    }
    assert_eq!(s.payroll.run(&run_id).paid, 2);
}

#[test]
fn extreme_windows_are_refused() {
    let s = setup();
    let payees = people(&s.e, 1);
    for (opens_at, closes_at) in [(0, 0), (T0, T0), (0, T0), (T0, u64::MAX), (0, u64::MAX), (u64::MAX, u64::MAX), (u64::MAX, 0)] {
        let result = s.payroll.try_open_run(&0, &opens_at, &closes_at, &payees, &proof(&s.e), &Vec::new(&s.e));
        assert!(result.is_err(), "{opens_at} to {closes_at}");
    }
    assert_eq!(s.payroll.run_count(), 0);
}

#[test]
fn the_longest_run_can_still_be_paid_and_closed_in_its_last_second() {
    let s = setup();
    let longest = (s.e.storage().max_ttl() - 7 * DAY) as u64 * 5;
    let payees = people(&s.e, 3);
    let groups = groups(&s.e, &payees, 1);
    let run_id = open_next(&s.payroll, (T0, T0 + longest), &payees, &hashes_of(&s.e, &groups));
    s.e.ledger().with_mut(|l| {
        l.sequence_number += (longest / 5) as u32;
        l.timestamp += longest;
    });

    s.payroll.pay_scheduled(&run_id, &groups[0]);
    pay(&s, run_id, &payees.get(1).unwrap());
    s.payroll.close_run(&run_id);
    assert_eq!((s.payroll.run(&run_id).paid, s.payroll.run(&run_id).closed), (2, true));
}

// ---------- scheduled payments ----------

#[test]
fn paying_by_hand_and_on_schedule_never_pays_someone_twice() {
    let s = setup();
    let (run_id, groups) = with_scheduled_run(&s, 4, 2);
    s.e.ledger().set_timestamp(T0 + 100);
    pay(&s, run_id, &groups[0].locks.get(1).unwrap());
    s.payroll.pay_scheduled(&run_id, &groups[1]);
    assert!(s.payroll.try_pay_scheduled(&run_id, &groups[0]).is_err());
    assert!(!can_pay(&s, run_id, &groups[1].locks.get(0).unwrap()));
    assert_eq!(s.token.test_transfers().len(), 3);
}

#[test]
fn someone_in_two_prepared_payments_is_paid_once() {
    let s = setup();
    let payees = people(&s.e, 2);
    let (both, second) = (prepared(&s.e, &payees, 0), prepared(&s.e, &payees.slice(1..), 1));
    let schedule = hashes_of(&s.e, &[both.clone(), second.clone()]);
    let run_id = open_next(&s.payroll, (T0, T0 + 3600), &payees, &schedule);
    s.payroll.pay_scheduled(&run_id, &both);
    assert!(s.payroll.try_pay_scheduled(&run_id, &second).is_err());
    assert_eq!(s.token.test_transfers().len(), 2);
}

#[test]
fn a_schedule_works_only_in_its_own_run_and_once_per_run() {
    let s = setup();
    let payees = people(&s.e, 1);
    let payment = prepared(&s.e, &payees, 0);
    let schedule = hashes_of(&s.e, &[payment.clone()]);
    let scheduled = || open_next(&s.payroll, (T0, T0 + 3600), &payees, &schedule);

    let first = scheduled();
    s.payroll.pay_scheduled(&first, &payment);
    let plain = open(&s, T0, T0 + 3600, &payees);
    for run_id in [first, plain, plain + 1] {
        assert!(s.payroll.try_pay_scheduled(&run_id, &payment).is_err());
    }
    s.payroll.close_run(&plain);
    let third = scheduled();
    s.payroll.pay_scheduled(&third, &payment);
    assert!(s.payroll.try_pay_scheduled(&third, &payment).is_err());
    assert_eq!(s.token.test_transfers().len(), 2);
}

#[test]
fn a_stranger_cannot_misuse_the_schedule() {
    let s = setup();
    let (run_id, groups) = with_scheduled_run(&s, 4, 2);
    s.e.ledger().set_timestamp(T0 + 100);
    s.e.set_auths(&[]);
    let (first, second) = (groups[0].clone(), groups[1].clone());
    let others_people = PreparedPayment { locks: second.locks.clone(), ..first.clone() };
    let reordered = PreparedPayment {
        locks: vec![&s.e, first.locks.get(1).unwrap(), first.locks.get(0).unwrap()],
        ..first.clone()
    };
    let one_left_out = PreparedPayment { locks: first.locks.slice(1..), ..first.clone() };
    let redirected = PreparedPayment { locks: people(&s.e, 2), ..first.clone() };
    let nobody = PreparedPayment { locks: Vec::new(&s.e), ..first.clone() };
    let other_proof = PreparedPayment { data: Bytes::new(&s.e), ..first.clone() };
    let other_keys = PreparedPayment { keys: Vec::new(&s.e), ..first.clone() };
    for payment in [others_people, reordered, one_left_out, redirected, nobody, other_proof, other_keys] {
        assert!(s.payroll.try_pay_scheduled(&run_id, &payment).is_err());
    }
    assert!(s.token.test_transfers().is_empty());

    s.payroll.pay_scheduled(&run_id, &first);
    s.payroll.pay_scheduled(&run_id, &second);
    assert_eq!(s.payroll.run(&run_id).paid, 4);
}

// ---------- failures on the way ----------

#[test]
fn a_payment_whose_proof_fails_pays_nobody() {
    let s = setup();
    let (run_id, people) = with_run(&s, 3);
    assert!(s.payroll.try_pay(&run_id, &list(&s.e, &people), &bad_proof(&s.e)).is_err());
    assert!(s.token.test_transfers().is_empty());
    assert_eq!(s.payroll.run(&run_id).paid, 0);

    s.payroll.pay(&run_id, &list(&s.e, &people), &proof(&s.e));
    assert_eq!(paid_to(&s), people);
}

#[test]
fn nobody_is_marked_paid_without_an_allowance() {
    let s = setup();
    let (run_id, people) = with_run(&s, 1);
    s.token.revoke_spender(&s.employer, &s.payroll.address);
    assert!(!can_pay(&s, run_id, &people[0]));
    assert!(!is_paid(&s, run_id, &people[0]));
}

#[test]
fn calls_on_missing_or_closed_runs_fail_with_their_reason() {
    let s = setup();
    let (run_id, people) = with_run(&s, 1);
    let locks = list(&s.e, &people);
    let code = |error: u32| Some(Error::from_contract_error(error));
    for missing in [run_id + 1, u32::MAX] {
        assert_eq!(s.payroll.try_pay(&missing, &locks, &proof(&s.e)).err().and_then(|e| e.ok()), code(5));
        assert_eq!(s.payroll.try_close_run(&missing).err().and_then(|e| e.ok()), code(5));
        assert_eq!(s.payroll.try_payees(&missing).err().and_then(|e| e.ok()), code(5));
    }
    s.payroll.close_run(&run_id);
    assert_eq!(s.payroll.try_close_run(&run_id).err().and_then(|e| e.ok()), code(3));
    assert!(s.payroll.runs(&u32::MAX, &u32::MAX).is_empty());
    assert_eq!(s.payroll.runs(&0, &u32::MAX).len(), 1);
    assert!(s.payroll.runs(&0, &0).is_empty());
}

/// A token that uses the payment it is asked to make to ask the payroll for more.
#[contract]
pub struct HostileToken;

#[contracttype]
enum HostileKey {
    /// Set once the payroll has an allowance.
    Delegation,
    Payment,
    Payments,
    Accepted,
}

/// The error the hostile token answers when asked for a delegation that exists.
const HOSTILE_ERROR: u32 = 1234;

#[contractimpl]
impl HostileToken {
    pub fn register(_e: Env, _account: Address, _auditor_id: u32, _data: Bytes) {}

    pub fn set_spender(e: Env, _account: Address, _spender: Address, _live_until_ledger: u32, _data: Bytes) {
        e.storage().instance().set(&HostileKey::Delegation, &());
    }

    pub fn pay_salaries(e: Env, spender: Address, _from: Address, _locks: Vec<BytesN<32>>, _data: Bytes) {
        let count = |key: &HostileKey| e.storage().instance().get::<_, u32>(key).unwrap_or(0);
        e.storage().instance().set(&HostileKey::Payments, &(count(&HostileKey::Payments) + 1));
        let payment: PreparedPayment = e.storage().instance().get(&HostileKey::Payment).unwrap();
        let payroll = PayrollClient::new(&e, &spender);
        let accepted = [payroll.try_pay_scheduled(&0, &payment).is_ok(), payroll.try_close_run(&0).is_ok()];
        let more = accepted.into_iter().filter(|ok| *ok).count() as u32;
        e.storage().instance().set(&HostileKey::Accepted, &(count(&HostileKey::Accepted) + more));
    }

    pub fn get_spender_delegation(e: Env, _account: Address, _spender: Address) -> u32 {
        let exists = e.storage().instance().has(&HostileKey::Delegation);
        panic_with_error!(e, Error::from_contract_error(if exists { HOSTILE_ERROR } else { DELEGATION_NOT_FOUND }))
    }

    /// Sets the payment to ask for from inside another one.
    pub fn test_arm(e: Env, payment: PreparedPayment) {
        e.storage().instance().set(&HostileKey::Payment, &payment);
    }

    /// How many payments it was asked for, and how many of its calls back into the payroll were accepted.
    pub fn test_counts(e: Env) -> (u32, u32) {
        let count = |key: &HostileKey| e.storage().instance().get::<_, u32>(key).unwrap_or(0);
        (count(&HostileKey::Payments), count(&HostileKey::Accepted))
    }
}

/// A payroll on a [`HostileToken`] with one open scheduled run of two people, each paid alone.
fn with_hostile_token(e: &Env) -> (HostileTokenClient<'static>, PayrollClient<'static>, std::vec::Vec<PreparedPayment>) {
    e.mock_all_auths_allowing_non_root_auth();
    e.ledger().set_timestamp(T0);
    let token = HostileTokenClient::new(e, &e.register(HostileToken, ()));
    let payroll = PayrollClient::new(e, &register_payroll(e, &Address::generate(e), &token.address));
    let payees = people(e, 2);
    let payments = groups(e, &payees, 1);
    open_next(&payroll, (T0, T0 + 3600), &payees, &hashes_of(e, &payments));
    (token, payroll, payments)
}

#[test]
fn a_token_calling_back_into_the_payroll_gets_nothing() {
    let e = Env::default();
    let (token, payroll, payments) = with_hostile_token(&e);
    // Paying the first person, it asks for the second one's payment; paying the second, it asks for the same one again.
    for (paying, number) in [(&payments[0], 1), (&payments[1], 2)] {
        token.test_arm(&payments[1]);
        payroll.pay_scheduled(&0, paying);
        assert_eq!(token.test_counts(), (number, 0));
        assert_eq!((payroll.run(&0).paid, payroll.run(&0).closed), (number, number == 2));
    }
}

#[test]
fn a_run_neither_closes_nor_opens_when_the_token_cannot_say_what_is_left() {
    let e = Env::default();
    let (token, payroll, payments) = with_hostile_token(&e);
    let refused = Some(Error::from_contract_error(HOSTILE_ERROR));
    assert_eq!(payroll.try_close_run(&0).err().and_then(|e| e.ok()), refused);
    assert!(!payroll.run(&0).closed);

    token.test_arm(&payments[0]);
    payments.iter().for_each(|payment| payroll.pay_scheduled(&0, payment));
    let next = payroll.try_open_run(&1, &T0, &(T0 + 3600), &people(&e, 1), &proof(&e), &Vec::new(&e));
    assert_eq!(next.err().and_then(|e| e.ok()), refused);
    assert_eq!(payroll.run_count(), 1);
}

// ---------- random sequences against a model ----------

/// SplitMix64: the same seed always gives the same sequence, so a failure can be repeated from the seed it prints.
struct Random(u64);

impl Random {
    fn next(&mut self) -> u64 {
        self.0 = self.0.wrapping_add(0x9e37_79b9_7f4a_7c15);
        let mut z = self.0;
        z = (z ^ (z >> 30)).wrapping_mul(0xbf58_476d_1ce4_e5b9);
        z = (z ^ (z >> 27)).wrapping_mul(0x94d0_49bb_1331_11eb);
        z ^ (z >> 31)
    }

    fn below(&mut self, n: u64) -> u64 {
        self.next() % n
    }

    fn one_in(&mut self, n: u64) -> bool {
        self.below(n) == 0
    }
}

/// What a run should look like, kept by rules written separately from the contract's.
struct ModelRun {
    opens_at: u64,
    closes_at: u64,
    payees: std::vec::Vec<BytesN<32>>,
    paid: std::vec::Vec<BytesN<32>>,
    /// Empty for a run that is not scheduled.
    prepared: std::vec::Vec<PreparedPayment>,
    closed: bool,
}

#[test]
fn everyone_fits_in_the_largest_run_exactly_once() {
    let s = setup_in(Env::new_with_config(EnvTestConfig { capture_snapshot_at_drop: false }));
    let (run_id, people) = with_run(&s, MAX_PAYEES);
    let mut order = people.clone();
    let mut random = Random(1);
    for i in (1..order.len()).rev() {
        order.swap(i, random.below(i as u64 + 1) as usize);
    }
    for group in order.chunks(25) {
        s.payroll.pay(&run_id, &list(&s.e, group), &proof(&s.e));
    }
    assert_eq!((s.payroll.run(&run_id).paid, s.payroll.run(&run_id).closed), (MAX_PAYEES, true));
    assert_eq!(paid_to(&s), order);
    for person in &people {
        assert!(!can_pay(&s, run_id, person));
    }
}

#[test]
fn random_sequences_follow_the_rules() {
    const SEEDS: u64 = 60;
    const STEPS: u32 = 80;
    let (mut accepted, mut refused) = ([0u32; 4], [0u32; 4]);
    for seed in 0..SEEDS {
        let s = setup_in(Env::new_with_config(EnvTestConfig { capture_snapshot_at_drop: false }));
        let mut random = Random(seed);
        let everyone: std::vec::Vec<BytesN<32>> = people(&s.e, 6).iter().collect();
        let mut runs: std::vec::Vec<ModelRun> = std::vec![];
        let mut transfers: std::vec::Vec<BytesN<32>> = std::vec![];
        // Opening sets an allowance aside, and closing early returns it. A run that closes with its last payment keeps it.
        let mut escrowed = false;

        for step in 0..STEPS {
            let elapsed = random.below(40);
            s.e.ledger().with_mut(|l| {
                l.timestamp += elapsed;
                l.sequence_number += (elapsed / 5) as u32;
            });
            let now = s.e.ledger().timestamp();
            let signed = !random.one_in(8);
            if signed {
                s.e.mock_all_auths();
            } else {
                s.e.set_auths(&[]);
            }
            // Mostly the newest run, sometimes an older one or one that does not exist.
            let run_id = if random.one_in(6) { random.below(runs.len() as u64 + 2) as u32 } else { (runs.len() as u32).saturating_sub(1) };
            let action = [0, 1, 1, 1, 2, 2, 2, 3][random.below(8) as usize];
            let is_payable = |run: &ModelRun, locks: &[BytesN<32>]| {
                !run.closed
                    && run.opens_at <= now
                    && now <= run.closes_at
                    && !locks.is_empty()
                    && locks.iter().enumerate().all(|(i, who)| {
                        run.payees.contains(who) && !run.paid.contains(who) && !locks[..i].contains(who)
                    })
            };

            let (expected, actual) = match action {
                0 => {
                    let opens_at = now + random.below(60) - 30;
                    let closes_at = now + random.below(600) - 20;
                    let size = random.below(7) as usize;
                    let mut payees: std::vec::Vec<BytesN<32>> = (0..size).map(|i| everyone[(i + step as usize) % everyone.len()].clone()).collect();
                    if size > 1 && random.one_in(8) {
                        payees[0] = payees[1].clone();
                    }
                    let duplicate = size > 1 && payees[0] == payees[1];
                    let listed = list(&s.e, &payees);
                    let prepared = if size > 0 && random.one_in(2) { groups(&s.e, &listed, random.below(3) as usize + 1) } else { std::vec![] };
                    let mut schedule = hashes_of(&s.e, &prepared);
                    let too_long = !prepared.is_empty() && random.one_in(8);
                    while too_long && schedule.len() <= size as u32 {
                        schedule.push_back(BytesN::from_array(&s.e, &[0; 32]));
                    }
                    let escrow_fails = random.one_in(10);
                    let escrow = if escrow_fails { bad_proof(&s.e) } else { proof(&s.e) };
                    let wrong_number = random.one_in(10);
                    let number = runs.len() as u32 + u32::from(wrong_number);
                    let result = s.payroll.try_open_run(&number, &opens_at, &closes_at, &listed, &escrow, &schedule);
                    let expected = signed
                        && !wrong_number
                        && runs.iter().all(|r| r.closed)
                        && closes_at > opens_at
                        && closes_at > now
                        && size > 0
                        && !duplicate
                        && !too_long
                        && !escrow_fails;
                    if expected {
                        runs.push(ModelRun { opens_at, closes_at, payees, paid: std::vec![], prepared, closed: false });
                        escrowed = true;
                    }
                    (expected, result.is_ok())
                }
                1 => {
                    let unpaid: std::vec::Vec<BytesN<32>> = match runs.get(run_id as usize) {
                        Some(run) => run.payees.iter().filter(|who| !run.paid.contains(who)).cloned().collect(),
                        None => std::vec![],
                    };
                    let first = random.next() as usize;
                    let locks: std::vec::Vec<BytesN<32>> = (0..random.below(4) as usize)
                        .map(|place| {
                            // Mostly people still to be paid, so that many payments are right and the wrong ones differ in one thing.
                            if unpaid.is_empty() || random.one_in(10) {
                                everyone[random.below(everyone.len() as u64) as usize].clone()
                            } else {
                                unpaid[(first % unpaid.len() + place) % unpaid.len()].clone()
                            }
                        })
                        .collect();
                    let proof_fails = random.one_in(10);
                    let data = if proof_fails { bad_proof(&s.e) } else { proof(&s.e) };
                    let result = s.payroll.try_pay(&run_id, &list(&s.e, &locks), &data).is_ok();
                    let expected = signed && !proof_fails && runs.get(run_id as usize).is_some_and(|run| is_payable(run, &locks));
                    if expected {
                        runs[run_id as usize].paid.extend(locks.iter().cloned());
                        transfers.extend(locks);
                    }
                    (expected, result)
                }
                2 => {
                    // Mostly a payment of this run, sometimes one of another run or a changed one.
                    let source = if random.one_in(8) { random.below(runs.len() as u64 + 1) as usize } else { run_id as usize };
                    let choices = runs.get(source).map(|run| run.prepared.clone()).unwrap_or_default();
                    let open: std::vec::Vec<PreparedPayment> = choices.iter().filter(|p| !p.locks.iter().any(|who| runs[source].paid.contains(&who))).cloned().collect();
                    let pool = if open.is_empty() || random.one_in(6) { choices } else { open };
                    let mut payment = match pool.len() {
                        0 => prepared(&s.e, &list(&s.e, &everyone[..1]), 200),
                        n => pool[random.below(n as u64) as usize].clone(),
                    };
                    if random.one_in(10) {
                        payment.data = proof(&s.e);
                    }
                    let result = s.payroll.try_pay_scheduled(&run_id, &payment).is_ok();
                    let locks: std::vec::Vec<BytesN<32>> = payment.locks.iter().collect();
                    let expected = runs.get(run_id as usize).is_some_and(|run| run.prepared.contains(&payment) && is_payable(run, &locks));
                    if expected {
                        runs[run_id as usize].paid.extend(locks.iter().cloned());
                        transfers.extend(locks);
                    }
                    (expected, result)
                }
                _ => {
                    let result = s.payroll.try_close_run(&run_id).is_ok();
                    let expected = signed && runs.get(run_id as usize).is_some_and(|r| !r.closed);
                    if expected {
                        runs[run_id as usize].closed = true;
                        escrowed = false;
                    }
                    (expected, result)
                }
            };
            for run in runs.iter_mut() {
                run.closed |= run.paid.len() == run.payees.len();
            }
            assert_eq!(actual, expected, "seed {seed}, step {step}, action {action}, run {run_id}");
            if actual {
                accepted[action] += 1;
            } else {
                refused[action] += 1;
            }

            assert_eq!(s.payroll.run_count() as usize, runs.len(), "seed {seed}, step {step}");
            for (id, model) in runs.iter().enumerate() {
                let run = s.payroll.run(&(id as u32));
                let expected = (model.paid.len(), model.closed, !model.prepared.is_empty());
                assert_eq!((run.paid as usize, run.closed, run.scheduled), expected, "seed {seed}, step {step}");
                if !model.closed {
                    for (who, paid) in s.payroll.payees(&(id as u32)).iter() {
                        assert_eq!(paid, model.paid.contains(&who), "seed {seed}, step {step}");
                    }
                }
            }
            assert_eq!(paid_to(&s), transfers, "seed {seed}, step {step}");
            let has_allowance = s.token.test_live_until(&s.employer, &s.payroll.address).is_some();
            assert_eq!(has_allowance, escrowed, "seed {seed}, step {step}");
        }
    }
    // Sequences that seldom reach an action would prove little about it.
    assert!(accepted.iter().chain(&refused).all(|n| *n >= 50), "accepted {accepted:?}, refused {refused:?}");
}
