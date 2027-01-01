import {
  bridgeFee,
  circleFeeBps,
  circleFeeLimit,
  sourceBalance,
  sourceChain,
  type AgentToolInput,
} from "@sealary/sdk";
import { bridgeAmountError, bridgeUsdc } from "@/lib/bridge-transfer";
import { connectedEthereumWallet } from "@/lib/ethereum-wallets";
import {
  deliver,
  forgetTransfer,
  markArrivals,
  parseTransfers,
  recordTransfer,
  transfersKey,
} from "@/lib/stellar/transfers";
import { WALLET_SIGNS, amountOf, usdc, type AgentApp, type Plan } from "./app";

/** Circle's number for each network an agent can name. */
const NETWORKS: Record<AgentToolInput<"bridge_usdc">["network"], number> = {
  ethereum: 0,
  arbitrum: 3,
  base: 6,
  arc: 26,
};

export async function bridgeFromNetwork(
  { session, side }: AgentApp,
  input: AgentToolInput<"bridge_usdc">,
): Promise<Plan> {
  const chain = sourceChain(NETWORKS[input.network]);
  if (!chain) throw new Error(`USDC cannot be bridged from ${input.network}.`);
  const source = await connectedEthereumWallet();
  if (!source)
    throw new Error(
      `No Ethereum wallet is connected. Ask the user to open the Wallet page, ${side === "employer" ? `select the USDC button, then ${chain.name}` : "select Bridge under Your money"}, and connect one.`,
    );
  const amount = amountOf(input.amount);
  const [balance, feeBps] = await Promise.all([
    sourceBalance(chain, source.account).catch(() => undefined),
    circleFeeBps(chain),
  ]);
  const error = bridgeAmountError(chain, amount, balance);
  if (error) throw new Error(error);
  const circleFee = circleFeeLimit(amount, feeBps);
  return {
    title: `Bridge USDC from ${chain.name}`,
    approve: `Bridge ${usdc(amount)}`,
    facts: [
      { label: "You send", value: usdc(amount) },
      { label: "From", value: source.account },
      {
        label: "You receive at least",
        value: usdc(amount - circleFee - bridgeFee(session.client, amount - circleFee)),
      },
      { label: "To your wallet", value: session.address },
    ],
    note: "Your Ethereum wallet asks you to approve next.",
    run: async (progress) => {
      let hash = "";
      await bridgeUsdc(
        session,
        {
          source,
          chain,
          amount,
          onSent: (transfer, sent) => {
            hash = transfer.hash;
            recordTransfer(session.address, transfer, sent);
          },
          onFailed: (failed) => forgetTransfer(session.address, failed),
        },
        progress,
      );
      return {
        hash,
        next: "It usually arrives in under 2 minutes. list_transactions shows it when it has.",
      };
    },
  };
}

export async function deliverBridgeTransfer(
  { session }: AgentApp,
  { hash }: AgentToolInput<"deliver_bridge_transfer">,
): Promise<Plan> {
  await markArrivals(session.client, session.address);
  const transfer = parseTransfers(localStorage.getItem(transfersKey(session.address))).find(
    (t) => t.hash.toLowerCase() === hash.toLowerCase(),
  );
  if (!transfer)
    throw new Error(
      "No transfer on the way has this hash. If the user sped it up in their wallet, ask them to select Enter new hash beside the transfer in the history on the Wallet page.",
    );
  if (transfer.hasArrived) throw new Error("This transfer has arrived already.");
  return {
    title: "Deliver a transfer",
    approve: "Deliver now",
    facts: [
      { label: "Amount", value: usdc(BigInt(transfer.amount)) },
      { label: "From", value: sourceChain(transfer.domain)?.name ?? "Another network" },
    ],
    note: `Your wallet pays the network fee. ${WALLET_SIGNS}`,
    run: async (progress) => {
      progress("Delivering");
      await deliver(session.client, session.signer, transfer);
      await markArrivals(session.client, session.address);
    },
  };
}
