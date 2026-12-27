import {
  Browser,
  CalendarBlank,
  Coins,
  Eye,
  Key,
  LockSimple,
  PenNib,
  Receipt,
  ShieldCheck,
  User,
  UsersThree,
  Wallet,
  Prohibit,
  BookOpen,
} from "@phosphor-icons/react/ssr";
import type { FlowEdge, FlowNode } from "./flow-layout";

type Flow = {
  title: string;
  text: string;
  label: string;
  width: number;
  height: number;
  nodes: FlowNode[];
  edges: FlowEdge[];
};

/** Card diagrams share one canvas size so their text renders at the same scale. */
const W = 440;
const H = 220;
const pill = (
  id: string,
  x: number,
  y: number,
  label: string,
  icon: FlowNode["icon"],
): FlowNode => ({ id, x, y, w: 124, h: 30, label, icon });
const hub = (id: string, label: string, icon: FlowNode["icon"]): FlowNode => ({
  id,
  x: W / 2,
  y: 100,
  w: 56,
  h: 56,
  label,
  icon,
  isHub: true,
});

/** The "How it runs" cards: one part of a payroll run each. */
export const RUN_FLOWS: Flow[] = [
  {
    title: "The contract checks every payment",
    text: "It pays only the people in a run, once each, now or on the payday you choose.",
    label:
      "The run list, the payday and the total of the run feed the payroll contract, which pays three employees.",
    width: W,
    height: H,
    nodes: [
      pill("list", 72, 50, "Run list", UsersThree),
      pill("payday", 72, 100, "Payday", CalendarBlank),
      pill("total", 72, 150, "Total", LockSimple),
      hub("contract", "Payroll contract", ShieldCheck),
      pill("a", 368, 50, "Employee", User),
      pill("b", 368, 100, "Employee", User),
      pill("c", 368, 150, "Employee", User),
    ],
    edges: [
      { from: "list", to: "contract", at: 0 },
      { from: "payday", to: "contract", at: 0.15 },
      { from: "total", to: "contract", at: 0.3 },
      { from: "contract", to: "a", at: 1.3 },
      { from: "contract", to: "b", at: 1.45 },
      { from: "contract", to: "c", at: 1.6 },
    ],
  },
  {
    title: "Proofs built in your browser",
    text: "The proof shows Stellar that a transfer adds up. The amount itself is only sent encrypted.",
    label:
      "The amount and your keys go into your browser, which sends Stellar an encrypted amount and a proof.",
    width: W,
    height: H,
    nodes: [
      pill("amount", 72, 75, "Amount", Coins),
      pill("keys", 72, 125, "Your keys", Key),
      hub("browser", "Your browser", Browser),
      pill("cipher", 368, 75, "Encrypted", LockSimple),
      pill("proof", 368, 125, "Proof", ShieldCheck),
    ],
    edges: [
      { from: "amount", to: "browser", at: 0 },
      { from: "keys", to: "browser", at: 0.2 },
      { from: "browser", to: "cipher", at: 1.3 },
      { from: "browser", to: "proof", at: 1.45 },
    ],
  },
  {
    title: "No approval per payment",
    text: "Your account signs in your browser, up to 25 payments at a time. Your wallet asks only when gas runs low.",
    label: "Your Sealary account signs once, and the signature pays three employees.",
    width: W,
    height: H,
    nodes: [
      pill("account", 72, 100, "Your account", Wallet),
      hub("sign", "One signature", PenNib),
      pill("p1", 368, 50, "Payment", Receipt),
      pill("p2", 368, 100, "Payment", Receipt),
      pill("p3", 368, 150, "Payment", Receipt),
    ],
    edges: [
      { from: "account", to: "sign", at: 0 },
      { from: "sign", to: "p1", at: 1.1 },
      { from: "sign", to: "p2", at: 1.1 },
      { from: "sign", to: "p3", at: 1.1 },
    ],
  },
  {
    title: "Accountants read, never move",
    text: "Their key only reads your ledger, and you can revoke it. Moving money needs your signature.",
    label:
      "Your ledger is shared through an access key: the accountant can read amounts but cannot move money.",
    width: W,
    height: H,
    nodes: [
      pill("ledger", 72, 100, "Your ledger", BookOpen),
      hub("key", "Access key", Key),
      pill("read", 368, 75, "Reads amounts", Eye),
      pill("move", 368, 125, "Moves nothing", Prohibit),
    ],
    edges: [
      { from: "ledger", to: "key", at: 0 },
      { from: "key", to: "read", at: 1.1 },
      { from: "key", to: "move", at: 1.1, isStriped: true },
    ],
  },
];
