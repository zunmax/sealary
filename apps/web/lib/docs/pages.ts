import type { Metadata } from "next";
import type { Icon } from "@phosphor-icons/react";
import {
  ArrowsLeftRight,
  BookOpen,
  BracketsCurly,
  Browser,
  Buildings,
  CalendarCheck,
  ChatCircleDots,
  CloudArrowUp,
  Code,
  Coins,
  Cube,
  Eye,
  FileCsv,
  FlowArrow,
  GasPump,
  HandCoins,
  House,
  Lightbulb,
  LockSimple,
  Package,
  PaperPlaneTilt,
  PlugsConnected,
  Question,
  Receipt,
  Robot,
  RocketLaunch,
  SealCheck,
  Terminal,
  User,
  UserPlus,
  UsersThree,
  Wallet,
  WarningCircle,
  Wrench,
} from "@phosphor-icons/react/ssr";

type DocEntry = {
  /** Its name in the side menu. */
  label: string;
  title: string;
  lede: string;
  icon: Icon;
  /** The heading of each section by its id, in the order they appear. */
  sections: Record<string, string>;
};

/** Every page of the docs. The side menu, the outline of a page, the search and llms.txt all read from here. */
const PAGES = {
  "/docs": {
    label: "Home",
    title: "Sealary docs",
    lede: "Pay your team in USDC on Stellar, get paid privately, or build on Sealary. Everyone sees that a payment happened, and only the right people see how much.",
    icon: House,
    sections: {},
  },
  "/docs/what-is-sealary": {
    label: "What is Sealary?",
    title: "What is Sealary?",
    lede: "Payroll on a public network that does not publish anyone's salary",
    icon: Lightbulb,
    sections: { how: "In short", roles: "Who uses it", words: "Words you will see" },
  },
  "/docs/how-it-works": {
    label: "How it works",
    title: "How Sealary works",
    lede: "Follow six salaries from two companies into one pool, and one of them out again",
    icon: FlowArrow,
    sections: {
      pool: "One pool for all companies",
      steps: "Step by step",
      relayer: "Why there is a relayer",
      see: "What everyone can see",
      hide: "What makes a salary easier to guess",
    },
  },
  "/docs/real-run": {
    label: "A real run",
    title: "A real run, step by step",
    lede: "One payroll recorded on Stellar testnet, which you can open and check yourself",
    icon: Receipt,
    sections: {
      accounts: "The accounts",
      steps: "What happened, step by step",
      refused: "What Sealary refused",
      checks: "What the script checked",
    },
  },
  "/docs/wallet": {
    label: "Connect a wallet",
    title: "Connect a wallet",
    lede: "Prepare a Stellar wallet and understand what it signs",
    icon: Wallet,
    sections: {
      choose: "Choose a wallet",
      connect: "Connect it",
      signIn: "Sign in",
      trouble: "When it does not connect",
    },
  },
  "/docs/privacy": {
    label: "Privacy and limits",
    title: "Privacy and limits",
    lede: "What Stellar shows, what stays private and what Sealary cannot do yet",
    icon: Eye,
    sections: {
      see: "Who can see what",
      keys: "Your keys",
      limits: "Before you rely on it",
      not: "What Sealary does not do",
    },
  },
  "/docs/faq": {
    label: "FAQ",
    title: "Frequently asked questions",
    lede: "Short answers about money, privacy, payroll and agents",
    icon: Question,
    sections: { money: "Money", privacy: "Privacy", payroll: "Payroll", agents: "AI agents" },
  },

  "/docs/company/set-up": {
    label: "Set up your company",
    title: "Set up your company",
    lede: "Create the private account that your company pays from",
    icon: Buildings,
    sections: { before: "Before you start", account: "Create the account", next: "Next steps" },
  },
  "/docs/company/money": {
    label: "Add money",
    title: "Add money",
    lede: "Turn USDC into the private cUSDC that pays your salaries",
    icon: HandCoins,
    sections: {
      convert: "Convert USDC to cUSDC",
      cost: "What it costs",
      bridge: "Convert USDC from another network",
      withdraw: "Take money out",
    },
  },
  "/docs/company/employees": {
    label: "Add employees",
    title: "Add employees",
    lede: "Create your payroll and add the people you pay",
    icon: UserPlus,
    sections: {
      create: "Create your payroll",
      add: "Add an employee",
      salaries: "Where salaries go",
      status: "Check who can see their pay",
      links: "Salary links",
      unclaimed: "When nobody claims a salary",
    },
  },
  "/docs/company/import": {
    label: "Import from a file",
    title: "Import employees from a file",
    lede: "Add many employees at once from a CSV file",
    icon: FileCsv,
    sections: { file: "Prepare the file", import: "Import it", problems: "When a row is wrong" },
  },
  "/docs/company/pay": {
    label: "Pay now",
    title: "Pay your team now",
    lede: "Pay everyone their salary with one click",
    icon: PaperPlaneTilt,
    sections: {
      how: "How a run works",
      steps: "Pay everyone",
      trouble: "When you cannot pay",
    },
  },
  "/docs/company/payday": {
    label: "Pay on a payday",
    title: "Pay on a payday",
    lede: "Prepare the salaries now, and have them paid later with Sealary closed",
    icon: CalendarCheck,
    sections: {
      schedule: "Schedule a run",
      change: "Cancel it",
      trouble: "When a payment did not go out",
    },
  },
  "/docs/company/gas": {
    label: "Gas",
    title: "Gas for network fees",
    lede: "Pay your company's Stellar fees without approving each one",
    icon: GasPump,
    sections: { why: "Why there is gas", deposit: "Add gas", withdraw: "Take it out" },
  },
  "/docs/company/ledger": {
    label: "Share your ledger",
    title: "Share your ledger",
    lede: "Let an accountant read every amount, without being able to move any money",
    icon: BookOpen,
    sections: {
      ledger: "Your ledger",
      share: "Give an accountant access",
      revoke: "Take access back",
      employees: "Employees can share too",
    },
  },

  "/docs/employee/set-up": {
    label: "Set up your pay",
    title: "Set up your pay",
    lede: "Send your employer your wallet address once. You can be paid before you ever open Sealary.",
    icon: User,
    sections: {
      address: "Send your address",
      signIn: "Sign in when you want your pay",
      after: "What happens on payday",
    },
  },
  "/docs/employee/salary": {
    label: "Use your salary",
    title: "Use your salary",
    lede: "Add what arrived to your account, send it privately or take it out as USDC",
    icon: HandCoins,
    sections: {
      arrived: "Add your salaries",
      send: "Send it privately",
      unshield: "Take it out as USDC",
      cost: "What it costs",
      link: "Keep your wallet separate",
      help: "If Sealary does not work",
    },
  },
  "/docs/employee/proof": {
    label: "Prove a payment",
    title: "Prove a payment",
    lede: "Show a landlord or a bank one payment, its amount and who paid it, and no other payment",
    icon: SealCheck,
    sections: { when: "When to use it", steps: "Prove one payment" },
  },

  "/docs/agents": {
    label: "Overview",
    title: "AI agents",
    lede: "Give Claude or Codex a budget to pay from by itself, or approve each change it makes",
    icon: Robot,
    sections: {
      ways: "Two ways to use an agent",
      how: "How it works with your approval",
      see: "What the agent sees",
      next: "Next steps",
    },
  },
  "/docs/agents/budget": {
    label: "Give it a budget",
    title: "Give an agent a budget",
    lede: "Let Claude Code or Codex pay people by itself, with Sealary closed",
    icon: Coins,
    sections: {
      limits: "What the agent can do",
      set: "Set it up",
      alone: "Let it work without you",
      control: "Check, change and stop",
      safe: "Privacy and the key",
    },
  },
  "/docs/agents/connect": {
    label: "Connect an agent",
    title: "Connect an agent",
    lede: "Give Claude Code, Codex or Claude on the web a key to your open Sealary tab",
    icon: PlugsConnected,
    sections: {
      key: "Make a key",
      add: "Add Sealary to your agent",
      trouble: "When it does not work",
    },
  },
  "/docs/agents/ask": {
    label: "Ask and approve",
    title: "Ask and approve",
    lede: "Say what you want in your own words, then check it in Sealary",
    icon: ChatCircleDots,
    sections: { ask: "Ask for something", approve: "Approve it" },
  },
  "/docs/agents/encrypt": {
    label: "Encrypt the messages",
    title: "Encrypt the messages",
    lede: "Keep a hosted Sealary from reading what your agent asks and gets",
    icon: LockSimple,
    sections: { when: "When you need it", on: "Turn it on", settings: "Settings of the program" },
  },
  "/docs/agents/tools": {
    label: "All tools",
    title: "All tools",
    lede: "Everything a connected agent can do, and what needs your approval",
    icon: Wrench,
    sections: { changes: "With your approval", reads: "Without asking", budget: "With a budget" },
  },

  "/docs/developers": {
    label: "Quickstart",
    title: "Quickstart",
    lede: "Pay a private salary on Stellar testnet from your own code",
    icon: RocketLaunch,
    sections: { steps: "Pay your first salary", next: "Next steps" },
  },
  "/docs/developers/install": {
    label: "Install the SDK",
    title: "Install the SDK",
    lede: "Add @sealary/sdk to a Node.js project",
    icon: Package,
    sections: { steps: "Install it", imports: "Where to import from", know: "Good to know" },
  },
  "/docs/developers/browser": {
    label: "Use it in a browser",
    title: "Use the SDK in a browser",
    lede: "Make proofs on a web page, and let the visitor's wallet sign",
    icon: Browser,
    sections: {
      proofs: "Load the proving library",
      headers: "Send two headers",
      wallet: "Connect a wallet",
    },
  },
  "/docs/developers/payday": {
    label: "Schedule a payday",
    title: "Schedule a payday",
    lede: "Prepare the payments now, and let a keeper send them later",
    icon: CalendarCheck,
    sections: { code: "Schedule a run", keeper: "What the keeper checks" },
  },
  "/docs/developers/spend": {
    label: "Spend a salary",
    title: "Spend a salary",
    lede: "Sign an employee in, add their salaries to an account, then send and withdraw",
    icon: ArrowsLeftRight,
    sections: { code: "Act as the employee" },
  },
  "/docs/developers/ledger": {
    label: "Share a ledger",
    title: "Share a ledger",
    lede: "Let an accountant decrypt every amount of one account",
    icon: BookOpen,
    sections: { code: "Grant, read and revoke" },
  },
  "/docs/developers/proof": {
    label: "Prove a payment",
    title: "Prove a payment",
    lede: "Prove the amount of one payment to someone else",
    icon: SealCheck,
    sections: { code: "Request, prove and verify" },
  },
  "/docs/developers/run": {
    label: "Run it locally",
    title: "Run Sealary locally",
    lede: "Start the app and its services on your own computer",
    icon: Terminal,
    sections: { start: "Start it", services: "What runs", commands: "Other commands" },
  },
  "/docs/developers/contracts": {
    label: "Deploy the contracts",
    title: "Deploy your own contracts",
    lede: "Use Sealary with a set of contracts that you deployed",
    icon: Cube,
    sections: { what: "What gets deployed", steps: "Deploy them" },
  },
  "/docs/developers/host": {
    label: "Host it",
    title: "Host Sealary for others",
    lede: "Put the app and its services on a server",
    icon: CloudArrowUp,
    sections: { steps: "Set it up", protect: "Protect it" },
  },
  "/docs/developers/reference": {
    label: "SDK reference",
    title: "SDK reference",
    lede: "The main calls of @sealary/sdk, grouped by what you do with them",
    icon: BracketsCurly,
    sections: {
      client: "Client and accounts",
      money: "Money in and out",
      payroll: "Payroll",
      salaries: "Salaries",
      ledger: "Ledger access",
      proofs: "Payment proofs",
      budget: "Agent budgets",
      relayer: "The relayer",
    },
  },
  "/docs/developers/errors": {
    label: "Errors",
    title: "Errors",
    lede: "What can fail, what each error means, and which calls are safe to repeat",
    icon: WarningCircle,
    sections: {
      shapes: "Error classes",
      contract: "Contract errors",
      services: "What the services answer",
      retry: "What is safe to repeat",
    },
  },
} satisfies Record<string, DocEntry>;

export type DocHref = keyof typeof PAGES;
export type DocSections<Href extends DocHref> = Record<
  keyof (typeof PAGES)[Href]["sections"],
  React.ReactNode
>;

export const docEntry = (href: DocHref): DocEntry => PAGES[href];

type DocGroup = { label?: string; pages: [DocHref, ...DocHref[]] };
export type DocTab = { label: string; icon: Icon; groups: [DocGroup, ...DocGroup[]] };

/** One tab for each kind of reader, with its own side menu. */
export const DOC_TABS: [DocTab, ...DocTab[]] = [
  {
    label: "Home",
    icon: House,
    groups: [
      { pages: ["/docs", "/docs/what-is-sealary", "/docs/how-it-works", "/docs/real-run"] },
      { label: "Getting started", pages: ["/docs/wallet", "/docs/privacy", "/docs/faq"] },
    ],
  },
  {
    label: "Companies",
    icon: Buildings,
    groups: [
      { label: "Get started", pages: ["/docs/company/set-up", "/docs/company/money"] },
      { label: "People", pages: ["/docs/company/employees", "/docs/company/import"] },
      {
        label: "Payroll",
        pages: ["/docs/company/pay", "/docs/company/payday", "/docs/company/gas"],
      },
      { label: "Records", pages: ["/docs/company/ledger"] },
    ],
  },
  {
    label: "Employees",
    icon: UsersThree,
    groups: [
      { label: "Get started", pages: ["/docs/employee/set-up"] },
      {
        label: "Your money",
        pages: ["/docs/employee/salary", "/docs/employee/proof"],
      },
    ],
  },
  {
    label: "AI agents",
    icon: Robot,
    groups: [
      {
        label: "Get started",
        pages: ["/docs/agents", "/docs/agents/budget", "/docs/agents/connect", "/docs/agents/ask"],
      },
      { label: "Reference", pages: ["/docs/agents/encrypt", "/docs/agents/tools"] },
    ],
  },
  {
    label: "Developers",
    icon: Code,
    groups: [
      {
        label: "SDK",
        pages: ["/docs/developers", "/docs/developers/install", "/docs/developers/browser"],
      },
      {
        label: "SDK guides",
        pages: [
          "/docs/developers/spend",
          "/docs/developers/ledger",
          "/docs/developers/proof",
          "/docs/developers/payday",
        ],
      },
      {
        label: "Reference",
        pages: ["/docs/developers/reference", "/docs/developers/errors"],
      },
      {
        label: "Run Sealary",
        pages: ["/docs/developers/run", "/docs/developers/contracts", "/docs/developers/host"],
      },
    ],
  },
];

const tabPages = (tab: DocTab) => tab.groups.flatMap((group) => group.pages);

/** Every page in reading order. */
export const DOC_HREFS: DocHref[] = DOC_TABS.flatMap(tabPages);

export const firstPage = (tab: DocTab): DocHref => tab.groups[0].pages[0];

/** The tab that holds the page at `pathname`, and the name of its group there. */
export function docPlace(pathname: string): { tab: DocTab; group: string } {
  const tab =
    DOC_TABS.find((candidate) => tabPages(candidate).some((href) => href === pathname)) ??
    DOC_TABS[0];
  return {
    tab,
    group:
      tab.groups.find((group) => group.pages.some((href) => href === pathname))?.label ?? tab.label,
  };
}

export function docMetadata(href: DocHref): Metadata {
  const { title, lede } = PAGES[href];
  return { title, description: lede };
}
