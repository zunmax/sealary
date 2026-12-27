"use client";

import { useEffect, useEffectEvent, useRef } from "react";
import { useReducedMotion } from "@/lib/use-reduced-motion";
import styles from "./WalletColumns.module.css";

type WalletColumnsProps = {
  /** The form that converts, which shows while no other is open. */
  convert: React.ReactNode;
  isConverting: boolean;
  money: React.ReactNode;
  /** Whether the next thing to do is in the money, which then comes first where the columns are stacked. */
  isMoneyFirst?: boolean;
  /** The other forms, each in a `WalletFormSlot`. */
  children: React.ReactNode;
};

/** The top of a wallet page: one form at a time, beside the list of all money. */
export function WalletColumns({
  convert,
  isConverting,
  money,
  isMoneyFirst = false,
  children,
}: WalletColumnsProps) {
  const formRef = useRef<HTMLDivElement>(null);
  const isStill = useReducedMotion();

  const bringIntoView = useEffectEvent(() =>
    formRef.current?.scrollIntoView({
      block: "nearest",
      behavior: isStill ? "instant" : "smooth",
    }),
  );
  /** On a narrow screen the form and the buttons that open it are not side by side. */
  useEffect(() => {
    if (!isConverting) bringIntoView();
  }, [isConverting]);

  return (
    <section className="grid">
      <div className="span-6">
        {/** Every form stays mounted, so one that is running keeps its progress while another is shown. */}
        <div ref={formRef} className={styles.forms}>
          <div className={styles.convert} hidden={!isConverting}>
            {convert}
          </div>
          {children}
        </div>
      </div>
      <div className={isMoneyFirst ? "span-6 stacked-first" : "span-6"}>{money}</div>
    </section>
  );
}
