"use client";

import { UsersThree } from "@phosphor-icons/react/ssr";
import { readingKeyText } from "@sealary/sdk";
import { CopyButton } from "@/components/ui/CopyButton";
import { ListFrame } from "@/components/ui/ListFrame";
import { salaryLink } from "@/lib/salary-link";
import { useReadyCompany } from "@/lib/stellar/company";
import { useReadySession } from "@/lib/stellar/session";
import styles from "./SalaryLinks.module.css";

/** A link for each employee that shows them their salaries, for when the relayer cannot pass their key on. */
export function SalaryLinks() {
  const { secrets } = useReadySession();
  const { roster, person } = useReadyCompany();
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
          count={roster.length}
          emptyIcon={UsersThree}
          emptyText="No employees yet"
          label="Salary links of your employees"
        >
          {roster.map((id) => {
            const { name, role } = person(id);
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
