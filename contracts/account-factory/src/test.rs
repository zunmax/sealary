extern crate std;

use ed25519_dalek::{Signer as _, SigningKey as Ed25519Key};
use ml_dsa::{Keypair as _, MlDsa65, Seed, SigningKey as MlDsaKey};
use sealary_account::{Account, AccountClient, Signature, ML_DSA_CONTEXT};
use soroban_sdk::{
    contract, contractimpl,
    testutils::Address as _,
    xdr::{
        Hash, HashIdPreimage, HashIdPreimageSorobanAuthorization, InvokeContractArgs, Limits, ScVal,
        SorobanAddressCredentials, SorobanAuthorizationEntry, SorobanAuthorizedFunction, SorobanAuthorizedInvocation,
        SorobanCredentials, StringM, ToXdr, VecM, WriteXdr,
    },
    Address, Bytes, BytesN, Env, IntoVal, TryFromVal, Val, Vec,
};

use crate::{AccountFactory, AccountFactoryClient, Signers};

/// Records who claimed each auditor id; like the real registry, the claimer must authorize.
#[contract]
struct MockRegistry;

#[contractimpl]
impl MockRegistry {
    pub fn register_key(e: Env, auditor_id: u32, point: BytesN<64>, operator: Address) {
        operator.require_auth();
        e.storage().instance().set(&auditor_id, &(point, operator));
    }

    pub fn claim(e: Env, auditor_id: u32) -> Option<(BytesN<64>, Address)> {
        e.storage().instance().get(&auditor_id)
    }
}

/// Records registrations; like the real token, the registering account must authorize.
#[contract]
struct MockToken;

#[contractimpl]
impl MockToken {
    pub fn register(e: Env, account: Address, auditor_id: u32, data: Bytes) {
        account.require_auth();
        e.storage().instance().set(&account, &(auditor_id, data));
    }

    pub fn registration(e: Env, account: Address) -> Option<(u32, Bytes)> {
        e.storage().instance().get(&account)
    }
}

const AUDITOR_ID: u32 = 42;
/// The last ledger a signature in these tests is good for.
const EXPIRATION: u32 = 100;

struct Contracts {
    factory: AccountFactoryClient<'static>,
    token: MockTokenClient<'static>,
    registry: MockRegistryClient<'static>,
}

fn deploy(e: &Env) -> Contracts {
    let code = e.upload(Account);
    let token = MockTokenClient::new(e, &e.register(MockToken, ()));
    let registry = MockRegistryClient::new(e, &e.register(MockRegistry, ()));
    let args = (code, token.address.clone(), registry.address.clone());
    Contracts { factory: AccountFactoryClient::new(e, &e.register(AccountFactory, args)), token, registry }
}

struct Keys {
    ed25519: Ed25519Key,
    ml_dsa: MlDsaKey<MlDsa65>,
}

fn keys(seed: u8) -> Keys {
    Keys {
        ed25519: Ed25519Key::from_bytes(&[seed; 32]),
        ml_dsa: MlDsaKey::from_seed(&Seed::from([seed; 32])),
    }
}

fn signers(e: &Env, k: &Keys) -> Signers {
    let ml_dsa = k.ml_dsa.verifying_key().encode();
    Signers {
        ed25519: BytesN::from_array(e, &k.ed25519.verifying_key().to_bytes()),
        ml_dsa: Some(BytesN::from_array(e, &ml_dsa.as_slice().try_into().unwrap())),
    }
}

/// What `create` takes besides the keys.
#[derive(Clone)]
struct Settings {
    auditor_key: BytesN<64>,
    register_data: Bytes,
    fee_wallet: Address,
}

fn settings(e: &Env, byte: u8) -> Settings {
    Settings {
        auditor_key: BytesN::from_array(e, &[byte; 64]),
        register_data: Bytes::from_slice(e, &[byte; 16]),
        fee_wallet: Address::generate(e),
    }
}

impl Contracts {
    fn address_of(&self, e: &Env, signers: &Signers) -> Address {
        let salt = e.crypto().sha256(&signers.clone().to_xdr(e));
        e.deployer().with_address(self.factory.address.clone(), salt).deployed_address()
    }

    /// The authorization of the account at `address` for `create` with `signers` and `s`, signed with `k`.
    fn signed(&self, e: &Env, address: &Address, k: &Keys, signers: &Signers, s: &Settings) -> SorobanAuthorizationEntry {
        let args: Vec<Val> =
            (signers.clone(), AUDITOR_ID, s.auditor_key.clone(), s.register_data.clone(), s.fee_wallet.clone()).into_val(e);
        let args: std::vec::Vec<ScVal> = args.iter().map(|arg| ScVal::try_from_val(e, &arg).unwrap()).collect();
        let root_invocation = SorobanAuthorizedInvocation {
            function: SorobanAuthorizedFunction::ContractFn(InvokeContractArgs {
                contract_address: self.factory.address.clone().try_into().unwrap(),
                function_name: StringM::try_from("create").unwrap().into(),
                args: args.try_into().unwrap(),
            }),
            sub_invocations: VecM::default(),
        };
        let nonce = 1;
        let preimage = HashIdPreimage::SorobanAuthorization(HashIdPreimageSorobanAuthorization {
            network_id: Hash(e.ledger().network_id().to_array()),
            nonce,
            signature_expiration_ledger: EXPIRATION,
            invocation: root_invocation.clone(),
        });
        let payload = e.crypto().sha256(&Bytes::from_slice(e, &preimage.to_xdr(Limits::none()).unwrap())).to_array();
        let ml_dsa = k.ml_dsa.expanded_key().sign_deterministic(&payload, ML_DSA_CONTEXT).unwrap().encode();
        let signature = Signature {
            ed25519: BytesN::from_array(e, &k.ed25519.sign(&payload).to_bytes()),
            ml_dsa: Some(BytesN::from_array(e, &ml_dsa.as_slice().try_into().unwrap())),
        };
        let signature: Val = signature.into_val(e);
        SorobanAuthorizationEntry {
            credentials: SorobanCredentials::Address(SorobanAddressCredentials {
                address: address.clone().try_into().unwrap(),
                nonce,
                signature_expiration_ledger: EXPIRATION,
                signature: ScVal::try_from_val(e, &signature).unwrap(),
            }),
            root_invocation,
        }
    }

    fn create(&self, signers: &Signers, s: &Settings) -> Option<Address> {
        self.factory.try_create(signers, &AUDITOR_ID, &s.auditor_key, &s.register_data, &s.fee_wallet).ok()?.ok()
    }
}

#[test]
fn an_account_signs_its_own_creation_and_is_ready() {
    let e = Env::default();
    let c = deploy(&e);
    let (k, s) = (keys(1), settings(&e, 5));
    let signers = signers(&e, &k);
    let address = c.address_of(&e, &signers);

    e.set_auths(&[c.signed(&e, &address, &k, &signers, &s)]);
    assert_eq!(c.create(&signers, &s), Some(address.clone()));

    let account = AccountClient::new(&e, &address);
    assert_eq!(account.fee_wallet(), s.fee_wallet);
    assert_eq!((account.signers().ed25519, account.signers().ml_dsa), (signers.ed25519, signers.ml_dsa));
    assert_eq!(c.registry.claim(&AUDITOR_ID), Some((s.auditor_key, address.clone())));
    assert_eq!(c.token.registration(&address), Some((AUDITOR_ID, s.register_data)));
}

#[test]
fn nobody_else_can_create_an_account_with_their_own_settings() {
    let e = Env::default();
    let c = deploy(&e);
    let (owner, thief) = (keys(2), keys(3));
    let (wanted, theirs) = (settings(&e, 5), settings(&e, 6));
    let signers = signers(&e, &owner);
    let address = c.address_of(&e, &signers);
    let refused = |auths: &[SorobanAuthorizationEntry]| {
        e.set_auths(auths);
        assert_eq!(c.create(&signers, &theirs), None);
        assert_eq!(c.registry.claim(&AUDITOR_ID), None);
        assert_eq!(c.token.registration(&address), None);
    };

    refused(&[]);
    // Signed by the thief's keys, as the owner's account and as their own.
    refused(&[c.signed(&e, &address, &thief, &signers, &theirs)]);
    let own = c.address_of(&e, &self::signers(&e, &thief));
    refused(&[c.signed(&e, &own, &thief, &signers, &theirs)]);
    // The owner's signature, for the settings the owner wanted.
    refused(&[c.signed(&e, &address, &owner, &signers, &wanted)]);

    // The owner can still create it.
    e.set_auths(&[c.signed(&e, &address, &owner, &signers, &wanted)]);
    assert_eq!(c.create(&signers, &wanted), Some(address));
}

#[test]
fn an_account_is_created_once() {
    let e = Env::default();
    e.mock_all_auths();
    let c = deploy(&e);
    let signers = signers(&e, &keys(4));
    assert!(c.create(&signers, &settings(&e, 5)).is_some());
    assert_eq!(c.create(&signers, &settings(&e, 6)), None);
}

#[test]
fn every_key_changes_the_address() {
    let e = Env::default();
    let c = deploy(&e);
    let (first, other) = (signers(&e, &keys(7)), signers(&e, &keys(8)));
    let mixed = Signers { ed25519: first.ed25519.clone(), ml_dsa: other.ml_dsa.clone() };
    let classic = Signers { ed25519: first.ed25519.clone(), ml_dsa: None };
    let addresses = [&first, &other, &mixed, &classic].map(|signers| c.address_of(&e, signers));
    for (i, address) in addresses.iter().enumerate() {
        assert!(!addresses[i + 1..].contains(address));
    }
}
