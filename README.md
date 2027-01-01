<div align="center">

# Sealary

**Private payroll on Stellar. Companies pay anyone in USDC with only their address, employees take their salaries without showing which one is theirs, accountants read the books without touching the money, and AI agents pay within a budget.**

<p>
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/banner-dark.svg">
  <img src="assets/banner-light.svg" width="100%" alt="The Sealary seal and name above 'Everyone sees that a salary was paid. Outsiders never see', which ends in turn with 'whose it is', 'how much it is' and 'where it goes', over four companies whose payments meet in Sealary and leave as locked salaries to four unknown people, with the caption 'Private payroll on Stellar · Built on zero-knowledge proofs'.">
</picture>
</p>

🌐 **Website: [sealary.xyz](https://sealary.xyz)** · ▶️ **On your computer: [`npm start`](#how-to-run)** · 📜 **On Stellar testnet: [the contracts](#contracts-on-testnet)**

Entry for Stellar Hacks: Full Orbit

[What it does](#what-sealary-does) · [Why](#why-i-built-it) · [Features](#features) · [How to run](#how-to-run) · [How it works](#how-it-works) · [Fees](#what-sealary-charges) · [Stellar](#how-stellar-is-used) · [Proofs](#how-zero-knowledge-proofs-are-used) · [Privacy](#what-is-private) · [SDK](#sdk) · [Judging notes](JUDGING.md)

</div>

> [!NOTE]
> **Judges:** [JUDGING.md](JUDGING.md) maps each judging criterion to where it is met, gives a five-minute walkthrough, and lists the transactions of a recorded run. You can test the app at [sealary.xyz](https://sealary.xyz), or run it on your computer with `npm start`.

<a name="what-sealary-does"></a>

<h2 align="center">🧭 What Sealary does 🧭</h2>

On a public blockchain, everyone can read a salary: who paid it, who got it and how much it was. Sealary puts the salaries of all companies into one shared list, with every amount encrypted and every salary locked to one person. That person takes their salary out with a zero-knowledge proof. It shows that one salary in the list is theirs, but not which one. So everyone sees that salaries were paid, but not to whom, or how much.

It is for companies that pay their team in USDC, for the people they pay, and for their accountants.

Three things set it apart: the list is part of the token itself, an employee needs nothing but an address, and Sealary has its own contract that checks proofs which hide their inputs. [What is different](JUDGING.md#what-is-different) explains them.

It runs on **Stellar testnet** only, with Circle's testnet USDC, which has no value. Inside Sealary, USDC becomes **cUSDC**, its private form, and each cUSDC is backed by one USDC. The contracts are not audited.

<table>
  <tr>
    <th width="50%">🏢 The company pays its team</th>
    <th width="50%">👤 An employee takes out USDC</th>
  </tr>
  <tr>
    <td align="center">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="assets/screenshots/company-dark.webp">
        <img src="assets/screenshots/company-light.webp" width="100%" alt="A company's dashboard with its private balance, 644.75 cUSDC of salaries paid in one run, and the five employees of that run with their amounts">
      </picture>
      <br>Five salaries in one run. Outsiders see no amount.
    </td>
    <td align="center">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="assets/screenshots/employee-dark.webp">
        <img src="assets/screenshots/employee-light.webp" width="100%" alt="An employee's wallet with 150 private cUSDC, and the form that unshields 50 of them into public USDC for free through the relayer">
      </picture>
      <br>They unshield what they want to spend, without XLM.
    </td>
  </tr>
  <tr>
    <th>📒 The books of the company</th>
    <th>✅ Proof of one payment</th>
  </tr>
  <tr>
    <td align="center">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="assets/screenshots/books-dark.webp">
        <img src="assets/screenshots/books-light.webp" width="100%" alt="A company's ledger with five salaries, the fee, the total of the run and a button that exports it, beside the card that gives an accountant access">
      </picture>
      <br>The company can let an accountant read them.
    </td>
    <td align="center">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="assets/screenshots/proof-dark.webp">
        <img src="assets/screenshots/proof-light.webp" width="100%" alt="The Verify a payment page, which checked a proof against Stellar and shows its amount of 150 cUSDC, who paid it, who received it and when">
      </picture>
      <br>A landlord or a bank sees one salary, and no other.
    </td>
  </tr>
</table>

<a name="why-i-built-it"></a>

<h2 align="center">💡 Why I built it 💡</h2>

Salaries in USDC are real. In a [survey of over 1,600 people who work in crypto](https://cointelegraph.com/news/crypto-salaries-triple-2024-stablecoins-payrolls-report), the number paid in digital assets tripled within a year, 9.6% were paid in stablecoins, and USDC made up 63% of all crypto salaries in 2024. But a company that pays its team on a public blockchain also publishes its payroll:

- **Anyone can look salaries up.** Whoever knows the company's address can read every salary, and whoever knows a colleague's address can find theirs. Stellar's documentation names payroll first among the uses that [need private transactions](https://developers.stellar.org/docs/build/apps/privacy).
- **Hiding only the amounts is not enough.** Stellar's Confidential Tokens hide amounts and balances, and [keep the addresses of both sides public](https://stellar.org/blog/developers/developer-preview-confidential-tokens-on-stellar). So everyone would still see which people a company pays, and when.
- **Employees should not have to prepare anything.** A company has their address, and that has to be enough.
- **Private still has to be accountable.** A company needs books that its accountant can read, and an employee sometimes has to prove an income.

I built Sealary to solve all four together.

<a name="features"></a>

<h2 align="center">✨ Features ✨</h2>

**🏢 For companies**

- **Pay anyone with only their Stellar address**, even if they have never opened Sealary. The salary waits for them, locked to that address. If they never sign in, the company can take it back after a year.
- **Pay up to 200 people with one click**, now or on a payday. On a payday the run is paid even while your browser is closed, once the page says that the payments go out by themselves.
- **Import employees from a file**, and bring USDC from the testnets of Base, Ethereum, Arbitrum or Arc. In [a real transfer from each](JUDGING.md#usdc-from-other-chains), it arrived within a minute.

**👤 For employees**

- **Take your money out without linking your main wallet.** Your wallet only signs messages. The salary goes to a separate private account, and the **relayer**, a small server that is part of Sealary, sends the transactions.
- **Get paid without XLM.** The relayer pays the network fees for salaries and payments. Adding a salary is free, and so are 5 transactions after each one that the relayer adds. You need a little XLM of your own only to give or end an accountant's access, to switch the post-quantum protection, to shield USDC from your own wallet, and to let that wallet hold USDC for the first time.
- **Spend only what you need.** Unshield a part of your cUSDC, which turns it into public USDC, and send it to any address. Only money that moves between the private account and your own wallet links the two.
- **Prove one payment.** A landlord or a bank creates a request, for which they need no wallet. You paste it, choose one salary and select **Build proof**. They see its amount, the two addresses and the time, and no other payment.

**🤖 For companies with AI agents**

- **Let an agent pay from a budget.** You set the people, a total and a last day. Then Claude Code or Codex pays invoices on its own, for example "Pay Ann 120 USDC for invoice 2041". The contracts on Stellar refuse other people, anything over the total and anything after the last day. They also refuse a second payment to the same person with the same reference, which stops a repeated try, but not an agent that writes the reference in another way.
- **Know what a budget shows.** An agent pays a person's private address, which exists once they have added their first salary, so you ask them for it. Everyone can see which addresses a budget can pay, and when it paid them. Use a payroll run when that matters.
- **Or approve each change.** An agent that is connected to your open Sealary page can do most of what you can do there, such as a payroll run. Nothing is paid or changed before you approve it in the page. Employees and accountants can connect an agent this way too.

**📒 For accountants**

- **Read the books.** Once a company gives you access, you see every payment with its name and amount, and can export them as a file. You can do this for several companies.
- **Never touch the money.** The access is only for reading, and the company can end it. You then see nothing new, except salaries that were already scheduled, and what you could read before stays readable.

**🛠️ For developers**

- **Build on two npm packages**, [the SDK and the agent](#sdk). The web app itself is built on the SDK, so your program can do everything on Stellar that the app does.

<a name="how-to-run"></a>

<h2 align="center">🚀 How to run 🚀</h2>

### On the website

Open [sealary.xyz](https://sealary.xyz). There is nothing to install.

- **With a browser wallet** on Testnet, go through [a run from both sides](#see-a-run-from-both-sides), as the company and as the employee.
- **Without a wallet**, see [how a payment works](https://sealary.xyz/docs/how-it-works) as an animated picture, or read the [guides](https://sealary.xyz/docs).

### On your computer

**1. Install Node.js** 24 or later, or 22.22.1 or a later version of 22. It works on Windows, macOS and Linux.

**2. Get the code:**

```sh
git clone https://github.com/zunmax/sealary.git
cd sealary
```

**3. Run one of the commands below.** Each one installs the packages first, and updates them after a `git pull`, so there is nothing else to set up. The first time, this downloads about 220 MB. Keep about 3 GB of disk space free, or about 6 GB if Rust is installed, because `npm run verify` then builds the contract tests too.

**Environment variables:** you need none, and there is no `.env` file to fill in. The commands set the addresses on your computer themselves, and the services make their own wallets and get free test XLM for them. Only if another program already uses a port, set another number before `npm start`:

| Variable       | Port of         | Default |
| -------------- | --------------- | ------- |
| `PORT`         | The web app     | 3000    |
| `INDEXER_PORT` | The indexer     | 8787    |
| `KEEPER_PORT`  | The keeper      | 8788    |
| `MCP_PORT`     | The MCP service | 8789    |
| `RELAYER_PORT` | The relayer     | 8790    |

For example, use `PORT=3001 npm start` on macOS and Linux, or `$env:PORT=3001; npm start` in PowerShell on Windows. The other parts then use the new port by themselves.

### The commands

**Start the app**, with its four services. Then open <http://localhost:3000>. The guides, with screenshots, are at <http://localhost:3000/docs>.

```sh
npm start
```

**Watch a whole payroll in the terminal**, on Stellar testnet and without a wallet. It takes about 5 minutes, and longer the first time or on a slow connection, because it first reads the older history of the contracts. Each step prints links to its transactions. [One recorded run](JUDGING.md#a-recorded-run) has them already.

```sh
npm run demo
```

**Run the checks**: format, lint, types, unused code and tests, and the contract tests if Rust is installed.

```sh
npm run verify
```

If you have `make`, then `make start`, `make demo` and `make verify` do the same. GitHub Actions runs the checks and starts the app on Linux, Windows and macOS, and builds it on Linux ([`ci.yml`](.github/workflows/ci.yml)). The demo and the checks on testnet are started there by hand, which you can do in your own fork ([`testnet.yml`](.github/workflows/testnet.yml)).

### See a run from both sides

You need a browser wallet that can sign messages and is set to Testnet, such as Varial, xBull or Hana. Use two of its accounts, one as the company and one as the employee:

1. Copy the normal address of the employee's wallet. The employee does nothing else yet.
2. As the company, open **Company**, connect, and sign the messages. The wallet is asked once for about 10 XLM, which create the company account and pay its network fees. If it has less, Sealary first gets free test XLM for it.
3. On the Wallet page, select the USDC button and choose **Test XLM**. Enter an amount and select **Convert to cUSDC**. This buys test USDC and turns it into private cUSDC.
4. Create the payroll and add the employee's address on the Employees page.
5. On the Payroll runs page, check the plan and select **Pay**. To have the run paid without you, first select **Pay now** beside that button, which changes it to **On a payday**. Then choose the day and the time, and select **Schedule**.
6. As the employee, open **Employee** in another browser or profile, connect, and sign the messages. The salary shows up within about a minute.
7. On the Wallet page, select **Add it** to move the salary into your private account.
8. Enter an amount, select **Unshield** and confirm it, to turn some of it into public USDC. Everyone can see that amount, so do not take out exactly the amount of your salary.

The guides also show how to bring USDC from another chain and how to connect an AI agent.

<details>
<summary><b>All commands</b></summary>

The commands that start with `pnpm` need pnpm 12, which `npm install -g pnpm` installs.

| Command                                                           | What it does                                                                                                                                                                                                                                                                           |
| ----------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm start`                                                       | Installs the packages, then runs the web app and its four services together                                                                                                                                                                                                            |
| `npm run demo`                                                    | A company, an employee and an accountant go through a whole payroll on testnet, with new wallets                                                                                                                                                                                       |
| `npm run verify`                                                  | Checks the format, lint, types, unused code and tests, and the contracts if Rust is installed                                                                                                                                                                                          |
| `pnpm example`                                                    | One payroll run through the SDK, on testnet                                                                                                                                                                                                                                            |
| `pnpm test`                                                       | Checks the rules of salaries, keys and agents, without a network                                                                                                                                                                                                                       |
| `pnpm test:contracts`                                             | Contract tests (needs `rustup`)                                                                                                                                                                                                                                                        |
| `pnpm test:agents`                                                | Attacks Claude with prompt injection while it uses Sealary's tools (needs Claude Code, signed in)                                                                                                                                                                                      |
| `pnpm e2e`                                                        | The full check on testnet: accounts, payroll, a run that the keeper pays on its payday, accounting and the relayer. It starts its own services (about 30 minutes)                                                                                                                      |
| `pnpm e2e:budget`                                                 | Lets an agent pay from a budget on testnet, and checks what it has to refuse (several minutes)                                                                                                                                                                                         |
| `pnpm format:check`, `pnpm lint`, `pnpm check-types`, `pnpm knip` | Check the format, the code, the types, and that nothing is unused                                                                                                                                                                                                                      |
| `pnpm build`                                                      | Builds the web app for a server. It needs `SITE_URL` and `NEXT_PUBLIC_RELAYER_URL`; `NEXT_PUBLIC_KEEPER_URL`, `NEXT_PUBLIC_INDEXER_URL` and `NEXT_PUBLIC_MCP_URL` are optional. Use another terminal for `npm start`, which does not work with `SITE_URL` set                          |
| `pnpm build:contracts`                                            | Builds the contracts (needs `rustup` and the Stellar CLI)                                                                                                                                                                                                                              |
| `pnpm indexer`, `pnpm keeper`, `pnpm mcp`, `pnpm relayer`         | Run one of the four services alone                                                                                                                                                                                                                                                     |
| `pnpm compile-claim`                                              | Compiles the circuit. A changed circuit needs a new deployment                                                                                                                                                                                                                         |
| `pnpm run deploy`, `pnpm run deploy:bridge`                       | Deploy new contracts to testnet, after `pnpm build:contracts`. Set `TREASURY` for the first one, to the address that gets the fees, which needs a USDC trustline. The second one takes it from `packages/sdk/src/deployments/testnet.json`, into which both write the new contract IDs |
| `pnpm collect-fees`, `pnpm keep-alive`                            | Move the fees to the treasury, and extend the rent of the shared contracts to about 150 days. Run the second one at least every 120 days                                                                                                                                               |

</details>

<a name="how-it-works"></a>

<h2 align="center">🗺️ How it works 🗺️</h2>

```mermaid
flowchart LR
  C["Company's browser"] -- "locked salaries and one proof" --> P["Payroll contract"]
  C -. "prepared payments" .-> K["Keeper"]
  K -- "on a payday" --> P
  P --> T["Confidential token<br/>with the shared list<br/>of all companies"]
  E["Employee's browser"] -- "proof: one of these is mine" --> R["Relayer<br/>pays the network fee"]
  R --> T
  T -- "the salary" --> A["Employee's private account"]
  G["AI agent"] -- "pays within limits" --> B["Budget contract"]
  B --> T
```

[sealary.xyz/docs/how-it-works](https://sealary.xyz/docs/how-it-works) shows this as an animated picture.

### How a salary reaches an employee

1. **The company pays.** Its browser encrypts each amount and locks each salary to one address. The payroll contract puts them into the list that all companies share.
2. **The employee finds it.** Their browser reads the whole list and tries their keys on every salary. Only their own open.
3. **The employee proves it.** The browser makes a proof that says "one salary in this list is mine", and not which one.
4. **The relayer sends the proof.** It pays the network fee, so the employee's wallet does not show up.
5. **The salary moves** to the employee's private account. Nothing on Stellar connects it to their wallet, until they move money between the two.

### Who does what

The browser makes every key and every proof, and all keys come from one signature of the wallet. The four services only pass things on:

| Part            | What it does                                                                               | What it cannot do        |
| --------------- | ------------------------------------------------------------------------------------------ | ------------------------ |
| **Relayer**     | Pays the network fees of employees and sends what they signed                              | Take or change a payment |
| **Keeper**      | Sends the salaries of a payday, and delivers USDC from other chains                        | Take or change a payment |
| **Indexer**     | Keeps old events, which Stellar's servers drop after about 7 days                          | See a private amount     |
| **MCP service** | Connects AI agents to the open Sealary page, through MCP, the usual way to give them tools | Approve a change         |

### Why there is a relayer

Every transaction on Stellar shows who sent it and paid its fee. If an employee's wallet sent its own proof, the proof would hide which salary it is, but everyone would see the wallet. So the private account only signs, and the [relayer](apps/relayer) sends the transaction and pays the fee in XLM. It cannot change the amount or the recipient, because that would break the signature.

The account and the wallet stay apart on Stellar until money moves between them. Whoever wants to keep it that way sends their USDC to another address than the wallet they sign in with. An employee can also pay the network fees with their own XLM instead of using the relayer.

<a name="what-sealary-charges"></a>

<h2 align="center">💵 What Sealary charges 💵</h2>

| Who      | For what                                                               | Fee                                                         |
| -------- | ---------------------------------------------------------------------- | ----------------------------------------------------------- |
| Company  | Converting USDC to cUSDC                                               | 0.25%, less the salary fees it paid since                   |
| Company  | Each salary                                                            | 0.20 USDC                                                   |
| Employee | Adding a salary through the relayer, and 5 transactions after each one | Free                                                        |
| Employee | Later transactions through the relayer                                 | 0.20 USDC to send, 0.25% but at least 0.20 USDC to unshield |
| Employee | Shielding their own USDC, which makes it cUSDC                         | 0.25%                                                       |
| Anyone   | Bringing USDC from another chain                                       | 0.1%, at least 0.20 USDC                                    |

For example, a company pays 10 people 3,000 USDC each. The 0.25% comes out of the USDC that it converts, so in the first month it converts about 30,077.19 USDC: 30,000 for the salaries, 75.19 for converting and 2 for the 10 salaries. In the next month those 2 USDC come off the 0.25%, so from then on it pays about 75.19 USDC a month.

<a name="how-stellar-is-used"></a>

<h2 align="center">⭐ How Stellar is used ⭐</h2>

- **Private balances:** the cUSDC token is built on OpenZeppelin's `stellar-confidential` library. Sealary adds the shared list of salaries, and pays up to 25 salaries with one proof, so 200 people take 8 payments, as in [this run on testnet](JUDGING.md#a-run-of-200-people).
- **Proofs that hide their inputs:** Sealary's proofs are written in Noir, a language for zero-knowledge proofs. The verifier that comes with the confidential token library accepts only Noir proofs that do not hide their inputs, as [Stellar's documentation says](https://developers.stellar.org/docs/build/apps/privacy). Sealary's [verifier contract](contracts/verifier/src/hiding.rs) checks the kind that does, with the BN254 functions of Protocols 25 and 26. The lists of salaries use Poseidon, also from Protocol 25.
- **Contract accounts:** every company and every employee has an account contract that checks two signatures, Ed25519 and the post-quantum ML-DSA-65, which Protocol 30 brought in November 2026.
- **Payroll and budget contracts:** a payroll contract pays only the people in a run, once each. A budget contract limits whom an AI agent can pay and until when, and the token limits how much.
- **USDC from other chains:** a bridge contract receives it from Base, Ethereum, Arbitrum and Arc through Circle's CCTP.
- **Wallets:** they connect through Stellar Wallets Kit.
- **Stellar's built-in exchange:** it sells the test USDC for test XLM, so nobody needs a faucet with a CAPTCHA.

### Contracts on testnet

| Contract                   | ID, which opens it on Stellar Expert                                                                                                                                    |
| -------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Confidential token (cUSDC) | [`CAMIYQ3TTBJZTAYP3NVHLQ2CYOT4ZYIIAMZRTF4ZSM7TEF5JTERFA6CZ`](https://stellar.expert/explorer/testnet/contract/CAMIYQ3TTBJZTAYP3NVHLQ2CYOT4ZYIIAMZRTF4ZSM7TEF5JTERFA6CZ) |
| Proof verifier             | [`CCTNS3S3OZAXJM6GSU5JLP5NPSRNDJH5S5ZAJBNJRWRGQ6YSIXVPRELW`](https://stellar.expert/explorer/testnet/contract/CCTNS3S3OZAXJM6GSU5JLP5NPSRNDJH5S5ZAJBNJRWRGQ6YSIXVPRELW) |
| Auditor registry           | [`CAVAHCZXPU6QXKJCYO2GXGCYP2UAKZBOJRMM4NKGKZTVDH54XOANBC4R`](https://stellar.expert/explorer/testnet/contract/CAVAHCZXPU6QXKJCYO2GXGCYP2UAKZBOJRMM4NKGKZTVDH54XOANBC4R) |
| Account factory            | [`CD4FYFJGZ5WERP6SPMJ2GTAS4I7OCOILJXLKP4HUE6KVXUJPN25YXO2M`](https://stellar.expert/explorer/testnet/contract/CD4FYFJGZ5WERP6SPMJ2GTAS4I7OCOILJXLKP4HUE6KVXUJPN25YXO2M) |
| Bridge                     | [`CBZ5MIQXNFD2YVJIK43GT4U7KZVHPVTHFLAKFF2DPRGGCF7XK7JQHAYG`](https://stellar.expert/explorer/testnet/contract/CBZ5MIQXNFD2YVJIK43GT4U7KZVHPVTHFLAKFF2DPRGGCF7XK7JQHAYG) |
| Circle's testnet USDC      | [`CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA`](https://stellar.expert/explorer/testnet/contract/CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA) |

Accounts, payrolls and agent budgets are created per user, so they have no fixed ID.

### Transactions on testnet

Each link opens a real transaction on Stellar Expert. The first four are from [one recorded payroll](JUDGING.md#a-recorded-run), the fifth is from [a run of 200 people](JUDGING.md#a-run-of-200-people), and the last is one of [four transfers from other chains](JUDGING.md#usdc-from-other-chains). `npm run demo` makes a new payroll.

| What happened                                                   | Transaction                                                                                                                |
| --------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| A company converts 30 USDC to private cUSDC                     | [`7c1ab2a5…`](https://stellar.expert/explorer/testnet/tx/7c1ab2a59036efdffe93d149765793aa9c29dbb6682fcfbd329b5010113659d3) |
| It pays a salary, with a hidden amount and a hidden recipient   | [`06a8b0fb…`](https://stellar.expert/explorer/testnet/tx/06a8b0fba676f602ea09b2183f6b8cd4ef676324c0c8b5683fe22ea53ffd03c4) |
| The employee adds the salary, with a proof that hides which one | [`2c9d3e87…`](https://stellar.expert/explorer/testnet/tx/2c9d3e8735635df9ba1ee1b538343e5647a7ce6f406ebcc199fe677f12669355) |
| The employee unshields 4 USDC                                   | [`c8f0b915…`](https://stellar.expert/explorer/testnet/tx/c8f0b915ec9c2cc33b1b6732e0d83717d0efaa5e4c8d43c92fd55a578737eeaa) |
| A company pays 25 people with one proof, in a run of 200 people | [`40023cf7…`](https://stellar.expert/explorer/testnet/tx/40023cf78c80df9675d410e3c1079d8f9a43ee162750e142c72e283c990a22f8) |
| USDC from Base arrives on Stellar                               | [`5515a25d…`](https://stellar.expert/explorer/testnet/tx/5515a25d88bcdf3ebed627f2c64fed67e9996d2d0dbf77f9ec53301d7e3cf0ac) |

<a name="how-zero-knowledge-proofs-are-used"></a>

<h2 align="center">🔐 How zero-knowledge proofs are used 🔐</h2>

A zero-knowledge proof shows that a statement is true and tells nothing else. Sealary makes them on the user's own computer, and the verifier contract checks them on Stellar.

| When                      | What the proof shows                                                              | What it does not tell                                |
| ------------------------- | --------------------------------------------------------------------------------- | ---------------------------------------------------- |
| An employee adds a salary | One salary in the shared list is locked to my wallet, and it goes to this account | Which salary it is, whose wallet it is, and how much |
| A company pays            | The money set aside for the run covers these salaries, up to 25 in one proof      | How much each salary is                              |
| Someone sends cUSDC       | The balance covers the payment                                                    | The balance and the amount                           |

The first one is Sealary's own circuit, written in Noir: [`circuits/claim`](circuits/claim/src/main.nr). It also gives a number that belongs to one salary, and the contract accepts that number once, so nobody can take a salary twice.

When an employee proves a salary to a landlord or a bank, that is not a zero-knowledge proof. It opens this one salary for this one request, and the page that checks it compares it with Stellar.

<a name="what-is-private"></a>

<h2 align="center">👀 How the privacy works 👀</h2>

Four things work together, and each one hides something else:

1. **Encrypted amounts.** Balances and salaries are on Stellar only in encrypted form. Only the owner can read them, and those the owner gives access to, such as an accountant.
2. **One list for all companies.** A salary does not go to a person, but into a shared list, locked to an address that nobody can read there.
3. **A proof instead of a name.** The employee proves that one salary in the list is theirs, and the proof does not say which one.
4. **A relayer as the sender.** The employee's wallet does not show up as the sender.

For example, three companies pay 50 people today. Everyone sees that 50 salaries were added to the list. When one of the 50 takes theirs out, everyone sees that a salary left the list, but not which of the 50 it was, which company paid it, or how much it was.

### What everyone can see, and what stays private

| Everyone can see                                                                                     | Stays private                                                |
| ---------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| When a payroll contract paid, and how many people                                                    | Whom it paid, how much, and the company's name               |
| That an account added a salary                                                                       | Which salary it was, who paid it, and whose account it is    |
| Which wallet a company's account and payroll contract belong to                                      | Which company it is, unless its wallet is known              |
| Which wallets joined Sealary as employees                                                            | Which companies pay them, or whether any does                |
| Which salary a company took back, and the wallet it was meant for                                    | How much it was                                              |
| Amounts that go in and out of the private balance, and when and between which accounts cUSDC is sent | The private balance, and the amount of every payment from it |
| Whom an agent budget can pay, and when it paid                                                       | How much, and what for                                       |

### Limits

- **The contracts, the circuit and the verifier are not audited.**
- **The website has to be trusted.** A signed-in page holds every key, so a tampered page could take the money of anyone who signs in there.
- **A salary hides only among those that wait.** With few users, it is easier to guess.
- **The time can give a hint.** When few people use Sealary, someone can guess that a wallet which joined and a private account that opened a moment later belong together.
- **The relayer could read some salaries.** This is possible until an employee has a key from the company itself. It can never take them.
- **The relayer could connect a wallet with its account.** It sees the internet address of both, and so do the Stellar servers that the browser asks. Sealary keeps no record of it, and a VPN hides it.
- **An unclaimed salary does not wait forever.** After a year, the company can take it back if the person never signed in. Everyone can then see which wallet it was for.
- **Ending an accountant's access does not erase what they could read.** The encrypted records stay on Stellar, so the time before stays readable to them. Salaries that are already scheduled stay readable too, unless the company cancels that run first and schedules it again after.
- **The proofs and the encrypted amounts are not post-quantum.** The accounts also check a post-quantum signature, but the proofs and the encryption of the amounts rely on elliptic curves, as the token library does. A future quantum computer could read amounts that are on Stellar today.

<a name="sdk"></a>

<h2 align="center">📦 SDK and npm packages 📦</h2>

| Package                            | What it is for                                                                                                                                        |
| ---------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`@sealary/sdk`](packages/sdk)     | Private payroll from your own code: accounts, payroll runs, paydays, salaries, payment proofs, ledgers, budgets for agents and USDC from other chains |
| [`@sealary/agent`](packages/agent) | Lets Claude Code or Codex pay from a budget, and encrypts the messages between an agent and the open Sealary page. It runs on your own computer       |

Both are on npm: [`@sealary/sdk`](https://www.npmjs.com/package/@sealary/sdk) and [`@sealary/agent`](https://www.npmjs.com/package/@sealary/agent). Install the SDK in your project, which needs `"type": "module"` in its `package.json`:

```sh
npm install @sealary/sdk @stellar/stellar-sdk@17
```

npm may report the package axios, which is inside the Stellar SDK. Sealary never uses it, and [Install the SDK](https://sealary.xyz/docs/developers/install#know) shows how to remove the report.

This program makes a new wallet and works out its private account. All keys of the account come from one signature of the wallet:

```js
import { Keypair } from "@stellar/stellar-sdk";
import { SealaryClient, unlockAccount } from "@sealary/sdk";

const client = new SealaryClient(); // uses the contracts on testnet
const wallet = Keypair.random();
const signMessage = async (message) => wallet.signMessage(message);

const account = await unlockAccount(client, signMessage, wallet.publicKey());
console.log("Private account:", account.address);
```

The [SDK's guide](packages/sdk/README.md) goes on from there, and [`run-payroll.ts`](packages/sdk/examples/run-payroll.ts) is a complete run, from an empty wallet to a salary in an employee's private balance.

<a name="code-map"></a>

<h2 align="center">📁 Code map 📁</h2>

| Folder                                                        | What is in it                                                                                                                                                             |
| ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `contracts/`                                                  | The Rust contracts: token, verifier, account, account factory, payroll, budget, auditor registry and bridge                                                               |
| `circuits/claim/`                                             | The proof that one salary in the list is mine                                                                                                                             |
| `packages/sdk/`                                               | `@sealary/sdk`, which holds every rule about keys, proofs and payments, with a folder in `src/` for each topic. `examples/run-payroll.ts` is a complete run               |
| `packages/agent/`                                             | `@sealary/agent`, which pays from a budget on the owner's computer                                                                                                        |
| `packages/service-kit/`                                       | What the four services share                                                                                                                                              |
| `apps/web/`                                                   | The web app and its guides (Next.js)                                                                                                                                      |
| `apps/relayer/`, `apps/keeper/`, `apps/indexer/`, `apps/mcp/` | The four services                                                                                                                                                         |
| `scripts/`                                                    | `run.mjs` and `start.ts` behind the commands above, the demo in `demo/`, the checks on testnet in `e2e/`, the attacks on AI agents in `agent-attacks/`, and `deployment/` |
| `hosting/`                                                    | How sealary.xyz runs: the web server, one systemd unit for each part, and `deploy.sh`, which builds a version and can go back to the one before                           |

<a name="license"></a>

<h2 align="center">📜 License 📜</h2>

Sealary is released under the [MIT License](LICENSE), with all its contracts, services and packages. What the SDK contains from others is in [THIRD-PARTY-LICENSES](packages/sdk/THIRD-PARTY-LICENSES).

For testnet only, with money that has no value. Not financial, tax or legal advice.
