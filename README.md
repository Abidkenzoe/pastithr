# PastiTHR

**Indonesia's mandatory holiday allowance, accrued in the open so it
cannot vanish before the holiday.**

| Try it | |
| --- | --- |
| **Live demo** | https://abidkenzoe.github.io/pastithr/ — no install, no wallet: your browser reads the three testnet vaults straight from the official Stellar RPC, and the THR calculator runs the contract's own formula in rupiah. *(Goes live when GitHub Pages is enabled from `docs/`; until then `node web/serve.mjs` serves the identical page locally.)* |
| **Contract** | [`CA54DRCZMREJCZBLKV5HAWEUAJPRJP2PY4WG6XPCMLISGH4MZN34YUDD`](https://lab.stellar.org/r/testnet/contract/CA54DRCZMREJCZBLKV5HAWEUAJPRJP2PY4WG6XPCMLISGH4MZN34YUDD) on Stellar testnet · [deploy transaction](https://stellar.expert/explorer/testnet/tx/87e9246e13b49abec38e28f92a1beeac1c86cbd36d3ec9d54d3fefbc57c49fb9) |
| **Video** | [90-second demo](https://cdn.jsdelivr.net/gh/Abidkenzoe/pastithr@71442b77283832fc69e0ee6c6b693377d1181aa6/demo/pastithr-demo.mp4), English captions |
| **Proof** | 21/21 contract tests · 10/10 web/calculator tests · every demo transaction in [demo/README.md](demo/README.md) |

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

The scale is not niche. BPS counted **57.14 million employees**
(buruh/karyawan/pegawai) in Indonesia in August 2026 — the core
population entitled to THR — at an average wage of IDR 3.42 million a
month, so the annual THR pool is on the order of IDR 195 trillion
(57.14M × IDR 3.42M, an upper-bound estimate, not a market-size claim).
And the failure mode is measured every year: by 18 March 2026, the
Ministry of Manpower's THR complaint post had already received
**2,113 complaints involving 1,388 companies** — 1,273 for THR not paid
at all, 474 for payment against the rules, 366 for late payment
([BPS Sakernas, Aug 2026](https://www.bps.go.id/id/pressrelease/2026/11/05/169961/tingkat-pengangguran-terbuka--tpt--sebesar-4-75-persen---rata-rata-upah-buruh-sebesar-3-42-juta-rupiah.html);
[Kemnaker press release, 19 Mar 2026](https://infopublik.id/index.php/kategori/nasional-ekonomi-bisnis/963343/posko-thr-tetap-buka-saat-libur-kemnaker-prioritaskan-aduan-pekerja)).
A complaint post is what you need when the money's absence is discovered
at H-7. PastiTHR is the version where it was visible all year.

Full rules, sources, design decisions and honest limitations:
[SPEC.md](SPEC.md).

## One-command demo

The page in `docs/` is static and needs no server, wallet, key, secret,
dependency install or build step — that is how it is published on GitHub
Pages. To preview the identical page locally with stock Node 20+:

```sh
node web/serve.mjs   # then open http://localhost:8787
```

Every page load reads the three deployed testnet vaults live: the browser
itself simulates the contract's public `status(vault_id)` view against the
official Stellar testnet RPC, which sends CORS headers, so no server of
ours sits between the reader and the chain. If the RPC does not answer,
the page says so instead of showing stale numbers — there are no baked-in
balances. The same page carries a THR calculator in rupiah: wage, service
start, holiday, PKWTT/PKWT and an optional end of employment go in;
entitlement, the H-7 claim date, the 5%-of-total late fine and an equal
monthly set-aside plan come out, computed with the contract's own formula
(`docs/thr.js`, pinned to the Rust tables by `web/thr.test.mjs`). Nothing
typed into it leaves the browser.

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
- **Live page + THR calculator** (`docs/`, static, GitHub Pages-ready):
  the browser reads all three vaults straight from the chain on every
  load — unsigned `simulateTransaction` calls to the contract's public
  `status(vault_id)` view against the official testnet RPC, current
  ledger shown. No wallet, no key, no server, nothing submitted, no
  baked-in balances. Beside the vaults, a calculator runs the same
  formula in rupiah for any wage, start date, holiday and employment
  kind. Screenshots in `screenshots/` (`live-*.png`,
  `calculator-desktop.png`).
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
cargo test                 # 21 contract tests
node --test web/thr.test.mjs   # 10 calculator/XDR tests, same tables
stellar contract build
python3 demo/plan.py       # prints the demo plan, sends nothing
```

## See it on-chain

Open the live demo above, or preview the identical static page locally
with stock Node 20+, zero dependencies, no build step:

```sh
node web/serve.mjs   # then open http://localhost:8787
```

On every load the browser simulates the contract's read-only `status`
view for each vault against `https://soroban-testnet.stellar.org`
(`?rpc=` points it at another testnet RPC). The envelope is unsigned,
with an empty signature list and sequence number 0 — a simulation is
never submitted. `docs/xdr.js` is the small slice of Stellar XDR that
takes, which is why there is no SDK to install, and `docs/thr.js` is
the calculator's copy of the contract formula. Amounts stay BigInt
stroops end to end, so no balance is ever rounded by a float.

No secrets are needed for any of this, and none are in this repository.

Built solo for Stellar Hacks: Full Orbit, started 2026-12-15 inside
the submission window.
