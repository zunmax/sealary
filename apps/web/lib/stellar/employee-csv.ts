import type { PersonInfo } from "@sealary/sdk";
import type { Company } from "./company";
import { checkDetails, comparableName, payAddressError } from "./person-check";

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

/** Numbers that are a thousand times more to a reader who takes their sign for a thousands separator than to one who takes
it for the decimal sign. */
const DOT_GROUP = /^[1-9]\d{0,2}\.\d{3}$/;
const DOT_OR_COMMA_GROUP = /^[1-9]\d{0,2}[.,]\d{3}$/;

/** What to correct in a salary that can mean two amounts, such as "1.500". */
function twoMeanings(salary: string): string {
  const whole = salary.replace(/[.,]/, "");
  const decimal = Number(salary.replace(",", "."));
  return `This can mean ${whole} or ${decimal}. Write it without a thousands separator, such as ${whole}.`;
}

/** Reads employees from a CSV file whose first row names its columns, in any order; a role may be missing. */
export function readEmployees(file: ArrayBuffer, company: Company): CsvResult {
  let source: string;
  try {
    source = new TextDecoder("utf-8", { fatal: true }).decode(file);
  } catch {
    return {
      rows: [],
      problem:
        "The letters in this file cannot be read. Save it as CSV UTF-8 in your spreadsheet program, then choose it again.",
    };
  }
  const [headings = ""] = source.split("\n", 1);
  /** Excel separates with semicolons where the comma is the decimal sign. */
  const hasSemicolons = headings.includes(";") && !headings.includes(",");
  const ambiguous = hasSemicolons ? DOT_OR_COMMA_GROUP : DOT_GROUP;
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
  const knownNames = new Set(
    Object.values(company.people).map((info) => comparableName(info.name)),
  );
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
    if (ambiguous.test(salary)) problems.salary = twoMeanings(salary);
    const addressError =
      payAddressError(address, company) ??
      (seen.has(address) ? "This address is in the file twice." : undefined);
    if (addressError) problems.address = addressError;
    seen.add(address);
    const isKnownName = knownNames.has(comparableName(info.name));
    read.push({ name, salary, address, info, problems, isKnownName });
  }
  return {
    rows: read,
    problem: read.length === 0 ? "The file lists no employees under its first row." : null,
  };
}
