import { Eye, EyeSlash, LockSimple, PaperPlaneTilt, Wallet } from "@phosphor-icons/react/ssr";
import { PlayWhenVisible } from "@/components/motion/PlayWhenVisible";
import { Icon } from "@/components/ui/Icon";
import styles from "./FeePayers.module.css";

const CASES = [
  {
    payer: "wallet",
    title: "If A2's wallet paid the fee",
    icon: Eye,
    result: "Everyone sees that the wallet and the account belong together.",
  },
  {
    payer: "relayer",
    title: "The relayer pays the fee",
    icon: EyeSlash,
    result: "Everyone sees the relayer, which does this for all employees.",
  },
] as const;

/** Adding a salary, with the network fee paid by the employee's wallet and by the relayer, and what that shows others. */
export function FeePayers() {
  return (
    <PlayWhenVisible className={styles.cases}>
      {CASES.map(({ payer, title, icon, result }) => (
        <section key={payer} className={styles.case} data-payer={payer}>
          <h3>{title}</h3>
          <div className={styles.picture} aria-hidden="true" data-frame>
            <span className={styles.node} data-active={payer === "wallet" || undefined}>
              <Icon icon={Wallet} size={16} />
              A2&apos;s wallet
            </span>
            <span className={styles.node} data-active={payer === "relayer" || undefined}>
              <Icon icon={PaperPlaneTilt} size={16} />
              Relayer
            </span>
            <span className={styles.wire}>
              <i />
              pays the fee
            </span>
            <span className={styles.account} data-active="">
              <Icon icon={LockSimple} size={16} />
              A2&apos;s private account
            </span>
          </div>
          <p>
            <Icon icon={icon} size={18} />
            <span>{result}</span>
          </p>
        </section>
      ))}
    </PlayWhenVisible>
  );
}
