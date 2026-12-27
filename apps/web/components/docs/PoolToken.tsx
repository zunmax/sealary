import type { Icon as PhosphorIcon } from "@phosphor-icons/react";
import { Icon } from "@/components/ui/Icon";
import type { Company } from "./pool-story";
import styles from "./SalaryPool.module.css";

type PoolTokenProps = {
  icon: PhosphorIcon;
  text: string;
  width: number;
  height: number;
  /** The company that paid it; without one, nobody can tell. */
  company?: Company;
  isProof?: boolean;
};

const ICON_SIZE = 14;

/** What moves in the picture of the pool, a salary or a proof, drawn around the point 0, 0. */
export function PoolToken({ icon, text, width, height, company, isProof }: PoolTokenProps) {
  return (
    <g className={styles.token} data-company={company} data-proof={isProof}>
      <rect x={-width / 2} y={-height / 2} width={width} height={height} rx={height / 3} />
      <g transform={`translate(${9 - width / 2} ${-ICON_SIZE / 2})`}>
        <Icon icon={icon} size={ICON_SIZE} />
      </g>
      <text x={9} textAnchor="middle">
        {text}
      </text>
    </g>
  );
}
