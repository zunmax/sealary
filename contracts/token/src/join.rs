//! The message by which a Stellar wallet joins Sealary, built again here so that its signature can be checked.
use soroban_sdk::{Bytes, BytesN, Env};

/// A payment code: a curve point in short form that keys are sent to, and the number that stands for its owner.
pub const CODE_LENGTH: usize = 65;
/// Where the owner's number is in a payment code.
pub const OWNER: usize = 33;

/// `paymentCodeMessage` of the SDK writes the same text, with the code and this token's address in the two gaps.
const TEXT: [&str; 2] = [
    "Sealary payment code\n\nSign this to receive private salaries at this wallet. It is free and moves no money. Everyone can see that this wallet uses Sealary, and whoever made this code gets the salaries, so sign it only in Sealary.\n\nCode: ",
    "\nToken: ",
];

/// What SEP-53 puts before a message, so that no transaction can look like one.
const PREFIX: &str = "Stellar Signed Message:\n";

const ALPHABET: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
const CODE_TEXT_LENGTH: usize = (CODE_LENGTH * 4).div_ceil(3);
const ADDRESS_LENGTH: usize = 56;

/// The hash that a wallet signs for `code`.
pub fn signed_hash(e: &Env, code: &BytesN<CODE_LENGTH>) -> Bytes {
    let mut token = [0; ADDRESS_LENGTH];
    e.current_contract_address().to_string().copy_into_slice(&mut token);
    let mut message = Bytes::from_slice(e, PREFIX.as_bytes());
    message.extend_from_slice(TEXT[0].as_bytes());
    message.extend_from_slice(&base64url(&code.to_array()));
    message.extend_from_slice(TEXT[1].as_bytes());
    message.extend_from_slice(&token);
    e.crypto().sha256(&message).into()
}

/// `code` as text, without padding.
fn base64url(code: &[u8; CODE_LENGTH]) -> [u8; CODE_TEXT_LENGTH] {
    let mut text = [0; CODE_TEXT_LENGTH];
    for (i, letter) in text.iter_mut().enumerate() {
        let bit = i * 6;
        let next = code.get(bit / 8 + 1).copied().unwrap_or(0);
        let pair = u16::from_be_bytes([code[bit / 8], next]);
        *letter = ALPHABET[usize::from(pair >> (10 - bit % 8)) % 64];
    }
    text
}
