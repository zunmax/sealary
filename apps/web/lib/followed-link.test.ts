import assert from "node:assert/strict";
import { test } from "node:test";
import { readFollowedLinks, watchSalaryLinks } from "./followed-link";

test("the key of a salary link leaves the address at once and waits for the sign-in", () => {
  const page = Object.assign(new EventTarget(), {
    location: { hash: "#salary-key=one", pathname: "/employee/wallet", search: "" },
    history: {
      state: null,
      replaceState: (_state: unknown, _title: string, address: string) => {
        page.location.hash = "";
        page.location.pathname = address;
      },
    },
  });
  Object.assign(globalThis, { window: page });

  const stop = watchSalaryLinks();
  assert.equal(page.location.hash, "");
  assert.equal(page.location.pathname, "/employee/wallet");

  const read: string[] = [];
  const signOut = readFollowedLinks((link) => read.push(link));
  page.location.hash = "#salary-key=two";
  page.dispatchEvent(new Event("hashchange"));
  assert.equal(page.location.hash, "");
  assert.deepEqual(read, ["#salary-key=one", "#salary-key=two"]);

  signOut();
  readFollowedLinks((link) => read.push(link))();
  assert.equal(read.length, 2, "a link is used once");
  stop();
});
