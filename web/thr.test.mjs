// Pins the browser calculator to the contract's own tables.
// Run: node --test web/thr.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  accrualPlan, calculateThr, completedMonths, entitlement, lateFine, parseDate,
} from "../docs/thr.js";
import { decodeScVal, decodeStrkey, encodeStrkey, invokeEnvelope, scvU64 } from "../docs/xdr.js";

const d = (text) => parseDate(text);

test("entitlement table matches rules.rs (0/1/6/11/12/24 months)", () => {
  const wage = 1_200_000;
  const table = [[0, 0], [1, 100_000], [6, 600_000], [11, 1_100_000],
    [12, 1_200_000], [24, 1_200_000], [480, 1_200_000]];
  for (const [months, expected] of table)
    assert.equal(entitlement(wage, months), expected, `${months} months`);
});

test("divisions round up, never down", () => {
  assert.equal(entitlement(100, 1), 9);
  assert.equal(entitlement(100, 3), 25);
  assert.equal(lateFine(101), 6);
});

test("fine is 5% of the total", () => {
  assert.equal(lateFine(1_200_000), 60_000);
  assert.equal(lateFine(6_000_000), 300_000);
  assert.equal(lateFine(0), 0);
});

test("completed months: plain, end-of-month and leap edges match calendar.rs", () => {
  const start = d("2026-01-15");
  assert.equal(completedMonths(start, d("2026-02-14")), 0);
  assert.equal(completedMonths(start, d("2026-02-15")), 1);
  assert.equal(completedMonths(start, d("2026-07-15")), 6);
  assert.equal(completedMonths(start, d("2027-01-15")), 12);
  assert.equal(completedMonths(start, d("2028-01-15")), 24);
  assert.equal(completedMonths(d("2026-01-31"), d("2026-02-27")), 0);
  assert.equal(completedMonths(d("2026-01-31"), d("2026-02-28")), 1);
  assert.equal(completedMonths(d("2026-01-31"), d("2026-03-30")), 1);
  assert.equal(completedMonths(d("2026-01-31"), d("2026-03-31")), 2);
  assert.equal(completedMonths(d("2024-01-31"), d("2024-02-29")), 1);
  assert.equal(completedMonths(d("2024-02-29"), d("2025-02-27")), 11);
  assert.equal(completedMonths(d("2024-02-29"), d("2025-02-28")), 12);
});

test("standard calculation: pro-rata, H-7, fine, plan sums to entitlement", () => {
  const r = calculateThr({
    monthlyWage: 6_000_000,
    serviceStart: d("2026-09-20"),
    holiday: d("2027-03-20"),
    employmentKind: "PKWTT",
  });
  assert.equal(r.outcome, "standard");
  assert.equal(r.months, 6);
  assert.equal(r.entitlement, 3_000_000);
  assert.deepEqual(r.claimOpens, d("2027-03-13"));
  assert.equal(r.fineIfLate, 150_000);
  assert.equal(r.plan.length, 6);
  assert.equal(r.plan.at(-1).cumulative, 3_000_000);
  assert.deepEqual(r.plan.at(-1).date, d("2027-03-13"));
});

test("twelve months or more is one month's wage, plan capped at twelve deposits", () => {
  const r = calculateThr({
    monthlyWage: 5_000_000,
    serviceStart: d("2024-03-20"),
    holiday: d("2027-03-20"),
    employmentKind: "PKWT",
  });
  assert.equal(r.months, 36);
  assert.equal(r.entitlement, 5_000_000);
  assert.equal(r.plan.length, 12);
  assert.equal(r.plan.at(-1).cumulative, 5_000_000);
});

test("under one month owes nothing", () => {
  const r = calculateThr({
    monthlyWage: 5_000_000,
    serviceStart: d("2027-03-01"),
    holiday: d("2027-03-20"),
    employmentKind: "PKWTT",
  });
  assert.equal(r.outcome, "under-one-month");
  assert.equal(r.entitlement, 0);
  assert.deepEqual(r.plan, []);
});

test("PKWTT termination 30/1 days before keeps THR; 31 days and PKWT do not", () => {
  const base = {
    monthlyWage: 6_000_000,
    serviceStart: d("2026-03-20"),
    holiday: d("2027-03-20"),
  };
  const at30 = calculateThr({ ...base, employmentKind: "PKWTT", termination: d("2027-02-18") });
  assert.equal(at30.outcome, "termination-protected");
  assert.equal(at30.months, 10);
  assert.equal(at30.entitlement, 5_000_000);
  assert.deepEqual(at30.claimOpens, d("2027-02-18"));

  const at1 = calculateThr({ ...base, employmentKind: "PKWTT", termination: d("2027-03-19") });
  assert.equal(at1.outcome, "termination-protected");
  assert.equal(at1.months, 11);

  const at31 = calculateThr({ ...base, employmentKind: "PKWTT", termination: d("2027-02-17") });
  assert.equal(at31.outcome, "not-protected");
  assert.equal(at31.entitlement, 0);

  const pkwt = calculateThr({ ...base, employmentKind: "PKWT", termination: d("2027-03-19") });
  assert.equal(pkwt.outcome, "not-protected");
  assert.equal(pkwt.entitlement, 0);
});

test("accrual plan deposits are equal but for the last, and never overshoot", () => {
  const plan = accrualPlan(5_000_000, 12, d("2027-03-13"));
  assert.equal(plan.length, 12);
  assert.ok(plan.every((p) => p.cumulative <= 5_000_000));
  assert.equal(plan.at(-1).cumulative, 5_000_000);
  assert.deepEqual(plan[0].date, d("2026-04-13"));
});

test("xdr slice round-trips strkeys and builds an unsigned envelope", () => {
  const contract = "CA54DRCZMREJCZBLKV5HAWEUAJPRJP2PY4WG6XPCMLISGH4MZN34YUDD";
  const { version, payload } = decodeStrkey(contract);
  assert.equal(encodeStrkey(version, payload), contract);
  const envelope = invokeEnvelope({
    sourceAccount: "GDWL5VJHHP7CGIOFMQBOUPF4WP5OKBSBHSUJAKT2DG64OQ4PNV6NVEL6",
    contractId: contract,
    functionName: "status",
    args: [scvU64(1)],
  });
  assert.match(envelope, /^[A-Za-z0-9+/]+={0,2}$/);
  // A u64 SCVal decodes back to the same BigInt.
  const bytes = Uint8Array.from(atob(envelope), (c) => c.charCodeAt(0));
  assert.ok(bytes.length > 100);
  assert.equal(decodeScVal(btoa(String.fromCharCode(0, 0, 0, 5, 0, 0, 0, 0, 0, 0, 0, 42))), 42n);
});
