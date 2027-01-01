import { Callout } from "@/components/docs/Callout";
import { CodeBlock } from "@/components/docs/CodeBlock";
import { DocPage } from "@/components/docs/DocPage";
import { Step } from "@/components/docs/Step";
import { Steps } from "@/components/docs/Steps";
import { docMetadata } from "@/lib/docs/pages";

export const metadata = docMetadata("/docs/developers/host");

const HOSTED_ENV = `SITE_URL=https://sealary.example.com
NEXT_PUBLIC_INDEXER_URL=https://services.example.com/indexer
NEXT_PUBLIC_KEEPER_URL=https://services.example.com/keeper
NEXT_PUBLIC_MCP_URL=https://services.example.com/agents
NEXT_PUBLIC_RELAYER_URL=https://services.example.com/relayer`;

const BUILD = `export NEXT_TELEMETRY_DISABLED=1
pnpm install --frozen-lockfile
pnpm --filter web build
pnpm --filter web start`;

const SERVICES = `pnpm indexer
pnpm keeper
pnpm relayer
pnpm mcp`;

const MCP_ENV = `SITE_URL=https://sealary.example.com
MCP_PUBLIC_URL=https://services.example.com/agents`;

export default function HostPage() {
  return (
    <DocPage
      href="/docs/developers/host"
      intro={
        <p>
          These steps use <code>sealary.example.com</code> for the app and{" "}
          <code>services.example.com</code> for the services. Replace both with your own domains.
        </p>
      }
      sections={{
        steps: (
          <Steps>
            <Step title="Take two servers">
              <p>
                Use one server for the app and one for the services, each with a login of its own.
                The services cannot take money, but whoever can change the app&apos;s pages can take
                the money of everyone who signs in there.
              </p>
              <p>With two servers, a hacked service does not reach the pages.</p>
            </Step>
            <Step title="Set the public addresses">
              <p>
                <code>SITE_URL</code> is the address of the app itself, and each service gets a path
                on the other domain. Set them before you build, because the build puts them into the
                pages.
              </p>
              <p>
                The build stops when <code>SITE_URL</code> or the address of the relayer is missing.
                Without the relayer, new employees could not sign in for free.
              </p>
              <CodeBlock title="apps/web/.env.local" language="env">
                {HOSTED_ENV}
              </CodeBlock>
            </Step>
            <Step title="Build and start the app">
              <CodeBlock title="Terminal" language="sh">
                {BUILD}
              </CodeBlock>
            </Step>
            <Step title="Start the services on the other server">
              <p>
                Run each line as its own service, for example with systemd, so it starts again after
                a restart of the server.
              </p>
              <CodeBlock title="Terminal" language="sh">
                {SERVICES}
              </CodeBlock>
              <p>
                Give <code>pnpm mcp</code> these two settings in its environment. It then answers
                only under its own name, and only to your app.
              </p>
              <CodeBlock title="Environment" language="env">
                {MCP_ENV}
              </CodeBlock>
            </Step>
            <Step title="Put a reverse proxy in front of both">
              <p>
                Use one with HTTPS, such as Caddy or nginx. The services accept connections only
                from the same computer.
              </p>
              <ul>
                <li>On the first server, send everything to the app on port 3000.</li>
                <li>
                  On the second one, send <code>/indexer</code> to port 8787, <code>/keeper</code>{" "}
                  to 8788, <code>/agents</code> to 8789 and <code>/relayer</code> to 8790. Remove
                  that first part of the path before you pass the request on.
                </li>
                <li>
                  Pass on the original <code>Host</code> header, which the MCP service checks.
                </li>
              </ul>
            </Step>
          </Steps>
        ),
        protect: (
          <>
            <ul>
              <li>
                <b>Let the proxy pass on the visitor&apos;s address.</b> The services limit each
                visitor&apos;s requests, read from the last <code>X-Forwarded-For</code> entry.
              </li>
              <li>
                Caddy sets that header itself; for nginx, add{" "}
                <code>proxy_set_header X-Forwarded-For $remote_addr;</code>. Without it, all
                visitors share one limit.
              </li>
              <li>
                <b>Keep no access log.</b> The addresses of requests name Stellar accounts, so a log
                with IP addresses could connect a person&apos;s wallet to their private account.
              </li>
              <li>
                <b>Decide what the keeper may spend.</b> It pays the network fees of scheduled
                salaries, up to 400 a day for each company and 5,000 for all of them. Change the
                second number with <code>KEEPER_SALARIES_A_DAY</code>.
              </li>
              <li>
                <b>Know what the relayer pays for.</b> It creates an account only for someone who
                proves that a paid salary waits for them, and sends 5 free transactions for each
                salary it adds, so a company has paid at least 0.20 USDC for all of it.
              </li>
              <li>
                The relayer also writes up to 5,000 payment codes a day. Companies can hand it up to
                25,000 keys a day for people who have signed in, and as many for people who have
                not.
              </li>
              <li>
                It writes a group of 8 sealed keys to Stellar every 10 minutes and whenever someone
                joins, even when no key is due. This costs about 0.1 XLM a day.
              </li>
              <li>
                Everything else the relayer sends pays at least 0.20 USDC to the treasury of the
                contracts, which is yours only if you deployed your own. It sends three transactions
                at a time, and more with a higher <code>RELAYER_WALLETS</code>.
              </li>
              <li>
                <b>Keep and back up two folders.</b> <code>apps/keeper/.data</code> holds the
                scheduled payments. <code>apps/relayer/.data</code> holds the free transactions that
                are left, and the keys that wait for employees who have not signed in yet.
              </li>
              <li>
                If those keys are lost, a company&apos;s app leaves them again within 30 days when
                somebody opens it, and until then its salary links help. Both services delete by
                themselves what is no longer needed.
              </li>
              <li>
                <b>Know what a stolen copy tells.</b> Someone with the relayer&apos;s folder can try
                addresses one by one, and for each that fits learn which company pays it and how
                much, up to when its owner got the company&apos;s own key. They cannot take any
                money with it.
              </li>
              <li>
                <b>Keep the indexer running.</b> The relayer reads from it who signed in, at{" "}
                <code>http://127.0.0.1:8787</code> or at the address in <code>INDEXER_URL</code>.
              </li>
              <li>
                An employee can add a salary only with the whole list of salaries, and
                Stellar&apos;s public servers forget its older parts after about 7 days.
              </li>
              <li>
                When <code>apps/indexer/.data</code> is lost, it comes back by itself. This usually
                takes less than a minute for each day that Sealary has been running.
              </li>
              <li>
                To find which old ledgers hold events, the indexer reads <code>EXPLORER_URL</code>{" "}
                and <code>HORIZON_URL</code>, which need no change on testnet. When one of them does
                not answer, it reads every ledger, which takes several minutes for each day.
              </li>
              <li>
                It reads the old ledgers from <code>ARCHIVE_URL</code>. The folder there is named
                after the last reset of testnet, so set the new address after each reset.
              </li>
              <li>
                <b>Renew the contracts.</b> Run <code>pnpm keep-alive</code> at least every 120
                days. It pays the storage rent of the shared contracts for about 150 days.
              </li>
              <li>
                Otherwise your users&apos; transactions have to pay it, and the relayer could refuse
                them as too expensive.
              </li>
              <li>
                <b>Keep the clock right.</b> The keeper pays scheduled salaries by it.
              </li>
            </ul>
            <Callout>
              The services never hold a key that moves money. They could still read what your
              users&apos; agents ask, unless they encrypt it.
            </Callout>
          </>
        ),
      }}
    />
  );
}
