import type { UltraHonkBackend } from "@aztec/bb.js";
import { Noir, acvm } from "@noir-lang/noir_js";
import type { CircuitProver, NoirInputs } from "stellar-confidential-token-sdk";

import { JoinedCircuit } from "./joined-circuit";

/** The most salaries one proof covers and one transaction pays; must equal `MAX_SALARIES` in `contracts/token`. */
export const SALARIES_PER_TRANSACTION = 25;

/** The proving backend's workers are WebAssembly threads, and more than this many barely shorten a proof. */
const MAX_THREADS = 8;

/** The transcript that the on-chain verifier follows, for proofs that tell nothing about the salaries. */
const HIDING = { keccakZK: true };

type Circuit = ConstructorParameters<typeof CircuitProver>[0];
type BackendClass = typeof UltraHonkBackend;

/** Proves up to {@link SALARIES_PER_TRANSACTION} salaries at once, by joining that many copies of the circuit that pays
one. `circuit` is `spenderTransferCircuit`. `loadBackend` lets a web page load the backend its own way. */
export class SalariesProver {
  private readonly noir: Noir;
  private readonly joined: Promise<JoinedCircuit>;
  /** The backend of the size used last. Each holds a lot of memory, so there is only one. */
  private open: { count: number; backend: UltraHonkBackend } | null = null;

  constructor(
    circuit: Circuit,
    private readonly loadBackend: () => Promise<BackendClass> = async () =>
      (await import("@aztec/bb.js")).UltraHonkBackend,
  ) {
    this.noir = new Noir(circuit);
    this.joined = JoinedCircuit.from(circuit.bytecode);
    /** A failure is reported by the first call that needs the circuit. */
    this.joined.catch(() => undefined);
  }

  private async backendFor(count: number): Promise<UltraHonkBackend> {
    if (this.open?.count === count) return this.open.backend;
    await this.destroy();
    const [Backend, joined] = await Promise.all([this.loadBackend(), this.joined]);
    const threads = Math.min(globalThis.navigator?.hardwareConcurrency ?? 1, MAX_THREADS);
    const backend = new Backend(await joined.bytecode(count), { threads });
    this.open = { count, backend };
    return backend;
  }

  /** One proof for all of `salaries`, in their order. Calls must not overlap. */
  async prove(salaries: NoirInputs[]): Promise<Uint8Array> {
    const solved: Map<number, string>[] = [];
    for (const inputs of salaries) {
      const { witness } = await this.noir.execute(inputs);
      const [solution] = acvm.decompressWitnessStack(witness);
      if (!solution) throw new Error("The payment could not be computed.");
      solved.push(solution.witness);
    }
    const witness = (await this.joined).witness(solved);
    const backend = await this.backendFor(salaries.length);
    const { proof } = await backend.generateProof(
      acvm.compressWitnessStack([{ index: 0, witness }]),
      HIDING,
    );
    return proof;
  }

  /** The key the verifier contract needs for proofs of `count` salaries. */
  async verificationKey(count: number): Promise<Uint8Array> {
    return (await this.backendFor(count)).getVerificationKey(HIDING);
  }

  /** Stops the proving threads and frees their memory. A Node.js program does not end before that. */
  async destroy(): Promise<void> {
    const { open } = this;
    this.open = null;
    await open?.backend.destroy();
  }
}
