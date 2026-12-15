// Demo transactions, transcribed from demo/README.md (15 on-chain, 1 refused
// in simulation with no hash). Links go to the public testnet explorer.
export const TRANSACTIONS = [
  {
    "step": "Upload WASM",
    "result": "hash c2f3ecfa…c671",
    "hash": "3d757efbfe149e66460b474440b3208766ffa5d2ffae0be4e945fa40f7c3b1c2"
  },
  {
    "step": "Deploy with native XLM SAC as constructor token",
    "result": "contract CA54DRCZ…YUDD",
    "hash": "87e9246e13b49abec38e28f92a1beeac1c86cbd36d3ec9d54d3fefbc57c49fb9"
  },
  {
    "step": "Vault 0 created (service 2025-12-22, holiday 2026-12-22, 12 months)",
    "result": "vault 0, entitlement 120 XLM",
    "hash": "870a09eef07341023c74f47bacdee24c9e0745d313a3787eb2911ffa009a29f2"
  },
  {
    "step": "Vault 0 deposit 40 XLM",
    "result": "accrued 40 XLM",
    "hash": "06df805314c0485dc261d0495820b36ab0e02c29d0851516c35a028864c62e11"
  },
  {
    "step": "Vault 0 deposit 40 XLM",
    "result": "accrued 80 XLM",
    "hash": "281215a97e69e10110bf34af91edb65eb8a9a704eb0af40442b0f2f45ecf2c4b"
  },
  {
    "step": "Vault 0 deposit 40 XLM",
    "result": "accrued 120 XLM, fully funded on H-7",
    "hash": "4d1e494efd29a2e78b9e3ab6bc0ecc9dd410d9bc0fcc6095ff5129addb0db7b9"
  },
  {
    "step": "Vault 0 claim by employee",
    "result": "120 XLM paid",
    "hash": "a4b9545c6749a2fda5053820c0873a0626d17a6b88193f94077e29c3f5aad00a"
  },
  {
    "step": "Vault 1 created (service 2026-07-24, holiday 2027-01-24, 6 months)",
    "result": "vault 1, entitlement 60 XLM pro-rata",
    "hash": "793f711f0d02492dd47b718f71f019ea6e20f023655e856f96360af87f433d30"
  },
  {
    "step": "Vault 1 deposit 30 XLM",
    "result": "accrued 30 XLM",
    "hash": "c45840d3e81df1d2fcbfe36182cf436c5ce8b7714d0be6f64a48b027a1f59749"
  },
  {
    "step": "Vault 1 early claim",
    "result": "refused in simulation: HostError: Error(Contract, #8) = ClaimNotOpen; no transaction was sent, so there is no hash for this step",
    "hash": null
  },
  {
    "step": "Vault 2 created (service 2025-12-18, holiday 2026-12-18, 12 months)",
    "result": "vault 2, entitlement 120 XLM, already past H-7",
    "hash": "6e4268d8c8f752ff2d4f1c593b710d6cedaf8e2f180a2c7fac5141e2cf0dd403"
  },
  {
    "step": "Vault 2 deposit 70 XLM",
    "result": "accrued 70 XLM",
    "hash": "17834b081fb13a50509d149a75881abceb51d2f59973e8e4d91fdb939acabb88"
  },
  {
    "step": "Vault 2 partial claim",
    "result": "70 XLM paid, remainder not locked",
    "hash": "ad30de6ee129ca85820ef48f5617369807beb723f6f51dae329157a2a483d539"
  },
  {
    "step": "Vault 2 top-up 50 XLM",
    "result": "accrued 120 XLM, funded late",
    "hash": "e88aaa78849469d3998883bca80e2d6a88ae9567b46960c08813b772e8f68fbc"
  },
  {
    "step": "Vault 2 claim the rest",
    "result": "50 XLM paid",
    "hash": "83c41a4ffdd68f48737018cfa0486a3ade6eb877bd5b7e544832f32b349d2987"
  },
  {
    "step": "Vault 2 fine paid to welfare fund",
    "result": "6 XLM (5% of the 120 XLM total), outstanding 0",
    "hash": "db76bfc10494c9a9e14c7e6cf3fea8c5fdcaeb20c8f1e91ca94761bb5f315d7f"
  }
];
