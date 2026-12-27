import assert from "node:assert/strict";
import { test } from "node:test";
import { agentTime } from "./agent-time";

const SALARY_PAID_AT = Date.parse("2026-12-25T16:26:40Z") / 1000;
const IN_SUMMER = Date.parse("2026-07-01T03:30:00Z") / 1000;

/** Runs `check` as on a computer in `zone`. */
function inZone(zone: string, check: () => void): void {
  const before = process.env.TZ;
  process.env.TZ = zone;
  try {
    check();
  } finally {
    if (before === undefined) delete process.env.TZ;
    else process.env.TZ = before;
  }
}

test("a time is on the day that the user's calendar shows", () => {
  inZone("Asia/Singapore", () => assert.equal(agentTime(SALARY_PAID_AT), "2026-12-26T00:26+08:00"));
  inZone("America/New_York", () =>
    assert.equal(agentTime(SALARY_PAID_AT), "2026-12-25T11:26-05:00"),
  );
  inZone("UTC", () => assert.equal(agentTime(SALARY_PAID_AT), "2026-12-25T16:26+00:00"));
});

test("summer time and zones with half hours are right", () => {
  inZone("America/New_York", () => assert.equal(agentTime(IN_SUMMER), "2026-06-30T23:30-04:00"));
  inZone("Asia/Kolkata", () => assert.equal(agentTime(IN_SUMMER), "2026-07-01T09:00+05:30"));
  inZone("America/St_Johns", () => assert.equal(agentTime(IN_SUMMER), "2026-07-01T01:00-02:30"));
});

test("a time names the same moment in every zone", () => {
  for (const zone of ["Pacific/Kiritimati", "Pacific/Pago_Pago", "Asia/Kathmandu"])
    inZone(zone, () => assert.equal(Date.parse(agentTime(IN_SUMMER)) / 1000, IN_SUMMER));
});
