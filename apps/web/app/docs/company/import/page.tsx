import { DocPage } from "@/components/docs/DocPage";
import { Callout } from "@/components/docs/Callout";
import { CodeBlock } from "@/components/docs/CodeBlock";
import { Facts } from "@/components/docs/Facts";
import { Shot } from "@/components/docs/Shot";
import importCsv from "@/components/docs/shots/import-csv.webp";
import { docMetadata } from "@/lib/docs/pages";

export const metadata = docMetadata("/docs/company/import");

/** Nobody has the keys of these two wallets, so a copied row can never be paid. */
const CSV = `name,role,salary,address
Omar Reyes,Engineer,150,GBUNDD2BRSUJOFNSWRD7LFRIDXBOVZKDH42JBMMVPQOPBMVEDVQABYAL
Maya Lin,Designer,120,GAF7GLQOBUWHPXKVKCWWQD5JZFS4EI7MJDIMFBVHIWB6KPCXRZKDLAXV`;

export default function ImportPage() {
  return (
    <DocPage
      href="/docs/company/import"
      sections={{
        file: (
          <>
            <p>
              On the Employees page, select the download button beside the import button to get a
              template. Replace its two examples with your own people, one row for each employee,
              and keep the first row. A file saved by Excel works too.
            </p>
            <CodeBlock title="employees.csv" language="text">
              {CSV}
            </CodeBlock>
            <Facts
              head={["Column", "What to write"]}
              rows={[
                { key: "name", cells: [<code key="c">name</code>, "The employee's name."] },
                {
                  key: "role",
                  cells: [
                    <code key="c">role</code>,
                    "Their role. It can be empty, or you can leave the column out.",
                  ],
                },
                {
                  key: "salary",
                  cells: [
                    <code key="c">salary</code>,
                    "The monthly salary in cUSDC, such as 1500 or 1500.25.",
                  ],
                },
                {
                  key: "address",
                  cells: [
                    <code key="c">address</code>,
                    "The address of the employee's Stellar wallet. It starts with G.",
                  ],
                },
              ]}
            />
          </>
        ),
        import: (
          <>
            <p>
              On the Employees page, select the import button beside the plus button. Choose the
              file, or drop it in the box. Check the list, then select <b>Add to payroll</b>, which
              shows how many employees it adds.
            </p>
            <Shot image={importCsv} alt="The import dialog over the list on the Employees page" />
            <Callout>
              You can import and pay people who have never signed in to Sealary. Their salaries wait
              for them.
            </Callout>
          </>
        ),
        problems: (
          <>
            <p>
              Sealary marks each value to fix in red, such as a salary written as 1500,25. Point at
              it, or tap it, to see what is wrong. A problem with an address shows on the
              employee&apos;s name.
            </p>
            <p>
              Nobody is added until the whole file is right. Correct the file, then select{" "}
              <b>Choose another</b> and choose it again.
            </p>
          </>
        ),
      }}
    />
  );
}
