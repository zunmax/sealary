import assert from "node:assert/strict";
import { test } from "node:test";
import { DOWNLOAD_PROGRAM, claudeProgram, claudeService, codexProgram } from "./setup-text";

test("Claude Code's settings are valid JSON inside mcpServers", () => {
  const service = claudeService("http://127.0.0.1:8789/mcp", "key_1");
  const program = claudeProgram("sealary-budget", { SEALARY_BUDGET: "budget_1" });
  const settings = JSON.parse(`{ "mcpServers": { ${service}, ${program} } }`) as {
    mcpServers: Record<string, object>;
  };
  assert.deepEqual(settings.mcpServers.sealary, {
    type: "http",
    url: "http://127.0.0.1:8789/mcp",
    headers: { Authorization: "Bearer key_1" },
  });
  assert.deepEqual(Object.keys(settings.mcpServers), ["sealary", "sealary-budget"]);
});

test("the settings name the exact version of the program that was downloaded", () => {
  const env = { SEALARY_BUDGET: "budget_1" };
  const program = /^npx -y (@sealary\/agent@\d+\.\d+\.\d+) --version$/.exec(DOWNLOAD_PROGRAM)?.[1];
  assert.ok(program);
  for (const text of [claudeProgram("sealary-budget", env), codexProgram("sealary-budget", env)])
    assert.ok(text.includes(`"${program}"`));
  assert.match(codexProgram("sealary-budget", env), /^env = \{ SEALARY_BUDGET = "budget_1" \}$/m);
});
