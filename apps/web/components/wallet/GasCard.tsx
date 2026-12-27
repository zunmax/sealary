import { GasAddress } from "./GasAddress";
import styles from "./ReceiveCard.module.css";

/** How an employee adds gas of their own, for payments without the relayer. */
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
            You do not need gas, because the relayer pays the network fees. With gas you can pay
            them yourself, without the relayer&apos;s fee: choose <b>Your gas</b> when you send or
            unshield.
          </p>
          <GasAddress />
        </section>
      </div>
    </div>
  );
}
