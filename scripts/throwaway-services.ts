/** An indexer and a relayer, and on request a keeper, for one run of the demo or of the end-to-end checks. They use free
ports and a temporary folder, so they never disturb a Sealary that already runs on the usual ports. */
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { createServer, type AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { createInterface } from "node:readline";

const APPS = resolve(import.meta.dirname, "..", "apps");
/** The relayer and the keeper get XLM for their wallets from Friendbot before they answer, which can be slow. */
const START_TIMEOUT_MS = 180_000;
const POLL_MS = 500;
/** How many of a service's last lines are shown when it stops before it is ready. */
const LINES_KEPT = 15;

export type ThrowawayServices = {
  indexerUrl: string;
  relayerUrl: string;
  /** `null` unless it was asked for. */
  keeperUrl: string | null;
  /** Stops them and deletes their data. Calling it again does nothing more. */
  stop: () => Promise<void>;
};

async function freePort(): Promise<number> {
  const server = createServer().listen(0, "127.0.0.1");
  await once(server, "listening");
  const { port } = server.address() as AddressInfo;
  server.close();
  await once(server, "close");
  return port;
}

/** One service, started with Node itself, which works the same on Windows, macOS and Linux and needs no pnpm. */
class Service {
  private readonly lastLines: string[] = [];
  private readonly child;
  private readonly ended: Promise<unknown>;
  private hasEnded = false;

  constructor(
    private readonly name: "indexer" | "keeper" | "relayer",
    private readonly url: string,
    env: Record<string, string>,
  ) {
    this.child = spawn(process.execPath, ["--import", "tsx", "src/main.ts"], {
      cwd: resolve(APPS, name),
      stdio: ["ignore", "pipe", "pipe"],
      env: { ...process.env, ...env },
    });
    this.ended = new Promise<void>((done) => {
      const end = () => {
        this.hasEnded = true;
        done();
      };
      this.child.on("exit", end).on("error", end);
    });
    for (const stream of [this.child.stdout, this.child.stderr])
      createInterface({ input: stream }).on("line", (line) => {
        this.lastLines.push(line);
        if (this.lastLines.length > LINES_KEPT) this.lastLines.shift();
      });
  }

  async waitUntilReady(): Promise<void> {
    const deadline = Date.now() + START_TIMEOUT_MS;
    while (!this.hasEnded && Date.now() < deadline) {
      const isReady = await fetch(`${this.url}/health`, { signal: AbortSignal.timeout(5000) })
        .then((res) => res.ok)
        .catch(() => false);
      if (isReady) return;
      await new Promise((next) => setTimeout(next, POLL_MS));
    }
    const problem = this.hasEnded ? "stopped before it was ready" : "did not answer in time";
    throw new Error([`The ${this.name} ${problem}.`, ...this.lastLines].join("\n"));
  }

  async stop(): Promise<void> {
    this.child.kill();
    await this.ended;
  }
}

/** Starts them and waits until they answer. They also stop when someone presses Ctrl+C. */
export async function startThrowawayServices({
  withKeeper = false,
} = {}): Promise<ThrowawayServices> {
  const folder = await mkdtemp(join(tmpdir(), "sealary-"));
  const [indexerPort, relayerPort, keeperPort] = await Promise.all([
    freePort(),
    freePort(),
    freePort(),
  ]);
  const indexerUrl = `http://127.0.0.1:${indexerPort}`;
  const relayerUrl = `http://127.0.0.1:${relayerPort}`;
  const keeperUrl = withKeeper ? `http://127.0.0.1:${keeperPort}` : null;
  const services = [
    new Service("indexer", indexerUrl, {
      INDEXER_HOST: "127.0.0.1",
      INDEXER_PORT: String(indexerPort),
      INDEXER_DB: join(folder, "indexer.sqlite"),
    }),
    new Service("relayer", relayerUrl, {
      RELAYER_HOST: "127.0.0.1",
      RELAYER_PORT: String(relayerPort),
      RELAYER_DB: join(folder, "relayer.sqlite"),
      RELAYER_WALLETS: "2",
      /** Reading keys are passed on in rounds. Short ones save waiting. */
      RELAYER_ROUND_SECONDS: "10",
      INDEXER_URL: indexerUrl,
    }),
  ];
  if (keeperUrl)
    services.push(
      new Service("keeper", keeperUrl, {
        KEEPER_HOST: "127.0.0.1",
        KEEPER_PORT: String(keeperPort),
        KEEPER_DB: join(folder, "keeper.sqlite"),
      }),
    );

  let stopping: Promise<void> | undefined;
  const stopAll = async () => {
    await Promise.all(services.map((service) => service.stop()));
    /** Windows may hold a database file for a moment after its service ended. */
    await rm(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  };
  const stop = () => (stopping ??= stopAll());
  for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"] as const)
    process.once(signal, () => void stop().finally(() => process.exit(130)));

  try {
    await Promise.all(services.map((service) => service.waitUntilReady()));
  } catch (e) {
    await stop();
    throw e;
  }
  return { indexerUrl, relayerUrl, keeperUrl, stop };
}
