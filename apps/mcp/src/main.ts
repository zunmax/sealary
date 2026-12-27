/** Connects AI agents such as Claude and Codex to the owner's open Sealary tab. It lists Sealary's tools over MCP and
passes each call to the tab, which holds the keys and asks its owner to approve every change. */
import { HOST, HOSTING, PORT } from "./config";
import { mcpServer } from "./server";

mcpServer(HOSTING).listen(PORT, HOST, () => {
  const address = HOSTING ? HOSTING.service.href.replace(/\/$/, "") : `http://${HOST}:${PORT}`;
  console.log(`mcp: connecting AI agents to Sealary on ${address}/mcp`);
});
