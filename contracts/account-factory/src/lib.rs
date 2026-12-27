//! Creates Sealary accounts. An account's address follows from its keys alone, never from the wallet of the person it
//! belongs to or from whoever pays for its creation, so neither can be read off the address.
#![no_std]

use soroban_sdk::{
    contract, contractimpl, contracttype, xdr::ToXdr, Address, Bytes, BytesN, ContractExecutable, Env,
};

/// The account constructor's first argument, with the fields of its own `Signers`.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Signers {
    pub ed25519: BytesN<32>,
    pub ml_dsa: Option<BytesN<1952>>,
}

/// The account constructor's second argument, with the fields of its own `Setup`.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Setup {
    pub token: Address,
    pub auditor_registry: Address,
    pub auditor_id: u32,
    pub auditor_key: BytesN<64>,
    pub register_data: Bytes,
    pub fee_wallet: Address,
}

#[contracttype]
enum DataKey {
    /// The SHA-256 of the account's code.
    AccountCode,
    Token,
    AuditorRegistry,
}

const DAY_IN_LEDGERS: u32 = 17280;
const INSTANCE_EXTEND_AMOUNT: u32 = 30 * DAY_IN_LEDGERS;
const INSTANCE_TTL_THRESHOLD: u32 = INSTANCE_EXTEND_AMOUNT - DAY_IN_LEDGERS;

#[contract]
pub struct AccountFactory;

#[contractimpl]
impl AccountFactory {
    pub fn __constructor(e: &Env, account_code: BytesN<32>, token: Address, auditor_registry: Address) {
        let storage = e.storage().instance();
        storage.set(&DataKey::AccountCode, &account_code);
        storage.set(&DataKey::Token, &token);
        storage.set(&DataKey::AuditorRegistry, &auditor_registry);
    }

    /// Creates the account that `signers` control, registered on the token, and returns its address. Anyone can send and
    /// pay for this. The new account has to sign it, so nobody else can create it first with settings of their own.
    pub fn create(
        e: &Env,
        signers: Signers,
        auditor_id: u32,
        auditor_key: BytesN<64>,
        register_data: Bytes,
        fee_wallet: Address,
    ) -> Address {
        let storage = e.storage().instance();
        storage.extend_ttl(INSTANCE_TTL_THRESHOLD, INSTANCE_EXTEND_AMOUNT);
        let code: BytesN<32> = storage.get(&DataKey::AccountCode).expect("set in constructor");
        let setup = Setup {
            token: storage.get(&DataKey::Token).expect("set in constructor"),
            auditor_registry: storage.get(&DataKey::AuditorRegistry).expect("set in constructor"),
            auditor_id,
            auditor_key,
            register_data,
            fee_wallet,
        };
        let salt = e.crypto().sha256(&signers.clone().to_xdr(e));
        let account = e
            .deployer()
            .with_current_contract(salt)
            .deploy_contract(ContractExecutable::Wasm(code), (signers, setup));
        account.require_auth();
        account
    }
}

#[cfg(test)]
mod test;
