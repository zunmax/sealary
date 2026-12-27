//! Checks the confidential token's proofs, with one verification key for each circuit. Only proofs that hide their secret
//! inputs pass. The publisher named at creation adds the keys. A key can never be replaced, so once all are added nobody can
//! change which proofs are accepted.
#![no_std]

use soroban_sdk::{
    contract, contracterror, contractimpl, contracttype, panic_with_error, Address, Bytes, Env, IntoVal, Val,
};
use stellar_confidential::verifier::CircuitType;
use ultrahonk_soroban_verifier::UltraHonkVerifier;

mod hiding;

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum VerifierError {
    /// This circuit already has its key.
    KeyExists = 1,
    /// This circuit has no key yet.
    NoKey = 2,
    /// The bytes are not a verification key.
    InvalidKey = 3,
    /// No circuit pays this many salaries.
    InvalidCount = 4,
}

#[contracttype]
enum DataKey {
    /// The address that may add keys.
    Publisher,
    /// The key of one of the token's standard circuits.
    Standard(CircuitType),
    /// The key of the circuit that pays this many salaries.
    Salaries(u32),
    /// The key of the circuit that claims one salary.
    Claim,
}

/// The most salaries one proof pays.
pub const MAX_SALARIES: u32 = 25;

const DAY_IN_LEDGERS: u32 = 17280;
const EXTEND_AMOUNT: u32 = 30 * DAY_IN_LEDGERS;
const TTL_THRESHOLD: u32 = EXTEND_AMOUNT - DAY_IN_LEDGERS;

#[contract]
pub struct Verifier;

#[contractimpl]
impl Verifier {
    pub fn __constructor(e: &Env, publisher: Address) {
        e.storage().instance().set(&DataKey::Publisher, &publisher);
    }

    /// Adds the key of one of the token's standard circuits.
    pub fn add_key(e: &Env, circuit_type: CircuitType, key: Bytes) {
        add(e, &DataKey::Standard(circuit_type), &key);
    }

    /// Adds the key of the circuit that pays `count` salaries.
    pub fn add_salaries_key(e: &Env, count: u32, key: Bytes) {
        if count == 0 || count > MAX_SALARIES {
            panic_with_error!(e, VerifierError::InvalidCount);
        }
        add(e, &DataKey::Salaries(count), &key);
    }

    /// Adds the key of the circuit that claims one salary.
    pub fn add_claim_key(e: &Env, key: Bytes) {
        add(e, &DataKey::Claim, &key);
    }

    /// Whether `proof` holds for `public_inputs`. The token library calls this by name for its standard circuits.
    pub fn verify_proof(e: &Env, circuit_type: CircuitType, public_inputs: Bytes, proof: Bytes) -> bool {
        hiding::is_valid(e, &read(e, &DataKey::Standard(circuit_type)), &public_inputs, &proof)
    }

    /// Whether `proof` holds for the `public_inputs` of `count` salaries, one after another.
    pub fn verify_salaries(e: &Env, count: u32, public_inputs: Bytes, proof: Bytes) -> bool {
        hiding::is_valid(e, &read(e, &DataKey::Salaries(count)), &public_inputs, &proof)
    }

    /// Whether `proof` shows that a salary may be claimed.
    pub fn verify_claim(e: &Env, public_inputs: Bytes, proof: Bytes) -> bool {
        hiding::is_valid(e, &read(e, &DataKey::Claim), &public_inputs, &proof)
    }
}

fn add<K: IntoVal<Env, Val>>(e: &Env, id: &K, key: &Bytes) {
    e.storage().instance().get::<_, Address>(&DataKey::Publisher).expect("set in constructor").require_auth();
    if e.storage().persistent().has(id) {
        panic_with_error!(e, VerifierError::KeyExists);
    }
    if UltraHonkVerifier::new(e, key).is_err() {
        panic_with_error!(e, VerifierError::InvalidKey);
    }
    e.storage().persistent().set(id, key);
    e.storage().persistent().extend_ttl(id, EXTEND_AMOUNT, EXTEND_AMOUNT);
}

fn read<K: IntoVal<Env, Val>>(e: &Env, id: &K) -> Bytes {
    e.storage().instance().extend_ttl(TTL_THRESHOLD, EXTEND_AMOUNT);
    let Some(key) = e.storage().persistent().get(id) else {
        panic_with_error!(e, VerifierError::NoKey);
    };
    e.storage().persistent().extend_ttl(id, TTL_THRESHOLD, EXTEND_AMOUNT);
    key
}

#[cfg(test)]
mod test;
