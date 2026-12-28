import Link from "next/link";
import { Callout } from "@/components/docs/Callout";
import { DocPage } from "@/components/docs/DocPage";
import { Facts } from "@/components/docs/Facts";
import { FeePayers } from "@/components/docs/FeePayers";
import { SalaryPool } from "@/components/docs/SalaryPool";
import { Step } from "@/components/docs/Step";
import { Steps } from "@/components/docs/Steps";
import { docMetadata } from "@/lib/docs/pages";

export const metadata = docMetadata("/docs/how-it-works");

export default function HowItWorksPage() {
  return (
    <DocPage
      href="/docs/how-it-works"
      intro={
        <p>
          A normal payment on Stellar shows everyone who paid, who got the money and how much it
          was. Sealary hides that with one pool: every company pays into it, and every employee
          takes their salary out of it.
        </p>
      }
      sections={{
        pool: (
          <>
            <p>
              Company A pays A1, A2 and A3. Company B pays B1, B2 and B3. Then A2 takes their salary
              out. Select <b>What everyone sees</b> to look at the same moments as a stranger.
            </p>
            <SalaryPool />
            <p>
              The names and amounts are made up. In the app, the pool is called the{" "}
              <b>shared list</b>, because it is a list of locked salaries in one contract on
              Stellar.
            </p>
          </>
        ),
        steps: (
          <Steps>
            <Step title="The companies pay into the pool">
              <p>
                Company A selects <b>Pay</b>. Its browser encrypts each amount and locks each salary
                to the wallet address of one person. Then its payroll contract puts the three
                salaries into the pool.
              </p>
              <p>
                Company B does the same, so six salaries wait. The employees do nothing for it, and
                may never have opened Sealary.
              </p>
            </Step>
            <Step title="A2 finds their salary">
              <p>
                A2 signs in with their wallet. Their browser reads the whole pool and tries
                A2&apos;s keys on every salary, and only their own one opens. It asks no server for
                the salary of A2, because that question would give A2 away.
              </p>
            </Step>
            <Step title="A2 proves that one is theirs">
              <p>
                When A2 selects <b>Add it</b>, the browser makes a <b>zero-knowledge proof</b>. That
                is a calculation which shows that a sentence is true and tells nothing else.
              </p>
              <p>
                Here the sentence is: “One salary in this pool is locked to my wallet, and it goes
                to this account.” The proof does not say which salary it is, or which wallet.
              </p>
            </Step>
            <Step title="The relayer brings the proof to the pool">
              <p>
                The relayer is a server of Sealary. It sends the proof to Stellar and pays the
                network fee, so A2&apos;s wallet has nothing to do with it.
              </p>
            </Step>
            <Step title="The salary moves to a private account">
              <p>
                The contract checks the proof and adds 2,000 cUSDC to A2&apos;s private account.
                That is a separate account, and nothing on Stellar connects it to A2&apos;s wallet.
              </p>
              <p>
                Each proof also carries a number that belongs to one salary, and the contract
                accepts it only once. So nobody can take a salary twice, and only A2 can tell which
                salary the number stands for.
              </p>
            </Step>
          </Steps>
        ),
        relayer: (
          <>
            <p>
              Every transaction on Stellar shows who paid its network fee. If A2&apos;s wallet paid
              it, the wallet and the private account would be linked for everyone. This is why the
              relayer stands in between.
            </p>
            <FeePayers />
            <Facts
              head={["What happens", "What the relayer does"]}
              rows={[
                {
                  key: "signs-in",
                  cells: [
                    "A2 signs in for the first time",
                    "The relayer writes A2's payment code to Stellar, and passes on the keys that open A2's salaries.",
                  ],
                },
                {
                  key: "adds",
                  cells: [
                    "A2 adds a salary",
                    "The relayer sends the proof. The first time, it also creates A2's private account. This is always free.",
                  ],
                },
                {
                  key: "spends",
                  cells: [
                    "A2 sends or unshields money",
                    "The relayer sends what A2 signed. After each salary that it added, 5 of these are free. Later ones cost a small fee.",
                  ],
                },
              ]}
            />
            <p>What it can and cannot do:</p>
            <ul>
              <li>
                <b>It cannot take the money or send it elsewhere.</b> The proof and A2&apos;s
                signature hold only for A2&apos;s account, and the contracts refuse anything that
                was changed.
              </li>
              <li>
                <b>It does not learn which salary A2 takes.</b> The proof tells it no more than it
                tells everyone else.
              </li>
              <li>
                <b>It sees internet addresses.</b> A2&apos;s first sign-in and first salary can come
                from the same one, so it could connect the two. Sealary&apos;s relayer keeps no
                record of this, and a VPN hides it.
              </li>
              <li>
                <b>It could read some salaries.</b> Until A2 has a key from Company A itself, the
                relayer could find out what A2 is paid.{" "}
                <Link href="/docs/privacy#limits">Before you rely on it</Link> explains this.
              </li>
              <li>
                <b>Salaries are safe without it.</b> While it is down they wait in the pool, and{" "}
                <Link href="/docs/employee/salary#help">If Sealary does not work</Link> shows
                another way to add them.
              </li>
            </ul>
            <Callout>
              Companies pay their own network fees. For a run on a payday, another server called the
              keeper sends the prepared payments. It cannot change them either.
            </Callout>
          </>
        ),
        see: (
          <>
            <Facts
              head={["What happens", "Everyone can see", "Stays hidden"]}
              rows={[
                {
                  key: "convert",
                  cells: [
                    "Company A converts USDC to cUSDC",
                    "The amount, and Company A's wallet and account",
                    "Whom the money is for",
                  ],
                },
                {
                  key: "pay",
                  cells: [
                    "Company A pays",
                    "That its payroll contract paid three salaries, and when",
                    "The company's name, the three people, their wallets and the amounts",
                  ],
                },
                {
                  key: "sign-in",
                  cells: [
                    "A2 signs in for the first time",
                    "That A2's wallet uses Sealary",
                    "Who pays A2, and whether anyone does",
                  ],
                },
                {
                  key: "add",
                  cells: [
                    "A2 adds the salary",
                    "That some account took one of the salaries in the pool",
                    "Which salary, from which company, how much, and that the account is A2's",
                  ],
                },
                {
                  key: "send",
                  cells: [
                    "A2 sends cUSDC to someone",
                    "The two private accounts, and when",
                    "The amount, and that one account is A2's",
                  ],
                },
                {
                  key: "unshield",
                  cells: [
                    "A2 unshields 300 USDC",
                    "The 300 USDC, and the account they leave",
                    "That the account is A2's, and how much is left in it",
                  ],
                },
              ]}
            />
            <p>
              Company A knows whom it paid and how much. It cannot see when A2 takes the salary, or
              which account it goes to. <Link href="/docs/privacy">Privacy and limits</Link> has the
              full list.
            </p>
          </>
        ),
        hide: (
          <>
            <p>The pool hides a salary among the others. These things make it easier to guess:</p>
            <ul>
              <li>
                <b>Only a few salaries wait.</b> Among six, a stranger&apos;s guess is right one
                time in six, and among two, every second time. Your Wallet page shows how many wait.
              </li>
              <li>
                <b>You add it right after payday.</b> A few days later, more salaries may have come
                in, and the time says less.
              </li>
              <li>
                <b>You unshield exactly your salary.</b> If A2 takes out 2,000 USDC, someone who
                knows that salary may recognize it. Take out a part, such as 300.
              </li>
              <li>
                <b>You send money between your wallet and your private account.</b> That links the
                two for everyone, and Sealary warns you before.{" "}
                <Link href="/docs/employee/salary#link">Keep your wallet separate</Link> has the
                details.
              </li>
            </ul>
          </>
        ),
      }}
    />
  );
}
