extern crate std;

use soroban_sdk::{
    testutils::{Address as _, MockAuth, MockAuthInvoke},
    Address, Bytes, Env, Error, IntoVal,
};
use stellar_confidential::verifier::CircuitType;

use crate::{Verifier, VerifierClient, VerifierError, MAX_SALARIES};

/// The key of the circuit that pays one salary, with a real proof and the public inputs it was made for.
const KEY: &[u8] = include_bytes!("../fixtures/one_salary.key.bin");
const INPUTS: &[u8] = include_bytes!("../fixtures/one_salary.inputs.bin");
const PROOF: &[u8] = include_bytes!("../fixtures/one_salary.proof.bin");
/// A proof of the same payment that does not hide its amount.
const OPEN_PROOF: &[u8] = include_bytes!("../fixtures/one_salary.open_proof.bin");

/// The same of the circuit that claims a salary.
const CLAIM_KEY: &[u8] = include_bytes!("../fixtures/claim.key.bin");
const CLAIM_INPUTS: &[u8] = include_bytes!("../fixtures/claim.inputs.bin");
const CLAIM_PROOF: &[u8] = include_bytes!("../fixtures/claim.proof.bin");

struct Setup {
    e: Env,
    verifier: VerifierClient<'static>,
    publisher: Address,
}

fn setup() -> Setup {
    let e = Env::default();
    e.mock_all_auths();
    let publisher = Address::generate(&e);
    let verifier = VerifierClient::new(&e, &e.register(Verifier, (publisher.clone(),)));
    Setup { e, verifier, publisher }
}

impl Setup {
    fn bytes(&self, bytes: &[u8]) -> Bytes {
        Bytes::from_slice(&self.e, bytes)
    }

    /// `bytes` with the lowest bit of byte `at` turned over.
    fn changed(&self, bytes: &[u8], at: usize) -> Bytes {
        let mut changed = bytes.to_vec();
        changed[at] ^= 1;
        self.bytes(&changed)
    }
}

fn error(error: VerifierError) -> Error {
    Error::from_contract_error(error as u32)
}

#[test]
fn a_real_proof_is_accepted() {
    let s = setup();
    s.verifier.add_salaries_key(&1, &s.bytes(KEY));
    assert!(s.verifier.verify_salaries(&1, &s.bytes(INPUTS), &s.bytes(PROOF)));
}

#[test]
fn a_changed_proof_or_input_is_refused() {
    let s = setup();
    s.verifier.add_salaries_key(&1, &s.bytes(KEY));
    let (inputs, proof) = (s.bytes(INPUTS), s.bytes(PROOF));
    assert!(!s.verifier.verify_salaries(&1, &s.changed(INPUTS, 31), &proof));
    assert!(!s.verifier.verify_salaries(&1, &s.changed(INPUTS, INPUTS.len() - 1), &proof));
    assert!(!s.verifier.verify_salaries(&1, &inputs, &s.changed(PROOF, PROOF.len() - 1)));
    assert!(!s.verifier.verify_salaries(&1, &inputs, &proof.slice(..proof.len() - 32)));
    assert!(!s.verifier.verify_salaries(&1, &inputs.slice(..inputs.len() - 32), &proof));
    assert!(!s.verifier.verify_salaries(&1, &inputs, &Bytes::new(&s.e)));
}

#[test]
fn each_circuit_has_its_own_key() {
    let s = setup();
    let (key, inputs, proof) = (s.bytes(KEY), s.bytes(INPUTS), s.bytes(PROOF));
    s.verifier.add_key(&CircuitType::Transfer, &key);
    assert!(s.verifier.verify_proof(&CircuitType::Transfer, &inputs, &proof));
    let missing = Err(Ok(error(VerifierError::NoKey)));
    assert_eq!(s.verifier.try_verify_proof(&CircuitType::Withdraw, &inputs, &proof), missing);
    assert_eq!(s.verifier.try_verify_salaries(&1, &inputs, &proof), missing);
}

#[test]
fn a_key_is_added_once() {
    let s = setup();
    let key = s.bytes(KEY);
    let exists = Err(Ok(error(VerifierError::KeyExists)));
    s.verifier.add_salaries_key(&1, &key);
    assert_eq!(s.verifier.try_add_salaries_key(&1, &key), exists);
    s.verifier.add_key(&CircuitType::Register, &key);
    assert_eq!(s.verifier.try_add_key(&CircuitType::Register, &key), exists);
}

#[test]
fn bytes_that_are_no_key_are_refused() {
    let s = setup();
    let invalid = Err(Ok(error(VerifierError::InvalidKey)));
    assert_eq!(s.verifier.try_add_salaries_key(&1, &Bytes::new(&s.e)), invalid);
    assert_eq!(s.verifier.try_add_key(&CircuitType::Register, &s.bytes(&KEY[1..])), invalid);
}

#[test]
fn a_key_is_for_1_to_25_salaries() {
    let s = setup();
    let key = s.bytes(KEY);
    for count in [0, MAX_SALARIES + 1] {
        assert_eq!(
            s.verifier.try_add_salaries_key(&count, &key),
            Err(Ok(error(VerifierError::InvalidCount)))
        );
    }
    s.verifier.add_salaries_key(&MAX_SALARIES, &key);
}

#[test]
fn only_the_publisher_adds_keys() {
    let s = setup();
    let key = s.bytes(KEY);
    let signed_by = |who: &Address| {
        s.verifier
            .mock_auths(&[MockAuth {
                address: who,
                invoke: &MockAuthInvoke {
                    contract: &s.verifier.address,
                    fn_name: "add_salaries_key",
                    args: (1_u32, key.clone()).into_val(&s.e),
                    sub_invokes: &[],
                },
            }])
            .try_add_salaries_key(&1, &key)
    };
    assert!(signed_by(&Address::generate(&s.e)).is_err());
    assert_eq!(signed_by(&s.publisher), Ok(Ok(())));
}

#[test]
fn a_real_claim_is_accepted() {
    let s = setup();
    s.verifier.add_claim_key(&s.bytes(CLAIM_KEY));
    assert!(s.verifier.verify_claim(&s.bytes(CLAIM_INPUTS), &s.bytes(CLAIM_PROOF)));
}

#[test]
fn a_changed_claim_is_refused() {
    let s = setup();
    s.e.cost_estimate().budget().reset_unlimited();
    s.verifier.add_claim_key(&s.bytes(CLAIM_KEY));
    let (inputs, proof) = (s.bytes(CLAIM_INPUTS), s.bytes(CLAIM_PROOF));
    for last_of_word in (31..CLAIM_INPUTS.len()).step_by(32) {
        assert!(!s.verifier.verify_claim(&s.changed(CLAIM_INPUTS, last_of_word), &proof));
    }
    for last_of_word in (31..CLAIM_PROOF.len()).step_by(13 * 32) {
        assert!(!s.verifier.verify_claim(&inputs, &s.changed(CLAIM_PROOF, last_of_word)), "byte {last_of_word}");
    }
    assert!(!s.verifier.verify_claim(&inputs, &proof.slice(..proof.len() - 32)));
    assert!(!s.verifier.verify_claim(&inputs.slice(..inputs.len() - 32), &proof));
    assert!(!s.verifier.verify_claim(&inputs, &Bytes::new(&s.e)));
}

/// Both kinds of proof use the same key, so only the check itself keeps out a proof that hides nothing.
#[test]
fn a_proof_that_does_not_hide_is_refused() {
    let s = setup();
    let (key, inputs) = (s.bytes(KEY), s.bytes(INPUTS));
    s.verifier.add_claim_key(&key);
    s.verifier.add_salaries_key(&1, &key);
    s.verifier.add_key(&CircuitType::Transfer, &key);
    for (proof, hides) in [(s.bytes(PROOF), true), (s.bytes(OPEN_PROOF), false)] {
        assert_eq!(s.verifier.verify_claim(&inputs, &proof), hides);
        assert_eq!(s.verifier.verify_salaries(&1, &inputs, &proof), hides);
        assert_eq!(s.verifier.verify_proof(&CircuitType::Transfer, &inputs, &proof), hides);
    }
}
