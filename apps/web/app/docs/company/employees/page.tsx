import Link from "next/link";
import { DocPage } from "@/components/docs/DocPage";
import { Callout } from "@/components/docs/Callout";
import { Facts } from "@/components/docs/Facts";
import { Shot } from "@/components/docs/Shot";
import { Step } from "@/components/docs/Step";
import { Steps } from "@/components/docs/Steps";
import createCompany from "@/components/docs/shots/create-company.webp";
import employees from "@/components/docs/shots/employees.webp";
import { docMetadata } from "@/lib/docs/pages";

export const metadata = docMetadata("/docs/company/employees");

export default function EmployeesPage() {
  return (
    <DocPage
      href="/docs/company/employees"
      sections={{
        create: (
          <>
            <p>
              You do this once. Open <b>Employees</b>, enter your company&apos;s name and select{" "}
              <b>Create payroll</b>. Sealary creates a payroll contract that belongs to your
              company, and pays the network fee from your gas balance. The name is stored encrypted.
            </p>
            <Shot
              image={createCompany}
              alt="The form that creates the payroll of Northwind Studio"
            />
          </>
        ),
        add: (
          <>
            <Steps>
              <Step title="Ask for their wallet address">
                <p>
                  Ask the employee for the normal address of their Stellar wallet, which starts with
                  G. That is all you need from them, once. To see and use their salary, they follow{" "}
                  <Link href="/docs/employee/set-up">Set up your pay</Link> whenever they like.
                </p>
              </Step>
              <Step title="Enter their details">
                <p>
                  Select the plus button. Enter the name, the role, the address and the monthly
                  salary. You can also pay them before they have ever signed in.
                </p>
              </Step>
              <Step title="Add them to the payroll">
                <p>
                  Select <b>Add to payroll</b>. Names, roles and salaries are stored encrypted, so
                  only you and your accountants can read them.
                </p>
              </Step>
            </Steps>
            <Callout tone="warning">
              Check the address with the employee in a second way, such as a call. If the address
              belongs to somebody else, that person can take the money.
            </Callout>
            <p>
              The field for a private address is only for{" "}
              <Link href="/docs/agents/budget">payments that an agent makes by itself</Link>. Leave
              it empty otherwise. Your company cannot see the Sealary account of an employee unless
              they tell you its address.
            </p>
          </>
        ),
        salaries: (
          <>
            <p>
              Your payroll contract adds each salary to one list that all companies share. A lock
              made from the address that you entered makes sure that only this employee can take it.
              The address itself does not show on Stellar.
            </p>
            <p>
              When the employee takes a salary, they prove that one in the list is theirs without
              showing which one. So nobody can see which salary reached whom, not even you.{" "}
              <Link href="/docs/how-it-works">How Sealary works</Link> shows this in a picture.
            </p>
            <p>
              The employee does nothing on a payday. Their salaries wait until they come back,
              however many there are.
            </p>
          </>
        ),
        status: (
          <>
            <Shot image={employees} alt="The list of employees with the status of each one" />
            <Facts
              head={["Status", "What it means"]}
              rows={[
                {
                  key: "notJoined",
                  cells: [
                    "Saving their key",
                    "Your browser is leaving a locked key for this employee with Sealary. If this stays for more than a few minutes, Sealary's relayer may be down. You can still pay them, and send them their salary link.",
                  ],
                },
                {
                  key: "left",
                  cells: [
                    "Not signed in yet",
                    "The employee has not signed in to Sealary with this wallet, and their key waits for them. You can pay them all the same, and they need nothing more from you.",
                  ],
                },
                {
                  key: "due",
                  cells: [
                    "Sending their key",
                    "The employee has signed in and can see what you paid them so far. Your browser is sending them your own key for later salaries.",
                  ],
                },
                {
                  key: "sent",
                  cells: [
                    "Can open their pay soon",
                    "The relayer has your own key for them, which it cannot read, and passes it on within minutes. With many employees at once, it takes about 10 minutes for every 8 of them.",
                  ],
                },
                {
                  key: "passed",
                  cells: ["Can open their pay", "The employee has your own key."],
                },
              ]}
            />
            <p>
              An employee needs a key to see what you pay them. Before you pay someone who has never
              signed in, your browser leaves one with Sealary&apos;s relayer, locked with their
              address.
            </p>
            <p>
              When they sign in, the relayer passes it on, so they see their salary even if you
              never open Sealary again.
            </p>
            <p>
              The next time you have Sealary open, your browser also sends them a second key, sealed
              so that the relayer cannot read it. Every later run uses that one. No key can take
              money.
            </p>
            <Callout>
              The relayer is not told names, addresses or amounts. Someone who controls it could
              still try an address, and see what you paid that person before they had your own key.
            </Callout>
          </>
        ),
        links: (
          <>
            <p>
              A salary link shows an employee what you paid them. They need it only when their
              salary does not show up. Under the list of employees, find them in <b>Salary links</b>
              , select <b>Copy link</b> and send it only to them.
            </p>
            <p>
              The link holds the key that opens what you pay this one person. It stays the same, so
              you can also save the links now and have them when Sealary cannot be reached.
            </p>
            <Callout tone="warning">
              Whoever has a link can see what you pay that employee. They cannot take the money,
              because that needs the employee&apos;s wallet.
            </Callout>
          </>
        ),
        unclaimed: (
          <>
            <p>
              Some employees may never sign in. A year after you paid such a salary,{" "}
              <b>Payroll runs</b> shows it under <b>Unclaimed salaries</b>. Select <b>Take back</b>{" "}
              to return the money to your private balance.
            </p>
            <p>
              Everyone can then see which wallet it was meant for, but not how much. You cannot take
              back a salary from someone who has signed in.
            </p>
          </>
        ),
      }}
    />
  );
}
