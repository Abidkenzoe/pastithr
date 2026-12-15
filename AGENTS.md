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
node web/serve.mjs         # live read-only status page, http://localhost:8787
```

The web page needs stock Node 20+ and nothing else — no dependencies, no
build, no secrets. It is live, not a snapshot: every load simulates the
contract's public `status(vault_id)` view (unsigned envelope, empty
signature list) against the official testnet RPC, and shows an honest
error instead of stale numbers if the RPC is unreachable. Never add a
baked-in balance or a signing path to it.

On a small machine, `CARGO_BUILD_JOBS=2 cargo test` keeps memory sane.

## Layout

- `contracts/thr-vault/src/lib.rs` — the contract
- `contracts/thr-vault/src/calendar.rs` — pure calendar math
- `contracts/thr-vault/src/rules.rs` — Permenaker 6/2016 amounts
- `contracts/thr-vault/src/test.rs` — host tests with a real asset contract
- `web/serve.mjs` — status page server + read-only RPC simulation
- `web/xdr.mjs` — the minimal Stellar XDR slice that simulation needs
- `web/public/` — the page itself; `transactions.js` mirrors demo/README.md
- `demo/README.md` — deployed contract, every demo transaction, final state
- `demo/pastithr-demo.mp4` — 90-second captioned demo video, with
  `demo/pastithr-demo-captions.txt` as its script
- `screenshots/` — desktop and mobile captures of the live page
- `SPEC.md` — law, design decisions, limitations. Read it before
  changing any rule; the fine, PKWT and termination behaviour are
  deliberate and sourced there.
