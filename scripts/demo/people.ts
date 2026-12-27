/** Who takes part in the demo, and what they share. Every wallet is new, and its keys stay in memory. */
import { Keypair } from "@stellar/stellar-sdk";
import {
  AccountEngine,
  type AccountSecrets,
  type History,
  PayrollClient,
  type SalariesProver,
  type SealaryClient,
  friendbot,
  payrollAddress,
  unlockAccount,
} from "@sealary/sdk";
import { type CircuitProver, MemoryStore, type Signer, keypairSigner } from "@sealary/sdk/token";

import type { Reporter } from "./output";

const STROOPS = 10_000_000n;
export const toStroops = (usdc: number): bigint => BigInt(usdc) * STROOPS;

/** What every part of the demo uses. */
export type Context = {
  reporter: Reporter;
  client: SealaryClient;
  history: History;
  relayerUrl: string;
  provers: {
    register: CircuitProver;
    setSpender: CircuitProver;
    salaries: SalariesProver;
    claim: CircuitProver;
    withdraw: CircuitProver;
  };
};

/** Someone with a wallet, and the Sealary account that belongs to it. */
type Person = { wallet: Keypair; signer: Signer; secrets: AccountSecrets };

export type Company = Person & { engine: AccountEngine; payroll: PayrollClient };
export type Employee = Person & { engine: AccountEngine };
export type People = {
  company: Company;
  employee: Employee;
  /** Signs one message and never uses Stellar, so there is no address of theirs to show. */
  accountant: Person;
  receiver: Signer;
  stranger: Signer;
};

const signerOf = ({ network }: SealaryClient, wallet: Keypair): Signer =>
  keypairSigner(wallet.secret(), network.passphrase);

async function personOf({ client }: Context): Promise<Person> {
  const wallet = Keypair.random();
  const secrets = await unlockAccount(
    client,
    async (message) => wallet.signMessage(message),
    wallet.publicKey(),
  );
  return { wallet, signer: signerOf(client, wallet), secrets };
}

/** Makes the wallets and shows them. The employee's gets no XLM, so it never exists on Stellar. */
export async function meetPeople(context: Context): Promise<People> {
  const { client, history, reporter } = context;
  const [company, employee, accountant] = await Promise.all([
    personOf(context),
    personOf(context),
    personOf(context),
  ]);
  const receiver = signerOf(client, Keypair.random());
  const stranger = signerOf(client, Keypair.random());
  await Promise.all(
    [company.signer, receiver, stranger].map((signer) =>
      friendbot(client.network, signer.publicKey),
    ),
  );

  reporter.heading("Wallets and accounts of this run");
  reporter.account({
    name: "Company's wallet",
    address: company.signer.publicKey,
    about: "A new wallet with test XLM. It pays the company's gas.",
  });
  reporter.account({
    name: "Company's account",
    address: company.secrets.address,
    about: "The Sealary account that holds the company's private balance.",
  });
  reporter.account({
    name: "Employee's wallet",
    address: employee.signer.publicKey,
    about:
      "The address that the company pays. It never gets XLM, so Stellar Expert does not know it.",
  });
  reporter.account({
    name: "Employee's account",
    address: employee.secrets.address,
    about:
      "The Sealary account that the salary goes to. Nothing on Stellar links it to the wallet.",
  });
  reporter.account({
    name: "Receiving wallet",
    address: receiver.publicKey,
    about: "An ordinary wallet, to which the employee sends public USDC.",
  });
  reporter.account({
    name: "Stranger's wallet",
    address: stranger.publicKey,
    about: "It tries to take the employee's salary.",
  });

  const { token } = client.deployment;
  const payrollId = payrollAddress(company.signer.publicKey, token, client.network.passphrase);
  return {
    company: {
      ...company,
      engine: new AccountEngine(history, company.secrets, new MemoryStore()),
      payroll: new PayrollClient(client, payrollId),
    },
    employee: {
      ...employee,
      engine: new AccountEngine(history, employee.secrets, new MemoryStore()),
    },
    accountant,
    receiver,
    stranger,
  };
}
