// Renders whatever /api/status just read from the chain. Amounts arrive
// as stroop strings and are formatted with BigInt, never floats:
// 1 XLM = 10,000,000 stroops.
import { TRANSACTIONS } from "./transactions.js";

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

async function load() {
  const button = $("refresh");
  button.disabled = true;
  $("live-label").textContent = "Reading the chain…";
  try {
    const response = await fetch("/api/status");
    const body = await response.json();
    if (!response.ok) throw new Error(body.error ?? `HTTP ${response.status}`);
    render(body);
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

$("refresh").addEventListener("click", load);
load();
