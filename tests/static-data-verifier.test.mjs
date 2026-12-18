import assert from "node:assert/strict";
import test from "node:test";

import { verifyStaticData } from "../lib/static-data-verifier.mjs";

const completePayloads = quoteDate => ({
  market: {
    generatedAt: "2026-09-02 16:40:00",
    quoteDate,
    rows: Array.from({ length: 364 }, (_, index) => ({ code: String(6000 + index) }))
  },
  tracker: {
    generatedAt: "2026-09-02 16:40:00",
    radar: [{ code: "7999" }]
  }
});

test("17:40 verification rejects a prior-day market snapshot", () => {
  assert.throws(
    () => verifyStaticData({ ...completePayloads("2026-09-01"), today: "2026-09-02", schedule: "40 9 * * 1-5" }),
    /行情日期仍為 2026-09-01/
  );
});

test("16:10 verification allows the prior trading day before official data is complete", () => {
  assert.doesNotThrow(() => verifyStaticData({
    ...completePayloads("2026-09-01"),
    today: "2026-09-02",
    schedule: "10 8 * * 1-5"
  }));
});

test("post-close verification accepts a complete current-day snapshot", () => {
  assert.doesNotThrow(() => verifyStaticData({
    ...completePayloads("2026-09-02"),
    today: "2026-09-02",
    schedule: "40 9 * * 1-5"
  }));
});

const officialSchedule = "40 9 * * 1-5";

const verifiedAt = (quoteDate, today, taipeiHour) => {
  const payloads = completePayloads(quoteDate);
  payloads.market.generatedAt = payloads.tracker.generatedAt = `${today} ${String(taipeiHour).padStart(2, "0")}:52:00`;
  return verifyStaticData({ ...payloads, today, taipeiHour, schedule: officialSchedule });
};

test("overnight delayed 17:40 schedule accepts the prior trading day's published quotes", () => {
  assert.equal(verifiedAt("2026-11-30", "2026-12-01", 6).quoteDate, "2026-11-30");
});

test("overnight delay still rejects quotes older than the prior weekday", () => {
  assert.throws(() => verifiedAt("2026-11-27", "2026-12-01", 6), /預期 2026-11-30/);
});

test("Friday's delayed formal refresh verifies Friday quotes across the weekend", () => {
  assert.equal(verifiedAt("2026-11-27", "2026-11-29", 11).quoteDate, "2026-11-27");
  assert.equal(verifiedAt("2026-11-27", "2026-11-30", 6).quoteDate, "2026-11-27");
});

test("after market opening the formal refresh never accepts the prior weekday", () => {
  assert.throws(() => verifiedAt("2026-11-30", "2026-12-01", 9), /預期 2026-12-01/);
});

test("verification rejects a weekly change that does not use last trade and Friday close", () => {
  const payloads = completePayloads("2026-09-02");
  payloads.market.rows[0] = { code: "1234", latest: 110, lastWeekClose: 95, change: 0.063158 };

  assert.throws(
    () => verifyStaticData({ ...payloads, today: "2026-09-02" }),
    /週漲跌幅計算不一致/
  );
});
