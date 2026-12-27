/** The events of `contracts/token` that the token's SDK does not know, rewritten as its `spender_transfer` event. Where one
names no address, because nobody should learn it, the token's own address stands for it. */

/** The event of the token library that they are rewritten as. */
export const SPENDER_TRANSFER_EVENT = "spender_transfer";

/** A salary that was paid, one that some person claimed, or one that went back to the company. */
export type SalaryNoteKind = "salary" | "claim" | "return";

/** The addresses of a `spender_transfer` event, in the order of its topics. */
type People<T> = { spender: T; from: T; to: T };

/** What an event holds: the addresses in its topics, and in its data the fields with their lengths in bytes, in the order
the contract writes them. */
type Layout = {
  kind: SalaryNoteKind;
  topics: number;
  people: <T>(topics: T[], token: T) => Partial<People<T>>;
  fields: readonly (readonly [string, number])[];
};

const SEALED = [
  ["r_e_point", 64],
  ["v_tilde", 32],
  ["sigma_a_new", 32],
] as const;

/** The commitment to an amount that came in, both halves in fields of the payer's auditor, which such an event has no use for. */
const COMMITMENT = [
  ["v_tilde_aud_s", 32],
  ["a_tilde_aud_s", 32],
] as const;

const LAYOUTS: Record<string, Layout> = {
  salary: {
    kind: "salary",
    topics: 2,
    people: ([spender, from], token) => ({ spender, from, to: token }),
    fields: [
      ...SEALED,
      ["v_tilde_aud_s", 32],
      ["a_tilde_aud_s", 32],
      ["r_tilde_aud_s", 32],
      ["note", 32],
      ["leaf", 32],
      ["index", 4],
    ],
  },
  salary_claimed: {
    kind: "claim",
    topics: 1,
    people: ([to], token) => ({ spender: token, from: token, to }),
    fields: [["spent", 32], ...COMMITMENT, ...SEALED, ["note", 32]],
  },
  salary_taken_back: {
    kind: "return",
    topics: 2,
    people: ([company, person], token) => ({ spender: token, from: person, to: company }),
    fields: [["index", 4], ...COMMITMENT, ...SEALED, ["note", 32]],
  },
};

/** The names of these events, each with how many addresses follow it in its topics. */
export const SALARY_EVENTS: Record<string, number> = Object.fromEntries(
  Object.entries(LAYOUTS).map(([name, { topics }]) => [name, topics]),
);

/** The library's fields for a recipient's auditor. These events leave that auditor out, so the note travels in them, half in
each. Such a small number is no ciphertext, and the second one also holds the kind of the event above its half. */
const NOTE_FIELDS = ["v_tilde_aud_r", "r_tilde_aud_r"] as const;
const HALF = 16;
const HALF_BITS = 128n;
const KINDS: SalaryNoteKind[] = ["salary", "claim", "return"];

/** The value of these events: everything but their topics, packed in one field. */
export type SalaryEventValue = { data: Uint8Array };

/** The event `name` as a `spender_transfer` event: its topics after the name, and its fields by name. `topics` are those
after the name of the event, and `token` is the token's address in the same form. */
export function spenderTransfer<T>(
  name: string,
  topics: T[],
  token: T,
  { data }: SalaryEventValue,
): { topics: T[]; fields: Record<string, Uint8Array> } {
  const layout = LAYOUTS[name];
  const { spender, from, to } = layout?.people(topics, token) ?? {};
  if (!layout || !spender || !from || !to)
    throw new Error(`"${name}" is not an event of a salary.`);
  /** Only a payment has this number for the payer's auditor. */
  const fields: Record<string, Uint8Array> = { r_tilde_aud_s: new Uint8Array(32) };
  let at = 0;
  for (const [field, length] of layout.fields) {
    fields[field] = data.subarray(at, at + length);
    at += length;
  }
  if (at !== data.length) throw new Error("The event of a salary has an unknown length.");
  const { note = new Uint8Array(), ...rest } = fields;
  const [first, second] = [new Uint8Array(32), new Uint8Array(32)];
  first.set(note.subarray(0, HALF), HALF);
  second.set(note.subarray(HALF), HALF);
  second[HALF - 1] = KINDS.indexOf(layout.kind) + 1;
  return {
    topics: [spender, from, to],
    fields: { ...rest, [NOTE_FIELDS[0]]: first, [NOTE_FIELDS[1]]: second },
  };
}

/** Which of these events a `spender_transfer` stands for, and its note; `null` for one of the library itself. */
export function salaryNote({
  vAudR,
  rAudR,
}: {
  vAudR: bigint;
  rAudR: bigint;
}): { kind: SalaryNoteKind; note: Uint8Array } | null {
  const kind = KINDS[Number(rAudR >> HALF_BITS) - 1];
  if (vAudR >> HALF_BITS !== 0n || !kind) return null;
  const hex = [vAudR, rAudR & ((1n << HALF_BITS) - 1n)].map((half) =>
    half.toString(16).padStart(2 * HALF, "0"),
  );
  return {
    kind,
    note: Uint8Array.from(hex.join("").match(/../g) ?? [], (pair) => parseInt(pair, 16)),
  };
}
