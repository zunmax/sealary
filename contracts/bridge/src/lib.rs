//! Receives USDC sent from other chains with Circle's CCTP, keeps Sealary's fee and pays the recipient that Circle signed
//! for, whoever submits the transfer. Fees stay here until `collect_fees`, because a treasury without a USDC trustline
//! would otherwise stop every delivery. There is no admin, and nothing can be changed after creation.
#![no_std]

use soroban_sdk::{
    contract, contractclient, contracterror, contractimpl, contracttype, panic_with_error, token::TokenClient, Address,
    Bytes, Env,
};

/// The subset of Circle's `MessageTransmitter` this contract calls.
#[contractclient(name = "MessageTransmitterClient")]
pub trait MessageTransmitterInterface {
    /// Checks Circle's signatures, mints the USDC and marks the message as used.
    fn receive_message(e: Env, caller: Address, message: Bytes, attestation: Bytes) -> bool;
}

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum BridgeError {
    /// The message does not name a recipient in the format of [`RECIPIENT_LENGTH_AT`].
    NoRecipient = 1,
    /// The message minted no USDC to this contract.
    NothingArrived = 2,
    InvalidFee = 3,
}

/// Where the length of the recipient's address, a big-endian `u32`, sits in a CCTP message: after the 148-byte
/// header, the burn message's 228 fixed bytes, and 28 bytes of Circle's forwarding hook format. The address
/// follows it as text, such as `G…`.
const RECIPIENT_LENGTH_AT: u32 = 148 + 228 + 28;

/// Length of an account (`G…`) or contract (`C…`) address as text.
const ADDRESS_LENGTH: u32 = 56;

/// Parts of an amount that one unit of `fee_bps` stands for.
const BPS: i128 = 10_000;

/// Highest accepted `fee_bps`: 1%.
pub const MAX_FEE_BPS: u32 = 100;

const DAY_IN_LEDGERS: u32 = 17280;
const INSTANCE_EXTEND_AMOUNT: u32 = 30 * DAY_IN_LEDGERS;
const INSTANCE_TTL_THRESHOLD: u32 = INSTANCE_EXTEND_AMOUNT - DAY_IN_LEDGERS;

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Config {
    /// Circle's `MessageTransmitter` contract.
    pub transmitter: Address,
    pub usdc: Address,
    /// The only address the fees can go to.
    pub treasury: Address,
    /// The fee in hundredths of a percent of the amount that arrived.
    pub fee_bps: u32,
    /// The lowest fee, in stroops of USDC. An amount that is not above it is kept whole, so senders must be warned.
    pub min_fee: i128,
}

#[contracttype]
enum DataKey {
    Config,
}

#[contract]
pub struct Bridge;

#[contractimpl]
impl Bridge {
    pub fn __constructor(e: &Env, config: Config) {
        if config.fee_bps > MAX_FEE_BPS || config.min_fee < 0 {
            panic_with_error!(e, BridgeError::InvalidFee);
        }
        e.storage().instance().set(&DataKey::Config, &config);
    }

    /// Completes a transfer with Circle's `attestation` of `message` and returns what the recipient was paid.
    pub fn deliver(e: &Env, message: Bytes, attestation: Bytes) -> i128 {
        let config = Self::config(e);
        let recipient = recipient(e, &message);
        let me = e.current_contract_address();
        let usdc = TokenClient::new(e, &config.usdc);

        // Collected fees are in the same balance, so only its growth belongs to this transfer.
        let before = usdc.balance(&me);
        MessageTransmitterClient::new(e, &config.transmitter).receive_message(&me, &message, &attestation);
        let arrived = usdc.balance(&me) - before;
        if arrived <= 0 {
            panic_with_error!(e, BridgeError::NothingArrived);
        }
        let paid = arrived - fee(&config, arrived);
        usdc.transfer(&me, &recipient, &paid);
        paid
    }

    /// Moves the collected fees to the treasury and returns how much that was.
    pub fn collect_fees(e: &Env) -> i128 {
        let config = Self::config(e);
        let me = e.current_contract_address();
        let usdc = TokenClient::new(e, &config.usdc);
        let fees = usdc.balance(&me);
        usdc.transfer(&me, &config.treasury, &fees);
        fees
    }

    pub fn config(e: &Env) -> Config {
        e.storage().instance().extend_ttl(INSTANCE_TTL_THRESHOLD, INSTANCE_EXTEND_AMOUNT);
        e.storage().instance().get(&DataKey::Config).expect("set in constructor")
    }
}

/// The fee on `amount`, never more than all of it.
fn fee(config: &Config, amount: i128) -> i128 {
    (amount * i128::from(config.fee_bps) / BPS).max(config.min_fee).min(amount)
}

fn recipient(e: &Env, message: &Bytes) -> Address {
    let address_at = RECIPIENT_LENGTH_AT + 4;
    let end = address_at + ADDRESS_LENGTH;
    if message.len() < end || message.slice(RECIPIENT_LENGTH_AT..address_at) != Bytes::from_array(e, &ADDRESS_LENGTH.to_be_bytes()) {
        panic_with_error!(e, BridgeError::NoRecipient);
    }
    Address::from_string_bytes(&message.slice(address_at..end))
}

#[cfg(test)]
mod test;
