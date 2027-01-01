import Link from "next/link";
import { Buildings, Code, Robot, SealCheck, UsersThree } from "@phosphor-icons/react/ssr";
import { Icon } from "@/components/ui/Icon";
import { docEntry } from "@/lib/docs/pages";
import { Card } from "./Card";
import { Cards } from "./Cards";
import { CodeBlock } from "./CodeBlock";
import { MoreLink } from "./MoreLink";
import { PageCards } from "./PageCards";
import { Screenshot } from "./Screenshot";
import agentApprove from "./shots/agent-approve.webp";
import runPlan from "./shots/run-plan.webp";
import styles from "./DocsHome.module.css";

const SNIPPET = `const payroll = new PayrollClient(
  client,
  payrollId,
);
const runId = await payroll.payNow(
  actor,
  company.secrets,
  engine,
  { opensAt, closesAt, payments },
  provers,
);`;

/** The first page of the docs: what Sealary does for each reader, and where to start. */
export function DocsHome() {
  const { title, lede } = docEntry("/docs");
  return (
    <div className={styles.home}>
      <header className={styles.hero}>
        <div className={styles.sky} aria-hidden="true" />
        <h1>{title}</h1>
        <p>{lede}</p>
        <div className={styles.actions}>
          <Link href="/docs/company/set-up" className="btn btn-primary">
            Set up your company
          </Link>
          <Link href="/docs/developers" className="btn">
            Start with the SDK
          </Link>
        </div>
      </header>

      <section className={styles.row}>
        <div className={styles.text}>
          <h2>Pay your team</h2>
          <p>Add your employees, then pay everyone with one click, now or on a payday.</p>
          <MoreLink href="/docs/company/set-up">Set up your company</MoreLink>
          <MoreLink href="/docs/company/pay">Pay your team now</MoreLink>
        </div>
        <div className={styles.picture}>
          <Screenshot image={runPlan} alt="The plan of a payroll run with two employees" />
        </div>
      </section>

      <section className={styles.row}>
        <div className={styles.picture}>
          <Screenshot
            image={agentApprove}
            alt="Three salaries that Claude asks to pay, waiting for approval in Sealary"
            of="dialog"
          />
        </div>
        <div className={styles.text}>
          <h2>Let an agent do it</h2>
          <p>
            Ask Claude or Codex in your own words and approve it in Sealary, or give it a budget to
            pay from by itself.
          </p>
          <MoreLink href="/docs/agents">How agents work</MoreLink>
          <MoreLink href="/docs/agents/budget">Give an agent a budget</MoreLink>
        </div>
      </section>

      <section className={styles.row}>
        <div className={styles.text}>
          <h2>Build on it</h2>
          <p>
            Run private payroll from your own code. The SDK does everything that the app does on
            Stellar.
          </p>
          <MoreLink href="/docs/developers">Quickstart</MoreLink>
          <MoreLink href="/docs/developers/install">Install the SDK</MoreLink>
        </div>
        <CodeBlock title="payroll.ts" language="ts">
          {SNIPPET}
        </CodeBlock>
      </section>

      <section className={styles.part}>
        <h2>Browse the docs</h2>
        <Cards>
          <Card href="/docs/company/set-up" icon={Buildings} title="Companies">
            Set up, add employees, pay them and share the ledger with an accountant.
          </Card>
          <Card href="/docs/employee/set-up" icon={UsersThree} title="Employees">
            Get paid at your normal address, then sign in, use your salary and prove a payment.
          </Card>
          <Card href="/docs/agents" icon={Robot} title="AI agents">
            Connect Claude or Codex, and see every tool that they can use.
          </Card>
          <Card href="/docs/developers" icon={Code} title="Developers">
            Use the SDK, run Sealary on your computer or host it for others.
          </Card>
        </Cards>
      </section>

      <section className={styles.part}>
        <h2>New to Sealary?</h2>
        <PageCards
          pages={["/docs/what-is-sealary", "/docs/how-it-works", "/docs/privacy", "/docs/faq"]}
        />
        <p className={styles.verify}>
          <Icon icon={SealCheck} size={18} />
          <span>
            Did someone send you a payment proof? <Link href="/verify">Check it here</Link>, without
            a wallet.
          </span>
        </p>
      </section>
    </div>
  );
}
