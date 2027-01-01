/** The program gets a key, so its exact version is named: a newer one runs only after its owner changes the settings. */
const PROGRAM = { command: "npx", args: ["-y", "@sealary/agent@0.1.1"] };

/** Downloads the program before an agent starts it, because agents wait only a short time for a program. */
export const DOWNLOAD_PROGRAM = [PROGRAM.command, ...PROGRAM.args, "--version"].join(" ");

type Env = Record<string, string>;

/** Settings for agents go into a file, because other programs on a computer can read a command and the terminal keeps it. */
const claudeServer = (name: string, settings: object): string =>
  `"${name}": ${JSON.stringify(settings, null, 2)}`;

const bearer = (key: string) => `Bearer ${key}`;

/** The entry of Claude Code's settings for the MCP service at `url`. */
export const claudeService = (url: string, key: string): string =>
  claudeServer("sealary", { type: "http", url, headers: { Authorization: bearer(key) } });

/** The entry of Claude Code's settings that runs the program with `env`. */
export const claudeProgram = (name: string, env: Env): string =>
  claudeServer(name, { type: "stdio", ...PROGRAM, env });

/** The section of Codex's settings for the MCP service at `url`. */
export const codexService = (url: string, key: string): string =>
  `[mcp_servers.sealary]\nurl = "${url}"\nhttp_headers = { Authorization = "${bearer(key)}" }`;

/** The section of Codex's settings that runs the program with `env`. Codex waits 10 seconds for a program to start unless
told otherwise. */
export const codexProgram = (name: string, env: Env): string =>
  [
    `[mcp_servers.${name}]`,
    `command = "${PROGRAM.command}"`,
    `args = [${PROGRAM.args.map((arg) => `"${arg}"`).join(", ")}]`,
    `env = { ${Object.entries(env)
      .map(([key, value]) => `${key} = "${value}"`)
      .join(", ")} }`,
    "startup_timeout_sec = 60",
  ].join("\n");

/** Added to the section of a budget. Without `required`, a run of `codex exec` can ask the model before the program has
started, and the model then has nothing to pay with. */
export const CODEX_PAYS_ALONE = 'required = true\ndefault_tools_approval_mode = "approve"';
