extern crate std;

use base64::{prelude::BASE64_URL_SAFE_NO_PAD, Engine as _};
use ed25519_dalek::{Signer as _, SigningKey};
use soroban_sdk::{
    bytesn, contract, contractimpl, contracttype,
    testutils::{Address as _, Events as _, Ledger, MockAuth, MockAuthInvoke},
    token::{StellarAssetClient, TokenClient as AssetClient},
    vec,
    xdr::{FromXdr, ToXdr},
    Address, Bytes, BytesN, Env, Error, Event, IntoVal, InvokeError, Val, Vec,
};
use stellar_confidential::{
    storage::get_address_as_field_element, verifier::CircuitType, ConfidentialTokenError, RegisterData, RegisterPayload,
    SetSpenderData, SetSpenderPayload, TransferData, TransferPayload,
};
use stellar_contract_utils::crypto::grumpkin::{Grumpkin, Point};

use crate::{
    lists,
    tree::{bytes, number, Hasher, Tree, DEPTH},
    Claim, Config, Fee, Joined, KeysPassed, Salary, SalaryClaimed, SalaryLog, SalaryTakenBack, SealaryToken,
    SealaryTokenClient, TokenError, UnclaimedSalary, MAX_KEYS, MAX_SALARIES, SALARY_LENGTH, SEALED_KEY_LENGTH,
};

const USDC: i128 = 10_000_000;
const SALARY_FEE: i128 = USDC / 5;

/// Stands in for the verifier: accepts every proof but [`bad_proof`] and keeps what it was last asked to check.
#[contract]
struct MockVerifier;

#[contracttype]
enum MockKey {
    /// How many salaries, or zero for every other proof, and the public inputs.
    Checked,
}

#[contractimpl]
impl MockVerifier {
    pub fn verify_proof(e: Env, _circuit_type: CircuitType, public_inputs: Bytes, proof: Bytes) -> bool {
        Self::verify_salaries(e, 0, public_inputs, proof)
    }

    pub fn verify_claim(e: Env, public_inputs: Bytes, proof: Bytes) -> bool {
        Self::verify_salaries(e, 0, public_inputs, proof)
    }

    pub fn verify_salaries(e: Env, count: u32, public_inputs: Bytes, proof: Bytes) -> bool {
        e.storage().instance().set(&MockKey::Checked, &(count, public_inputs));
        proof != bad_proof(&e)
    }

    pub fn test_checked(e: Env) -> (u32, Bytes) {
        e.storage().instance().get(&MockKey::Checked).unwrap()
    }
}

/// Stands in for the auditor registry: auditor `n` has the key `n·G`.
#[contract]
struct MockAuditors;

#[contractimpl]
impl MockAuditors {
    pub fn get_key(e: Env, auditor_id: u32) -> BytesN<64> {
        point(&e, auditor_id as u128)
    }
}

struct Setup {
    e: Env,
    token: SealaryTokenClient<'static>,
    usdc: AssetClient<'static>,
    verifier: MockVerifierClient<'static>,
    treasury: Address,
    company: Address,
    payroll: Address,
}

/// What the company deposits, and what it sets aside for its payroll. Both are committed without blinding.
const DEPOSIT: i128 = 1_000 * USDC;
const ESCROW: i128 = 600 * USDC;

const COMPANY_AUDITOR: u32 = 3;
const PAYROLL_KEY: u128 = 1_001;

/// The time at which every test starts and pays, and how long an unclaimed salary then has to wait, in seconds.
const PAID_AT: u64 = 1_800_000_000;
const TAKE_BACK_AFTER: u64 = 365 * 86_400;

/// A company with [`DEPOSIT`], of which [`ESCROW`] is set aside for its payroll until ledger 1000. Deposits are free.
fn setup() -> Setup {
    setup_with(0)
}

/// The same company, on a token that takes `deposit_fee_bps` of each deposit. Its own deposit brings [`DEPOSIT`] less that.
fn setup_with(deposit_fee_bps: u32) -> Setup {
    let e = Env::default();
    // Building the commitments of 25 salaries in the test itself costs more than one transaction may.
    e.cost_estimate().budget().reset_unlimited();
    e.ledger().set_timestamp(PAID_AT);
    e.mock_all_auths();
    let asset = e.register_stellar_asset_contract_v2(Address::generate(&e)).address();
    let (verifier, auditors) = (e.register(MockVerifier, ()), e.register(MockAuditors, ()));
    // A contract can hold USDC without a trustline.
    let treasury = e.register(MockAuditors, ());
    let config = Config {
        underlying: asset.clone(),
        verifier: verifier.clone(),
        auditor_registry: auditors,
        treasury: treasury.clone(),
        salary_fee: SALARY_FEE,
        deposit_fee_bps,
        take_back_after: TAKE_BACK_AFTER,
    };
    let s = Setup {
        token: SealaryTokenClient::new(&e, &e.register(SealaryToken, (config,))),
        usdc: AssetClient::new(&e, &asset),
        verifier: MockVerifierClient::new(&e, &verifier),
        treasury,
        company: Address::generate(&e),
        payroll: Address::generate(&e),
        e,
    };
    let owner = Address::generate(&s.e);
    let holder = s.e.register(MockAuditors, ());
    StellarAssetClient::new(&s.e, &asset).mint(&holder, &DEPOSIT);
    register(&s, &s.company, COMPANY_AUDITOR, 1_000);
    register(&s, &s.payroll, COMPANY_AUDITOR, PAYROLL_KEY);
    register(&s, &owner, 4, 1_002);
    s.token.deposit(&holder, &s.company, &DEPOSIT);
    s.token.merge(&s.company);
    let payload = SetSpenderPayload {
        c_spend_new: point(&s.e, (DEPOSIT - ESCROW) as u128),
        c_a: point(&s.e, ESCROW as u128),
        escrowed_dvk: point(&s.e, 5),
        b_tilde: field(&s.e, 1),
        a_tilde: field(&s.e, 2),
        r_e_point: point(&s.e, 6),
        sigma: field(&s.e, 3),
        sigma_a: field(&s.e, 4),
        v_tilde_aud_s: field(&s.e, 5),
        b_tilde_aud_s: field(&s.e, 6),
        r_tilde_aud_s: field(&s.e, 7),
        r_a_tilde_aud_s: field(&s.e, 8),
    };
    s.token.set_spender(&s.company, &s.payroll, &1_000, &SetSpenderData { payload, proof: proof(&s.e) }.to_xdr(&s.e));
    s
}

/// `n·G`, the commitment to `n` without blinding.
fn point(e: &Env, n: u128) -> Point {
    Grumpkin::mul(e, &Grumpkin::generator(e), n)
}

fn field(e: &Env, n: u32) -> BytesN<32> {
    let mut bytes = [0; 32];
    bytes[28..].copy_from_slice(&n.to_be_bytes());
    BytesN::from_array(e, &bytes)
}

fn proof(e: &Env) -> Bytes {
    Bytes::from_array(e, &[1, 2, 3])
}

fn bad_proof(e: &Env) -> Bytes {
    Bytes::from_array(e, &[0xff])
}

/// Registers `who` with the spending key `key·G` and the viewing key `(key + 5000)·G`.
fn register(s: &Setup, who: &Address, auditor_id: u32, key: u128) {
    let payload = RegisterPayload { y: point(&s.e, key), pvk: point(&s.e, key + 5_000) };
    s.token.register(who, &auditor_id, &RegisterData { payload, proof: proof(&s.e) }.to_xdr(&s.e));
}

/// Someone with an account, to send money to.
fn account(s: &Setup) -> Address {
    let who = Address::generate(&s.e);
    register(s, &who, 10, 100);
    who
}

/// The key of the person whom salary `i` is for.
fn wallet_key(i: u32) -> SigningKey {
    SigningKey::from_bytes(&[i as u8 + 1; 32])
}

fn public_key(e: &Env, i: u32) -> BytesN<32> {
    BytesN::from_array(e, &wallet_key(i).verifying_key().to_bytes())
}

/// The address of that person, from its XDR: the type of the value, the type of the address, the type of the key, the key.
fn person(e: &Env, i: u32) -> Address {
    let mut xdr = Bytes::from_array(e, &[0, 0, 0, 18, 0, 0, 0, 0, 0, 0, 0, 0]);
    xdr.append(public_key(e, i).as_ref());
    Address::from_xdr(e, &xdr).unwrap()
}

/// The salt that hides whom salary `i` is for.
fn salt(e: &Env, i: u32) -> BytesN<32> {
    field(e, 700 + i)
}

fn lock(e: &Env, i: u32) -> BytesN<32> {
    bytes(&lists::lock(&mut Hasher::new(e), &public_key(e, i), &salt(e, i)))
}

/// The locks of the first `n` salaries.
fn locks(s: &Setup, n: u32) -> Vec<BytesN<32>> {
    Vec::from_iter(&s.e, (0..n).map(|i| lock(&s.e, i)))
}

/// The leaf of salary `i` in the list.
fn leaf(s: &Setup, i: u32) -> BytesN<32> {
    let origin = lists::origin(&s.e, &s.company, PAID_AT);
    let commitment = point(&s.e, salary(i) as u128);
    bytes(&lists::salary(&mut Hasher::new(&s.e), &commitment, number(&lock(&s.e, i)), &origin))
}

/// Every level of the tree over `leaves`, lowest first. Each ends with the hash of a part without leaves.
fn levels(e: &Env, leaves: &[BytesN<32>]) -> std::vec::Vec<std::vec::Vec<BytesN<32>>> {
    let hasher = &mut Hasher::new(e);
    let mut level = leaves.to_vec();
    level.push(field(e, 0));
    let mut levels = std::vec![level];
    for _ in 0..DEPTH {
        let below = levels.last().unwrap();
        let empty = below.last().unwrap();
        let mut node = |left, right| bytes(&hasher.hash(1005, &[number(left), number(right)]));
        let mut parents: std::vec::Vec<_> =
            below.chunks(2).map(|pair| node(&pair[0], pair.get(1).unwrap_or(empty))).collect();
        parents.push(node(empty, empty));
        levels.push(parents);
    }
    levels
}

fn root(e: &Env, leaves: &[BytesN<32>]) -> BytesN<32> {
    levels(e, leaves)[DEPTH as usize][0].clone()
}

/// The neighbours of leaf `index` on the way to the root.
fn path(e: &Env, leaves: &[BytesN<32>], index: usize) -> Vec<BytesN<32>> {
    let levels = levels(e, leaves);
    let neighbours = levels[..DEPTH as usize].iter().enumerate().map(|(level, nodes)| {
        nodes.get((index >> level) ^ 1).unwrap_or(nodes.last().unwrap()).clone()
    });
    Vec::from_iter(e, neighbours)
}

/// Salary `i` in stroops.
const fn salary(i: u32) -> i128 {
    (10 + i as i128) * USDC
}

/// The five numbers of salary `i` that only an auditor reads. The last three are for the company's.
fn for_auditors(e: &Env, i: u32) -> [BytesN<32>; 5] {
    [1, 2, 3, 4, 5].map(|n| field(e, 1_000 * (i + 1) + n))
}

/// The note of salary `i`. It is not a number of the circuit, so it can have any value.
fn note(e: &Env, i: u32) -> BytesN<32> {
    BytesN::from_array(e, &[0xff - i as u8; 32])
}

/// What is left in escrow after `count` salaries were paid at once, of which the first `i` are taken out.
fn left(count: u32, i: u32) -> i128 {
    ESCROW - SALARY_FEE * i128::from(count) - (0..i).map(salary).sum::<i128>()
}

/// The `data` of `pay_salaries` for `count` salaries, ending in `proof`.
fn salaries(e: &Env, count: u32, proof: &Bytes) -> Bytes {
    let mut data = Bytes::new(e);
    for i in 0..count {
        data.append(point(e, 5_100 + u128::from(i)).as_ref());
        data.append(point(e, left(count, i + 1) as u128).as_ref());
        data.append(point(e, salary(i) as u128).as_ref());
        data.append(field(e, 200 + i).as_ref());
        data.append(&sealed(e, i));
        for part in for_auditors(e, i) {
            data.append(part.as_ref());
        }
        data.append(note(e, i).as_ref());
    }
    data.append(proof);
    data
}

/// The part of salary `i` that its viewing key opens: the ephemeral key, the hidden amount and the salt.
fn sealed(e: &Env, i: u32) -> Bytes {
    let mut data = Bytes::new(e);
    data.append(point(e, 300 + u128::from(i)).as_ref());
    data.append(field(e, 400 + i).as_ref());
    data.append(field(e, 500 + i).as_ref());
    data
}

/// What the event of salary `i` holds when it is the first one or the next after those before it.
fn event_data(s: &Setup, i: u32) -> Bytes {
    let mut data = sealed(&s.e, i);
    for part in &for_auditors(&s.e, i)[2..] {
        data.append(part.as_ref());
    }
    data.append(note(&s.e, i).as_ref());
    data.append(&place(s, i));
    data
}

/// The leaf of salary `i` and its index, as events hold them.
fn place(s: &Setup, i: u32) -> Bytes {
    let mut place: Bytes = leaf(s, i).into();
    place.extend_from_array(&i.to_be_bytes());
    place
}

/// The public inputs the circuit names for `count` salaries, written out from its source.
fn public_inputs(e: &Env, count: u32) -> Bytes {
    let mut inputs = Bytes::new(e);
    for i in 0..count {
        let points = |inputs: &mut Bytes, ns: &[u128]| ns.iter().for_each(|n| inputs.append(point(e, *n).as_ref()));
        points(&mut inputs, &[left(count, i) as u128]);
        inputs.append(field(e, if i == 0 { 4 } else { 500 + i - 1 }).as_ref());
        points(
            &mut inputs,
            &[
                PAYROLL_KEY,
                5_100 + u128::from(i),
                u128::from(COMPANY_AUDITOR),
                u128::from(COMPANY_AUDITOR),
                left(count, i + 1) as u128,
                salary(i) as u128,
                300 + u128::from(i),
            ],
        );
        for n in [400 + i, 200 + i, 500 + i] {
            inputs.append(field(e, n).as_ref());
        }
        for part in for_auditors(e, i) {
            inputs.append(part.as_ref());
        }
    }
    inputs
}

fn refused<T, C>(result: Result<Result<T, C>, Result<Error, InvokeError>>) -> Option<Error> {
    result.err().and_then(Result::ok)
}

/// One event as the log holds it: its kind and its `parts`.
fn entry(e: &Env, kind: u8, parts: &[Bytes]) -> Bytes {
    let mut entry = Bytes::from_array(e, &[kind]);
    parts.iter().for_each(|part| entry.append(part));
    entry
}

/// The log after `entries`.
fn log(e: &Env, entries: &[Bytes]) -> SalaryLog {
    let digest = entries.iter().fold(BytesN::from_array(e, &[0; 32]), |digest, entry| {
        let mut data = Bytes::from(digest);
        data.append(entry);
        e.crypto().sha256(&data).into()
    });
    SalaryLog { events: entries.len() as u32, digest }
}

/// The log's entries for the first `count` salaries.
fn paid_entries(s: &Setup, count: u32) -> std::vec::Vec<Bytes> {
    let paid_at = Bytes::from_array(&s.e, &PAID_AT.to_be_bytes());
    let parts = |i| [(&s.company).to_xdr(&s.e), sealed(&s.e, i), place(s, i), paid_at.clone()];
    (0..count).map(|i| entry(&s.e, 1, &parts(i))).collect()
}

/// Everything a payment changes: what is set aside, the fees, the log and the root of the list of salaries.
fn balances(s: &Setup) -> (Point, i128, SalaryLog, BytesN<32>) {
    (
        s.token.get_spender_delegation(&s.company, &s.payroll).allowance_commitment,
        s.token.fees(),
        s.token.salary_log(),
        s.token.roots().1,
    )
}

/// The leaves of the first `count` salaries.
fn leaves(s: &Setup, count: u32) -> std::vec::Vec<BytesN<32>> {
    (0..count).map(|i| leaf(s, i)).collect()
}

/// Pays the first `count` salaries.
fn pay(s: &Setup, count: u32) {
    s.token.pay_salaries(&s.payroll, &s.company, &locks(s, count), &salaries(&s.e, count, &proof(&s.e)));
}

/// The payment code of person `i`. The number of its owner is `900 + i`.
fn code(e: &Env, i: u32) -> BytesN<65> {
    let mut code = [2; 65];
    code[33..].copy_from_slice(&field(e, 900 + i).to_array());
    BytesN::from_array(e, &code)
}

/// The signature of person `signer` for the payment code `code`, over the message as the SDK writes it.
fn signature(s: &Setup, signer: u32, code: &BytesN<65>) -> BytesN<64> {
    let text = std::format!(
        "Stellar Signed Message:\nSealary payment code\n\nSign this to receive private salaries at this wallet. It is free and moves no money. Everyone can see that this wallet uses Sealary, and whoever made this code gets the salaries, so sign it only in Sealary.\n\nCode: {}\nToken: {}",
        BASE64_URL_SAFE_NO_PAD.encode(code.to_array()),
        s.token.address.to_string(),
    );
    let hash = s.e.crypto().sha256(&Bytes::from_slice(&s.e, text.as_bytes())).to_array();
    BytesN::from_array(&s.e, &wallet_key(signer).sign(&hash).to_bytes())
}

/// Lets person `i` join.
fn join(s: &Setup, i: u32) {
    let code = code(&s.e, i);
    s.token.join(&person(&s.e, i), &code, &signature(s, i, &code));
}

fn next_ledger(s: &Setup) {
    s.e.ledger().set_sequence_number(s.e.ledger().sequence() + 1);
}

/// What an account reads of money that comes out of the list.
fn receipt(e: &Env, i: u32) -> Bytes {
    let mut data = sealed(e, 100 + i);
    data.append(note(e, 100 + i).as_ref());
    data
}

/// A claim of salary `i` against the lists as they are now, which brings its amount with a blinding of one.
fn claim(s: &Setup, i: u32) -> Claim {
    let (people_root, salaries_root) = s.token.roots();
    Claim {
        people_root,
        salaries_root,
        spent: field(&s.e, 800 + i),
        received: received(s, i),
        data: receipt(&s.e, i),
        proof: proof(&s.e),
    }
}

/// Stands for a commitment that looks different from the one that was paid.
fn received(s: &Setup, i: u32) -> Point {
    point(&s.e, salary(i) as u128 + 1)
}

/// What the company knows of salary `i` when `count` were paid.
fn unclaimed(s: &Setup, i: u32, count: u32) -> UnclaimedSalary {
    UnclaimedSalary {
        person: person(&s.e, i),
        salt: salt(&s.e, i),
        commitment: point(&s.e, salary(i) as u128),
        paid_at: PAID_AT,
        index: i,
        path: path(&s.e, &leaves(s, count), i as usize),
        data: receipt(&s.e, i),
    }
}

// ---------- salaries ----------

#[test]
fn salaries_and_their_fees_come_out_of_what_was_set_aside() {
    for count in [1, 2, 7, MAX_SALARIES] {
        let s = setup();
        pay(&s, count);

        assert_eq!(s.verifier.test_checked(), (count, public_inputs(&s.e, count)));
        let (left_over, fees, salary_log, salaries_root) = balances(&s);
        assert_eq!(left_over, point(&s.e, left(count, count) as u128));
        assert_eq!((fees, salary_log), (SALARY_FEE * i128::from(count), log(&s.e, &paid_entries(&s, count))));
        assert_eq!(salaries_root, root(&s.e, &leaves(&s, count)));
        let delegation = s.token.get_spender_delegation(&s.company, &s.payroll);
        assert_eq!((delegation.a_tilde, delegation.allowance_salt), (field(&s.e, 200 + count - 1), field(&s.e, 500 + count - 1)));
        assert_eq!((delegation.escrowed_dvk, delegation.live_until_ledger), (point(&s.e, 5), 1_000));
    }
}

#[test]
fn each_salary_and_the_fee_have_an_event() {
    let s = setup();
    pay(&s, 2);
    let events = s.e.events().all().filter_by_contract(&s.token.address);
    let salary = |i: u32| Salary { spender: s.payroll.clone(), from: s.company.clone(), data: event_data(&s, i) };
    assert_eq!(
        events,
        std::vec![
            Fee { payer: s.company.clone(), amount: 2 * SALARY_FEE }.to_xdr(&s.e, &s.token.address),
            salary(0).to_xdr(&s.e, &s.token.address),
            salary(1).to_xdr(&s.e, &s.token.address),
        ]
    );
}

#[test]
fn salaries_whose_proof_fails_change_nothing() {
    let s = setup();
    let before = balances(&s);
    let result = s.token.try_pay_salaries(&s.payroll, &s.company, &locks(&s, 3), &salaries(&s.e, 3, &bad_proof(&s.e)));
    assert_eq!(refused(result), Some(ConfidentialTokenError::InvalidProof.into()));
    assert_eq!(balances(&s), before);
}

#[test]
fn the_number_of_salaries_and_their_data_must_match() {
    let s = setup();
    let locks = locks(&s, MAX_SALARIES + 1);
    let good = salaries(&s.e, 2, &proof(&s.e));
    let cases = [
        (0, good.clone()),
        (0, Bytes::new(&s.e)),
        (MAX_SALARIES + 1, salaries(&s.e, MAX_SALARIES + 1, &proof(&s.e))),
        (2, good.slice(..2 * SALARY_LENGTH)),
        (2, good.slice(..SALARY_LENGTH + 3)),
        (3, good),
    ];
    for (count, data) in cases {
        let result = s.token.try_pay_salaries(&s.payroll, &s.company, &locks.slice(..count), &data);
        assert_eq!(refused(result), Some(TokenError::InvalidSalaries.into()), "{count} salaries");
    }
}

#[test]
fn a_number_written_in_a_second_way_is_refused() {
    let s = setup();
    let locks = locks(&s, 1);
    let good = salaries(&s.e, 1, &proof(&s.e));
    let same_lock = vec![&s.e, BytesN::from_array(&s.e, &[0xff; 32])];
    let result = s.token.try_pay_salaries(&s.payroll, &s.company, &same_lock, &good);
    assert_eq!(refused(result), Some(ConfidentialTokenError::NonCanonicalEncoding.into()));
    let note_word = SALARY_LENGTH / 32 - 1;
    for word in 0..note_word {
        let mut data = good.clone();
        for byte in 0..32 {
            data.set(word * 32 + byte, 0xff);
        }
        let result = s.token.try_pay_salaries(&s.payroll, &s.company, &locks, &data);
        let expected: Error =
            if word < 2 { TokenError::InvalidPoint.into() } else { ConfidentialTokenError::NonCanonicalEncoding.into() };
        assert_eq!(refused(result), Some(expected), "word {word}");
    }
}

#[test]
fn a_viewing_key_off_the_curve_is_refused() {
    let s = setup();
    let good = salaries(&s.e, 1, &proof(&s.e));
    let mut off_curve = good.clone();
    off_curve.set(63, good.get(63).unwrap() ^ 1);
    let mut identity = Bytes::from_array(&s.e, &[0; 64]);
    identity.append(&good.slice(64..));
    for data in [off_curve, identity] {
        let result = s.token.try_pay_salaries(&s.payroll, &s.company, &locks(&s, 1), &data);
        assert_eq!(refused(result), Some(TokenError::InvalidPoint.into()));
    }
}

#[test]
fn only_the_payroll_the_company_chose_can_pay() {
    let s = setup();
    let locks = locks(&s, 1);
    let data = salaries(&s.e, 1, &proof(&s.e));
    let stranger = account(&s);
    let result = s.token.try_pay_salaries(&stranger, &s.company, &locks, &data);
    assert_eq!(refused(result), Some(ConfidentialTokenError::DelegationNotFound.into()));

    let args: Vec<Val> = (s.payroll.clone(), s.company.clone(), locks.clone(), data.clone()).into_val(&s.e);
    for signer in [&stranger, &s.company] {
        s.e.mock_auths(&[MockAuth {
            address: signer,
            invoke: &MockAuthInvoke { contract: &s.token.address, fn_name: "pay_salaries", args: args.clone(), sub_invokes: &[] },
        }]);
        assert!(s.token.try_pay_salaries(&s.payroll, &s.company, &locks, &data).is_err());
    }
    assert_eq!(s.token.fees(), 0);
}

#[test]
fn money_set_aside_pays_until_its_last_ledger() {
    let s = setup();
    s.e.ledger().set_sequence_number(1_001);
    let result = s.token.try_pay_salaries(&s.payroll, &s.company, &locks(&s, 2), &salaries(&s.e, 2, &proof(&s.e)));
    assert_eq!(refused(result), Some(ConfidentialTokenError::DelegationExpired.into()));
    s.e.ledger().set_sequence_number(1_000);
    pay(&s, 2);
}

#[test]
fn what_is_left_goes_back_to_the_company() {
    let s = setup();
    pay(&s, 2);
    s.token.revoke_spender(&s.company, &s.payroll);
    let expected = DEPOSIT - ESCROW + left(2, 2);
    assert_eq!(s.token.confidential_balance(&s.company).spendable_commitment, point(&s.e, expected as u128));
}

// ---------- claims ----------

#[test]
fn a_claimed_salary_moves_to_the_account_and_only_once() {
    let s = setup();
    pay(&s, 3);
    let to = account(&s);
    let first = claim(&s, 0);
    assert!(s.token.is_claimable(&to, &first));
    s.token.claim(&to, &first);

    let mut data: Bytes = field(&s.e, 800).into();
    data.append(received(&s, 0).as_ref());
    data.append(&receipt(&s.e, 0));
    let event = SalaryClaimed { to: to.clone(), data }.to_xdr(&s.e, &s.token.address);
    assert_eq!(s.e.events().all().filter_by_contract(&s.token.address), std::vec![event]);
    assert_eq!(s.token.confidential_balance(&to).receiving_commitment, received(&s, 0));
    let mut entries = paid_entries(&s, 3);
    entries.push(entry(&s.e, 2, &[(&to).to_xdr(&s.e), field(&s.e, 800).into()]));
    assert_eq!(s.token.salary_log(), log(&s.e, &entries));

    for account in [&to, &account(&s)] {
        assert!(!s.token.is_claimable(account, &first));
        assert_eq!(refused(s.token.try_claim(account, &first)), Some(TokenError::AlreadyClaimed.into()));
    }
    s.token.claim(&to, &claim(&s, 2));
    let both = Grumpkin::add(&s.e, &received(&s, 0), &received(&s, 2));
    assert_eq!(s.token.confidential_balance(&to).receiving_commitment, both);
}

#[test]
fn a_claim_is_proven_for_its_account_and_everything_in_it() {
    let s = setup();
    pay(&s, 1);
    join(&s, 0);
    let to = account(&s);
    let claim = claim(&s, 0);
    s.token.claim(&to, &claim);

    // The order in which `circuits/claim` names its public inputs.
    let token = s.e.as_contract(&s.token.address, || get_address_as_field_element(&s.e));
    let mut context = (&to).to_xdr(&s.e);
    context.append(&claim.data);
    let mut context = s.e.crypto().sha256(&context).to_array();
    context[0] = 0;
    let mut inputs: Bytes = token.into();
    for part in [&claim.people_root, &claim.salaries_root, &claim.spent] {
        inputs.append(part.as_ref());
    }
    inputs.append(claim.received.as_ref());
    inputs.extend_from_array(&context);
    assert_eq!(s.verifier.test_checked(), (0, inputs));
}

#[test]
fn claims_hold_while_the_lists_grow() {
    let s = setup();
    pay(&s, 1);
    join(&s, 0);
    let to = account(&s);
    let early = claim(&s, 0);
    next_ledger(&s);
    pay(&s, 1);
    for i in 1..lists::ROOTS_KEPT {
        next_ledger(&s);
        join(&s, i);
    }
    assert_ne!(s.token.roots(), (early.people_root.clone(), early.salaries_root.clone()));
    assert!(s.token.is_claimable(&to, &early));

    next_ledger(&s);
    join(&s, lists::ROOTS_KEPT);
    assert_eq!(refused(s.token.try_claim(&to, &early)), Some(TokenError::OutdatedList.into()));
    s.token.claim(&to, &claim(&s, 0));
}

/// Otherwise anyone could make the claims of everyone fail, by joining with 200 new wallets at once.
#[test]
fn many_entries_in_one_ledger_push_out_only_one_root() {
    let s = setup();
    pay(&s, 1);
    join(&s, 0);
    let to = account(&s);
    let early = claim(&s, 0);
    next_ledger(&s);
    for i in 1..=lists::ROOTS_KEPT {
        join(&s, i);
    }
    s.token.claim(&to, &early);
}

/// The network fails a call that touches a key or writes more bytes than its simulation did, and others may change the lists
/// between the two.
#[test]
fn what_a_change_touches_does_not_depend_on_the_lists() {
    let s = setup();
    let touched = || {
        let used = s.e.cost_estimate().resources();
        (used.disk_read_entries + used.memory_read_entries, used.write_entries, used.write_bytes)
    };
    join(&s, 0);
    let first = touched();
    join(&s, 1);
    let second = touched();
    join(&s, 2);
    assert_eq!((second, touched()), (first, first));
}

#[test]
fn only_the_account_itself_adds_a_salary_to_it() {
    let s = setup();
    pay(&s, 1);
    let (to, stranger) = (account(&s), account(&s));
    let claim = claim(&s, 0);
    let sign = |address: &Address| {
        s.e.mock_auths(&[MockAuth {
            address,
            invoke: &MockAuthInvoke {
                contract: &s.token.address,
                fn_name: "claim",
                args: (to.clone(), claim.clone()).into_val(&s.e),
                sub_invokes: &[],
            },
        }]);
    };
    for other in [&stranger, &s.company] {
        sign(other);
        assert!(s.token.try_claim(&to, &claim).is_err());
    }
    assert_eq!(s.token.confidential_balance(&to).receiving_commitment, Grumpkin::identity(&s.e));
    sign(&to);
    s.token.claim(&to, &claim);
    assert_eq!(s.token.confidential_balance(&to).receiving_commitment, received(&s, 0));
}

#[test]
fn a_claim_that_does_not_fit_changes_nothing() {
    let s = setup();
    join(&s, 0);
    pay(&s, 2);
    let to = account(&s);
    let good = claim(&s, 0);
    let with = |start: u32, value: &[u8]| {
        let mut data = good.data.clone();
        value.iter().enumerate().for_each(|(i, byte)| data.set(start + i as u32, *byte));
        Claim { data, ..good.clone() }
    };
    let second_way: Error = ConfidentialTokenError::NonCanonicalEncoding.into();
    let cases = [
        (Claim { proof: bad_proof(&s.e), ..good.clone() }, TokenError::InvalidClaim.into()),
        (Claim { people_root: field(&s.e, 1), ..good.clone() }, TokenError::OutdatedList.into()),
        (Claim { salaries_root: good.people_root.clone(), ..good.clone() }, TokenError::OutdatedList.into()),
        (Claim { spent: BytesN::from_array(&s.e, &[0xff; 32]), ..good.clone() }, second_way),
        (Claim { received: BytesN::from_array(&s.e, &[0xff; 64]), ..good.clone() }, second_way),
        (Claim { data: good.data.slice(1..), ..good.clone() }, TokenError::InvalidClaim.into()),
        (with(0, &[0; 64]), TokenError::InvalidPoint.into()),
        (with(63, &[good.data.get(63).unwrap() ^ 1]), TokenError::InvalidPoint.into()),
        (with(64, &[0xff; 32]), second_way),
        (with(96, &[0xff; 32]), second_way),
    ];
    let before = s.token.salary_log();
    for (claim, error) in cases {
        assert_eq!(refused(s.token.try_claim(&to, &claim)), Some(error));
    }
    assert_eq!(s.token.salary_log(), before);
    assert_eq!(s.token.confidential_balance(&to).receiving_commitment, Grumpkin::identity(&s.e));
}

#[test]
fn a_salary_waits_until_there_is_an_account_for_it() {
    let s = setup();
    pay(&s, 1);
    let to = Address::generate(&s.e);
    let claim = claim(&s, 0);
    assert!(s.token.is_claimable(&to, &claim));
    assert_eq!(refused(s.token.try_claim(&to, &claim)), Some(ConfidentialTokenError::AccountNotRegistered.into()));
    register(&s, &to, 10, 100);
    s.token.claim(&to, &claim);
    assert_eq!(s.token.confidential_balance(&to).receiving_commitment, received(&s, 0));
}

// ---------- joining ----------

#[test]
fn whoever_joins_is_in_the_list_of_people() {
    let s = setup();
    s.e.set_auths(&[]);
    join(&s, 4);
    let code = code(&s.e, 4);
    let event = Joined { person: person(&s.e, 4), signature: signature(&s, 4, &code), code };
    let event = event.to_xdr(&s.e, &s.token.address);
    assert_eq!(s.e.events().all().filter_by_contract(&s.token.address), std::vec![event]);
    join(&s, 6);

    let leaf = |i: u32| bytes(&lists::person(&mut Hasher::new(&s.e), &public_key(&s.e, i), &field(&s.e, 900 + i)));
    assert_eq!(s.token.roots(), (root(&s.e, &[leaf(4), leaf(6)]), root(&s.e, &[])));
    let entries = [4, 6].map(|i| entry(&s.e, 3, &[(&person(&s.e, i)).to_xdr(&s.e), self::code(&s.e, i).into()]));
    assert_eq!(s.token.salary_log(), log(&s.e, &entries));
}

#[test]
fn a_wallet_joins_once_and_only_by_its_own_signature() {
    let s = setup();
    let (someone, good) = (person(&s.e, 0), code(&s.e, 0));
    let other = code(&s.e, 1);
    assert!(s.token.try_join(&someone, &good, &signature(&s, 1, &good)).is_err());
    assert!(s.token.try_join(&someone, &good, &signature(&s, 0, &other)).is_err());
    let contract = Address::generate(&s.e);
    let result = s.token.try_join(&contract, &good, &signature(&s, 0, &good));
    assert_eq!(refused(result), Some(TokenError::InvalidWallet.into()));
    let mut second_way = good.to_array();
    second_way[33..].fill(0xff);
    let second_way = BytesN::from_array(&s.e, &second_way);
    let result = s.token.try_join(&someone, &second_way, &signature(&s, 0, &second_way));
    assert_eq!(refused(result), Some(ConfidentialTokenError::NonCanonicalEncoding.into()));

    join(&s, 0);
    let result = s.token.try_join(&someone, &other, &signature(&s, 0, &other));
    assert_eq!(refused(result), Some(TokenError::AlreadyJoined.into()));
}

#[test]
fn anyone_passes_on_sealed_keys() {
    let s = setup();
    s.e.set_auths(&[]);
    let keys = |length: u32| Bytes::from_slice(&s.e, &std::vec![7; length as usize]);
    let most = MAX_KEYS * SEALED_KEY_LENGTH;
    for length in [0, 1, SEALED_KEY_LENGTH - 1, SEALED_KEY_LENGTH + 1, most + SEALED_KEY_LENGTH] {
        assert_eq!(refused(s.token.try_pass_keys(&keys(length))), Some(TokenError::InvalidKeys.into()));
    }
    s.token.pass_keys(&keys(most));
    let event = KeysPassed { sealed: keys(most) }.to_xdr(&s.e, &s.token.address);
    assert_eq!(s.e.events().all().filter_by_contract(&s.token.address), std::vec![event]);
    assert_eq!(s.token.salary_log(), log(&s.e, &[entry(&s.e, 4, &[keys(most)])]));
}

// ---------- taking a salary back ----------

#[test]
fn a_company_takes_back_a_salary_of_someone_who_never_joined() {
    let s = setup();
    pay(&s, 3);
    let to = account(&s);
    s.e.ledger().set_timestamp(PAID_AT + TAKE_BACK_AFTER);
    let salary = unclaimed(&s, 1, 3);
    s.token.take_back(&s.company, &salary);

    let mut data = Bytes::from_array(&s.e, &1u32.to_be_bytes());
    data.append(salary.commitment.as_ref());
    data.append(&receipt(&s.e, 1));
    let event = SalaryTakenBack { from: s.company.clone(), person: person(&s.e, 1), data }.to_xdr(&s.e, &s.token.address);
    assert_eq!(s.e.events().all().filter_by_contract(&s.token.address), std::vec![event]);
    let amount = point(&s.e, self::salary(1) as u128);
    assert_eq!(s.token.confidential_balance(&s.company).receiving_commitment, amount);
    let mut left = leaves(&s, 3);
    left[1] = field(&s.e, 0);
    assert_eq!(s.token.roots().1, root(&s.e, &left));
    let mut entries = paid_entries(&s, 3);
    entries.push(entry(&s.e, 5, &[(&s.company).to_xdr(&s.e), Bytes::from_array(&s.e, &1u32.to_be_bytes())]));
    assert_eq!(s.token.salary_log(), log(&s.e, &entries));

    let again = s.token.try_take_back(&s.company, &salary);
    assert_eq!(refused(again), Some(TokenError::NotInList.into()));
    s.token.claim(&to, &claim(&s, 0));
}

#[test]
fn a_salary_that_was_taken_back_cannot_be_claimed_as_well() {
    let s = setup();
    pay(&s, 3);
    let to = account(&s);
    join(&s, 0);
    next_ledger(&s);
    let before = claim(&s, 1);
    s.e.ledger().set_timestamp(PAID_AT + TAKE_BACK_AFTER);
    s.token.take_back(&s.company, &unclaimed(&s, 1, 3));
    for same_ledger in [true, false] {
        if !same_ledger {
            next_ledger(&s);
        }
        // Its person is in the new list of people, and the salary is still in the old list of salaries.
        join(&s, if same_ledger { 1 } else { 2 });
        let people_root = s.token.roots().0;
        let both = Claim { people_root, ..before.clone() };
        assert_eq!(refused(s.token.try_claim(&to, &both)), Some(TokenError::OutdatedList.into()));
    }
    s.token.claim(&to, &claim(&s, 2));
}

#[test]
fn claims_hold_while_salaries_are_taken_back() {
    let s = setup();
    pay(&s, 3);
    let to = account(&s);
    join(&s, 0);
    let early = claim(&s, 0);
    s.e.ledger().set_timestamp(PAID_AT + TAKE_BACK_AFTER);
    let first = unclaimed(&s, 1, 3);
    next_ledger(&s);
    s.token.take_back(&s.company, &first);
    let mut left = leaves(&s, 3);
    left[1] = field(&s.e, 0);
    let second = UnclaimedSalary { path: path(&s.e, &left, 2), ..unclaimed(&s, 2, 3) };
    next_ledger(&s);
    s.token.take_back(&s.company, &second);
    s.token.claim(&to, &early);
}

#[test]
fn only_what_is_really_unclaimed_goes_back() {
    let s = setup();
    pay(&s, 3);
    let good = unclaimed(&s, 1, 3);
    s.e.ledger().set_timestamp(PAID_AT + TAKE_BACK_AFTER - 1);
    assert_eq!(refused(s.token.try_take_back(&s.company, &good)), Some(TokenError::TooEarly.into()));
    s.e.ledger().set_timestamp(PAID_AT + TAKE_BACK_AFTER);

    let mut short = good.path.clone();
    short.pop_back();
    let wrong = [
        UnclaimedSalary { person: person(&s.e, 2), ..good.clone() },
        UnclaimedSalary { salt: salt(&s.e, 2), ..good.clone() },
        UnclaimedSalary { commitment: point(&s.e, ESCROW as u128), ..good.clone() },
        UnclaimedSalary { paid_at: PAID_AT - 1, ..good.clone() },
        UnclaimedSalary { index: 0, ..good.clone() },
        UnclaimedSalary { index: 1 + (1 << DEPTH), ..good.clone() },
        UnclaimedSalary { path: short, ..good.clone() },
    ];
    for salary in wrong {
        assert_eq!(refused(s.token.try_take_back(&s.company, &salary)), Some(TokenError::NotInList.into()));
    }
    assert_eq!(refused(s.token.try_take_back(&s.payroll, &good)), Some(TokenError::NotInList.into()));

    join(&s, 1);
    assert_eq!(refused(s.token.try_take_back(&s.company, &good)), Some(TokenError::AlreadyJoined.into()));
    s.e.set_auths(&[]);
    assert!(s.token.try_take_back(&s.company, &unclaimed(&s, 2, 3)).is_err());
}

// ---------- the lists ----------

/// The numbers come from the hash function that the SDK and the circuit use.
#[test]
fn the_hashes_are_those_of_the_circuit() {
    let e = Env::default();
    let hasher = &mut Hasher::new(&e);
    let mut key = [1; 32];
    key[16..].fill(2);
    let key = BytesN::from_array(&e, &key);
    let mut commitment = [0; 64];
    (commitment[31], commitment[63]) = (3, 4);
    let lock = lists::lock(hasher, &key, &field(&e, 7));
    let salary = lists::salary(hasher, &BytesN::from_array(&e, &commitment), lock.clone(), &field(&e, 5));
    let hashes = [lists::person(hasher, &key, &field(&e, 9)), lock, salary].map(|hash| bytes(&hash));
    let expected = [
        bytesn!(&e, 0x09ecc2e7af82e73f038c884a43fc587d82a7f3057a77a5e83a591d06965e282f),
        bytesn!(&e, 0x035fed500fcf54f22d3fde5892c8efe03086e73efec5a68851ec729690f16476),
        bytesn!(&e, 0x005c4e7e9cd63c2254bea39054b6be45f0b2a86c2e05a010952ac8db191ffa56),
    ];
    assert_eq!(hashes, expected);

    let mut tree = Tree::empty(&e);
    tree.add(hasher, Vec::from_iter(&e, (1..=5).map(|n| number(&field(&e, n)))));
    assert_eq!(tree.root, bytesn!(&e, 0x0cf2f12b32e9089e41e9784291c11ddc50c0c5510c061078229f304b162e08d9));
}

#[test]
fn a_tree_comes_out_the_same_however_its_leaves_were_added() {
    let e = Env::default();
    e.cost_estimate().budget().reset_unlimited();
    let hasher = &mut Hasher::new(&e);
    let mut tree = Tree::empty(&e);
    assert_eq!(tree.root, root(&e, &[]));
    let mut leaves = std::vec![];
    for (group, taken_out) in [(1, 0), (1, 1), (3, 2), (25, 29), (2, 31), (8, 5), (1, 40)] {
        let new: std::vec::Vec<BytesN<32>> = (0..group).map(|i| field(&e, 1 + leaves.len() as u32 + i)).collect();
        tree.add(hasher, Vec::from_iter(&e, new.iter().map(number)));
        leaves.extend(new);
        assert_eq!((&tree.root, tree.count), (&root(&e, &leaves), leaves.len() as u32));

        let neighbours = path(&e, &leaves, taken_out as usize);
        let leaf = std::mem::replace(&mut leaves[taken_out as usize], field(&e, 0));
        assert!(!tree.remove(hasher, taken_out, number(&field(&e, 999)), &neighbours));
        assert!(tree.remove(hasher, taken_out, number(&leaf), &neighbours));
        assert_eq!(tree.root, root(&e, &leaves));
    }
}

// ---------- transfers with a fee ----------

const FEE: i128 = USDC / 5;

/// The `data` of a transfer of 50 USDC by the company, which has `DEPOSIT - ESCROW` to spend.
fn transfer(e: &Env, proof: &Bytes) -> Bytes {
    let payload = TransferPayload {
        c_spend_new: point(e, (DEPOSIT - ESCROW - FEE - 50 * USDC) as u128),
        c_transfer: point(e, 50 * USDC as u128),
        r_e_point: point(e, 7),
        v_tilde: field(e, 1),
        b_tilde: field(e, 2),
        sigma: field(e, 3),
        v_tilde_aud_r: field(e, 4),
        r_tilde_aud_r: field(e, 5),
        v_tilde_aud_s: field(e, 6),
        b_tilde_aud_s: field(e, 7),
        r_tilde_aud_s: field(e, 8),
    };
    TransferData { payload, proof: proof.clone() }.to_xdr(e)
}

#[test]
fn a_transfer_with_a_fee_is_proven_on_the_balance_less_the_fee() {
    let s = setup();
    let to = account(&s);
    s.token.transfer_with_fee(&s.company, &to, &FEE, &transfer(&s.e, &proof(&s.e)));

    let (count, inputs) = s.verifier.test_checked();
    assert_eq!((count, inputs.slice(..64)), (0, Bytes::from(point(&s.e, (DEPOSIT - ESCROW - FEE) as u128))));
    assert_eq!(s.token.confidential_balance(&s.company).spendable_commitment, point(&s.e, (DEPOSIT - ESCROW - FEE - 50 * USDC) as u128));
    assert_eq!(s.token.confidential_balance(&to).receiving_commitment, point(&s.e, 50 * USDC as u128));
    assert_eq!(s.token.fees(), FEE);
}

#[test]
fn a_transfer_with_a_fee_that_fails_takes_no_fee() {
    let s = setup();
    let to = account(&s);
    let before =s.token.confidential_balance(&s.company);
    let result = s.token.try_transfer_with_fee(&s.company, &to, &FEE, &transfer(&s.e, &bad_proof(&s.e)));
    assert_eq!(refused(result), Some(ConfidentialTokenError::InvalidProof.into()));
    for fee in [0, -1, i128::MIN] {
        let result = s.token.try_transfer_with_fee(&s.company, &to, &fee, &transfer(&s.e, &proof(&s.e)));
        assert_eq!(refused(result), Some(TokenError::InvalidFee.into()));
    }
    assert_eq!((s.token.confidential_balance(&s.company), s.token.fees()), (before, 0));
}

#[test]
fn the_sender_signs_the_fee() {
    let s = setup();
    let to = account(&s);
    let data = transfer(&s.e, &proof(&s.e));
    let sign = |fee: i128| {
        s.e.mock_auths(&[MockAuth {
            address: &s.company,
            invoke: &MockAuthInvoke {
                contract: &s.token.address,
                fn_name: "transfer_with_fee",
                args: (s.company.clone(), to.clone(), fee, data.clone()).into_val(&s.e),
                sub_invokes: &[],
            },
        }]);
    };
    sign(FEE);
    assert!(s.token.try_transfer_with_fee(&s.company, &to, &(FEE + 1), &data).is_err());
    sign(FEE);
    s.token.transfer_with_fee(&s.company, &to, &FEE, &data);
}

// ---------- fees ----------

#[test]
fn anyone_collects_the_fees_but_only_for_the_treasury() {
    let s = setup();
    pay(&s, 3);
    s.token.transfer_with_fee(&s.company, &account(&s), &FEE, &transfer(&s.e, &proof(&s.e)));
    s.e.set_auths(&[]);
    assert_eq!(s.token.collect_fees(), 3 * SALARY_FEE + FEE);
    assert_eq!(s.token.salary_log(), log(&s.e, &paid_entries(&s, 3)));
    assert_eq!(s.usdc.balance(&s.treasury), 3 * SALARY_FEE + FEE);
    assert_eq!(s.usdc.balance(&s.token.address), DEPOSIT - 3 * SALARY_FEE - FEE);
    assert_eq!((s.token.collect_fees(), s.token.fees()), (0, 0));
}

#[test]
fn a_token_needs_fees_that_make_sense() {
    let s = setup_with(DEPOSIT_FEE_BPS);
    let config = s.token.config();
    assert_eq!((config.salary_fee, config.deposit_fee_bps), (SALARY_FEE, DEPOSIT_FEE_BPS));
    for (salary_fee, deposit_fee_bps) in [(0, 25), (-1, 25), (SALARY_FEE, 10_001)] {
        let config = Config { salary_fee, deposit_fee_bps, ..config.clone() };
        let register = std::panic::AssertUnwindSafe(|| s.e.register(SealaryToken, (config,)));
        assert!(std::panic::catch_unwind(register).is_err());
    }
}

// ---------- deposit fees ----------

/// 0.25%.
const DEPOSIT_FEE_BPS: u32 = 25;

/// Someone with `amount` stroops of public USDC.
fn holder(s: &Setup, amount: i128) -> Address {
    let who = s.e.register(MockAuditors, ());
    StellarAssetClient::new(&s.e, &s.usdc.address).mint(&who, &amount);
    who
}

/// Deposits `amount` for `to`, and returns the fee that was taken and what `to` received.
fn deposited(s: &Setup, to: &Address, amount: i128) -> (i128, Point) {
    let from = holder(s, amount);
    let before = s.token.fees();
    s.token.merge(to);
    s.token.deposit(&from, to, &amount);
    assert_eq!(s.usdc.balance(&from), 0);
    (s.token.fees() - before, s.token.confidential_balance(to).receiving_commitment)
}

#[test]
fn a_deposit_brings_what_is_left_after_the_fee() {
    let s = setup_with(DEPOSIT_FEE_BPS);
    let to = account(&s);
    for (amount, fee) in [(1_000 * USDC, 5 * USDC / 2), (USDC, 25_000), (400, 1), (399, 0), (0, 0)] {
        assert_eq!(deposited(&s, &to, amount), (fee, point(&s.e, (amount - fee) as u128)), "{amount} stroops");
    }
    let from = holder(&s, USDC);
    for amount in [-1, -USDC] {
        let result = s.token.try_deposit(&from, &to, &amount);
        assert_eq!(refused(result), Some(ConfidentialTokenError::NegativeAmount.into()));
    }
    let too_much = s.token.try_deposit(&from, &to, &(2 * USDC));
    assert!(too_much.is_err());
    assert_eq!(s.usdc.balance(&from), USDC);
}

#[test]
fn salary_fees_lower_the_next_deposit_fees_until_they_are_used_up() {
    let s = setup_with(DEPOSIT_FEE_BPS);
    pay(&s, 3);
    // Three salaries cost 0.60 USDC, and 0.25% of 200 USDC is 0.50.
    let cent = USDC / 100;
    for (credit, fee) in [(60 * cent, 0), (10 * cent, 40 * cent), (0, 50 * cent)] {
        assert_eq!(s.token.fee_credit(&s.company), credit);
        assert_eq!(deposited(&s, &s.company, 200 * USDC), (fee, point(&s.e, (200 * USDC - fee) as u128)));
    }
}

#[test]
fn salary_fees_lower_only_the_fees_of_the_account_that_paid_them() {
    let s = setup_with(DEPOSIT_FEE_BPS);
    pay(&s, 3);
    let (fee, _) = deposited(&s, &account(&s), 200 * USDC);
    assert_eq!((fee, s.token.fee_credit(&s.company)), (USDC / 2, 3 * SALARY_FEE));
}

#[test]
fn a_failed_payment_lowers_no_deposit_fee() {
    let s = setup_with(DEPOSIT_FEE_BPS);
    let data = salaries(&s.e, 3, &bad_proof(&s.e));
    assert!(s.token.try_pay_salaries(&s.payroll, &s.company, &locks(&s, 3), &data).is_err());
    assert_eq!(s.token.fee_credit(&s.company), 0);
}

#[test]
fn deposit_fees_go_to_the_treasury_and_leave_every_balance_covered() {
    let s = setup_with(DEPOSIT_FEE_BPS);
    let fees = DEPOSIT / 400;
    assert_eq!(s.token.collect_fees(), fees);
    assert_eq!((s.usdc.balance(&s.treasury), s.usdc.balance(&s.token.address)), (fees, DEPOSIT - fees));
}
