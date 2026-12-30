# Working on PastiTHR

No secrets are needed to build or test this project, and none may be
added to the repository. Do not create keys, call a faucet, deploy, or
send any transaction without the project owner's explicit go-ahead for
that exact step.

## Toolchain (verified 2026-12-15)

- Rust 1.100.1 via rustup 1.29.3, target `wasm32v1-none`
  (`rust-toolchain.toml` pins this)
- `soroban-sdk` = 30.0.0 (pinned in `Cargo.toml`; testnet runs
  Protocol 30)
- Stellar CLI 30.0.1 — contracts using soroban-sdk 30 must be built
  with `stellar contract build`, not plain `cargo build`

Install Rust from https://rustup.rs and the Stellar CLI from the
official stellar/stellar-cli releases; verify the published checksums.

## Commands

```sh
cargo test                 # calendar, rules and contract tests
stellar contract build     # WASM in target/wasm32v1-none/release/
node web/serve.mjs         # static preview of docs/, http://localhost:8787
node --test web/thr.test.mjs  # calculator/XDR tests, pinned to the Rust tables
```

The page in `docs/` is static and GitHub Pages-ready (publish from the
`docs/` folder); it needs no server, dependencies, build or secrets.
It is live, not a snapshot: the browser itself simulates the contract's
public `status(vault_id)` view (unsigned envelope, empty signature
list) against the official testnet RPC, which sends CORS headers, and
shows an honest error instead of stale numbers if the RPC is
unreachable. Never add a baked-in balance or a signing path to it.
`docs/thr.js` mirrors the contract formula for the rupiah calculator;
keep it pinned to the Rust tables via `web/thr.test.mjs`.

On a small machine, `CARGO_BUILD_JOBS=2 cargo test` keeps memory sane.

## Layout

- `contracts/thr-vault/src/lib.rs` — the contract
- `contracts/thr-vault/src/calendar.rs` — pure calendar math
- `contracts/thr-vault/src/rules.rs` — Permenaker 6/2016 amounts
- `contracts/thr-vault/src/test.rs` — host tests with a real asset contract
- `docs/` — the static live page + THR calculator (GitHub Pages source)
- `docs/xdr.js` — the minimal Stellar XDR slice the simulation needs
- `docs/thr.js` — the contract formula mirrored for the calculator
- `docs/transactions.js` — mirrors demo/README.md
- `web/serve.mjs` — local static preview only; `web/thr.test.mjs` — web tests
- `demo/README.md` — deployed contract, every demo transaction, final state
- `demo/pastithr-demo.mp4` — 90-second captioned demo video, with
  `demo/pastithr-demo-captions.txt` as its script
- `screenshots/` — desktop and mobile captures of the live page
- `SPEC.md` — law, design decisions, limitations. Read it before
  changing any rule; the fine, PKWT and termination behaviour are
  deliberate and sourced there.
