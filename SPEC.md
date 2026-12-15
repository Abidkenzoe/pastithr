# PastiTHR — specification

Created 2026-12-15, inside the Stellar Hacks: Full Orbit submission
window. The contract was deployed on Stellar testnet the same day
(`CA54DRCZMREJCZBLKV5HAWEUAJPRJP2PY4WG6XPCMLISGH4MZN34YUDD`) and a
three-vault demo was run; see [demo/README.md](demo/README.md).

## The problem and the law

THR (*tunjangan hari raya*) is Indonesia's mandatory religious-holiday
allowance. Every year some employers reach the holiday without the cash,
pay late, pay in instalments, or do not pay at all — the Ministry of
Manpower runs a complaint post for exactly this. The worker usually
finds out at H-7, when it is too late to do anything.

PastiTHR turns the obligation into a vault that fills up in the open:
the employer deposits towards a computed entitlement during the year,
the worker can verify the balance at any moment, deposits cannot be
taken back, and a shortfall or a late fine is visible on-chain instead
of being an argument.

Rules checked 2026-12-15 against the primary text of Peraturan Menteri
Ketenagakerjaan Nomor 6 Tahun 2016 (Berita Negara No. 375, 2016),
https://www.peraturan.go.id/files/bn375-2016.pdf , and its JDIH Kemnaker
record, which lists it as in force:
https://jdih.kemnaker.go.id/peraturan/detail/1207/peraturan-menteri-nomor-6-tahun-2016

This is an engineering reading, **not legal advice**:

| Rule | Article |
|---|---|
| Holidays: Idul Fitri, Natal, Nyepi, Waisak, Imlek, per worker | Pasal 1, 5 |
| Entitled after 1 continuous month; PKWTT and PKWT alike | Pasal 2 |
| 12+ months: 1 month's wage. 1–<12 months: months/12 × 1 month's wage | Pasal 3(1) |
| One month's wage = clean wage, or base wage plus fixed allowances; daily workers use an average | Pasal 3(2–3) |
| A higher amount agreed in contract, company regulation, collective agreement or custom wins | Pasal 4 |
| Paid in full at the latest 7 days before the worker's holiday | Pasal 5(4) |
| Paid in rupiah | Pasal 6 |
| PKWTT employment ending from 30 days before the holiday keeps that year's THR | Pasal 7(1–2) |
| That protection does not apply to PKWT ending before the holiday | Pasal 7(3) |
| Late payment: fine of 5% of the **total** THR that had to be paid, without removing the duty to pay it | Pasal 10(1–2) |
| The fine is managed for worker welfare under company regulation or collective agreement | Pasal 10(3) |

Three corrections to the first draft of this spec came out of reading
the primary text: the fine is 5% of the total THR, not of the unpaid
part; the fine belongs to a worker-welfare arrangement, not
automatically to the individual worker; and fixed-term (PKWT) workers
are explicitly outside the 30-day termination protection, so the
employment kind is part of a vault.

## Design decisions

1. **One contract, many vaults, one token, no admin.** The constructor
   fixes only the token address. The testnet demo uses the native
   XLM Stellar Asset Contract, clearly labelled as a stand-in: real THR
   must be rupiah (Pasal 6), so mainnet needs an IDR anchor asset.
   There is no admin, withdraw, refund, pause or upgrade function.
   Tokens that enter a vault can only leave to its worker.

2. **Calendar months, measured at the holiday.** Service is completed
   Gregorian months, not 30-day blocks: 31 January completes a month on
   28/29 February, 29 February 2024 completes a year on 28 February
   2025, and 31 January to 30 March is still one month. The regulation
   does not name a measurement date in so many words; the entitlement
   is *for* a holiday and the daily-worker average is taken before it,
   so service is measured at the holiday, or at termination once one is
   recorded. Pro-rata and fine divisions round up, so integer token
   units never pay below the formula.

3. **Dates are UTC midnights of the calendar date.** In western
   Indonesia that is 07:00 local on the same date: the claim opens on
   the morning of H-7 and lateness begins on the morning of H-6. The
   employer gets the whole H-7 day to pay, matching "at the latest
   seven days before". Holiday dates are entered at creation; there is
   no oracle, and the terms are public and immutable from that moment,
   so a worker can check them before relying on the vault.

4. **Deposits are capped at the entitlement.** With no clawback, an
   overpayment would be trapped forever, so the contract refuses it.
   The wage entered is the Pasal 3 monthly basis (daily-worker averages
   and Pasal 4 higher agreements are settled off-chain and entered as
   that basis). A vault that could never owe anything — under one month
   of service by the holiday — is refused at creation.

5. **Claims never lock the remainder.** A claim pays deposits up to the
   entitlement minus what was already claimed. Claim half from an
   underfunded vault, and the rest stays claimable if the employer tops
   up. Only a claim with nothing payable, a claim before the window, or
   a claim by the wrong party is refused. The window opens at H-7, or
   immediately after a qualifying termination.

6. **Termination needs both signatures.** A termination the employer
   could declare alone would be a button for erasing entitlements.
   Contested dismissals belong to the labour inspector (Pasal 9), not
   to this contract; what is recorded here is the ending both parties
   acknowledge. PKWTT ending from 30 days before the holiday keeps the
   entitlement with service measured at termination; earlier endings
   and PKWT endings before the holiday owe nothing for that holiday.

7. **The fine is timed on funding, and paid separately.** A worker who
   has not claimed yet does not make the employer late: the contract
   records when deposits first covered the entitlement, and the fine
   exists only if that moment was at or after H-6, or never came.
   Topping up late does not erase it, it is never taken out of the
   worker's THR, and `pay_fine` moves real tokens from the employer to
   the welfare address named at creation — which cannot be the employer
   itself.

8. **Soroban practice.** Stored parties are checked and must sign
   (`require_auth`); token movement goes through the token client;
   typed errors; checked arithmetic throughout; typed events for
   creation, accrual, claim, termination and fine payment; vaults in
   persistent storage with TTL extended to the network maximum on every
   write, instance TTL likewise. `status` is a read-only view carrying
   entitlement, accrued, claimed, shortfall, claimable now, window,
   fine due/paid/outstanding and termination state.

## Honest limitations

- **Forfeited or excess deposits stay locked.** If employment ends in a
  way that owes nothing, or a qualifying termination reduces the
  entitlement below what was deposited, the difference cannot leave:
  that is the price of having no clawback path for an employer to
  abuse. A production version needs a dispute-aware release, designed
  with labour counsel — not a unilateral refund button.
- **The contract cannot see the real world.** Wage, start date, holiday
  and termination are inputs. Immutability and dual signatures make
  them hard to fudge quietly; they do not make them true.
- Testnet XLM is not rupiah, the demo calendar is compressed and
  labelled as such, and nothing here has been audited.

## Interface

- `create_vault(employer, employee, welfare_fund, monthly_wage,
  service_start, holiday_date, holiday_kind, employment_kind) -> u64`
- `accrue(vault_id, employer, amount) -> i128` (gross accrued)
- `claim(vault_id, employee) -> i128` (paid out)
- `record_termination(vault_id, terminated_at)` (both parties sign)
- `pay_fine(vault_id, employer, amount) -> i128` (fine outstanding)
- `status(vault_id) -> VaultStatus`, `token()`, `vault_count()`

## Tests

Calendar table (0/1/6/11/12/24 months, end-of-month and leap edges),
formula table and rounding, claim refused one second before H-7 and
paid at H-7 with real Stellar Asset Contract balances, termination at
31/30/1 days and PKWT, shortfall → partial claim → late top-up →
remainder, fine at 5% of the total and its separate payment, on-time
funding never fined, wrong parties and missing signatures refused, no
clawback path, vault isolation, and input validation.
