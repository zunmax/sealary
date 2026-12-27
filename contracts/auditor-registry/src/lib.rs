//! Permissionless auditor-key registry for the confidential token, which reads keys through the standard
//! `ConfidentialAuditor::get_key`. Anyone may claim an unused `auditor_id` for their own Grumpkin key; only the address
//! that claimed an id may rotate its key. A payroll can still pay what it scheduled before a rotation.
#![no_std]

use soroban_sdk::{
    contract, contracterror, contractimpl, contracttype, panic_with_error, Address, BytesN, Env, Executable, Vec,
};
use stellar_confidential::auditor::{storage as auditor, ConfidentialAuditor};

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum RegistryError {
    /// The caller, or the employer of the payroll that calls, does not own this `auditor_id`.
    NotOwner = 1,
    /// The caller is not a contract with the payroll's code.
    NotPayroll = 2,
    /// The key was never registered under this `auditor_id`.
    UnknownKey = 3,
    /// The key was replaced before, so someone whose access ended may have it.
    ReplacedKey = 4,
}

#[contracttype]
enum DataKey {
    Owner(u32),
    /// The SHA-256 of the code that may call `use_keys`.
    PayrollCode,
    /// Marks a key that `rotate_key` replaced.
    Replaced(u32, BytesN<64>),
    /// The replaced key `get_key` answers with until `restore_keys`, which follows in the same transaction.
    InUse(u32),
}

const DAY_IN_LEDGERS: u32 = 17280;
const OWNER_EXTEND_AMOUNT: u32 = 30 * DAY_IN_LEDGERS;
const OWNER_TTL_THRESHOLD: u32 = OWNER_EXTEND_AMOUNT - DAY_IN_LEDGERS;

#[contract]
pub struct AuditorRegistry;

#[contractimpl]
impl AuditorRegistry {
    pub fn __constructor(e: &Env, payroll_code: BytesN<32>) {
        e.storage().instance().set(&DataKey::PayrollCode, &payroll_code);
    }

    /// Returns the address that registered `auditor_id`, if any.
    pub fn owner_of(e: &Env, auditor_id: u32) -> Option<Address> {
        let key = DataKey::Owner(auditor_id);
        let owner = e.storage().persistent().get::<_, Address>(&key);
        if owner.is_some() {
            e.storage().persistent().extend_ttl(&key, OWNER_TTL_THRESHOLD, OWNER_EXTEND_AMOUNT);
        }
        owner
    }

    /// Makes `get_key` answer with `keys` of `employer`, by auditor id, even where it has replaced them since. A proof made
    /// before that verifies only against the old key. Only the payroll's code may call this: it names its own employer, and
    /// always calls `restore_keys` before its transaction ends.
    pub fn use_keys(e: &Env, payroll: Address, employer: Address, keys: Vec<(u32, BytesN<64>)>) {
        assert_payroll(e, &payroll);
        for (auditor_id, point) in keys.iter() {
            // A payroll can be made for any token, whose code runs while the keys are in use.
            if Self::owner_of(e, auditor_id).as_ref() != Some(&employer) {
                panic_with_error!(e, RegistryError::NotOwner);
            }
            if auditor::get_key(e, auditor_id) == point {
                continue;
            }
            if !e.storage().persistent().has(&DataKey::Replaced(auditor_id, point.clone())) {
                panic_with_error!(e, RegistryError::UnknownKey);
            }
            e.storage().temporary().set(&DataKey::InUse(auditor_id), &point);
        }
    }

    /// Ends `use_keys` for the same `keys`.
    pub fn restore_keys(e: &Env, payroll: Address, keys: Vec<(u32, BytesN<64>)>) {
        assert_payroll(e, &payroll);
        for (auditor_id, _) in keys.iter() {
            e.storage().temporary().remove(&DataKey::InUse(auditor_id));
        }
    }
}

#[contractimpl(contracttrait)]
impl ConfidentialAuditor for AuditorRegistry {
    /// Claims `auditor_id` for `operator`; fails if the id is already taken.
    fn register_key(e: &Env, auditor_id: u32, point: BytesN<64>, operator: Address) {
        operator.require_auth();
        auditor::register_key(e, auditor_id, &point);
        let key = DataKey::Owner(auditor_id);
        e.storage().persistent().set(&key, &operator);
        e.storage().persistent().extend_ttl(&key, OWNER_TTL_THRESHOLD, OWNER_EXTEND_AMOUNT);
    }

    /// Replaces the key by one that `auditor_id` never had; only the address that registered it may do this.
    fn rotate_key(e: &Env, auditor_id: u32, new_point: BytesN<64>, operator: Address) {
        operator.require_auth();
        if Self::owner_of(e, auditor_id) != Some(operator) {
            panic_with_error!(e, RegistryError::NotOwner);
        }
        // Kept as long as storage can live, which is longer than the longest run a payroll accepts.
        let replaced = DataKey::Replaced(auditor_id, auditor::get_key(e, auditor_id));
        let lifetime = e.storage().max_ttl();
        e.storage().persistent().set(&replaced, &());
        e.storage().persistent().extend_ttl(&replaced, lifetime, lifetime);
        if e.storage().persistent().has(&DataKey::Replaced(auditor_id, new_point.clone())) {
            panic_with_error!(e, RegistryError::ReplacedKey);
        }
        auditor::rotate_key(e, auditor_id, &new_point);
    }

    /// The current key, except for a payment that a payroll is sending with `use_keys`.
    fn get_key(e: &Env, auditor_id: u32) -> BytesN<64> {
        match e.storage().temporary().get(&DataKey::InUse(auditor_id)) {
            Some(point) => point,
            None => auditor::get_key(e, auditor_id),
        }
    }
}

fn assert_payroll(e: &Env, payroll: &Address) {
    payroll.require_auth();
    let code: BytesN<32> = e.storage().instance().get(&DataKey::PayrollCode).expect("set in constructor");
    if payroll.executable() != Some(Executable::Wasm(code)) {
        panic_with_error!(e, RegistryError::NotPayroll);
    }
}

#[cfg(test)]
mod test;
