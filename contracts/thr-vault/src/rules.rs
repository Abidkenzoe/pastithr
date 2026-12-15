//! The THR amounts from Permenaker 6/2016, as pure functions.
//!
//! Source checked 2026-12-15 against the Berita Negara text (No. 375,
//! 2016) at peraturan.go.id and the JDIH Kemnaker record, which lists the
//! regulation as in force. This is an engineering reading of the rules,
//! not legal advice; SPEC.md records the articles and the assumptions.

/// THR owed for `months` completed months of continuous service at a
/// monthly wage of `monthly_wage` smallest token units.
///
/// Pasal 2(1) and 3(1): under one month, nothing; twelve months or more,
/// one month's wage; in between, months/12 of a month's wage. The division
/// rounds up, so integer token units can never shave the worker's
/// entitlement below the formula. Returns `None` on overflow.
pub fn entitlement(monthly_wage: i128, months: u32) -> Option<i128> {
    if monthly_wage <= 0 || months == 0 {
        return Some(0);
    }
    if months >= 12 {
        return Some(monthly_wage);
    }
    let scaled = monthly_wage.checked_mul(months as i128)?;
    ceil_div(scaled, 12)
}

/// Late-payment fine: 5% of the *total* THR that had to be paid
/// (Pasal 10(1)) — not 5% of whatever happens to be missing. Rounds up.
/// Returns `None` on overflow.
pub fn late_fine(total_thr: i128) -> Option<i128> {
    if total_thr <= 0 {
        return Some(0);
    }
    ceil_div(total_thr, 20)
}

/// Ceiling division for positive values, without the overflow risk of
/// adding the divisor first.
fn ceil_div(value: i128, divisor: i128) -> Option<i128> {
    let quotient = value.checked_div(divisor)?;
    if value % divisor == 0 {
        Some(quotient)
    } else {
        quotient.checked_add(1)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn entitlement_table() {
        // A wage divisible by 12 keeps the table exact.
        let wage = 1_200_000i128;
        let table = [
            (0, 0),
            (1, 100_000),
            (6, 600_000),
            (11, 1_100_000),
            (12, 1_200_000),
            (24, 1_200_000),
            (480, 1_200_000),
        ];
        for (months, expected) in table {
            assert_eq!(entitlement(wage, months), Some(expected), "{months} months");
        }
    }

    #[test]
    fn entitlement_rounds_up_never_down() {
        // 100 * 1 / 12 = 8.33 -> 9 smallest units, not 8.
        assert_eq!(entitlement(100, 1), Some(9));
        assert_eq!(entitlement(100, 3), Some(25));
        assert_eq!(entitlement(1, 1), Some(1));
    }

    #[test]
    fn fine_is_five_percent_of_total() {
        assert_eq!(late_fine(1_200_000), Some(60_000));
        assert_eq!(late_fine(100), Some(5));
        assert_eq!(late_fine(101), Some(6)); // 5.05 rounds up
        assert_eq!(late_fine(0), Some(0));
    }

    #[test]
    fn overflow_is_reported_not_wrapped() {
        assert_eq!(entitlement(i128::MAX, 11), None);
        // Twelve months needs no multiplication, so it still works.
        assert_eq!(entitlement(i128::MAX, 12), Some(i128::MAX));
    }
}
