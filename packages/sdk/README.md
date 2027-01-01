# @sealary/sdk

Private payroll on Stellar from your own code. A company can pay anyone in USDC with only their Stellar address, and nobody else can see which salary reached whom, or how much it was.

It runs on **Stellar testnet** only. The contracts are not audited, so do not use it with real money.

The Sealary app is at [sealary.xyz](https://sealary.xyz), and its [developer guides](https://sealary.xyz/docs/developers) explain this SDK step by step.

## Requirements

- Node.js 22.12 or later.
- `"type": "module"` in your `package.json`. The SDK ships only as ECMAScript modules.

## Install

```sh
npm install @sealary/sdk @stellar/stellar-sdk@17
```

`@stellar/stellar-sdk` is a peer dependency, so that your program and this SDK use the same copy of it.

`npm audit` may report the axios package, which is inside the Stellar SDK. To remove the report, add `"overrides": { "axios": "^1.22.0" }` to your `package.json` and install again.

## Open an account

A Sealary account holds a private USDC balance. All of its keys come from one signature of a Stellar wallet, so the same wallet always gets the same account back.

```ts
import { Keypair } from "@stellar/stellar-sdk";
import { SealaryClient, friendbot, setUpAccount, unlockAccount } from "@sealary/sdk";
import { registerCircuit } from "@sealary/sdk/circuits";
import { CircuitProver, keypairSigner } from "@sealary/sdk/token";

const client = new SealaryClient();
const wallet = Keypair.random();
await friendbot(client.network, wallet.publicKey());

const signer = keypairSigner(wallet.secret(), client.network.passphrase);
const signMessage = async (message: string) => wallet.signMessage(message);
const secrets = await unlockAccount(client, signMessage, wallet.publicKey());

const prover = new CircuitProver(registerCircuit, { zk: true });
await setUpAccount(client, signer, secrets, prover);
await prover.destroy();
console.log("Private account:", secrets.address);
```

The contracts accept only proofs that hide what they prove, so every `CircuitProver` needs `{ zk: true }`.

Here the wallet pays for its own account, so everyone can see that the two belong together. For someone who has a salary waiting, `relayNewAccount` has a relayer create the account instead, and the wallet then needs no XLM and shows up nowhere.

## Keys and the order of a payroll

Three terms run through the rest of this page:

- A **payment code** is public and belongs to one wallet, which signs it once to **join**. Its secret half claims the wallet's salaries. It does not show the wallet's private account.
- A **reading key** opens what one company pays one person. It cannot move money. The company makes one for each person, and only the two of them ever have it.
- A **waiting key** opens what the company pays that person before they have the reading key. It follows from the reading key, but does not reveal it. A relayer keeps it until the person joins.

A company does these steps, in order:

1. It opens an account and converts USDC into its private balance.
2. It deploys its own payroll contract.
3. It leaves a waiting key with a relayer for each person who has not joined.
4. It pays a run to the normal Stellar addresses of its people.
5. It looks up who has joined, and passes each of them their reading key.

An employee does these steps, in order:

1. They sign in, which makes the keys of their account.
2. They join once with a signed payment code.
3. They receive a waiting key from the relayer, or the reading key from the company.
4. They find a salary, prove that one in the list is theirs without telling which, and add it to their private balance.

## Be paid by a company

A company needs only the normal address of a wallet, and can pay it before its owner has ever used Sealary. All salaries of all companies go into one list in the token contract, each locked to an address that nobody can read there. To take salaries out, the wallet joins once with a signed payment code. These lines continue the program above:

```ts
import { relayJoin, signPaymentCode } from "@sealary/sdk";

const relayerUrl = "http://localhost:8790"; // a relayer from the Sealary repository
await relayJoin(relayerUrl, await signPaymentCode(client, signMessage, secrets));
console.log("Pay me at", wallet.publicKey());
```

A wallet joins once, and its code can never be replaced. Everyone can see that it joined, but not who pays it.

`syncSalaries` finds the salaries of a wallet. `proveClaim` proves that one salary in the list belongs to it without telling which one, and `addSalary` moves that one into the private account. `relaySalary` has a relayer do that for free.

## Pay a run

`deployPayroll` deploys the payroll contract of a company, and `PayrollClient` reads and runs it. Its `payNow` pays a run of up to 200 people. Each payment says in `hasKey` whether the person has their reading key already. The salary is then sealed with that key, and otherwise with the waiting key. The reading key opens both kinds.

`syncJoined` finds out who has joined. From that, `keyHandOver` tells who has their reading key, who joined and has none yet, and who has not joined:

- For someone who has not joined, `waitingKeyFor` makes a waiting key and `leaveWaitingKeys` leaves it with a relayer before the company pays. The relayer passes it on when they join, so they need nothing more from the company. Whoever controls the relayer could read these salaries by trying addresses.
- For someone who has joined, `relayReadingKeys` sends the reading key, sealed for its owner. No server can open it.

`readingKeyText` writes a reading key as text, which the company can give someone directly. `openReadingKeyText` and `withReadingKey` read it.

`examples/run-payroll.ts` in the repository runs all of this, from an empty wallet to a salary in the private balance of an employee.

A year after it paid a salary, a company can take it back with `takeBackSalary` if the wallet never joined.

## Read a balance

`AccountEngine` computes a private balance from the events of the account. `spendable.v` is the amount in units of 0.0000001 USDC. These lines also continue the program above:

```ts
import { AccountEngine, decimalAmount } from "@sealary/sdk";
import { MemoryStore } from "@sealary/sdk/token";

const engine = new AccountEngine({ client }, secrets, new MemoryStore());
const { spendable } = await engine.sync();
console.log("Private balance:", decimalAmount(spendable.v), "USDC");
```

`MemoryStore` forgets everything when the program ends. A `StateStore` of your own can keep the state, so that the next read continues where the last one stopped. The state shows the balance in readable form, so store it encrypted.

## Fees

The token contract keeps 0.25% of USDC that enters a private balance, and 0.20 USDC for each salary. What a company paid for salaries comes off its next 0.25%, so it never pays both. `feeCredit` and `depositFee` tell what a deposit will cost.

Each salary that a relayer adds brings 5 free relayed transactions. After those, a private payment or a transfer of public USDC costs 0.20 USDC, and unshielding costs 0.25%, but at least 0.20 USDC. An account that pays its own network fees in XLM pays none of the relayer's fees.

USDC from another network costs 0.1% of what arrives, but at least 0.20 USDC, and Circle may take a small fee of its own. Send at least 1 USDC. On Arc, keep 0.1 USDC in the wallet, because it pays the network fees in USDC.

## What to import

| Import                  | What it has                                                                                              |
| ----------------------- | -------------------------------------------------------------------------------------------------------- |
| `@sealary/sdk`          | Accounts, salaries, payroll runs, agent budgets, gas, ledgers, payment proofs, the bridge, relayed calls |
| `@sealary/sdk/token`    | The confidential token below it: `CircuitProver`, stores, signers, disclosure                            |
| `@sealary/sdk/circuits` | The circuits that `CircuitProver` needs                                                                  |
| `@sealary/sdk/agents`   | The encrypted channel and tool definitions that `@sealary/agent` builds on                               |

## Configuration

- Pass your own `Deployment` and `Network` to `SealaryClient` to use other contracts or another network. With no arguments it uses the live testnet deployment.
- The Stellar RPC keeps events for about seven days, and Sealary's live contracts are older. Pass `{ client, indexerUrl }` instead of `{ client }` to everything that reads the past, such as `AccountEngine`, `syncSalaries`, `syncJoined`, `proveClaim`, `takeBackSalary` and `verifyReceived`. Use `https://sealary.xyz/api/indexer`, or run the indexer from the Sealary repository.
- Functions that use a relayer, such as `relayJoin` and `relaySalary`, take its URL.
- In a browser, serve `node_modules/@aztec/bb.js/dest/browser` from your site and load it with `setUltraHonkBackendLoader`. `SalariesProver` takes the same function as its second argument. Proofs run in parallel only on cross-origin isolated pages.

## Errors to handle

Some failures have a class of their own, because a program can react to them:

- `SignatureMismatch`: the signature does not fit the payment code that you passed to `unlockAccount`. Ask the wallet that joined with that code to sign.
- `VaultConflict`: another device or tab changed the encrypted notes of the account in the meantime, so nothing was applied. Read them again and repeat the change.
- `SimulationError`: a contract would refuse the call, so it was not sent. `contract` is the address of the contract that refused it.
- `TransactionError`: a transaction was sent and did not succeed. `status` is `refused` when the network did not take it, `failed` when it failed and only cost its network fee, and `unknown` when it may have gone through. `hash` is its transaction hash, so look an `unknown` one up before you repeat it.
- `Refusal`: the rules of an agent's budget do not allow a payment. Its message is safe to show to an agent.
- `NotATransfer` and `TooManyBurns`: `transferStatus` got a transaction that sends nothing to Sealary's bridge, or one with more transfers than the `most` that you passed.
- `DisclosureVerifyError`, from `@sealary/sdk/token`: `verifyReceived` could not confirm a proof. `stage` says which check failed. After `resolve-event`, check once more, because a server may not have answered.

Treat every other failure as a plain `Error` with a message that people can read. Where another error led to it, that one is in `cause`.

## Amounts and units

Amounts are `bigint` in units of 0.0000001. One USDC is `10_000_000n`.

## License

MIT. `THIRD-PARTY-LICENSES` lists the code this package includes. The npm package `stellar-confidential-token-sdk` belongs to another author, and this package already contains the right version of it.
