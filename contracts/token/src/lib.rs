//! cUSDC: OpenZeppelin's confidential token over Circle's USDC, with fees and hidden salaries. `pay_salaries` adds up to 25
//! salaries to one list, each locked to a Stellar address that nobody can read there. Whoever owns that address takes it out
//! with `claim`, which does not tell which one it was. There is no admin, and nothing can be changed after creation.
#![no_std]

use core::ops::Range;

use soroban_sdk::{
    contract, contractclient, contracterror, contractevent, contractimpl, contracttype, panic_with_error,
    token::TokenClient, xdr::ToXdr, Address, Bytes, BytesN, Env, Vec,
};
use stellar_confidential::{
    auditor::ConfidentialAuditorClient,
    storage::{self, ConfidentialTokenStorageKey},
    ConfidentialAccount, ConfidentialToken, ConfidentialTokenError, NoHooks, SpenderDelegation, TransferData,
};
use stellar_contract_utils::crypto::grumpkin::{Grumpkin, Point};

use crate::{
    join::OWNER,
    lists::List,
    tree::{bytes, number, Hasher},
};

mod join;
mod lists;
mod tree;

/// What this contract calls on the verifier besides the token library's own `verify_proof`.
#[contractclient(name = "SalariesVerifierClient")]
pub trait SalariesVerifierInterface {
    fn verify_salaries(e: Env, count: u32, public_inputs: Bytes, proof: Bytes) -> bool;
    fn verify_claim(e: Env, public_inputs: Bytes, proof: Bytes) -> bool;
}

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum TokenError {
    /// A fixed fee is zero or negative, or the deposit fee is above 100%.
    InvalidFee = 1,
    /// One call pays 1 to 25 salaries, with [`SALARY_LENGTH`] bytes for each and then the proof.
    InvalidSalaries = 2,
    /// A contract has no key to sign with, so it cannot join.
    InvalidWallet = 3,
    /// A key that comes with a salary or a claim is not a point of the curve.
    InvalidPoint = 4,
    /// This address has joined, so its payment code stays and nobody takes its salaries back.
    AlreadyJoined = 5,
    /// The proof does not show that a salary may be claimed, or something was changed after it was made.
    InvalidClaim = 6,
    /// This salary was claimed before.
    AlreadyClaimed = 7,
    /// The proof is about lists that have changed too often since, or about two that a salary was taken back in between.
    OutdatedList = 8,
    /// A company cannot take this salary back yet.
    TooEarly = 9,
    /// The company did not pay such a salary, or took it back.
    NotInList = 10,
    /// A list has no room left.
    ListFull = 11,
    /// One call passes on 1 to 50 keys of [`SEALED_KEY_LENGTH`] bytes.
    InvalidKeys = 12,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Config {
    /// The asset contract of the USDC that the private balances stand for.
    pub underlying: Address,
    pub verifier: Address,
    pub auditor_registry: Address,
    /// The only address the fees can go to.
    pub treasury: Address,
    /// What the company pays for each salary, in stroops of USDC. Its next deposit fees are lower by as much.
    pub salary_fee: i128,
    /// The fee on USDC that enters a private balance, in hundredths of a percent.
    pub deposit_fee_bps: u32,
    /// Seconds after which a company may take back a salary of someone who never joined.
    pub take_back_after: u64,
}

#[contracttype]
enum DataKey {
    Treasury,
    SalaryFee,
    DepositFeeBps,
    TakeBackAfter,
    /// The salary fees that an account paid and that no deposit fee was lowered by yet, in stroops of USDC.
    FeeCredit(Address),
    /// [`Totals`], apart from the instance, which would otherwise be rewritten by every payment.
    Totals,
    /// Set once this Stellar address has joined.
    Joined(Address),
    /// Set once the salary with this number was claimed. Only its owner can tell which salary the number stands for.
    Spent(BytesN<32>),
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
struct Totals {
    /// Fees taken and not collected yet, in stroops of USDC.
    fees: i128,
    log: SalaryLog,
}

/// Stands for all [`Salary`], [`SalaryClaimed`], [`Joined`], [`KeysPassed`] and [`SalaryTakenBack`] events so far, in order.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct SalaryLog {
    pub events: u32,
    /// The SHA-256 hash of the digest before the last event, the number of its [`Entry`] and what that says it holds.
    /// Before the first event it is zero.
    pub digest: BytesN<32>,
}

/// What the log holds of each kind of event. Addresses are XDR.
#[repr(u8)]
enum Entry {
    /// The company, the event's data without the numbers for auditors, and the time of the payment.
    Salary = 1,
    /// The account, and the number that is spent.
    Claim = 2,
    /// The address and its payment code.
    Join = 3,
    /// The sealed keys.
    Keys = 4,
    /// The company, and the index of the salary.
    TakeBack = 5,
}

/// The claim of one salary, without a word about which one.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Claim {
    /// The roots of the two lists that the proof is about.
    pub people_root: BytesN<32>,
    pub salaries_root: BytesN<32>,
    /// The same number for every claim of this salary.
    pub spent: BytesN<32>,
    /// The commitment to its amount, which the owner made look different from the one that was paid.
    pub received: BytesN<64>,
    /// [`SEALED`] and [`NOTE`] in the form that the owner's account reads. The contract cannot check them.
    pub data: Bytes,
    pub proof: Bytes,
}

/// What a company knows of a salary it paid, by which it takes the salary back.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct UnclaimedSalary {
    /// The Stellar address it is locked to.
    pub person: Address,
    pub salt: BytesN<32>,
    pub commitment: BytesN<64>,
    /// Unix time of the ledger that paid it.
    pub paid_at: u64,
    pub index: u32,
    /// Its neighbours in the list on the way to the root.
    pub path: Vec<BytesN<32>>,
    /// Like `data` of a [`Claim`], for the company's account.
    pub data: Bytes,
}

/// A public fee that `payer` paid out of private USDC.
#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Fee {
    #[topic]
    pub payer: Address,
    pub amount: i128,
}

/// One salary. `data` holds its [`SEALED`], [`FOR_COMPANY_AUDITOR`] and [`NOTE`] bytes, its leaf in the list, and its index
/// there. It has no field names, because 25 events with names do not fit in a transaction.
#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Salary {
    #[topic]
    pub spender: Address,
    #[topic]
    pub from: Address,
    pub data: Bytes,
}

/// Some salary went to the account `to`. `data` is `spent`, `received` and `data` of the [`Claim`]. An auditor of the account
/// checks the amount that its owner wrote there against `received`.
#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct SalaryClaimed {
    #[topic]
    pub to: Address,
    pub data: Bytes,
}

/// A salary of `person`, who never joined, went back to the company `from`. `data` is `index`, `commitment` and `data` of the
/// [`UnclaimedSalary`].
#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct SalaryTakenBack {
    #[topic]
    pub from: Address,
    #[topic]
    pub person: Address,
    pub data: Bytes,
}

/// The Stellar address `person` can claim salaries from now on, and gets keys at its payment `code`. With the `signature`,
/// nobody has to trust the server that this event comes from.
#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Joined {
    #[topic]
    pub person: Address,
    pub code: BytesN<65>,
    pub signature: BytesN<64>,
}

/// Keys that let people read what they were paid, each sealed for the payment code of one of them. Nothing tells for whom,
/// or which company passed them on.
#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct KeysPassed {
    pub sealed: Bytes,
}

/// The most salaries one call pays.
pub const MAX_SALARIES: u32 = 25;

/// The most keys one call passes on.
pub const MAX_KEYS: u32 = 50;
/// A short curve point, and then a key, the company it is from and the tag of the cipher that hides both.
pub const SEALED_KEY_LENGTH: u32 = 113;

/// All of an amount, in hundredths of a percent.
const ALL_BPS: u32 = 10_000;

/// Bytes of one salary in `pay_salaries`: the viewing key that was made for it, the fields of the library's
/// `SpenderTransferPayload` with `a_tilde_new` moved before `r_e_point`, and a note.
const SALARY_LENGTH: u32 = 544;
const VIEWING_KEY: Range<u32> = 0..64;
/// The numbers that the proof is about.
const PROVEN: Range<u32> = 64..512;
const C_A_NEW: Range<u32> = 64..128;
const C_TRANSFER: Range<u32> = 128..192;
const A_TILDE_NEW: Range<u32> = 192..224;
const R_E_POINT_AND_V_TILDE: Range<u32> = 224..320;
const SIGMA_A_NEW: Range<u32> = 320..352;
const SIGMA_A_NEW_AND_AUDITORS: Range<u32> = 320..512;
/// The ephemeral key, the hidden amount and the salt: all that the viewing key needs to read the amount.
const SEALED: Range<u32> = 224..352;
/// The same numbers again for the recipient's auditor are left out, because that is the company's own auditor here.
const FOR_COMPANY_AUDITOR: Range<u32> = 416..512;
/// Who the salary is for, sealed for the company's auditor. The contract cannot check it.
const NOTE: Range<u32> = 512..544;

/// Bytes of what an account reads of money that comes out of the list: [`SEALED`], and a note for its auditor.
const RECEIPT_LENGTH: u32 = 160;
const RECEIPT_KEY: Range<u32> = 0..64;
const RECEIPT_NUMBERS: Range<u32> = 64..128;

/// Where the Ed25519 key is in the XDR of a wallet's address, and what comes before it: the types of the value, the address
/// and the key. Another kind of address with the same key would be a second person with the same salaries.
const WALLET_KEY: Range<u32> = 12..44;
const WALLET_XDR_START: [u8; 12] = [0, 0, 0, 18, 0, 0, 0, 0, 0, 0, 0, 0];

const DAY_IN_LEDGERS: u32 = 17280;
const EXTEND_AMOUNT: u32 = 30 * DAY_IN_LEDGERS;
const TTL_THRESHOLD: u32 = EXTEND_AMOUNT - DAY_IN_LEDGERS;

#[contract]
pub struct SealaryToken;

#[contractimpl]
impl SealaryToken {
    pub fn __constructor(e: &Env, config: Config) {
        if config.salary_fee <= 0 || config.deposit_fee_bps > ALL_BPS {
            panic_with_error!(e, TokenError::InvalidFee);
        }
        storage::set_underlying_asset(e, &config.underlying);
        storage::set_verifier(e, &config.verifier);
        storage::set_auditor(e, &config.auditor_registry);
        storage::set_address_as_field_element(e);
        e.storage().instance().set(&DataKey::Treasury, &config.treasury);
        e.storage().instance().set(&DataKey::SalaryFee, &config.salary_fee);
        e.storage().instance().set(&DataKey::DepositFeeBps, &config.deposit_fee_bps);
        e.storage().instance().set(&DataKey::TakeBackAfter, &config.take_back_after);
        lists::init(e);
    }

    /// Pays one salary for each of `locks` out of what `from` set aside for `spender`, and takes the fee for each from there
    /// too. `data` is [`SALARY_LENGTH`] bytes for each, in order, and then one proof for all of them. The first is proven
    /// against the money set aside less the whole fee, and each later one against what the one before it leaves.
    pub fn pay_salaries(e: &Env, spender: Address, from: Address, locks: Vec<BytesN<32>>, data: Bytes) {
        spender.require_auth();
        extend_instance(e);
        let count = locks.len();
        if count == 0 || count > MAX_SALARIES || data.len() <= count * SALARY_LENGTH {
            panic_with_error!(e, TokenError::InvalidSalaries);
        }
        let mut delegation = storage::get_spender_delegation(e, &from, &spender);
        if e.ledger().sequence() > delegation.live_until_ledger {
            panic_with_error!(e, ConfidentialTokenError::DelegationExpired);
        }
        let salary_fee: i128 = e.storage().instance().get(&DataKey::SalaryFee).expect("set in constructor");
        let fee = salary_fee * i128::from(count);
        delegation.allowance_commitment = take_fee(e, &from, &delegation.allowance_commitment, fee);
        write_fee_credit(e, &from, read_fee_credit(e, &from) + fee);
        let mut totals = totals(e);
        let mut list = lists::read(e, List::Salaries);
        if !list.has_room(count) {
            panic_with_error!(e, TokenError::ListFull);
        }
        let hasher = &mut Hasher::new(e);
        let paid_at = e.ledger().timestamp();
        let origin = lists::origin(e, &from, paid_at);
        let time = Bytes::from_array(e, &paid_at.to_be_bytes());

        let auditor = ConfidentialAuditorClient::new(e, &storage::get_auditor(e))
            .get_key(&storage::get_account(e, &from).auditor_id);
        let spending_key = storage::get_account(e, &spender).spending_public_key;
        let company = xdr(e, &from);
        let mut inputs = Bytes::new(e);
        let mut leaves = Vec::new(e);
        for (position, lock) in locks.iter().enumerate() {
            let start = position as u32 * SALARY_LENGTH;
            let salary = data.slice(start..start + SALARY_LENGTH);
            let viewing_key: Point = fixed(&salary.slice(VIEWING_KEY));
            assert_point(e, &viewing_key);
            assert_canonical(e, lock.as_ref());
            assert_canonical(e, &salary.slice(PROVEN));

            // The order in which the circuit names its public inputs. The recipient's auditor is the company's.
            inputs.append(delegation.allowance_commitment.as_ref());
            inputs.append(delegation.allowance_salt.as_ref());
            inputs.append(spending_key.as_ref());
            inputs.append(viewing_key.as_ref());
            inputs.append(auditor.as_ref());
            inputs.append(auditor.as_ref());
            inputs.append(&salary.slice(C_A_NEW));
            inputs.append(&salary.slice(C_TRANSFER));
            inputs.append(&salary.slice(R_E_POINT_AND_V_TILDE));
            inputs.append(&salary.slice(A_TILDE_NEW));
            inputs.append(&salary.slice(SIGMA_A_NEW_AND_AUDITORS));

            delegation.allowance_commitment = fixed(&salary.slice(C_A_NEW));
            delegation.a_tilde = fixed(&salary.slice(A_TILDE_NEW));
            delegation.allowance_salt = fixed(&salary.slice(SIGMA_A_NEW));

            let leaf = lists::salary(hasher, &fixed(&salary.slice(C_TRANSFER)), number(&lock), &origin);
            let mut place: Bytes = bytes(&leaf).into();
            place.extend_from_array(&(list.count + position as u32).to_be_bytes());
            leaves.push_back(leaf);
            let sealed = salary.slice(SEALED);
            totals.log = logged(e, &totals.log, Entry::Salary, &[&company, &sealed, &place, &time]);
            let mut event = sealed;
            event.append(&salary.slice(FOR_COMPANY_AUDITOR));
            event.append(&salary.slice(NOTE));
            event.append(&place);
            Salary { spender: spender.clone(), from: from.clone(), data: event }.publish(e);
        }
        let proof = data.slice(count * SALARY_LENGTH..);
        if !SalariesVerifierClient::new(e, &storage::get_verifier(e)).verify_salaries(&count, &inputs, &proof) {
            panic_with_error!(e, ConfidentialTokenError::InvalidProof);
        }
        list.add(hasher, leaves);
        lists::write(e, List::Salaries, &list);
        write_totals(e, &totals);
        write_delegation(e, &from, &spender, &delegation);
    }

    /// Lets the Stellar address `person` claim what was and will be paid to it. The wallet signs its payment `code`, as a
    /// message, and it can do so only once. The signature is all that counts, so anyone may send this.
    pub fn join(e: &Env, person: Address, code: BytesN<65>, signature: BytesN<64>) {
        extend_instance(e);
        let wallet = wallet_key(e, &person);
        if has_joined(e, &person) {
            panic_with_error!(e, TokenError::AlreadyJoined);
        }
        e.crypto().ed25519_verify(&wallet, &join::signed_hash(e, &code), &signature);
        let code_bytes: &Bytes = code.as_ref();
        let owner: BytesN<32> = fixed(&code_bytes.slice(OWNER as u32..));
        assert_canonical(e, owner.as_ref());

        let mut list = lists::read(e, List::People);
        if !list.has_room(1) {
            panic_with_error!(e, TokenError::ListFull);
        }
        let hasher = &mut Hasher::new(e);
        let leaf = lists::person(hasher, &wallet, &owner);
        list.add(hasher, Vec::from_array(e, [leaf]));
        lists::write(e, List::People, &list);
        set_forever(e, &DataKey::Joined(person.clone()));
        log(e, Entry::Join, &[&xdr(e, &person), code_bytes]);
        Joined { person, code, signature }.publish(e);
    }

    /// Publishes keys that are `sealed` for the people they are for. Anyone may send them, so that no company has to show
    /// up beside a person who just joined.
    pub fn pass_keys(e: &Env, sealed: Bytes) {
        extend_instance(e);
        let count = sealed.len() / SEALED_KEY_LENGTH;
        if count == 0 || count > MAX_KEYS || sealed.len() != count * SEALED_KEY_LENGTH {
            panic_with_error!(e, TokenError::InvalidKeys);
        }
        log(e, Entry::Keys, &[&sealed]);
        KeysPassed { sealed }.publish(e);
    }

    /// Moves one salary to the receiving balance of the account `to`. The account authorizes it, because an amount that its
    /// owner cannot read would lock its balance.
    pub fn claim(e: &Env, to: Address, claim: Claim) {
        to.require_auth();
        extend_instance(e);
        let mut account = storage::get_account(e, &to);
        if let Err(problem) = check_claim(e, &to, &claim) {
            panic_with_error!(e, problem);
        }
        set_forever(e, &DataKey::Spent(claim.spent.clone()));
        account.receiving_commitment = Grumpkin::add(e, &account.receiving_commitment, &claim.received);
        write_account(e, &to, &account);
        log(e, Entry::Claim, &[&xdr(e, &to), claim.spent.as_ref()]);
        let mut data: Bytes = claim.spent.into();
        data.append(claim.received.as_ref());
        data.append(&claim.data);
        SalaryClaimed { to, data }.publish(e);
    }

    /// Whether `claim` would bring a salary to `to`, which does not have to be an account yet.
    pub fn is_claimable(e: &Env, to: Address, claim: Claim) -> bool {
        check_claim(e, &to, &claim).is_ok()
    }

    /// Moves a salary back to the receiving balance of the company `from` that paid it. This works only while its person has
    /// not joined, since nobody can tell afterwards whether it was claimed. Everyone then sees who it was meant for.
    pub fn take_back(e: &Env, from: Address, salary: UnclaimedSalary) {
        from.require_auth();
        extend_instance(e);
        let UnclaimedSalary { person, salt, commitment, paid_at, index, path, data } = salary;
        if has_joined(e, &person) {
            panic_with_error!(e, TokenError::AlreadyJoined);
        }
        let wait: u64 = e.storage().instance().get(&DataKey::TakeBackAfter).expect("set in constructor");
        if e.ledger().timestamp() < paid_at.saturating_add(wait) {
            panic_with_error!(e, TokenError::TooEarly);
        }
        assert_receipt(e, &data);
        assert_canonical(e, commitment.as_ref());
        let hasher = &mut Hasher::new(e);
        let lock = lists::lock(hasher, &wallet_key(e, &person), &salt);
        let leaf = lists::salary(hasher, &commitment, lock, &lists::origin(e, &from, paid_at));
        let mut list = lists::read(e, List::Salaries);
        if !list.remove(hasher, index, leaf, &path) {
            panic_with_error!(e, TokenError::NotInList);
        }
        lists::write_taken_back(e, &list);
        let mut account = storage::get_account(e, &from);
        account.receiving_commitment = Grumpkin::add(e, &account.receiving_commitment, &commitment);
        write_account(e, &from, &account);
        let mut event = Bytes::from_array(e, &index.to_be_bytes());
        log(e, Entry::TakeBack, &[&xdr(e, &from), &event]);
        event.append(commitment.as_ref());
        event.append(&data);
        SalaryTakenBack { from, person, data: event }.publish(e);
    }

    /// Sends a hidden amount like `confidential_transfer` and takes `fee` stroops, which anyone can see, from the same
    /// private balance. The proof in `data` is made against that balance less the fee.
    pub fn transfer_with_fee(e: &Env, from: Address, to: Address, fee: i128, data: Bytes) {
        from.require_auth();
        extend_instance(e);
        if fee <= 0 {
            panic_with_error!(e, TokenError::InvalidFee);
        }
        let mut sender = storage::get_account(e, &from);
        sender.spendable_commitment = take_fee(e, &from, &sender.spendable_commitment, fee);
        write_account(e, &from, &sender);
        let TransferData { payload, proof } = storage::decode_data(e, &data);
        storage::confidential_transfer(e, &from, &to, &payload, &proof);
    }

    /// How much lower the next deposit fees of `account` are, in stroops of USDC, because of the salaries it paid.
    pub fn fee_credit(e: &Env, account: Address) -> i128 {
        read_fee_credit(e, &account)
    }

    /// Moves the fees taken so far to the treasury and returns how much that was. Anyone can call it.
    pub fn collect_fees(e: &Env) -> i128 {
        let Totals { fees, log } = totals(e);
        write_totals(e, &Totals { fees: 0, log });
        let Config { underlying, treasury, .. } = Self::config(e);
        TokenClient::new(e, &underlying).transfer(&e.current_contract_address(), &treasury, &fees);
        fees
    }

    /// The fees taken and not collected yet, in stroops of USDC.
    pub fn fees(e: &Env) -> i128 {
        totals(e).fees
    }

    /// Everything that happened to salaries so far. Whoever got the events from a server can tell from it that some are
    /// missing or changed.
    pub fn salary_log(e: &Env) -> SalaryLog {
        totals(e).log
    }

    /// The roots of the list of people and of the list of salaries, in this order.
    pub fn roots(e: &Env) -> (BytesN<32>, BytesN<32>) {
        (lists::read(e, List::People).root, lists::read(e, List::Salaries).root)
    }

    pub fn config(e: &Env) -> Config {
        extend_instance(e);
        Config {
            underlying: storage::get_underlying_asset(e),
            verifier: storage::get_verifier(e),
            auditor_registry: storage::get_auditor(e),
            treasury: e.storage().instance().get(&DataKey::Treasury).expect("set in constructor"),
            salary_fee: e.storage().instance().get(&DataKey::SalaryFee).expect("set in constructor"),
            deposit_fee_bps: e.storage().instance().get(&DataKey::DepositFeeBps).expect("set in constructor"),
            take_back_after: e.storage().instance().get(&DataKey::TakeBackAfter).expect("set in constructor"),
        }
    }
}

#[contractimpl(contracttrait)]
impl ConfidentialToken for SealaryToken {
    type Hooks = NoHooks;

    /// Takes `amount` stroops of USDC from `from` and adds them, less the deposit fee, to the receiving balance of `to`. Both
    /// numbers are public either way, so the fee tells nobody more. The event names what `to` gets.
    fn deposit(e: &Env, from: Address, to: Address, amount: i128) {
        from.require_auth();
        if amount < 0 {
            panic_with_error!(e, ConfidentialTokenError::NegativeAmount);
        }
        let bps: u32 = e.storage().instance().get(&DataKey::DepositFeeBps).expect("set in constructor");
        let share = amount * i128::from(bps) / i128::from(ALL_BPS);
        let credit = read_fee_credit(e, &to);
        let covered = share.min(credit);
        if covered > 0 {
            write_fee_credit(e, &to, credit - covered);
        }
        let fee = share - covered;
        if fee > 0 {
            let underlying = TokenClient::new(e, &storage::get_underlying_asset(e));
            underlying.transfer(&from, e.current_contract_address(), &fee);
            let totals = totals(e);
            write_totals(e, &Totals { fees: totals.fees + fee, ..totals });
        }
        storage::deposit(e, &from, &to, amount - fee);
    }
}

/// Fails unless `claim` shows that a salary nobody claimed yet belongs to whoever sends it to `to`.
fn check_claim(e: &Env, to: &Address, claim: &Claim) -> Result<(), TokenError> {
    let Claim { people_root, salaries_root, spent, received, data, proof } = claim;
    assert_receipt(e, data);
    // A second way to write the first number would allow a second claim.
    assert_canonical(e, spent.as_ref());
    assert_canonical(e, received.as_ref());
    if e.storage().persistent().has(&DataKey::Spent(spent.clone())) {
        return Err(TokenError::AlreadyClaimed);
    }
    if !lists::fit(e, people_root, salaries_root) {
        return Err(TokenError::OutdatedList);
    }
    // The proof only holds for this account and this data.
    let mut context = xdr(e, to);
    context.append(data);
    // The order in which the circuit names its public inputs.
    let mut inputs: Bytes = storage::get_address_as_field_element(e).into();
    inputs.append(people_root.as_ref());
    inputs.append(salaries_root.as_ref());
    inputs.append(spent.as_ref());
    inputs.append(received.as_ref());
    inputs.append(lists::hash_as_number(e, &context).as_ref());
    if !SalariesVerifierClient::new(e, &storage::get_verifier(e)).verify_claim(&inputs, proof) {
        return Err(TokenError::InvalidClaim);
    }
    Ok(())
}

fn has_joined(e: &Env, person: &Address) -> bool {
    e.storage().persistent().has(&DataKey::Joined(person.clone()))
}

/// Stores that something happened. An entry that nobody extends is archived and not lost: Stellar refuses a transaction that
/// reads it until it is restored.
fn set_forever(e: &Env, key: &DataKey) {
    e.storage().persistent().set(key, &());
    e.storage().persistent().extend_ttl(key, TTL_THRESHOLD, EXTEND_AMOUNT);
}

fn read_fee_credit(e: &Env, account: &Address) -> i128 {
    e.storage().persistent().get(&DataKey::FeeCredit(account.clone())).unwrap_or(0)
}

fn write_fee_credit(e: &Env, account: &Address, credit: i128) {
    let key = DataKey::FeeCredit(account.clone());
    e.storage().persistent().set(&key, &credit);
    e.storage().persistent().extend_ttl(&key, TTL_THRESHOLD, EXTEND_AMOUNT);
}

fn extend_instance(e: &Env) {
    e.storage().instance().extend_ttl(TTL_THRESHOLD, EXTEND_AMOUNT);
}

/// Takes `amount` out of the hidden `balance` of `payer` for the treasury and returns the commitment to what is left. This
/// cannot see whether the balance was large enough: a proof against the returned commitment must follow, and no such
/// proof exists for a balance below zero.
fn take_fee(e: &Env, payer: &Address, balance: &Point, amount: i128) -> Point {
    let totals = totals(e);
    write_totals(e, &Totals { fees: totals.fees + amount, ..totals });
    Fee { payer: payer.clone(), amount }.publish(e);
    Grumpkin::sub(e, balance, &Grumpkin::mul(e, &Grumpkin::generator(e), amount as u128))
}

fn totals(e: &Env) -> Totals {
    let empty = || Totals { fees: 0, log: SalaryLog { events: 0, digest: BytesN::from_array(e, &[0; 32]) } };
    e.storage().persistent().get(&DataKey::Totals).unwrap_or_else(empty)
}

fn write_totals(e: &Env, totals: &Totals) {
    e.storage().persistent().set(&DataKey::Totals, totals);
    e.storage().persistent().extend_ttl(&DataKey::Totals, TTL_THRESHOLD, EXTEND_AMOUNT);
}

/// Adds one event to the stored log.
fn log(e: &Env, entry: Entry, parts: &[&Bytes]) {
    let mut totals = totals(e);
    totals.log = logged(e, &totals.log, entry, parts);
    write_totals(e, &totals);
}

/// `log` with one more event, which holds `parts`.
fn logged(e: &Env, log: &SalaryLog, entry: Entry, parts: &[&Bytes]) -> SalaryLog {
    let mut data: Bytes = log.digest.clone().into();
    data.push_back(entry as u8);
    for part in parts {
        data.append(part);
    }
    SalaryLog { events: log.events + 1, digest: e.crypto().sha256(&data).into() }
}

fn xdr(e: &Env, address: &Address) -> Bytes {
    address.to_xdr(e)
}

/// The Ed25519 key that the address of `wallet` stands for. The wallet does not have to exist as a Stellar account.
fn wallet_key(e: &Env, wallet: &Address) -> BytesN<32> {
    let xdr = xdr(e, wallet);
    if xdr.slice(..WALLET_KEY.start) != Bytes::from_array(e, &WALLET_XDR_START) {
        panic_with_error!(e, TokenError::InvalidWallet);
    }
    fixed(&xdr.slice(WALLET_KEY))
}

/// Checks a key that did not go through the token library, which checks those of accounts when they register.
fn assert_point(e: &Env, key: &Point) {
    if !Grumpkin::is_canonical_point(key) || Grumpkin::is_identity(key) || !Grumpkin::is_on_curve(e, key) {
        panic_with_error!(e, TokenError::InvalidPoint);
    }
}

/// Everyone's software reads the events of this token, so none of them may hold a point or number that does not exist.
fn assert_receipt(e: &Env, data: &Bytes) {
    if data.len() != RECEIPT_LENGTH {
        panic_with_error!(e, TokenError::InvalidClaim);
    }
    assert_point(e, &fixed(&data.slice(RECEIPT_KEY)));
    assert_canonical(e, &data.slice(RECEIPT_NUMBERS));
}

/// Refuses numbers written in a second way, as the token library does for its own calls: the circuit would read them as
/// the same number while the stored bytes differ.
fn assert_canonical(e: &Env, numbers: &Bytes) {
    for start in (0..numbers.len()).step_by(32) {
        if !Grumpkin::is_canonical_field(&fixed(&numbers.slice(start..start + 32))) {
            panic_with_error!(e, ConfidentialTokenError::NonCanonicalEncoding);
        }
    }
}

fn fixed<const N: usize>(bytes: &Bytes) -> BytesN<N> {
    bytes.try_into().expect("the slice has this length")
}

/// The library's reads extend these entries, so writing them needs no extension of its own.
fn write_account(e: &Env, address: &Address, account: &ConfidentialAccount) {
    e.storage().persistent().set(&ConfidentialTokenStorageKey::Account(address.clone()), account);
}

fn write_delegation(e: &Env, owner: &Address, spender: &Address, delegation: &SpenderDelegation) {
    e.storage()
        .persistent()
        .set(&ConfidentialTokenStorageKey::Delegation(owner.clone(), spender.clone()), delegation);
}

#[cfg(test)]
mod test;
