import { Fragment } from "react";
import Link from "next/link";
import { DocPage } from "@/components/docs/DocPage";
import { DocTabs } from "@/components/docs/DocTabs";
import { Callout } from "@/components/docs/Callout";
import { CodeBlock } from "@/components/docs/CodeBlock";
import { Fold } from "@/components/docs/Fold";
import { Step } from "@/components/docs/Step";
import { Steps } from "@/components/docs/Steps";
import { claudeService, codexService } from "@/lib/agent/setup-text";
import { docMetadata } from "@/lib/docs/pages";
import { MCP_HOSTED, MCP_URL } from "@/lib/stellar/config";

export const metadata = docMetadata("/docs/agents/connect");

/** A copy of Sealary can run without the agent service, and then shows an example. */
const SERVICE = `${MCP_URL ?? "https://services.example.com/agents"}/mcp`;

const claudeCode = (
  <Steps key="claude-code">
    <Step title="Add the settings">
      <p>
        Close Claude Code. Copy the settings with the icon in their corner, so they contain your
        key. Put them inside <code>mcpServers</code> in the file <code>.claude.json</code> in your
        home folder.
      </p>
      <CodeBlock title=".claude.json" language="json">
        {`{\n  "mcpServers": {\n    ${claudeService(SERVICE, "your key").replaceAll("\n", "\n    ")}\n  }\n}`}
      </CodeBlock>
    </Step>
    <Step title="Check the connection">
      <p>Sealary is in this list with the status Connected.</p>
      <CodeBlock title="Terminal" language="sh">
        claude mcp list
      </CodeBlock>
    </Step>
    <Step title="Start a new chat">
      <p>A chat that was already open does not know the new tools.</p>
    </Step>
  </Steps>
);

const codex = (
  <Steps key="codex">
    <Step title="Add the settings">
      <p>
        Select <b>Codex</b> in Sealary. Copy the settings with the icon in their corner, so they
        contain your key. Put them into the file <code>.codex/config.toml</code> in your home
        folder.
      </p>
      <CodeBlock title=".codex/config.toml" language="toml">
        {codexService(SERVICE, "your key")}
      </CodeBlock>
    </Step>
    <Step title="Start Codex again">
      <p>Codex reads the file when it starts. Then open a new chat.</p>
    </Step>
  </Steps>
);

const claudeWeb = (
  <Fragment key="claude-web">
    {!MCP_HOSTED && (
      <Callout>
        This works only with a Sealary that is hosted on the internet. Claude on the web opens
        connectors from Anthropic&apos;s servers, which cannot reach your own computer.
      </Callout>
    )}
    <Steps>
      <Step title="Add a connector">
        <p>
          On claude.ai, open <b>Customize</b>, then <b>Connectors</b>. Select <b>Add</b>, then{" "}
          <b>Add custom connector</b>. Enter the address from the Claude tab in Sealary and select{" "}
          <b>Continue</b>.
        </p>
      </Step>
      <Step title="Enter the key">
        <p>
          Choose <b>API key</b> as the sign-in method and paste your key. Under <b>Send as</b>,
          choose <b>Authorization: Bearer</b>, then select <b>Add</b>.
        </p>
      </Step>
    </Steps>
  </Fragment>
);

export default function ConnectPage() {
  return (
    <DocPage
      href="/docs/agents/connect"
      sections={{
        key: (
          <>
            <p>
              Open <b>AI agents</b> in Sealary and sign in. A company selects{" "}
              <b>With your approval</b> first. Then select <b>Connect an agent</b>, and wait until
              the line says that the agent service is running.
            </p>
            <Callout tone="warning">
              Treat the key like a password. Whoever has it can read your account while the tab is
              open. Select <b>New key</b> to end every earlier connection.
            </Callout>
          </>
        ),
        add: (
          <DocTabs
            name="Agent"
            labels={["Claude Code", "Codex", "Claude on the web"]}
            panels={[claudeCode, codex, claudeWeb]}
          />
        ),
        trouble: (
          <>
            {MCP_HOSTED ? (
              <Fold title="Agent service does not answer">
                <p>
                  Check your internet connection. Sealary tries again by itself, and the line
                  changes once the service answers.
                </p>
              </Fold>
            ) : (
              <Fold title="Agent service is not running">
                <p>
                  Start it on this computer with <code>npm start</code>.{" "}
                  <Link href="/docs/developers/run">Run it locally</Link> has the details.
                </p>
              </Fold>
            )}
            <Fold title="The agent says that Sealary is not open">
              <p>Open Sealary and sign in. After a reload, you have to sign in again.</p>
            </Fold>
            <Fold title="Open in another tab">
              <p>Another tab of the same account answers the agent. Use that one, or close it.</p>
            </Fold>
            <Fold title="The key stopped working">
              <p>
                You made a new key or turned the connection off. Copy the settings again and replace
                the old ones.
              </p>
            </Fold>
          </>
        ),
      }}
    />
  );
}
