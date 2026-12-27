/** Sealed notes, access codes and grants, checked without touching the network. */
import {
  accessCheckNumber,
  accessKeysFromRoot,
  decodeAccessCode,
  encodeAccessCode,
  grantSlot,
  notesKey,
  openBlob,
  openGrant,
  sealBlob,
  sealGrant,
  vaultSlot,
} from "@sealary/sdk";
import { check, given, throws } from "./checks";
import { utf8, type World } from "./setup";

export async function verifyOfflineCrypto({ token, auditorRegistry }: World): Promise<void> {
  console.log("offline crypto:");
  const root = crypto.getRandomValues(new Uint8Array(64));
  const key = notesKey(root, 0);
  const slot = vaultSlot(token, "directory");
  const blob = await sealBlob(key, 0, "CACCOUNT", slot, utf8("hello"));
  check(
    "a sealed note opens with its key, account and slot",
    new TextDecoder().decode(await openBlob(key, "CACCOUNT", slot, blob)) === "hello",
  );
  await throws("a note does not open with another epoch's key", () =>
    openBlob(notesKey(root, 1), "CACCOUNT", slot, blob),
  );
  await throws("a note copied to another account does not open", () =>
    openBlob(key, "COTHER", slot, blob),
  );
  await throws("a note copied to another slot does not open", () =>
    openBlob(key, "CACCOUNT", vaultSlot(token, "grants"), blob),
  );
  await throws("a note copied to another token's slot does not open", () =>
    openBlob(key, "CACCOUNT", vaultSlot(auditorRegistry, "directory"), blob),
  );
  const relabelled = blob.slice();
  relabelled[4] = 9;
  await throws("a note relabelled with another epoch does not open", () =>
    openBlob(key, "CACCOUNT", slot, relabelled),
  );
  const one = await sealBlob(
    key,
    0,
    "C",
    slot,
    utf8(JSON.stringify({ people: { a: "x".repeat(40) } })),
  );
  const three = await sealBlob(
    key,
    0,
    "C",
    slot,
    utf8(JSON.stringify({ people: { a: "x".repeat(40), b: "y".repeat(40), c: "z".repeat(40) } })),
  );
  check(
    "padding hides how many people a note lists",
    one.length === three.length,
    `${one.length} vs ${three.length}`,
  );

  const keys = accessKeysFromRoot(root);
  const code = given(decodeAccessCode(encodeAccessCode(keys)), "the access code");
  check(
    "an access code survives sharing as text",
    Buffer.from(code).equals(Buffer.from(keys.publicKey)),
  );
  check(
    "a check number is the same for both sides, and another for another code",
    /^([0-9a-f]{4} ){4}[0-9a-f]{4}$/.test(accessCheckNumber(encodeAccessCode(keys))) &&
      accessCheckNumber(` ${encodeAccessCode(keys)} `) ===
        accessCheckNumber(encodeAccessCode(keys)) &&
      accessCheckNumber(
        encodeAccessCode(accessKeysFromRoot(crypto.getRandomValues(new Uint8Array(64)))),
      ) !== accessCheckNumber(encodeAccessCode(keys)),
  );
  check(
    "a mangled access code is refused",
    decodeAccessCode(`${encodeAccessCode(keys)}x`) === null &&
      decodeAccessCode("sealary-view-1:x") === null,
  );
  const grant = {
    owner: "COWNER",
    auditorId: 7,
    epoch: 1,
    auditorSecrets: [11n, 22n],
    notesKey: key,
  };
  const sealed = await sealGrant(grant, code);
  const opened = await openGrant(sealed, keys, "COWNER");
  check(
    "a grant opens for its holder",
    opened.auditorSecrets.join() === "11,22" && opened.epoch === 1,
  );
  await throws("a grant does not open for someone else", () =>
    openGrant(sealed, accessKeysFromRoot(crypto.getRandomValues(new Uint8Array(64))), "COWNER"),
  );
  await throws("a grant does not open as another owner's", () => openGrant(sealed, keys, "COTHER"));
  const slotOf = (owner: string) => Buffer.from(grantSlot("CTOKEN", owner, code)).toString("hex");
  check("two owners of one accountant store the grant elsewhere", slotOf("C1") !== slotOf("C2"));
}
