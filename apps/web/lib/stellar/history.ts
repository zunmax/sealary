import { SealaryClient, type History } from "@sealary/sdk";
import { INDEXER_URL } from "./config";

/** Reads Stellar testnet and, when set, the Sealary indexer for history older than the RPC keeps. Needs no wallet. */
export const openHistory = (): History => ({
  client: new SealaryClient(),
  indexerUrl: INDEXER_URL,
});
