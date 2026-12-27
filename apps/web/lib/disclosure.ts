import { checkNumber, type ReceivedProof, type SalaryProof } from "@sealary/sdk";
import {
  DISCLOSE_RECIPIENT_CIRCUIT_ID,
  DisclosureVerifyError,
  type DisclosureBundle,
  type DisclosureRequest,
} from "stellar-confidential-token-sdk";
import { z } from "zod";
import { isWalletAddress } from "./stellar/address";

/** A request waiting for its proof, with the secret that opens the answer. */
export type PendingRequest = { rR: string; request: DisclosureRequest };

const field = z.string().regex(/^0x[0-9a-f]{64}$/i);
const point = z.object({ x: field, y: field });
const requestSchema: z.ZodType<DisclosureRequest> = z.object({ nu: field, pR: point });
const pendingSchema: z.ZodType<PendingRequest> = z.object({
  rR: z.string().regex(/^[0-9a-f]+$/i),
  request: requestSchema,
});
const paymentRef = z.object({ ledger: z.int(), id: z.string(), txHash: z.string() });
const salaryProof: z.ZodType<SalaryProof> = z.object({
  salary: z.string(),
  person: z.string().refine(isWalletAddress),
  rDisc: point,
  sealed: z.string().regex(/^[0-9a-f]{128}$/i),
  signature: z.string().regex(/^[0-9a-f]{128}$/i),
});
const disclosureProof: z.ZodType<DisclosureBundle> = z.object({
  circuitId: z.literal(DISCLOSE_RECIPIENT_CIRCUIT_ID),
  refE: paymentRef,
  proof: z.string().regex(/^(0x)?([0-9a-f]{2})+$/i),
  rDisc: point,
  vTildeDisc: field,
});
const proofSchema: z.ZodType<ReceivedProof> = z.union([salaryProof, disclosureProof]);

/** Reads JSON text that should match `schema`; `null` when it does not. */
function parseJson<T>(schema: z.ZodType<T>, text: string): T | null {
  try {
    return schema.safeParse(JSON.parse(text)).data ?? null;
  } catch {
    return null;
  }
}

/** Reads a request as it was pasted; `null` when it is not one. */
export const parseRequest = (text: string) => parseJson(requestSchema, text);

/** A short number for a request, which two people compare to be sure that nobody swapped it on its way. */
export const requestCheckNumber = ({ nu, pR }: DisclosureRequest): string =>
  checkNumber([nu, pR.x, pR.y].join(" ").toLowerCase());

/** Reads the request saved in this browser; a damaged one counts as none, so a new one can be made. */
export const parsePending = (text: string | null) =>
  text === null ? null : parseJson(pendingSchema, text);

/** Reads a pasted proof that a payment was received; `null` when it is anything else. */
export const parseProof = (text: string) => parseJson(proofSchema, text);

const WRONG_PROOF =
  "This proof does not answer the request above. Ask for a new proof made from this request.";
const VERIFY_ERRORS: Record<DisclosureVerifyError["stage"], string> = {
  "vk-pinning": "The proof checker did not load correctly. Reload the page and try again.",
  "resolve-event": "The payment this proof names was not found on Stellar testnet.",
  "resolve-account": "The account this payment went to was not found on Stellar testnet.",
  "verify-proof": WRONG_PROOF,
  decrypt: WRONG_PROOF,
};

/** The error to show for a failed check; anything other than a refused proof is passed on as it is. */
export const verifyError = (error: unknown) =>
  error instanceof DisclosureVerifyError ? new Error(VERIFY_ERRORS[error.stage]) : error;
