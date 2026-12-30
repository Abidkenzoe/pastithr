// Reads the chain straight from the browser and renders it. The
// official testnet RPC sends CORS headers, so this static page needs
// no server of ours: each load simulates the contract's public
// status(vault_id) view with an unsigned envelope (see xdr.js) and
// shows what comes back. Amounts are stroop BigInts, never floats:
// 1 XLM = 10,000,000 stroops.
import { TRANSACTIONS } from "./transactions.js";
import { decodeScVal, invokeEnvelope, scvU64 } from "./xdr.js";
import { calculateThr, formatDate, parseDate } from "./thr.js";

const CONTRACT_ID = "CA54DRCZMREJCZBLKV5HAWEUAJPRJP2PY4WG6XPCMLISGH4MZN34YUDD";
// A simulation envelope needs some existing public account as its
// nominal source. This is the demo employer's public address (see
// demo/README.md); nothing is signed with it, here or anywhere else.
const SIMULATION_SOURCE = "GDWL5VJHHP7CGIOFMQBOUPF4WP5OKBSBHSUJAKT2DG64OQ4PNV6NVEL6";
// ?rpc= lets a reader point the page at another testnet RPC; the
// default is the official one.
const RPC_URL = new URLSearchParams(location.search).get("rpc")
  ?? "https://soroban-testnet.stellar.org";

const STROOPS = 10_000_000n;
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

function xlm(stroops) {
  const value = BigInt(stroops);
  const whole = value / STROOPS;
  const fraction = (value % STROOPS).toString().padStart(7, "0").replace(/0+$/, "");
  return fraction ? `${whole}.${fraction}` : `${whole}`;
}
const amount = (stroops) => `${xlm(stroops)} XLM`;
const percent = (part, total) =>
  BigInt(total) === 0n ? 0 : Number((BigInt(part) * 1000n) / BigInt(total)) / 10;
const date = (seconds) => new Date(Number(seconds) * 1000)
  .toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

// The demo's scenario names. Everything else on a card is chain state.
const SCENARIOS = {
  0: ["On time", "Funded in three deposits, complete on H-7, claimed in full. No fine, because funding — not claiming — is what is timed."],
  1: ["Still accruing", "Six months of service, so pro-rata. Half deposited, the claim window still closed, and the employer has no function to take the deposit back."],
  2: ["Late, fine paid", "Underfunded past H-7. Partial claim, top-up, remainder claimed — and the 5% fine on the total paid separately to the welfare address."],
};
const HOLIDAYS = { IdulFitri: "Idul Fitri", Natal: "Natal (Christmas)", Nyepi: "Nyepi", Waisak: "Waisak", Imlek: "Imlek" };

function chip(v) {
  if (BigInt(v.fine_outstanding) > 0n) return ["late", "Fine outstanding"];
  if (BigInt(v.fine_due) > 0n) return ["late", "Was late · fine paid"];
  if (!v.claim_window_open) return ["wait", `Opens ${date(v.claim_opens_at)}`];
  if (BigInt(v.claimed) >= BigInt(v.entitlement) && BigInt(v.entitlement) > 0n)
    return ["good", "Paid in full"];
  return ["wait", "Claim open"];
}

function vaultCard(v) {
  const [name, story] = SCENARIOS[v.id] ?? [`Vault ${v.id}`, ""];
  const [chipClass, chipText] = chip(v);
  const rows = [
    ["Entitlement", amount(v.entitlement)],
    ["Deposited", amount(v.accrued)],
    ["Claimed by worker", amount(v.claimed)],
    ["Still missing", amount(v.shortfall), BigInt(v.shortfall) > 0n],
    ["Claimable right now", amount(v.claimable_now)],
    ["Late fine (5% of total)", BigInt(v.fine_due)
      ? `${amount(v.fine_due)} · paid ${xlm(v.fine_paid)} · outstanding ${xlm(v.fine_outstanding)}`
      : "none", BigInt(v.fine_outstanding) > 0n],
    ["Service", `${v.service_months} calendar months · ${v.employment_kind.toUpperCase()}`],
    ["Monthly wage basis", amount(v.monthly_wage)],
    ["Demo holiday", `${date(v.holiday_date)} · ${HOLIDAYS[v.holiday_kind] ?? v.holiday_kind}`],
    ["Claim window", v.claim_window_open
      ? `open since ${date(v.claim_opens_at)} (H-7)`
      : `closed · opens ${date(v.claim_opens_at)} (H-7)`],
  ];
  return `<article class="vault">
    <div class="vault-top"><span class="vault-id">Vault ${v.id}</span>
      <span class="chip ${chipClass}">${esc(chipText)}</span></div>
    <h3>${esc(name)}</h3>
    <p class="story">${esc(story)}</p>
    <p class="big">${xlm(v.accrued)} <small>of ${amount(v.entitlement)} deposited</small></p>
    <div class="bar" role="img" aria-label="${percent(v.accrued, v.entitlement)} percent deposited, ${percent(v.claimed, v.entitlement)} percent claimed">
      <span class="accrued" style="width:${percent(v.accrued, v.entitlement)}%"></span>
      <span class="claimed" style="width:${percent(v.claimed, v.entitlement)}%"></span>
    </div>
    <p class="bar-legend"><span><i style="background:#0c4a37"></i>claimed</span>
      <span><i style="background:#7fb294"></i>deposited, unclaimed</span></p>
    <dl class="rows">${rows.map(([k, val, alert]) =>
      `<div><dt>${esc(k)}</dt><dd class="${alert ? "alert" : ""}">${esc(val)}</dd></div>`).join("")}</dl>
    <p class="parties">Worker <span class="mono">${esc(v.employee)}</span><br>
      Employer <span class="mono">${esc(v.employer)}</span></p>
  </article>`;
}

function render(status) {
  $("live-dot").className = "dot live";
  $("live-label").textContent = "Live from Stellar testnet";
  $("ledger").textContent =
    `${status.latestLedger.toLocaleString("en-GB")} · closed ${new Date(status.latestLedgerCloseTime * 1000).toUTCString()}`;
  $("fetched").textContent = `chain read ${new Date(status.fetchedAt).toUTCString()}`;
  const sum = (key) => status.vaults.reduce((t, v) => t + BigInt(v[key]), 0n).toString();
  $("totals").innerHTML = [
    [status.vaultCount, "vaults on-chain"],
    [`${xlm(sum("entitlement"))} XLM`, "owed by the formula"],
    [`${xlm(sum("accrued"))} XLM`, "deposited"],
    [`${xlm(sum("claimed"))} XLM`, "claimed by the worker"],
    [`${xlm(sum("fine_paid"))} XLM`, "late fine to welfare"],
  ].map(([b, s]) => `<li><b>${esc(b)}</b><span>${esc(s)}</span></li>`).join("");
  $("vaults").innerHTML = status.vaults.map(vaultCard).join("");
}

function renderError(message) {
  $("live-dot").className = "dot down";
  $("live-label").textContent = "Chain unreachable";
  $("ledger").textContent = "—";
  $("totals").innerHTML = "";
  $("vaults").innerHTML = `<div class="error"><h3>The testnet RPC did not answer.</h3>
    <p>${esc(message)}</p>
    <p>This page shows no vault numbers rather than stale ones — there are no
    baked-in balances to fall back to. The contract itself is still on
    <a href="https://lab.stellar.org/r/testnet/contract/CA54DRCZMREJCZBLKV5HAWEUAJPRJP2PY4WG6XPCMLISGH4MZN34YUDD">Stellar Lab</a>.</p>
    <button type="button" id="retry">Try again</button></div>`;
  $("retry").addEventListener("click", load);
}

async function rpc(method, params = {}) {
  const response = await fetch(RPC_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) throw new Error(`RPC ${method}: HTTP ${response.status}`);
  const body = await response.json();
  if (body.error) throw new Error(`RPC ${method}: ${body.error.message ?? "unknown error"}`);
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
  return decodeScVal(xdr);
}

// A unit enum variant (["Pkwtt"]) becomes its name; BigInts stay BigInt.
function plain(value) {
  if (Array.isArray(value))
    return value.length === 1 && typeof value[0] === "string" ? value[0] : value.map(plain);
  if (value && typeof value === "object" && !(value instanceof Uint8Array))
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, plain(v)]));
  return value;
}

async function chainStatus() {
  const [health, count] = await Promise.all([rpc("getHealth"), view("vault_count")]);
  const vaultCount = Number(count);
  const vaults = await Promise.all(
    Array.from({ length: vaultCount }, async (_, id) =>
      ({ id, ...plain(await view("status", [scvU64(id)])) })),
  );
  return {
    latestLedger: health.latestLedger,
    latestLedgerCloseTime: Number(health.latestLedgerCloseTime),
    fetchedAt: new Date().toISOString(),
    vaultCount,
    vaults,
  };
}

async function load() {
  const button = $("refresh");
  button.disabled = true;
  $("live-label").textContent = "Reading the chain…";
  try {
    render(await chainStatus());
  } catch (error) {
    renderError(error.message);
  } finally {
    button.disabled = false;
  }
}

$("transactions").innerHTML = TRANSACTIONS.map((t) => `<tr class="${t.hash ? "" : "refused"}">
  <td>${esc(t.step)}</td><td>${esc(t.result)}</td>
  <td>${t.hash
    ? `<a class="mono" href="https://stellar.expert/explorer/testnet/tx/${t.hash}">${t.hash.slice(0, 8)}…</a>`
    : "<span class=\"muted\">no hash — refused</span>"}</td></tr>`).join("");

// --- THR calculator ---------------------------------------------------
// Same formula as the contract (docs/thr.js, pinned to the Rust
// tables by web/thr.test.mjs), in rupiah, so a worker or employer can
// run their own numbers. Nothing typed here leaves the browser.

const rupiah = (value) => "Rp " + value.toLocaleString("id-ID");
const prettyDate = (d) => new Date(Date.UTC(d.year, d.month - 1, d.day))
  .toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

function calculate() {
  const wage = Number($("calc-wage").value);
  const start = parseDate($("calc-start").value);
  const holiday = parseDate($("calc-holiday").value);
  const termination = $("calc-termination").value
    ? parseDate($("calc-termination").value) : null;
  const out = $("calc-result");
  if (!Number.isFinite(wage) || wage <= 0 || !start || !holiday
      || ($("calc-termination").value && !termination)) {
    out.innerHTML = `<p class="muted">Enter a monthly wage, a service start
      date and a holiday date to see the entitlement.</p>`;
    return;
  }
  const r = calculateThr({
    monthlyWage: Math.round(wage),
    serviceStart: start,
    holiday,
    employmentKind: $("calc-kind").value,
    termination,
  });
  const holidayName = $("calc-holiday-kind").value;
  const headlines = {
    standard: `${r.months} completed calendar months at ${esc(holidayName)} — ` +
      (r.months >= 12 ? "a full month's wage." : "pro-rata, months ÷ 12."),
    "under-one-month": "Under one completed month of service at the holiday — " +
      "nothing is owed yet, and the contract would refuse the vault.",
    "termination-protected": `Employment ends ${r.daysBeforeHoliday} day(s) before ` +
      `the holiday. PKWTT keeps this year's THR, measured at termination ` +
      `(${r.months} completed months), and the claim opens at once.`,
    "not-protected": `Employment ends ${r.daysBeforeHoliday} day(s) before the ` +
      `holiday. ${$("calc-kind").value === "PKWT"
        ? "PKWT ending before the holiday is explicitly outside the Pasal 7 protection."
        : "That is earlier than the 30-day Pasal 7 window."} ` +
      `No THR is owed for this holiday under the vault's rules.`,
  };
  const rows = r.entitlement > 0 ? [
    ["THR entitlement", rupiah(r.entitlement)],
    ["Claim opens", `${prettyDate(r.claimOpens)}${r.outcome === "standard" ? " (H-7)" : ""}`],
    ["If funding is late", `${rupiah(r.fineIfLate)} fine — 5% of the total, paid separately to worker welfare`],
  ] : [];
  const plan = r.plan.length ? `
    <h3>Set it aside monthly instead</h3>
    <p class="muted">Equal deposits, the last by H-7. The contract accepts any
    deposits up to the entitlement and refuses more, so nothing can be trapped
    by overpaying — and nothing deposited can be taken back.</p>
    <div class="table-scroll"><table>
      <thead><tr><th>Deposit by</th><th>Amount</th><th>Accrued</th></tr></thead>
      <tbody>${r.plan.map((p) => `<tr><td>${prettyDate(p.date)}</td>
        <td>${rupiah(p.amount)}</td><td>${rupiah(p.cumulative)}</td></tr>`).join("")}
      </tbody></table></div>` : "";
  out.innerHTML = `
    <p class="calc-headline">${esc(headlines[r.outcome])}</p>
    ${r.entitlement > 0 ? `<p class="big">${rupiah(r.entitlement)} <small>owed</small></p>` : ""}
    ${rows.length ? `<dl class="rows">${rows.map(([k, v]) =>
      `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join("")}</dl>` : ""}
    ${plan}
    <p class="muted calc-note">Computed in your browser with the contract's own
    formula — calendar months, divisions rounding up. Real THR is paid in
    rupiah; the testnet demo above uses XLM in its place. Not legal advice.</p>`;
}

for (const id of ["calc-wage", "calc-start", "calc-holiday", "calc-holiday-kind",
                  "calc-kind", "calc-termination"])
  $(id).addEventListener("input", calculate);
calculate();

$("refresh").addEventListener("click", load);
load();
