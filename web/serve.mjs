// PastiTHR status page: a read-only window on the testnet contract.
//
//   node web/serve.mjs            # then open http://localhost:8787
//
// Stock Node 20+, zero dependencies, no build step, no secrets. Every
// page load asks the official Stellar testnet RPC to *simulate* the
// contract's public `status(vault_id)` view against the current
// ledger — an unsigned envelope with an empty signature list, never
// submitted. If the RPC is unreachable the page says so; it never
// falls back to numbers baked in here, because a status page that
// quietly shows yesterday's chain is worse than one that admits it
// cannot see the chain at all.

import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { decodeScVal, invokeEnvelope, scvU64 } from "./xdr.mjs";

const RPC_URL = process.env.STELLAR_RPC_URL ?? "https://soroban-testnet.stellar.org";
const PORT = Number(process.env.PORT ?? 8787);
const CONTRACT_ID = "CA54DRCZMREJCZBLKV5HAWEUAJPRJP2PY4WG6XPCMLISGH4MZN34YUDD";
// A simulation envelope needs some existing public account as its
// nominal source. This is the demo employer's public address (see
// demo/README.md); nothing is signed with it, here or anywhere else
// in this page.
const SIMULATION_SOURCE = "GDWL5VJHHP7CGIOFMQBOUPF4WP5OKBSBHSUJAKT2DG64OQ4PNV6NVEL6";
const PUBLIC_DIR = fileURLToPath(new URL("./public/", import.meta.url));

async function rpc(method, params = {}) {
  const response = await fetch(RPC_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) throw new Error(`RPC ${method}: HTTP ${response.status}`);
  const body = await response.json();
  if (body.error) throw new Error(`RPC ${method}: ${body.error.message ?? JSON.stringify(body.error)}`);
  return body.result;
}

async function view(functionName, args = []) {
  const transaction = invokeEnvelope({
    sourceAccount: SIMULATION_SOURCE,
    contractId: CONTRACT_ID,
    functionName,
    args,
  });
  const result = await rpc("simulateTransaction", { transaction });
  if (result.error) throw new Error(`${functionName} simulation: ${result.error}`);
  const xdr = result.results?.[0]?.xdr;
  if (!xdr) throw new Error(`${functionName} simulation returned no value`);
  return { value: decodeScVal(xdr), latestLedger: result.latestLedger };
}

// BigInt stroops travel as strings so JSON cannot round them; a unit
// enum variant (["Pkwtt"]) becomes its name.
function plain(value) {
  if (typeof value === "bigint") return value.toString();
  if (Array.isArray(value))
    return value.length === 1 && typeof value[0] === "string" ? value[0] : value.map(plain);
  if (value && typeof value === "object")
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, plain(v)]));
  return value;
}

async function chainStatus() {
  const [health, count] = await Promise.all([rpc("getHealth"), view("vault_count")]);
  const vaultCount = Number(count.value);
  const vaults = await Promise.all(
    Array.from({ length: vaultCount }, async (_, id) => {
      const { value } = await view("status", [scvU64(id)]);
      return { id, ...plain(value) };
    }),
  );
  return {
    contractId: CONTRACT_ID,
    rpcUrl: RPC_URL,
    network: "Stellar testnet",
    latestLedger: health.latestLedger,
    latestLedgerCloseTime: Number(health.latestLedgerCloseTime),
    fetchedAt: new Date().toISOString(),
    vaultCount,
    vaults,
  };
}

const TYPES = { ".html": "text/html; charset=utf-8", ".css": "text/css", ".js": "text/javascript" };

const server = createServer(async (req, res) => {
  const url = new URL(req.url, "http://localhost");
  if (url.pathname === "/api/status") {
    try {
      const status = await chainStatus();
      res.writeHead(200, { "Content-Type": "application/json", "Cache-Control": "no-store" });
      res.end(JSON.stringify(status));
    } catch (error) {
      res.writeHead(502, { "Content-Type": "application/json", "Cache-Control": "no-store" });
      res.end(JSON.stringify({ error: `Could not read the testnet RPC: ${error.message}` }));
    }
    return;
  }
  const name = url.pathname === "/" ? "index.html" : normalize(url.pathname).replace(/^[/\\]+/, "");
  if (name.includes("..") || !TYPES[extname(name)]) { res.writeHead(404); return res.end("not found"); }
  try {
    const body = await readFile(join(PUBLIC_DIR, name));
    res.writeHead(200, { "Content-Type": TYPES[extname(name)] });
    res.end(body);
  } catch {
    res.writeHead(404); res.end("not found");
  }
});

server.listen(PORT, () => {
  console.log(`PastiTHR status (read-only, Stellar testnet): http://localhost:${PORT}`);
  console.log(`Contract ${CONTRACT_ID} via ${RPC_URL}`);
});
