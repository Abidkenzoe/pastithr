//! Contract tests against the real Soroban host and a real Stellar
//! Asset Contract: every amount asserted here actually moved.

use super::*;
use crate::calendar::timestamp_utc as ts;
use soroban_sdk::testutils::{Address as _, Ledger as _};
use soroban_sdk::token::{StellarAssetClient, TokenClient};

const WAGE: i128 = 1_200_000;

struct Fixture {
    env: Env,
    contract: Address,
    token: Address,
    employer: Address,
    employee: Address,
    welfare: Address,
    stranger: Address,
}

impl Fixture {
    fn new() -> Self {
        let env = Env::default();
        env.mock_all_auths();
        env.ledger().set_timestamp(ts(2026, 12, 15));
        let employer = Address::generate(&env);
        let employee = Address::generate(&env);
        let welfare = Address::generate(&env);
        let stranger = Address::generate(&env);
        let issuer = Address::generate(&env);
        let token = env.register_stellar_asset_contract_v2(issuer).address();
        StellarAssetClient::new(&env, &token).mint(&employer, &100_000_000);
        let contract = env.register(ThrVault, (&token,));
        Fixture {
            env,
            contract,
            token,
            employer,
            employee,
            welfare,
            stranger,
        }
    }

    fn client(&self) -> ThrVaultClient<'_> {
        ThrVaultClient::new(&self.env, &self.contract)
    }

    fn balance(&self, who: &Address) -> i128 {
        TokenClient::new(&self.env, &self.token).balance(who)
    }

    fn set_time(&self, timestamp: u64) {
        self.env.ledger().set_timestamp(timestamp);
    }

    /// Twelve months of service by a 20 March 2027 holiday, PKWTT.
    fn create(&self) -> u64 {
        self.create_with(
            &self.employee,
            ts(2026, 3, 20),
            ts(2027, 3, 20),
            EmploymentKind::Pkwtt,
        )
    }

    fn create_with(
        &self,
        employee: &Address,
        service_start: u64,
        holiday_date: u64,
        employment_kind: EmploymentKind,
    ) -> u64 {
        self.client().create_vault(
            &self.employer,
            employee,
            &self.welfare,
            &WAGE,
            &service_start,
            &holiday_date,
            &HolidayKind::IdulFitri,
            &employment_kind,
        )
    }
}

#[test]
fn entitlement_is_measured_at_the_holiday() {
    let f = Fixture::new();
    let holiday = ts(2027, 3, 20);
    let cases = [
        (ts(2027, 2, 20), 1, 100_000),
        (ts(2026, 9, 20), 6, 600_000),
        (ts(2026, 4, 20), 11, 1_100_000),
        (ts(2026, 3, 20), 12, 1_200_000),
        (ts(2025, 3, 20), 24, 1_200_000),
    ];
    for (start, months, entitlement) in cases {
        let id = f.create_with(&f.employee, start, holiday, EmploymentKind::Pkwtt);
        let status = f.client().status(&id);
        assert_eq!(status.service_months, months);
        assert_eq!(status.entitlement, entitlement);
        assert_eq!(status.shortfall, entitlement);
        assert_eq!(status.claim_opens_at, ts(2027, 3, 13));
        assert_eq!(status.late_from, ts(2027, 3, 14));
    }
    // Under one month by the holiday owes nothing, so no vault.
    let refused = f.client().try_create_vault(
        &f.employer,
        &f.employee,
        &f.welfare,
        &WAGE,
        &ts(2027, 3, 1),
        &holiday,
        &HolidayKind::IdulFitri,
        &EmploymentKind::Pkwtt,
    );
    assert_eq!(refused, Err(Ok(Error::NoEntitlement)));
}

#[test]
fn claim_opens_at_h_minus_7_and_tokens_move() {
    let f = Fixture::new();
    let id = f.create();
    for _ in 0..3 {
        f.client().accrue(&id, &f.employer, &400_000);
    }
    assert_eq!(f.balance(&f.contract), WAGE);
    assert_eq!(f.balance(&f.employer), 100_000_000 - WAGE);

    // One second before the H-7 day: still locked.
    f.set_time(ts(2027, 3, 13) - 1);
    assert_eq!(
        f.client().try_claim(&id, &f.employee),
        Err(Ok(Error::ClaimNotOpen))
    );
    assert_eq!(f.client().status(&id).claimable_now, 0);

    f.set_time(ts(2027, 3, 13));
    assert_eq!(f.client().status(&id).claimable_now, WAGE);
    assert_eq!(f.client().claim(&id, &f.employee), WAGE);
    assert_eq!(f.balance(&f.employee), WAGE);
    assert_eq!(f.balance(&f.contract), 0);

    // Nothing left: a second claim is refused, not paid twice.
    assert_eq!(
        f.client().try_claim(&id, &f.employee),
        Err(Ok(Error::NothingToClaim))
    );
}

#[test]
fn shortfall_partial_claim_top_up_and_fine() {
    let f = Fixture::new();
    let id = f.create();
    f.client().accrue(&id, &f.employer, &600_000);

    // H-7: the worker takes what is there. The employer still has the
    // rest of the day, so no fine yet.
    f.set_time(ts(2027, 3, 13));
    assert_eq!(f.client().claim(&id, &f.employee), 600_000);
    let status = f.client().status(&id);
    assert_eq!(status.shortfall, 600_000);
    assert_eq!(status.fine_due, 0);

    // H-6, still underfunded: the fine is 5% of the total THR
    // (60,000), not 5% of the missing half (30,000).
    f.set_time(ts(2027, 3, 14));
    assert_eq!(f.client().status(&id).fine_due, 60_000);

    // Topping up lets the worker claim the remainder — a partial claim
    // never locked it — but does not erase the fine.
    f.client().accrue(&id, &f.employer, &600_000);
    assert_eq!(f.client().claim(&id, &f.employee), 600_000);
    assert_eq!(f.balance(&f.employee), WAGE);
    let status = f.client().status(&id);
    assert_eq!(status.shortfall, 0);
    assert_eq!(status.fine_outstanding, 60_000);

    // The fine is paid separately, to the welfare address, in real
    // tokens, and cannot be overpaid or paid twice.
    assert_eq!(
        f.client().try_pay_fine(&id, &f.employer, &60_001),
        Err(Ok(Error::FineOverpayment))
    );
    assert_eq!(f.client().pay_fine(&id, &f.employer, &60_000), 0);
    assert_eq!(f.balance(&f.welfare), 60_000);
    assert_eq!(
        f.client().try_pay_fine(&id, &f.employer, &1),
        Err(Ok(Error::NoFineDue))
    );
}

#[test]
fn funded_on_h_minus_7_is_never_late_even_if_unclaimed() {
    let f = Fixture::new();
    let id = f.create();
    f.set_time(ts(2027, 3, 13) + 12 * 3_600); // midday on the H-7 day
    f.client().accrue(&id, &f.employer, &WAGE);
    f.set_time(ts(2027, 4, 1)); // worker claims whenever they like
    let status = f.client().status(&id);
    assert_eq!(status.fine_due, 0);
    assert_eq!(f.client().claim(&id, &f.employee), WAGE);
}

#[test]
fn termination_31_days_before_owes_nothing() {
    let f = Fixture::new();
    let id = f.create();
    f.client().accrue(&id, &f.employer, &600_000);
    f.set_time(ts(2027, 2, 17)); // 31 days before 20 March
    f.client().record_termination(&id, &ts(2027, 2, 17));
    let status = f.client().status(&id);
    assert_eq!(status.entitlement, 0);
    assert_eq!(status.fine_due, 0);
    assert_eq!(
        f.client().try_claim(&id, &f.employee),
        Err(Ok(Error::NoEntitlement))
    );
}

#[test]
fn termination_30_days_before_keeps_and_unlocks_entitlement() {
    let f = Fixture::new();
    let id = f.create();
    f.client().accrue(&id, &f.employer, &WAGE);
    f.set_time(ts(2027, 2, 18)); // exactly 30 days before
    f.client().record_termination(&id, &ts(2027, 2, 18));
    // Service is measured at termination: 20 Mar 2026 to 18 Feb 2027 is
    // ten completed months, so the entitlement is 10/12 of the wage and
    // the extra deposit above it is not paid out.
    let status = f.client().status(&id);
    assert_eq!(status.service_months, 10);
    assert_eq!(status.entitlement, 1_000_000);
    assert!(status.claim_window_open);
    assert_eq!(f.client().claim(&id, &f.employee), 1_000_000);
    assert_eq!(
        f.client().try_claim(&id, &f.employee),
        Err(Ok(Error::NothingToClaim))
    );
}

#[test]
fn termination_one_day_before() {
    let f = Fixture::new();
    let id = f.create();
    f.client().accrue(&id, &f.employer, &WAGE);
    f.set_time(ts(2027, 3, 19));
    f.client().record_termination(&id, &ts(2027, 3, 19));
    let status = f.client().status(&id);
    assert_eq!(status.service_months, 11);
    assert_eq!(status.entitlement, 1_100_000);
    assert_eq!(status.fine_due, 0); // deposits covered it long before
    assert_eq!(f.client().claim(&id, &f.employee), 1_100_000);
}

#[test]
fn pkwt_ending_before_the_holiday_is_not_protected() {
    let f = Fixture::new();
    let id = f.create_with(
        &f.employee,
        ts(2026, 3, 20),
        ts(2027, 3, 20),
        EmploymentKind::Pkwt,
    );
    f.client().accrue(&id, &f.employer, &600_000);
    f.set_time(ts(2027, 3, 10)); // inside 30 days, but fixed-term
    f.client().record_termination(&id, &ts(2027, 3, 10));
    assert_eq!(f.client().status(&id).entitlement, 0);
}

#[test]
fn only_the_named_parties_can_act() {
    let f = Fixture::new();
    let id = f.create();
    assert_eq!(
        f.client().try_accrue(&id, &f.stranger, &1),
        Err(Ok(Error::Unauthorized))
    );
    assert_eq!(
        f.client().try_accrue(&id, &f.employee, &1),
        Err(Ok(Error::Unauthorized))
    );
    f.client().accrue(&id, &f.employer, &WAGE);
    f.set_time(ts(2027, 3, 13));
    assert_eq!(
        f.client().try_claim(&id, &f.employer),
        Err(Ok(Error::Unauthorized))
    );
    assert_eq!(
        f.client().try_claim(&id, &f.stranger),
        Err(Ok(Error::Unauthorized))
    );
    assert_eq!(
        f.client().try_pay_fine(&id, &f.stranger, &1),
        Err(Ok(Error::Unauthorized))
    );
    assert_eq!(f.balance(&f.contract), WAGE);
}

#[test]
fn signatures_are_actually_required() {
    let f = Fixture::new();
    let id = f.create();
    f.client().accrue(&id, &f.employer, &WAGE);
    f.set_time(ts(2027, 3, 13));
    // Drop every mocked authorisation: naming the worker is not enough,
    // the worker has to sign.
    f.env.mock_auths(&[]);
    assert!(f.client().try_claim(&id, &f.employee).is_err());
    assert!(f.client().try_accrue(&id, &f.employer, &1).is_err());
}

#[test]
fn there_is_no_clawback_path() {
    // The interface has no withdraw, refund, admin or upgrade function;
    // this test pins the observable half of that: once deposited, no
    // call available to the employer or anyone else moves the tokens
    // anywhere except to the worker.
    let f = Fixture::new();
    let id = f.create();
    f.client().accrue(&id, &f.employer, &WAGE);
    f.set_time(ts(2027, 3, 13));
    let employer_before = f.balance(&f.employer);
    assert_eq!(
        f.client().try_claim(&id, &f.employer),
        Err(Ok(Error::Unauthorized))
    );
    assert_eq!(
        f.client().try_accrue(&id, &f.employer, &1),
        Err(Ok(Error::Overfunding))
    );
    assert_eq!(f.balance(&f.contract), WAGE);
    assert_eq!(f.balance(&f.employer), employer_before);
    assert_eq!(f.client().claim(&id, &f.employee), WAGE);
    assert_eq!(f.balance(&f.employee), WAGE);
}

#[test]
fn vaults_are_isolated() {
    let f = Fixture::new();
    let other = Address::generate(&f.env);
    let a = f.create();
    let b = f.create_with(&other, ts(2026, 9, 20), ts(2027, 3, 20), EmploymentKind::Pkwtt);
    assert_eq!((a, b), (0, 1));
    f.client().accrue(&a, &f.employer, &WAGE);
    f.set_time(ts(2027, 3, 13));
    // B was never funded; A's deposits cannot pay B.
    assert_eq!(
        f.client().try_claim(&b, &other),
        Err(Ok(Error::NothingToClaim))
    );
    assert_eq!(f.client().claim(&a, &f.employee), WAGE);
    assert_eq!(f.client().status(&b).shortfall, 600_000);
}

#[test]
fn validation() {
    let f = Fixture::new();
    let holiday = ts(2027, 3, 20);
    let start = ts(2026, 3, 20);
    let c = f.client();
    let kind = HolidayKind::Natal;
    let pkwtt = EmploymentKind::Pkwtt;
    assert_eq!(
        c.try_create_vault(&f.employer, &f.employee, &f.welfare, &0, &start, &holiday, &kind, &pkwtt),
        Err(Ok(Error::InvalidAmount))
    );
    assert_eq!(
        c.try_create_vault(&f.employer, &f.employer, &f.welfare, &WAGE, &start, &holiday, &kind, &pkwtt),
        Err(Ok(Error::SameParty))
    );
    // The employer cannot name itself as the welfare fund either.
    assert_eq!(
        c.try_create_vault(&f.employer, &f.employee, &f.employer, &WAGE, &start, &holiday, &kind, &pkwtt),
        Err(Ok(Error::SameParty))
    );
    // Dates must be UTC midnights, in order, holiday still ahead.
    assert_eq!(
        c.try_create_vault(&f.employer, &f.employee, &f.welfare, &WAGE, &(start + 1), &holiday, &kind, &pkwtt),
        Err(Ok(Error::InvalidDates))
    );
    assert_eq!(
        c.try_create_vault(&f.employer, &f.employee, &f.welfare, &WAGE, &holiday, &start, &kind, &pkwtt),
        Err(Ok(Error::InvalidDates))
    );
    assert_eq!(
        c.try_create_vault(&f.employer, &f.employee, &f.welfare, &WAGE, &ts(2025, 3, 20), &ts(2026, 3, 20), &kind, &pkwtt),
        Err(Ok(Error::InvalidDates))
    );
    assert_eq!(c.try_status(&99), Err(Ok(Error::VaultNotFound)));

    let id = f.create();
    assert_eq!(
        c.try_accrue(&id, &f.employer, &0),
        Err(Ok(Error::InvalidAmount))
    );
    assert_eq!(
        c.try_accrue(&id, &f.employer, &(WAGE + 1)),
        Err(Ok(Error::Overfunding))
    );
    // Termination cannot be in the future, off-midnight, or recorded twice.
    assert_eq!(
        c.try_record_termination(&id, &ts(2027, 1, 1)),
        Err(Ok(Error::InvalidTermination))
    );
    f.set_time(ts(2027, 2, 18));
    assert_eq!(
        c.try_record_termination(&id, &(ts(2027, 2, 18) + 60)),
        Err(Ok(Error::InvalidTermination))
    );
    c.record_termination(&id, &ts(2027, 2, 18));
    assert_eq!(
        c.try_record_termination(&id, &ts(2027, 2, 18)),
        Err(Ok(Error::AlreadyTerminated))
    );
}
