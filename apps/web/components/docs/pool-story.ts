/** The example that the picture in "How Sealary works" tells: two companies pay six people, and then one of them, A2, takes
their salary out of the pool. */

export type Company = "A" | "B";

type Person = {
  name: string;
  company: Company;
  salary: string;
  /** The place of their salary in the pool. A company pays in a mixed order, because a fixed one would show who is who. */
  slot: number;
};

export const PEOPLE: Person[] = [
  { name: "A1", company: "A", salary: "3,000", slot: 1 },
  { name: "A2", company: "A", salary: "2,000", slot: 2 },
  { name: "A3", company: "A", salary: "4,000", slot: 0 },
  { name: "B1", company: "B", salary: "2,500", slot: 5 },
  { name: "B2", company: "B", salary: "2,000", slot: 3 },
  { name: "B3", company: "B", salary: "3,500", slot: 4 },
];

/** Who takes their salary out. */
export const TAKER = "A2";

/** What a stranger sees instead of a company's name and of the taker's name: the address of a contract. */
export const CONTRACTS: Record<Company, string> = { A: "CDK4…7QXA", B: "CB9M…2LTF" };
export const TAKER_ACCOUNT = "CAV3…";

export const VIEWS = ["What happens", "What everyone sees"] as const;
export type View = (typeof VIEWS)[number];

export type StageId = "pay" | "prove" | "relay" | "receive";
type Stage = { id: StageId; label: string; captions: Record<View, string> };

export const STAGES: [Stage, ...Stage[]] = [
  {
    id: "pay",
    label: "Pay",
    captions: {
      "What happens":
        "Each company pays its three people. Every salary is locked to one person, and all six go into the same pool.",
      "What everyone sees":
        "Two payroll contracts paid three salaries each. Who they are for and how much they are stays hidden.",
    },
  },
  {
    id: "prove",
    label: "Prove",
    captions: {
      "What happens":
        "A2 wants their salary. Their browser makes a proof that says “one of these salaries is mine”, and hands it to the relayer.",
      "What everyone sees":
        "Nothing. The proof is made in A2's browser, and only the relayer gets it.",
    },
  },
  {
    id: "relay",
    label: "Relay",
    captions: {
      "What happens":
        "The relayer sends the proof to the pool and pays the network fee, so A2's wallet does not show up in it.",
      "What everyone sees":
        "The relayer sent a correct proof. It does not say which of the six salaries it is about.",
    },
  },
  {
    id: "receive",
    label: "Receive",
    captions: {
      "What happens":
        "The pool checks the proof and moves the 2,000 to A2's private account. A2 gets the full salary.",
      "What everyone sees":
        "Some account took one of the six. Which one, from which company, how much and whose account it is stays hidden.",
    },
  },
];
