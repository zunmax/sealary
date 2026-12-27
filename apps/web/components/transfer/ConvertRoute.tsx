import { TokenLogo } from "@/components/ui/TokenLogo";
import type { Coin } from "./CoinFace";
import styles from "./ConvertRoute.module.css";

type ConvertRouteProps = {
  stops: (Coin & { place: string })[];
  /** How many stops the money has reached. */
  reached: number;
};

/** The coins that money becomes on its way into the company, joined by a line. */
export function ConvertRoute({ stops, reached }: ConvertRouteProps) {
  return (
    <ol className={styles.route} aria-label="The way it goes">
      {stops.map(({ token, place, networkLogo }, index) => (
        <li
          key={`${token} ${place}`}
          className="swap"
          data-reached={index < reached || undefined}
          aria-current={index === reached - 1 ? "step" : undefined}
        >
          <span className={styles.coin}>
            <TokenLogo token={token} size={28} networkLogo={networkLogo} />
          </span>
          <b>{token}</b>
          <span>{place}</span>
        </li>
      ))}
    </ol>
  );
}
