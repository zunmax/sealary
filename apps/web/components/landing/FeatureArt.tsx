import { ArrowRight, Check, Key, LockSimple, SealCheck, User } from "@phosphor-icons/react/ssr";
import { Icon } from "@/components/ui/Icon";
import styles from "./FeatureArt.module.css";

export type FeatureArtKind = "private" | "contract" | "batched" | "list" | "quantum" | "verify";

/** A small drawing of what each landing feature does, built from the app's own shapes. Decorative only. */
export function FeatureArt({ kind }: { kind: FeatureArtKind }) {
  return (
    <div className={styles.art} data-kind={kind} aria-hidden="true">
      {kind === "private" && (
        <div className={styles.balance}>
          <span className={styles.badge}>
            <Icon icon={LockSimple} size={18} />
          </span>
          <span className={styles.redacted}>
            {Array.from({ length: 6 }, (_, i) => (
              <i key={i} style={{ animationDelay: `${i * 120}ms` }} />
            ))}
          </span>
          <span className={styles.unit}>cUSDC</span>
        </div>
      )}
      {kind === "contract" && (
        <div className={styles.window}>
          <span className={styles.track}>
            <i />
          </span>
          <span className={styles.people}>
            {Array.from({ length: 4 }, (_, i) => (
              <span
                key={i}
                className={styles.person}
                style={{ animationDelay: `${300 + i * 260}ms` }}
              >
                <Icon icon={User} size={16} />
                <b>
                  <Icon icon={Check} size={10} />
                </b>
              </span>
            ))}
          </span>
        </div>
      )}
      {kind === "batched" && (
        <div className={styles.batch}>
          <span className={styles.payments}>
            {Array.from({ length: 3 }, (_, i) => (
              <span key={i} style={{ animationDelay: `${i * 140}ms` }}>
                <i />
                <Icon icon={ArrowRight} size={12} />
                <i />
              </span>
            ))}
          </span>
          <span className={styles.tx}>1 transaction</span>
        </div>
      )}
      {kind === "list" && (
        <div className={styles.list}>
          {Array.from({ length: 12 }, (_, i) => (
            <i key={i} style={{ "--i": i } as React.CSSProperties} />
          ))}
        </div>
      )}
      {kind === "quantum" && (
        <div className={styles.sigs}>
          <span className={styles.sig}>
            <Icon icon={Key} size={14} />
            Ed25519
          </span>
          <span className={styles.plus}>+</span>
          <span className={`${styles.sig} ${styles.sigStrong}`}>
            <Icon icon={Key} size={14} />
            ML-DSA-65
          </span>
        </div>
      )}
      {kind === "verify" && (
        <div className={styles.proofs}>
          <span className={styles.proof} />
          <span className={styles.proof} />
          <span className={`${styles.proof} ${styles.proofShown}`}>
            <Icon icon={SealCheck} size={20} />
            <i />
            <i />
          </span>
        </div>
      )}
    </div>
  );
}
