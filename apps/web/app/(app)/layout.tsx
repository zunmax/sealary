import type { Metadata } from "next";
import { AgentProvider } from "@/components/agents/AgentProvider";
import { AccountPrompt } from "@/components/session/AccountPrompt";
import { MobileTabs } from "@/components/shell/MobileTabs";
import { Sidebar } from "@/components/shell/Sidebar";
import { TopBar } from "@/components/shell/TopBar";
import { CompanyProvider } from "@/lib/stellar/company";
import { SessionProvider } from "@/lib/stellar/session";
import styles from "./shell.module.css";

/** These pages show nothing without a wallet, so search engines should not list them. */
export const metadata: Metadata = { robots: { index: false } };

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <SessionProvider>
      <AccountPrompt>
        <CompanyProvider>
          <AgentProvider>
            <div className={styles.shell}>
              <div className={styles.side}>
                <Sidebar />
              </div>
              <div className={styles.main}>
                <TopBar />
                <main className={styles.sheet}>{children}</main>
              </div>
              <div className={styles.mobileTabs}>
                <MobileTabs />
              </div>
            </div>
          </AgentProvider>
        </CompanyProvider>
      </AccountPrompt>
    </SessionProvider>
  );
}
