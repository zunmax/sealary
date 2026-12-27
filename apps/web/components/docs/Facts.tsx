import styles from "./Guide.module.css";

type FactsProps = { head: string[]; rows: { key: string; cells: React.ReactNode[] }[] };

/** A table whose first column names each row; on small screens every row becomes a block. */
export function Facts({ head, rows }: FactsProps) {
  return (
    <table className={styles.facts}>
      <thead>
        <tr>
          {head.map((title) => (
            <th key={title} scope="col">
              {title}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map(({ key, cells }) => (
          <tr key={key}>
            <th scope="row">{cells[0]}</th>
            {cells.slice(1).map((cell, index) => (
              <td key={head[index + 1]} data-head={head.length > 2 ? head[index + 1] : undefined}>
                {cell}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
