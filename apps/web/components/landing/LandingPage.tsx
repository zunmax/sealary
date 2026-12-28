import Link from "next/link";
import { ArrowRight } from "@phosphor-icons/react/ssr";
import { ScrollReveals } from "@/components/motion/ScrollReveals";
import { SmoothScroll } from "@/components/motion/SmoothScroll";
import { ThemeToggle } from "@/components/shell/ThemeToggle";
import { Wordmark } from "@/components/shell/Wordmark";
import { Icon } from "@/components/ui/Icon";
import { Accent } from "./Accent";
import { AccessMatrix } from "./AccessMatrix";
import { FaqList } from "./FaqList";
import { FeatureArt, type FeatureArtKind } from "./FeatureArt";
import { FlowDiagram } from "./FlowDiagram";
import { RUN_FLOWS } from "./flows";
import { Hatch } from "./Hatch";
import { PrivacySplit } from "./PrivacySplit";
import { SectionHead } from "./SectionHead";
import { SiteFooter } from "./SiteFooter";
import styles from "./LandingPage.module.css";

const FEATURES: { art: FeatureArtKind; title: string; text: string }[] = [
  {
    art: "private",
    title: "Private balances",
    text: "Convert USDC to cUSDC. Your balance and the amounts you send are encrypted.",
  },
  {
    art: "contract",
    title: "A payroll contract per company",
    text: "One click pays the whole team. The contract pays only them, and each person once per run.",
  },
  {
    art: "batched",
    title: "Batched and scheduled",
    text: "One transaction pays up to 25 people. Pick a payday, and you can close your browser.",
  },
  {
    art: "list",
    title: "Pay anyone with just their address",
    text: "All salaries wait in one shared list. Nobody else can see which salary is for whom.",
  },
  {
    art: "quantum",
    title: "Post-quantum accounts",
    text: "By default, your account also needs a second signature to move money, made to resist quantum computers.",
  },
  {
    art: "verify",
    title: "Payment verification",
    text: "Prove one payment to a landlord or a bank without showing any other.",
  },
];

export function LandingPage() {
  return (
    <div className={styles.landing}>
      <SmoothScroll />
      <ScrollReveals />

      <header className={styles.nav}>
        <div className={styles.navInner}>
          <Wordmark />
          <nav className={styles.links} aria-label="Sections">
            <a href="#how">How it works</a>
            <a href="#roles">Roles</a>
            <a href="#privacy">Privacy</a>
            <a href="#faq">FAQ</a>
            <Link href="/docs">Docs</Link>
          </nav>
          <div className={styles.navEnd}>
            <ThemeToggle />
            <Link href="/employer" className="btn btn-shine btn-sm">
              Launch app
            </Link>
          </div>
        </div>
      </header>

      <main>
        <section className={styles.hero} aria-labelledby="hero-title">
          <div className={styles.sky} aria-hidden="true" />
          <div className={styles.columnsBg} aria-hidden="true" />
          <div className={`${styles.heroInner} stagger`}>
            <h1 id="hero-title">
              Private payroll on <Accent>Stellar</Accent>
            </h1>
            <p className={styles.lead}>
              Pay salaries in USDC with just an address. Nobody else can see whom you paid, or how
              much.
            </p>
            {/** Each role has its own section of the app; this is the only place to choose one. */}
            <div className={styles.ctas}>
              <Link href="/employer" className="btn btn-primary">
                For companies <Icon icon={ArrowRight} size={14} />
              </Link>
              <Link href="/employee" className={`btn ${styles.raised}`}>
                For employees <Icon icon={ArrowRight} size={14} />
              </Link>
              <Link href="/accountant" className={`btn ${styles.raised}`}>
                For accountants <Icon icon={ArrowRight} size={14} />
              </Link>
            </div>
          </div>
        </section>

        <div className={styles.frame}>
          <Hatch />

          <section id="how" className={styles.section} aria-labelledby="how-title">
            <SectionHead
              id="how-title"
              text="Every salary goes into one list that all companies share. Employees take theirs without showing which one it was."
            >
              Pay in public.
              <br />
              Keep the <Accent>amounts</Accent> private.
            </SectionHead>
            <ul className={`${styles.cells} ${styles.features}`} data-reveal="cells">
              {FEATURES.map((feature) => (
                <li key={feature.title} className={styles.cell}>
                  <FeatureArt kind={feature.art} />
                  <div className={styles.copy}>
                    <h3>{feature.title}.</h3> <p>{feature.text}</p>
                  </div>
                </li>
              ))}
            </ul>
          </section>
          <Hatch />

          <section id="runs" className={styles.section} aria-labelledby="runs-title">
            <SectionHead
              id="runs-title"
              text="Each diagram shows one part of Sealary: how it pays, proves, signs and shares."
            >
              How it <Accent>runs</Accent>
            </SectionHead>
            <ul className={`${styles.cells} ${styles.flows}`} data-reveal="cells">
              {RUN_FLOWS.map((flow) => (
                <li key={flow.title} className={styles.cell}>
                  <div className={styles.flowArt}>
                    <FlowDiagram
                      nodes={flow.nodes}
                      edges={flow.edges}
                      width={flow.width}
                      height={flow.height}
                      label={flow.label}
                    />
                  </div>
                  <div className={styles.copy}>
                    <h3>{flow.title}.</h3> <p>{flow.text}</p>
                  </div>
                </li>
              ))}
            </ul>
          </section>
          <Hatch />

          <section id="roles" className={styles.section} aria-labelledby="roles-title">
            <SectionHead id="roles-title" text="Each role sees only its own part of the payroll.">
              Four roles, one <Accent>payroll</Accent>
            </SectionHead>
            <div className={styles.pad} data-reveal="rise">
              <AccessMatrix />
            </div>
          </section>
          <Hatch />

          <section id="privacy" className={styles.section} aria-labelledby="privacy-title">
            <SectionHead
              id="privacy-title"
              text="Everyone can see that you paid some people. Only you and your accountant can see whom, and each employee sees their own salary."
            >
              What stays <Accent>private</Accent>
            </SectionHead>
            <div className={styles.pad} data-reveal="rise">
              <PrivacySplit />
            </div>
          </section>
          <Hatch />

          <section
            id="faq"
            className={`${styles.section} ${styles.faq}`}
            aria-labelledby="faq-title"
          >
            <h2 id="faq-title" data-reveal="rise">
              Frequently
              <br />
              asked <Accent>questions</Accent>
            </h2>
            <div data-reveal="fade">
              <FaqList />
            </div>
          </section>
        </div>
      </main>

      <SiteFooter />
    </div>
  );
}
