//! PastiTHR: Indonesia's mandatory holiday allowance (THR), accrued in
//! the open so it cannot vanish before the holiday.
//!
//! One contract holds many vaults. An employer opens a vault for one
//! worker and one holiday, deposits towards the entitlement computed by
//! [`rules`] from Permenaker 6/2016, and the worker claims from seven
//! days before the holiday — or immediately after a qualifying
//! termination. There is no admin, no withdrawal and no clawback path:
//! tokens that enter a vault can only ever leave to its worker. The 5%
//! late fine is a separate, visible obligation paid to the worker-welfare
//! address named at creation (Pasal 10(3)), never minted from thin air
//! and never settled by topping up the vault.
//!
//! Design decisions, legal sources and honest limitations: see SPEC.md.
//! Not legal advice.

#![no_std]

mod calendar;
mod rules;

use calendar::{completed_months, is_midnight, DAY};
use soroban_sdk::{
    contract, contracterror, contractevent, contractimpl, contracttype, token, Address, Env,
};

/// THR must be paid at the latest seven days before the holiday
/// (Pasal 5(4)); the claim window opens at the start of that day.
const CLAIM_OPENS_BEFORE: u64 = 7 * DAY;
/// The employer has the whole H-7 day to pay, so lateness begins at the
/// start of H-6.
const LATE_FROM_BEFORE: u64 = 6 * DAY;
/// A PKWTT worker whose employment ends from 30 days before the holiday
/// keeps the entitlement (Pasal 7(1)).
const TERMINATION_WINDOW: u64 = 30 * DAY;
/// Roughly a week of ledgers at five seconds each; TTLs are refreshed
/// when they fall within this of the network maximum.
const TTL_REFRESH_MARGIN: u32 = 7 * 24 * 60 * 60 / 5;

#[contracterror]
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum Error {
    VaultNotFound = 1,
    Unauthorized = 2,
    InvalidAmount = 3,
    InvalidDates = 4,
    SameParty = 5,
    NoEntitlement = 6,
    Overfunding = 7,
    ClaimNotOpen = 8,
    NothingToClaim = 9,
    AlreadyTerminated = 10,
    InvalidTermination = 11,
    NoFineDue = 12,
    FineOverpayment = 13,
    ArithmeticOverflow = 14,
}

/// The five holidays named in Pasal 1.
#[contracttype]
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum HolidayKind {
    IdulFitri,
    Natal,
    Nyepi,
    Waisak,
    Imlek,
}

/// Indefinite (PKWTT) or fixed-term (PKWT) employment. The distinction
/// matters only for termination: Pasal 7(3) withholds the 30-day
/// protection from fixed-term workers whose contract ends first.
#[contracttype]
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum EmploymentKind {
    Pkwtt,
    Pkwt,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Vault {
    pub employer: Address,
    pub employee: Address,
    /// Where the Pasal 10 fine goes: managed for worker welfare under
    /// company regulation or collective agreement, so it is named up
    /// front and cannot be the employer paying itself.
    pub welfare_fund: Address,
    pub monthly_wage: i128,
    pub service_start: u64,
    pub holiday_date: u64,
    pub holiday_kind: HolidayKind,
    pub employment_kind: EmploymentKind,
    /// Completed months behind the current entitlement: measured at the
    /// holiday, or at termination once one is recorded.
    pub service_months: u32,
    pub entitlement: i128,
    /// Gross deposits. Claims do not reduce this, so "was the vault
    /// funded in time" stays answerable after the worker is paid.
    pub accrued: i128,
    pub claimed: i128,
    pub fine_paid: i128,
    pub terminated_at: Option<u64>,
    pub fully_funded_at: Option<u64>,
    pub last_deposit_at: Option<u64>,
}

/// Everything a worker, an inspector or a judge needs to read a vault,
/// computed at the current ledger time.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct VaultStatus {
    pub employer: Address,
    pub employee: Address,
    pub welfare_fund: Address,
    pub monthly_wage: i128,
    pub service_start: u64,
    pub holiday_date: u64,
    pub holiday_kind: HolidayKind,
    pub employment_kind: EmploymentKind,
    pub service_months: u32,
    pub entitlement: i128,
    pub accrued: i128,
    pub claimed: i128,
    /// Entitlement the employer has not deposited yet.
    pub shortfall: i128,
    /// What the worker could take out right now.
    pub claimable_now: i128,
    pub claim_opens_at: u64,
    /// First moment an underfunded vault counts as late (start of H-6).
    pub late_from: u64,
    pub claim_window_open: bool,
    /// Total Pasal 10 fine owed, 0 while on time.
    pub fine_due: i128,
    pub fine_paid: i128,
    pub fine_outstanding: i128,
    pub terminated_at: Option<u64>,
    pub fully_funded_at: Option<u64>,
}

#[contracttype]
enum DataKey {
    Token,
    NextId,
    Vault(u64),
}

#[contractevent]
pub struct VaultCreated {
    #[topic]
    pub vault_id: u64,
    pub employer: Address,
    pub employee: Address,
    pub entitlement: i128,
    pub holiday_date: u64,
}

#[contractevent]
pub struct Accrued {
    #[topic]
    pub vault_id: u64,
    pub amount: i128,
    pub accrued_total: i128,
}

#[contractevent]
pub struct Claimed {
    #[topic]
    pub vault_id: u64,
    pub amount: i128,
    pub claimed_total: i128,
    pub shortfall: i128,
}

#[contractevent]
pub struct TerminationRecorded {
    #[topic]
    pub vault_id: u64,
    pub terminated_at: u64,
    pub entitlement: i128,
}

#[contractevent]
pub struct FinePaid {
    #[topic]
    pub vault_id: u64,
    pub amount: i128,
    pub fine_outstanding: i128,
}

#[contract]
pub struct ThrVault;

#[contractimpl]
impl ThrVault {
    /// Fix the token every vault settles in. The testnet demo passes the
    /// native XLM Stellar Asset Contract; real THR must be paid in
    /// rupiah (Pasal 6), which on mainnet means an IDR anchor asset.
    /// There is deliberately no admin argument.
    pub fn __constructor(env: &Env, token: Address) {
        env.storage().instance().set(&DataKey::Token, &token);
        env.storage().instance().set(&DataKey::NextId, &0u64);
        extend_instance_ttl(env);
    }

    pub fn token(env: &Env) -> Address {
        env.storage().instance().get(&DataKey::Token).unwrap()
    }

    pub fn vault_count(env: &Env) -> u64 {
        env.storage().instance().get(&DataKey::NextId).unwrap_or(0)
    }

    /// Open a vault. Only the employer signs; the terms are immutable
    /// and public from this moment, so the worker can check the wage,
    /// start date and holiday before relying on the vault.
    ///
    /// `service_start` and `holiday_date` are UTC midnights of those
    /// calendar dates. Service is measured at the holiday, and a vault
    /// that could never owe anything (under one month by then) is
    /// refused rather than created as decoration.
    #[allow(clippy::too_many_arguments)]
    pub fn create_vault(
        env: &Env,
        employer: Address,
        employee: Address,
        welfare_fund: Address,
        monthly_wage: i128,
        service_start: u64,
        holiday_date: u64,
        holiday_kind: HolidayKind,
        employment_kind: EmploymentKind,
    ) -> Result<u64, Error> {
        employer.require_auth();
        if employer == employee || employer == welfare_fund {
            return Err(Error::SameParty);
        }
        if monthly_wage <= 0 {
            return Err(Error::InvalidAmount);
        }
        let now = env.ledger().timestamp();
        if !is_midnight(service_start)
            || !is_midnight(holiday_date)
            || service_start >= holiday_date
            || holiday_date <= now
        {
            return Err(Error::InvalidDates);
        }
        let service_months = completed_months(service_start, holiday_date);
        let entitlement =
            rules::entitlement(monthly_wage, service_months).ok_or(Error::ArithmeticOverflow)?;
        if entitlement == 0 {
            return Err(Error::NoEntitlement);
        }

        let vault_id = Self::vault_count(env);
        let next = vault_id.checked_add(1).ok_or(Error::ArithmeticOverflow)?;
        env.storage().instance().set(&DataKey::NextId, &next);
        let vault = Vault {
            employer: employer.clone(),
            employee: employee.clone(),
            welfare_fund,
            monthly_wage,
            service_start,
            holiday_date,
            holiday_kind,
            employment_kind,
            service_months,
            entitlement,
            accrued: 0,
            claimed: 0,
            fine_paid: 0,
            terminated_at: None,
            fully_funded_at: None,
            last_deposit_at: None,
        };
        save_vault(env, vault_id, &vault);
        extend_instance_ttl(env);
        VaultCreated {
            vault_id,
            employer,
            employee,
            entitlement,
            holiday_date,
        }
        .publish(env);
        Ok(vault_id)
    }

    /// Deposit towards the entitlement. Deposits are capped at the
    /// entitlement: with no clawback, an overpayment would be locked
    /// forever, so the contract refuses it instead of trapping it.
    /// Returns the gross accrued total.
    pub fn accrue(
        env: &Env,
        vault_id: u64,
        employer: Address,
        amount: i128,
    ) -> Result<i128, Error> {
        let mut vault = load_vault(env, vault_id)?;
        if employer != vault.employer {
            return Err(Error::Unauthorized);
        }
        employer.require_auth();
        if amount <= 0 {
            return Err(Error::InvalidAmount);
        }
        if vault.entitlement == 0 {
            return Err(Error::NoEntitlement);
        }
        let accrued = vault
            .accrued
            .checked_add(amount)
            .ok_or(Error::ArithmeticOverflow)?;
        if accrued > vault.entitlement {
            return Err(Error::Overfunding);
        }

        token::TokenClient::new(env, &Self::token(env)).transfer(
            &employer,
            &env.current_contract_address(),
            &amount,
        );
        let now = env.ledger().timestamp();
        vault.accrued = accrued;
        vault.last_deposit_at = Some(now);
        if accrued == vault.entitlement && vault.fully_funded_at.is_none() {
            vault.fully_funded_at = Some(now);
        }
        save_vault(env, vault_id, &vault);
        Accrued {
            vault_id,
            amount,
            accrued_total: accrued,
        }
        .publish(env);
        Ok(accrued)
    }

    /// Pay the worker everything currently payable: deposits up to the
    /// entitlement, minus what was already claimed. A partial claim
    /// against an underfunded vault never locks the rest — if the
    /// employer tops up later, the remainder can be claimed then. Only
    /// a claim with nothing payable is refused.
    pub fn claim(env: &Env, vault_id: u64, employee: Address) -> Result<i128, Error> {
        let mut vault = load_vault(env, vault_id)?;
        if employee != vault.employee {
            return Err(Error::Unauthorized);
        }
        employee.require_auth();
        if vault.entitlement == 0 {
            return Err(Error::NoEntitlement);
        }
        let now = env.ledger().timestamp();
        if !claim_window_open(&vault, now) {
            return Err(Error::ClaimNotOpen);
        }
        let payable = payable_now(&vault);
        if payable <= 0 {
            return Err(Error::NothingToClaim);
        }

        vault.claimed = vault
            .claimed
            .checked_add(payable)
            .ok_or(Error::ArithmeticOverflow)?;
        save_vault(env, vault_id, &vault);
        token::TokenClient::new(env, &Self::token(env)).transfer(
            &env.current_contract_address(),
            &employee,
            &payable,
        );
        Claimed {
            vault_id,
            amount: payable,
            claimed_total: vault.claimed,
            shortfall: shortfall(&vault),
        }
        .publish(env);
        Ok(payable)
    }

    /// Record the end of employment. Both parties must sign: a
    /// termination the employer could declare alone would be a button
    /// for erasing entitlements, and contested dismissals belong to the
    /// labour inspector, not to this contract (see SPEC.md).
    ///
    /// PKWTT ending from 30 days before the holiday keeps the
    /// entitlement, with service measured at termination, and the claim
    /// opens at once. Earlier endings, and PKWT ending before the
    /// holiday, owe no THR for this holiday (Pasal 7).
    pub fn record_termination(
        env: &Env,
        vault_id: u64,
        terminated_at: u64,
    ) -> Result<(), Error> {
        let mut vault = load_vault(env, vault_id)?;
        vault.employer.require_auth();
        vault.employee.require_auth();
        if vault.terminated_at.is_some() {
            return Err(Error::AlreadyTerminated);
        }
        let now = env.ledger().timestamp();
        if !is_midnight(terminated_at)
            || terminated_at < vault.service_start
            || terminated_at >= vault.holiday_date
            || terminated_at > now
        {
            return Err(Error::InvalidTermination);
        }

        vault.terminated_at = Some(terminated_at);
        vault.service_months = completed_months(vault.service_start, terminated_at);
        let protected = vault.employment_kind == EmploymentKind::Pkwtt
            && terminated_at >= vault.holiday_date.saturating_sub(TERMINATION_WINDOW);
        vault.entitlement = if protected {
            rules::entitlement(vault.monthly_wage, vault.service_months)
                .ok_or(Error::ArithmeticOverflow)?
        } else {
            0
        };
        // Deposits already covering the reduced entitlement were on
        // time when they arrived, not when the paperwork caught up.
        if vault.entitlement > 0
            && vault.accrued >= vault.entitlement
            && vault.fully_funded_at.is_none()
        {
            vault.fully_funded_at = vault.last_deposit_at;
        }
        save_vault(env, vault_id, &vault);
        TerminationRecorded {
            vault_id,
            terminated_at,
            entitlement: vault.entitlement,
        }
        .publish(env);
        Ok(())
    }

    /// Pay some or all of the Pasal 10 fine, straight from the employer
    /// to the welfare address. Topping up the vault does not settle the
    /// fine, and the fine never comes out of the worker's THR.
    /// Returns the amount still outstanding.
    pub fn pay_fine(
        env: &Env,
        vault_id: u64,
        employer: Address,
        amount: i128,
    ) -> Result<i128, Error> {
        let mut vault = load_vault(env, vault_id)?;
        if employer != vault.employer {
            return Err(Error::Unauthorized);
        }
        employer.require_auth();
        if amount <= 0 {
            return Err(Error::InvalidAmount);
        }
        let outstanding = fine_due(&vault, env.ledger().timestamp())? - vault.fine_paid;
        if outstanding <= 0 {
            return Err(Error::NoFineDue);
        }
        if amount > outstanding {
            return Err(Error::FineOverpayment);
        }

        token::TokenClient::new(env, &Self::token(env))
            .transfer(&employer, &vault.welfare_fund, &amount);
        vault.fine_paid = vault
            .fine_paid
            .checked_add(amount)
            .ok_or(Error::ArithmeticOverflow)?;
        save_vault(env, vault_id, &vault);
        let remaining = outstanding - amount;
        FinePaid {
            vault_id,
            amount,
            fine_outstanding: remaining,
        }
        .publish(env);
        Ok(remaining)
    }

    /// Public, read-only view of a vault at the current ledger time.
    pub fn status(env: &Env, vault_id: u64) -> Result<VaultStatus, Error> {
        let vault = load_vault(env, vault_id)?;
        let now = env.ledger().timestamp();
        let open = claim_window_open(&vault, now);
        let fine = fine_due(&vault, now)?;
        let shortfall = shortfall(&vault);
        let claimable_now = if open && vault.entitlement > 0 {
            payable_now(&vault).max(0)
        } else {
            0
        };
        Ok(VaultStatus {
            employer: vault.employer,
            employee: vault.employee,
            welfare_fund: vault.welfare_fund,
            monthly_wage: vault.monthly_wage,
            service_start: vault.service_start,
            holiday_date: vault.holiday_date,
            holiday_kind: vault.holiday_kind,
            employment_kind: vault.employment_kind,
            service_months: vault.service_months,
            entitlement: vault.entitlement,
            accrued: vault.accrued,
            claimed: vault.claimed,
            shortfall,
            claimable_now,
            claim_opens_at: vault.holiday_date.saturating_sub(CLAIM_OPENS_BEFORE),
            late_from: vault.holiday_date.saturating_sub(LATE_FROM_BEFORE),
            claim_window_open: open,
            fine_due: fine,
            fine_paid: vault.fine_paid,
            fine_outstanding: (fine - vault.fine_paid).max(0),
            terminated_at: vault.terminated_at,
            fully_funded_at: vault.fully_funded_at,
        })
    }
}

fn shortfall(vault: &Vault) -> i128 {
    (vault.entitlement - vault.accrued).max(0)
}

/// Deposits available to the worker, capped at the entitlement so a
/// termination that reduces it cannot pay out more than is owed.
fn payable_now(vault: &Vault) -> i128 {
    vault.accrued.min(vault.entitlement) - vault.claimed
}

fn claim_window_open(vault: &Vault, now: u64) -> bool {
    if now >= vault.holiday_date.saturating_sub(CLAIM_OPENS_BEFORE) {
        return true;
    }
    // A recorded termination that left an entitlement standing is a
    // qualifying one, and it opens the claim immediately.
    vault.terminated_at.is_some() && vault.entitlement > 0
}

/// The Pasal 10 fine owed at `now`: 5% of the total THR, once the H-7
/// day has passed without the vault being fully funded. A worker who
/// simply has not claimed yet does not make the employer late — funding
/// is what is timed, and the moment funding completed is on record.
fn fine_due(vault: &Vault, now: u64) -> Result<i128, Error> {
    if vault.entitlement == 0 {
        return Ok(0);
    }
    let late_from = vault.holiday_date.saturating_sub(LATE_FROM_BEFORE);
    let late = match vault.fully_funded_at {
        Some(funded_at) => funded_at >= late_from,
        None => now >= late_from,
    };
    if late {
        rules::late_fine(vault.entitlement).ok_or(Error::ArithmeticOverflow)
    } else {
        Ok(0)
    }
}

fn load_vault(env: &Env, vault_id: u64) -> Result<Vault, Error> {
    env.storage()
        .persistent()
        .get(&DataKey::Vault(vault_id))
        .ok_or(Error::VaultNotFound)
}

fn save_vault(env: &Env, vault_id: u64, vault: &Vault) {
    let key = DataKey::Vault(vault_id);
    env.storage().persistent().set(&key, vault);
    let max_ttl = env.storage().max_ttl();
    env.storage()
        .persistent()
        .extend_ttl(&key, max_ttl.saturating_sub(TTL_REFRESH_MARGIN), max_ttl);
}

fn extend_instance_ttl(env: &Env) {
    let max_ttl = env.storage().max_ttl();
    env.storage()
        .instance()
        .extend_ttl(max_ttl.saturating_sub(TTL_REFRESH_MARGIN), max_ttl);
}

#[cfg(test)]
mod test;
