import { StrKey } from "@stellar/stellar-sdk";

/** Whether `text` can be the address of a Sealary account, which is a contract (C). Only those hold private money. */
export const isAccountAddress = (text: string): boolean => StrKey.isValidContract(text);

/** Whether `text` is the address of a wallet (G), which is where a company pays salaries. */
export const isWalletAddress = (text: string): boolean => StrKey.isValidEd25519PublicKey(text);

/** Whether `text` is the address of a wallet (G) or of a contract, such as a Sealary account (C). */
export const isStellarAddress = (text: string): boolean =>
  isAccountAddress(text) || isWalletAddress(text);
