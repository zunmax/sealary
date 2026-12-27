extern crate std;

use soroban_sdk::{
    contract, contractimpl, contracttype,
    testutils::Address as _,
    token::{StellarAssetClient, TokenClient},
    Address, Bytes, BytesN, Env, Error, InvokeError,
};

use crate::{Bridge, BridgeClient, BridgeError, Config, MAX_FEE_BPS};

const USDC: i128 = 10_000_000;

#[contracttype]
enum MockKey {
    Usdc,
    /// Where the next message mints to, and how much.
    Next,
    Used(BytesN<32>),
}

/// Stands in for Circle's contract: it needs the caller's authorization, refuses a bad attestation and a message
/// it has seen, and pays out of USDC it already holds.
#[contract]
struct MockTransmitter;

#[contractimpl]
impl MockTransmitter {
    pub fn __constructor(e: Env, usdc: Address) {
        e.storage().instance().set(&MockKey::Usdc, &usdc);
    }

    pub fn test_next(e: Env, to: Address, amount: i128) {
        e.storage().instance().set(&MockKey::Next, &(to, amount));
    }

    pub fn receive_message(e: Env, caller: Address, message: Bytes, attestation: Bytes) -> bool {
        caller.require_auth();
        assert!(attestation == good_attestation(&e), "bad attestation");
        let used = MockKey::Used(e.crypto().sha256(&message).to_bytes());
        assert!(!e.storage().persistent().has(&used), "nonce already used");
        e.storage().persistent().set(&used, &true);
        let (to, amount): (Address, i128) = e.storage().instance().get(&MockKey::Next).unwrap();
        let usdc: Address = e.storage().instance().get(&MockKey::Usdc).unwrap();
        TokenClient::new(&e, &usdc).transfer(&e.current_contract_address(), &to, &amount);
        true
    }
}

fn good_attestation(e: &Env) -> Bytes {
    Bytes::from_array(e, &[7; 65])
}

struct Setup {
    e: Env,
    bridge: BridgeClient<'static>,
    usdc: TokenClient<'static>,
    transmitter: MockTransmitterClient<'static>,
    treasury: Address,
}

impl Setup {
    /// A CCTP message for `recipient`; `nonce` makes it one of a kind.
    fn message(&self, nonce: u8, recipient: &Address) -> Bytes {
        let mut message = Bytes::from_array(&self.e, &[0; 404]);
        message.set(12, nonce);
        message.extend_from_array(&56u32.to_be_bytes());
        message.append(&recipient.to_string().to_bytes());
        message
    }

    fn deliver(&self, nonce: u8, recipient: &Address, amount: i128) -> i128 {
        self.transmitter.test_next(&self.bridge.address, &amount);
        self.bridge.deliver(&self.message(nonce, recipient), &good_attestation(&self.e))
    }
}

fn setup() -> Setup {
    let e = Env::default();
    let asset = e.register_stellar_asset_contract_v2(Address::generate(&e));
    let transmitter = e.register(MockTransmitter, (asset.address(),));
    e.mock_all_auths();
    StellarAssetClient::new(&e, &asset.address()).mint(&transmitter, &(10_000_000 * USDC));
    // From here on nothing is signed: delivering and collecting must work for anyone.
    e.set_auths(&[]);
    let treasury = e.register(MockTransmitter, (asset.address(),));
    let config = Config {
        transmitter: transmitter.clone(),
        usdc: asset.address(),
        treasury: treasury.clone(),
        fee_bps: 10,
        min_fee: USDC / 5,
    };
    Setup {
        bridge: BridgeClient::new(&e, &e.register(Bridge, (config,))),
        usdc: TokenClient::new(&e, &asset.address()),
        transmitter: MockTransmitterClient::new(&e, &transmitter),
        treasury,
        e,
    }
}

/// A recipient that can hold USDC without a trustline.
fn holder(s: &Setup) -> Address {
    s.e.register(MockTransmitter, (s.usdc.address.clone(),))
}

fn refused<T, C>(result: Result<Result<T, C>, Result<Error, InvokeError>>) -> Option<Error> {
    result.err().and_then(Result::ok)
}

#[test]
fn a_delivery_pays_the_recipient_and_keeps_the_fee() {
    let s = setup();
    let alice = holder(&s);
    assert_eq!(s.deliver(1, &alice, 1_000 * USDC), 999 * USDC);
    assert_eq!(s.usdc.balance(&alice), 999 * USDC);
    assert_eq!(s.usdc.balance(&s.bridge.address), USDC);
}

#[test]
fn small_transfers_pay_the_lowest_fee_and_never_more_than_arrived() {
    let s = setup();
    // (arrived, fee): small, where the percentage takes over, just above, one stroop over the fee, the fee itself, less.
    let cases = [
        (USDC, 2_000_000),
        (200 * USDC, 2_000_000),
        (200 * USDC + 10_000, 2_000_010),
        (2_000_001, 2_000_000),
        (2_000_000, 2_000_000),
        (1_999_999, 1_999_999),
        (1, 1),
    ];
    for (nonce, (arrived, fee)) in cases.into_iter().enumerate() {
        let recipient = holder(&s);
        assert_eq!(s.deliver(nonce as u8, &recipient, arrived), arrived - fee);
        assert_eq!(s.usdc.balance(&recipient), arrived - fee);
    }
}

#[test]
fn fees_already_collected_are_never_paid_to_a_recipient() {
    let s = setup();
    let (alice, bob) = (holder(&s), holder(&s));
    s.deliver(1, &alice, 5_000 * USDC);
    assert_eq!(s.deliver(2, &bob, 1_000 * USDC), 999 * USDC);
    assert_eq!(s.usdc.balance(&s.bridge.address), 6 * USDC);
}

#[test]
fn a_transfer_is_delivered_once() {
    let s = setup();
    let alice = holder(&s);
    s.deliver(1, &alice, 100 * USDC);
    let again = s.bridge.try_deliver(&s.message(1, &alice), &good_attestation(&s.e));
    assert!(again.is_err());
    assert_eq!(s.usdc.balance(&alice), 998 * USDC / 10);
}

#[test]
fn a_message_circle_did_not_sign_pays_nothing() {
    let s = setup();
    let alice = holder(&s);
    s.deliver(1, &alice, 100 * USDC);
    let (before, fees) = (s.usdc.balance(&alice), s.usdc.balance(&s.bridge.address));
    for attestation in [Bytes::new(&s.e), Bytes::from_array(&s.e, &[8; 65])] {
        assert!(s.bridge.try_deliver(&s.message(2, &alice), &attestation).is_err());
    }
    assert_eq!((s.usdc.balance(&alice), s.usdc.balance(&s.bridge.address)), (before, fees));
}

#[test]
fn a_message_that_mints_elsewhere_or_nothing_is_refused() {
    let s = setup();
    let (alice, mallory) = (holder(&s), holder(&s));
    s.deliver(1, &alice, 5_000 * USDC);
    let fees = s.usdc.balance(&s.bridge.address);
    for (to, amount) in [(&mallory, 100 * USDC), (&s.bridge.address, 0)] {
        s.transmitter.test_next(to, &amount);
        let result = s.bridge.try_deliver(&s.message(2, &mallory), &good_attestation(&s.e));
        assert_eq!(refused(result), Some(BridgeError::NothingArrived.into()));
    }
    assert_eq!((s.usdc.balance(&mallory), s.usdc.balance(&s.bridge.address)), (0, fees));
}

#[test]
fn a_message_without_a_readable_recipient_is_refused_and_stays_unused() {
    let s = setup();
    let alice = holder(&s);
    let good = s.message(1, &alice);
    let mut wrong_length = good.clone();
    wrong_length.set(407, 55);
    let mut huge_length = good.clone();
    huge_length.set(404, 0xff);
    s.transmitter.test_next(&s.bridge.address, &USDC);
    for message in [Bytes::new(&s.e), good.slice(0..404), good.slice(0..good.len() - 1), wrong_length, huge_length] {
        let result = s.bridge.try_deliver(&message, &good_attestation(&s.e));
        assert_eq!(refused(result), Some(BridgeError::NoRecipient.into()));
    }
    let mut mistyped = good.clone();
    mistyped.set(420, b'!');
    assert!(s.bridge.try_deliver(&mistyped, &good_attestation(&s.e)).is_err());
    assert_eq!(s.usdc.balance(&s.bridge.address), 0);
    s.bridge.deliver(&good, &good_attestation(&s.e));
}

#[test]
fn bytes_after_the_recipient_are_ignored() {
    let s = setup();
    let alice = holder(&s);
    let mut message = s.message(1, &alice);
    message.extend_from_array(&[1, 2, 3]);
    s.transmitter.test_next(&s.bridge.address, &USDC);
    assert_eq!(s.bridge.deliver(&message, &good_attestation(&s.e)), USDC - 2_000_000);
}

#[test]
fn a_recipient_who_cannot_hold_usdc_yet_can_be_paid_later() {
    let s = setup();
    // An account that does not exist has no trustline, so the payout fails and the transfer stays open.
    let missing = Address::from_str(&s.e, "GA7QYNF7SOWQ3GLR2BGMZEHXAVIRZA4KVWLTJJFC7MGXUA74P7UJVSGZ");
    s.transmitter.test_next(&s.bridge.address, &USDC);
    let message = s.message(1, &missing);
    assert!(s.bridge.try_deliver(&message, &good_attestation(&s.e)).is_err());
    assert_eq!(s.usdc.balance(&s.bridge.address), 0);
    assert!(s.bridge.try_deliver(&message, &good_attestation(&s.e)).is_err());
}

#[test]
fn anyone_collects_the_fees_but_only_for_the_treasury() {
    let s = setup();
    let alice = holder(&s);
    s.deliver(1, &alice, 1_000 * USDC);
    s.deliver(2, &alice, USDC);
    assert_eq!(s.bridge.collect_fees(), USDC + 2_000_000);
    assert_eq!(s.usdc.balance(&s.treasury), USDC + 2_000_000);
    assert_eq!(s.usdc.balance(&s.bridge.address), 0);
    assert_eq!(s.bridge.collect_fees(), 0);
}

#[test]
fn a_very_large_transfer_is_paid() {
    let s = setup();
    let alice = holder(&s);
    assert_eq!(s.deliver(1, &alice, 10_000_000 * USDC), 9_990_000 * USDC);
}

#[test]
fn a_huge_lowest_fee_takes_no_more_than_arrived() {
    let s = setup();
    let config = Config { min_fee: i128::MAX, ..s.bridge.config() };
    let bridge = BridgeClient::new(&s.e, &s.e.register(Bridge, (config,)));
    let alice = holder(&s);
    s.transmitter.test_next(&bridge.address, &(100 * USDC));
    assert_eq!(bridge.deliver(&s.message(1, &alice), &good_attestation(&s.e)), 0);
    assert_eq!((s.usdc.balance(&alice), s.usdc.balance(&bridge.address)), (0, 100 * USDC));
}

#[test]
#[should_panic(expected = "Error(Contract, #3)")]
fn a_fee_above_one_percent_is_refused() {
    let s = setup();
    s.e.register(Bridge, (Config { fee_bps: MAX_FEE_BPS + 1, ..s.bridge.config() },));
}

#[test]
#[should_panic(expected = "Error(Contract, #3)")]
fn a_negative_lowest_fee_is_refused() {
    let s = setup();
    s.e.register(Bridge, (Config { min_fee: -1, ..s.bridge.config() },));
}
