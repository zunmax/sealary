//! A Sealary account: a contract account that holds a company's or a person's confidential balance and encrypted notes.
//! Every authorization needs an Ed25519 signature and, while a post-quantum key is set, an ML-DSA-65 signature over the
//! same payload. Only the account itself can change its keys, write its vault or act through it.
#![no_std]

use soroban_sdk::{
    auth::{Context, CustomAccountInterface},
    contract, contractclient, contracterror, contractevent, contractimpl, contracttype,
    crypto::Hash,
    Address, Bytes, BytesN, Env, Symbol, Val, Vec,
};

/// The auditor registry call the constructor makes.
#[contractclient(name = "AuditorRegistryClient")]
pub trait AuditorRegistryInterface {
    fn register_key(e: Env, auditor_id: u32, point: BytesN<64>, operator: Address);
}

/// The confidential token call the constructor makes.
#[contractclient(name = "ConfidentialTokenClient")]
pub trait ConfidentialTokenInterface {
    fn register(e: Env, account: Address, auditor_id: u32, data: Bytes);
}

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum AccountError {
    /// The account has a post-quantum key but the signature carries no ML-DSA part.
    MissingPostQuantumSignature = 1,
    /// Accounts authorize contract calls only, never contract deployments.
    UnsupportedContext = 2,
    /// A vault value is larger than `MAX_VALUE_LEN`.
    ValueTooLarge = 3,
    /// A vault entry is no longer the one the change was made from.
    VaultConflict = 4,
}

/// What a caller passes as the account's signature.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Signature {
    pub ed25519: BytesN<64>,
    /// Required while the account has a post-quantum key; ignored otherwise.
    pub ml_dsa: Option<BytesN<3309>>,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Signers {
    pub ed25519: BytesN<32>,
    /// `None` turns post-quantum protection off.
    pub ml_dsa: Option<BytesN<1952>>,
}

/// What a new account claims and registers while it is created.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Setup {
    pub token: Address,
    pub auditor_registry: Address,
    pub auditor_id: u32,
    /// The Grumpkin public key the account claims `auditor_id` with.
    pub auditor_key: BytesN<64>,
    /// The token's register proof, built for this account's address.
    pub register_data: Bytes,
    /// The Stellar account that pays this account's network fees. It also creates the owner's agent budgets, whose
    /// addresses follow from it, so a reader of the ledger can tell what an agent paid.
    pub fee_wallet: Address,
}

/// One contract call the account makes as itself.
#[contracttype]
#[derive(Clone, Debug)]
pub struct Call {
    pub contract: Address,
    pub function: Symbol,
    pub args: Vec<Val>,
}

/// One vault entry to store or delete.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct VaultChange {
    pub key: BytesN<32>,
    /// The SHA-256 of the value the writer read under `key`; `None` when it found nothing there.
    pub expected: Option<BytesN<32>>,
    /// The ciphertext to store; `None` deletes the entry.
    pub value: Option<Bytes>,
}

#[contracttype]
enum DataKey {
    Signers,
    FeeWallet,
    Vault(BytesN<32>),
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct SignersChanged {
    pub post_quantum: bool,
}

/// Domain separation for ML-DSA signatures; signers must pass the same FIPS 204 context.
pub const ML_DSA_CONTEXT: &[u8] = b"sealary/account/v1";
/// Keeps one vault entry below the network's 64 KiB ledger entry limit.
pub const MAX_VALUE_LEN: u32 = 60 * 1024;

const DAY_IN_LEDGERS: u32 = 17280;
const INSTANCE_EXTEND_AMOUNT: u32 = 30 * DAY_IN_LEDGERS;
const INSTANCE_TTL_THRESHOLD: u32 = INSTANCE_EXTEND_AMOUNT - DAY_IN_LEDGERS;
/// Rent is paid up front for this long on every write; a longer term costs proportionally more.
const VAULT_EXTEND_AMOUNT: u32 = 90 * DAY_IN_LEDGERS;

#[contract]
pub struct Account;

#[contractimpl]
impl Account {
    /// The registry and the token authorize the account as their direct caller, so nothing here needs a signature.
    pub fn __constructor(e: &Env, signers: Signers, setup: Setup) {
        write_signers(e, &signers);
        e.storage().instance().set(&DataKey::FeeWallet, &setup.fee_wallet);
        let me = e.current_contract_address();
        AuditorRegistryClient::new(e, &setup.auditor_registry).register_key(&setup.auditor_id, &setup.auditor_key, &me);
        ConfidentialTokenClient::new(e, &setup.token).register(&me, &setup.auditor_id, &setup.register_data);
    }

    /// The Stellar account that pays this account's network fees.
    pub fn fee_wallet(e: &Env) -> Address {
        e.storage().instance().get(&DataKey::FeeWallet).expect("set in constructor")
    }

    pub fn signers(e: &Env) -> Signers {
        read_signers(e)
    }

    /// Replaces the keys, for example to turn post-quantum protection on or off.
    pub fn set_signers(e: &Env, signers: Signers) {
        e.current_contract_address().require_auth();
        write_signers(e, &signers);
    }

    /// Makes `calls` as the account, in order, and applies vault `changes`: all of it or none. It fails when an entry
    /// changed since the writer read it, so two devices of one owner never overwrite each other's changes.
    pub fn apply(e: &Env, calls: Vec<Call>, changes: Vec<VaultChange>) -> Result<(), AccountError> {
        e.current_contract_address().require_auth();
        for call in calls.iter() {
            e.invoke_contract::<Val>(&call.contract, &call.function, call.args);
        }
        for VaultChange { key, expected, value } in changes.iter() {
            let key = DataKey::Vault(key);
            let current: Option<Bytes> = e.storage().persistent().get(&key);
            if current.map(|value| e.crypto().sha256(&value).to_bytes()) != expected {
                return Err(AccountError::VaultConflict);
            }
            match value {
                Some(value) => {
                    if value.len() > MAX_VALUE_LEN {
                        return Err(AccountError::ValueTooLarge);
                    }
                    e.storage().persistent().set(&key, &value);
                    e.storage().persistent().extend_ttl(&key, VAULT_EXTEND_AMOUNT, VAULT_EXTEND_AMOUNT);
                }
                None => e.storage().persistent().remove(&key),
            }
        }
        Ok(())
    }

    pub fn get(e: &Env, key: BytesN<32>) -> Option<Bytes> {
        e.storage().persistent().get(&DataKey::Vault(key))
    }
}

#[contractimpl]
impl CustomAccountInterface for Account {
    type Signature = Signature;
    type Error = AccountError;

    fn __check_auth(
        e: Env,
        signature_payload: Hash<32>,
        signature: Signature,
        auth_contexts: Vec<Context>,
    ) -> Result<(), AccountError> {
        for context in auth_contexts.iter() {
            match context {
                Context::Contract(_) => {}
                Context::CreateContractHostFn(_) | Context::CreateContractWithCtorHostFn(_) => {
                    return Err(AccountError::UnsupportedContext)
                }
            }
        }
        let signers = read_signers(&e);
        let payload: Bytes = signature_payload.into();
        // Both host verifiers panic on a bad signature, which fails the authorization.
        e.crypto().ed25519_verify(&signers.ed25519, &payload, &signature.ed25519);
        if let Some(public_key) = signers.ml_dsa {
            let ml_dsa = signature.ml_dsa.ok_or(AccountError::MissingPostQuantumSignature)?;
            e.crypto().ml_dsa_65_verify(&public_key, &payload, &ml_dsa, &Bytes::from_slice(&e, ML_DSA_CONTEXT));
        }
        Ok(())
    }
}

fn read_signers(e: &Env) -> Signers {
    e.storage().instance().extend_ttl(INSTANCE_TTL_THRESHOLD, INSTANCE_EXTEND_AMOUNT);
    e.storage().instance().get(&DataKey::Signers).expect("set in constructor")
}

fn write_signers(e: &Env, signers: &Signers) {
    e.storage().instance().set(&DataKey::Signers, signers);
    e.storage().instance().extend_ttl(INSTANCE_TTL_THRESHOLD, INSTANCE_EXTEND_AMOUNT);
    SignersChanged { post_quantum: signers.ml_dsa.is_some() }.publish(e);
}

#[cfg(test)]
mod test;
