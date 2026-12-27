import { Keypair, StrKey } from "@stellar/stellar-sdk";
import { randomBytes } from "node:crypto";
import {
  H,
  addressToField,
  deriveKeys,
  ecdh,
  encryptAmount,
  randomScalar,
  scalarMul,
} from "stellar-confidential-token-sdk";

import { ownerNumber, paymentCodeKeys } from "../src/account/payment-code";
import { claimWitness } from "../src/salaries/claim";
import { leafOf, openSalary, salaryTarget } from "../src/salaries/salary-key";
import { SalaryList, personLeaf } from "../src/salaries/salary-list";

const contract = (): string => StrKey.encodeContract(randomBytes(32));

/** Where the made-up person and their salary are in lists that also hold others. */
const PERSON_INDEX = 1;
const SALARY_INDEX = 3;

/** A made-up company pays a made-up person, who claims the salary: the inputs of the claim's proof, and what the token gets
with it. */
export async function sampleClaim(amount: bigint): Promise<ReturnType<typeof claimWitness>> {
  const [token, company, address] = [contract(), contract(), contract()];
  const person = Keypair.random().publicKey();
  const accountRoot = randomBytes(64);
  const readingKey = randomScalar();
  const paidAt = 1_800_000_000;

  const [ephemeral, sigma] = [randomScalar(), randomScalar()];
  const { viewingKey } = salaryTarget(person, readingKey, ephemeral);
  const vTilde = encryptAmount(amount, ecdh(ephemeral, viewingKey), sigma);
  const opened = openSalary(readingKey, { rE: scalarMul(ephemeral, H), vTilde, sigma });

  const people = [randomScalar(), randomScalar(), randomScalar()];
  people[PERSON_INDEX] = personLeaf(person, ownerNumber(paymentCodeKeys(accountRoot).owner));
  const salaries = [randomScalar(), randomScalar(), 0n, 0n, randomScalar()];
  salaries[SALARY_INDEX] = leafOf(opened, { company, person, paidAt });

  const lists = { people: await SalaryList.of(people), salaries: await SalaryList.of(salaries) };
  const keys = deriveKeys(randomScalar(), addressToField(address));
  return claimWitness({
    token,
    secrets: { owner: person, accountRoot, address, keys },
    auditorSecret: randomScalar(),
    lists,
    salary: { company, index: SALARY_INDEX, paidAt },
    opened,
  });
}
