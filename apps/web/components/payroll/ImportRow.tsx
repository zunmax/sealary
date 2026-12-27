import { WarningCircle } from "@phosphor-icons/react/ssr";
import { Icon } from "@/components/ui/Icon";
import { formatStroops } from "@/lib/format";
import { hasProblem, type CsvRow } from "@/lib/stellar/employee-csv";
import { Flag } from "./Flag";
import styles from "./EmployeeImport.module.css";

/** One employee found in the file, with the address that would get their salary and what has to be corrected. */
export function ImportRow({ row, index }: { row: CsvRow; index: number }) {
  const { name, salary, address } = row.problems;
  return (
    <li data-problem={hasProblem(row) || undefined}>
      <b>
        <Flag text={row.name || `Employee ${index + 1}`} why={name} />
      </b>
      <span className={`num ${styles.salary}`}>
        <Flag
          text={salary ? row.salary || "No salary" : formatStroops(row.info.salary)}
          why={salary}
        />
        {hasProblem(row) && <Icon icon={WarningCircle} size={16} />}
      </span>
      <span className={`num ${styles.address}`}>
        <Flag text={row.address || "No address"} why={address} />
      </span>
      {row.isKnownName && (
        <span className={styles.known}>This name is on the payroll with another address.</span>
      )}
    </li>
  );
}
