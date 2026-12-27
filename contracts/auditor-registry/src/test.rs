extern crate std;

use soroban_sdk::{
    contract, contractimpl, symbol_short,
    testutils::{Address as _, MockAuth, MockAuthInvoke},
    vec, Address, BytesN, ContractExecutable, Env, IntoVal,
};

use crate::{AuditorRegistry, AuditorRegistryClient, RegistryError};

/// Auditor public keys for secrets 1 and 2 (k·H on Grumpkin), computed with the confidential-token SDK.
const KEY_1: [u8; 64] = hex_literal(
    "054aa86a73cb8a34525e5bbed6e43ba1198e860f5f3950268f71df4591bde402209dcfbf2cfb57f9f6046f44d71ac6faf87254afc7407c04eb621a6287cac126",
);
const KEY_2: [u8; 64] = hex_literal(
    "1a1c12fbdc3d5a8840548ba633d8768b18a475f14de731b0297b327681566dbf117e3368903c553844411ccf849d257d94e880635475b150c9b4cb429210b511",
);

const fn hex_literal(s: &str) -> [u8; 64] {
    let bytes = s.as_bytes();
    let mut out = [0u8; 64];
    let mut i = 0;
    while i < 64 {
        out[i] = (nibble(bytes[2 * i]) << 4) | nibble(bytes[2 * i + 1]);
        i += 1;
    }
    out
}

const fn nibble(c: u8) -> u8 {
    match c {
        b'0'..=b'9' => c - b'0',
        b'a'..=b'f' => c - b'a' + 10,
        _ => panic!("not hex"),
    }
}

fn setup() -> (Env, AuditorRegistryClient<'static>) {
    let e = Env::default();
    e.mock_all_auths();
    let id = e.register(AuditorRegistry, (BytesN::from_array(&e, &[0; 32]),));
    let client = AuditorRegistryClient::new(&e, &id);
    (e, client)
}

#[test]
fn register_then_read_key_and_owner() {
    let (e, client) = setup();
    let alice = Address::generate(&e);
    let key = BytesN::from_array(&e, &KEY_1);

    client.register_key(&7, &key, &alice);

    assert_eq!(client.get_key(&7), key);
    assert_eq!(client.owner_of(&7), Some(alice));
    assert_eq!(client.owner_of(&8), None);
}

#[test]
#[should_panic(expected = "Error(Contract, #3300)")]
fn an_id_can_be_claimed_once() {
    let (e, client) = setup();
    client.register_key(&7, &BytesN::from_array(&e, &KEY_1), &Address::generate(&e));
    client.register_key(&7, &BytesN::from_array(&e, &KEY_2), &Address::generate(&e));
}

#[test]
fn owner_rotates_key() {
    let (e, client) = setup();
    let alice = Address::generate(&e);
    client.register_key(&7, &BytesN::from_array(&e, &KEY_1), &alice);

    client.rotate_key(&7, &BytesN::from_array(&e, &KEY_2), &alice);

    assert_eq!(client.get_key(&7), BytesN::from_array(&e, &KEY_2));
}

#[test]
fn a_replaced_key_never_comes_back() {
    let (e, client) = setup();
    let alice = Address::generate(&e);
    let [first, second] = [KEY_1, KEY_2].map(|key| BytesN::from_array(&e, &key));
    client.register_key(&7, &first, &alice);
    client.register_key(&8, &second, &alice);

    client.rotate_key(&7, &second, &alice);

    for old in [&first, &second] {
        assert_eq!(client.try_rotate_key(&7, old, &alice), Err(Ok(RegistryError::ReplacedKey.into())));
    }
    assert_eq!(client.get_key(&7), second);
    // Another id can still use a key that this one had.
    client.rotate_key(&8, &first, &alice);
}

#[test]
#[should_panic(expected = "Error(Contract, #1)")]
fn only_owner_rotates_key() {
    let (e, client) = setup();
    client.register_key(&7, &BytesN::from_array(&e, &KEY_1), &Address::generate(&e));
    client.rotate_key(&7, &BytesN::from_array(&e, &KEY_2), &Address::generate(&e));
}

#[test]
#[should_panic(expected = "Error(Contract, #3303)")]
fn off_curve_key_is_rejected() {
    let (e, client) = setup();
    let mut bad = KEY_1;
    bad[63] ^= 1;
    client.register_key(&7, &BytesN::from_array(&e, &bad), &Address::generate(&e));
}

#[test]
fn invalid_keys_are_refused_and_leave_the_id_free() {
    let (e, client) = setup();
    let alice = Address::generate(&e);
    // The modulus of the curve's base field: zero written in a second way.
    let modulus = "30644e72e131a029b85045b68181585d2833e84879b9709143e1f593f0000001";
    let zeros = "0000000000000000000000000000000000000000000000000000000000000000";
    let mut off_curve = KEY_1;
    off_curve[0] ^= 1;
    let invalid = [
        [0; 64],
        [0xff; 64],
        hex_literal(&std::format!("{modulus}{zeros}")),
        hex_literal(&std::format!("{zeros}{modulus}")),
        hex_literal(&std::format!("{modulus}{modulus}")),
        off_curve,
    ];
    for point in invalid {
        assert!(client.try_register_key(&7, &BytesN::from_array(&e, &point), &alice).is_err());
        assert_eq!(client.owner_of(&7), None);
    }
    client.register_key(&7, &BytesN::from_array(&e, &KEY_1), &alice);
    for point in invalid {
        assert!(client.try_rotate_key(&7, &BytesN::from_array(&e, &point), &alice).is_err());
        assert_eq!(client.get_key(&7), BytesN::from_array(&e, &KEY_1));
    }
}

#[test]
fn nobody_claims_or_rotates_in_someone_elses_name() {
    let (e, client) = setup();
    let (alice, mallory) = (Address::generate(&e), Address::generate(&e));
    let (key_1, key_2) = (BytesN::from_array(&e, &KEY_1), BytesN::from_array(&e, &KEY_2));
    let as_mallory = |function: &str, key: &BytesN<64>| {
        let args = (7u32, key.clone(), alice.clone()).into_val(&e);
        let invoke = MockAuthInvoke { contract: &client.address, fn_name: function, args, sub_invokes: &[] };
        e.mock_auths(&[MockAuth { address: &mallory, invoke: &invoke }]);
    };
    as_mallory("register_key", &key_1);
    assert!(client.try_register_key(&7, &key_1, &alice).is_err());
    assert_eq!(client.owner_of(&7), None);

    e.mock_all_auths();
    client.register_key(&7, &key_1, &alice);
    as_mallory("rotate_key", &key_2);
    assert!(client.try_rotate_key(&7, &key_2, &alice).is_err());
    assert_eq!((client.get_key(&7), client.owner_of(&7)), (key_1, Some(alice)));
}

#[test]
fn ids_are_independent_up_to_the_largest() {
    let (e, client) = setup();
    let (alice, bob) = (Address::generate(&e), Address::generate(&e));
    let (key_1, key_2) = (BytesN::from_array(&e, &KEY_1), BytesN::from_array(&e, &KEY_2));
    client.register_key(&0, &key_1, &alice);
    client.register_key(&u32::MAX, &key_1, &bob);
    client.rotate_key(&0, &key_2, &alice);
    assert_eq!((client.get_key(&0), client.get_key(&u32::MAX)), (key_2.clone(), key_1));
    assert_eq!(client.owner_of(&u32::MAX), Some(bob));
    assert!(client.try_rotate_key(&1, &key_2, &alice).is_err());
    assert!(client.try_get_key(&1).is_err());
}

/// Uses old keys as the payroll does: those of its employer, for as long as one of its own calls runs.
#[contract]
pub struct Caller;

#[contractimpl]
impl Caller {
    pub fn __constructor(e: Env, employer: Address) {
        e.storage().instance().set(&symbol_short!("employer"), &employer);
    }

    pub fn employer(e: Env) -> Address {
        e.storage().instance().get(&symbol_short!("employer")).unwrap()
    }

    pub fn key_while_paying(e: Env, registry: Address, auditor_id: u32, key: BytesN<64>) -> BytesN<64> {
        let registry = AuditorRegistryClient::new(&e, &registry);
        let (me, keys) = (e.current_contract_address(), vec![&e, (auditor_id, key)]);
        registry.use_keys(&me, &Self::employer(e.clone()), &keys);
        let answer = registry.get_key(&auditor_id);
        registry.restore_keys(&me, &keys);
        answer
    }
}

/// A registry that takes [`Caller`] for the payroll, and the payroll of the employer who replaced key 1 of id 7 by key 2.
fn setup_replaced(e: &Env) -> (AuditorRegistryClient<'static>, CallerClient<'static>) {
    e.mock_all_auths();
    let alice = Address::generate(e);
    let code = e.upload(Caller);
    let registry = AuditorRegistryClient::new(e, &e.register(AuditorRegistry, (code.clone(),)));
    let deployer = e.deployer().with_address(alice.clone(), BytesN::from_array(e, &[1; 32]));
    let payroll = CallerClient::new(e, &deployer.deploy_contract(ContractExecutable::Wasm(code), (alice.clone(),)));
    registry.register_key(&7, &BytesN::from_array(e, &KEY_1), &alice);
    registry.rotate_key(&7, &BytesN::from_array(e, &KEY_2), &alice);
    e.set_auths(&[]);
    (registry, payroll)
}

/// Otherwise anyone could make a payroll for a token of their own, which then sends to others with their old keys.
#[test]
fn a_payroll_uses_only_the_keys_of_its_employer() {
    let e = Env::default();
    let (registry, payroll) = setup_replaced(&e);
    e.mock_all_auths();
    let (bob, old, new) =
        (Address::generate(&e), BytesN::from_array(&e, &KEY_1), BytesN::from_array(&e, &KEY_2));
    registry.register_key(&8, &old, &bob);
    registry.rotate_key(&8, &new, &bob);
    let result = registry.try_use_keys(&payroll.address, &payroll.employer(), &vec![&e, (8, old)]);
    assert_eq!(result, Err(Ok(RegistryError::NotOwner.into())));
    assert_eq!(registry.get_key(&8), new);
}

#[test]
fn a_payroll_uses_a_replaced_key_only_while_it_pays() {
    let e = Env::default();
    let (registry, payroll) = setup_replaced(&e);
    let (old, new) = (BytesN::from_array(&e, &KEY_1), BytesN::from_array(&e, &KEY_2));
    assert_eq!(payroll.key_while_paying(&registry.address, &7, &old), old);
    assert_eq!(registry.get_key(&7), new);
    assert_eq!(payroll.key_while_paying(&registry.address, &7, &new), new);
    assert_eq!(registry.get_key(&7), new);
}

#[test]
fn only_the_payrolls_code_uses_a_replaced_key() {
    let e = Env::default();
    let (registry, payroll) = setup_replaced(&e);
    let (old, new) = (BytesN::from_array(&e, &KEY_1), BytesN::from_array(&e, &KEY_2));
    let keys = vec![&e, (7, old.clone())];
    // Registered again, the same contract gets another code hash.
    let alice = payroll.employer();
    let stranger = CallerClient::new(&e, &e.register(Caller, (alice.clone(),)));
    assert!(stranger.try_key_while_paying(&registry.address, &7, &old).is_err());
    assert!(registry.try_use_keys(&payroll.address, &alice, &keys).is_err());
    e.mock_all_auths();
    let refused = Err(Ok(RegistryError::NotPayroll.into()));
    assert_eq!(registry.try_use_keys(&stranger.address, &alice, &keys), refused);
    assert_eq!(registry.try_use_keys(&Address::generate(&e), &alice, &keys), refused);
    assert_eq!(registry.try_restore_keys(&stranger.address, &keys), refused);
    assert_eq!(registry.get_key(&7), new);
}

#[test]
fn a_key_that_was_never_registered_is_not_used() {
    let e = Env::default();
    let (registry, payroll) = setup_replaced(&e);
    assert!(payroll.try_key_while_paying(&registry.address, &7, &BytesN::from_array(&e, &[9; 64])).is_err());
    e.mock_all_auths();
    let alice = payroll.employer();
    registry.register_key(&8, &BytesN::from_array(&e, &KEY_2), &alice);
    // Replaced under id 7, but never a key of id 8.
    let old = BytesN::from_array(&e, &KEY_1);
    let result = registry.try_use_keys(&payroll.address, &alice, &vec![&e, (8, old)]);
    assert_eq!(result, Err(Ok(RegistryError::UnknownKey.into())));
    assert_eq!(registry.get_key(&7), BytesN::from_array(&e, &KEY_2));
}

#[test]
fn register_requires_operator_auth() {
    let (e, client) = setup();
    let alice = Address::generate(&e);
    client.register_key(&7, &BytesN::from_array(&e, &KEY_1), &alice);
    let auths = e.auths();
    assert_eq!(auths.len(), 1);
    assert_eq!(auths[0].0, alice);
}
