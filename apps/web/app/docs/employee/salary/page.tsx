import { DocPage } from "@/components/docs/DocPage";
import { Callout } from "@/components/docs/Callout";
import { Facts } from "@/components/docs/Facts";
import { Fold } from "@/components/docs/Fold";
import { Shot } from "@/components/docs/Shot";
import { Step } from "@/components/docs/Step";
import { Steps } from "@/components/docs/Steps";
import unshield from "@/components/docs/shots/unshield.webp";
import { docMetadata } from "@/lib/docs/pages";

export const metadata = docMetadata("/docs/employee/salary");

export default function SalaryPage() {
  return (
    <DocPage
      href="/docs/employee/salary"
      sections={{
        arrived: (
          <>
            <Steps>
              <Step title="See what waits">
                <p>
                  Sign in with the same wallet, on any computer. <b>Waiting salary</b> on your
                  dashboard shows what your employers have paid you since you last added a salary.
                  Others cannot read the amounts on Stellar.
                </p>
              </Step>
              <Step title="Add it">
                <p>
                  Open <b>Wallet</b> and select <b>Add it</b>. Your browser proves that one salary
                  in the shared list is yours, without showing which one. This is free, and your
                  wallet is not asked.
                </p>
                <p>
                  When several wait, select <b>Choose</b> and pick up to three at once. Adding them
                  on different days hides better that they belong to one person.
                </p>
              </Step>
            </Steps>
            <Callout>
              The first time, <b>Add it</b> also creates your Sealary account, which takes about
              half a minute longer. It has a private address of its own.
            </Callout>
          </>
        ),
        send: (
          <>
            <p>
              Select <b>Send</b>, enter an amount and the private address of the other person, which
              starts with C, and confirm it. Only the two of you, and the accountants you chose, can
              see the amount.
            </p>
            <p>
              You need no XLM for it, because Sealary&apos;s relayer pays the network fee. The form
              shows what that costs you.
            </p>
          </>
        ),
        unshield: (
          <>
            <p>
              Open <b>Wallet</b>, enter an amount, select <b>Unshield</b> and confirm it. The USDC
              stays in your Sealary account until you send it on.
            </p>
            <p>
              To do that, select <b>Send</b>, choose <b>Unshielded USDC</b> with the coin beside the
              amount, and enter any Stellar address, or use the wallet you connected.
            </p>
            <Shot image={unshield} alt="The form that turns 50 cUSDC back into USDC" />
            <Callout tone="warning">
              Everyone on Stellar sees the amount you unshield and the account it leaves. Take out
              only what you need, in an amount unlike your salary; unshielding your whole salary
              lets others guess your pay. Once unshielded, Sealary cannot hide it again.
            </Callout>
          </>
        ),
        cost: (
          <>
            <Facts
              head={["What you do", "What it costs you"]}
              rows={[
                { key: "add", cells: ["Get a salary and add it", "Nothing"] },
                {
                  key: "free",
                  cells: [
                    "Your first 5 transactions after each salary that the relayer adds",
                    "Nothing",
                  ],
                },
                { key: "send", cells: ["Later, send privately or send USDC on", "0.20 USDC"] },
                { key: "unshield", cells: ["Later, unshield", "0.25%, and at least 0.20 USDC"] },
                { key: "gas", cells: ["Any of these with your own gas", "Only the network fee"] },
                { key: "shield", cells: ["Shield USDC of your own", "0.25%"] },
              ]}
            />
            <p>
              Free transactions that you do not use stay yours, and every salary that the relayer
              adds brings 5 more. For these, the relayer pays the network fee, unless you choose{" "}
              <b>Your gas</b> beside the fee.
            </p>
            <p>
              Giving or ending an accountant&apos;s access and switching the post-quantum protection
              always use your own gas. When you shield USDC of your own, your wallet pays the
              network fee.
            </p>
            <p>
              To add gas, select <b>Add</b> beside your gas, and then <b>Get free test XLM</b>. To
              add more later, copy the address and send XLM to it, but not from your connected
              wallet, because everyone can see which address it comes from.
            </p>
          </>
        ),
        link: (
          <>
            <p>
              Nothing on Stellar connects your wallet to your Sealary account until money moves
              between the two. That happens when you shield USDC from your wallet, send money to it,
              or send XLM from it to your gas.
            </p>
            <p>
              Sealary never does this by itself. It tells you before each of them, and it is your
              choice.
            </p>
            <p>
              Everyone can see that some account added salaries, and how many. They cannot see which
              salaries, which companies paid them, how much they are, or that the account is yours.
            </p>
            <p>
              Your salary hides among all salaries that nobody has added yet, and the Wallet page
              tells you how many there are. If you want to hide better, wait until more people have
              been paid.
            </p>
          </>
        ),
        help: (
          <>
            <Fold title="Your salary does not show up">
              <p>
                Ask your company for your salary link, from their <b>Employees</b> page under{" "}
                <b>Salary links</b>. Open it and sign in with the wallet that was paid. You can also
                paste it on your <b>Wallet</b> page under <b>Salary help</b>.
              </p>
            </Fold>
            <Fold title="Your salary cannot be added">
              <p>
                Try again later first, because your salary stays safe in the shared list. If the
                relayer stays down, select <b>Get free test XLM</b> under <b>Salary help</b>, and
                then <b>Add with my gas</b>. It adds up to three salaries at a time, and these bring
                no free transactions.
              </p>
              <p>
                Do not send XLM to your gas from your connected wallet, because everyone could then
                see that the account is yours.
              </p>
            </Fold>
            <Callout tone="warning">
              Keep your salary link to yourself. Whoever has it can see what this company pays you.
              They cannot take the money, because that needs your wallet.
            </Callout>
            <p>
              Both ways need the Sealary website, or a copy of it that someone else runs, and the
              list of all salaries. Stellar&apos;s public servers keep that list for about 7 days,
              and older parts come from Sealary&apos;s history service.
            </p>
          </>
        ),
      }}
    />
  );
}
