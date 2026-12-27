//! The two lists behind hidden claims: who joined, and what was paid. A claim proves that its salary is in one and its owner
//! in the other, against one of their latest roots, so that new entries do not make a finished proof worthless.
use soroban_sdk::{contracttype, xdr::ToXdr, Address, Bytes, BytesN, Env, Vec, U256};
use stellar_contract_utils::crypto::grumpkin::Point;

use crate::{
    fixed,
    tree::{number, Hasher, Tree},
    EXTEND_AMOUNT, TTL_THRESHOLD,
};

/// What each hash is for; must equal the numbers in `circuits/claim`.
const PERSON: u32 = 1002;
const LOCK: u32 = 1003;
const SALARY: u32 = 1004;

/// How many roots of a list are kept, at most one for each ledger. A ledger takes about 5 seconds, so a claim has about 16
/// minutes from the start of its proof, however much others add in that time.
pub const ROOTS_KEPT: u32 = 200;

#[contracttype]
#[derive(Copy, Clone, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum List {
    People = 0,
    Salaries = 1,
}

/// Stellar refuses a call that touches another key, or writes more bytes, than its sender announced. Neither depends on what
/// is in the lists, so calls that change them at the same time all go through.
#[contracttype]
enum ListKey {
    /// The [`Tree`] of a list.
    List(List),
    /// The latest [`Roots`] of a list.
    Roots(List),
    /// How many salaries were ever taken back.
    TakenBack,
}

/// The last [`ROOTS_KEPT`] roots of a list. Until it had that many, the root of an empty list fills the other places.
#[contracttype]
struct Roots {
    /// The ledger that the last root is from.
    ledger: u32,
    roots: Vec<BytesN<32>>,
    /// For each root, how many salaries had been taken back by then.
    taken_back: Vec<u32>,
}

/// Prepares the storage of a new token, whose later changes then all write the same number of bytes.
pub fn init(e: &Env) {
    e.storage().instance().set(&ListKey::TakenBack, &0u32);
}

pub fn read(e: &Env, list: List) -> Tree {
    e.storage().persistent().get(&ListKey::List(list)).unwrap_or_else(|| Tree::empty(e))
}

pub fn write(e: &Env, list: List, tree: &Tree) {
    let Roots { ledger, mut roots, mut taken_back } = read_roots(e, list);
    let now = e.ledger().sequence();
    // Nobody can read a list in the middle of a ledger, so no proof is about a root that another one follows there.
    if ledger == now {
        roots.pop_back();
        taken_back.pop_back();
    } else {
        roots.pop_front();
        taken_back.pop_front();
    }
    roots.push_back(tree.root.clone());
    taken_back.push_back(read_taken_back(e));
    let storage = e.storage().persistent();
    let (tree_key, roots_key) = (ListKey::List(list), ListKey::Roots(list));
    storage.set(&tree_key, tree);
    storage.set(&roots_key, &Roots { ledger: now, roots, taken_back });
    storage.extend_ttl(&tree_key, TTL_THRESHOLD, EXTEND_AMOUNT);
    storage.extend_ttl(&roots_key, TTL_THRESHOLD, EXTEND_AMOUNT);
}

/// Stores the salaries as `tree` after one was taken out of them, which only happens while its person has not joined.
pub fn write_taken_back(e: &Env, tree: &Tree) {
    e.storage().instance().set(&ListKey::TakenBack, &(read_taken_back(e) + 1));
    write(e, List::Salaries, tree);
}

/// Whether both roots are among the latest, and no salary was taken back after `salaries` and before `people`. Otherwise,
/// someone who joined after their salary was taken back would be in one, and the salary still in the other.
pub fn fit(e: &Env, people: &BytesN<32>, salaries: &BytesN<32>) -> bool {
    match (taken_back_by(e, List::People, people), taken_back_by(e, List::Salaries, salaries)) {
        (Some(by_people), Some(by_salaries)) => by_people <= by_salaries,
        _ => false,
    }
}

/// How many salaries had been taken back by the time of `root`, or `None` when it is not one of the latest of `list`.
fn taken_back_by(e: &Env, list: List, root: &BytesN<32>) -> Option<u32> {
    let Roots { roots, taken_back, .. } = read_roots(e, list);
    // Equal roots have the same leaves, so the latest of them counts.
    roots.last_index_of(root).and_then(|place| taken_back.get(place))
}

fn read_taken_back(e: &Env) -> u32 {
    e.storage().instance().get(&ListKey::TakenBack).expect("set in constructor")
}

fn read_roots(e: &Env, list: List) -> Roots {
    e.storage().persistent().get(&ListKey::Roots(list)).unwrap_or_else(|| {
        let root = Tree::empty(e).root;
        Roots {
            ledger: 0,
            roots: Vec::from_iter(e, (0..ROOTS_KEPT).map(|_| root.clone())),
            taken_back: Vec::from_iter(e, (0..ROOTS_KEPT).map(|_| 0)),
        }
    })
}

/// The leaf of the person with the Ed25519 key `wallet`, whose payment code names `owner`.
pub fn person(hasher: &mut Hasher, wallet: &BytesN<32>, owner: &BytesN<32>) -> U256 {
    let [high, low] = halves(wallet);
    hasher.hash(PERSON, &[high, low, number(owner)])
}

/// What locks a salary to the person with the Ed25519 key `wallet`. Without the `salt`, nobody can tell whose it is.
pub fn lock(hasher: &mut Hasher, wallet: &BytesN<32>, salt: &BytesN<32>) -> U256 {
    let [high, low] = halves(wallet);
    hasher.hash(LOCK, &[high, low, number(salt)])
}

/// The leaf of a salary.
pub fn salary(hasher: &mut Hasher, commitment: &Point, lock: U256, origin: &BytesN<32>) -> U256 {
    let bytes: &Bytes = commitment.as_ref();
    let [x, y] = [bytes.slice(..32), bytes.slice(32..)].map(|half| number(&fixed(&half)));
    hasher.hash(SALARY, &[x, y, lock, number(origin)])
}

/// Stands for the company `from` that paid a salary, and the Unix time of the payment.
pub fn origin(e: &Env, from: &Address, paid_at: u64) -> BytesN<32> {
    let mut data = from.to_xdr(e);
    data.extend_from_array(&paid_at.to_be_bytes());
    hash_as_number(e, &data)
}

/// The SHA-256 hash of `data` without its first byte, which makes it small enough for a number of the circuit.
pub fn hash_as_number(e: &Env, data: &Bytes) -> BytesN<32> {
    let mut hash = e.crypto().sha256(data).to_array();
    hash[0] = 0;
    BytesN::from_array(e, &hash)
}

/// A key has up to 256 bits and a number of the circuit fewer than 254, so each half is a number of its own.
fn halves(key: &BytesN<32>) -> [U256; 2] {
    let bytes: &Bytes = key.as_ref();
    [bytes.slice(..16), bytes.slice(16..)]
        .map(|half| U256::from_u128(key.env(), u128::from_be_bytes(fixed::<16>(&half).to_array())))
}
