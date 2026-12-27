import assert from "node:assert/strict";
import { IncomingMessage, ServerResponse } from "node:http";
import { Socket } from "node:net";
import { test } from "node:test";

import { CallStreams } from "./call-streams";

const KB = 1024;

/** The response to a tab that never reads. */
const silentTab = () => new ServerResponse(new IncomingMessage(new Socket()));

test("many tabs that do not read cannot fill the memory together", () => {
  const streams = new CallStreams();
  const openTabs = (visitor: string, count: number) =>
    Array.from({ length: count }, () => {
      const [tab, opener] = [silentTab(), { visitor, site: "one" }];
      streams.add(tab, opener);
      streams.write(tab, opener, "x".repeat(200 * KB));
      return tab;
    });
  const kept = (tabs: ServerResponse[]) => tabs.filter((tab) => !tab.destroyed).length;
  assert.equal(kept(openTabs("a", 50)), 10);
  const others = ["b", "c", "d", "e", "f"].flatMap((visitor) => openTabs(visitor, 50));
  assert.equal(kept(others), 30);
});

test("the size of a call counts before it is written", () => {
  const streams = new CallStreams();
  const [tab, opener] = [silentTab(), { visitor: "a", site: "one" }];
  streams.add(tab, opener);
  streams.write(tab, opener, "é".repeat(150 * KB));
  assert(tab.destroyed);
});
