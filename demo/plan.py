#!/usr/bin/env python3
"""Print the testnet demo plan with concrete dates. Sends nothing.

This is deliberately not the demo. Creating keys, using the faucet,
deploying and signing transactions each need the project owner's
explicit go-ahead first, so this script only computes the compressed
calendar and stops.

The calendar is compressed on purpose and must be labelled that way
wherever the demo is shown: three vaults created the same day stand in
for three moments of a real year.

  A  holiday in 7 days  -> the claim window opens today; fund it in
                           three deposits, claim in full, no fine.
  B  holiday in 40 days -> an early claim is refused, and the
                           employer has no function to take deposits back.
  C  holiday in 3 days  -> already late; partial claim, visible 5%
                           fine on the total, top-up, claim the rest,
                           pay the fine to the welfare address.
"""

import datetime as dt

DAY = dt.timedelta(days=1)
today = dt.datetime.now(dt.timezone.utc).replace(
    hour=0, minute=0, second=0, microsecond=0
)


def months_before(date: dt.datetime, months: int) -> dt.datetime:
    year = date.year + (date.month - 1 - months) // 12
    month = (date.month - 1 - months) % 12 + 1
    # Demo dates are chosen mid-month-safe by clamping the day.
    day = min(date.day, 28)
    return date.replace(year=year, month=month, day=day)


def show(name: str, holiday: dt.datetime, service_months: int) -> None:
    start = months_before(holiday, service_months)
    print(f"vault {name}:")
    print(f"  service_start {start.date()}  ({int(start.timestamp())})")
    print(f"  holiday_date  {holiday.date()}  ({int(holiday.timestamp())})")
    print(f"  claim opens   {(holiday - 7 * DAY).date()}, late from {(holiday - 6 * DAY).date()}")


print(f"today (UTC) {today.date()}")
print("monthly wage for the demo: 120 XLM = 1200000000 stroops")
show("A (12 months, claim today)", today + 7 * DAY, 12)
show("B (6 months, early claim refused)", today + 40 * DAY, 6)
show("C (12 months, already late)", today + 3 * DAY, 12)
print()
print("STOP: no keys, faucet, deploy or signing happen here.")
print("Those steps run only after the owner's explicit go-ahead;")
print("see demo/README.md for exactly what would be signed.")
