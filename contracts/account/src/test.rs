extern crate std;

use ed25519_dalek::{Signer as _, SigningKey as Ed25519Key};
use ml_dsa::{Keypair as _, MlDsa65, Seed, SigningKey as MlDsaKey};
use soroban_sdk::{
    auth::{Context, ContractContext, ContractExecutable, CreateContractHostFnContext, CreateContractWithConstructorHostFnContext},
    contract, contractimpl,
    testutils::{Address as _, AuthorizedFunction, BytesN as _, MockAuth, MockAuthInvoke},
    vec, Address, Bytes, BytesN, Env, IntoVal, Symbol, Vec,
};

use crate::{Account, AccountClient, AccountError, Call, Setup, Signature, Signers, VaultChange, MAX_VALUE_LEN, ML_DSA_CONTEXT};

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

fn setup(e: &Env) -> Setup {
    Setup {
        token: e.register(MockToken, ()),
        auditor_registry: e.register(MockRegistry, ()),
        auditor_id: AUDITOR_ID,
        auditor_key: BytesN::from_array(e, &[3; 64]),
        register_data: Bytes::from_slice(e, &[5; 16]),
        fee_wallet: Address::generate(e),
    }
}

/// A new account; auths are not mocked, so creating it shows the constructor's calls need no signature.
fn create(e: &Env, signers: Signers) -> Address {
    e.register(Account, (signers, setup(e)))
}

#[test]
fn constructor_claims_the_auditor_id_and_registers_on_the_token() {
    let e = Env::default();
    let s = setup(&e);
    let id = e.register(Account, (signers(&e, &keys(12), true), s.clone()));
    let (point, owner) = MockRegistryClient::new(&e, &s.auditor_registry).claim(&AUDITOR_ID).unwrap();
    assert_eq!((point, owner), (s.auditor_key, id.clone()));
    assert_eq!(MockTokenClient::new(&e, &s.token).registration(&id), Some((AUDITOR_ID, s.register_data)));
    assert_eq!(AccountClient::new(&e, &id).fee_wallet(), s.fee_wallet);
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

fn signers(e: &Env, k: &Keys, post_quantum: bool) -> Signers {
    let ml_dsa = k.ml_dsa.verifying_key().encode();
    Signers {
        ed25519: BytesN::from_array(e, &k.ed25519.verifying_key().to_bytes()),
        ml_dsa: post_quantum.then(|| BytesN::from_array(e, &ml_dsa.as_slice().try_into().unwrap())),
    }
}

fn sign(e: &Env, k: &Keys, payload: &BytesN<32>, ml_dsa_context: Option<&[u8]>) -> Signature {
    let message = payload.to_array();
    let ml_dsa = ml_dsa_context.map(|context| {
        let sig = k.ml_dsa.expanded_key().sign_deterministic(&message, context).unwrap().encode();
        BytesN::from_array(e, &sig.as_slice().try_into().unwrap())
    });
    Signature { ed25519: BytesN::from_array(e, &k.ed25519.sign(&message).to_bytes()), ml_dsa }
}

fn call_context(e: &Env) -> soroban_sdk::Vec<Context> {
    vec![
        e,
        Context::Contract(ContractContext {
            contract: Address::generate(e),
            fn_name: Symbol::new(e, "confidential_transfer"),
            args: vec![e],
        }),
    ]
}

fn check(e: &Env, account: &Address, payload: &BytesN<32>, signature: Signature, contexts: &soroban_sdk::Vec<Context>) -> bool {
    e.try_invoke_contract_check_auth::<AccountError>(account, payload, signature.into_val(e), contexts).is_ok()
}

#[test]
fn hybrid_signature_authorizes() {
    let e = Env::default();
    let k = keys(1);
    let account = create(&e, signers(&e, &k, true));
    let payload = BytesN::random(&e);
    assert!(check(&e, &account, &payload, sign(&e, &k, &payload, Some(ML_DSA_CONTEXT)), &call_context(&e)));
}

#[test]
fn post_quantum_account_rejects_ed25519_alone() {
    let e = Env::default();
    let k = keys(2);
    let account = create(&e, signers(&e, &k, true));
    let payload = BytesN::random(&e);
    assert_eq!(
        e.try_invoke_contract_check_auth::<AccountError>(&account, &payload, sign(&e, &k, &payload, None).into_val(&e), &call_context(&e)),
        Err(Ok(AccountError::MissingPostQuantumSignature))
    );
}

#[test]
fn ml_dsa_signature_must_match_payload_context_and_key() {
    let e = Env::default();
    let k = keys(3);
    let account = create(&e, signers(&e, &k, true));
    let payload = BytesN::random(&e);
    let contexts = call_context(&e);

    // Signed without Sealary's context string.
    assert!(!check(&e, &account, &payload, sign(&e, &k, &payload, Some(b"")), &contexts));

    // ML-DSA part signed over another payload.
    let mut mixed = sign(&e, &k, &payload, Some(ML_DSA_CONTEXT));
    mixed.ml_dsa = sign(&e, &k, &BytesN::random(&e), Some(ML_DSA_CONTEXT)).ml_dsa;
    assert!(!check(&e, &account, &payload, mixed, &contexts));

    // ML-DSA part from another key.
    let mut foreign = sign(&e, &k, &payload, Some(ML_DSA_CONTEXT));
    foreign.ml_dsa = sign(&e, &keys(4), &payload, Some(ML_DSA_CONTEXT)).ml_dsa;
    assert!(!check(&e, &account, &payload, foreign, &contexts));
}

#[test]
fn ed25519_signature_is_always_required() {
    let e = Env::default();
    let k = keys(5);
    let account = create(&e, signers(&e, &k, true));
    let payload = BytesN::random(&e);
    let mut forged = sign(&e, &k, &payload, Some(ML_DSA_CONTEXT));
    forged.ed25519 = sign(&e, &keys(6), &payload, None).ed25519;
    assert!(!check(&e, &account, &payload, forged, &call_context(&e)));
}

#[test]
fn classic_account_accepts_ed25519_alone() {
    let e = Env::default();
    let k = keys(7);
    let account = create(&e, signers(&e, &k, false));
    let payload = BytesN::random(&e);
    assert!(check(&e, &account, &payload, sign(&e, &k, &payload, None), &call_context(&e)));
}

#[test]
fn deployments_are_never_authorized() {
    let e = Env::default();
    let k = keys(8);
    let account = create(&e, signers(&e, &k, true));
    let payload = BytesN::random(&e);
    let contexts = vec![
        &e,
        Context::CreateContractHostFn(CreateContractHostFnContext {
            executable: ContractExecutable::Wasm(BytesN::random(&e)),
            salt: BytesN::random(&e),
        }),
    ];
    assert_eq!(
        e.try_invoke_contract_check_auth::<AccountError>(&account, &payload, sign(&e, &k, &payload, Some(ML_DSA_CONTEXT)).into_val(&e), &contexts),
        Err(Ok(AccountError::UnsupportedContext))
    );
}

#[test]
fn switching_post_quantum_off_and_on_needs_the_account() {
    let e = Env::default();
    e.mock_all_auths();
    let k = keys(9);
    let id = create(&e, signers(&e, &k, true));
    let account = AccountClient::new(&e, &id);

    account.set_signers(&signers(&e, &k, false));
    assert_eq!(e.auths()[0].0, id);
    assert_eq!(account.signers().ml_dsa, None);

    // Off: Ed25519 alone now authorizes.
    let payload = BytesN::random(&e);
    assert!(check(&e, &id, &payload, sign(&e, &k, &payload, None), &call_context(&e)));

    account.set_signers(&signers(&e, &k, true));
    assert!(account.signers().ml_dsa.is_some());
    assert!(!check(&e, &id, &payload, sign(&e, &k, &payload, None), &call_context(&e)));
}

/// The change of the entry under `key` from `before` to `after`.
fn change(e: &Env, key: &BytesN<32>, before: Option<&Bytes>, after: Option<&Bytes>) -> VaultChange {
    VaultChange { key: key.clone(), expected: before.map(|value| e.crypto().sha256(value).to_bytes()), value: after.cloned() }
}

#[test]
fn vault_writes_need_the_account_and_apply_together() {
    let e = Env::default();
    e.mock_all_auths();
    let id = create(&e, signers(&e, &keys(10), true));
    let account = AccountClient::new(&e, &id);
    let (a, b) = (BytesN::from_array(&e, &[1; 32]), BytesN::from_array(&e, &[2; 32]));
    let value = Bytes::from_slice(&e, &[7; 300]);

    assert_eq!(account.get(&a), None);
    account.apply(&Vec::new(&e), &vec![&e, change(&e, &a, None, Some(&value)), change(&e, &b, None, Some(&value))]);
    let (who, call) = e.auths()[0].clone();
    assert_eq!(who, id);
    assert!(matches!(call.function, AuthorizedFunction::Contract((_, name, _)) if name == Symbol::new(&e, "apply")));
    assert_eq!(account.get(&a), Some(value.clone()));

    let replaced = Bytes::from_slice(&e, &[9; 40]);
    account.apply(&Vec::new(&e), &vec![&e, change(&e, &a, Some(&value), None), change(&e, &b, Some(&value), Some(&replaced))]);
    assert_eq!(account.get(&a), None);
    assert_eq!(account.get(&b), Some(replaced));
}

#[test]
fn a_change_made_from_an_old_value_is_refused_with_its_calls() {
    let e = Env::default();
    e.mock_all_auths();
    let id = create(&e, signers(&e, &keys(33), true));
    let account = AccountClient::new(&e, &id);
    let registry = e.register(MockRegistry, ());
    let (key, other) = (payload(&e, 6), payload(&e, 7));
    let [first, second, third] = [1u8, 2, 3].map(|byte| Bytes::from_array(&e, &[byte; 8]));
    let write = |changes: Vec<VaultChange>| account.try_apply(&vec![&e, claim_call(&e, &registry, 1, &id)], &changes);
    let refused = |changes: Vec<VaultChange>| {
        assert_eq!(write(changes), Err(Ok(AccountError::VaultConflict)));
        assert_eq!(MockRegistryClient::new(&e, &registry).claim(&1), None);
    };

    refused(vec![&e, change(&e, &key, Some(&first), Some(&second))]);
    account.apply(&Vec::new(&e), &vec![&e, change(&e, &key, None, Some(&first))]);
    // Another device that also found nothing there.
    refused(vec![&e, change(&e, &key, None, Some(&second))]);
    account.apply(&Vec::new(&e), &vec![&e, change(&e, &key, Some(&first), Some(&second))]);
    // Another device that still holds the first value, whether it stores or deletes, and next to a good change.
    refused(vec![&e, change(&e, &key, Some(&first), Some(&third))]);
    refused(vec![&e, change(&e, &other, None, Some(&third)), change(&e, &key, Some(&first), None)]);
    assert_eq!((account.get(&key), account.get(&other)), (Some(second.clone()), None));

    // Deleting and storing again does not bring an old value back into force.
    account.apply(&Vec::new(&e), &vec![&e, change(&e, &key, Some(&second), None)]);
    refused(vec![&e, change(&e, &key, Some(&second), Some(&third))]);
    account.apply(&Vec::new(&e), &vec![&e, change(&e, &key, None, Some(&third))]);
    refused(vec![&e, change(&e, &key, Some(&second), Some(&first))]);
    assert_eq!(account.get(&key), Some(third));
}

#[test]
fn vault_rejects_oversized_values_and_keeps_nothing_of_the_call() {
    let e = Env::default();
    e.mock_all_auths();
    let account = AccountClient::new(&e, &create(&e, signers(&e, &keys(11), true)));
    let small = BytesN::random(&e);
    let too_big = Bytes::from_slice(&e, &std::vec![0u8; (MAX_VALUE_LEN + 1) as usize]);
    let changes = vec![
        &e,
        change(&e, &small, None, Some(&Bytes::from_slice(&e, &[1]))),
        change(&e, &BytesN::random(&e), None, Some(&too_big)),
    ];
    assert_eq!(account.try_apply(&Vec::new(&e), &changes), Err(Ok(AccountError::ValueTooLarge)));
    assert_eq!(account.get(&small), None);
}

/// A call of `register_key` on `registry`, which needs `operator`'s authorization.
fn claim_call(e: &Env, registry: &Address, auditor_id: u32, operator: &Address) -> Call {
    let point = BytesN::from_array(e, &[8; 64]);
    Call {
        contract: registry.clone(),
        function: Symbol::new(e, "register_key"),
        args: vec![e, auditor_id.into_val(e), point.into_val(e), operator.into_val(e)],
    }
}

#[test]
fn apply_makes_calls_as_the_account_with_its_vault_changes() {
    let e = Env::default();
    let id = create(&e, signers(&e, &keys(15), true));
    let registry = e.register(MockRegistry, ());
    // Not random, so the recorded test snapshot does not change between runs.
    let key = BytesN::from_array(&e, &[3; 32]);
    let value = Bytes::from_slice(&e, &[4; 20]);
    e.mock_all_auths();

    let calls = vec![&e, claim_call(&e, &registry, 1, &id), claim_call(&e, &registry, 2, &id)];
    AccountClient::new(&e, &id).apply(&calls, &vec![&e, change(&e, &key, None, Some(&value))]);

    // Only `apply` itself needed the account's signature.
    assert_eq!(e.auths().len(), 1);
    assert!(e.auths()[0].1.sub_invocations.is_empty());
    let registry = MockRegistryClient::new(&e, &registry);
    assert_eq!(registry.claim(&1).unwrap().1, id);
    assert_eq!(registry.claim(&2).unwrap().1, id);
    assert_eq!(AccountClient::new(&e, &id).get(&key), Some(value));
}

#[test]
fn a_failing_call_keeps_nothing() {
    let e = Env::default();
    e.mock_all_auths();
    let id = create(&e, signers(&e, &keys(16), true));
    let account = AccountClient::new(&e, &id);
    let registry = e.register(MockRegistry, ());
    let key = BytesN::random(&e);
    let mut missing = claim_call(&e, &registry, 2, &id);
    missing.function = Symbol::new(&e, "no_such_function");

    let calls = vec![&e, claim_call(&e, &registry, 1, &id), missing];
    assert!(account.try_apply(&calls, &vec![&e, change(&e, &key, None, Some(&Bytes::from_slice(&e, &[1])))]).is_err());
    assert_eq!(MockRegistryClient::new(&e, &registry).claim(&1), None);
    assert_eq!(account.get(&key), None);
}

/// A fixed payload, so the recorded test snapshots do not change between runs.
fn payload(e: &Env, n: u8) -> BytesN<32> {
    BytesN::from_array(e, &[n; 32])
}

#[test]
fn a_signature_authorizes_only_its_own_payload() {
    let e = Env::default();
    for (seed, post_quantum) in [(20, true), (21, false)] {
        let k = keys(seed);
        let account = create(&e, signers(&e, &k, post_quantum));
        let signature = sign(&e, &k, &payload(&e, 1), post_quantum.then_some(ML_DSA_CONTEXT));
        assert!(check(&e, &account, &payload(&e, 1), signature.clone(), &call_context(&e)));
        assert!(!check(&e, &account, &payload(&e, 2), signature, &call_context(&e)));
    }
}

#[test]
fn every_changed_byte_spoils_the_signature() {
    let e = Env::default();
    let k = keys(22);
    let account = create(&e, signers(&e, &k, true));
    let good = sign(&e, &k, &payload(&e, 1), Some(ML_DSA_CONTEXT));
    for at in [0, 31, 32, 63] {
        let mut changed = good.clone();
        changed.ed25519.set(at, changed.ed25519.get(at).unwrap() ^ 1);
        assert!(!check(&e, &account, &payload(&e, 1), changed, &call_context(&e)), "Ed25519 byte {at}");
    }
    for at in [0, 1000, 3308] {
        let mut changed = good.clone();
        let mut ml_dsa = good.ml_dsa.clone().unwrap();
        ml_dsa.set(at, ml_dsa.get(at).unwrap() ^ 1);
        changed.ml_dsa = Some(ml_dsa);
        assert!(!check(&e, &account, &payload(&e, 1), changed, &call_context(&e)), "ML-DSA byte {at}");
    }
    assert!(check(&e, &account, &payload(&e, 1), good, &call_context(&e)));
}

#[test]
fn replaced_keys_stop_working() {
    let e = Env::default();
    e.mock_all_auths();
    let (old, new) = (keys(23), keys(24));
    let account = create(&e, signers(&e, &old, true));
    AccountClient::new(&e, &account).set_signers(&signers(&e, &new, true));
    let signed_by = |k: &Keys| sign(&e, k, &payload(&e, 1), Some(ML_DSA_CONTEXT));
    assert!(!check(&e, &account, &payload(&e, 1), signed_by(&old), &call_context(&e)));
    assert!(check(&e, &account, &payload(&e, 1), signed_by(&new), &call_context(&e)));

    // One old and one new half are refused too.
    let mixed = Signature { ed25519: signed_by(&new).ed25519, ml_dsa: signed_by(&old).ml_dsa };
    assert!(!check(&e, &account, &payload(&e, 1), mixed, &call_context(&e)));
}

#[test]
fn a_deployment_hidden_among_calls_is_refused() {
    let e = Env::default();
    let k = keys(25);
    let account = create(&e, signers(&e, &k, true));
    let executable = ContractExecutable::Wasm(payload(&e, 9));
    let deployments = [
        Context::CreateContractHostFn(CreateContractHostFnContext { executable: executable.clone(), salt: payload(&e, 8) }),
        Context::CreateContractWithCtorHostFn(CreateContractWithConstructorHostFnContext {
            executable,
            salt: payload(&e, 8),
            constructor_args: vec![&e],
        }),
    ];
    for deployment in deployments {
        let mut contexts = call_context(&e);
        contexts.push_back(deployment);
        contexts.append(&call_context(&e));
        let signature = sign(&e, &k, &payload(&e, 1), Some(ML_DSA_CONTEXT));
        assert_eq!(
            e.try_invoke_contract_check_auth::<AccountError>(&account, &payload(&e, 1), signature.into_val(&e), &contexts),
            Err(Ok(AccountError::UnsupportedContext))
        );
    }
}

#[test]
fn strangers_change_neither_the_keys_nor_the_vault() {
    let e = Env::default();
    let (owner, thief) = (keys(26), keys(27));
    let id = create(&e, signers(&e, &owner, true));
    let account = AccountClient::new(&e, &id);
    let stranger = Address::generate(&e);
    let theirs = signers(&e, &thief, false);
    let key = payload(&e, 3);
    let changes = vec![&e, change(&e, &key, None, Some(&Bytes::from_slice(&e, &[1])))];
    let no_calls: Vec<Call> = Vec::new(&e);

    let set_signers = MockAuthInvoke { contract: &id, fn_name: "set_signers", args: (theirs.clone(),).into_val(&e), sub_invokes: &[] };
    e.mock_auths(&[MockAuth { address: &stranger, invoke: &set_signers }]);
    assert!(account.try_set_signers(&theirs).is_err());
    let apply = MockAuthInvoke { contract: &id, fn_name: "apply", args: (no_calls.clone(), changes.clone()).into_val(&e), sub_invokes: &[] };
    e.mock_auths(&[MockAuth { address: &stranger, invoke: &apply }]);
    assert!(account.try_apply(&no_calls, &changes).is_err());

    assert_eq!(account.signers(), signers(&e, &owner, true));
    assert_eq!(account.get(&key), None);
}

#[test]
fn a_batch_of_calls_cannot_change_the_accounts_own_keys() {
    let e = Env::default();
    e.mock_all_auths_allowing_non_root_auth();
    let k = keys(28);
    let id = create(&e, signers(&e, &k, true));
    let call = Call {
        contract: id.clone(),
        function: Symbol::new(&e, "set_signers"),
        args: vec![&e, signers(&e, &keys(29), false).into_val(&e)],
    };
    assert!(AccountClient::new(&e, &id).try_apply(&vec![&e, call], &Vec::new(&e)).is_err());
    assert_eq!(AccountClient::new(&e, &id).signers(), signers(&e, &k, true));
}

#[test]
fn vault_limits_and_repeated_keys() {
    let e = Env::default();
    e.mock_all_auths();
    let account = AccountClient::new(&e, &create(&e, signers(&e, &keys(31), true)));
    let other = AccountClient::new(&e, &create(&e, signers(&e, &keys(32), true)));
    let (key, missing) = (payload(&e, 4), payload(&e, 5));
    let largest = Bytes::from_slice(&e, &std::vec![1u8; MAX_VALUE_LEN as usize]);
    let write = |changes: Vec<VaultChange>| account.apply(&Vec::new(&e), &changes);

    write(vec![&e, change(&e, &key, None, Some(&largest)), change(&e, &missing, None, None)]);
    assert_eq!(account.get(&key), Some(largest.clone()));
    assert_eq!(other.get(&key), None);

    // Changes apply in order, so each one for a key starts from what the one before it left.
    let (empty, last) = (Bytes::new(&e), Bytes::from_slice(&e, &[2]));
    write(vec![
        &e,
        change(&e, &key, Some(&largest), None),
        change(&e, &key, None, Some(&empty)),
        change(&e, &key, Some(&empty), Some(&last)),
    ]);
    assert_eq!(account.get(&key), Some(last));
    write(Vec::new(&e));
}

#[test]
fn strangers_cannot_act_through_the_account() {
    let e = Env::default();
    let id = create(&e, signers(&e, &keys(17), true));
    let registry = e.register(MockRegistry, ());
    assert!(AccountClient::new(&e, &id).try_apply(&vec![&e, claim_call(&e, &registry, 1, &id)], &Vec::new(&e)).is_err());
}
