import { GasAddress } from "./GasAddress";
import styles from "./ReceiveCard.module.css";

/** How an employee adds gas of their own. */
export function GasCard() {
  return (
    <div className="card">
      <div className="card-strip">
        <span>Add gas</span>
      </div>
      <div className={`card-well ${styles.well}`}>
        <section className={styles.entry}>
          <h3>Address of your gas</h3>
          <p>
            The relayer pays for your salaries, payments and unshielding. Only accountant access and
            post-quantum protection need gas of your own. You can also choose <b>Your gas</b> when
            you send or unshield, to save the relayer&apos;s fee.
          </p>
          <GasAddress />
        </section>
      </div>
    </div>
  );
}
