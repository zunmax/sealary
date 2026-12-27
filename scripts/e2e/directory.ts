/** The employer saves an encrypted company directory and reads it back; the chain holds only ciphertext. */
import {
  AccountClient,
  directoryChanges,
  loadDirectory,
  notesKey,
  readDirectory,
  updateDirectory,
  vaultSlot,
  type Directory,
} from "@sealary/sdk";
import type { Accounts } from "./accounts";
import { check, given, rejects, step, throws } from "./checks";
import { USDC, type World } from "./setup";

export type DirectoryResult = Awaited<ReturnType<typeof saveDirectory>>;

export async function saveDirectory(world: World, ctx: Accounts) {
  const { client, token, A, B, C, X } = world;
  const { eSecrets, eActor, aSecrets, EC, AC } = ctx;

  console.log("\nencrypted directory:");
  const directory: Directory = {
    company: "Sealary Test Co",
    people: {
      [A]: { name: "Alice Example", role: "Engineer", salary: USDC(3), account: AC },
      [B]: { name: "Bob Example", role: "Designer", salary: USDC(1.5), account: null },
      [C]: { name: "Carol Example", role: "Writer", salary: USDC(0.5), account: null },
      [X]: { name: "Someone Else", role: "Tester", salary: USDC(0.5), account: null },
    },
  };
  const stale = await directoryChanges(client, eSecrets, (d) => d);
  await step("employer saved the company directory", () =>
    updateDirectory(client, eActor, eSecrets, () => directory),
  );
  await rejects(
    "another device that read the directory before that cannot overwrite it",
    /another device/,
    () => new AccountClient(client, EC).apply(eActor, [], stale, "Saving encrypted notes"),
  );
  const loaded = await loadDirectory(client, eSecrets);
  check(
    "the directory reads back with names, salaries and private addresses",
    loaded?.company === "Sealary Test Co" &&
      loaded.people[A]?.name === "Alice Example" &&
      loaded.people[B]?.salary === USDC(1.5) &&
      loaded.people[A].account === AC &&
      loaded.people[C]?.account === null,
  );
  const raw = Buffer.from(
    given(
      await new AccountClient(client, EC).get(vaultSlot(token, "directory")),
      "the stored directory",
    ),
  );
  check(
    "the chain holds only ciphertext: no name appears in the stored bytes",
    !raw.includes("Sealary Test Co") && !raw.includes("Alice") && !raw.includes("Engineer"),
  );
  await throws("another wallet's keys cannot open the directory", () =>
    readDirectory(client, EC, (epoch) => notesKey(aSecrets.root, epoch)),
  );

  return { loaded };
}
