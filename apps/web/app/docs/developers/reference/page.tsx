import Link from "next/link";
import { DocPage } from "@/components/docs/DocPage";
import { Callout } from "@/components/docs/Callout";
import { Calls } from "@/components/docs/Calls";
import { docMetadata } from "@/lib/docs/pages";

export const metadata = docMetadata("/docs/developers/reference");

export default function ReferencePage() {
  return (
    <DocPage
      href="/docs/developers/reference"
      intro={
        <>
          <p>
            These are the calls that most programs need. They come from <code>@sealary/sdk</code>,
            unless the text names another import. Amounts are <code>bigint</code> in units of
            0.0000001, so one USDC is <code>10_000_000n</code>.
          </p>
          <Callout tone="tip">
            The <Link href="/docs/developers">Quickstart</Link> and the guides after it use most of
            these calls in one program that you can run.
          </Callout>
        </>
      }
      sections={{
        client: (
          <Calls
            of={[
              [
                "new SealaryClient()",
                "Reads and writes the live testnet contracts. Pass a Deployment and a Network to use others.",
              ],
              [
                "unlockAccount(client, signMessage, publicKey)",
                "Makes the keys of an account from a signature of its wallet. Returns the secrets that other calls need.",
              ],
              [
                "setUpAccount(client, signer, secrets, registerProver)",
                "Creates the account on Stellar, or does nothing when it exists. The signer pays.",
              ],
              [
                "actorFor(client, signer, secrets)",
                "Returns an actor, which acts as the account. The signer pays the network fees.",
              ],
              [
                "feeWallet(secrets)",
                "The keypair of the wallet that pays the network fees of a company's account.",
              ],
              [
                "withFeeWallet(client, actor, wallet, funder)",
                "Returns an actor whose fee wallet pays. The funder sends it XLM when it has too little.",
              ],
              ["friendbot(network, address)", "Creates a testnet wallet with free XLM."],
            ]}
          />
        ),
        money: (
          <Calls
            of={[
              [
                "buyUsdc(client, signer, amount, maxXlm)",
                "Buys public USDC with the signer's XLM, for at most maxXlm.",
              ],
              [
                "feeCredit(client, address)",
                "How much lower the next deposit fees of an account are, because of the salaries it paid.",
              ],
              [
                "depositFee(deployment, amount, credit)",
                "The fee that a deposit of this amount costs with that credit.",
              ],
              [
                "deposit(client, signer, address, amount)",
                "Moves the signer's public USDC into the private balance of an account, less the fee.",
              ],
              ["merge(client, actor)", "Makes everything that arrived spendable."],
              [
                "new AccountEngine(history, secrets, store)",
                "Computes the private balance from events. Its sync() returns spendable and receiving.",
              ],
              [
                "transfer(client, actor, engine, secrets, to, amount, prover)",
                "Sends private USDC to another Sealary account. Nobody else sees the amount.",
              ],
              [
                "withdraw(client, actor, engine, secrets, to, amount, prover)",
                "Sends private USDC to any address that can hold USDC, as public USDC. Everyone sees the amount.",
              ],
              [
                "sendPublic(client, actor, asset, to, amount)",
                "Sends public USDC or XLM that the account holds to any address.",
              ],
              [
                "ensureUsdcTrustline(client, signer)",
                "Lets the signer's wallet hold USDC. Does nothing when it can already.",
              ],
              [
                "networkFeeReserve(chain)",
                "What a wallet has to keep when it bridges USDC from that network: 0.10 USDC on Arc, which takes its fees in USDC.",
              ],
            ]}
          />
        ),
        payroll: (
          <Calls
            of={[
              [
                "updateDirectory(client, actor, secrets, edit)",
                "Applies edit to the company's encrypted list of people and saves the result.",
              ],
              [
                "deployPayroll(client, signer, secrets, registerProver)",
                "Deploys the payroll contract of a company and returns its address. The signer pays.",
              ],
              [
                "payrollAddress(deployer, token, networkPassphrase)",
                "The address of the payroll contract that a signer deploys, even before it exists.",
              ],
              ["new PayrollClient(client, payrollId)", "Reads and runs one payroll contract."],
              [
                "payroll.payNow(actor, secrets, engine, run, provers)",
                "Opens a run, pays everyone in it, and returns its number. With runCount() as the run's runId, it pays nobody when another run was opened since.",
              ],
              [
                "payroll.pay(actor, secrets, runId, payments, prover)",
                "Pays people of an open run, such as those left after a transaction failed.",
              ],
              [
                "payroll.scheduleRun(actor, secrets, engine, run, provers)",
                "Opens a run with every payment proven in advance, and returns the payments for the keeper.",
              ],
              [
                "payroll.payScheduled(actor, runId, payment)",
                "Sends one prepared payment of a scheduled run. Anyone can do it, and the actor only pays the fee.",
              ],
              [
                "payroll.cancelRun(actor, secrets, runId)",
                "Cancels what an open run has not paid yet. That money returns to the balance.",
              ],
              [
                "takeBackSalary(history, actor, secrets, entry)",
                "Takes back a salary after a year if its person never joined. Entry is its line in the history.",
              ],
            ]}
          />
        ),
        salaries: (
          <Calls
            of={[
              [
                "signPaymentCode(client, signMessage, secrets)",
                "Has the employee's wallet sign its payment code, which it does once.",
              ],
              [
                "join(client, signer, signedCode)",
                "Publishes the signed payment code. The employee's wallet pays the network fee.",
              ],
              [
                "syncJoined(history, log)",
                "Finds out who has joined. Keep the log it returns, and pass it the next time.",
              ],
              [
                "keyHandOver(history, secrets, people, joined)",
                "Tells a company who has their reading key, who still needs it, and who has not joined.",
              ],
              [
                "waitingKeyFor(token, root, company, person)",
                "Makes the key that a company leaves with a relayer for someone who has not joined.",
              ],
              [
                "syncSalaries(history, secrets, log)",
                "Finds the salaries of a wallet. Keep the log it returns, and pass it the next time.",
              ],
              [
                "proveClaim(history, secrets, salary, prover)",
                "Proves that one salary in the list belongs to the wallet, without telling which one.",
              ],
              [
                "addSalary(client, actor, claim)",
                "Adds the proven salary to the spendable balance. The actor pays the network fees.",
              ],
            ]}
          />
        ),
        ledger: (
          <Calls
            of={[
              [
                "accessKeysFromRoot(secrets.accountRoot)",
                "Makes the keys that an accountant reads shared ledgers with.",
              ],
              [
                "encodeAccessCode(accessKeys)",
                "The access code that the accountant sends to the company.",
              ],
              [
                "accessCheckNumber(accessCode)",
                "A short number that both compare in a call, to be sure that nobody swapped the code.",
              ],
              [
                "grantAccess(client, actor, secrets, accessCode, label)",
                "Shares the ledger of the account with the holder of the code. The label is for the company.",
              ],
              [
                "listGrants(client, secrets)",
                "Everyone who has access now, with their code and label.",
              ],
              [
                "readSharedBooks(history, address, accessKeys)",
                "Returns the ledger that an account shared, or null when it shared none.",
              ],
              [
                "revokeAccess(client, actor, secrets, accessCode)",
                "Ends the access to new entries. The holder can still read the earlier ones, and the salaries that are already scheduled.",
              ],
            ]}
          />
        ),
        proofs: (
          <Calls
            of={[
              [
                "generateRecipientKeys()",
                "Makes the keys of whoever checks a proof. From @sealary/sdk/token.",
              ],
              [
                "newDisclosureRequest(recipientKeys)",
                "The request they send to the employee. From @sealary/sdk/token.",
              ],
              [
                "proveSalary(client, signMessage, address, salary, request)",
                "Answers a request with a proof of one salary, which the employee's wallet signs.",
              ],
              [
                "proveReceived(history, secrets, entry, request, loadCircuit)",
                "Answers a request with a proof of a private payment that arrived. Entry is its line in the history.",
              ],
              [
                "verifyReceived(history, proof, request, recipientKeys, loadCircuit)",
                "Checks either proof against Stellar and returns the payment, or throws when it proves nothing.",
              ],
            ]}
          />
        ),
        budget: (
          <Calls
            of={[
              [
                "newestBudgetSlot(client, secrets, deployer)",
                "The company's newest budget contract with its agent key, or null before the first one.",
              ],
              [
                "budgetSlot(client, secrets, deployer, number)",
                "The budget contract with this number, from 0. A new number gives a new agent key.",
              ],
              [
                "setBudget(client, actor, secrets, engine, slot, budget, provers)",
                "Sets the budget, or replaces the one in force. It also sends the agent XLM for its fees.",
              ],
              [
                "endBudget(client, actor, secrets, keys)",
                "Ends the budget at once. The rest of the USDC and the agent's XLM return to the company.",
              ],
              [
                "parseAgentKey(client, text)",
                "The keys in an agent key, or null when the text is not one.",
              ],
              [
                "new BudgetClient(client, keys)",
                "Reads a budget and pays from it, with the agent key alone.",
              ],
              [
                "budget.budget()",
                "The budget in force with what is left of it, or null when there is none.",
              ],
              [
                "budget.pay(payments, prover)",
                "Pays people from the budget. Nobody is paid twice for the same reference.",
              ],
              [
                "budget.arePaid(payments)",
                "Whether each payment was made already, which helps after a call that failed.",
              ],
            ]}
          />
        ),
        relayer: (
          <>
            <p>
              A relayer sends what an account signed and pays the network fee. Joining, creating an
              account for a salary, and adding salaries are free. Each salary that the relayer adds
              also brings 5 free transactions, and the ones after that cost a fee in USDC.
            </p>
            <Calls
              of={[
                [
                  "relayJoin(relayerUrl, signedCode)",
                  "Publishes a signed payment code, so the wallet itself sends nothing.",
                ],
                [
                  "leaveWaitingKeys(relayerUrl, keys)",
                  "Leaves keys for people who have not joined. The relayer passes them on when they join.",
                ],
                [
                  "relayReadingKeys(relayerUrl, sealed)",
                  "Passes on the sealed keys that keyHandOver lists as due, hidden among others.",
                ],
                [
                  "relayNewAccount(client, relayerUrl, secrets, claim, registerProver)",
                  "Creates an account for a proven salary. Nothing on Stellar connects it with the wallet.",
                ],
                [
                  "relaySalary(account, claim)",
                  "Adds the proven salary to the spendable balance. The account has to exist.",
                ],
                [
                  "freeTransactions(relayerUrl, address)",
                  "How many free transactions the account has left.",
                ],
                [
                  "relayTransfer(account, to, amount, isFree, prover)",
                  "Like transfer. Unless it is free, 0.20 USDC comes out of the private balance.",
                ],
                [
                  "relayUnshield(account, amount, isFree, prover)",
                  "Turns private USDC into public USDC of the account, less 0.25% and at least 0.20 USDC.",
                ],
                [
                  "relayUsdc(account, to, amount, isFree)",
                  "Sends public USDC of the account to any address, for 0.20 USDC unless it is free.",
                ],
              ]}
            />
          </>
        ),
      }}
    />
  );
}
