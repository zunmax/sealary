"use client";

import { CaretDown } from "@phosphor-icons/react/ssr";
import { Icon } from "@/components/ui/Icon";
import styles from "./FaqList.module.css";

const QUESTIONS = [
  {
    q: "Who can see how much someone is paid?",
    a: "The company, the employee and the accountants that they choose. Others see only that a company paid some salaries. For a new employee, whoever runs Sealary's relayer could find out too.",
  },
  {
    q: "Do employees have to sign up before they are paid?",
    a: "No. They send you the address of their Stellar wallet once. Every salary waits until they sign in with that wallet. If they never do, you can take it back after a year.",
  },
  {
    q: "Can an employee keep their salary apart from their wallet?",
    a: "Yes. The money goes to a private account that nothing on Stellar connects to their wallet. Sealary warns them before they do something that would connect the two.",
  },
  {
    q: "How strong is the privacy today?",
    a: "Amounts are encrypted, and the proofs reveal nothing about them. A salary hides among the others that wait, so more users hide it better. Until someone gets their company's own key after signing in, whoever runs Sealary's relayer could find out their pay.",
  },
  {
    q: "Is this real money?",
    a: "No. Sealary runs on Stellar testnet, where XLM and USDC have no value. You get both for free in the app.",
  },
  {
    q: "Which wallets work?",
    a: "Browser wallets that can sign messages, such as Varial, xBull, LOBSTR or Hana. Ledger and Trezor do not work, because they cannot sign one here.",
  },
  {
    q: "Where are your private keys kept?",
    a: "Nowhere. One wallet signature rebuilds them in your browser, and they are gone when the tab closes.",
  },
  {
    q: "Can an accountant move money?",
    a: "No. They can only read your ledger. You can revoke their access at any time. They then see no new payments, except salaries that you already scheduled.",
  },
  {
    q: "Do AI agents see salaries?",
    a: "An agent with a budget sees them for the people it can pay. Any other agent sees them only if you switch that on.",
  },
  {
    q: "Can Claude or Codex run payroll for you?",
    a: "Yes. Approve each payment in Sealary, or set a budget and a list of people, and the agent pays by itself within them. Everyone can see which accounts a budget pays, but not how much.",
  },
];

const EASE = "cubic-bezier(.32, .72, 0, 1)";

/** Opens or closes one <details> with its panel's height animated. Closing keeps the element open until the panel has
shrunk to zero. */
function animate(details: HTMLDetailsElement, open: boolean) {
  const panel = details.querySelector<HTMLElement>(`.${styles.panel}`);
  if (!panel || matchMedia("(prefers-reduced-motion: reduce)").matches) {
    details.open = open;
    return;
  }
  if (open) details.open = true;
  const full = panel.scrollHeight;
  const animation = panel.animate(
    { height: open ? ["0px", `${full}px`] : [`${full}px`, "0px"], opacity: open ? [0, 1] : [1, 0] },
    { duration: open ? 520 : 380, easing: EASE },
  );
  if (!open) animation.onfinish = () => (details.open = false);
}

/** Opening a question closes whichever other question is open, so only one answer shows at a time. */
function toggle(event: React.MouseEvent<HTMLElement>) {
  const details = event.currentTarget.parentElement;
  if (!(details instanceof HTMLDetailsElement)) return;
  event.preventDefault();
  const isOpening = !details.open;
  if (isOpening) {
    for (const other of details.parentElement?.querySelectorAll<HTMLDetailsElement>(
      "details[open]",
    ) ?? []) {
      if (other !== details) animate(other, false);
    }
  }
  animate(details, isOpening);
}

/** Questions as an accordion; one answer is open at a time. */
export function FaqList() {
  return (
    <div className={styles.list}>
      {QUESTIONS.map((item) => (
        <details key={item.q} className={styles.item}>
          <summary onClick={toggle}>
            {item.q}
            <span className={styles.caret}>
              <Icon icon={CaretDown} size={14} />
            </span>
          </summary>
          <div className={styles.panel}>
            <p>{item.a}</p>
          </div>
        </details>
      ))}
    </div>
  );
}
