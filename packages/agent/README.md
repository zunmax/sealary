# @sealary/agent

Connects Claude Code or Codex to [Sealary](https://sealary.xyz), private payroll on Stellar testnet. It runs on your own computer and does one of two things:

- **Pay from a budget.** Your agent pays the people you chose, up to the amount and the last day you set. You do not approve each payment, and Sealary does not have to be open.
- **Encrypt the messages** between your agent and your open Sealary tab, so that a hosted Sealary server cannot read them.

Sealary runs on Stellar testnet only, and its contracts are not audited, so do not use it with real money. The [guides for AI agents](https://sealary.xyz/docs/agents) explain each step.

You need Node.js 22.12 or later. Run this once, so that your agent does not have to wait for the download. In a copy of Sealary's repository, run it in the top folder, because `npx` would otherwise find the source there, which is not built.

```sh
npx -y @sealary/agent@0.1.1 --version
```

## Pay from a budget

1. Open **AI agents** in Sealary, stay on **With a budget** and set one.
2. Copy the settings from the page, because they contain the key. For Claude Code they go inside `mcpServers` in the file `.claude.json` in your home folder, and look like this:

   ```json
   "sealary-budget": {
     "type": "stdio",
     "command": "npx",
     "args": ["-y", "@sealary/agent@0.1.1"],
     "env": { "SEALARY_BUDGET": "budget_..." }
   }
   ```

3. Ask your agent, for example, "Pay Ann 120 USDC for invoice 2041". To let it pay with nobody at the computer, start it from a scheduled task:

   ```sh
   claude -p "Pay Ann 120 USDC for invoice 2041" --allowedTools "mcp__sealary-budget"
   ```

A budget pays private addresses, which start with C. A person has one once they have added their first salary, and you ask them for it. Everyone can see on Stellar which of these addresses your budget can pay and when it paid them, but not how much. Pay with a payroll run when nobody should see that.

A contract on Stellar enforces the total, the people, the last day, and that nobody is paid twice for the same reference. This program also refuses a payment that brings one person over the most you allow in a calendar month. The contract cannot check that limit, because amounts are encrypted. Whoever has the key can spend the whole budget, so set only as much as you would trust the agent with. End the budget in Sealary to stop it at once.

Sealary takes no fee for these payments. The agent pays Stellar's network fees with 5 XLM that your company puts aside when you set the budget, which last for 15 payments or more. Fill them up on the AI agents page when they run low.

## Encrypt the messages

You need this only for a hosted Sealary. When Sealary runs on your own computer, connect your agent directly.

1. Open **AI agents** in Sealary, select **With your approval**, then **Connect an agent**.
2. Turn on **Encrypt agent messages**.
3. Follow the steps on the page. The settings are like the ones above, with the name `sealary` and your own address and key in `SEALARY_URL` and `SEALARY_KEY`.
4. Keep the Sealary tab open and signed in, and ask your agent, for example, "Pay all salaries with Sealary". Approve the change in the tab.

## Settings

| Setting          | What it is                                                                                          |
| ---------------- | --------------------------------------------------------------------------------------------------- |
| `SEALARY_BUDGET` | The key of a budget. Set this one alone                                                             |
| `SEALARY_URL`    | The address of the Sealary agent service. It has to start with `https`, except on your own computer |
| `SEALARY_KEY`    | The connection key that goes with `SEALARY_URL`                                                     |

Treat both keys like passwords.

## When it does not work

- **The program stops at once.** A setting is missing or wrong. Copy the settings from the AI agents page again. To see which settings it expects, run `npx -y @sealary/agent@0.1.1 --help`.
- **Your agent says that the server took too long to start.** The package was still downloading. Run the one-time command above first, so the download finishes before your agent starts the program.
- **A request took too long to arrive.** The clocks of the two computers differ by more than five minutes. Set both to the right time.

## License

MIT.
