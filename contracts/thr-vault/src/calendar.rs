//! Pure Gregorian-calendar math for THR service periods.
//!
//! The contract works with Unix timestamps, but a month of service is a
//! calendar concept, not 30 days. This module converts a timestamp to a
//! UTC calendar date and counts *completed* calendar months between two
//! dates, with no environment access, so it can be tested exhaustively.
//!
//! Dates accepted by the contract are UTC midnights of the calendar date
//! in question (see SPEC.md for why, and what that means in Indonesia).

pub const DAY: u64 = 86_400;

/// A Gregorian calendar date.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub struct Date {
    pub year: u32,
    pub month: u32, // 1..=12
    pub day: u32,   // 1..=31
}

pub fn is_leap_year(year: u32) -> bool {
    (year % 4 == 0 && year % 100 != 0) || year % 400 == 0
}

pub fn days_in_month(year: u32, month: u32) -> u32 {
    match month {
        1 | 3 | 5 | 7 | 8 | 10 | 12 => 31,
        4 | 6 | 9 | 11 => 30,
        2 => {
            if is_leap_year(year) {
                29
            } else {
                28
            }
        }
        _ => 0,
    }
}

/// UTC calendar date of a Unix timestamp. The time of day is discarded.
///
/// A plain walk from 1970 is used on purpose: the contract only accepts
/// dates in a bounded, human range, so the loop runs at most a few hundred
/// iterations and stays easy to audit.
pub fn date_of(timestamp: u64) -> Date {
    let mut days = timestamp / DAY;
    let mut year = 1970u32;
    loop {
        let in_year: u64 = if is_leap_year(year) { 366 } else { 365 };
        if days < in_year {
            break;
        }
        days -= in_year;
        year += 1;
    }
    let mut month = 1u32;
    loop {
        let in_month = days_in_month(year, month) as u64;
        if days < in_month {
            break;
        }
        days -= in_month;
        month += 1;
    }
    Date {
        year,
        month,
        day: days as u32 + 1,
    }
}

/// Completed calendar months from `start` to `end` (0 if `end` is earlier).
///
/// A month completes on the same day-of-month as the start, clamped to the
/// end of shorter months: service starting 31 January completes its first
/// month on 28 February (29th in a leap year), and service starting
/// 29 February 2024 completes twelve months on 28 February 2025. The clamp
/// only applies to the anniversary being tested, so 31 January to 30 March
/// is still one completed month, not two.
pub fn completed_months(start: u64, end: u64) -> u32 {
    if end <= start {
        return 0;
    }
    let s = date_of(start);
    let e = date_of(end);
    let mut months = (e.year - s.year) * 12 + e.month - s.month;
    let anniversary_day = s.day.min(days_in_month(e.year, e.month));
    if e.day < anniversary_day {
        months = months.saturating_sub(1);
    }
    months
}

/// True when the timestamp is exactly a UTC midnight.
pub fn is_midnight(timestamp: u64) -> bool {
    timestamp % DAY == 0
}

/// Unix timestamp of a UTC calendar date. Test helper only; the contract
/// itself never needs the inverse conversion.
#[cfg(test)]
pub fn timestamp_utc(year: u32, month: u32, day: u32) -> u64 {
    let mut days: u64 = 0;
    let mut y = 1970;
    while y < year {
        days += if is_leap_year(y) { 366 } else { 365 };
        y += 1;
    }
    let mut m = 1;
    while m < month {
        days += days_in_month(year, m) as u64;
        m += 1;
    }
    (days + (day - 1) as u64) * DAY
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn date_conversion_round_trips() {
        for (y, m, d) in [
            (1970, 1, 1),
            (2000, 2, 29),
            (2024, 2, 29),
            (2026, 12, 15),
            (2027, 3, 20),
            (2100, 3, 1), // 2100 is not a leap year
        ] {
            assert_eq!(
                date_of(timestamp_utc(y, m, d)),
                Date {
                    year: y,
                    month: m,
                    day: d
                },
                "{y}-{m}-{d}"
            );
        }
        // Known anchor: 2026-12-15 00:00 UTC.
        assert_eq!(timestamp_utc(2026, 12, 15), 1_797_292_800);
    }

    #[test]
    fn completed_months_plain_cases() {
        let start = timestamp_utc(2026, 1, 15);
        assert_eq!(completed_months(start, start), 0);
        assert_eq!(completed_months(start, timestamp_utc(2026, 2, 14)), 0);
        assert_eq!(completed_months(start, timestamp_utc(2026, 2, 15)), 1);
        assert_eq!(completed_months(start, timestamp_utc(2026, 7, 15)), 6);
        assert_eq!(completed_months(start, timestamp_utc(2026, 12, 15)), 11);
        assert_eq!(completed_months(start, timestamp_utc(2027, 1, 15)), 12);
        assert_eq!(completed_months(start, timestamp_utc(2028, 1, 15)), 24);
        assert_eq!(completed_months(start, timestamp_utc(2025, 1, 15)), 0);
    }

    #[test]
    fn completed_months_end_of_month_edges() {
        // 31 Jan completes month one at the end of February, not before.
        let jan31 = timestamp_utc(2026, 1, 31);
        assert_eq!(completed_months(jan31, timestamp_utc(2026, 2, 27)), 0);
        assert_eq!(completed_months(jan31, timestamp_utc(2026, 2, 28)), 1);
        // ...but the clamp does not pull the March anniversary forward.
        assert_eq!(completed_months(jan31, timestamp_utc(2026, 3, 30)), 1);
        assert_eq!(completed_months(jan31, timestamp_utc(2026, 3, 31)), 2);
        // 31 Mar -> 30 Apr is one month.
        assert_eq!(
            completed_months(timestamp_utc(2026, 3, 31), timestamp_utc(2026, 4, 30)),
            1
        );
        // 30 Jan -> 28 Feb is one month.
        assert_eq!(
            completed_months(timestamp_utc(2026, 1, 30), timestamp_utc(2026, 2, 28)),
            1
        );
    }

    #[test]
    fn completed_months_leap_edges() {
        // Leap February has a 29th to reach.
        let jan31_leap = timestamp_utc(2024, 1, 31);
        assert_eq!(completed_months(jan31_leap, timestamp_utc(2024, 2, 28)), 0);
        assert_eq!(completed_months(jan31_leap, timestamp_utc(2024, 2, 29)), 1);
        // 29 Feb 2024 completes a year on 28 Feb 2025.
        let feb29 = timestamp_utc(2024, 2, 29);
        assert_eq!(completed_months(feb29, timestamp_utc(2025, 2, 27)), 11);
        assert_eq!(completed_months(feb29, timestamp_utc(2025, 2, 28)), 12);
        assert_eq!(completed_months(feb29, timestamp_utc(2028, 2, 29)), 48);
    }
}
