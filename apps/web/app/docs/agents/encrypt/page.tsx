import { DocPage } from "@/components/docs/DocPage";
import { DocTabs } from "@/components/docs/DocTabs";
import { Callout } from "@/components/docs/Callout";
import { CodeBlock } from "@/components/docs/CodeBlock";
import { Facts } from "@/components/docs/Facts";
import { Step } from "@/components/docs/Step";
import { Steps } from "@/components/docs/Steps";
import { DOWNLOAD_PROGRAM, claudeProgram, codexProgram } from "@/lib/agent/setup-text";
import { docMetadata } from "@/lib/docs/pages";
import { MCP_HOSTED, MCP_URL } from "@/lib/stellar/config";

export const metadata = docMetadata("/docs/agents/encrypt");

const ENV = {
  SEALARY_URL: MCP_URL ?? "https://services.example.com/agents",
  SEALARY_KEY: "private_...",
};

export default function EncryptPage() {
  return (
    <DocPage
      href="/docs/agents/encrypt"
      sections={{
        when: (
          <>
            <p>
              {MCP_HOSTED ? "Sealary's server" : "On a hosted Sealary, its server"} passes on what
              your agent asks and gets, and could read it. If you do not want that, a small program
              called <code>@sealary/agent</code> encrypts everything on your own computer.
            </p>
            <Facts
              head={["", "Off", "On"]}
              rows={[
                {
                  key: "works",
                  cells: [
                    "Works with",
                    "Claude on the web, Claude Code, Codex",
                    "Claude Code, Codex",
                  ],
                },
                { key: "install", cells: ["To install", "Nothing", "Node.js 22.12 or later"] },
                {
                  key: "server",
                  cells: [
                    "The server sees",
                    "The key and every message",
                    "Encrypted messages, their rough size and their time",
                  ],
                },
              ]}
            />
            <Callout tone="tip">
              You do not need this when Sealary runs on your own computer. The switch is not shown
              there.
            </Callout>
          </>
        ),
        on: (
          <Steps>
            <Step title="Turn on the switch">
              <p>
                Open the AI agents page. A company selects <b>With your approval</b> first. Then
                turn on <b>Encrypt agent messages</b>. Sealary makes a new key, because the server
                may know the old one.
              </p>
            </Step>
            <Step title="Download the agent program">
              <p>
                You need Node.js 22.12 or later. Run this once, so that your agent does not have to
                wait for the download.
              </p>
              <CodeBlock title="Terminal" language="sh">
                {DOWNLOAD_PROGRAM}
              </CodeBlock>
            </Step>
            <Step title="Connect your agent again">
              <p>
                The settings on the page change to match. Copy them from there, because they contain
                your own address and key. They look like this:
              </p>
              <DocTabs
                name="Agent"
                labels={["Claude Code", "Codex"]}
                panels={[
                  <CodeBlock key="claude" title=".claude.json, in mcpServers" language="json">
                    {claudeProgram("sealary", ENV)}
                  </CodeBlock>,
                  <CodeBlock key="codex" title=".codex/config.toml" language="toml">
                    {codexProgram("sealary", ENV)}
                  </CodeBlock>,
                ]}
              />
            </Step>
          </Steps>
        ),
        settings: (
          <>
            <Facts
              head={["Setting", "What it is"]}
              rows={[
                {
                  key: "url",
                  cells: [
                    <code key="c">SEALARY_URL</code>,
                    "The address of the agent service. It has to start with https, except on your own computer.",
                  ],
                },
                {
                  key: "key",
                  cells: [
                    <code key="c">SEALARY_KEY</code>,
                    "The key from the AI agents page. It starts with private_.",
                  ],
                },
              ]}
            />
            <p>
              Your computer and the one with the Sealary tab both need the right time. Messages that
              are more than five minutes off are refused.
            </p>
          </>
        ),
      }}
    />
  );
}
