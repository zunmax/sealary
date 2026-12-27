import { SalariesProver } from "@sealary/sdk";
import { CircuitProver, setUltraHonkBackendLoader } from "stellar-confidential-token-sdk";

/** The bb.js browser build that scripts/copy-bbjs.mjs places in public/, loaded unbundled so its worker paths resolve. */
const BBJS_URL = "/bbjs/index.js";

const loadBackend = async () => {
  const bb = await import(/* webpackIgnore: true */ /* turbopackIgnore: true */ BBJS_URL);
  return bb.UltraHonkBackend;
};

setUltraHonkBackendLoader(loadBackend);

type CircuitName = "register" | "withdraw" | "transfer" | "set_spender" | "spender_transfer";

const artifacts: Record<CircuitName, () => Promise<{ default: { bytecode: string } }>> = {
  register: () => import("stellar-confidential-token-sdk/circuits/register.json"),
  withdraw: () => import("stellar-confidential-token-sdk/circuits/withdraw.json"),
  transfer: () => import("stellar-confidential-token-sdk/circuits/transfer.json"),
  set_spender: () => import("stellar-confidential-token-sdk/circuits/set_spender.json"),
  spender_transfer: () => import("stellar-confidential-token-sdk/circuits/spender_transfer.json"),
};

let discloseRecipient: Promise<{ prover: CircuitProver; pinnedVk: Uint8Array }> | null = null;

/** The ZK-flavour prover for proving a received payment to a third party, and the verification key both sides must pin it
to. */
export function disclosureProver(): Promise<{ prover: CircuitProver; pinnedVk: Uint8Array }> {
  discloseRecipient ??= Promise.all([
    import("stellar-confidential-token-sdk/circuits/disclosure/disclose_recipient.json"),
    import("stellar-confidential-token-sdk/circuits/disclosure/disclose_recipient.vk.json"),
  ]).then(([circuit, vk]) => ({
    prover: new CircuitProver(
      circuit.default as unknown as ConstructorParameters<typeof CircuitProver>[0],
      { zk: true },
    ),
    pinnedVk: Uint8Array.from(atob((vk.default as { vkBase64: string }).vkBase64), (c) =>
      c.charCodeAt(0),
    ),
  }));
  /** A failed download is forgotten, so the next attempt loads it again. */
  discloseRecipient.catch(() => (discloseRecipient = null));
  return discloseRecipient;
}

let claim: Promise<CircuitProver> | null = null;

/** The prover that adds a salary without telling which one it is, for the page's lifetime. */
export function claimProver(): Promise<CircuitProver> {
  claim ??= import("@sealary/sdk/circuits/claim.json").then(
    (circuit) =>
      new CircuitProver(
        circuit.default as unknown as ConstructorParameters<typeof CircuitProver>[0],
        { zk: true },
      ),
  );
  /** A failed download is forgotten, so the next attempt loads it again. */
  claim.catch(() => (claim = null));
  return claim;
}

const provers = new Map<CircuitName, Promise<CircuitProver>>();

/** One prover per circuit for the page's lifetime; its circuit and the proving backend load on first use. */
export function prover(name: CircuitName): Promise<CircuitProver> {
  let p = provers.get(name);
  if (!p) {
    p = artifacts[name]().then(
      (m) =>
        new CircuitProver(m.default as unknown as ConstructorParameters<typeof CircuitProver>[0], {
          zk: true,
        }),
    );
    provers.set(name, p);
    p.catch(() => provers.delete(name));
  }
  return p;
}

let salaries: Promise<SalariesProver> | null = null;

/** The prover that pays up to 25 salaries with one proof, for the page's lifetime. */
export function salariesProver(): Promise<SalariesProver> {
  salaries ??= artifacts
    .spender_transfer()
    .then(
      (m) =>
        new SalariesProver(
          m.default as unknown as ConstructorParameters<typeof SalariesProver>[0],
          loadBackend,
        ),
    );
  /** A failed download is forgotten, so the next attempt loads it again. */
  salaries.catch(() => (salaries = null));
  return salaries;
}
