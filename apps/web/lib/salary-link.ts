import { openReadingKeyText, type PassedKey } from "@sealary/sdk";

/** Comes after the # of the address, which browsers never send to a server. */
const KEY_NAME = "salary-key=";

/** The link that shows one employee their salaries; `key` is the text of the company's reading key for them. */
export const salaryLink = (origin: string, key: string): string =>
  `${origin}/employee/wallet#${KEY_NAME}${key}`;

export const hasSalaryKey = (hash: string): boolean => hash.includes(KEY_NAME);

/** The reading key in a salary link, or in the part of one that holds it; `null` when there is none. */
export function keyInLink(text: string): PassedKey | null {
  const [before = "", key = before] = text.trim().split(KEY_NAME);
  return openReadingKeyText(key);
}
