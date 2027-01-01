import { personRef, type UnlockedApp } from "./app";

/** An amount as `cusdc` writes it, which leaves the decimals out of a whole one. */
const PRIVATE_AMOUNT = /-?[\d,]+(?:\.\d+)? cUSDC/g;

/** A Stellar address, whole or as `shortAddress` writes it. */
const ADDRESS = /\b[CG](?:[A-Z2-7]{55}|[A-Z2-7]{3}…[A-Z2-7]{4})\b/g;

/** Matches `name` as whole words, in the case it was saved in. In any case, someone called May would show as the reference in
"this may take a minute", which tells their name. */
const wordsOf = (name: string) =>
  new RegExp(
    `(?<![\\p{L}\\p{N}])${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\p{L}\\p{N}])`,
    "gu",
  );

/** Applies `edit` to every text inside a result. */
function mapTexts(value: unknown, edit: (text: string) => string): unknown {
  if (typeof value === "string") return edit(value);
  if (Array.isArray(value)) return value.map((item) => mapTexts(item, edit));
  if (value && typeof value === "object")
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [key, mapTexts(item, edit)]),
    );
  return value;
}

/** A tool's result or error without private amounts, with a reference in place of each name, and without addresses, which
show on Stellar who paid whom. Only the connected wallet's own address stays. */
export function hidePrivate<T>(
  value: T,
  { session, company }: Pick<UnlockedApp, "session" | "company">,
): T {
  /** A name that several people have stands for any of them. */
  const shownAs = new Map<string, string>();
  for (const id of company.roster) {
    const { name } = company.person(id);
    const others = shownAs.get(name);
    const reference = personRef(session.secrets, id);
    shownAs.set(name, others ? `${others} or ${reference}` : reference);
  }
  if (company.name) shownAs.set(company.name, "the company");
  /** Longer names first, so one that contains another is replaced whole. */
  const patterns = [...shownAs]
    .filter(([name]) => name.trim() !== "")
    .sort(([a], [b]) => b.length - a.length)
    .map(([name, shown]) => [wordsOf(name), shown] as const);
  return mapTexts(value, (text) =>
    patterns.reduce(
      (out, [pattern, shown]) => out.replace(pattern, shown),
      text
        .replace(PRIVATE_AMOUNT, "hidden")
        .replace(ADDRESS, (address) => (address === session.address ? address : "hidden address")),
    ),
  ) as T;
}
