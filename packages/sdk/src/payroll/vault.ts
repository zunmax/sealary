import { hkdf } from "@noble/hashes/hkdf.js";
import { sha256, sha512 } from "@noble/hashes/sha2.js";
import { StrKey } from "@stellar/stellar-sdk";
import {
  bigintReplacer,
  le4,
  reviveState,
  type AccountState,
  type ChainClient,
  type StateStore,
} from "stellar-confidential-token-sdk";
import { z } from "zod";

import { ownAuditor } from "../account/auditor";
import { AccountClient, VaultConflict, type VaultChange } from "../account/contract-account";
import { storageKey, type AccountSecrets } from "../account/keys";
import {
  NONCE_BYTES,
  base64url,
  concatBytes,
  decrypt,
  encrypt,
  fromBase64url,
  utf8,
} from "../crypto/encryption";
import { parseJsonBytes } from "../stellar/outside-data";
import type { Actor } from "../stellar/tx";
import type { RunPayment } from "./spender";
import { MAX_COMPANY_LENGTH, MAX_NAME_LENGTH, MAX_ROLE_LENGTH, visibleText } from "./visible-text";

const NOTES_DOMAIN = "sealary/notes/v1";
const OWNER_DOMAIN = "sealary/owner/v1";
const LOCAL_DOMAIN = "sealary/local/v1";
const BLOB_VERSION = 1;
const HEADER_BYTES = 5;

/** The vault key a label is stored under for `token`; labels are public, contents are not. */
export const vaultSlot = (token: string, label: string): Uint8Array =>
  sha256(utf8(`sealary/vault/v1/${token}/${label}`));

const directorySlot = (client: ChainClient): Uint8Array =>
  vaultSlot(client.cfg.contracts.token, "directory");
/** Holds the hash of the stored directory, so that a transaction can require the directory without carrying it. */
const directoryHashSlot = (client: ChainClient): Uint8Array =>
  vaultSlot(client.cfg.contracts.token, "directory-hash");
const runSlot = (client: ChainClient): Uint8Array => vaultSlot(client.cfg.contracts.token, "run");

/** Encrypts the directory in `epoch`; grantees of that epoch receive it. */
export const notesKey = (root: Uint8Array, epoch: number): Uint8Array =>
  hkdf(sha512, root, utf8(NOTES_DOMAIN), le4(epoch), 32);

/** Never shared: encrypts what only the owner reads. */
export const ownerKey = (root: Uint8Array): Uint8Array =>
  hkdf(sha512, root, utf8(OWNER_DOMAIN), new Uint8Array(), 32);

const localKey = (secrets: AccountSecrets, label: string) =>
  hkdf(sha512, secrets.accountRoot, utf8(`${LOCAL_DOMAIN}/${label}`), new Uint8Array(), 32);
const localAad = (secrets: AccountSecrets, label: string) =>
  utf8(`${LOCAL_DOMAIN}/${label}|${secrets.owner}`);

/** Encrypts `plaintext` for keeping in this browser; only the same unlocked wallet opens it. `label` separates uses. */
export async function sealLocal(
  secrets: AccountSecrets,
  label: string,
  plaintext: Uint8Array,
): Promise<string> {
  return base64url(await encrypt(localKey(secrets, label), localAad(secrets, label), plaintext));
}

/** Opens what {@link sealLocal} sealed with the same `label`. */
export async function openLocal(
  secrets: AccountSecrets,
  label: string,
  sealed: string,
): Promise<Uint8Array> {
  const data = fromBase64url(sealed);
  if (!data) throw new Error("This saved value is damaged.");
  return decrypt(localKey(secrets, label), localAad(secrets, label), data);
}

/** The private balance state of `secrets`' account on `token`, kept in `storage` and sealed with the local key: the cached
openings are spending secrets. A value that does not open reads as nothing, so the engine rebuilds it from the chain and
overwrites it. */
export class SealedStateStore implements StateStore {
  private readonly key: string;

  constructor(
    private readonly secrets: AccountSecrets,
    token: string,
    private readonly storage: Pick<Storage, "getItem" | "setItem">,
  ) {
    this.key = storageKey(secrets, `state/${token}`);
  }

  async load(address: string): Promise<AccountState | null> {
    const sealed = this.storage.getItem(this.key);
    if (!sealed) return null;
    try {
      const plain = await openLocal(this.secrets, `state/${address}`, sealed);
      return reviveState(parseJsonBytes(z.record(z.string(), z.unknown()), plain));
    } catch {
      return null;
    }
  }

  async save(state: AccountState): Promise<void> {
    const plain = utf8(JSON.stringify(state, bigintReplacer));
    this.storage.setItem(this.key, await sealLocal(this.secrets, `state/${state.address}`, plain));
  }
}

/** Binds a blob to the account and slot it was written for, so it cannot be copied elsewhere. */
const blobAad = (account: string, slot: Uint8Array, header: Uint8Array) =>
  concatBytes(utf8(`sealary/vault/v1|${account}|`), slot, header);

function header(epoch: number): Uint8Array {
  const h = new Uint8Array(HEADER_BYTES);
  h[0] = BLOB_VERSION;
  new DataView(h.buffer).setUint32(1, epoch);
  return h;
}

/** Layout: version (1) | epoch (4, big-endian) | nonce (12) | AES-256-GCM ciphertext and tag. */
export async function sealBlob(
  key: Uint8Array,
  epoch: number,
  account: string,
  slot: Uint8Array,
  plaintext: Uint8Array,
): Promise<Uint8Array> {
  const h = header(epoch);
  return concatBytes(h, await encrypt(key, blobAad(account, slot, h), plaintext));
}

/** The epoch a blob was sealed in, read from its (authenticated) header. */
function blobEpoch(blob: Uint8Array): number {
  if (blob.length < HEADER_BYTES + NONCE_BYTES || blob[0] !== BLOB_VERSION)
    throw new Error("This note uses an unknown format.");
  return new DataView(blob.buffer, blob.byteOffset, blob.length).getUint32(1);
}

/** Opens what {@link sealBlob} sealed for the same account and slot. */
export async function openBlob(
  key: Uint8Array,
  account: string,
  slot: Uint8Array,
  blob: Uint8Array,
): Promise<Uint8Array> {
  blobEpoch(blob);
  const h = blob.subarray(0, HEADER_BYTES);
  return decrypt(key, blobAad(account, slot, h), blob.subarray(HEADER_BYTES));
}

/** What a company notes about one person. `salary` is their usual pay in stroops. */
export type PersonInfo = {
  name: string;
  role: string;
  salary: bigint;
  /** Their Sealary account, when they told the company. Salaries do not need it, and nothing on chain shows it. */
  account: string | null;
};

/** What a company keeps about itself and its people, by their Stellar address (G-address): encrypted on chain, readable
only with its keys. */
export type Directory = { company: string; people: Record<string, PersonInfo> };

const emptyDirectory = (): Directory => ({ company: "", people: {} });

const shownText = (max: number) => z.string().overwrite((text) => visibleText(text, max));

/** The directory as it is stored: salaries are text, since JSON has no whole numbers that large. One that was shared can
hold any text its owner wrote, so names are cut and cleaned here. */
const storedDirectory = z.object({
  company: shownText(MAX_COMPANY_LENGTH),
  people: z.record(
    z.string(),
    z.object({
      name: shownText(MAX_NAME_LENGTH),
      role: shownText(MAX_ROLE_LENGTH),
      salary: z.string().regex(/^\d+$/),
      account: z
        .string()
        .refine((text) => StrKey.isValidContract(text))
        .nullable(),
    }),
  ),
});

function encodeDirectory(d: Directory): Uint8Array {
  const people = Object.fromEntries(
    Object.entries(d.people).map(([a, p]) => [a, { ...p, salary: p.salary.toString() }]),
  );
  return utf8(JSON.stringify({ company: d.company, people }));
}

function decodeDirectory(bytes: Uint8Array): Directory {
  const raw = parseJsonBytes(storedDirectory, bytes);
  const people = Object.fromEntries(
    Object.entries(raw.people).map(([a, p]) => [a, { ...p, salary: BigInt(p.salary) }]),
  );
  return { company: raw.company, people };
}

/** A directory as it was read, with the hash of what the chain stores of it. */
export type LoadedDirectory = Directory & { hash: Uint8Array };

/** Opens `account`'s directory with the notes key of the epoch it was sealed in; `null` before anything was saved. */
export async function readDirectory(
  client: ChainClient,
  account: string,
  keyFor: (epoch: number) => Uint8Array | null,
): Promise<LoadedDirectory | null> {
  const blob = await new AccountClient(client, account).get(directorySlot(client));
  if (!blob) return null;
  const key = keyFor(blobEpoch(blob));
  if (!key) throw new Error("This access no longer covers the company's notes.");
  const plain = await openBlob(key, account, directorySlot(client), blob);
  return { ...decodeDirectory(plain), hash: sha256(blob) };
}

/** The owner's own directory; the owner can derive every epoch's key. */
export const loadDirectory = (
  client: ChainClient,
  secrets: AccountSecrets,
): Promise<LoadedDirectory | null> =>
  readDirectory(client, secrets.address, (epoch) => notesKey(secrets.root, epoch));

/** Changes nothing, and makes its transaction fail unless the stored directory is still the one that `hash` belongs to. */
export const sameDirectory = (client: ChainClient, hash: Uint8Array): VaultChange => ({
  key: directoryHashSlot(client),
  before: hash,
  after: hash,
});

/** What to make of the directory the chain holds now, which is empty before anything was saved. */
export type DirectoryEdit = (directory: Directory) => Directory;

/** The vault changes that apply `edit` to the owner's directory, sealed for `nextEpoch` or else the current epoch. That
is read last: a revoke in between rewrites the directory too, so these changes then conflict with it. */
export async function directoryChanges(
  client: ChainClient,
  secrets: AccountSecrets,
  edit: DirectoryEdit,
  nextEpoch?: number,
): Promise<VaultChange[]> {
  const slot = directorySlot(client);
  const before = await new AccountClient(client, secrets.address).get(slot);
  const directory = before
    ? decodeDirectory(
        await openBlob(notesKey(secrets.root, blobEpoch(before)), secrets.address, slot, before),
      )
    : emptyDirectory();
  const epoch = nextEpoch ?? (await ownAuditor(client, secrets)).epoch;
  /** An older key belongs to someone whose access was revoked, and only a wrong answer of the server leads to one. */
  const lowest = before ? blobEpoch(before) + (nextEpoch === undefined ? 0 : 1) : 0;
  if (epoch < lowest)
    throw new Error("The server named an old key of this account, so nothing was saved.");
  const after = await sealBlob(
    notesKey(secrets.root, epoch),
    epoch,
    secrets.address,
    slot,
    encodeDirectory(edit(directory)),
  );
  return [
    { key: slot, before, after },
    { key: directoryHashSlot(client), before: before && sha256(before), after: sha256(after) },
  ];
}

/** How often an edit of the directory is made again because another device saved its own first. */
const EDIT_ATTEMPTS = 3;

/** Applies `edit` to the directory and stores the result encrypted. When another device saved first, `edit` is applied again
to what that one saved. */
export async function updateDirectory(
  client: ChainClient,
  actor: Actor,
  secrets: AccountSecrets,
  edit: DirectoryEdit,
): Promise<void> {
  const account = new AccountClient(client, secrets.address);
  for (let attempt = 1; ; attempt++) {
    const changes = await directoryChanges(client, secrets, edit);
    try {
      return await account.apply(actor, [], changes, "Saving encrypted notes");
    } catch (e) {
      if (!(e instanceof VaultConflict) || attempt === EDIT_ATTEMPTS) throw e;
    }
  }
}

/** Seals `value` as JSON for `slot`, which only the owner reads. */
const sealForOwner = (
  secrets: AccountSecrets,
  slot: Uint8Array,
  value: unknown,
): Promise<Uint8Array> =>
  sealBlob(ownerKey(secrets.root), 0, secrets.address, slot, utf8(JSON.stringify(value)));

/** `paid` are lists without field names, because the note of 200 people has to fit in the transaction that opens their run. */
const storedRunNote = z.object({
  runId: z.number(),
  paid: z.array(z.tuple([z.string(), z.string().regex(/^\d+$/), z.literal(["key", ""])])),
});

/** The vault change that stores whom run `runId` pays, encrypted, as the run opens. `payments` are in the order of its payee
list, which names nobody. */
export async function runNoteChange(
  client: ChainClient,
  secrets: AccountSecrets,
  runId: number,
  payments: RunPayment[],
): Promise<VaultChange> {
  const slot = runSlot(client);
  const note: z.infer<typeof storedRunNote> = {
    runId,
    paid: payments.map(({ employee, amount, hasKey }) => [
      employee,
      String(amount),
      hasKey ? "key" : "",
    ]),
  };
  return new AccountClient(client, secrets.address).replace(
    slot,
    await sealForOwner(secrets, slot, note),
  );
}

/** The vault change that deletes the note of a run that is cancelled. */
export const noRunNote = (client: ChainClient, { address }: AccountSecrets): Promise<VaultChange> =>
  new AccountClient(client, address).replace(runSlot(client), null);

/** The number of the newest run and whom it pays, in the order of its payee list. The note stays after everyone in it is
paid. `null` before the first run and after a cancelled one. */
export async function readRunNote(
  client: ChainClient,
  secrets: AccountSecrets,
): Promise<{ runId: number; payments: RunPayment[] } | null> {
  const slot = runSlot(client);
  const blob = await new AccountClient(client, secrets.address).get(slot);
  if (!blob) return null;
  const plain = await openBlob(ownerKey(secrets.root), secrets.address, slot, blob);
  const { runId, paid } = parseJsonBytes(storedRunNote, plain);
  const payments = paid.map(([employee, amount, key]) => ({
    employee,
    amount: BigInt(amount),
    hasKey: key === "key",
  }));
  return { runId, payments };
}
