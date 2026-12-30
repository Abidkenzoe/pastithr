// The THR formula, mirrored from the contract so a visitor can run
// their own numbers before believing ours.
//
// contracts/thr-vault/src/rules.rs and calendar.rs are the source of
// truth; this file re-implements the same arithmetic in plain JS and
// web/thr.test.mjs pins it to the same tables the Rust tests use
// (0/1/6/11/12/24 months, calendar edges, the 5%-of-total fine).
// Amounts are whole rupiah here, not token units, and every division
// rounds up exactly like the contract, so the calculator can never
// quote less than the formula owes. Not legal advice.

// --- calendar ---------------------------------------------------------

export function isLeapYear(year) {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

export function daysInMonth(year, month) {
  return [31, isLeapYear(year) ? 29 : 28, 31, 30, 31, 30,
    31, 31, 30, 31, 30, 31][month - 1];
}

// "2027-03-20" -> { year, month, day }, or null. Dates are calendar
// dates, not instants; the contract stores UTC midnights of the same
// dates (see SPEC.md).
export function parseDate(text) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text ?? "");
  if (!match) return null;
  const [year, month, day] = match.slice(1).map(Number);
  if (month < 1 || month > 12 || day < 1 || day > daysInMonth(year, month))
    return null;
  return { year, month, day };
}

export function formatDate({ year, month, day }) {
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function toDays({ year, month, day }) {
  // Howard Hinnant's days-from-civil; exact for every date we accept.
  const y = month <= 2 ? year - 1 : year;
  const era = Math.floor(y / 400);
  const yoe = y - era * 400;
  const mp = (month + 9) % 12;
  const doy = Math.floor((153 * mp + 2) / 5) + day - 1;
  const doe = yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy;
  return era * 146097 + doe;
}

export function addDays(date, days) {
  // Walk via a UTC Date; calendar dates have no timezone to trip on.
  const d = new Date(Date.UTC(date.year, date.month - 1, date.day + days));
  return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate() };
}

export function daysBetween(start, end) {
  return toDays(end) - toDays(start);
}

// Completed calendar months, identical to calendar.rs: a month
// completes on the same day-of-month as the start, clamped to the end
// of shorter months, and the clamp does not pull later anniversaries
// forward (31 Jan -> 28 Feb is one month, 31 Jan -> 30 Mar still one).
export function completedMonths(start, end) {
  if (daysBetween(start, end) <= 0) return 0;
  let months = (end.year - start.year) * 12 + (end.month - start.month);
  const anniversaryDay = Math.min(start.day, daysInMonth(end.year, end.month));
  if (end.day < anniversaryDay) months -= 1;
  return Math.max(0, months);
}

// --- amounts (rules.rs) ----------------------------------------------

const ceilDiv = (value, divisor) => Math.floor((value + divisor - 1) / divisor);

export function entitlement(monthlyWage, months) {
  if (monthlyWage <= 0 || months === 0) return 0;
  if (months >= 12) return monthlyWage;
  return ceilDiv(monthlyWage * months, 12);
}

export function lateFine(totalThr) {
  if (totalThr <= 0) return 0;
  return ceilDiv(totalThr, 20); // 5% of the total, Pasal 10(1)
}

// --- the whole calculation --------------------------------------------

/**
 * @param {object} input
 * @param {number} input.monthlyWage  whole rupiah
 * @param {object} input.serviceStart calendar date
 * @param {object} input.holiday      calendar date
 * @param {"PKWTT"|"PKWT"} input.employmentKind
 * @param {object|null} input.termination optional calendar date
 */
export function calculateThr({ monthlyWage, serviceStart, holiday, employmentKind, termination = null }) {
  const claimOpens = addDays(holiday, -7);
  const fineIfLate = (total) => lateFine(total);

  // Pasal 7: a PKWTT worker whose employment ends from 30 days before
  // the holiday keeps that year's THR, measured at termination, and
  // the claim opens at once. PKWT ending before the holiday, and
  // PKWTT ending earlier than 30 days before, owe nothing under this
  // vault — the same state machine the contract enforces.
  if (termination && daysBetween(termination, holiday) > 0) {
    const daysBefore = daysBetween(termination, holiday);
    if (employmentKind !== "PKWTT" || daysBefore > 30) {
      return {
        outcome: "not-protected",
        months: completedMonths(serviceStart, termination),
        entitlement: 0,
        claimOpens,
        fineIfLate: 0,
        daysBeforeHoliday: daysBefore,
        plan: [],
      };
    }
    const months = completedMonths(serviceStart, termination);
    const total = entitlement(monthlyWage, months);
    return {
      outcome: "termination-protected",
      months,
      entitlement: total,
      claimOpens: termination,
      fineIfLate: fineIfLate(total),
      daysBeforeHoliday: daysBefore,
      plan: accrualPlan(total, months, claimOpens),
    };
  }

  const months = completedMonths(serviceStart, holiday);
  const total = entitlement(monthlyWage, months);
  return {
    outcome: months === 0 ? "under-one-month" : "standard",
    months,
    entitlement: total,
    claimOpens,
    fineIfLate: fineIfLate(total),
    daysBeforeHoliday: null,
    plan: accrualPlan(total, months, claimOpens),
  };
}

// An illustrative set-aside plan: equal monthly deposits, at most
// twelve of them, the last one landing by H-7. The contract accepts
// any deposits up to the entitlement; this is the smoothing schedule
// the product exists to make normal — roughly a twelfth of a wage a
// month instead of a month's wage in one week.
export function accrualPlan(total, months, claimOpens) {
  if (total <= 0 || months <= 0) return [];
  const deposits = Math.min(months, 12);
  const each = ceilDiv(total, deposits);
  const plan = [];
  let deposited = 0;
  for (let i = 0; i < deposits; i++) {
    const amount = Math.min(each, total - deposited);
    deposited += amount;
    // Monthly anniversaries counting back from H-7, day clamped.
    const back = deposits - 1 - i;
    const monthIndex = claimOpens.year * 12 + (claimOpens.month - 1) - back;
    const year = Math.floor(monthIndex / 12);
    const month = (monthIndex % 12) + 1;
    const day = Math.min(claimOpens.day, daysInMonth(year, month));
    plan.push({ date: { year, month, day }, amount, cumulative: deposited });
  }
  return plan;
}
