"use client";

import { UsersThree } from "@phosphor-icons/react/ssr";
import { readingKeyText } from "@sealary/sdk";
import { CopyButton } from "@/components/ui/CopyButton";
import { ListFrame } from "@/components/ui/ListFrame";
import { everPaid } from "@/lib/employees";
import { shortAddress } from "@/lib/format";
import { salaryLink } from "@/lib/salary-link";
import { useReadyCompany } from "@/lib/stellar/company";
import { useReadySession } from "@/lib/stellar/session";
import styles from "./SalaryLinks.module.css";

/** A link for each employee that shows them their salaries, for when the relayer cannot pass their key on. Someone who left
the payroll keeps theirs until their key is passed on. */
export function SalaryLinks() {
  const { secrets, activity } = useReadySession();
  const { roster, people, person, keyState } = useReadyCompany();
  const isWaitingForKey = (id: string) => ![undefined, "passed"].includes(keyState(id));
  const rows = [
    ...roster.map((id) => ({ id, name: person(id).name, role: person(id).role })),
    ...[...everPaid(activity)]
      .filter((id) => !people[id] && isWaitingForKey(id))
      .map((id) => ({ id, name: shortAddress(id), role: "No longer on the payroll" })),
  ];
  return (
    <section className="card" aria-label="Salary links">
      <div className="card-strip">Salary links</div>
      <div className={`card-well ${styles.links}`}>
        <div className={styles.about}>
          <p>
            A salary link shows an employee what you paid them. They normally do not need it. If
            their salary does not show up, copy their link and send it only to them.
          </p>
          <p>
            Anyone who has the link can see what you pay this employee, but only the employee&apos;s
            own wallet can take the money. A link never changes, so you can also save it now.
          </p>
        </div>
        <ListFrame
          rows={5.5}
          count={rows.length}
          emptyIcon={UsersThree}
          emptyText="No employees yet"
          label="Salary links of your employees"
        >
          {rows.map(({ id, name, role }) => {
            const key = readingKeyText(secrets.root, secrets.address, id);
            return (
              <li key={id} className={styles.row}>
                <span className={styles.who}>
                  <b>{name}</b>
                  <span>{role}</span>
                </span>
                <CopyButton
                  className="btn btn-sm"
                  text={salaryLink(window.location.origin, key)}
                  label={`Copy the salary link of ${name}`}
                >
                  Copy link
                </CopyButton>
              </li>
            );
          })}
        </ListFrame>
      </div>
    </section>
  );
}
