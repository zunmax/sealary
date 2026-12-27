import { AddressBox } from "./AddressBox";
import styles from "./ReceiveCard.module.css";

export type ReceiveAddress = {
  title: string;
  text: string;
  address: string;
};

/** The addresses someone is paid at, with what each takes. */
export function ReceiveCard({ addresses }: { addresses: ReceiveAddress[] }) {
  return (
    <div className="card">
      <div className="card-strip">
        <span>Receive</span>
      </div>
      <div className={`card-well ${styles.well}`}>
        {addresses.map(({ title, text, address }) => (
          <section key={address} className={styles.entry}>
            <h3>{title}</h3>
            <p>{text}</p>
            <AddressBox address={address} label={`Copy ${title.toLowerCase()}`} />
          </section>
        ))}
      </div>
    </div>
  );
}
