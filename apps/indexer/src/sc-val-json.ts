import { Address, scValToNative, type xdr } from "@stellar/stellar-sdk";

const hex = (bytes: Uint8Array): string => Buffer.from(bytes).toString("hex");

/** An ScVal as the JSON the confidential-token SDK's indexer parser reads: tagged objects, bytes as hex, 128-bit integers
as decimal strings, `Void` as `null`. */
export function scValJson(v: xdr.ScVal): unknown {
  switch (v.type) {
    case "scvSymbol":
      return { symbol: v.value };
    case "scvAddress":
      return { address: Address.fromScVal(v).toString() };
    case "scvBytes":
      return { bytes: hex(v.bytes.value) };
    case "scvString":
      return { string: v.value };
    case "scvBool":
      return { bool: v.value };
    case "scvVoid":
      return null;
    case "scvU32":
      return { u32: v.u32 };
    case "scvI32":
      return { i32: v.i32 };
    case "scvU64":
      return { u64: String(scValToNative(v)) };
    case "scvI64":
      return { i64: String(scValToNative(v)) };
    case "scvU128":
      return { u128: String(scValToNative(v)) };
    case "scvI128":
      return { i128: String(scValToNative(v)) };
    case "scvVec":
      return { vec: (v.vec ?? []).map(scValJson) };
    case "scvMap":
      return {
        map: (v.map ?? []).map(({ key, val }) => ({ key: scValJson(key), val: scValJson(val) })),
      };
    default:
      return { xdr: v.toXdr("base64") };
  }
}
