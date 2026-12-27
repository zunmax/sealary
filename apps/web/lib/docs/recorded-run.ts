import data from "./recorded-run.json";

/** One payroll on Stellar testnet, as `npm run demo -- --record` writes it. */
type RecordedRun = {
  /** An ISO date. */
  recordedAt: string;
  accounts: { name: string; address: string; about: string }[];
  steps: {
    title: string;
    text: string;
    /** Empty when there is nothing to say, like `staysHidden`. */
    everyoneSees: string;
    staysHidden: string;
    /** Their hashes. */
    transactions: string[];
  }[];
  refused: { title: string; reason: string }[];
  checks: string[];
};

export const recordedRun: RecordedRun = data;

const EXPLORER = "https://stellar.expert/explorer/testnet";

/** The explorer has separate pages for contracts, whose addresses start with C, and for wallets. */
export const accountUrl = (address: string) =>
  `${EXPLORER}/${address.startsWith("C") ? "contract" : "account"}/${address}`;
export const transactionUrl = (hash: string) => `${EXPLORER}/tx/${hash}`;

/** The first and last characters of an address or a transaction hash. The word joiners around the dots stop a line break. */
export const shortId = (value: string) => `${value.slice(0, 4)}\u2060…\u2060${value.slice(-4)}`;
