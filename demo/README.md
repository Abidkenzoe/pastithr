# Testnet demo — run 2026-12-15

Deployed and run on Stellar **testnet** on 2026-12-15 (11:37–11:41 UTC),
after the project owner's explicit go-ahead. No real money: three fresh
testnet-only keys were funded by the official testnet faucet (10,000 test
XLM each), and testnet XLM stands in for rupiah — real THR must be paid in
rupiah (Permenaker 6/2016, Pasal 6). Not legal advice, not audited.

**The calendar is compressed.** Three vaults created the same day stand in
for three moments of a real year, and their holiday dates were chosen
relative to the demo day (2026-12-15), not taken from a real religious
calendar:

- **Vault 0 — on time.** Holiday in 7 days, so the claim window opened on
  the demo day. Funded in three deposits, claimed in full, no fine.
- **Vault 1 — too early.** Holiday in 40 days. An early claim was refused
  by the contract, and the employer has no function to take deposits back.
- **Vault 2 — already late.** Holiday in 3 days. Partial claim, visible 5%
  fine on the total, top-up, claim the rest, fine paid to the welfare
  address.

Monthly wage in every vault: 120 testnet XLM = 1,200,000,000 stroops
(1 XLM = 10,000,000 stroops). All vaults are PKWTT. Termination is not in
the live demo, because it needs both parties on one transaction; it is
covered by the contract tests.

## Contract and roles

- Contract: `CA54DRCZMREJCZBLKV5HAWEUAJPRJP2PY4WG6XPCMLISGH4MZN34YUDD`
  ([Stellar Lab](https://lab.stellar.org/r/testnet/contract/CA54DRCZMREJCZBLKV5HAWEUAJPRJP2PY4WG6XPCMLISGH4MZN34YUDD))
- WASM hash: `c2f3ecfa45bbc35facad99767a6075386183ddc10d427be2bce4fea3aba7c671`
  (19,692 bytes optimized, the exact build the 21 local tests pass on)
- Token: native XLM Stellar Asset Contract on testnet,
  `CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC`,
  resolved with the Stellar CLI at deploy time
- Employer: `GDWL5VJHHP7CGIOFMQBOUPF4WP5OKBSBHSUJAKT2DG64OQ4PNV6NVEL6`
- Employee: `GBCFHHUP3C4RZUR5QBPV3USOFJSP4BXAW22VA3RJKW267AFZ5W6VGK2D`
- Welfare fund: `GDBSHR4KOEX4P4H2Q3NZX3ADF32K2KQVQC43HCL7EFYNPHYNXVTUYC3P`

Only public addresses are recorded here. No secret is in this repository.

## Transactions

Every step was simulated before signing. All hashes below were read back
from Horizon testnet as successful.

| Step | Result | Transaction |
|---|---|---|
| Upload WASM | hash `c2f3ecfa…c671` | [3d757efb…](https://stellar.expert/explorer/testnet/tx/3d757efbfe149e66460b474440b3208766ffa5d2ffae0be4e945fa40f7c3b1c2) |
| Deploy with native XLM SAC as constructor token | contract `CA54DRCZ…YUDD` | [87e9246e…](https://stellar.expert/explorer/testnet/tx/87e9246e13b49abec38e28f92a1beeac1c86cbd36d3ec9d54d3fefbc57c49fb9) |
| Vault 0 created (service 2025-12-22, holiday 2026-12-22, 12 months) | vault 0, entitlement 120 XLM | [870a09ee…](https://stellar.expert/explorer/testnet/tx/870a09eef07341023c74f47bacdee24c9e0745d313a3787eb2911ffa009a29f2) |
| Vault 0 deposit 40 XLM | accrued 40 XLM | [06df8053…](https://stellar.expert/explorer/testnet/tx/06df805314c0485dc261d0495820b36ab0e02c29d0851516c35a028864c62e11) |
| Vault 0 deposit 40 XLM | accrued 80 XLM | [281215a9…](https://stellar.expert/explorer/testnet/tx/281215a97e69e10110bf34af91edb65eb8a9a704eb0af40442b0f2f45ecf2c4b) |
| Vault 0 deposit 40 XLM | accrued 120 XLM, fully funded on H-7 | [4d1e494e…](https://stellar.expert/explorer/testnet/tx/4d1e494efd29a2e78b9e3ab6bc0ecc9dd410d9bc0fcc6095ff5129addb0db7b9) |
| Vault 0 claim by employee | 120 XLM paid | [a4b9545c…](https://stellar.expert/explorer/testnet/tx/a4b9545c6749a2fda5053820c0873a0626d17a6b88193f94077e29c3f5aad00a) |
| Vault 1 created (service 2026-07-24, holiday 2027-01-24, 6 months) | vault 1, entitlement 60 XLM pro-rata | [793f711f…](https://stellar.expert/explorer/testnet/tx/793f711f0d02492dd47b718f71f019ea6e20f023655e856f96360af87f433d30) |
| Vault 1 deposit 30 XLM | accrued 30 XLM | [c45840d3…](https://stellar.expert/explorer/testnet/tx/c45840d3e81df1d2fcbfe36182cf436c5ce8b7714d0be6f64a48b027a1f59749) |
| Vault 1 early claim | **refused in simulation**: `HostError: Error(Contract, #8)` = `ClaimNotOpen`; no transaction was sent, so there is no hash for this step | — |
| Vault 2 created (service 2025-12-18, holiday 2026-12-18, 12 months) | vault 2, entitlement 120 XLM, already past H-7 | [6e4268d8…](https://stellar.expert/explorer/testnet/tx/6e4268d8c8f752ff2d4f1c593b710d6cedaf8e2f180a2c7fac5141e2cf0dd403) |
| Vault 2 deposit 70 XLM | accrued 70 XLM | [17834b08…](https://stellar.expert/explorer/testnet/tx/17834b081fb13a50509d149a75881abceb51d2f59973e8e4d91fdb939acabb88) |
| Vault 2 partial claim | 70 XLM paid, remainder not locked | [ad30de6e…](https://stellar.expert/explorer/testnet/tx/ad30de6ee129ca85820ef48f5617369807beb723f6f51dae329157a2a483d539) |
| Vault 2 top-up 50 XLM | accrued 120 XLM, funded late | [e88aaa78…](https://stellar.expert/explorer/testnet/tx/e88aaa78849469d3998883bca80e2d6a88ae9567b46960c08813b772e8f68fbc) |
| Vault 2 claim the rest | 50 XLM paid | [83c41a4f…](https://stellar.expert/explorer/testnet/tx/83c41a4ffdd68f48737018cfa0486a3ade6eb877bd5b7e544832f32b349d2987) |
| Vault 2 fine paid to welfare fund | 6 XLM (5% of the 120 XLM total), outstanding 0 | [db76bfc1…](https://stellar.expert/explorer/testnet/tx/db76bfc10494c9a9e14c7e6cf3fea8c5fdcaeb20c8f1e91ca94761bb5f315d7f) |

## Final state, read back from chain

Read with the contract's public `status` view after the last transaction:

| Vault | Service | Entitlement | Accrued | Claimed | Shortfall | Fine due / paid | Window |
|---|---|---|---|---|---|---|---|
| 0 | 12 months | 120 XLM | 120 XLM | 120 XLM | 0 | 0 / 0 | open, nothing left to claim |
| 1 | 6 months | 60 XLM | 30 XLM | 0 | 30 XLM | 0 / 0 | closed, opens 2027-01-17 |
| 2 | 12 months | 120 XLM | 120 XLM | 120 XLM | 0 | 6 / 6 XLM, outstanding 0 | open, nothing left to claim |

Balances agree: the employee received 240 XLM of THR (120 + 70 + 50, minus
small testnet fees), the welfare fund is up exactly 6 XLM, and the contract
still holds exactly 30 XLM — vault 1's deposit, which nobody can take back
and the worker cannot claim before H-7.

`python3 demo/plan.py` still only prints a compressed calendar relative to
today and sends nothing; the run recorded above used the dates it computed
on 2026-12-15.
