import type { PersonInfo } from "@sealary/sdk";
import type { Company } from "./company";
import { checkDetails, payAddressError } from "./person-check";

const COLUMNS = ["name", "role", "salary", "address"] as const;
const REQUIRED = ["name", "salary", "address"] as const;

/** A file to fill in. The examples have no real address, so a row that is left in by mistake is refused and nobody is paid. */
export const CSV_TEMPLATE = [
  COLUMNS,
  ["Maya Lin", "Designer", "1500", "Paste the address of this employee's Stellar wallet"],
  ["Omar Reyes", "Engineer", "1500.25", "It starts with G"],
] as const;

type CsvField = (typeof REQUIRED)[number];

/** One employee as the file writes them, with what to correct in each field; a row with no problems can be added. */
export type CsvRow = {
  name: string;
  salary: string;
  address: string;
  info: PersonInfo;
  problems: Partial<Record<CsvField, string>>;
  /** Whether someone with this name is on the payroll already, with another address. */
  isKnownName: boolean;
};

export type CsvResult = {
  rows: CsvRow[];
  /** What to correct in the file as a whole, such as a missing column. */
  problem: string | null;
};

export const hasProblem = (row: CsvRow) => Object.keys(row.problems).length > 0;

/** Splits CSV text into rows of fields; a quoted field may hold the delimiter, line breaks and doubled quotes. */
function parseRows(text: string, delimiter: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let isQuoted = false;
  for (let i = 0; i < text.length; i++) {
    const char = text.charAt(i);
    if (isQuoted) {
      if (char !== '"') field += char;
      else if (text[i + 1] === '"') {
        field += char;
        i++;
      } else isQuoted = false;
    } else if (char === '"') isQuoted = true;
    else if (char === delimiter || char === "\n") {
      row.push(field);
      field = "";
      if (char === "\n") {
        rows.push(row);
        row = [];
      }
    } else if (char !== "\r") field += char;
  }
  return [...rows, [...row, field]];
}

/** Reads employees from a CSV file whose first row names its columns, in any order; a role may be missing. */
export function readEmployees(text: string, company: Company): CsvResult {
  const source = text.replace(/^\uFEFF/, "");
  const [headings = ""] = source.split("\n", 1);
  /** Excel separates with semicolons where the comma is the decimal sign. */
  const hasSemicolons = headings.includes(";") && !headings.includes(",");
  const salaryText = (text: string) =>
    hasSemicolons ? text.replace(/^(\d+),(\d{1,2})$/, "$1.$2") : text;
  const [columnNames = [], ...rows] = parseRows(source, hasSemicolons ? ";" : ",");
  const names = columnNames.map((heading) => heading.trim().toLowerCase());
  const place = Object.fromEntries(
    COLUMNS.map((column) => [column, names.indexOf(column)]),
  ) as Record<(typeof COLUMNS)[number], number>;
  const missing = REQUIRED.filter((column) => place[column] < 0);
  if (missing.length > 0)
    return { rows: [], problem: `The first row has no column named ${missing.join(" or ")}.` };

  const read: CsvRow[] = [];
  const seen = new Set<string>();
  const knownNames = new Set(Object.values(company.people).map((info) => info.name.toLowerCase()));
  for (const row of rows) {
    if (row.every((field) => field.trim() === "")) continue;
    const field = (column: (typeof COLUMNS)[number]) => row[place[column]]?.trim() ?? "";
    const [name, salary, address] = [field("name"), field("salary"), field("address")];
    const { errors, info } = checkDetails({
      name,
      role: field("role"),
      salary: salaryText(salary),
      account: "",
    });
    const problems: CsvRow["problems"] = { ...errors };
    const addressError = seen.has(address)
      ? "This address is in the file twice."
      : payAddressError(address, company);
    if (addressError) problems.address = addressError;
    seen.add(address);
    const isKnownName = knownNames.has(info.name.toLowerCase());
    read.push({ name, salary, address, info, problems, isKnownName });
  }
  return {
    rows: read,
    problem: read.length === 0 ? "The file lists no employees under its first row." : null,
  };
}
