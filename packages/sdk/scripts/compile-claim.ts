/** Compiles `circuits/claim` for the SDK, and proves a made-up claim with it for the tests of `contracts/verifier`. */
import { mkdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { CircuitProver, fromHex, toBytes32BE } from "stellar-confidential-token-sdk";

import { sampleClaim } from "./sample-claim";

const repo = (path: string) => fileURLToPath(new URL(`../../../${path}`, import.meta.url));

const require = createRequire(import.meta.url);
const { compile, createFileManager } =
  require("@noir-lang/noir_wasm") as typeof import("@noir-lang/noir_wasm");
/** The compiler puts "/" between the parts of a path, even on Windows, where it reads "C:" as a part of its own. Everything
else needs the paths of the system. */
const path = require("node:path") as typeof import("node:path");
const system = { ...path };
Object.assign(path, path.posix);
const source = repo("circuits/claim")
  .replaceAll("\\", "/")
  .replace(/^[A-Za-z]:/, "");
const { program } = await compile(createFileManager(source), source);
Object.assign(path, system);
/** The rest of the program is for finding errors in the source, and holds paths of this computer. */
const { noir_version, hash, abi, bytecode } = program;
const circuit = { noir_version, hash, abi, bytecode, debug_symbols: "", file_map: {} };
mkdirSync(repo("packages/sdk/src/compiled"), { recursive: true });
writeFileSync(repo("packages/sdk/src/compiled/claim.json"), `${JSON.stringify(circuit)}\n`);

const prover = new CircuitProver(circuit, { zk: true });
const result = await prover.prove((await sampleClaim(12_345_678_900n)).inputs);
if (!(await prover.verify(result))) throw new Error("The proof of the made-up claim is not valid.");
const fixtures = {
  key: await prover.verificationKey(),
  inputs: Buffer.concat(result.publicInputs.map((input) => toBytes32BE(fromHex(input)))),
  proof: result.proof,
};
for (const [name, bytes] of Object.entries(fixtures))
  writeFileSync(repo(`contracts/verifier/fixtures/claim.${name}.bin`), bytes);
await prover.destroy();
console.log(`Compiled circuits/claim, whose proofs have ${result.proof.length} bytes.`);
