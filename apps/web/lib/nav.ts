import {
  BookOpen,
  DotsThree,
  GasPump,
  House,
  Receipt,
  SealCheck,
  Sparkle,
  UsersThree,
  Wallet,
} from "@phosphor-icons/react/ssr";
import type { Icon } from "@phosphor-icons/react";
import type { Route } from "next";

/** A page that opens with a section banner; each has its own art in lib/art/motifs.ts. */
export type Section =
  "dashboard" | "payroll" | "employees" | "agents" | "accounting" | "verification";

type NavItem = { href: Route; label: string; icon: Icon; section?: Section };

/** The app has one section per role, chosen on the landing page; none shows another's pages. */
export type Side = "employer" | "employee" | "accountant";

/** The two sides that pay or get paid, each with its own private balance; an accountant only reads. */
export type PayrollSide = Exclude<Side, "accountant">;

const within = (pathname: string, root: string) =>
  pathname === root || pathname.startsWith(`${root}/`);

export const sideOf = (pathname: string): Side =>
  within(pathname, "/employee")
    ? "employee"
    : within(pathname, "/accountant")
      ? "accountant"
      : "employer";

export const sideLabel: Record<Side, string> = {
  employer: "Company",
  employee: "Employee",
  accountant: "Accountant",
};

export const navGroups: Record<Side, { label: string; items: NavItem[] }[]> = {
  employer: [
    {
      label: "Overview",
      items: [
        { href: "/employer", label: "Dashboard", icon: House, section: "dashboard" },
        { href: "/employer/wallet", label: "Wallet", icon: Wallet },
        { href: "/employer/gas", label: "Gas", icon: GasPump },
      ],
    },
    {
      label: "Payroll",
      items: [
        {
          href: "/employer/payroll-runs",
          label: "Payroll runs",
          icon: Receipt,
          section: "payroll",
        },
        { href: "/employer/employees", label: "Employees", icon: UsersThree, section: "employees" },
      ],
    },
    {
      label: "Records",
      items: [
        {
          href: "/employer/accounting",
          label: "Accounting",
          icon: BookOpen,
          section: "accounting",
        },
      ],
    },
    {
      label: "Automation",
      items: [{ href: "/employer/agents", label: "AI agents", icon: Sparkle, section: "agents" }],
    },
  ],
  employee: [
    {
      label: "Overview",
      items: [
        { href: "/employee", label: "Dashboard", icon: House, section: "dashboard" },
        { href: "/employee/wallet", label: "Wallet", icon: Wallet },
      ],
    },
    {
      label: "Records",
      items: [
        {
          href: "/employee/accounting",
          label: "Accounting",
          icon: BookOpen,
          section: "accounting",
        },
        {
          href: "/employee/verification",
          label: "Verification",
          icon: SealCheck,
          section: "verification",
        },
      ],
    },
    {
      label: "Automation",
      items: [{ href: "/employee/agents", label: "AI agents", icon: Sparkle, section: "agents" }],
    },
  ],
  accountant: [
    {
      label: "Records",
      items: [
        { href: "/accountant", label: "Shared ledgers", icon: BookOpen, section: "accounting" },
      ],
    },
    {
      label: "Automation",
      items: [{ href: "/accountant/agents", label: "AI agents", icon: Sparkle, section: "agents" }],
    },
  ],
};

export const mobileTabs: Record<Side, NavItem[]> = {
  employer: [
    { href: "/employer", label: "Dashboard", icon: House },
    { href: "/employer/wallet", label: "Wallet", icon: Wallet },
    { href: "/employer/payroll-runs", label: "Payroll", icon: Receipt },
    { href: "/employer/employees", label: "Employees", icon: UsersThree },
    { href: "/employer/more", label: "More", icon: DotsThree },
  ],
  employee: navGroups.employee.flatMap((group) => group.items),
  accountant: navGroups.accountant.flatMap((group) => group.items),
};

/** The menu beside "Run payroll". */
export const payrollActions: { label: string; href: Route }[] = [
  { label: "Add employee", href: "/employer/employees" },
  { label: "Fund payroll", href: "/employer/wallet" },
  { label: "Grant accountant access", href: "/employer/accounting" },
];

/** Company pages reached from the mobile "More" tab; the other sections fit in their tabs. */
export const moreItems: NavItem[] = navGroups.employer
  .flatMap((group) => group.items)
  .filter((item) => !mobileTabs.employer.some((tab) => tab.href === item.href));

/** The navigation group a section sits in, such as "Records"; every side uses the same group names. */
export function sectionGroup(section: Section): string {
  return (
    Object.values(navGroups)
      .flat()
      .find((group) => group.items.some((item) => item.section === section))?.label ?? ""
  );
}

/** The label the navigation gives the page at `pathname`, such as "Payroll runs". */
export function pageLabel(pathname: string): string | null {
  const side = sideOf(pathname);
  return (
    [...navGroups[side].flatMap((group) => group.items), ...mobileTabs[side]].find(
      (item) => item.href === pathname,
    )?.label ?? null
  );
}
