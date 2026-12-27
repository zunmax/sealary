import { Address, StrKey } from "@stellar/stellar-sdk";
import { sha256 } from "@noble/hashes/sha2.js";
import {
  fromBytesBE,
  pointCoords,
  poseidonWithDomain,
  type KeyPair,
} from "stellar-confidential-token-sdk";

import { concatBytes } from "../crypto/encryption";

/** The two lists of `contracts/token` that a claim is proven against: who joined, and what was paid. */

/** Levels of both trees; must equal `DEPTH` in `circuits/claim` and `contracts/token`. */
export const LIST_DEPTH = 24;

/** What each hash is for; must equal the numbers in `circuits/claim`. */
const PERSON = 1002n;
const LOCK = 1003n;
const SALARY = 1004n;
const NODE = 1005n;

/** A key has up to 256 bits and a number of the circuit fewer than 254, so each half is a number of its own. */
export function keyHalves(person: string): [bigint, bigint] {
  const key = StrKey.decodeEd25519PublicKey(person);
  return [fromBytesBE(key.subarray(0, 16)), fromBytesBE(key.subarray(16))];
}

/** The SHA-256 hash of `data` without its first byte, like `hash_as_number` in `contracts/token`. */
export function hashAsNumber(data: Uint8Array): bigint {
  return fromBytesBE(sha256(data).subarray(1));
}

export const addressXdr = (address: string): Uint8Array => new Address(address).toScVal().toXdr();

/** The leaf of the Stellar address `person`, whose payment code names `owner`. */
export const personLeaf = (person: string, owner: bigint): bigint =>
  poseidonWithDomain(PERSON, [...keyHalves(person), owner]);

/** What locks a salary to the Stellar address `person`. Without the `salt`, nobody can tell whose it is. */
export const salaryLock = (person: string, salt: bigint): bigint =>
  poseidonWithDomain(LOCK, [...keyHalves(person), salt]);

/** Stands for the account `company` that paid a salary, and the Unix time of the payment. */
export function salaryOrigin(company: string, paidAt: number): bigint {
  const time = new Uint8Array(8);
  new DataView(time.buffer).setBigUint64(0, BigInt(paidAt));
  return hashAsNumber(concatBytes(addressXdr(company), time));
}

/** The leaf of a salary with this `commitment` to its amount. */
export function salaryLeaf(commitment: KeyPair["Y"], lock: bigint, origin: bigint): bigint {
  const { x, y } = pointCoords(commitment);
  return poseidonWithDomain(SALARY, [x, y, lock, origin]);
}

const node = (left: bigint, right: bigint): bigint => poseidonWithDomain(NODE, [left, right]);

/** The hash of an empty part of a tree at each level, from the leaves up. */
const EMPTY = Array.from({ length: LIST_DEPTH }).reduce<bigint[]>(
  (levels) => [...levels, node(levels.at(-1) ?? 0n, levels.at(-1) ?? 0n)],
  [0n],
);
const emptyAt = (level: number): bigint => EMPTY[level] ?? 0n;

/** One hash takes about 0.2 ms, so the page gets a turn after this many. */
const HASHES_PER_TURN = 100;

/** A leaf's place in a list: its index, and its neighbours on the way to the root. */
export type ListPlace = { index: number; path: bigint[] };

/** One of the two lists as a Merkle tree. A leaf that was taken out is 0. */
export class SalaryList {
  private constructor(private readonly levels: bigint[][]) {}

  static async of(leaves: bigint[]): Promise<SalaryList> {
    const levels = [leaves];
    let hashes = 0;
    for (let level = 0; level < LIST_DEPTH; level++) {
      const below = levels[level] ?? [];
      const above: bigint[] = [];
      for (let i = 0; i < below.length; i += 2) {
        above.push(node(below[i] ?? emptyAt(level), below[i + 1] ?? emptyAt(level)));
        hashes += 1;
        if (hashes % HASHES_PER_TURN === 0) await new Promise((resolve) => setTimeout(resolve));
      }
      levels.push(above);
    }
    return new SalaryList(levels);
  }

  get root(): bigint {
    return this.levels[LIST_DEPTH]?.[0] ?? emptyAt(LIST_DEPTH);
  }

  /** Where the first leaf that equals `leaf` is; `null` when there is none. */
  find(leaf: bigint): ListPlace | null {
    const index = this.levels[0]?.indexOf(leaf) ?? -1;
    return index < 0 ? null : this.place(index);
  }

  place(index: number): ListPlace {
    const path = Array.from({ length: LIST_DEPTH }, (_, level) => {
      const neighbour = Math.floor(index / 2 ** level) ^ 1;
      return this.levels[level]?.[neighbour] ?? emptyAt(level);
    });
    return { index, path };
  }
}
