import { Address, Horizon, Networks, scValToNative, xdr, type rpc } from "@stellar/stellar-sdk";
import { ChainClient } from "stellar-confidential-token-sdk";

import testnetDeployment from "../deployments/testnet.json";
import {
  SALARY_EVENTS,
  SPENDER_TRANSFER_EVENT,
  spenderTransfer,
  type SalaryEventValue,
} from "../salary-event";
import { repeatLostReads } from "./http";

/** The servers and passphrase of one Stellar network. */
export type Network = {
  rpcUrl: string;
  horizonUrl: string;
  passphrase: string;
  /** Creates and funds test accounts; absent where XLM has a value. */
  friendbotUrl?: string;
};

/** Stellar's test network, where XLM is free. */
export const TESTNET: Network = {
  rpcUrl: "https://soroban-testnet.stellar.org",
  horizonUrl: "https://horizon-testnet.stellar.org",
  friendbotUrl: "https://friendbot.stellar.org",
  passphrase: Networks.TESTNET,
};

/** Contract IDs of one Sealary deployment, written by `scripts/deployment/deploy.ts`. */
export type Deployment = {
  /** The confidential token (cUSDC) that wraps `underlying`. */
  token: string;
  verifier: string;
  auditorRegistry: string;
  /** The Stellar Asset Contract of the public currency. */
  underlying: string;
  /** The classic asset behind `underlying`: Circle's USDC on the live deployment. */
  usdc: { code: string; issuer: string };
  /** Creates Sealary accounts that run the code `accountWasmHash`. */
  accountFactory: string;
  accountWasmHash: string;
  payrollWasmHash: string;
  budgetWasmHash: string;
  /** The Stellar address that Sealary's fees go to. */
  treasury: string;
  /** What a company pays for each salary, in stroops of private USDC, fixed in the token. Its next deposit fees are lower
  by as much. */
  salaryFee: string;
  /** The fee on USDC that enters a private balance, fixed in the token: hundredths of a percent. */
  depositFeeBps: number;
  /** Seconds after which a company may take back a salary of someone who never signed in, fixed in the token. */
  takeBackAfter: number;
  /** Receives USDC from other chains; written by `scripts/deployment/deploy-bridge.ts`. */
  bridge: {
    contract: string;
    /** Circle's `MessageTransmitter`, which the bridge calls. */
    transmitter: string;
    /** Sealary's fee, fixed in the contract: hundredths of a percent, and at least `minFee` stroops. */
    feeBps: number;
    minFee: string;
  };
  /** First ledger the token existed at; event scans start here. */
  fromLedger: number;
};

/** The live testnet deployment. */
export const DEPLOYMENT: Deployment = testnetDeployment;

/** Horizon's cursor for the start of a deployment. A cursor holds the ledger in its upper 32 bits and the place in that
ledger in the lower ones. */
export const horizonStart = ({ fromLedger }: Deployment): bigint => BigInt(fromLedger) << 32n;

/** How long one RPC or Horizon request may take; without it a stalled connection hangs forever. */
const REQUEST_TIMEOUT_MS = 30_000;

/** The most ledger entries the RPC returns at a time. */
export const ENTRIES_PER_READ = 200;

/** Makes `server` return each event of a salary of `token` as the `spender_transfer` event it stands for. */
function readSalaryEvents(server: rpc.Server, token: string): void {
  const getEvents = server.getEvents.bind(server);
  const tokenAddress = new Address(token).toScVal();
  server.getEvents = async (request) => {
    const page = await getEvents(request);
    const events = page.events.map((event) => {
      const [topic, ...people] = event.topic;
      const name = topic?.type === "scvSymbol" ? topic.value : "";
      if (event.contractId?.contractId() !== token || !Object.hasOwn(SALARY_EVENTS, name))
        return event;
      const value = scValToNative(event.value) as SalaryEventValue;
      const { topics, fields } = spenderTransfer(name, people, tokenAddress, value);
      const entries = Object.entries(fields).map(
        ([key, field]) =>
          new xdr.ScMapEntry({
            key: xdr.ScVal.scvSymbol(key),
            val: xdr.ScVal.scvBytes(field),
          }),
      );
      return {
        ...event,
        topic: [xdr.ScVal.scvSymbol(SPENDER_TRANSFER_EVENT), ...topics],
        value: xdr.ScVal.scvMap(entries),
      };
    });
    return { ...page, events };
  };
}

/** Reads and writes one Sealary deployment; without arguments, the live one on testnet. */
export class SealaryClient extends ChainClient {
  readonly horizon: Horizon.Server;

  constructor(
    readonly deployment: Deployment = DEPLOYMENT,
    readonly network: Network = TESTNET,
    /** Gets the hash of each transaction just before it goes out, so a record of it survives whatever happens next. The hash
    of one that a relayer sends comes only once it has succeeded. */
    readonly onSend?: (hash: string) => void,
  ) {
    super({
      rpcUrl: network.rpcUrl,
      networkPassphrase: network.passphrase,
      contracts: {
        token: deployment.token,
        verifier: deployment.verifier,
        auditor: deployment.auditorRegistry,
      },
    });
    this.horizon = new Horizon.Server(network.horizonUrl);
    /** The Stellar SDK's servers ignore a `timeout` option; their HTTP clients honour this one. */
    this.server.httpClient.defaults.timeout = REQUEST_TIMEOUT_MS;
    this.horizon.httpClient.defaults.timeout = REQUEST_TIMEOUT_MS;
    repeatLostReads(this.server.httpClient);
    repeatLostReads(this.horizon.httpClient);
    readSalaryEvents(this.server, deployment.token);
  }
}
