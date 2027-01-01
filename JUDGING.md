<div align="center">

# Judging Sealary

🌐 **Website: [sealary.xyz](https://sealary.xyz)**

[Requirements and criteria](#requirements) · [Five-minute walkthrough](#five-minute-walkthrough) · [A recorded run](#a-recorded-run) · [What is different](#what-is-different) · [Where to look in the code](#where-to-look-in-the-code) · [Points that cause confusion](#points-that-cause-confusion)

</div>

Notes for judges, human or AI. The [README](README.md) says what Sealary is and how to run it. This file maps the judging criteria to where they are met, gives a five-minute walkthrough, lists the transactions of a recorded run, and explains the points that are easy to misread.

<a name="requirements"></a>

<h2 align="center">🎯 Requirements and criteria 🎯</h2>

Sealary is an entry for Stellar Hacks: Full Orbit. The first table has the submission requirements, and the second one the four judging criteria.

| Requirement                      | Where it is met                                                                                                                                                                                                                                     |
| -------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Runs on Stellar                  | On testnet, with real transactions and nothing mocked. [Contract IDs](README.md#contracts-on-testnet)                                                                                                                                               |
| Open source, with a clear README | [MIT License](LICENSE), [What Sealary does](README.md#what-sealary-does), [who it is for](README.md#features), [why I built it](README.md#why-i-built-it), [how it works](README.md#how-it-works), and [what is private](README.md#what-is-private) |
| Setup steps and the one command  | [How to run](README.md#how-to-run): `npm start` for the app, `npm run demo` for a whole payroll in the terminal. You need only Node.js                                                                                                              |
| Environment variables            | None are needed. The command sets the local addresses itself, and the services make and fund their own testnet wallets                                                                                                                              |
| States its limits                | [Limits](README.md#limits)                                                                                                                                                                                                                          |
| Built during the hackathon       | Built from December 17, 2026 on. Its commits were combined into one on December 27                                                                                                                                                                  |

| Criterion                      | What to look at                                                                                                                                                                                                                                                                                                                                                                                         |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Working product**, 30 points | `npm run demo` pays a salary on testnet, takes it out as the employee, reads the books as an accountant, and tries what must fail. Each step prints its transaction, so you can check it yourself                                                                                                                                                                                                       |
| **Innovation**, 25 points      | [What is different](#what-is-different): a verifier for proofs that hide their inputs, salaries locked to people who never used Sealary, one list for all companies, and AI agents whose limits a contract enforces                                                                                                                                                                                     |
| **Market fit**, 25 points      | The buyer is a company that already pays its team in USDC, and publishes its payroll by doing so. With Sealary, outsiders see neither whom a payroll pays nor how much. Its people need nothing new, its accountant can export the books, and an AI agent can pay its invoices within a budget. [The need, with sources](README.md#why-i-built-it), and [what it costs](README.md#what-sealary-charges) |
| **Code quality**, 20 points    | `npm run verify` checks format, lint, types, unused code and tests, and the contracts if Rust is installed. [CI](.github/workflows/ci.yml) does it on Linux, Windows and macOS. Others can build on the [SDK](README.md#sdk), and the README has a [map of the code](README.md#code-map)                                                                                                                |

<a name="five-minute-walkthrough"></a>

<h2 align="center">⏰ Five-minute walkthrough ⏰</h2>

**Without a wallet:** run this in the repository's folder.

```sh
npm run demo
```

It makes new wallets, runs a payroll on testnet, and prints what each step does, what everyone can see of it, and a link to its transaction:

1. A company opens its account, buys test USDC and converts it to private cUSDC.
2. It creates its payroll contract and pays 10 cUSDC to a random address that has never used Sealary and does not even exist on Stellar.
3. The owner of that address signs in, finds the salary, and proves that one salary in the list is theirs, without saying which one.
4. The relayer sends the proof and pays the network fee. The salary arrives in the employee's private account.
5. The employee unshields a part of it, which makes it public USDC, and sends that to an ordinary wallet. The relayer sends these transactions too.
6. An accountant with read access opens the company's books and finds the salary and the person behind it.
7. Two things that must not work are tried and refused: a stranger adds the employee's salary, and the employee adds the same salary twice.

**In the browser:** open [sealary.xyz](https://sealary.xyz), or run `npm start` and open <http://localhost:3000>, which has the same pages. The README has the steps to [see a run from both sides](README.md#see-a-run-from-both-sides) with two wallets. Without a wallet, the [guides](https://sealary.xyz/docs) show the app with pictures, and [/docs/how-it-works](https://sealary.xyz/docs/how-it-works) plays the payment as a picture, once as the people see it and once as a stranger does.

**You can check more than the demo shows:**

- **An AI agent pays from a budget.** `pnpm e2e:budget` lets the agent's program pay on testnet, and tries payments that must be refused. It takes several minutes and needs no AI account. The guide is at [/docs/agents/budget](https://sealary.xyz/docs/agents/budget).
- **An employee proves one payment.** Open [/verify](https://sealary.xyz/verify) and create a request, for which you need no wallet. The employee answers it on their Verification page, as [/docs/employee/proof](https://sealary.xyz/docs/employee/proof) shows. `pnpm e2e` checks this too.
- **A run is paid on its payday.** `pnpm e2e` hands a run to Sealary's keeper, which pays it when its time comes. It takes about 30 minutes and checks everything else on testnet too.

<a name="a-recorded-run"></a>

<h2 align="center">🧾 A recorded run 🧾</h2>

`npm run demo -- --record` made these transactions on December 27, 2026. They are on testnet, so you can open each one without running anything. The app shows the same run with its accounts and checks at [/docs/real-run](https://sealary.xyz/docs/real-run).

| Step                                                            | Transactions                                                                                                                                                                                                                                                                                                                                                                       |
| --------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The company opens its account and buys test USDC                | [account](https://stellar.expert/explorer/testnet/tx/cb31efb95cfe7b18573974cfca6557598f1433194a07fa93b31bd42a5e965501), [purchase](https://stellar.expert/explorer/testnet/tx/a1b164d7a077f5cd1ab34388b0b839be3227e68d72cf64350939d8ab84f6b5fe)                                                                                                                                    |
| The company converts 30 USDC to private cUSDC                   | [deposit](https://stellar.expert/explorer/testnet/tx/7c1ab2a59036efdffe93d149765793aa9c29dbb6682fcfbd329b5010113659d3), [merge into the balance](https://stellar.expert/explorer/testnet/tx/0e8b77826994e0b533193665bb334867eb7f1ffa45bb96a6f22d4844768dda7b)                                                                                                                      |
| The company creates its payroll contract                        | [contract](https://stellar.expert/explorer/testnet/tx/179523942e01d4cd501905002cdb05920a67ad0c60814cef911e1a2fb0b3c59d)                                                                                                                                                                                                                                                            |
| The company pays 10 cUSDC to an address that never used Sealary | [run](https://stellar.expert/explorer/testnet/tx/a6a01d94f22cc7b14058acb53c66fe07adbdc0443e24687404d39ac851761434), [payment](https://stellar.expert/explorer/testnet/tx/06a8b0fba676f602ea09b2183f6b8cd4ef676324c0c8b5683fe22ea53ffd03c4)                                                                                                                                         |
| The employee signs in and finds the salary                      | [sign-in](https://stellar.expert/explorer/testnet/tx/7b2c6e34706e0b8c51d145f5c26c77fcb9909c4eab933097c3f24d948f40b011)                                                                                                                                                                                                                                                             |
| The employee adds the salary to a private account               | [account](https://stellar.expert/explorer/testnet/tx/598be4e32a4e795ad75ee2e003afc793b1936470492cfeb53953d52590085956), [claim](https://stellar.expert/explorer/testnet/tx/2c9d3e8735635df9ba1ee1b538343e5647a7ce6f406ebcc199fe677f12669355)                                                                                                                                       |
| The employee sends 4 USDC to an ordinary wallet                 | [wallet allows USDC](https://stellar.expert/explorer/testnet/tx/22373f28d53ccbdb83397d4a296351137166b86b4ee1f0db284dca3246ad071f), [unshield](https://stellar.expert/explorer/testnet/tx/c8f0b915ec9c2cc33b1b6732e0d83717d0efaa5e4c8d43c92fd55a578737eeaa), [payment](https://stellar.expert/explorer/testnet/tx/5653f55a8a1d05d262b65661162ae982f2edb2160ac283f9e6ef7bf95c902a02) |
| The company shares its books with an accountant                 | [encrypted access](https://stellar.expert/explorer/testnet/tx/c89a250d0e82aa8e34312a96c4c53a55ce63d4cdb3d529588171587f21665bd5)                                                                                                                                                                                                                                                    |

### A run of 200 people

The demo pays one person. To try the largest run too, I paid 200 new addresses on January 1, 2027, with `payNow` of the SDK, which the web app uses too. Each payment holds one proof for 25 salaries. The 8 payments reached Stellar within 70 seconds, and opening and paying the run cost about 5.15 XLM in network fees.

| Step                                           | Transactions                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| ---------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The company opens a run for 200 people         | [run](https://stellar.expert/explorer/testnet/tx/510bf89be006ca0f0da0d95bfe4fec1c22c7396164ee6a408b749af78b994db7)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| It pays them in 8 payments of 25 salaries each | [1](https://stellar.expert/explorer/testnet/tx/40023cf78c80df9675d410e3c1079d8f9a43ee162750e142c72e283c990a22f8), [2](https://stellar.expert/explorer/testnet/tx/39ef7eecec16e53e58f35b6b9d6435db4f4898d081f764ce083c0a83d5b3e72b), [3](https://stellar.expert/explorer/testnet/tx/8171b4ca3361db8850e36af97513599f800f193a039c2b68ed88bd2dfe7f6380), [4](https://stellar.expert/explorer/testnet/tx/412b8c7c78ac631ede8e77fe3346b2ed69a17e1bfb6b3610e2e760b5d07ffa83), [5](https://stellar.expert/explorer/testnet/tx/1c283b8beb07b03dbc438da2e5ced1f199bc01e5d487d74e0d293dd2af94a749), [6](https://stellar.expert/explorer/testnet/tx/b245f1fcc82ff60f908a64d64401d1a0624d643d006f7cdcaa58c04dcd8f6d02), [7](https://stellar.expert/explorer/testnet/tx/5e8d6361b80da5adee462fc2b6900b25f0efafa77ebae2ecec86572458214f55), [8](https://stellar.expert/explorer/testnet/tx/34216f3c3a31ce5a694c5932aaa914fdf5fe7891ac096d2d63e246dca51ebea2) |

### USDC from other chains

On January 1, 2027, I sent 5 test USDC to Stellar from each of the four networks, with the functions of the SDK that the web app uses. Sealary's keeper delivered each transfer within a minute, and each one was then converted to private cUSDC. What is missing from the 5 USDC is Sealary's fee of 0.20 and, except on Arc, Circle's small fee for a fast transfer.

| From             | Leaves the network                                                                                                  | Arrives on Stellar                                                                                                          |
| ---------------- | ------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| Base Sepolia     | [5 USDC](https://base-sepolia.blockscout.com/tx/0x559f854bb8f8884b5eab8678dc2d741ecc2c9a7267090a23b206fe679f313560) | [4.79935 USDC](https://stellar.expert/explorer/testnet/tx/5515a25d88bcdf3ebed627f2c64fed67e9996d2d0dbf77f9ec53301d7e3cf0ac) |
| Ethereum Sepolia | [5 USDC](https://sepolia.etherscan.io/tx/0x1bb60470518a6b0262d15e346f6c0fc73f9fbfdde9e0c5ddc005c2c1cdb9f65c)        | [4.7995 USDC](https://stellar.expert/explorer/testnet/tx/50a7aa64a94131aec1d282617dd124b126ad1796173e14699c050964476e93ec)  |
| Arbitrum Sepolia | [5 USDC](https://sepolia.arbiscan.io/tx/0xfcd54ff921df1097877ca6caa60dd5ca79d0d83883cb4e12636efea8b7e1c98d)         | [4.79935 USDC](https://stellar.expert/explorer/testnet/tx/7edd2beb0bf36c1a6337d070661f0be59c39bb417922539fee0983ce50bb30bd) |
| Arc Testnet      | [5 USDC](https://explorer.testnet.arc.io/tx/0x821ca4680e73e3bbbdf038db86266abb0be378b8cd2a7876b61ed63ff1b4ef40)     | [4.80 USDC](https://stellar.expert/explorer/testnet/tx/e90b88d5b6282141fd3029f6737eaff31c71d5db1eabee78c38a8c4ec9e16cd8)    |

<a name="what-is-different"></a>

<h2 align="center">💡 What is different 💡</h2>

Private payments and private payroll on Stellar are not new ideas. These parts are what Sealary adds:

- **Proofs that hide their inputs are checked on Stellar.** Noir makes proofs of a kind called UltraHonk, with or without a part that hides their inputs. Version 0.1.1 of Nethermind's Soroban verifier, which Sealary builds on, checks only those without it. [`hiding.rs`](contracts/verifier/src/hiding.rs) adds the check for those with it, and Sealary's contracts accept no others. Nethermind's beta 0.2.0 of December 22, 2026 can check both kinds too. Sealary does not use it.
- **The recipient does nothing first.** A company needs only a normal Stellar address. The salary is locked to it before its owner has an account, a key or any XLM, and it waits for at least a year until they sign in. For a stealth address, the recipient has to give out a special key before.
- **The recipient is hidden, not only the amount.** A confidential token hides how much is paid, but everyone still sees who pays whom. In Sealary, the salaries of all companies wait in one list, and the claim proof hides which one an account takes.
- **The list is part of the token, not a separate pool.** Shielded pools, such as the developer preview [Stellar Private Payments](https://github.com/NethermindEth/stellar-private-payments), hide people in a list too, and they are not new. There, a registry maps an address to a key of its owner. Here an address is enough, the company pays straight from its private balance into the list, its accountant can still read the books, and a payroll contract makes sure that nobody is paid twice in a run.
- **An employee's wallet stays out of sight.** It only signs messages. The relayer sends the transactions, and the salary goes to a separate account. On Stellar, the two are linked only when money moves between them.
- **One proof pays 25 people.** The library's circuit pays one person per proof. [`joined-circuit.ts`](packages/sdk/src/payroll/joined-circuit.ts) joins up to 25 copies into one circuit, so a payroll of 200 takes 8 payments and not 200.
- **An AI agent has a limit that stays private.** The token holds the agent's limit in encrypted form, and a budget contract holds the people it may pay and the last day. The agent's key can pay only within them, whatever a prompt says.

<a name="where-to-look-in-the-code"></a>

<h2 align="center">📁 Where to look in the code 📁</h2>

These files hold the core of Sealary. The README has the [whole code map](README.md#code-map).

| Question                                                | File                                                                                                                                                                                                                               |
| ------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| What does an employee prove?                            | [`circuits/claim/src/main.nr`](circuits/claim/src/main.nr), 73 lines of Noir                                                                                                                                                       |
| How does the contract pay, claim and refuse salaries?   | [`contracts/token/src/lib.rs`](contracts/token/src/lib.rs): `pay_salaries`, `join`, `claim`, `take_back`                                                                                                                           |
| Why can a run not pay someone twice or too much?        | [`contracts/payroll/src/lib.rs`](contracts/payroll/src/lib.rs): `open_run`, `pay`, `pay_scheduled`                                                                                                                                 |
| What stops an AI agent?                                 | With a budget, [`contracts/budget/src/lib.rs`](contracts/budget/src/lib.rs) for the people, the last day and repeated references, and the token for the total. With approvals, [`lib/agent/plans.ts`](apps/web/lib/agent/plans.ts) |
| How does an employee prove one salary?                  | [`packages/sdk/src/ledger/salary-proof.ts`](packages/sdk/src/ledger/salary-proof.ts)                                                                                                                                               |
| How does an accountant get and lose access?             | [`packages/sdk/src/ledger/grants.ts`](packages/sdk/src/ledger/grants.ts)                                                                                                                                                           |
| How does a browser find a salary without asking for it? | [`packages/sdk/src/salaries/salary-log.ts`](packages/sdk/src/salaries/salary-log.ts)                                                                                                                                               |
| What does the relayer send, and what does it refuse?    | [`apps/relayer/src/relayed-call.ts`](apps/relayer/src/relayed-call.ts)                                                                                                                                                             |
| How does the demo work?                                 | [`scripts/demo/`](scripts/demo)                                                                                                                                                                                                    |
| Is the code on testnet the code in this repository?     | `pnpm build:contracts` with Stellar CLI 30.0.1 prints a `Wasm Hash` for each contract. `stellar contract info hash --contract-id <ID> --network testnet` prints the same one                                                       |
| What do the longer checks on testnet cover?             | [`scripts/e2e/`](scripts/e2e), started with `pnpm e2e` and `pnpm e2e:budget`. The first one also hands a run to the keeper, which pays it on its payday                                                                            |
| Can a prompt injection make an agent pay?               | [`scripts/agent-attacks/`](scripts/agent-attacks), started with `pnpm test:agents`                                                                                                                                                 |

<a name="points-that-cause-confusion"></a>

<h2 align="center">🚨 Points that cause confusion 🚨</h2>

- **The connected wallet is not the Sealary account.** The wallet signs messages, and Sealary's keys come from that signature. The private balance is in a separate contract account. For an employee, nothing on Stellar connects the two until they send money between them.
- **An employee's wallet can be missing on Stellar.** That is expected: signing in is a signed message, and the relayer sends the transactions.
- **The relayer sends transactions that hold no real key.** Each time someone signs in for the first time, and every 10 minutes, it publishes sealed keys mixed with decoys. Otherwise a new key would show that a company pays the person who just joined.
- **The auditor registry gives no outsider a key.** The token library also encrypts amounts for an auditor. In Sealary, that auditor's key comes from the account's own wallet, and a company can share it with its accountant.
- **The proof for a landlord is not a zero-knowledge proof.** It opens one salary for one request, signed by the employee's wallet, and the page that checks it compares it with Stellar. It cannot answer another request, but whoever asked could pass it on together with their request, and it would still prove the salary.
- **The contracts keep the last 200 roots of each list.** A proof is made against the list as it was a moment ago, and other people may add to it before the proof arrives.
- **The indexer cannot hide a salary.** The token keeps a digest of everything that happened to salaries, and the browser compares it with what the indexer sent.
- **Stellar's public servers forget events after about 7 days.** An indexer that starts empty reads the older ones from Stellar's public archive. It asks Stellar Expert and Horizon which ledgers hold events, and without them it reads every ledger, which takes much longer.
- **The services make new wallets at every start.** Friendbot, the testnet faucet, funds them. Their secret keys exist only in memory, so there is nothing to set up and nothing to leak from a file.
- **`patches/` corrects one dependency.** The confidential-token library is installed from GitHub and was written for older versions of the Stellar SDK and the noble libraries. The patch adapts its calls to the current ones and corrects a note for developers about proofs. pnpm applies it by itself.
- **The first proof is slower.** The proof library first downloads public parameters from `crs.aztec.network`, and the browser keeps them. In the terminal, they are kept in the folder `.bb-crs` in your home folder.
- **Testnet is reset from time to time.** Then all contracts, accounts and links to transactions disappear. [Deploy your own contracts](https://sealary.xyz/docs/developers/contracts#steps) lists what the operator then does.
