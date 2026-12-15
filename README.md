# PastiTHR

**Indonesia's mandatory holiday allowance, accrued in the open so it
cannot vanish before the holiday.**

THR (*tunjangan hari raya*) is owed by law to Indonesian workers before
their religious holiday: one month's wage after a year of service,
pro-rata from one month, paid in full at the latest seven days before
the holiday, with a 5% fine for paying late (Permenaker 6/2016). Every
year the Ministry of Manpower opens a complaint post because some
employers reach the holiday without the cash — and the worker finds out
at H-7, too late to do anything.

PastiTHR is a Soroban vault that fills up during the year instead:

- The employer opens a vault for one worker and one holiday. The
  entitlement is computed by the contract from the regulation —
  calendar months of service, pro-rata, PKWTT/PKWT — and the terms are
  public and immutable.
- Deposits go in during the year, smoothing a small employer's cash
  flow, and the worker can verify the balance at any moment.
- **There is no admin and no clawback.** Tokens in a vault can only
  ever leave to its worker.
- The claim opens at H-7, or immediately after a qualifying
  termination (PKWTT ending from 30 days before the holiday). A
  partial claim against an underfunded vault never locks the rest.
- Underfunded after the H-7 day, the 5% fine on the total THR appears
  on-chain as its own obligation, paid separately to a worker-welfare
  address — never taken out of the worker's money.

Full rules, sources, design decisions and honest limitations:
[SPEC.md](SPEC.md).

## One-command demo

No wallet, key, secret, dependency install or build step. With stock
Node 20+:

```sh
node web/serve.mjs   # then open http://localhost:8787
```

Every page load reads the three deployed testnet vaults live through the
contract's public `status(vault_id)` view. The only optional environment
variable is `STELLAR_RPC_URL`; it defaults to the official Stellar testnet
RPC and contains no secret.

## Status

2026-12-15: contract, tests, and a full testnet demo.

- `cargo test` — 21 tests pass: calendar edges (end-of-month, leap
  years), the entitlement table, H-7 claim with real Stellar Asset
  Contract balances, termination at 31/30/1 days, shortfall and late
  top-up, the fine, wrong parties, missing signatures, no clawback.
- `stellar contract build` — `thr_vault.wasm`, 19,692 bytes optimized,
  9 exported functions, WASM hash
  `c2f3ecfa45bbc35facad99767a6075386183ddc10d427be2bce4fea3aba7c671`.
- **Deployed on Stellar testnet:**
  `CA54DRCZMREJCZBLKV5HAWEUAJPRJP2PY4WG6XPCMLISGH4MZN34YUDD`
  ([Stellar Lab](https://lab.stellar.org/r/testnet/contract/CA54DRCZMREJCZBLKV5HAWEUAJPRJP2PY4WG6XPCMLISGH4MZN34YUDD),
  [deploy transaction](https://stellar.expert/explorer/testnet/tx/87e9246e13b49abec38e28f92a1beeac1c86cbd36d3ec9d54d3fefbc57c49fb9)).
  The demo ran three vaults on a compressed, clearly labelled calendar:
  on-time funding claimed in full at H-7 (120 testnet XLM), an early claim
  refused by the contract (`ClaimNotOpen`, simulation only, no hash), and
  a late vault — partial claim, top-up, remainder claimed, and the 5% fine
  on the total (6 XLM) paid separately to the welfare address. Every
  transaction, role address and the final on-chain state:
  [demo/README.md](demo/README.md).
- **Live status page** (`web/`): reads all three vaults straight from the
  chain on every load — unsigned `simulateTransaction` calls to the
  contract's public `status(vault_id)` view against the official testnet
  RPC, with the current ledger shown on the page. No wallet, no key,
  nothing submitted, and no baked-in balances: if the RPC does not answer,
  the page says so instead of showing stale numbers. Screenshots in
  `screenshots/`.
- **Demo video** (`demo/pastithr-demo.mp4`): 90 seconds, 1920×1080,
  English captions burned in, no voiceover. The problem, the encoded
  regulation, screenshots of the real live status page and its testnet
  transaction table, the honest labels, and the mainnet next step.
  Caption script in `demo/pastithr-demo-captions.txt`.
  [Watch it](https://cdn.jsdelivr.net/gh/Abidkenzoe/pastithr@71442b77283832fc69e0ee6c6b693377d1181aa6/demo/pastithr-demo.mp4).

Testnet XLM stands in for rupiah in the demo; real THR must be paid
in rupiah (Pasal 6), so mainnet means an IDR anchor asset. Not legal
advice, not audited.

## Build and test

Rust 1.100.1 with the `wasm32v1-none` target, `soroban-sdk` 30.0.0,
Stellar CLI 30.0.1 (see [AGENTS.md](AGENTS.md)):

```sh
cargo test
stellar contract build
python3 demo/plan.py   # prints the demo plan, sends nothing
```

## See it on-chain

Stock Node 20+, zero dependencies, no build step:

```sh
node web/serve.mjs   # then open http://localhost:8787
```

That serves the status page and, on every load, simulates the contract's
read-only `status` view for each vault against
`https://soroban-testnet.stellar.org` (override with `STELLAR_RPC_URL`).
The envelope it sends is unsigned, with an empty signature list and
sequence number 0 — a simulation is never submitted. `web/xdr.mjs` is the
small slice of Stellar XDR that takes, which is why there is no SDK to
install. Amounts travel as stroop strings and are formatted with BigInt,
so no balance is ever rounded by a float.

No secrets are needed for any of this, and none are in this repository.

Built solo for Stellar Hacks: Full Orbit, started 2026-12-15 inside
the submission window.
