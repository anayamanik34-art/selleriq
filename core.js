"use strict";
/* ===================================================================
   Eksoch mini-SaaS core. Shared by every Eksoch app (copied into each
   app folder by sync_core.ps1; edit it here, never in an app folder).
   Everything runs in the browser: data lives in this device's
   localStorage, the buyer's own Anthropic key goes only to
   api.anthropic.com, and Pro is a Gumroad license key.
   The app sets window.APP before this file loads.
   =================================================================== */
const APP = window.APP;
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
class AppError extends Error {}
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const num = (v) => { const n = parseFloat(String(v ?? "").replace(/[^0-9.\-]/g, "")); return isFinite(n) ? n : 0; };
const todayISO = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const isoLocal = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const addDays = (iso, d) => { const t = new Date(iso + "T00:00:00Z"); t.setUTCDate(t.getUTCDate() + d); return t.toISOString().slice(0, 10); };
// The last n month keys (YYYY-MM), oldest first, ending with the current month in local time.
const monthsBack = (n) => { const d = new Date(), out = []; for (let i = n - 1; i >= 0; i--) out.push(isoLocal(new Date(d.getFullYear(), d.getMonth() - i, 1)).slice(0, 7)); return out; };
const nextMonth = (mk) => { const [y, m] = mk.split("-").map(Number); return isoLocal(new Date(y, m, 1)).slice(0, 7); };
const daysBetween = (a, b) => Math.round((new Date(b + "T00:00:00") - new Date(a + "T00:00:00")) / 86400000);
const fmtDate = (iso) => iso ? new Date(iso + (iso.length === 10 ? "T00:00:00" : "")).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) : "";
const monthKey = (iso) => String(iso || "").slice(0, 7);
const monthLabel = (mk) => { const [y, m] = mk.split("-"); return new Date(+y, +m - 1, 1).toLocaleDateString(undefined, { month: "short", year: "2-digit" }); };
const sum = (arr, f = (x) => x) => arr.reduce((s, x) => s + (num(f(x)) || 0), 0);
const groupBy = (arr, f) => arr.reduce((m, x) => { const k = f(x); (m[k] ||= []).push(x); return m; }, {});
const pct = (v) => (isFinite(v) ? (v * 100).toFixed(v * 100 >= 10 || v === 0 ? 0 : 1) + "%" : "–");

// ---------------- storage ----------------
const P = APP.id + ".";
const store = {
  get(k) { try { return localStorage.getItem(P + k) || ""; } catch { return ""; } },
  set(k, v) {
    try { v ? localStorage.setItem(P + k, v) : localStorage.removeItem(P + k); return true; }
    catch { toast("Couldn't save: this device's storage is full or blocked."); return false; }
  },
  json(k, fb) { try { return JSON.parse(store.get(k)) ?? fb; } catch { return fb; } },
};
const params = new URLSearchParams(location.search);
if (params.get("demo") === "1") sessionStorage.setItem(P + "demo", "1");
if (params.get("demo") === "0") sessionStorage.removeItem(P + "demo");
const DEMO = sessionStorage.getItem(P + "demo") === "1";

function blankData() {
  const d = { settings: { currency: "AUD", ...(APP.defaultSettings || {}) }, library: [] };
  for (const c of Object.keys(APP.collections || {})) d[c] = [];
  return Object.assign(d, APP.extraData ? APP.extraData() : {});
}
// Optional multi-shop support (APP.multiStore): each shop's data lives under its own key.
let shops = APP.multiStore ? store.json("stores", null) || [{ id: "main", name: "My shop" }] : [{ id: "main", name: "" }];
let activeShop = APP.multiStore ? store.get("activeStore") || "main" : "main";
if (!shops.some((s) => s.id === activeShop)) activeShop = shops[0].id;
const dataKey = () => activeShop === "main" ? "data" : "data:" + activeShop;
let data = DEMO ? Object.assign(blankData(), APP.demoData()) : Object.assign(blankData(), store.json(dataKey(), {}));
data.settings = { ...blankData().settings, ...(data.settings || {}) };
for (const c of Object.keys(APP.collections || {})) data[c] ||= [];
data.library ||= [];
function save() { if (DEMO) return true; return store.set(dataKey(), JSON.stringify(data)); }

// ---------------- UI helpers ----------------
function toast(text) {
  const t = $("#toast"); t.textContent = text; t.hidden = false;
  clearTimeout(toast.t); toast.t = setTimeout(() => { t.hidden = true; }, 3200);
}
function download(name, content, type = "text/plain") {
  const url = URL.createObjectURL(content instanceof Blob ? content : new Blob([content], { type }));
  const a = Object.assign(document.createElement("a"), { href: url, download: name });
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 1500);
}
const fileSafe = (s) => String(s || "file").replace(/[^\w\- ]+/g, "").trim().replace(/\s+/g, "-").slice(0, 60) || "file";
function money(n, dp) {
  const cur = data.settings.currency || "AUD";
  try { return new Intl.NumberFormat(undefined, { style: "currency", currency: cur, currencyDisplay: "narrowSymbol", maximumFractionDigits: dp ?? (Math.abs(n) >= 1000 ? 0 : 2) }).format(n || 0); }
  catch { return cur + " " + (n || 0).toFixed(2); }
}
const errorBox = (e) => `<div class="msg error">${esc(e instanceof AppError ? e.message : "Something went wrong. Please try again.")}</div>`;
window.addEventListener("unhandledrejection", (ev) => { if (!(ev.reason instanceof AppError)) console.error(ev.reason); });

function modal(html, { wide } = {}) {
  closeModal();
  const m = document.createElement("div");
  m.className = "modal-back"; m.id = "modal";
  m.innerHTML = `<div class="modal ${wide ? "wide" : ""}" role="dialog" aria-modal="true">${html}</div>`;
  m.addEventListener("mousedown", (e) => { if (e.target === m) closeModal(); });
  document.body.append(m);
  setTimeout(() => $("input,select,textarea", m)?.focus(), 30);
  return m;
}
function closeModal() { $("#modal")?.remove(); }
document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeModal(); });
function confirmBox(text) {
  return new Promise((res) => {
    const m = modal(`<h3>${esc(text)}</h3><div class="actions"><button class="btn danger" data-y>Yes</button><button class="btn" data-n>Cancel</button></div>`);
    $("[data-y]", m).onclick = () => { closeModal(); res(true); };
    $("[data-n]", m).onclick = () => { closeModal(); res(false); };
  });
}

// ---------------- Markdown (escapes first) ----------------
function inline(s) {
  return esc(s).replace(/`([^`]+)`/g, "<code>$1</code>").replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
    .replace(/(^|[^*\w])\*(?!\s)(.+?)\*(?!\*)/g, "$1<em>$2</em>")
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
}
function md(src) {
  const lines = String(src || "").replace(/\r/g, "").split("\n");
  let html = "", para = [], list = null;
  const fp = () => { if (para.length) { html += `<p>${para.map(inline).join("<br>")}</p>`; para = []; } };
  const fl = () => { if (list) { html += `<${list.tag}>${list.items.map((i) => `<li>${inline(i)}</li>`).join("")}</${list.tag}>`; list = null; } };
  for (let i = 0; i < lines.length; i++) {
    const ln = lines[i]; let m;
    if (!ln.trim()) { fp(); fl(); continue; }
    if ((m = ln.match(/^(#{1,4})\s+(.*)$/))) { fp(); fl(); html += `<h${m[1].length + 1}>${inline(m[2])}</h${m[1].length + 1}>`; continue; }
    if (/^\s*(---+|\*\*\*+)\s*$/.test(ln)) { fp(); fl(); html += "<hr>"; continue; }
    if (/^\s*\|.*\|\s*$/.test(ln) && /^\s*\|?\s*:?-{2,}/.test(lines[i + 1] || "")) {
      fp(); fl();
      const cells = (r) => r.trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim());
      const head = cells(ln); i++; const rows = [];
      while (i + 1 < lines.length && /^\s*\|.*\|\s*$/.test(lines[i + 1])) rows.push(cells(lines[++i]));
      html += `<div class="table-wrap"><table><thead><tr>${head.map((c) => `<th>${inline(c)}</th>`).join("")}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${inline(c)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
      continue;
    }
    if ((m = ln.match(/^\s*>\s?(.*)$/))) { fp(); fl(); html += `<blockquote>${inline(m[1])}</blockquote>`; continue; }
    if ((m = ln.match(/^\s*(?:[-*•])\s+(.*)$/)) || (m = ln.match(/^\s*\d+[.)]\s+(.*)$/))) {
      const tag = /^\s*\d/.test(ln) ? "ol" : "ul"; fp();
      if (!list || list.tag !== tag) { fl(); list = { tag, items: [] }; }
      list.items.push(m[1]); continue;
    }
    if (list && /^\s{2,}\S/.test(ln)) { list.items[list.items.length - 1] += " " + ln.trim(); continue; }
    fl(); para.push(ln);
  }
  fp(); fl(); return html;
}
const plain = (t) => String(t).replace(/^#{1,6}\s+/gm, "").replace(/\*\*(.+?)\*\*/g, "$1").replace(/`([^`]+)`/g, "$1").replace(/^\s*[-*]\s+/gm, "• ");
async function copyText(t) { try { await navigator.clipboard.writeText(plain(t)); toast("Copied ✅"); } catch { toast("Couldn't copy. Select the text and press Ctrl+C."); } }

// ---------------- CSV ----------------
function parseCSV(text) {
  text = String(text).replace(/^﻿/, "");
  const first = text.split(/\r?\n/)[0] || "";
  const delim = (first.match(/;/g) || []).length > (first.match(/,/g) || []).length ? ";" : (first.includes("\t") && !first.includes(",") ? "\t" : ",");
  const rows = []; let row = [], cell = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
    else if (c === '"') q = true;
    else if (c === delim) { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") { if (c === "\r" && text[i + 1] === "\n") i++; row.push(cell); rows.push(row); row = []; cell = ""; }
    else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  const clean = rows.filter((r) => r.some((c) => String(c).trim()));
  if (!clean.length) return { headers: [], rows: [] };
  const headers = clean[0].map((h) => h.trim());
  return { headers, rows: clean.slice(1).map((r) => Object.fromEntries(headers.map((h, i) => [h, (r[i] ?? "").trim()]))) };
}
function toCSV(rows, cols) {
  const q = (v) => { const s = String(v ?? ""); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  return [cols.map((c) => q(c.label)).join(","), ...rows.map((r) => cols.map((c) => q(typeof c.get === "function" ? c.get(r) : r[c.k])).join(","))].join("\n");
}
// Dates from CSVs: ISO, d/m/y (default, non-US) or m/d/y when the setting says so, and "12 Mar 2026".
function parseDate(v) {
  v = String(v || "").trim(); if (!v) return "";
  let m;
  if ((m = v.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/))) return `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}`;
  if ((m = v.match(/^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{2,4})/))) {
    let [, a, b, y] = m; if (y.length === 2) y = "20" + y;
    let d = +a, mo = +b;
    if (data.settings.dateOrder === "mdy" || mo > 12) [d, mo] = [mo, d];
    if (mo > 12) [d, mo] = [mo, d];
    return `${y}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  }
  const t = new Date(v); return isNaN(t) ? "" : isoLocal(t);
}
// Loads a script from a CDN once (used for Excel, Word and PDF reading).
const loaded = {};
function loadScript(src) {
  return loaded[src] ||= new Promise((res, rej) => {
    const s = Object.assign(document.createElement("script"), { src, crossOrigin: "anonymous", onload: res, onerror: () => { delete loaded[src]; rej(new AppError("Couldn't load the file reader. Check your internet connection.")); } });
    document.head.append(s);
  });
}
// Reads a CSV or Excel (.xlsx/.xls) file into { headers, rows } (first sheet).
async function readTableFile(f) {
  if (/\.(xlsx|xlsm|xls)$/i.test(f.name)) {
    await loadScript("https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js");
    const wb = XLSX.read(await f.arrayBuffer(), { type: "array", cellDates: true });
    const ws = wb.Sheets[wb.SheetNames[0]];
    const csv = XLSX.utils.sheet_to_csv(ws, { dateNF: "yyyy-mm-dd" });
    return parseCSV(csv);
  }
  return parseCSV(await f.text());
}
// Column-mapping importer. fields: [{k,label,required,guess:/regex/}]. onDone(rows mapped to keys).
function importWizard({ title, intro, fields, onDone }) {
  const m = modal(`<h3>${esc(title)}</h3><p class="muted">${esc(intro)}</p>
    <label class="field"><span>CSV or Excel file</span><input type="file" accept=".csv,.xlsx,.xls,text/csv,text/plain" data-file></label>
    <div data-map></div>`, { wide: true });
  $("[data-file]", m).onchange = async (e) => {
    const f = e.target.files[0]; if (!f) return;
    let headers, rows;
    try { ({ headers, rows } = await readTableFile(f)); }
    catch (err) { $("[data-map]", m).innerHTML = errorBox(err instanceof AppError ? err : new AppError("Couldn't read that file. Save it as CSV and try again.")); return; }
    if (!rows.length) { $("[data-map]", m).innerHTML = `<div class="msg error">That file has no rows.</div>`; return; }
    const guess = (fd) => headers.find((h) => fd.guess && fd.guess.test(h)) || "";
    $("[data-map]", m).innerHTML = `<p><strong>${rows.length.toLocaleString()} rows found.</strong> Match each field to a column:</p>
      <div class="grid2">${fields.map((fd) => `<label class="field"><span>${esc(fd.label)}${fd.required ? " *" : ""}</span>
        <select data-k="${fd.k}"><option value="">(not in this file)</option>${headers.map((h) => `<option ${h === guess(fd) ? "selected" : ""}>${esc(h)}</option>`).join("")}</select></label>`).join("")}</div>
      <div class="actions"><button class="btn primary" data-go>Import</button><button class="btn" data-x>Cancel</button></div>`;
    $("[data-x]", m).onclick = closeModal;
    $("[data-go]", m).onclick = () => {
      const map = Object.fromEntries($$("select[data-k]", m).map((s) => [s.dataset.k, s.value]));
      const miss = fields.filter((fd) => fd.required && !map[fd.k]);
      if (miss.length) return toast("Choose a column for: " + miss.map((x) => x.label).join(", "));
      const out = rows.map((r) => Object.fromEntries(fields.map((fd) => [fd.k, map[fd.k] ? r[map[fd.k]] : ""])));
      closeModal(); onDone(out);
    };
  };
}

// ---------------- charts (SVG, no libraries) ----------------
function barChart(labels, series, { height = 220, fmt = money, stacked = false } = {}) {
  if (!labels.length) return `<div class="empty small">No data yet.</div>`;
  const W = 640, H = height, L = 56, B = 26, T = 10;
  const totals = labels.map((_, i) => stacked ? sum(series, (s) => s.values[i]) : Math.max(...series.map((s) => s.values[i] || 0)));
  const max = Math.max(1, ...totals), minv = Math.min(0, ...series.flatMap((s) => s.values));
  const span = max - minv || 1, y = (v) => T + (H - T - B) * (1 - (v - minv) / span);
  const gw = (W - L - 8) / labels.length, bw = stacked ? gw * 0.62 : (gw * 0.72) / series.length;
  let bars = "";
  labels.forEach((lab, i) => {
    let acc = 0;
    series.forEach((s, j) => {
      const v = s.values[i] || 0;
      const x = L + i * gw + (stacked ? gw * 0.19 : gw * 0.14 + j * bw);
      const y1 = stacked ? y(acc + v) : y(Math.max(v, 0)), y0 = stacked ? y(acc) : y(Math.min(v, 0));
      bars += `<rect x="${x.toFixed(1)}" y="${Math.min(y0, y1).toFixed(1)}" width="${(bw - 2).toFixed(1)}" height="${Math.abs(y0 - y1).toFixed(1)}" rx="3" fill="${s.color}"><title>${esc(lab)} · ${esc(s.name)}: ${esc(fmt(v))}</title></rect>`;
      if (stacked) acc += v;
    });
  });
  const ticks = [0, 0.5, 1].map((f) => minv + span * f);
  const step = Math.ceil(labels.length / 12);
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img">
    ${ticks.map((t) => `<line x1="${L}" x2="${W}" y1="${y(t)}" y2="${y(t)}" class="gl"/><text x="${L - 6}" y="${y(t) + 4}" text-anchor="end">${esc(fmt(t, 0))}</text>`).join("")}
    ${bars}
    ${labels.map((l, i) => i % step ? "" : `<text x="${L + i * gw + gw / 2}" y="${H - 8}" text-anchor="middle">${esc(l)}</text>`).join("")}
  </svg>${series.length > 1 ? `<div class="legend">${series.map((s) => `<span><i style="background:${s.color}"></i>${esc(s.name)}</span>`).join("")}</div>` : ""}`;
}
function hbars(items, { fmt = money, color = "var(--accent)" } = {}) {
  if (!items.length) return `<div class="empty small">No data yet.</div>`;
  const max = Math.max(...items.map((i) => Math.abs(i.value)), 1);
  return `<div class="hbars">${items.map((i) => `<div class="hbar"><span class="hl" title="${esc(i.label)}">${esc(i.label)}</span>
    <span class="ht"><i style="width:${(Math.abs(i.value) / max * 100).toFixed(1)}%;background:${i.color || color}"></i></span><span class="hv">${esc(fmt(i.value))}</span></div>`).join("")}</div>`;
}
const kpi = (label, value, sub = "", tone = "") => `<div class="kpi ${tone}"><span>${esc(label)}</span><strong>${value}</strong>${sub ? `<small>${sub}</small>` : ""}</div>`;
const badge = (t, tone = "") => `<span class="badge ${tone}">${esc(t)}</span>`;
const card = (title, body, extra = "") => `<section class="card"><div class="card-h"><h3>${esc(title)}</h3>${extra}</div>${body}</section>`;
function table(cols, rows, { empty = "Nothing here yet.", rowAttr } = {}) {
  if (!rows.length) return `<div class="empty">${esc(empty)}</div>`;
  return `<div class="table-wrap"><table><thead><tr>${cols.map((c) => `<th class="${c.num ? "num" : ""}">${esc(c.label)}</th>`).join("")}</tr></thead>
    <tbody>${rows.map((r) => `<tr ${rowAttr ? rowAttr(r) : ""}>${cols.map((c) => `<td class="${c.num ? "num" : ""}">${c.html ? c.html(r) : esc(c.get ? c.get(r) : r[c.k])}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
}

// ---------------- Pro (Gumroad license key, one-time purchase) ----------------
const RECHECK_MS = 7 * 86400000, GRACE_MS = 30 * 86400000;
let license = store.json("license", { key: "", status: "", email: "", checkedAt: 0 });
const isPro = () => DEMO || (license.status === "active" && Date.now() - (license.checkedAt || 0) < (APP.graceDays ? APP.graceDays * 86400000 : GRACE_MS));
// Plan tier for apps sold as Gumroad memberships with tiers (APP.tiers: [{ id, label, match }]). One-time apps: any active key = full.
const planTier = () => DEMO ? (APP.tiers ? APP.tiers[0].id : "pro") : !isPro() ? "" : license.tier || (APP.tiers ? APP.tiers[APP.tiers.length - 1].id : "pro");
const tierLabel = (t = planTier()) => (APP.tiers || []).find((x) => x.id === t)?.label || (t ? "Pro" : "Free");
const tierFrom = (variants) => { for (const t of APP.tiers || []) if (t.match.test(String(variants || ""))) return t.id; return ""; };
async function verifyLicense(key) {
  if (!APP.gumroad.productId) throw new AppError("Licenses aren't on sale yet. Please check back soon.");
  const body = new URLSearchParams({ product_id: APP.gumroad.productId, license_key: key.trim(), increment_uses_count: "false" });
  let res;
  try { res = await fetch("https://api.gumroad.com/v2/licenses/verify", { method: "POST", body }); }
  catch { throw new AppError("Couldn't reach Gumroad. Check your internet connection."); }
  const d = await res.json().catch(() => ({}));
  if (!d.success) throw new AppError(d.message || "That license key wasn't recognised.");
  const p = d.purchase || {};
  if (p.refunded || p.chargebacked || p.disputed) throw new AppError("This purchase was refunded, so Pro is off.");
  // Memberships: access ends when the subscription has ended or its payment failed (a cancelled one runs to the end of the paid period).
  const ended = [p.subscription_ended_at, p.subscription_cancelled_at, p.subscription_failed_at].some(value => {
    if (!value) return false;
    const at = Date.parse(value);
    return !Number.isFinite(at) || at <= Date.now();
  });
  if (ended) throw new AppError("Your subscription has ended. Renew it on Gumroad to keep your plan.");
  return { email: p.email || "", tier: tierFrom(p.variants) };
}
async function activateLicense(key) {
  const r = await verifyLicense(key);
  license = { key: key.trim(), status: "active", email: r.email, tier: r.tier, checkedAt: Date.now() };
  store.set("license", JSON.stringify(license)); renderShell();
}
async function recheckLicense() {
  if (DEMO || license.status !== "active" || Date.now() - license.checkedAt < RECHECK_MS || !navigator.onLine) return;
  try { const r = await verifyLicense(license.key); license.checkedAt = Date.now(); license.email = r.email; license.tier = r.tier; }
  catch (e) { if (e instanceof AppError && !/reach Gumroad/.test(e.message)) { license.status = "inactive"; toast(e.message); } }
  store.set("license", JSON.stringify(license)); renderShell();
}
function proWall(feature) {
  if (APP.upgradeWall) return APP.upgradeWall(feature);
  return `<div class="card pro-wall"><h2>🔒 ${esc(feature)} is a Pro feature</h2>
    <p>${esc(APP.proPitch)}</p>
    <div class="actions">${APP.gumroad.productId ? `<a class="btn primary" href="${esc(APP.gumroad.buyUrl)}" target="_blank" rel="noopener">Get Pro on Gumroad</a>` : ""}
    <a class="btn" href="#/settings">I have a license key</a><a class="btn" href="?demo=1">Try the demo</a></div></div>`;
}

// ---------------- Claude (direct from the browser, streamed, buyer's own key) ----------------
const AI_MODEL = "claude-opus-5-5";
const aiKey = () => store.get("anthropicKey");
const baseHeaders = (k) => ({ "x-api-key": k, "anthropic-version": "2026-10-21", "anthropic-dangerous-direct-browser-access": "true", "content-type": "application/json" });
function aiError(status, detail) {
  if (status === 401) return new AppError("Your Anthropic API key was rejected. Add a new one in Settings.");
  if (status === 403) return new AppError("This API key isn't allowed to use the model. Check your Anthropic account.");
  if (status === 429) return new AppError("Too many requests right now. Wait a minute and try again.");
  if (status === 400 && /credit/i.test(detail)) return new AppError("Your Anthropic account is out of credit. Add credit at console.anthropic.com.");
  if (status === 529 || status >= 500) return new AppError("Anthropic is busy right now. Try again in a minute.");
  return new AppError(`Anthropic error (${status})${detail ? ": " + detail : ""}`);
}
async function checkKey(k) {
  let r;
  try { r = await fetch("https://api.anthropic.com/v1/models?limit=1", { headers: baseHeaders(k) }); }
  catch { throw new AppError("Couldn't reach Anthropic. Check your internet connection."); }
  if (r.ok) return;
  let d = ""; try { d = (await r.json()).error?.message || ""; } catch { /* empty */ }
  throw aiError(r.status, d);
}
async function fakeStream(full, onText, signal) {
  const parts = String(full).match(/\S+\s*/g) || []; let text = "";
  await new Promise((r) => setTimeout(r, 300));
  for (let i = 0; i < parts.length; i++) {
    if (signal?.aborted) return text;
    text += parts[i];
    if (i % 4 === 3 || i === parts.length - 1) { onText(text); await new Promise((r) => setTimeout(r, 14)); }
  }
  return text;
}
// Streams an answer; onText(fullTextSoFar). Returns final text.
async function ask({ system, messages, effort = "low", onText = () => {}, signal, demoText }) {
  if (DEMO) return fakeStream(demoText || APP.demoFallback || "This is a demo answer. Add your own Anthropic API key in Settings to get real answers.", onText, signal);
  const k = aiKey();
  if (!k) throw new AppError("Add your Anthropic API key in Settings first (Settings → AI).");
  let r;
  try {
    r = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST", signal,
      headers: { ...baseHeaders(k), "anthropic-beta": "server-side-fallback-2026-07-01" },
      body: JSON.stringify({ model: AI_MODEL, max_tokens: 32000, stream: true, fallbacks: "default", cache_control: { type: "ephemeral" }, output_config: { effort }, system, messages }),
    });
  } catch (e) { if (e.name === "AbortError") return ""; throw new AppError("Couldn't reach Anthropic. Check your internet connection."); }
  if (!r.ok) { let d = ""; try { d = (await r.json()).error?.message || ""; } catch { /* empty */ } throw aiError(r.status, d); }
  const reader = r.body.pipeThrough(new TextDecoderStream()).getReader();
  let buf = "", text = "", stop = "";
  try {
    for (;;) {
      const { value, done } = await reader.read(); if (done) break;
      buf += value; let cut;
      while ((cut = buf.indexOf("\n\n")) >= 0) {
        const chunk = buf.slice(0, cut); buf = buf.slice(cut + 2);
        const dat = chunk.split("\n").filter((l) => l.startsWith("data:")).map((l) => l.slice(5).trim()).join("");
        if (!dat) continue; let ev; try { ev = JSON.parse(dat); } catch { continue; }
        if (ev.type === "content_block_delta" && ev.delta?.type === "text_delta") { text += ev.delta.text; onText(text); }
        else if (ev.type === "message_delta" && ev.delta?.stop_reason) stop = ev.delta.stop_reason;
        else if (ev.type === "error") throw aiError(ev.error?.type === "overloaded_error" ? 529 : 500, ev.error?.message);
      }
    }
  } catch (e) { if (e.name === "AbortError") return text; throw e instanceof AppError ? e : new AppError("The connection dropped while the answer was coming in. Please try again."); }
  if (stop === "refusal" && !text.trim()) throw new AppError("The AI declined this request. Try rewording it.");
  if (stop === "max_tokens") text += "\n\n_(The answer was cut off because it was very long.)_";
  return text;
}
function liveRenderer(el) {
  let pending = "", raf = 0; el.classList.add("cursor");
  return {
    update(t) { pending = t; if (!raf) raf = requestAnimationFrame(() => { raf = 0; el.innerHTML = md(pending); }); },
    done(t) { cancelAnimationFrame(raf); raf = 0; el.classList.remove("cursor"); el.innerHTML = md(t); },
  };
}
const BASE_RULES = `
Rules:
- Use only the facts given here. Never invent numbers, names, credentials, reviews or results. If something needed is unknown, write a [square-bracket placeholder] or say what data is missing.
- Show your working for calculations.
- Lead with the answer or the ready-to-use text, then short supporting points. Busy owners skim.
- For tax, legal, employment or financial decisions, give clear general information and suggest checking with a qualified professional for important decisions.
- Format with Markdown: short headings, bullets and simple tables where useful. No preamble.`;
function systemPrompt() { return APP.systemPrompt() + "\n" + BASE_RULES; }

// ---------------- router & shell ----------------
const views = {};
let currentView = "";
function route() {
  const [, v, ...args] = location.hash.split("/");
  const view = v && views[v] ? v : APP.nav[0].id;
  currentView = view;
  $$("#nav a").forEach((a) => a.classList.toggle("on", a.dataset.v === view));
  const fn = views[view] || views[APP.nav[0].id];
  const main = $("#main");
  try { main.innerHTML = ""; fn(main, ...args.map(decodeURIComponent)); }
  catch (e) { console.error(e); main.innerHTML = errorBox(e); }
  main.focus({ preventScroll: true }); window.scrollTo(0, 0);
}
window.addEventListener("hashchange", route);
const go = (h) => { if (location.hash === h) route(); else location.hash = h; };
function renderShell() {
  document.title = APP.name;
  $("#app").innerHTML = `
  <header class="top"><a class="brand" href="#/"><span class="logo">${APP.logo}</span><span><b>${esc(APP.name)}</b><small>${esc(APP.tagline)}</small></span></a>
    <span class="top-r">${APP.multiStore && shops.length > 1 && !DEMO ? `<a class="badge acc" href="#/settings" title="Switch shop">🏪 ${esc((shops.find((s) => s.id === activeShop) || {}).name || "")}</a>` : ""}${DEMO ? `<a class="badge warn" href="?demo=0" title="Leave the demo">Demo · exit</a>` : ""}${isPro() ? badge(APP.tiers ? tierLabel() : "Pro", "good") : `<a class="badge" href="#/settings">Free plan</a>`}</span></header>
  <nav id="nav">${APP.nav.map((n) => `<a href="#/${n.id}" data-v="${n.id}"><span>${n.icon}</span>${esc(n.label)}</a>`).join("")}
    <a href="#/tools" data-v="tools"><span>✨</span>AI tools</a><a href="#/library" data-v="library"><span>📚</span>Library</a><a href="#/settings" data-v="settings"><span>⚙️</span>Settings</a></nav>
  <main id="main" tabindex="-1"></main><div id="toast" hidden role="status"></div>`;
  route();
}

// ---------------- generic collection CRUD ----------------
function fieldInput(f, v) {
  const val = v ?? f.default ?? "";
  const opts = typeof f.options === "function" ? f.options() : f.options || [];
  const common = `name="${f.k}" ${f.required ? "required" : ""}`;
  let input;
  if (f.type === "select") input = `<select ${common}>${f.required ? "" : `<option value=""></option>`}${opts.map((o) => { const [ov, ol] = Array.isArray(o) ? o : [o, o]; return `<option value="${esc(ov)}" ${String(ov) === String(val) ? "selected" : ""}>${esc(ol)}</option>`; }).join("")}</select>`;
  else if (f.type === "textarea") input = `<textarea ${common} rows="${f.rows || 4}" placeholder="${esc(f.placeholder || "")}">${esc(val)}</textarea>`;
  else if (f.type === "checkbox") return `<label class="check"><input type="checkbox" name="${f.k}" ${val ? "checked" : ""}> ${esc(f.label)}</label>`;
  else {
    const t = { money: "number", number: "number", date: "date", email: "email", url: "url", time: "time" }[f.type] || "text";
    input = `<input type="${t}" ${common} value="${esc(val)}" ${t === "number" ? `step="${f.step || "any"}"` : ""} placeholder="${esc(f.placeholder || "")}" ${f.list ? `list="dl-${f.k}"` : ""}>${f.list ? `<datalist id="dl-${f.k}">${(typeof f.list === "function" ? f.list() : f.list).map((o) => `<option value="${esc(o)}">`).join("")}</datalist>` : ""}`;
  }
  return `<label class="field ${f.wide || f.type === "textarea" ? "wide" : ""}"><span>${esc(f.label)}${f.required ? " *" : ""}</span>${input}${f.hint ? `<small>${esc(f.hint)}</small>` : ""}</label>`;
}
function readForm(form, fields) {
  const fd = new FormData(form), o = {};
  for (const f of fields) {
    if (f.type === "checkbox") o[f.k] = !!form.elements[f.k]?.checked;
    else if (f.type === "money" || f.type === "number") o[f.k] = fd.get(f.k) === "" ? "" : num(fd.get(f.k));
    else o[f.k] = String(fd.get(f.k) ?? "").trim();
  }
  return o;
}
function formModal({ title, fields, rec = {}, onSave, onDelete, wide }) {
  const m = modal(`<form><h3>${esc(title)}</h3><div class="grid2">${fields.map((f) => fieldInput(f, rec[f.k])).join("")}</div>
    <div class="actions"><button class="btn primary">Save</button><button type="button" class="btn" data-x>Cancel</button>${onDelete ? `<button type="button" class="btn danger right" data-del>Delete</button>` : ""}</div></form>`, { wide: wide ?? fields.length > 6 });
  $("[data-x]", m).onclick = closeModal;
  if (onDelete) $("[data-del]", m).onclick = async () => { if (await confirmBox("Delete this for good?")) { onDelete(); closeModal(); } };
  $("form", m).onsubmit = (e) => { e.preventDefault(); if (onSave(readForm(e.target, fields)) !== false) closeModal(); };
}
// Opens the add/edit form for a collection record. Returns nothing; calls after() once saved.
function editRecord(coll, id, after = route, preset = {}) {
  const C = APP.collections[coll];
  const rec = id ? data[coll].find((r) => r.id === id) : { ...preset };
  if (id && !rec) return toast("That record no longer exists.");
  if (!id && C.limit && !isPro() && data[coll].length >= C.limit) { modal(proWall(`More than ${C.limit} ${C.label.toLowerCase()}`)); return; }
  formModal({
    title: (id ? "Edit " : "Add ") + C.single.toLowerCase(), fields: C.fields, rec,
    onSave(v) {
      if (id) Object.assign(rec, v, { updated: Date.now() }); else data[coll].push({ id: uid(), created: Date.now(), ...preset, ...v });
      if (C.onSave) C.onSave(id ? rec : data[coll][data[coll].length - 1]);
      save(); toast("Saved ✅"); after();
    },
    onDelete: id ? () => { data[coll] = data[coll].filter((r) => r.id !== id); save(); toast("Deleted"); after(); } : null,
  });
}
// Standard list page for a collection.
function listView(main, coll, { title, intro, extraActions = "", filter, sortBy, onRow } = {}) {
  const C = APP.collections[coll];
  let q = "";
  const draw = () => {
    let rows = data[coll].filter((r) => !q || JSON.stringify(r).toLowerCase().includes(q));
    if (filter) rows = rows.filter(filter);
    rows = sortBy ? [...rows].sort(sortBy) : [...rows].reverse();
    $("[data-list]", main).innerHTML = table(C.columns, rows, { empty: `No ${C.label.toLowerCase()} yet. Click "Add ${C.single.toLowerCase()}".`, rowAttr: (r) => `data-id="${r.id}" class="click"` });
    $$("[data-id]", main).forEach((tr) => tr.onclick = (e) => { if (!e.target.closest("a,button")) (onRow ? onRow(tr.dataset.id) : editRecord(coll, tr.dataset.id)); });
  };
  main.innerHTML = `<div class="page-h"><div><h1>${esc(title || C.label)}</h1>${intro ? `<p class="muted">${esc(intro)}</p>` : ""}</div>
    <div class="actions"><input type="search" placeholder="Search…" data-q class="search">${extraActions}<button class="btn" data-csv>Export CSV</button><button class="btn primary" data-add>+ Add ${esc(C.single.toLowerCase())}</button></div></div>
    ${C.limit && !isPro() ? `<p class="muted small">Free plan: ${data[coll].length} of ${C.limit} ${C.label.toLowerCase()} used.</p>` : ""}
    <div data-list></div>`;
  $("[data-q]", main).oninput = (e) => { q = e.target.value.toLowerCase(); draw(); };
  $("[data-add]", main).onclick = () => editRecord(coll);
  $("[data-csv]", main).onclick = () => download(`${fileSafe(C.label)}.csv`, toCSV(data[coll], C.fields.map((f) => ({ k: f.k, label: f.label }))), "text/csv");
  draw();
}

// ---------------- AI tools, library ----------------
views.tools = (main, toolId) => {
  if (toolId) return runTool(main, toolId);
  if (APP.aiAllowed && !APP.aiAllowed()) { main.innerHTML = proWall("The AI tools"); return; }
  main.innerHTML = `<div class="page-h"><div><h1>AI tools</h1><p class="muted">Each tool uses your data plus what you type. Answers come from Claude using your own Anthropic key.</p></div></div>
    ${!aiKey() && !DEMO ? `<div class="msg">Add your Anthropic API key in <a href="#/settings">Settings</a> to use the AI tools (you pay Anthropic directly, usually a few cents per answer).</div>` : ""}
    <div class="tool-grid">${APP.aiTools.map((t) => `<a class="tool" href="#/tools/${t.id}"><span class="ti">${t.icon}</span><b>${esc(t.name)}</b><small>${esc(t.desc)}</small>${t.pro && !isPro() ? badge("Pro") : ""}</a>`).join("")}</div>`;
};
function runTool(main, toolId, preset = {}) {
  const t = APP.aiTools.find((x) => x.id === toolId);
  if (!t) return go("#/tools");
  if ((t.pro && !isPro()) || (APP.aiAllowed && !APP.aiAllowed())) { main.innerHTML = proWall(t.name); return; }
  const fields = typeof t.fields === "function" ? t.fields() : t.fields;
  main.innerHTML = `<div class="page-h"><div><a href="#/tools" class="back">← AI tools</a><h1>${t.icon} ${esc(t.name)}</h1><p class="muted">${esc(t.desc)}</p></div></div>
    <form class="card" data-f><div class="grid2">${fields.map((f) => fieldInput(f, preset[f.k])).join("")}</div>
    <div class="actions"><button class="btn primary">${esc(t.button || "Write it")}</button></div></form><div data-out></div>`;
  $("[data-f]", main).onsubmit = async (e) => {
    e.preventDefault();
    const v = readForm(e.target, fields);
    const missing = fields.filter((f) => f.required && !String(v[f.k]).trim());
    if (missing.length) return toast("Please fill in: " + missing.map((f) => f.label).join(", "));
    await streamInto($("[data-out]", main), { title: t.name + (t.titleFrom ? ": " + String(v[t.titleFrom]).slice(0, 60) : ""), source: t.name, prompt: t.prompt(v), effort: t.effort || "low", demoText: t.demo });
  };
}
// Streams an AI answer into box, with copy / save / download / stop.
async function streamInto(box, { title, source, prompt, effort, demoText, history }) {
  const ctrl = new AbortController();
  box.innerHTML = `<section class="card out"><div class="card-h"><h3>${esc(title)}</h3><div class="actions" data-act><button class="btn" data-stop>Stop</button></div></div><div class="md" data-md></div></section>`;
  $("[data-stop]", box).onclick = () => ctrl.abort();
  const el = $("[data-md]", box), live = liveRenderer(el);
  let text = "";
  try {
    text = await ask({ system: systemPrompt(), messages: history || [{ role: "user", content: prompt }], effort, onText: (t) => live.update(t), signal: ctrl.signal, demoText });
    live.done(text);
  } catch (e) { live.done(text); el.insertAdjacentHTML("beforeend", errorBox(e)); }
  const act = $("[data-act]", box);
  if (!text.trim()) { act.innerHTML = ""; return ""; }
  act.innerHTML = `<button class="btn" data-c>Copy</button><button class="btn" data-s>Save to library</button><button class="btn" data-d>Download</button>`;
  $("[data-c]", act).onclick = () => copyText(text);
  $("[data-d]", act).onclick = () => download(fileSafe(title) + ".md", text, "text/markdown");
  $("[data-s]", act).onclick = (ev) => { saveDoc(title, text, source); ev.target.disabled = true; ev.target.textContent = "Saved ✅"; };
  return text;
}
function saveDoc(title, body, source) {
  if (!isPro() && data.library.length >= (APP.free?.library ?? 10)) { toast(`The free plan keeps ${APP.free?.library ?? 10} saved answers. Delete some or get Pro.`); return; }
  data.library.unshift({ id: uid(), title, body, source, created: Date.now() }); save(); toast("Saved to library ✅");
}
views.library = (main, id) => {
  if (id) {
    const d = data.library.find((x) => x.id === id); if (!d) return go("#/library");
    main.innerHTML = `<div class="page-h"><div><a href="#/library" class="back">← Library</a><h1>${esc(d.title)}</h1><p class="muted">${esc(d.source)} · ${new Date(d.created).toLocaleString()}</p></div>
      <div class="actions"><button class="btn" data-c>Copy</button><button class="btn" data-d>Download</button><button class="btn" data-p>Print / PDF</button><button class="btn danger" data-x>Delete</button></div></div>
      <section class="card md printable">${md(d.body)}</section>`;
    $("[data-c]", main).onclick = () => copyText(d.body);
    $("[data-d]", main).onclick = () => download(fileSafe(d.title) + ".md", d.body, "text/markdown");
    $("[data-p]", main).onclick = () => window.print();
    $("[data-x]", main).onclick = async () => { if (await confirmBox("Delete this saved answer?")) { data.library = data.library.filter((x) => x.id !== id); save(); go("#/library"); } };
    return;
  }
  main.innerHTML = `<div class="page-h"><div><h1>Library</h1><p class="muted">Answers you saved from the AI tools.</p></div></div>
    ${table([{ label: "Title", html: (d) => `<a href="#/library/${d.id}">${esc(d.title)}</a>` }, { label: "From", k: "source" }, { label: "Saved", get: (d) => new Date(d.created).toLocaleDateString() }], data.library, { empty: "Nothing saved yet. Use an AI tool and click “Save to library”." })}`;
};

// ---------------- settings ----------------
views.settings = (main) => {
  const sf = APP.settingsFields || [];
  main.innerHTML = `<div class="page-h"><div><h1>Settings</h1></div></div>
  <form class="card" data-s><div class="card-h"><h3>${esc(APP.settingsTitle || "Your details")}</h3></div>
    <div class="grid2">${sf.map((f) => fieldInput(f, data.settings[f.k])).join("")}
    ${fieldInput({ k: "currency", label: "Currency", type: "select", options: ["AUD", "USD", "GBP", "EUR", "CAD", "NZD", "INR", "SGD", "AED", "ZAR", "JPY"] }, data.settings.currency)}</div>
    <div class="actions"><button class="btn primary">Save</button></div></form>
  <section class="card"><div class="card-h"><h3>AI (Anthropic API key)</h3></div>
    <p class="muted">AI features use Claude with <b>your own</b> Anthropic API key, so you only pay Anthropic for what you use (usually a few cents per answer). Get a key at <a href="https://console.anthropic.com/settings/keys" target="_blank" rel="noopener">console.anthropic.com</a>. The key stays on this device and is sent only to api.anthropic.com.</p>
    ${DEMO ? `<div class="msg">The demo uses sample answers. Leave the demo to add your key.</div>` : `<div class="row"><input type="password" data-k placeholder="${aiKey() ? "Key saved ✓ (paste a new one to replace)" : "sk-ant-…"}" autocomplete="off"><button class="btn primary" data-ks>Check & save</button>${aiKey() ? `<button class="btn" data-kr>Remove</button>` : ""}</div><div data-km></div>`}
  </section>
  ${APP.multiStore && !DEMO ? `<section class="card"><div class="card-h"><h3>Your shops</h3><span class="muted small">${shops.length} of ${APP.storeLimit ? APP.storeLimit() : 1}</span></div>
    <p class="muted">Each shop keeps its own orders, products and settings on this device.</p>
    <div class="actions">${shops.map((s) => `<button class="btn ${s.id === activeShop ? "primary" : ""}" data-shop="${esc(s.id)}">${s.id === activeShop ? "✓ " : ""}${esc(s.name)}</button>`).join("")}
    <button class="btn" data-shop-add>+ Add a shop</button><button class="btn" data-shop-ren>Rename this shop</button>${activeShop !== "main" ? `<button class="btn danger" data-shop-del>Delete this shop</button>` : ""}</div></section>` : ""}
  <section class="card"><div class="card-h"><h3>${APP.tiers ? "Your plan" : "Pro"}</h3>${isPro() ? badge(APP.tiers ? tierLabel() : "Active", "good") : ""}</div>
    ${APP.planTable ? APP.planTable() : ""}
    ${DEMO ? `<p>The demo has every feature switched on.</p>` : isPro() ? `<p>${APP.tiers ? `Your ${esc(tierLabel())} plan is active` : "Pro is active"}${license.email ? " for " + esc(license.email) : ""}. Thank you! 🙏</p><div class="actions">${APP.gumroad.productId ? `<a class="btn" href="${esc(APP.gumroad.buyUrl)}" target="_blank" rel="noopener">${APP.tiers ? "Change plan on Gumroad" : "Gumroad page"}</a>` : ""}<button class="btn" data-lr>Remove license from this device</button></div>`
    : `<p>${esc(APP.proPitch)}</p><div class="row"><input data-l placeholder="Gumroad license key (XXXXXXXX-XXXXXXXX-…)"><button class="btn primary" data-la>Activate</button></div><div data-lm></div>
       ${APP.gumroad.productId ? `<p><a class="btn" href="${esc(APP.gumroad.buyUrl)}" target="_blank" rel="noopener">Buy a license on Gumroad</a></p>` : ""}`}
  </section>
  <section class="card"><div class="card-h"><h3>Your data</h3></div>
    <p class="muted">Everything is stored only in this browser on this device. Back it up regularly, and restore the file to move to another device.</p>
    <div class="actions"><button class="btn" data-b>Download backup</button><label class="btn">Restore backup<input type="file" accept=".json" data-r hidden></label>
    ${DEMO ? `<a class="btn" href="?demo=0">Leave demo</a>` : `<a class="btn" href="?demo=1">Open the demo</a><button class="btn danger" data-wipe>Delete all data</button>`}</div>
  </section>
  <p class="muted small">${esc(APP.name)} · <a href="privacy.html">Privacy</a> · made by Eksoch Analytics</p>`;
  $("[data-s]", main).onsubmit = (e) => { e.preventDefault(); Object.assign(data.settings, readForm(e.target, [...sf, { k: "currency", type: "select" }])); save(); toast("Saved ✅"); renderShell(); };
  if (!DEMO) {
    $("[data-ks]", main).onclick = async () => {
      const k = $("[data-k]", main).value.trim(), out = $("[data-km]", main);
      if (!k.startsWith("sk-ant-")) { out.innerHTML = `<div class="msg error">That doesn't look like an Anthropic key (it starts with sk-ant-).</div>`; return; }
      out.innerHTML = `<div class="msg">Checking…</div>`;
      try { await checkKey(k); store.set("anthropicKey", k); toast("Key saved ✅"); views.settings(main); } catch (e) { out.innerHTML = errorBox(e); }
    };
    $("[data-kr]", main)?.addEventListener("click", () => { store.set("anthropicKey", ""); views.settings(main); });
    $("[data-la]", main)?.addEventListener("click", async () => {
      const out = $("[data-lm]", main), k = $("[data-l]", main).value.trim();
      if (!k) return; out.innerHTML = `<div class="msg">Checking with Gumroad…</div>`;
      try { await activateLicense(k); toast("Pro activated 🎉"); go("#/settings"); } catch (e) { out.innerHTML = errorBox(e); }
    });
    $("[data-lr]", main)?.addEventListener("click", async () => { if (await confirmBox("Remove the license from this device?")) { license = { key: "", status: "" }; store.set("license", ""); renderShell(); } });
    const saveShops = () => store.set("stores", JSON.stringify(shops));
    const switchShop = (id) => { store.set("activeStore", id); location.hash = "#/"; location.reload(); };
    $$("[data-shop]", main).forEach((b) => b.onclick = () => { if (b.dataset.shop !== activeShop) switchShop(b.dataset.shop); });
    $("[data-shop-add]", main)?.addEventListener("click", () => {
      const lim = APP.storeLimit ? APP.storeLimit() : 1;
      if (shops.length >= lim) { modal(proWall(`More than ${lim} shop${lim > 1 ? "s" : ""}`)); return; }
      formModal({ title: "Add a shop", fields: [{ k: "name", label: "Shop name", required: true }], onSave(v) { const id = uid(); shops.push({ id, name: v.name || "New shop" }); saveShops(); switchShop(id); } });
    });
    $("[data-shop-ren]", main)?.addEventListener("click", () => {
      const s = shops.find((x) => x.id === activeShop);
      formModal({ title: "Rename shop", fields: [{ k: "name", label: "Shop name", required: true }], rec: s, onSave(v) { s.name = v.name || s.name; saveShops(); renderShell(); go("#/settings"); } });
    });
    $("[data-shop-del]", main)?.addEventListener("click", async () => {
      if (!(await confirmBox("Delete this shop and all its data on this device? Download a backup first."))) return;
      store.set(dataKey(), ""); shops = shops.filter((x) => x.id !== activeShop); saveShops(); switchShop("main");
    });
    $("[data-wipe]", main).onclick = async () => { if (await confirmBox("Delete ALL your data on this device? Download a backup first.")) { data = blankData(); save(); toast("All data deleted"); renderShell(); } };
  }
  $("[data-b]", main).onclick = () => download(`${APP.id}-backup-${todayISO()}.json`, JSON.stringify({ app: APP.id, version: 1, data }, null, 1), "application/json");
  $("[data-r]", main).onchange = async (e) => {
    const f = e.target.files[0]; if (!f) return;
    try {
      const j = JSON.parse(await f.text());
      if (j.app !== APP.id || !j.data) throw new Error();
      if (!(await confirmBox("Replace the data on this device with this backup?"))) return;
      data = Object.assign(blankData(), j.data); if (DEMO) { toast("Restored into the demo (not saved)."); } else save();
      toast("Backup restored ✅"); renderShell();
    } catch { toast("That isn't a backup file from this app."); }
  };
};

// ---------------- boot ----------------
function boot() {
  APP.init?.({ views });
  renderShell();
  recheckLicense();
  if ("serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("sw.js").catch(() => {});
}
document.addEventListener("DOMContentLoaded", boot);
