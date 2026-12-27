import assert from "node:assert/strict";
import { test } from "node:test";
import { Address, StrKey, nativeToScVal, xdr } from "@stellar/stellar-sdk";

import { base64url, concatBytes, encrypt, utf8 } from "../crypto/encryption";
import { SealaryClient } from "../stellar/network";
import { contractStruct } from "../stellar/tx";
import { BudgetClient } from "./budget";
import { parseAgentKey } from "./budget-keys";

const address = (seed: number) => StrKey.encodeContract(new Uint8Array(32).fill(seed));
const [CONTRACT, ANN, OMAR] = [address(1), address(2), address(3)];
const contract = new Address(CONTRACT).toScAddress();

/** A receipt as the contract stores it. */
type Stored = { payee: string; paidAt: number; note: Uint8Array };

/** A budget whose contract holds `receipts`. */
function budgetWith(receipts: (keys: { notes: Uint8Array }) => Promise<Stored[]>) {
  const client = new SealaryClient();
  const seed = new Uint8Array(32).fill(5);
  const agentKey = `budget_${base64url(concatBytes(seed, StrKey.decodeContract(CONTRACT)))}`;
  const keys = parseAgentKey(client, agentKey) ?? assert.fail();
  const stored = receipts(keys);
  client.simulate = async () => xdr.ScVal.scvU32((await stored).length);
  client.server.getLedgerEntries = async () => ({
    latestLedger: 1,
    entries: (await stored).map(({ payee, paidAt, note }, number) => {
      const key = xdr.ScVal.scvVec([xdr.ScVal.scvSymbol("Receipt"), xdr.ScVal.scvU32(number)]);
      const durability = xdr.ContractDataDurability.temporary;
      const val = contractStruct({
        note: xdr.ScVal.scvBytes(note),
        paid_at: nativeToScVal(BigInt(paidAt), { type: "u64" }),
        payee: new Address(payee).toScVal(),
      });
      const ext = xdr.ExtensionPoint.v0();
      return {
        key: xdr.LedgerKey.contractData(
          new xdr.LedgerKeyContractData({ contract, key, durability }),
        ),
        val: xdr.LedgerEntryData.contractData(
          new xdr.ContractDataEntry({ ext, contract, key, durability, val }),
        ),
      };
    }),
  });
  return new BudgetClient(client, keys);
}

test("a receipt that nobody can read hides neither the others nor the person it is for", async () => {
  const now = Math.floor(Date.now() / 1000);
  const seal = (key: Uint8Array, payee: string, note: unknown) =>
    encrypt(
      key,
      utf8(`sealary/budget/v1|${CONTRACT}|payment|${payee}`),
      utf8(JSON.stringify(note)),
    );
  const budget = budgetWith(async ({ notes }) => [
    { payee: ANN, paidAt: now, note: await seal(notes, ANN, { amount: "15", reference: "May" }) },
    { payee: OMAR, paidAt: now, note: new Uint8Array(40).fill(9) },
    {
      payee: OMAR,
      paidAt: now,
      note: await seal(notes, OMAR, { amount: "20", reference: "June" }),
    },
    { payee: ANN, paidAt: now, note: await seal(notes, ANN, { amount: "7", reference: "June" }) },
  ]);
  const receipts = await budget.receipts();
  assert.deepEqual(receipts.get(0), {
    employee: ANN,
    paidAt: now,
    note: { amount: 15n, reference: "May" },
  });
  assert.deepEqual(receipts.get(1), { employee: OMAR, paidAt: now, note: null });
  assert.deepEqual(
    await budget.paidThisMonth(),
    new Map([
      [ANN, 22n],
      [OMAR, null],
    ]),
  );
});
