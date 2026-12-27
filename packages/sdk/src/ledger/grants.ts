import { hkdf } from "@noble/hashes/hkdf.js";
import { sha256, sha512 } from "@noble/hashes/sha2.js";
import { ml_kem768_x25519 } from "@noble/post-quantum/hybrid.js";
import { auditorPublicKey, type ChainClient } from "stellar-confidential-token-sdk";
import { z } from "zod";

import { ownAuditor, rotateAuditorCall } from "../account/auditor";
import { AccountClient, type VaultChange } from "../account/contract-account";
import { auditorSecret, type AccountSecrets } from "../account/keys";
import { checkNumber } from "../crypto/check-number";
import {
  base64url,
  concatBytes,
  decrypt,
  encrypt,
  fromBase64url,
  fromHex,
  toHex,
  utf8,
} from "../crypto/encryption";
import {
  directoryChanges,
  notesKey,
  openBlob,
  ownerKey,
  sealBlob,
  vaultSlot,
} from "../payroll/vault";
import { parseJsonBytes } from "../stellar/outside-data";
import type { Actor } from "../stellar/tx";

const ACCESS_DOMAIN = "sealary/access/v1/x-wing";
const ACCESS_CODE_PREFIX = "sealary-access-1";
const GRANT_DOMAIN = "sealary/grant/v1";
const GRANT_VERSION = 1;
const XWING_PUBLIC_KEY_BYTES = 1216;
const XWING_CIPHERTEXT_BYTES = 1120;

const grantsSlot = (token: string): Uint8Array => vaultSlot(token, "grants");

/** An X-Wing key pair (ML-KEM-768 with X25519). The access code that someone hands to an owner is the public key. */
export type AccessKeys = { publicKey: Uint8Array; secretKey: Uint8Array };

/** Access keys come from the holder's account root, so they can be rebuilt on any device and outlive a token redeploy. */
export const accessKeysFromRoot = (root: Uint8Array): AccessKeys =>
  ml_kem768_x25519.keygen(hkdf(sha512, root, utf8(ACCESS_DOMAIN), new Uint8Array(), 32));

/** The access code of `publicKey`, as text to send to an owner. */
export const encodeAccessCode = ({ publicKey }: Pick<AccessKeys, "publicKey">): string =>
  `${ACCESS_CODE_PREFIX}:${base64url(publicKey)}`;

/** The public key in an access code; `null` when the text is not one. */
export function decodeAccessCode(text: string): Uint8Array | null {
  const [prefix, body, ...rest] = text.trim().split(":");
  if (prefix !== ACCESS_CODE_PREFIX || !body || rest.length > 0) return null;
  const publicKey = fromBase64url(body);
  return publicKey?.length === XWING_PUBLIC_KEY_BYTES ? publicKey : null;
}

function requireAccessCode(text: string): Uint8Array {
  const publicKey = decodeAccessCode(text);
  if (!publicKey) throw new Error("This is not a Sealary access code.");
  return publicKey;
}

const accessId = (publicKey: Uint8Array): Uint8Array =>
  sha256(concatBytes(utf8("sealary/access/v1/id"), publicKey));

/** A short number for the whole of an access code, which two people compare to be sure that nobody swapped the code. */
export const accessCheckNumber = (codeText: string): string =>
  checkNumber(encodeAccessCode({ publicKey: requireAccessCode(codeText) }));

/** Where `owner` stores the grant for an access code. Only someone who knows the code can find it, and nothing shows that
two owners have the same accountant. */
export const grantSlot = (token: string, owner: string, publicKey: Uint8Array): Uint8Array =>
  sha256(concatBytes(utf8(`sealary/vault/v1/${token}/${owner}/grant/`), accessId(publicKey)));

/** What a grantee receives: every auditor secret up to `epoch`, so they read the owner's history through that epoch, and
the notes key of `epoch`. */
export type Grant = {
  owner: string;
  auditorId: number;
  epoch: number;
  auditorSecrets: bigint[];
  notesKey: Uint8Array;
};

/** A grant as it is stored: numbers too large for JSON and bytes are hex text. */
const storedGrant = z.object({
  v: z.literal(1),
  owner: z.string(),
  auditorId: z.number(),
  epoch: z.number(),
  auditorSecrets: z.array(z.string()),
  notesKey: z.string(),
});

function encodeGrant(g: Grant): Uint8Array {
  return utf8(
    JSON.stringify({
      v: 1,
      owner: g.owner,
      auditorId: g.auditorId,
      epoch: g.epoch,
      auditorSecrets: g.auditorSecrets.map((k) => k.toString(16)),
      notesKey: toHex(g.notesKey),
    } satisfies z.infer<typeof storedGrant>),
  );
}

function decodeGrant(bytes: Uint8Array): Grant {
  const raw = parseJsonBytes(storedGrant, bytes);
  if (raw.auditorSecrets.length !== raw.epoch + 1)
    throw new Error("This grant uses an unknown format.");
  return {
    owner: raw.owner,
    auditorId: raw.auditorId,
    epoch: raw.epoch,
    auditorSecrets: raw.auditorSecrets.map((k) => BigInt(`0x${k}`)),
    notesKey: fromHex(raw.notesKey),
  };
}

function grantFor(secrets: AccountSecrets, auditorId: number, epoch: number): Grant {
  return {
    owner: secrets.address,
    auditorId,
    epoch,
    auditorSecrets: Array.from({ length: epoch + 1 }, (_, e) => auditorSecret(secrets.root, e)),
    notesKey: notesKey(secrets.root, epoch),
  };
}

function grantKey(
  sharedSecret: Uint8Array,
  h: Uint8Array,
  kemPart: Uint8Array,
  id: Uint8Array,
): Uint8Array {
  return hkdf(sha256, sharedSecret, utf8(GRANT_DOMAIN), concatBytes(h, kemPart, id), 32);
}

const grantAad = (owner: string, id: Uint8Array, h: Uint8Array, kemPart: Uint8Array) =>
  concatBytes(utf8(`${GRANT_DOMAIN}|${owner}|`), id, h, kemPart);

/** Seals `grant` to the holder of `publicKey`. This is always post-quantum, even when the owner's signatures are not, because
a grant stays public on chain for good. Layout: version | X-Wing output | nonce | AES-256-GCM. */
export async function sealGrant(grant: Grant, publicKey: Uint8Array): Promise<Uint8Array> {
  const id = accessId(publicKey);
  const { cipherText: kemPart, sharedSecret } = ml_kem768_x25519.encapsulate(publicKey);
  const h = Uint8Array.of(GRANT_VERSION);
  const sealed = await encrypt(
    grantKey(sharedSecret, h, kemPart, id),
    grantAad(grant.owner, id, h, kemPart),
    encodeGrant(grant),
  );
  return concatBytes(h, kemPart, sealed);
}

/** Opens what {@link sealGrant} sealed to the holder of `keys`. Throws when the grant is for another account than `owner`. */
export async function openGrant(blob: Uint8Array, keys: AccessKeys, owner: string): Promise<Grant> {
  if (blob[0] !== GRANT_VERSION) throw new Error("This grant uses an unknown format.");
  const h = blob.subarray(0, 1);
  const kemPart = blob.subarray(1, 1 + XWING_CIPHERTEXT_BYTES);
  const sharedSecret = ml_kem768_x25519.decapsulate(kemPart, keys.secretKey);
  const id = accessId(keys.publicKey);
  const grant = decodeGrant(
    await decrypt(
      grantKey(sharedSecret, h, kemPart, id),
      grantAad(owner, id, h, kemPart),
      blob.subarray(1 + XWING_CIPHERTEXT_BYTES),
    ),
  );
  if (grant.owner !== owner) throw new Error("This grant was made for another account.");
  return grant;
}

/** One person the owner has shared their books with; kept encrypted with a key only the owner holds. */
const grantRecord = z.object({ label: z.string(), code: z.string(), addedAt: z.number() });
export type GrantRecord = z.infer<typeof grantRecord>;

/** Everyone the owner currently shares their books with, and the stored value it was read from. */
async function readGrants(
  client: ChainClient,
  secrets: AccountSecrets,
): Promise<{ stored: Uint8Array | null; grants: GrantRecord[] }> {
  const slot = grantsSlot(client.cfg.contracts.token);
  const stored = await new AccountClient(client, secrets.address).get(slot);
  if (!stored) return { stored, grants: [] };
  const plain = await openBlob(ownerKey(secrets.root), secrets.address, slot, stored);
  return { stored, grants: parseJsonBytes(z.array(grantRecord), plain) };
}

/** Everyone the owner currently shares their books with. */
export const listGrants = async (
  client: ChainClient,
  secrets: AccountSecrets,
): Promise<GrantRecord[]> => (await readGrants(client, secrets)).grants;

async function grantsChange(
  client: ChainClient,
  secrets: AccountSecrets,
  before: Uint8Array | null,
  grants: GrantRecord[],
): Promise<VaultChange> {
  const slot = grantsSlot(client.cfg.contracts.token);
  return {
    key: slot,
    before,
    after: await sealBlob(
      ownerKey(secrets.root),
      0,
      secrets.address,
      slot,
      utf8(JSON.stringify(grants)),
    ),
  };
}

/** Shares the account's books with the holder of `codeText`: amounts through the current epoch and the company's notes.
One transaction. */
export async function grantAccess(
  client: ChainClient,
  actor: Actor,
  secrets: AccountSecrets,
  codeText: string,
  label: string,
): Promise<void> {
  const publicKey = requireAccessCode(codeText);
  const code = encodeAccessCode({ publicKey });
  const account = new AccountClient(client, secrets.address);
  /** Read before the epoch: a revoke in between rewrites this list, so granting access to the old epoch then conflicts. */
  const { stored, grants } = await readGrants(client, secrets);
  const { auditorId, epoch } = await ownAuditor(client, secrets);
  const others = grants.filter((g) => g.code !== code);
  const changes: VaultChange[] = [
    await account.replace(
      grantSlot(client.cfg.contracts.token, secrets.address, publicKey),
      await sealGrant(grantFor(secrets, auditorId, epoch), publicKey),
    ),
    await grantsChange(client, secrets, stored, [...others, { label, code, addedAt: Date.now() }]),
  ];
  await account.apply(actor, [], changes, "Granting access");
}

/** Stops sharing with the holder of `codeText`, in one transaction: the auditor key moves to a new epoch, the notes and
every other grant are sealed again for it, and the revoked grant is deleted. Does nothing when this code has no access.
Past activity stays readable to the revoked holder, since its ciphertexts are public on chain forever. */
export async function revokeAccess(
  client: ChainClient,
  actor: Actor,
  secrets: AccountSecrets,
  codeText: string,
): Promise<void> {
  const publicKey = requireAccessCode(codeText);
  const account = new AccountClient(client, secrets.address);
  const slotOf = (key: Uint8Array) => grantSlot(client.cfg.contracts.token, secrets.address, key);
  const { stored, grants } = await readGrants(client, secrets);
  const remaining = grants.filter((g) => g.code !== encodeAccessCode({ publicKey }));
  if (remaining.length === grants.length) return;
  const { auditorId, epoch: current } = await ownAuditor(client, secrets);
  const epoch = current + 1;
  const grant = grantFor(secrets, auditorId, epoch);
  const directory = await directoryChanges(client, secrets, (current) => current, epoch);
  const resealed = await Promise.all(
    remaining.map(async (record) => {
      const other = requireAccessCode(record.code);
      return account.replace(slotOf(other), await sealGrant(grant, other));
    }),
  );
  const changes = [
    ...directory,
    ...resealed,
    await account.replace(slotOf(publicKey), null),
    await grantsChange(client, secrets, stored, remaining),
  ];
  const rotate = rotateAuditorCall(
    client,
    secrets.address,
    auditorId,
    auditorSecret(secrets.root, epoch),
  );
  await account.apply(actor, [rotate], changes, "Revoking access");
}

/** The grant `owner` sealed for the holder of `keys`; `null` when there is none (never granted, or revoked). */
export async function receivedGrant(
  client: ChainClient,
  owner: string,
  keys: AccessKeys,
): Promise<Grant | null> {
  const blob = await new AccountClient(client, owner).get(
    grantSlot(client.cfg.contracts.token, owner, keys.publicKey),
  );
  return blob ? openGrant(blob, keys, owner) : null;
}

/** Whether `grant` still matches the owner's auditor key on chain; it stops matching after a revoke. */
export async function grantIsCurrent(client: ChainClient, grant: Grant): Promise<boolean> {
  const newest = grant.auditorSecrets.at(-1);
  if (newest === undefined) return false;
  const onChain = await client.auditorKey(grant.auditorId);
  return onChain.equals(auditorPublicKey(newest));
}
