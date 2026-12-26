"use strict";
/* SellerIQ – Etsy Profit Intelligence (Eksoch Analytics).
   Upload Etsy order CSVs (and optionally monthly statement CSVs) and see real
   profit after Etsy fees, advertising and product costs: per product, per month,
   and against an income target. Not affiliated with Etsy, Inc.
   Loads before core.js, so core helpers may only be used inside functions. */
(() => {
  const rng = (seed) => () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const FREE_LINES = 100;
  // Plans (Gumroad membership tiers). No key = free preview.
  const TIERS = [{ id: "business", label: "Business", match: /business/i }, { id: "pro", label: "Professional", match: /profession|\bpro\b/i }, { id: "starter", label: "Starter", match: /starter/i }];
  const proTier = () => ["pro", "business"].includes(planTier());
  const productLimit = () => proTier() ? Infinity : 10;
  const PLAN_ROWS = [["Monthly price (AUD)", "–", "A$12", "A$24", "A$45"], ["Order history", "Latest 100 lines", "Unlimited", "Unlimited", "Unlimited"], ["Profit dashboard & price calculator", "✓", "✓", "✓", "✓"],
    ["Product, inventory & ad analytics", "10 products", "10 products", "Unlimited", "Unlimited"], ["AI Business Advisor", "–", "–", "✓", "✓"], ["Sales forecasting", "–", "–", "✓", "✓"],
    ["Monthly reports", "–", "Basic", "Advanced", "Advanced"], ["Actual fees from Etsy statements", "–", "–", "✓", "✓"], ["Shops", "1", "1", "1", "5"]];
  const planTable = () => `<div class="table-wrap"><table><thead><tr><th></th>${["Free", "Starter", "Professional", "Business"].map((t) => `<th class="num">${t}</th>`).join("")}</tr></thead><tbody>${PLAN_ROWS.map((r) => `<tr><td>${esc(r[0])}</td>${r.slice(1).map((c) => `<td class="num">${esc(c)}</td>`).join("")}</tr>`).join("")}</tbody></table></div><p class="muted small">Monthly or yearly billing on Gumroad (yearly costs less). Cancel any time.</p>`;
  const upgradeWall = (feature, need = "Professional") => `<div class="card pro-wall"><h2>🔒 ${esc(feature)}: ${esc(need)} plan</h2><p>${isPro() ? `You're on ${esc(tierLabel())}.` : "You're on the free preview."} Upgrade on Gumroad, then paste your license key in Settings.</p>${planTable()}
    <div class="actions">${data && APP.gumroad.productId ? `<a class="btn primary" href="${esc(APP.gumroad.buyUrl)}" target="_blank" rel="noopener">See plans on Gumroad</a>` : ""}<a class="btn" href="#/settings">I have a license key</a><a class="btn" href="?demo=1">Try the demo</a></div></div>`;
  const EXP_CATS = ["Materials (bulk)", "Packaging", "Equipment & tools", "Software & subscriptions", "Photography", "Postage supplies", "Market stall fees", "Other"];
  const COL = { rev: "#2563eb", profit: "#0e9f6e", fees: "#e8590c", ads: "#7c3aed", cost: "#f59e0b", post: "#0891b2", over: "#64748b", loss: "#dc2626" };
  const FEE_KEYS = [["listing", "Listing & renewal fees"], ["transaction", "Transaction fees"], ["processing", "Payment processing"], ["regulatory", "Regulatory operating fee"], ["other", "Currency conversion & other"], ["taxOnFees", "GST / VAT on fees"]];
  // Starting points only. Etsy changes fees; the seller can edit every number on the Etsy fees page.
  const PRESETS = {
    AU: { label: "Australia (AUD)", currency: "AUD", procPct: 3, procFixed: 0.25, listingFee: 0.30, feeTaxPct: 10, regPct: 0, offsiteCap: 150 },
    US: { label: "United States (USD)", currency: "USD", procPct: 3, procFixed: 0.25, listingFee: 0.20, feeTaxPct: 0, regPct: 0, offsiteCap: 100 },
    UK: { label: "United Kingdom (GBP)", currency: "GBP", procPct: 4, procFixed: 0.20, listingFee: 0.16, feeTaxPct: 20, regPct: 0.32, offsiteCap: 80 },
    CA: { label: "Canada (CAD)", currency: "CAD", procPct: 3, procFixed: 0.25, listingFee: 0.27, feeTaxPct: 5, regPct: 1.15, offsiteCap: 135 },
    EU: { label: "Euro shop (EUR)", currency: "EUR", procPct: 4, procFixed: 0.30, listingFee: 0.18, feeTaxPct: 0, regPct: 0, offsiteCap: 90 },
  };
  const VERDICT_TONE = { Invest: "good", Healthy: "good", "Thin margin": "warn", "Losing money": "bad", "Add costs": "" };
  const VERDICT_TIP = {
    Invest: "Strong margin and one of your best sellers. Worth more ads, photos, variations and stock.",
    Healthy: "Making money. Keep it, and test a small price rise.",
    "Thin margin": "Under 15% margin. Raise the price, cut costs or bundle it.",
    "Losing money": "Every sale loses money after fees and costs. Reprice, change it or stop selling it.",
    "Add costs": "Add materials, packaging and time so SellerIQ can work out real profit.",
  };

  // ---------- demo shop ----------
  function demoData() {
    const r = rng(7);
    const P = [
      // name, price, materials, packaging, labour minutes, digital, sku, weight
      ["Custom Pet Portrait Hoop 6in", 65, 6, 3, 180, false, "WT-PET6", 3],
      ["Botanical Embroidery Hoop 4in", 58, 4, 2.5, 55, false, "WT-BOT4", 5],
      ["Wildflower PDF Embroidery Pattern", 9, 0, 0, 0, true, "WT-PDF1", 11],
      ["Beginner Embroidery Kit – Wildflowers", 44, 9.5, 3, 12, false, "WT-KIT1", 9],
      ["Embroidered Linen Tote", 52, 11, 2.5, 45, false, "WT-TOTE", 4],
      ["Custom Name Hoop 5in", 68, 5, 3, 85, false, "WT-NAME5", 6],
      ["Mini Hoop Ornament Set (3)", 36, 5, 2, 20, false, "WT-ORN3", 6],
      ["Floral Pattern Bundle (5 PDFs)", 24, 0, 0, 0, true, "WT-PDF5", 7],
      ["Embroidered Patch – Mushroom", 16, 1.5, 1, 10, false, "WT-PATCH", 6],
    ];
    const stock = [4, 6, "", 3, 8, 5, 14, "", 22];
    const products = P.map(([name, , materials, packaging, labourMins, digital, sku], i) => ({ id: "p" + i, name, sku, materials, packaging, labourMins, postage: name.includes("Patch") ? 1.9 : "", digital, stock: stock[i], reorderAt: digital ? "" : 5 }));
    const W = P.map((p) => p[7]), tot = W.reduce((a, b) => a + b, 0);
    const pick = () => { let x = r() * tot, i = 0; for (; i < W.length; i++) { x -= W[i]; if (x <= 0) break; } return Math.min(i, P.length - 1); };
    const orders = []; let n = 3418200140;
    const today = todayISO();
    for (let d = 430; d >= 0; d--) {
      const date = addDays(today, -d), mo = +date.slice(5, 7);
      const season = mo === 11 ? 2.2 : mo === 12 ? 2.6 : mo === 5 ? 1.3 : 1;
      const growth = 0.8 + (430 - d) / 430 * 0.5;
      const count = Math.floor(r() * 2.6 * season * growth);
      for (let k = 0; k < count; k++) {
        const lines = 1 + (r() < 0.25 ? 1 : 0), used = new Set(), oid = String(n++);
        const offsite = r() < 0.07, coupon = r() < 0.1;
        let physical = false; const rows = [];
        for (let l = 0; l < lines; l++) {
          const pi = pick(); if (used.has(pi)) continue; used.add(pi);
          const p = P[pi], qty = !p[5] && r() < 0.1 ? 2 : 1;
          if (!p[5]) physical = true;
          rows.push({ id: "o" + orders.length + "_" + l, orderId: oid, date, product: p[0], sku: p[6], qty, price: p[1], discount: coupon ? Math.round(p[1] * qty * 0.1 * 100) / 100 : 0, shipping: 0, tax: 0, offsite });
        }
        if (physical && rows.length) rows[0].shipping = r() < 0.15 ? 0 : 8.95;
        orders.push(...rows);
      }
    }
    const ads = monthsBack(12).map((mk, i) => ({ id: "a" + i, month: mk, spend: Math.round(55 + r() * 60 + (/-1[12]$/.test(mk) ? 70 : 0)), adRevenue: 0, product: "", notes: "Etsy Ads daily budget", source: "manual" }));
    ads.forEach((a) => { a.adRevenue = Math.round(a.spend * (2.4 + r() * 2.2)); });
    const expenses = [];
    monthsBack(12).forEach((mk, i) => {
      expenses.push({ id: "e" + i, date: mk + "-05", category: "Photography", description: "Props & backdrops", amount: Math.round(15 + r() * 35) });
      if (i % 3 === 0) expenses.push({ id: "e" + i + "b", date: mk + "-18", category: "Market stall fees", description: "Weekend craft market", amount: Math.round(45 + r() * 30) });
    });
    expenses.push({ id: "ex1", date: monthsBack(5)[0] + "-12", category: "Equipment & tools", description: "Daylight lamp", amount: 89 });
    return {
      orders, products, ads, expenses,
      overheads: [{ id: "h1", name: "Etsy Plus subscription", amount: 15 }, { id: "h2", name: "Canva Pro", amount: 18 }, { id: "h3", name: "Pattern-printing & photo props", amount: 25 }],
      feeStatements: {},
      settings: { currency: "AUD", shopName: "Willow & Thread Studio", what: "Hand-embroidered hoops, embroidery kits and PDF patterns", audience: "Crafters and gift buyers in Australia, the US and the UK", country: "AU", ...PRESETS.AU, postagePerOrder: 9.7, hourlyRate: 25, includeLabour: true, targetIncome: 3000, dateOrder: "mdy" },
    };
  }

  // ---------- fee engine ----------
  const S = () => data.settings;
  const key = (s) => String(s || "").trim().toLowerCase();
  function rates() {
    const s = S();
    return { tx: num(s.txPct) / 100, proc: num(s.procPct) / 100, procFixed: num(s.procFixed), listing: num(s.listingFee), reg: num(s.regPct) / 100, conv: num(s.convPct) / 100, tax: num(s.feeTaxPct) / 100, offsite: num(s.offsitePct) / 100, offsiteCap: num(s.offsiteCap) || Infinity };
  }
  // Estimated Etsy fees for one order. R = items after discounts + shipping the buyer paid.
  function orderFees(R, units, salesTax, offsite) {
    const f = rates();
    const fp = { listing: f.listing * units, transaction: f.tx * R, processing: R > 0 ? f.proc * (R + salesTax) + f.procFixed : 0, regulatory: f.reg * R, other: f.conv * R };
    const base = fp.listing + fp.transaction + fp.processing + fp.regulatory + fp.other;
    fp.taxOnFees = base * f.tax;
    fp.offsite = offsite ? Math.min(f.offsite * R, f.offsiteCap) * (1 + f.tax) : 0;
    return fp;
  }
  const prodMap = () => Object.fromEntries(data.products.map((p) => [key(p.name), p]));
  const hasCost = (p) => !!p && (p.digital || ["materials", "packaging", "labourMins"].some((k) => p[k] !== "" && p[k] != null));
  const unitCost = (p) => !p ? 0 : num(p.materials) + num(p.packaging) + (S().includeLabour ? num(p.labourMins) / 60 * num(S().hourlyRate) : 0);
  const allLines = () => isPro() ? data.orders : [...data.orders].sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, FREE_LINES);

  // Every order line with its share of revenue, Etsy fees, ads, costs and postage.
  function compute() {
    const pm = prodMap(), out = [];
    for (const ls of Object.values(groupBy(allLines(), (o) => o.orderId || o.id))) {
      const items = ls.map((l) => Math.max(0, num(l.qty) * num(l.price) - num(l.discount)));
      const itemsNet = sum(items), ship = sum(ls, (l) => l.shipping), tax = sum(ls, (l) => l.tax);
      const R = itemsNet + ship, units = sum(ls, (l) => num(l.qty) || 1);
      const fp = orderFees(R, units, tax, ls.some((l) => l.offsite));
      const prods = ls.map((l) => pm[key(l.product)]);
      const physical = ls.map((l, i) => !(prods[i] && prods[i].digital));
      const defined = ls.map((l, i) => physical[i] && prods[i] && prods[i].postage !== "" && prods[i].postage != null ? num(prods[i].postage) * (num(l.qty) || 1) : 0);
      const postage = sum(defined) + (physical.some((ph, i) => ph && !(prods[i] && prods[i].postage !== "" && prods[i].postage != null)) ? num(S().postagePerOrder) : 0);
      ls.forEach((l, i) => {
        const share = itemsNet ? items[i] / itemsNet : 1 / ls.length;
        const q = num(l.qty) || 1;
        out.push({ ...l, month: monthKey(l.date), units: q, itemsNet: items[i], ship: ship * share, rev: items[i] + ship * share,
          fp: Object.fromEntries(Object.entries(fp).map(([k, v]) => [k, v * share])), cost: unitCost(prods[i]) * q, postage: postage * share, hasCost: hasCost(prods[i]), ads: 0, actual: false });
      });
    }
    // Actual fees from imported Etsy statements replace the estimates for that month.
    const byMonth = groupBy(out, (l) => l.month);
    for (const [mk, ls] of Object.entries(byMonth)) {
      const st = (data.feeStatements || {})[mk]; if (!st) continue;
      const Rm = sum(ls, (l) => l.rev) || 1, off = ls.filter((l) => l.offsite), Ro = sum(off, (l) => l.rev);
      for (const l of ls) {
        for (const [k] of FEE_KEYS) l.fp[k] = num(st[k]) * l.rev / Rm;
        l.fp.offsite = num(st.offsite) * (Ro ? (l.offsite ? l.rev / Ro : 0) : l.rev / Rm);
        l.actual = true;
      }
    }
    // Etsy Ads spend: product-specific entries go to that product's sales that month, the rest by revenue share.
    const unalloc = [];
    for (const a of data.ads || []) {
      const amt = num(a.spend); if (!amt) continue;
      let target = byMonth[a.month] || [];
      if (a.product) target = target.filter((l) => key(l.product) === key(a.product));
      const Rt = sum(target, (l) => l.rev);
      if (!Rt) { unalloc.push({ month: a.month, product: a.product || "", amount: amt }); continue; }
      target.forEach((l) => { l.ads += amt * l.rev / Rt; });
    }
    for (const l of out) {
      l.etsy = sum(FEE_KEYS, ([k]) => l.fp[k]); l.offsiteFee = l.fp.offsite || 0;
      l.profit = l.rev - l.etsy - l.offsiteFee - l.ads - l.cost - l.postage;
    }
    return { lines: out, unalloc };
  }

  // ---------- period summaries ----------
  let range = 90;
  const RANGE_LABEL = { 30: "last 30 days", 90: "last 90 days", 365: "last 12 months", 0: "all time" };
  function window_(rangeDays, all) {
    const end = all.lines.reduce((m, l) => (l.date > m ? l.date : m), "") || todayISO();
    const first = all.lines.reduce((m, l) => (l.date < m ? l.date : m), end);
    const start = rangeDays ? addDays(end, -rangeDays + 1) : first;
    const months = rangeDays ? rangeDays / 30.44 : Math.max(1, (+end.slice(0, 4) - +first.slice(0, 4)) * 12 + (+end.slice(5, 7) - +first.slice(5, 7)) + 1);
    return { start, end, months, sm: monthKey(start), em: monthKey(end) };
  }
  const overheadsPerMonth = () => sum(data.overheads || [], (h) => h.amount);
  // Everything for one date window. months = how many months of overheads to charge.
  function periodStats(all, start, end, months) {
    const sm = monthKey(start), em = monthKey(end);
    const lines = all.lines.filter((l) => l.date >= start && l.date <= end);
    const unalloc = sum(all.unalloc.filter((u) => u.month >= sm && u.month <= em), (u) => u.amount);
    const revenue = sum(lines, (l) => l.rev), etsy = sum(lines, (l) => l.etsy), offsite = sum(lines, (l) => l.offsiteFee);
    const etsyAds = sum(lines, (l) => l.ads) + unalloc, cost = sum(lines, (l) => l.cost), postage = sum(lines, (l) => l.postage);
    const overheads = overheadsPerMonth() * months;
    const exps = (data.expenses || []).filter((e) => e.date >= start && e.date <= end), expenses = sum(exps, (e) => e.amount);
    const contribution = revenue - etsy - offsite - etsyAds - cost - postage, net = contribution - overheads - expenses;
    const orders = new Set(lines.map((l) => l.orderId || l.id)).size, units = sum(lines, (l) => l.units);
    const adEntries = (data.ads || []).filter((a) => a.month >= sm && a.month <= em);
    const fpTot = Object.fromEntries([...FEE_KEYS.map(([k]) => k), "offsite"].map((k) => [k, sum(lines, (l) => l.fp[k])]));
    const ms = [...new Set(lines.map((l) => l.month))];
    return { lines, revenue, etsy, offsite, etsyAds, cost, postage, overheads, expenses, expByCat: groupBy(exps, (e) => e.category || "Other"), contribution, net, totalExp: revenue - net,
      margin: revenue ? net / revenue : 0, orders, units, aov: orders ? revenue / orders : 0, rpo: orders ? revenue / orders : 0, ppo: orders ? net / orders : 0, costPerUnit: units ? cost / units : 0, fpTot,
      adSpend: sum(adEntries, (a) => a.spend), adRevenue: sum(adEntries, (a) => a.adRevenue), offsiteOrders: new Set(lines.filter((l) => l.offsite).map((l) => l.orderId || l.id)).size,
      missingCost: new Set(lines.filter((l) => !l.hasCost).map((l) => l.product)), actualMonths: ms.filter((m) => (data.feeStatements || {})[m]).length, monthCount: ms.length };
  }
  function summary(rangeDays, all = compute()) { const w = window_(rangeDays, all); return { w, ...periodStats(all, w.start, w.end, w.months) }; }
  const prevMonth = (mk) => { const [y, m] = mk.split("-").map(Number); return isoLocal(new Date(y, m - 2, 1)).slice(0, 7); };
  const monthEnd = (mk) => { const [y, m] = mk.split("-").map(Number); return isoLocal(new Date(y, m, 0)); };
  function monthly(all = compute()) {
    const keys = [...new Set(all.lines.map((l) => l.month))].sort().slice(-13);
    return keys.map((k) => {
      const p = periodStats(all, k + "-01", monthEnd(k), 1);
      return { k, rev: p.revenue, etsy: p.etsy + p.offsite, ads: p.etsyAds, cost: p.cost, post: p.postage, oh: p.overheads, exp: p.expenses, contribution: p.contribution, net: p.net, margin: p.margin, orders: p.orders, aov: p.aov, actual: !!(data.feeStatements || {})[k] };
    });
  }
  // Sales forecast for the current month and the next two. Estimates only.
  function forecast(all = compute()) {
    const end = all.lines.reduce((m, l) => (l.date > m ? l.date : m), "");
    if (!end) return null;
    const first = all.lines.reduce((m, l) => (l.date < m ? l.date : m), end);
    const cur = monthKey(end), done = monthly(all).filter((x) => x.k < cur && !(x.k === monthKey(first) && +first.slice(8) > 3));
    if (done.length < 3) return null;
    const avg = (a) => a.length ? sum(a) / a.length : 0;
    const last3 = done.slice(-3), base = avg(last3.map((x) => x.rev));
    const cm = sum(last3, (x) => x.contribution) / (sum(last3, (x) => x.rev) || 1), fixed = overheadsPerMonth() + avg(last3.map((x) => x.exp));
    const year = done.slice(-12), avg12 = avg(year.map((x) => x.rev)), seasonal = done.length >= 12 && avg12 > 0;
    const idx = (mk) => { const ly = year.find((x) => x.k === `${+mk.slice(0, 4) - 1}${mk.slice(4)}`); return ly ? Math.min(2.5, Math.max(0.4, ly.rev / avg12)) : 1; };
    const baseIdx = seasonal ? avg(last3.map((x) => idx(`${+x.k.slice(0, 4) + 1}${x.k.slice(4)}`))) || 1 : 1;
    const six = done.slice(-6).map((x) => x.rev), mean6 = avg(six), sd = Math.sqrt(avg(six.map((v) => (v - mean6) ** 2)));
    const spread = Math.min(0.4, Math.max(0.1, mean6 ? sd / mean6 : 0.2));
    const mtd = periodStats(all, cur + "-01", end, 1);
    const out = []; let mk = cur;
    const dim = +monthEnd(cur).slice(8), elapsed = +end.slice(8);
    for (let i = 0; i < 3; i++, mk = nextMonth(mk)) {
      const model = seasonal ? base / baseIdx * idx(mk) : base;
      // This month: actual sales so far plus the model's rate for the days still to come.
      const left = i === 0 ? Math.max(0, dim - elapsed) / dim : 1, done_ = i === 0 ? mtd.revenue : 0;
      const rev = done_ + model * left, lo = done_ + model * left * (1 - spread), hi = done_ + model * left * (1 + spread);
      const fixedPart = fixed, net = done_ ? mtd.contribution + model * left * cm - fixedPart : rev * cm - fixedPart;
      out.push({ k: mk, rev, lo, hi, net, netLo: net - model * left * spread * cm, netHi: net + model * left * spread * cm, sofar: i === 0 ? mtd.revenue : null });
    }
    return { months: out, seasonal, spread, cm, history: done.slice(-6) };
  }
  function productStats(rangeDays, all = compute()) {
    const w = window_(rangeDays, all), pm = prodMap();
    const lines = all.lines.filter((l) => l.date >= w.start && l.date <= w.end);
    const byP = groupBy(lines, (l) => key(l.product));
    const names = new Map(); lines.forEach((l) => names.set(key(l.product), l.product)); data.products.forEach((p) => { if (!names.has(key(p.name))) names.set(key(p.name), p.name); });
    const extraAds = groupBy(all.unalloc.filter((u) => u.product && u.month >= w.sm && u.month <= w.em), (u) => key(u.product));
    const rows = [...names].map(([k, name]) => {
      const ls = byP[k] || [], p = pm[k];
      const units = sum(ls, (l) => l.units), rev = sum(ls, (l) => l.rev), etsy = sum(ls, (l) => l.etsy);
      const ads = sum(ls, (l) => l.ads + l.offsiteFee) + sum(extraAds[k] || [], (u) => u.amount);
      const costs = sum(ls, (l) => l.cost + l.postage), profit = rev - etsy - ads - costs;
      const price = units ? sum(ls, (l) => num(l.price) * l.units) / units : num((ls[0] || {}).price);
      return { name, sku: (p && p.sku) || (ls[0] || {}).sku || "", digital: !!(p && p.digital), units, rev, etsy, ads, costs, profit, margin: rev ? profit / rev : 0, ppu: units ? profit / units : 0, price, hasCost: hasCost(p), p };
    }).filter((r) => r.units > 0 || r.ads > 0).sort((a, b) => b.profit - a.profit);
    const byUnits = [...rows].map((r) => r.units).sort((a, b) => b - a), top = byUnits[Math.floor(byUnits.length / 3)] ?? 0;
    const adsPct = (() => { const s = summary(rangeDays, all); return s.revenue ? s.etsyAds / s.revenue : 0; })();
    rows.forEach((r) => {
      r.verdict = !r.hasCost ? "Add costs" : r.profit < 0 ? "Losing money" : r.margin < 0.15 ? "Thin margin" : r.margin >= 0.3 && r.units >= top && r.units > 0 ? "Invest" : "Healthy";
      r.breakEven = r.hasCost ? priceForMargin({ ship: 0, cost: unitCost(r.p), postage: postageEstimate(r.p), adsPct, offsite: false, margin: 0 }) : null;
    });
    return rows;
  }
  function postageEstimate(p) {
    if (p && p.digital) return 0;
    if (p && p.postage !== "" && p.postage != null) return num(p.postage);
    return num(S().postagePerOrder);
  }

  // ---------- price maths ----------
  function saleBreakdown({ price, ship = 0, cost = 0, postage = 0, adsPct = 0, offsite = false }) {
    const R = num(price) + num(ship), fp = orderFees(R, 1, 0, offsite);
    const etsy = sum(FEE_KEYS, ([k]) => fp[k]), ads = adsPct * R;
    const profit = R - etsy - fp.offsite - ads - cost - postage;
    return { R, fp, etsy, ads, profit, margin: R ? profit / R : 0 };
  }
  function priceForMargin({ ship = 0, cost = 0, postage = 0, adsPct = 0, offsite = false, margin = 0 }) {
    const f = rates(), t = 1 + f.tax;
    const k = (f.tx + f.proc + f.reg + f.conv) * t + (offsite ? f.offsite * t : 0) + adsPct;
    const fixed = (f.procFixed + f.listing) * t, denom = 1 - k - margin;
    if (denom <= 0) return null;
    return Math.max(0, (cost + postage + fixed) / denom - ship);
  }

  // ---------- shared bits ----------
  const rangeTabs = () => `<div class="pill-tabs" data-range>${[[30, "30 days"], [90, "90 days"], [365, "12 months"], [0, "All time"]].map(([d, l]) => `<button data-d="${d}" class="${range === d ? "on" : ""}">${l}</button>`).join("")}</div>`;
  const bindRange = (main, redraw) => $$("[data-range] button", main).forEach((b) => b.onclick = () => { range = +b.dataset.d; redraw(); });
  const signed = (v) => `<b style="color:var(--${v >= 0 ? "good" : "bad"});font:inherit">${money(v)}</b>`;
  const NOTAFF = `<p class="muted small">SellerIQ is made by Eksoch Analytics and is not affiliated with or endorsed by Etsy, Inc. Fee figures are estimates unless they come from your imported Etsy statements.</p>`;
  function noData(main) {
    main.innerHTML = `<div class="card pro-wall"><h2>🧾 Upload your Etsy orders to see your real profit</h2>
      <p>In Etsy go to <b>Shop Manager → Settings → Options → Download Data</b>, choose <b>Orders</b>, type <b>Order Items</b>, pick a date range and download the CSV. Then upload it here. Your data stays here. AI sends your prompt and a relevant sales summary to Anthropic; Pro activation contacts Gumroad.</p>
      <div class="actions"><button class="btn primary" data-imp>Upload Etsy orders</button><a class="btn" href="#/calculator">Try the price calculator</a><a class="btn" href="?demo=1">Explore the demo shop</a></div></div>${NOTAFF}`;
    $("[data-imp]", main).onclick = importOrders;
  }
  const freeBanner = () => !isPro() && data.orders.length > FREE_LINES ? `<div class="msg warn">Free preview: analysing your latest ${FREE_LINES} of ${data.orders.length.toLocaleString()} order lines. <a href="#/settings">Choose a plan</a> to analyse everything.</div>` : "";
  const sourceNote = (s) => s.actualMonths ? `<span class="badge good" title="Fees for these months come from your Etsy statements">${s.actualMonths} of ${s.monthCount} months: actual fees</span>` : `<span class="badge warn" title="Upload Etsy monthly statements (Professional plan) to use actual fees">Fees estimated</span>`;

  // ---------- dashboard ----------
  function dashboard(main) {
    if (!data.orders.length) return noData(main);
    const all = compute(), s = summary(range, all), m = monthly(all), ps = productStats(range, all), fc = proTier() ? forecast(all) : null;
    const losing = ps.filter((p) => p.verdict === "Losing money"), top = ps.filter((p) => p.profit > 0).slice(0, 10);
    const target = num(S().targetIncome), monthNet = s.net / s.w.months;
    const expItems = [{ label: "Etsy fees", value: s.etsy, color: COL.fees }, { label: "Etsy Ads", value: s.etsyAds, color: COL.ads }, { label: "Offsite Ads fees", value: s.offsite, color: COL.ads },
      { label: "Materials, packaging & time", value: s.cost, color: COL.cost }, { label: "Postage you pay", value: s.postage, color: COL.post }, { label: "Monthly overheads", value: s.overheads, color: COL.over },
      ...Object.entries(s.expByCat).map(([c, l]) => ({ label: c, value: sum(l, (e) => e.amount), color: COL.over }))].filter((x) => x.value > 0.005).sort((a, b) => b.value - a.value);
    main.innerHTML = `<div class="page-h"><div><h1>${esc(S().shopName || "Your Etsy shop")}</h1><p class="muted">Profit after Etsy fees, ads and costs · ${RANGE_LABEL[range]} ${sourceNote(s)}</p></div>
      <div class="actions"><button class="btn" data-imp>Upload orders</button><a class="btn primary" href="#/advisor">✨ Ask the AI advisor</a></div></div>
      ${freeBanner()}${rangeTabs()}
      ${s.missingCost.size ? `<div class="msg warn">${s.missingCost.size} product(s) have no costs yet, so their profit is overstated. <a href="#/products">Add costs</a>.</div>` : ""}
      <div class="kpis">${kpi("Total revenue", money(s.revenue), "items + shipping buyers paid")}${kpi("Total expenses", money(s.totalExp), `fees ${money(s.etsy, 0)} · ads ${money(s.etsyAds + s.offsite, 0)} · costs ${money(s.cost + s.postage, 0)}`, "warn")}
        ${kpi("Net profit", signed(s.net), "after every cost", s.net >= 0 ? "good" : "bad")}${kpi("Profit margin", pct(s.margin), "net profit ÷ revenue", s.margin >= 0.15 ? "good" : s.margin >= 0 ? "warn" : "bad")}
        ${kpi("Total orders", s.orders.toLocaleString(), `${s.units.toLocaleString()} items`)}${kpi("Average order value", money(s.aov), `profit ${money(s.ppo)} per order`)}</div>
      <div class="grid g2">
        ${card("Revenue vs net profit", barChart(m.map((x) => monthLabel(x.k)), [{ name: "Revenue", values: m.map((x) => x.rev), color: COL.rev }, { name: "Net profit", values: m.map((x) => x.net), color: COL.profit }]))}
        ${card("Monthly sales trend", barChart(m.map((x) => monthLabel(x.k)), [{ name: "Orders", values: m.map((x) => x.orders), color: COL.post }], { fmt: (v) => Math.round(v).toLocaleString() }) + `<p class="muted small">Orders per month. Average order value this period: ${money(s.aov)}.</p>`)}
        ${card("Top 10 profitable products", top.length ? table([{ label: "Product", k: "name" }, { label: "Sold", num: true, k: "units" }, { label: "Net profit", num: true, html: (p) => signed(p.profit) }, { label: "Margin", num: true, get: (p) => pct(p.margin) }, { label: "", html: (p) => badge(p.verdict, VERDICT_TONE[p.verdict]) }], top) : `<div class="empty small">No profitable products in this period yet.</div>`, `<a href="#/products">All products →</a>`)}
        ${card("Products losing money", losing.length ? table([{ label: "Product", k: "name" }, { label: "Sold", num: true, k: "units" }, { label: "Profit", num: true, html: (p) => signed(p.profit) }, { label: "Break-even price", num: true, get: (p) => p.breakEven == null ? "–" : money(p.breakEven) }], losing.slice(0, 6))
          : `<div class="msg good">No product is losing money in this period.</div>`)}
        ${card("Expense breakdown", hbars(expItems) + `<p class="muted small">${money(s.totalExp)} in total, ${pct(s.revenue ? s.totalExp / s.revenue : 0)} of revenue.</p>`, `<a href="#/expenses">Expenses →</a>`)}
        ${card("Sales forecast", !proTier() ? `<div class="empty small">🔒 Forecasts are on the Professional plan.</div>` : fc ? `${table([{ label: "Month", html: (x) => monthLabel(x.k) + (x.sofar != null ? `<br><small class="muted">${money(x.sofar, 0)} so far</small>` : "") }, { label: "Revenue (est.)", num: true, get: (x) => `${money(x.lo, 0)} – ${money(x.hi, 0)}` }, { label: "Net profit (est.)", num: true, get: (x) => `${money(x.netLo, 0)} – ${money(x.netHi, 0)}` }], fc.months)}<p class="muted small">Estimates from your recent months${fc.seasonal ? " adjusted for last year's seasons" : ""}. Not a promise.</p>`
          : `<div class="empty small">Forecasts need at least 3 full months of orders.</div>`, `<a href="#/forecast">Forecast →</a>`)}
        ${card("Income goal", target ? `<p>Target: <b>${money(target, 0)}</b> a month. Current pace: <b>${signed(monthNet)}</b> a month (${pct(target ? Math.max(0, monthNet) / target : 0)} of target).</p>
          <div class="hbars"><div class="hbar"><span class="hl">Progress</span><span class="ht"><i style="width:${Math.min(100, Math.max(0, monthNet / target * 100)).toFixed(1)}%;background:${COL.profit}"></i></span><span class="hv">${pct(Math.max(0, monthNet) / target)}</span></div></div>` : `<div class="empty small">Set a monthly income target on the Goals page.</div>`, `<a href="#/goals">Goals →</a>`)}
        ${card("Etsy fees breakdown", hbars([...FEE_KEYS.map(([k, l]) => ({ label: l, value: s.fpTot[k] })), { label: "Offsite Ads fees", value: s.fpTot.offsite, color: COL.ads }].filter((x) => x.value), { color: COL.fees }), `<a href="#/fees">Fee settings →</a>`)}
      </div>${NOTAFF}`;
    $("[data-imp]", main).onclick = importOrders;
    bindRange(main, () => dashboard(main));
  }

  // ---------- products ----------
  function productsView(main) {
    if (!data.orders.length && !data.products.length) return noData(main);
    const allPs = productStats(range), lim = productLimit();
    const ps = lim === Infinity ? allPs : [...allPs].sort((a, b) => b.rev - a.rev).slice(0, lim).sort((a, b) => b.profit - a.profit);
    const counts = groupBy(ps, (p) => p.verdict);
    const hidden = allPs.length - ps.length;
    main.innerHTML = `<div class="page-h"><div><h1>Product profit</h1><p class="muted">Real profit per product after its share of Etsy fees, ads (Etsy Ads + Offsite Ads), materials, packaging, your time and postage. Click a product to edit its costs.</p></div>
      <div class="actions"><button class="btn" data-pimp>Import costs</button><button class="btn" data-csv>Export CSV</button></div></div>${freeBanner()}${rangeTabs()}
      <div class="kpis">${Object.keys(VERDICT_TONE).map((v) => kpi(v, (counts[v] || []).length, esc(VERDICT_TIP[v].split(".")[0]), VERDICT_TONE[v])).join("")}</div>
      ${table([{ label: "Product", html: (p) => `<b>${esc(p.name)}</b>${p.digital ? " " + badge("digital", "acc") : ""}<br><small class="muted">${esc(p.sku)}</small>` },
        { label: "Sold", num: true, k: "units" }, { label: "Revenue", num: true, get: (p) => money(p.rev, 0) }, { label: "Etsy fees", num: true, get: (p) => money(p.etsy, 0) },
        { label: "Ads", num: true, get: (p) => money(p.ads, 0) }, { label: "Costs", num: true, html: (p) => p.hasCost ? money(p.costs, 0) : `<span class="badge warn">add costs</span>` },
        { label: "Net profit", num: true, html: (p) => signed(p.profit) }, { label: "Margin", num: true, get: (p) => p.rev ? pct(p.margin) : "–" }, { label: "Per sale", num: true, get: (p) => p.units ? money(p.ppu) : "–" },
        { label: "Break-even price", num: true, get: (p) => p.breakEven == null ? "–" : money(p.breakEven) },
        { label: "Verdict", html: (p) => `<span title="${esc(VERDICT_TIP[p.verdict])}">${badge(p.verdict, VERDICT_TONE[p.verdict])}</span>` }], ps, { rowAttr: (p) => `data-p="${esc(p.name)}" class="click"`, empty: "No sales in this period." })}
      ${hidden > 0 ? `<div class="msg">Showing your top ${lim} products by revenue. ${hidden} more on the <a href="#/settings">Professional plan</a>.</div>` : ""}
      <p class="muted small">Break-even price = the item price at which a single sale makes ${money(0)} after fees, average ad cost, costs and postage (shipping income not counted). Hover a verdict for advice.</p>`;
    bindRange(main, () => productsView(main));
    $$("[data-p]", main).forEach((tr) => tr.onclick = () => editProduct(tr.dataset.p, () => productsView(main)));
    $("[data-pimp]", main).onclick = importProducts;
    $("[data-csv]", main).onclick = () => { if (!proTier()) return modal(upgradeWall("CSV exports")); download("selleriq-product-profit.csv", toCSV(ps, [{ k: "name", label: "Product" }, { k: "sku", label: "SKU" }, { k: "units", label: "Units" }, { label: "Revenue", get: (p) => p.rev.toFixed(2) }, { label: "Etsy fees", get: (p) => p.etsy.toFixed(2) }, { label: "Ads", get: (p) => p.ads.toFixed(2) }, { label: "Costs", get: (p) => p.costs.toFixed(2) }, { label: "Net profit", get: (p) => p.profit.toFixed(2) }, { label: "Margin %", get: (p) => (p.margin * 100).toFixed(1) }, { label: "Break-even price", get: (p) => p.breakEven == null ? "" : p.breakEven.toFixed(2) }, { k: "verdict", label: "Verdict" }]), "text/csv"); };
  }
  function editProduct(name, after) {
    let p = data.products.find((x) => key(x.name) === key(name));
    if (!p) { p = { id: uid(), name, materials: "", packaging: "", labourMins: "", postage: "", digital: false }; data.products.push(p); }
    editRecord("products", p.id, after);
  }

  // ---------- price calculator (free) ----------
  function calculator(main) {
    const ps = data.products, s0 = data.orders.length ? summary(90) : null;
    const defAds = s0 && s0.revenue ? Math.round(s0.etsyAds / s0.revenue * 1000) / 10 : 0;
    main.innerHTML = `<div class="page-h"><div><h1>Price calculator</h1><p class="muted">See exactly what you keep from one sale, and the price you need for the margin you want. Uses your <a href="#/fees">Etsy fee settings</a>.</p></div></div>
      <div class="grid g2"><form class="card" data-f><div class="grid2">
        ${ps.length ? fieldInput({ k: "prod", label: "Fill from a product (optional)", type: "select", options: [["", "—"], ...ps.map((p) => [p.id, p.name])] }) : ""}
        ${fieldInput({ k: "price", label: "Item price", type: "money", default: 35 })}${fieldInput({ k: "ship", label: "Shipping the buyer pays", type: "money", default: 0 })}
        ${fieldInput({ k: "materials", label: "Materials per item", type: "money", default: 6 })}${fieldInput({ k: "packaging", label: "Packaging per item", type: "money", default: 2 })}
        ${fieldInput({ k: "labourMins", label: "Your time (minutes)", type: "number", default: 30 })}${fieldInput({ k: "rate", label: "Your hourly rate", type: "money", default: num(S().hourlyRate) || 25 })}
        ${fieldInput({ k: "postage", label: "Postage you pay", type: "money", default: num(S().postagePerOrder) })}${fieldInput({ k: "adsPct", label: "Etsy Ads cost (% of sales)", type: "number", default: defAds, hint: s0 ? "Pre-filled from your last 90 days" : "0 if you don't run Etsy Ads" })}
        ${fieldInput({ k: "margin", label: "Target profit margin %", type: "number", default: 30 })}${fieldInput({ k: "offsite", label: "This sale came from Offsite Ads", type: "checkbox" })}
      </div></form><div data-out></div></div>${NOTAFF}`;
    const f = $("[data-f]", main);
    const draw = () => {
      const v = Object.fromEntries(new FormData(f)); v.offsite = f.elements.offsite.checked;
      const nonnegative = ["price", "ship", "materials", "packaging", "labourMins", "rate", "postage", "adsPct", "margin"];
      const invalid = nonnegative.some((k) => typeof v[k] !== "string" || v[k].trim() === "" || !Number.isFinite(Number(v[k])) || Number(v[k]) < 0) || Number(v.margin) > 100;
      if (invalid) {
        $("[data-out]", main).innerHTML = '<div class="msg error" role="alert">Enter non-negative numbers for the price, shipping, costs, time and ad spend, and a target margin from 0 to 100%. Results will update once the inputs are valid.</div>';
        return;
      }
      const cost = num(v.materials) + num(v.packaging) + num(v.labourMins) / 60 * num(v.rate), adsPct = num(v.adsPct) / 100;
      const b = saleBreakdown({ price: num(v.price), ship: num(v.ship), cost, postage: num(v.postage), adsPct, offsite: v.offsite });
      const rec = priceForMargin({ ship: num(v.ship), cost, postage: num(v.postage), adsPct, offsite: v.offsite, margin: num(v.margin) / 100 });
      const be = priceForMargin({ ship: num(v.ship), cost, postage: num(v.postage), adsPct, offsite: v.offsite, margin: 0 });
      const row = (l, val, neg = true) => `<tr><td>${esc(l)}</td><td class="num">${neg && val ? "−" : ""}${money(Math.abs(val))}</td></tr>`;
      $("[data-out]", main).innerHTML = card("One sale, line by line", `<div class="kpis">${kpi("You keep", signed(b.profit), pct(b.margin) + " margin", b.profit >= 0 ? "good" : "bad")}${kpi(`Price for ${num(v.margin)}% margin`, rec == null ? "Not possible" : money(rec), rec == null ? "fees + ads + margin ≥ 100%" : "item price")}${kpi("Break-even price", be == null ? "–" : money(be))}</div>
        <div class="table-wrap"><table><tbody>${row("Buyer pays (item + shipping)", b.R, false)}${FEE_KEYS.map(([k, l]) => b.fp[k] ? row(l, b.fp[k]) : "").join("")}${b.fp.offsite ? row("Offsite Ads fee", b.fp.offsite) : ""}${b.ads ? row("Etsy Ads (average)", b.ads) : ""}
        ${row("Materials, packaging & time", cost)}${num(v.postage) ? row("Postage you pay", num(v.postage)) : ""}<tr><td><b>Profit</b></td><td class="num"><b>${signed(b.profit)}</b></td></tr></tbody></table></div>`);
    };
    f.oninput = draw;
    f.elements.prod?.addEventListener("change", (e) => {
      const p = ps.find((x) => x.id === e.target.value); if (!p) return;
      const last = [...data.orders].reverse().find((o) => key(o.product) === key(p.name));
      f.elements.materials.value = num(p.materials); f.elements.packaging.value = num(p.packaging); f.elements.labourMins.value = num(p.labourMins);
      f.elements.postage.value = postageEstimate(p); if (last) f.elements.price.value = num(last.price); draw();
    });
    draw();
  }

  // ---------- goals ----------
  function goalsView(main) {
    const target = num(S().targetIncome), oh = overheadsPerMonth();
    let body = "";
    if (data.orders.length) {
      const s = summary(90), perMonth = (v) => v / s.w.months;
      const ordersPM = perMonth(s.orders), contribPO = s.orders ? s.contribution / s.orders : 0;
      const need = target + oh + perMonth(s.expenses), ordersNeeded = contribPO > 0 ? Math.ceil(need / contribPO) : null;
      const curNet = perMonth(s.net), gap = target - curNet;
      const f = rates(), k = (f.tx + f.proc + f.reg + f.conv) * (1 + f.tax);
      const itemsPM = perMonth(sum(s.lines, (l) => l.itemsNet));
      const priceRise = gap > 0 && itemsPM ? gap / (itemsPM * (1 - k)) : 0;
      const best = productStats(90).filter((p) => p.hasCost && p.ppu > 0).sort((a, b) => b.ppu - a.ppu)[0];
      body = contribPO <= 0 ? `<div class="msg error">On average each order is losing money right now (${money(contribPO)} per order before overheads), so selling more would make the loss bigger. Fix prices first: see <a href="#/products">Product profit</a>.</div>` : `
        <div class="kpis">${kpi("Current pace", signed(curNet), "net profit a month (last 90 days)", curNet >= target ? "good" : "warn")}${kpi("Orders needed", ordersNeeded.toLocaleString() + " / month", `≈ ${Math.ceil(ordersNeeded / 4.35)} a week · ${(ordersNeeded / 30.44).toFixed(1)} a day`)}
          ${kpi("You sell now", Math.round(ordersPM).toLocaleString() + " / month", gap > 0 ? `${Math.max(0, ordersNeeded - Math.round(ordersPM))} more orders a month needed` : "Target reached 🎉", gap > 0 ? "" : "good")}${kpi("Revenue needed", money(ordersNeeded * s.rpo, 0) + " / month", `at ${money(s.rpo)} per order`)}</div>
        ${gap > 0 ? card("Ways to close the gap", `<ul>
          <li><b>Sell more:</b> about ${Math.max(0, ordersNeeded - Math.round(ordersPM))} extra orders a month at today's average profit of ${money(contribPO)} per order (before overheads).</li>
          <li><b>Raise prices:</b> at today's volume, item prices about <b>${pct(priceRise)}</b> higher would close the gap, if sales held steady (they may drop a little).</li>
          ${best ? `<li><b>Push your best earner:</b> ${esc(best.name)} makes ${money(best.ppu)} per sale, so about ${Math.ceil(gap / best.ppu)} extra sales a month of it alone would close the gap.</li>` : ""}
          <li><b>Cut costs:</b> every ${money(10, 0)} saved per month counts in full. Your overheads are ${money(oh, 0)} a month, other expenses about ${money(perMonth(s.expenses), 0)} and ads ${money(perMonth(s.etsyAds + s.offsite), 0)} a month.</li></ul>
          <p class="muted small">Estimates from your last 90 days. Real results depend on demand, so treat these as planning numbers, not promises.</p>`) : ""}`;
    } else body = `<div class="msg">Upload your Etsy orders to see how many sales you need. Until then you can still set your target and overheads.</div>`;
    main.innerHTML = `<div class="page-h"><div><h1>Income goal</h1><p class="muted">How much you need to sell to take home your target, after Etsy fees, ads, costs and overheads.</p></div></div>
      <form class="card row" data-t><label class="field"><span>Monthly take-home target</span><input type="number" step="any" name="t" value="${esc(target || "")}" placeholder="3000"></label><button class="btn primary">Save target</button></form>
      ${body}
      ${card("Monthly overheads", `${table([{ label: "Cost", k: "name" }, { label: "Per month", num: true, get: (h) => money(num(h.amount)) }], data.overheads || [], { empty: "No overheads yet (e.g. Etsy Plus, Canva, website, insurance).", rowAttr: (h) => `data-h="${h.id}" class="click"` })}
        <p class="muted small">Total ${money(oh)} a month. These are taken off your profit on the dashboard.</p>`, `<button class="btn" data-addh>+ Add overhead</button>`)}`;
    $("[data-t]", main).onsubmit = (e) => { e.preventDefault(); S().targetIncome = num(e.target.t.value); save(); toast("Target saved ✅"); goalsView(main); };
    $("[data-addh]", main).onclick = () => editRecord("overheads", null, () => goalsView(main));
    $$("[data-h]", main).forEach((tr) => tr.onclick = () => editRecord("overheads", tr.dataset.h, () => goalsView(main)));
  }

  // ---------- advertising ----------
  function adsView(main) {
    const s = data.orders.length ? summary(range) : null;
    const contribBeforeAds = s && s.revenue ? (s.revenue - s.etsy - s.cost - s.postage) / s.revenue : 0;
    const roas = s && s.adSpend ? s.adRevenue / s.adSpend : 0, beRoas = contribBeforeAds > 0 ? 1 / contribBeforeAds : null;
    const rows = [...(data.ads || [])].sort((a, b) => (a.month < b.month ? 1 : -1));
    main.innerHTML = `<div class="page-h"><div><h1>Advertising</h1><p class="muted">What Etsy Ads and Offsite Ads really cost you, and whether they pay for themselves. Enter each month's Etsy Ads spend (and the revenue Etsy Ads reports), or import your Etsy statements to fill it in.</p></div>
      <div class="actions"><button class="btn primary" data-add>+ Add month of ad spend</button></div></div>${s ? rangeTabs() : ""}
      ${s ? `<div class="kpis">${kpi("Etsy Ads spend", money(s.etsyAds), pct(s.revenue ? s.etsyAds / s.revenue : 0) + " of revenue", "warn")}${kpi("Offsite Ads fees", money(s.offsite), `${s.offsiteOrders} orders · avg ${money(s.offsiteOrders ? s.offsite / s.offsiteOrders : 0)}`, "warn")}
        ${kpi("Return on Etsy Ads", s.adRevenue ? roas.toFixed(1) + "×" : "–", s.adRevenue ? `${money(s.adRevenue, 0)} ad revenue` : "add ad revenue to see this", beRoas && roas ? (roas >= beRoas ? "good" : "bad") : "")}
        ${kpi("Break-even return", beRoas ? beRoas.toFixed(1) + "×" : "–", "ads must bring in at least this")}</div>
        ${beRoas ? `<div class="msg ${roas && roas < beRoas ? "error" : ""}">After Etsy fees and product costs you keep about ${pct(contribBeforeAds)} of each sale, so every ${money(1)} spent on Etsy Ads needs to bring in at least <b>${money(beRoas)}</b> of sales to break even.${roas ? (roas < beRoas ? " Right now your ads are <b>losing money</b>: lower the daily budget or stop ads on low-margin listings." : " Right now your ads are <b>paying for themselves</b>.") : ""}</div>` : ""}` : ""}
      ${table([{ label: "Month", get: (a) => a.month ? monthLabel(a.month) : "?" }, { label: "Etsy Ads spend", num: true, get: (a) => money(num(a.spend)) }, { label: "Ad revenue", num: true, get: (a) => num(a.adRevenue) ? money(num(a.adRevenue)) : "–" },
        { label: "Return", num: true, get: (a) => num(a.adRevenue) && num(a.spend) ? (num(a.adRevenue) / num(a.spend)).toFixed(1) + "×" : "–" }, { label: "Product", get: (a) => a.product || "All listings" }, { label: "Source", get: (a) => a.source === "statement" ? "Etsy statement" : "Entered" }],
        rows, { empty: "No ad spend entered yet.", rowAttr: (a) => `data-a="${a.id}" class="click"` })}`;
    if (s) bindRange(main, () => adsView(main));
    $("[data-add]", main).onclick = () => editRecord("ads", null, () => adsView(main), { month: todayISO().slice(0, 7) });
    $$("[data-a]", main).forEach((tr) => tr.onclick = () => editRecord("ads", tr.dataset.a, () => adsView(main)));
  }

  // ---------- reports (Starter: basic, Professional: advanced) ----------
  function reportView(main) {
    if (!data.orders.length) return noData(main);
    if (!isPro()) { main.innerHTML = upgradeWall("Monthly reports", "Starter"); return; }
    const adv = proTier(), all = compute(), m = monthly(all), s = summary(range, all), ps = productStats(range, all), fc = adv ? forecast(all) : null;
    main.innerHTML = `<div class="page-h no-print"><div><h1>Reports</h1><p class="muted">Monthly profit and loss for your Etsy shop. Print it or save it as a PDF${adv ? ", or download the CSV for your accountant" : ""}.</p></div>
      <div class="actions">${adv ? `<button class="btn" data-ai>✨ Add AI summary</button>` : ""}<button class="btn primary" data-p>Print / save as PDF</button>${adv ? `<button class="btn" data-c>Download CSV</button>` : ""}</div></div>
      ${adv ? "" : `<div class="msg no-print">Basic report. The Professional plan adds product profit, a sales forecast, an AI summary and CSV downloads.</div>`}
      <div class="no-print">${rangeTabs()}</div>
      <article class="card printable"><h1>${esc(S().shopName || "Etsy shop")}: profit report</h1><p class="muted">Summary: ${RANGE_LABEL[range]} · monthly table: last ${m.length} months · generated ${fmtDate(todayISO())}</p><div data-sum></div>
        <div class="kpis">${kpi("Revenue", money(s.revenue))}${kpi("Total expenses", money(s.totalExp))}${kpi("Net profit", signed(s.net))}${kpi("Margin", pct(s.margin))}${kpi("Orders", s.orders)}${kpi("Avg order", money(s.aov))}</div>
        <h3>Monthly profit and loss</h3>${table([{ label: "Month", get: (x) => monthLabel(x.k) }, { label: "Orders", num: true, k: "orders" }, { label: "Revenue", num: true, get: (x) => money(x.rev, 0) }, { label: "Etsy fees", num: true, get: (x) => money(x.etsy, 0) }, { label: "Ads", num: true, get: (x) => money(x.ads, 0) },
          { label: "Costs", num: true, get: (x) => money(x.cost + x.post, 0) }, { label: "Overheads & other", num: true, get: (x) => money(x.oh + x.exp, 0) }, { label: "Net profit", num: true, html: (x) => signed(x.net) }, { label: "Margin", num: true, get: (x) => pct(x.margin) }, { label: "Fees", get: (x) => x.actual ? "Actual" : "Estimated" }], [...m].reverse())}
        ${adv ? `<h3>Products (${RANGE_LABEL[range]})</h3>${table([{ label: "Product", k: "name" }, { label: "Sold", num: true, k: "units" }, { label: "Revenue", num: true, get: (p) => money(p.rev, 0) }, { label: "Net profit", num: true, html: (p) => signed(p.profit) }, { label: "Margin", num: true, get: (p) => pct(p.margin) }, { label: "Verdict", k: "verdict" }], ps)}
          ${fc ? `<h3>Sales forecast (estimate)</h3>${table([{ label: "Month", get: (x) => monthLabel(x.k) }, { label: "Revenue", num: true, get: (x) => `${money(x.lo, 0)} – ${money(x.hi, 0)}` }, { label: "Net profit", num: true, get: (x) => `${money(x.netLo, 0)} – ${money(x.netHi, 0)}` }], fc.months)}` : ""}` : ""}
        ${NOTAFF}</article>`;
    bindRange(main, () => reportView(main));
    $("[data-p]", main).onclick = () => window.print();
    if (!adv) return;
    $("[data-c]", main).onclick = () => download("selleriq-monthly-pnl.csv", toCSV(m, [{ k: "k", label: "Month" }, { k: "orders", label: "Orders" }, ...["rev", "etsy", "ads", "cost", "post", "oh", "exp", "net"].map((k) => ({ label: { rev: "Revenue", etsy: "Etsy fees", ads: "Advertising", cost: "Product costs", post: "Postage", oh: "Overheads", exp: "Other expenses", net: "Net profit" }[k], get: (x) => x[k].toFixed(2) })), { label: "Fees source", get: (x) => x.actual ? "Etsy statement" : "Estimated" }]), "text/csv");
    $("[data-ai]", main).onclick = async (e) => { e.target.disabled = true; await streamInto($("[data-sum]", main), { title: "Summary", source: "Reports", effort: "medium", demoText: DEMO_SUMMARY, prompt: `Write a short summary for this Etsy shop's profit report (${RANGE_LABEL[range]}): 4-6 bullets on what happened to profit and why, then "Next steps" with 3 specific actions. Under 220 words.\n\n${dataSummary()}` }); };
  }

  // ---------- inventory ----------
  function inventoryView(main) {
    if (!data.products.length) return noData(main);
    const all = compute(), end = all.lines.reduce((m, l) => (l.date > m ? l.date : m), todayISO()), from = addDays(end, -59);
    const sold60 = groupBy(all.lines.filter((l) => l.date >= from), (l) => key(l.product));
    let rows = data.products.filter((p) => !p.digital).map((p) => {
      const tracked = p.stock !== "" && p.stock != null, stock = num(p.stock), daily = sum(sold60[key(p.name)] || [], (l) => l.units) / 60;
      const reorderAt = p.reorderAt === "" || p.reorderAt == null ? null : num(p.reorderAt), left = daily > 0 ? stock / daily : Infinity;
      const status = !tracked ? "Not tracked" : stock <= 0 ? "Out of stock" : (reorderAt != null && stock <= reorderAt) || left < 14 ? "Low stock" : daily === 0 ? "Not selling" : "OK";
      return { p, name: p.name, tracked, stock, daily, left, reorderAt, value: tracked ? stock * (num(p.materials) + num(p.packaging)) : 0, status };
    });
    const order = { "Out of stock": 0, "Low stock": 1, "Not selling": 2, OK: 3, "Not tracked": 4 };
    rows.sort((a, b) => order[a.status] - order[b.status] || a.left - b.left);
    const lim = productLimit(), hidden = Math.max(0, rows.length - lim); if (hidden) rows = rows.slice(0, lim);
    const TONE = { "Out of stock": "bad", "Low stock": "warn", "Not selling": "warn", OK: "good", "Not tracked": "" };
    main.innerHTML = `<div class="page-h"><div><h1>Inventory</h1><p class="muted">Stock on hand, how fast it sells (last 60 days) and what to remake or reorder. Click a product to update its stock. Digital downloads are left out.</p></div>
      <div class="actions"><button class="btn" data-pimp>Import stock & costs</button></div></div>
      <div class="kpis">${kpi("Out of stock", rows.filter((r) => r.status === "Out of stock").length, "", "bad")}${kpi("Low stock", rows.filter((r) => r.status === "Low stock").length, "", "warn")}${kpi("Stock value at cost", money(sum(rows, (r) => r.value)), "materials + packaging")}${kpi("Not tracked", rows.filter((r) => !r.tracked).length, "add stock to track")}</div>
      ${table([{ label: "Product", k: "name" }, { label: "In stock", num: true, get: (r) => r.tracked ? r.stock : "–" }, { label: "Low-stock level", num: true, get: (r) => r.reorderAt ?? "–" }, { label: "Sells / week", num: true, get: (r) => (r.daily * 7).toFixed(1) },
        { label: "Weeks left", num: true, get: (r) => !r.tracked ? "–" : isFinite(r.left) ? (r.left / 7).toFixed(1) : "∞" }, { label: "Runs out", get: (r) => r.tracked && r.stock > 0 && isFinite(r.left) ? fmtDate(addDays(todayISO(), Math.floor(r.left))) : "–" },
        { label: "Make / reorder", num: true, html: (r) => r.tracked && r.daily > 0 ? `<b>${Math.max(0, Math.ceil(r.daily * 42 - r.stock))}</b>` : "–" }, { label: "Status", html: (r) => badge(r.status, TONE[r.status]) }],
        rows, { empty: "No physical products yet.", rowAttr: (r) => `data-p="${esc(r.name)}" class="click"` })}
      ${hidden ? `<div class="msg">Showing ${lim} products. ${hidden} more on the <a href="#/settings">Professional plan</a>.</div>` : ""}
      <p class="muted small">“Make / reorder” covers about 6 weeks of sales at the current speed. Low stock = at or below your low-stock level, or under 2 weeks left.</p>`;
    $$("[data-p]", main).forEach((tr) => tr.onclick = () => editProduct(tr.dataset.p, () => inventoryView(main)));
    $("[data-pimp]", main).onclick = importProducts;
  }

  // ---------- forecast ----------
  function forecastView(main) {
    if (!data.orders.length) return noData(main);
    if (!proTier()) { main.innerHTML = upgradeWall("Sales forecasting"); return; }
    const fc = forecast();
    if (!fc) { main.innerHTML = `<div class="page-h"><div><h1>Sales forecast</h1></div></div><div class="msg">Forecasts need at least 3 full months of orders. Upload more history from Etsy.</div>`; return; }
    const labels = [...fc.history.map((x) => monthLabel(x.k)), ...fc.months.map((x) => monthLabel(x.k) + "*")];
    const n = fc.history.length;
    main.innerHTML = `<div class="page-h"><div><h1>Sales forecast</h1><p class="muted">An estimate of the next three months from your recent sales${fc.seasonal ? ", adjusted for the seasonal pattern in last year's months" : ""}. The range shows how much your months usually vary (±${pct(fc.spread)}).</p></div></div>
      <div class="kpis">${fc.months.map((x) => kpi(monthLabel(x.k) + " (est.)", `${money(x.lo, 0)}–${money(x.hi, 0)}`, `net profit ${money(x.netLo, 0)} to ${money(x.netHi, 0)}`)).join("")}</div>
      ${card("Last 6 months and the next 3 (estimated*)", barChart(labels, [{ name: "Revenue (actual)", values: [...fc.history.map((x) => x.rev), 0, 0, 0], color: COL.rev }, { name: "Revenue (forecast)", values: [...Array(n).fill(0), ...fc.months.map((x) => x.rev)], color: "#93c5fd" }, { name: "Net profit", values: [...fc.history.map((x) => x.net), ...fc.months.map((x) => x.net)], color: COL.profit }]))}
      ${card("How it's worked out", `<ul><li>Starting point: your average revenue over the last 3 full months.</li>${fc.seasonal ? "<li>Seasons: each month is scaled by how that month did last year compared with your yearly average.</li>" : "<li>Seasons: not used yet. After 12 full months SellerIQ adjusts for busy and quiet months.</li>"}
        <li>Profit: you've kept ${pct(fc.cm)} of revenue after fees, ads and product costs lately; overheads and other expenses are then taken off.</li><li>Real sales depend on demand, Etsy search and your listings, so plan with the range, not the middle number.</li></ul>`)}
      ${fc.months[0].sofar != null ? `<p class="muted">${monthLabel(fc.months[0].k)} so far: ${money(fc.months[0].sofar)}.</p>` : ""}`;
  }

  // ---------- expenses ----------
  function expensesView(main) {
    listView(main, "expenses", { title: "Expenses", intro: "Business costs that aren't per item: equipment, photography, software, market fees and so on. Don't add materials or packaging you've already entered per product, or they'll be counted twice.",
      extraActions: `<button class="btn" data-eimp>Import CSV</button>`, sortBy: (a, b) => (a.date < b.date ? 1 : -1) });
    const s = data.orders.length ? summary(range) : null;
    if (s && s.expenses) $(".page-h", main).insertAdjacentHTML("afterend", `<p class="muted">${RANGE_LABEL[range]}: ${money(s.expenses)} of expenses, plus ${money(overheadsPerMonth())} a month of <a href="#/goals">overheads</a>.</p>`);
    $("[data-eimp]", main).onclick = () => importWizard({
      title: "Import expenses", intro: "One row per expense: date, amount, and optionally category and description.",
      fields: [{ k: "date", label: "Date", required: true, guess: /date/i }, { k: "amount", label: "Amount", required: true, guess: /(amount|total|cost|debit)/i }, { k: "category", label: "Category", guess: /(category|type)/i }, { k: "description", label: "Description", guess: /(desc|detail|memo|note|item|payee)/i }],
      onDone(rows) {
        let n = 0;
        for (const r of rows) { const date = parseDate(r.date), amount = Math.abs(num(r.amount)); if (!date || !amount) continue; data.expenses.push({ id: uid(), date, amount, category: r.category || "Other", description: r.description || "" }); n++; }
        save(); toast(`Imported ${n} expenses.`); route();
      },
    });
  }

  // ---------- AI Business Advisor ----------
  const QUESTIONS = ["Why did my profit change last month?", "Which products should I promote?", "What should I price my products at?", "How much do I need to sell to make my income target each month?", "Which products have the highest profit margins?", "What are my biggest expenses?", "What is my expected profit next month?", "Are my Etsy Ads worth it?"];
  function advisorView(main, preset) {
    if (!proTier()) { main.innerHTML = upgradeWall("The AI Business Advisor"); return; }
    if (!data.orders.length) return noData(main);
    main.innerHTML = `<div class="page-h"><div><h1>✨ AI Business Advisor</h1><p class="muted">Ask anything about your shop. Answers use only your own numbers and say clearly when something is an estimate. Uses Claude with your own Anthropic key (Settings → AI).</p></div></div>
      ${!aiKey() && !DEMO ? `<div class="msg">Add your Anthropic API key in <a href="#/settings">Settings</a> first (you pay Anthropic directly, usually a few cents per answer).</div>` : ""}
      <div class="pill-tabs" data-qs>${QUESTIONS.map((q) => `<button type="button">${esc(q)}</button>`).join("")}</div>
      <form class="card" data-f><label class="field wide"><span>Your question</span><textarea name="q" rows="3" placeholder="Why did my profits decrease this month?">${esc(preset || "")}</textarea></label>
        <div class="actions"><button class="btn primary">Ask the advisor</button></div></form><div data-out></div>`;
    const f = $("[data-f]", main);
    $$("[data-qs] button", main).forEach((b) => b.onclick = () => { f.q.value = b.textContent; f.requestSubmit(); });
    f.onsubmit = async (e) => {
      e.preventDefault(); const q = f.q.value.trim(); if (!q) return toast("Type a question first.");
      await streamInto($("[data-out]", main), { title: q.slice(0, 80), source: "AI Business Advisor", effort: "medium", demoText: demoAnswer(q),
        prompt: `Answer this question from an Etsy seller using only the data below. Lead with a direct answer in 1-2 sentences, then the numbers behind it (cite them), then "Recommendation" with 1-3 specific actions. If the question is about why something changed, compare the two months given and name the biggest drivers in order, with their % changes. Label anything forecast or assumed as an estimate. If the data can't answer it, say what's missing.\n\nQuestion: ${q}\n\n${dataSummary()}` });
    };
    if (preset) f.requestSubmit();
  }
  function demoAnswer(q) {
    if (/why|change|decrease|drop/i.test(q)) {
      const c = monthCompare(); if (!c) return DEMO_INSIGHTS;
      const { A, B, a, b } = c, ch = (x, y) => (y ? ((x - y) / Math.abs(y) * 100).toFixed(0) + "%" : "n/a");
      return `**In ${monthLabel(a)} your revenue was ${money(A.revenue, 0)} (${ch(A.revenue, B.revenue)} vs ${monthLabel(b)}) and net profit was ${money(A.net, 0)} (${ch(A.net, B.net)}).**\n\nWhat moved it:\n1. **Orders:** ${A.orders} vs ${B.orders} (${ch(A.orders, B.orders)}).\n2. **Average order value:** ${money(A.aov)} vs ${money(B.aov)} (${ch(A.aov, B.aov)}).\n3. **Etsy Ads:** ${money(A.etsyAds, 0)} vs ${money(B.etsyAds, 0)} (${ch(A.etsyAds, B.etsyAds)}).\n4. **Product costs per item:** ${money(A.costPerUnit)} vs ${money(B.costPerUnit)} (${ch(A.costPerUnit, B.costPerUnit)}).\n\n**Recommendation:** check whether the extra ad spend brought in enough sales to pay for itself (Advertising page), and reprice your lowest-margin products. *(Demo answer built from the demo numbers. With your own key, Claude writes a fuller answer.)*`;
    }
    return DEMO_INSIGHTS;
  }
  // Last full month vs the month before, for "why did profit change" questions.
  function monthCompare(all = compute()) {
    const end = all.lines.reduce((m, l) => (l.date > m ? l.date : m), ""); if (!end) return null;
    const a = prevMonth(monthKey(end)), b = prevMonth(a);
    return { a, b, A: periodStats(all, a + "-01", monthEnd(a), 1), B: periodStats(all, b + "-01", monthEnd(b), 1), end };
  }

  // ---------- data: orders & statements ----------
  function dataView(main) {
    const months = Object.keys(data.feeStatements || {}).sort().reverse();
    main.innerHTML = `<div class="page-h"><div><h1>Your Etsy data</h1><p class="muted">${data.orders.length.toLocaleString()} order lines${data.orders.length ? ` from ${fmtDate(data.orders.reduce((m, o) => o.date < m ? o.date : m, "9999"))} to ${fmtDate(data.orders.reduce((m, o) => o.date > m ? o.date : m, ""))}` : ""}. Everything stays on this device.</p></div></div>
      <div class="grid g2">
        ${card("1. Orders (required)", `<p>Etsy: <b>Shop Manager → Settings → Options → Download Data → Orders</b>, CSV type <b>Order Items</b>. Upload as many files as you like: lines you already have are skipped.</p>
          <p class="muted small">Etsy writes dates month-first (11/28/26). If yours are day-first, change “Dates in your files” in Settings.</p>
          <div class="actions"><button class="btn primary" data-imp>Upload Order Items CSV</button>${data.orders.length && !DEMO ? `<button class="btn danger" data-clear>Clear orders</button>` : ""}</div>`)}
        ${card("2. Monthly statements (Professional, optional)", `<p>Replaces estimated fees with the <b>actual</b> Etsy fees and Etsy Ads you were charged. Etsy: <b>Shop Manager → Finances → Monthly statements</b>, pick a month, <b>Download CSV</b>. Upload one month at a time; uploading a month again replaces it.</p>
          <div class="actions"><button class="btn primary" data-st>Upload statement CSV</button></div>
          ${months.length ? table([{ label: "Month", get: (mk) => monthLabel(mk) }, { label: "Etsy fees", num: true, get: (mk) => money(sum(FEE_KEYS, ([k]) => data.feeStatements[mk][k])) }, { label: "Offsite Ads", num: true, get: (mk) => money(num(data.feeStatements[mk].offsite)) }, { label: "Etsy Ads", num: true, get: (mk) => money(num(data.feeStatements[mk].ads)) }], months) : ""}`)}
      </div>
      <h3>Latest order lines</h3><p class="muted small">Click a line to fix it, or to mark that it came from Offsite Ads.</p>
      ${table([{ label: "Date", get: (o) => fmtDate(o.date) }, { label: "Order", k: "orderId" }, { label: "Product", k: "product" }, { label: "Qty", num: true, k: "qty" }, { label: "Price", num: true, get: (o) => money(num(o.price)) }, { label: "Discount", num: true, get: (o) => num(o.discount) ? money(num(o.discount)) : "" }, { label: "Shipping", num: true, get: (o) => num(o.shipping) ? money(num(o.shipping)) : "" }, { label: "Offsite Ads", html: (o) => o.offsite ? badge("yes", "warn") : "" }],
        [...data.orders].sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, 150), { empty: "No orders yet.", rowAttr: (o) => `data-o="${o.id}" class="click"` })}`;
    $("[data-imp]", main).onclick = importOrders;
    $("[data-st]", main).onclick = () => proTier() ? importStatement() : modal(upgradeWall("Importing Etsy statements"));
    $("[data-clear]", main)?.addEventListener("click", async () => { if (await confirmBox("Delete all order lines? Products, costs and ad spend are kept.")) { data.orders = []; save(); dataView(main); } });
    $$("[data-o]", main).forEach((tr) => tr.onclick = () => editRecord("orders", tr.dataset.o, () => dataView(main)));
  }
  function importOrders() {
    importWizard({
      title: "Upload Etsy orders", intro: "Use Etsy's “Order Items” CSV (one row per item sold). Columns are matched automatically; check them, then import.",
      fields: [
        { k: "date", label: "Sale date", required: true, guess: /^(sale date|date paid|order date|date)$/i }, { k: "orderId", label: "Order ID", guess: /^order ?(id|number)$/i },
        { k: "product", label: "Item name", required: true, guess: /^(item name|title|product( name)?|listing)$/i }, { k: "sku", label: "SKU", guess: /^sku$/i },
        { k: "qty", label: "Quantity", required: true, guess: /^(quantity|qty)$/i }, { k: "price", label: "Price (per item)", required: true, guess: /^(price|item price|unit price)$/i },
        { k: "discount", label: "Discount amount", guess: /^discount amount$/i }, { k: "shipping", label: "Order shipping", guess: /^(order shipping|shipping)$/i },
        { k: "shipDisc", label: "Shipping discount", guess: /^shipping discount$/i }, { k: "tax", label: "Order sales tax", guess: /^(order sales tax|sales tax)$/i },
      ],
      onDone(rows) {
        const have = new Set(data.orders.map((o) => [o.orderId, key(o.product), o.date, o.price].join("|")));
        const seenOrder = new Set(data.orders.map((o) => o.orderId).filter(Boolean));
        const fileOrders = new Set();
        let added = 0, skipped = 0, bad = 0;
        for (const r of rows) {
          const date = parseDate(r.date), product = String(r.product || "").trim();
          if (!date || !product) { bad++; continue; }
          const k = [r.orderId || "", key(product), date, num(r.price)].join("|");
          if (r.orderId && have.has(k)) { skipped++; continue; }
          have.add(k);
          // Shipping and sales tax are order-level in Etsy's file and repeat on every item row: count them once.
          const firstLine = !r.orderId || (!fileOrders.has(r.orderId) && !seenOrder.has(r.orderId));
          if (r.orderId) fileOrders.add(r.orderId);
          data.orders.push({ id: uid(), orderId: r.orderId || "", date, product, sku: r.sku || "", qty: num(r.qty) || 1, price: num(r.price), discount: num(r.discount),
            shipping: firstLine ? Math.max(0, num(r.shipping) - num(r.shipDisc)) : 0, tax: firstLine ? num(r.tax) : 0, offsite: false });
          added++;
        }
        const known = new Set(data.products.map((p) => key(p.name)));
        for (const o of data.orders) if (!known.has(key(o.product))) { known.add(key(o.product)); data.products.push({ id: uid(), name: o.product, sku: o.sku, materials: "", packaging: "", labourMins: "", postage: "", digital: false }); }
        save();
        toast(`Imported ${added} lines${skipped ? `, skipped ${skipped} already here` : ""}${bad ? `, ${bad} rows without a date or item` : ""}. Now add your product costs.`);
        go("#/products");
      },
    });
  }
  function importProducts() {
    importWizard({
      title: "Import product costs", intro: "One row per product: name and any of SKU, materials, packaging, time (minutes) and postage. Products are matched by name.",
      fields: [{ k: "name", label: "Product name", required: true, guess: /(product|title|name|item)/i }, { k: "sku", label: "SKU", guess: /sku/i }, { k: "materials", label: "Materials per item", guess: /(material|cost|cogs)/i },
        { k: "packaging", label: "Packaging per item", guess: /packag/i }, { k: "labourMins", label: "Time per item (minutes)", guess: /(time|minute|labou?r)/i }, { k: "postage", label: "Postage per item", guess: /(postage|shipping cost)/i }],
      onDone(rows) {
        let up = 0, add = 0;
        for (const r of rows) {
          if (!r.name) continue;
          let p = data.products.find((x) => key(x.name) === key(r.name));
          if (!p) { p = { id: uid(), name: r.name.trim(), digital: false }; data.products.push(p); add++; } else up++;
          if (r.sku) p.sku = r.sku;
          for (const k of ["materials", "packaging", "labourMins", "postage"]) if (String(r[k] ?? "").trim() !== "") p[k] = num(r[k]);
        }
        save(); toast(`Updated ${up}, added ${add} products.`); route();
      },
    });
  }
  // Etsy monthly statement CSV: Date, Type, Title, Info, Currency, Amount, Fees & Taxes, Net.
  function statementCat(type, title) {
    const ty = key(type), t = key(title);
    if (ty === "marketing" || /etsy ads|promoted listing/.test(t)) return "ads";
    if (/offsite/.test(t)) return "offsite";
    if (/listing fee|renew/.test(t)) return "listing";
    if (/transaction fee/.test(t)) return "transaction";
    if (/processing fee/.test(t)) return "processing";
    if (/regulatory/.test(t)) return "regulatory";
    if ((ty === "vat" || ty === "tax" || /\b(gst|vat)\b/.test(t)) && /(fee|seller|etsy)/.test(t)) return "taxOnFees";
    if (ty === "fee" || /\bfee\b/.test(t)) return "other";
    return null;
  }
  function importStatement() {
    importWizard({
      title: "Upload an Etsy monthly statement", intro: "Etsy → Finances → Monthly statements → Download CSV. Fees, Offsite Ads and Etsy Ads are read from it; sales come from your order file.",
      fields: [{ k: "date", label: "Date", required: true, guess: /^date$/i }, { k: "type", label: "Type", required: true, guess: /^type$/i }, { k: "title", label: "Title", required: true, guess: /^title$/i },
        { k: "info", label: "Info", guess: /^info$/i }, { k: "amount", label: "Amount", guess: /^amount$/i }, { k: "fees", label: "Fees & Taxes", guess: /fees/i }, { k: "net", label: "Net", guess: /^net$/i }],
      onDone(rows) {
        const tot = {}, offsiteOrders = new Set(); let used = 0;
        const val = (r) => { for (const c of [r.net, r.fees, r.amount]) { const s = String(c ?? "").trim(); if (s && s !== "--" && num(s)) return num(s); } return 0; };
        for (const r of rows) {
          const cat = statementCat(r.type, r.title), date = parseDate(r.date);
          if (!cat || !date) continue;
          const mk = monthKey(date), v = -val(r); // fees are negative on the statement; credits are positive
          (tot[mk] ||= {})[cat] = (tot[mk][cat] || 0) + v; used++;
          const m = cat === "offsite" && String(r.info || r.title).match(/order\s*#?\s*(\d{6,})/i); if (m) offsiteOrders.add(m[1]);
        }
        const months = Object.keys(tot);
        if (!months.length) return toast("No Etsy fee rows were found. Check that this is a monthly statement CSV.");
        data.feeStatements ||= {};
        for (const mk of months) {
          data.feeStatements[mk] = Object.fromEntries([...FEE_KEYS.map(([k]) => k), "offsite", "ads"].map((k) => [k, Math.round((tot[mk][k] || 0) * 100) / 100]));
          data.ads = (data.ads || []).filter((a) => !(a.source === "statement" && a.month === mk));
          if (tot[mk].ads) data.ads.push({ id: uid(), month: mk, spend: Math.round(tot[mk].ads * 100) / 100, adRevenue: 0, product: "", notes: "From Etsy statement", source: "statement" });
        }
        let flagged = 0;
        for (const o of data.orders) if (!o.offsite && [...offsiteOrders].some((id) => String(o.orderId).includes(id))) { o.offsite = true; flagged++; }
        save(); toast(`Read ${used} fee rows for ${months.map(monthLabel).join(", ")}${flagged ? `; ${flagged} order lines marked as Offsite Ads` : ""}.`); route();
      },
    });
  }

  // ---------- Etsy fee settings ----------
  function feesView(main) {
    const s = S();
    const fields = [
      { k: "txPct", label: "Transaction fee %", type: "number", hint: "On item price + shipping" }, { k: "procPct", label: "Payment processing %", type: "number" },
      { k: "procFixed", label: "Payment processing fixed fee", type: "money", hint: "Per order" }, { k: "listingFee", label: "Listing / renewal fee", type: "money", hint: "Per item sold (auto-renewal), in your currency" },
      { k: "offsitePct", label: "Offsite Ads fee %", type: "number", hint: "15%, or 12% for shops over US$10k a year" }, { k: "offsiteCap", label: "Offsite Ads cap per order", type: "money", hint: "About US$100 in your currency" },
      { k: "regPct", label: "Regulatory operating fee %", type: "number", hint: "Some countries only (e.g. UK, France, Italy, Spain, Canada)" }, { k: "convPct", label: "Currency conversion %", type: "number", hint: "Usually 2.5% if your listing currency differs from your bank's" },
      { k: "feeTaxPct", label: "GST / VAT charged on fees %", type: "number", hint: "e.g. 10% GST for Australian sellers" },
      { k: "postagePerOrder", label: "Postage you pay per order", type: "money", hint: "Used when a product has no postage of its own" },
      { k: "hourlyRate", label: "Your hourly rate", type: "money" }, { k: "includeLabour", label: "Count my time as a cost", type: "checkbox" },
    ];
    const ex = saleBreakdown({ price: 30, ship: 0 });
    main.innerHTML = `<div class="page-h"><div><h1>Etsy fees</h1><p class="muted">SellerIQ estimates fees from these numbers until you import your Etsy statements (Professional plan), which give the exact amounts.</p></div></div>
      <div class="msg">Etsy changes its fees from time to time and they differ by country. Check the current numbers in <a href="https://www.etsy.com/legal/fees/" target="_blank" rel="noopener">Etsy's Fees & Payments Policy</a> and edit anything that has changed.</div>
      <section class="card"><div class="card-h"><h3>Start from a country</h3></div><div class="row">
        <select data-c>${Object.entries(PRESETS).map(([k, p]) => `<option value="${k}" ${s.country === k ? "selected" : ""}>${esc(p.label)}</option>`).join("")}</select><button class="btn" data-ap>Apply preset</button></div>
        <p class="muted small">Sets the currency, payment processing, listing fee, regulatory fee, GST/VAT on fees and the Offsite Ads cap.</p></section>
      <form class="card" data-f><div class="card-h"><h3>Fee settings (${esc(s.currency)})</h3></div><div class="grid2">${fields.map((f) => fieldInput(f, s[f.k])).join("")}</div>
        <div class="actions"><button class="btn primary">Save</button></div></form>
      ${card(`Example: a ${money(30)} item with free shipping`, `<div class="table-wrap"><table><tbody>${FEE_KEYS.map(([k, l]) => ex.fp[k] ? `<tr><td>${esc(l)}</td><td class="num">${money(ex.fp[k])}</td></tr>` : "").join("")}
        <tr><td><b>Etsy keeps</b></td><td class="num"><b>${money(ex.etsy)}</b> (${pct(ex.etsy / 30)})</td></tr><tr><td>If it came from Offsite Ads, add</td><td class="num">${money(orderFees(30, 1, 0, true).offsite)}</td></tr></tbody></table></div>`)}${NOTAFF}`;
    $("[data-ap]", main).onclick = () => { const k = $("[data-c]", main).value, p = PRESETS[k]; const { label, ...vals } = p; Object.assign(s, vals, { country: k }); save(); toast(`${label} preset applied ✅`); renderShell(); go("#/fees"); };
    $("[data-f]", main).onsubmit = (e) => { e.preventDefault(); Object.assign(s, readForm(e.target, fields)); save(); toast("Fee settings saved ✅"); feesView(main); };
  }

  // ---------- AI ----------
  function dataSummary() {
    if (!data.orders.length) return "No order data uploaded yet.";
    const all = compute(), a = summary(90, all), y = summary(365, all), m = monthly(all), ps = productStats(90, all);
    const st = S();
    return `Etsy shop: ${st.shopName || "(unnamed)"}. Sells: ${st.what || "(not given)"}. Buyers: ${st.audience || "(not given)"}. Currency ${st.currency}. Fee basis: ${a.actualMonths ? `${a.actualMonths} of ${a.monthCount} recent months use actual fees from Etsy statements` : "estimated from fee settings"} (transaction ${st.txPct}%, processing ${st.procPct}% + ${money(num(st.procFixed))}, listing ${money(num(st.listingFee))}, GST/VAT on fees ${st.feeTaxPct}%). Seller's time counted at ${money(num(st.hourlyRate))}/h: ${st.includeLabour ? "yes" : "no"}.
Last 90 days: revenue ${money(a.revenue)}, Etsy fees ${money(a.etsy)}, Etsy Ads ${money(a.etsyAds)} (ad revenue reported ${money(a.adRevenue)}), Offsite Ads fees ${money(a.offsite)} on ${a.offsiteOrders} orders, product costs ${money(a.cost)}, postage ${money(a.postage)}, overheads ${money(a.overheads)}, net profit ${money(a.net)} (${pct(a.margin)}), ${a.orders} orders, profit per order ${money(a.ppo)}.
Last 12 months: revenue ${money(y.revenue)}, net profit ${money(y.net)} (${pct(y.margin)}), ${y.orders} orders.
Monthly net profit (oldest→newest): ${m.map((x) => `${x.k} rev ${money(x.rev, 0)} net ${money(x.net, 0)}`).join("; ")}.
Monthly income target: ${num(st.targetIncome) ? money(num(st.targetIncome), 0) : "not set"}. Overheads ${money(overheadsPerMonth())}/month: ${(data.overheads || []).map((h) => h.name).join(", ") || "none"}. Other expenses last 90 days: ${Object.entries(a.expByCat).map(([c, l]) => `${c} ${money(sum(l, (e) => e.amount), 0)}`).join(", ") || "none"}.
${(() => { const c = monthCompare(all); if (!c) return ""; const f = (p) => `revenue ${money(p.revenue, 0)}, orders ${p.orders}, avg order value ${money(p.aov)}, Etsy fees ${money(p.etsy, 0)}, Etsy Ads ${money(p.etsyAds, 0)}, Offsite Ads ${money(p.offsite, 0)}, product costs ${money(p.cost, 0)} (${money(p.costPerUnit)} per item), postage ${money(p.postage, 0)}, other expenses ${money(p.expenses, 0)}, overheads ${money(p.overheads, 0)}, net profit ${money(p.net, 0)} (${pct(p.margin)})`;
    return `Month comparison. ${c.a} (last full month): ${f(c.A)}.\n${c.b} (month before): ${f(c.B)}.\nData runs to ${c.end}; the current month is incomplete.`; })()}
${(() => { const fc = forecast(all); return fc ? `Sales forecast (ESTIMATE, ±${pct(fc.spread)}${fc.seasonal ? ", seasonally adjusted" : ""}): ${fc.months.map((x) => `${x.k} revenue ${money(x.lo, 0)}–${money(x.hi, 0)}, net profit ${money(x.netLo, 0)}–${money(x.netHi, 0)}`).join("; ")}.` : "Sales forecast: not enough history (needs 3 full months)."; })()}
Stock: ${data.products.filter((p) => !p.digital && p.stock !== "" && p.stock != null).map((p) => `${p.name} ${num(p.stock)}`).join(", ") || "not tracked"}.
Products, last 90 days (units, revenue, Etsy fees, ads, costs, net profit, margin, profit per sale, break-even price, verdict):
${ps.slice(0, 25).map((p) => `- ${p.name}${p.digital ? " (digital)" : ""}: ${p.units} sold, ${money(p.rev, 0)}, fees ${money(p.etsy, 0)}, ads ${money(p.ads, 0)}, costs ${p.hasCost ? money(p.costs, 0) : "unknown"}, profit ${money(p.profit, 0)}, ${pct(p.margin)}, ${money(p.ppu)}/sale, break-even ${p.breakEven == null ? "?" : money(p.breakEven)}, price ${money(p.price)}, ${p.verdict}`).join("\n")}`;
  }
  const DEMO_INSIGHTS = `## The short version\nYou're profitable overall, but **two custom products are losing money** once your time is counted, and they take the most hours.\n\n## Fix this week\n1. **Custom Pet Portrait Hoop:** each sale loses money at ${"$"}65 because it takes 3 hours. Its break-even price is about ${"$"}105. Raise it to ${"$"}115–125, or offer a smaller 4in version.\n2. **Custom Name Hoop:** thin margin. A ${"$"}10 price rise would roughly double its profit per sale.\n3. **Etsy Ads:** check the return on the Advertising page against your break-even return before raising the budget.\n\n## Invest here\n- **PDF patterns** keep most of the price after fees, with no postage or materials. Add 3–5 new patterns and a bundle.\n- **Beginner Embroidery Kit:** healthy margin and steady sales. Good candidate for Etsy Ads.\n\n## Your income goal\nAt today's profit per order you'd need more orders each month. Fixing the two custom hoops gets you there faster than selling more of them.`;
  const DEMO_SUMMARY = `- Revenue rose into the November–December peak.\n- Etsy fees took about 13% of revenue; ads a further few percent.\n- Custom hoops lose money once your time is counted.\n\n**Next steps**\n1. Reprice the pet portrait hoop above its break-even price.\n2. Add new PDF patterns (highest margin).\n3. Keep Etsy Ads only on listings that clear the break-even return.`;
  const aiTools = [
    { id: "insights", icon: "💡", name: "AI profit advice", desc: "Which products to fix, drop or invest in, and how to hit your income goal.", effort: "medium", button: "Analyse my shop",
      fields: [{ k: "focus", label: "Anything to focus on? (optional)", type: "textarea", rows: 2, placeholder: "e.g. Should I keep running Etsy Ads? How do I reach $3,000 a month?" }],
      prompt: (v) => `Analyse my Etsy shop's profitability and give prioritised advice with these headings: "The short version", "Fix this week" (numbered, naming products and numbers), "Invest here", "Your income goal". Use the profit after fees, ads and costs, not revenue. Be specific to the data.${v.focus ? `\nMy focus: ${v.focus}` : ""}\n\n${dataSummary()}`, demo: DEMO_INSIGHTS },
    { id: "ask", icon: "💬", name: "Ask your numbers", desc: "Ask anything about your fees, profit, ads or products.", effort: "medium", button: "Ask", titleFrom: "q",
      fields: [{ k: "q", label: "Your question", type: "textarea", rows: 3, required: true, placeholder: "How much did Etsy take from me last quarter, and where?" }],
      prompt: (v) => `Answer my question using my Etsy shop data. If the data can't answer it, say what extra data would.\n\nQuestion: ${v.q}\n\n${dataSummary()}`, demo: DEMO_INSIGHTS },
    { id: "listing", icon: "✍️", name: "Etsy listing writer", desc: "Title (up to 140 characters), description and 13 tags (20 characters max each).", titleFrom: "product",
      fields: [{ k: "product", label: "Product", required: true, list: () => data.products.map((p) => p.name) }, { k: "details", label: "Details (materials, size, colours, personalisation, who it's for)", type: "textarea", rows: 3, required: true }],
      prompt: (v) => `Write an Etsy listing for "${v.product}". Give: a title of at most 140 characters that front-loads the main search phrase; a description that opens with 2 short sentences buyers see first, then bullet points (materials, size, personalisation, care, processing/shipping placeholder in [brackets]); and exactly 13 tags, each 20 characters or fewer, as a comma-separated list. Details: ${v.details}. Shop context: ${data.settings.what || ""}; buyers: ${data.settings.audience || ""}. Don't claim awards, certifications or reviews that aren't in the details.`,
      demo: `**Title:** Custom Pet Portrait Embroidery Hoop, Hand Embroidered Dog or Cat Portrait, Personalised Pet Memorial Gift\n\n**Description**\nYour pet, hand-stitched...\n\n**Tags:** pet portrait, custom pet hoop, dog embroidery, cat portrait, pet memorial gift, ...` },
    { id: "pricing", icon: "🏷️", name: "Pricing advisor", desc: "New prices for each product, with the reasoning and how to test them.", pro: true, effort: "medium", button: "Get pricing advice",
      fields: [{ k: "notes", label: "Anything to consider? (optional)", type: "textarea", rows: 2, placeholder: "Competitors charge around $50 for similar hoops" }],
      prompt: (v) => `Act as a pricing analyst for my Etsy shop. Produce a table: product, current price, break-even price, suggested price, expected profit per sale at the new price, and the reason. Then give a simple 4-week plan to test the changes and the numbers to watch. Never suggest a price below break-even.${v.notes ? "\nNotes: " + v.notes : ""}\n\n${dataSummary()}`, demo: DEMO_INSIGHTS },
    { id: "adsplan", icon: "📣", name: "Ads advisor", desc: "Whether Etsy Ads and Offsite Ads are worth it for you, listing by listing.", pro: true, effort: "medium", button: "Review my ads",
      fields: [{ k: "budget", label: "Monthly ads budget you're considering (optional)", type: "money" }],
      prompt: (v) => `Review my Etsy advertising. Work out my break-even return on ad spend from my margins, say whether Etsy Ads are paying for themselves, which products are worth advertising (high margin, proven sellers) and which aren't, and what Offsite Ads cost me per order.${v.budget ? ` I'm considering a budget of ${money(v.budget)} a month: is that sensible?` : ""} Finish with 3 concrete actions.\n\n${dataSummary()}`, demo: DEMO_INSIGHTS },
    { id: "goalplan", icon: "🎯", name: "Income goal plan", desc: "A 90-day plan to reach your monthly income target.", pro: true, effort: "medium", button: "Make my plan",
      fields: [{ k: "hours", label: "Hours a week you can put in", type: "number" }, { k: "ideas", label: "Ideas or constraints (optional)", type: "textarea", rows: 2 }],
      prompt: (v) => `Make a realistic 90-day plan for my Etsy shop to reach my monthly income target. Use my real profit per order and product margins. Month-by-month table (focus, products, pricing changes, new listings, ads, expected monthly profit as a range), then the 3 numbers to track weekly. Be honest if the target isn't realistic in 90 days.${v.hours ? ` I can work ${v.hours} hours a week.` : ""}${v.ideas ? "\nIdeas/constraints: " + v.ideas : ""}\n\n${dataSummary()}`, demo: DEMO_INSIGHTS },
  ];

  window.APP = {
    id: "siq", name: "SellerIQ – Profit Intelligence for Etsy Sellers", tagline: "Stop guessing. Start knowing your Etsy profits.", logo: "🧮",
    gumroad: { productId: "dpwMmGSBcJoxI7TUe68fDA==", buyUrl: "https://eksochanalytics.gumroad.com/l/selleriq" },
    proPitch: "Plans start at A$12 a month. Starter: unlimited order history and monthly reports. Professional: unlimited products, the AI Business Advisor, sales forecasts and actual fees from your Etsy statements. Business: up to 5 shops.",
    tiers: TIERS, graceDays: 10, upgradeWall: (f) => upgradeWall(f, /shop/i.test(f) ? "Business" : "Professional"), multiStore: true, storeLimit: () => planTier() === "business" ? 5 : 1, aiAllowed: proTier, planTable,
    free: { library: 10 },
    defaultSettings: { shopName: "", what: "", audience: "", dateOrder: "mdy", country: "AU", txPct: 6.5, ...(({ label, ...v }) => v)(PRESETS.AU), offsitePct: 15, convPct: 0, postagePerOrder: 0, hourlyRate: 25, includeLabour: true, targetIncome: 0 },
    extraData: () => ({ feeStatements: {} }),
    settingsTitle: "Your shop",
    settingsFields: [{ k: "shopName", label: "Shop name" }, { k: "what", label: "What you sell", wide: true }, { k: "audience", label: "Your buyers", wide: true },
      { k: "dateOrder", label: "Dates in your files", type: "select", options: [["mdy", "Month/Day/Year (Etsy default)"], ["dmy", "Day/Month/Year"]] }],
    nav: [{ id: "dashboard", label: "Dashboard", icon: "📊" }, { id: "products", label: "Products", icon: "🏷️" }, { id: "calculator", label: "Fee & price calculator", icon: "🧮" }, { id: "ads", label: "Advertising", icon: "📣" },
      { id: "inventory", label: "Inventory", icon: "📦" }, { id: "forecast", label: "Forecast", icon: "🔮" }, { id: "advisor", label: "AI advisor", icon: "🤖" }, { id: "reports", label: "Reports", icon: "📄" },
      { id: "goals", label: "Goals", icon: "🎯" }, { id: "expenses", label: "Expenses", icon: "🧾" }, { id: "data", label: "Etsy data", icon: "⬆️" }, { id: "fees", label: "Etsy fees", icon: "💸" }],
    collections: {
      orders: { label: "Order lines", single: "Order line", columns: [],
        fields: [{ k: "date", label: "Sale date", type: "date", required: true }, { k: "orderId", label: "Order ID" }, { k: "product", label: "Item name", required: true, wide: true, list: () => data.products.map((p) => p.name) },
          { k: "qty", label: "Quantity", type: "number" }, { k: "price", label: "Price per item", type: "money" }, { k: "discount", label: "Discount", type: "money" },
          { k: "shipping", label: "Shipping the buyer paid", type: "money", hint: "For the whole order: enter it on one line only" }, { k: "tax", label: "Sales tax the buyer paid", type: "money" },
          { k: "offsite", label: "This sale came from Etsy Offsite Ads", type: "checkbox" }] },
      products: { label: "Products", single: "Product", columns: [],
        fields: [{ k: "name", label: "Product name (as on Etsy)", required: true, wide: true }, { k: "sku", label: "SKU" }, { k: "materials", label: "Materials per item", type: "money" },
          { k: "packaging", label: "Packaging per item", type: "money" }, { k: "labourMins", label: "Your time per item (minutes)", type: "number" },
          { k: "postage", label: "Postage per item", type: "money", hint: "Blank = the per-order postage in Etsy fees settings" }, { k: "stock", label: "Stock on hand", type: "number", hint: "Blank = not tracked" },
          { k: "reorderAt", label: "Low-stock level", type: "number" }, { k: "digital", label: "Digital download (no materials or postage)", type: "checkbox" }] },
      expenses: { label: "Expenses", single: "Expense", columns: [{ label: "Date", get: (e) => fmtDate(e.date) }, { label: "Category", k: "category" }, { label: "Description", k: "description" }, { label: "Amount", num: true, get: (e) => money(num(e.amount)) }],
        fields: [{ k: "date", label: "Date", type: "date", required: true, default: "" }, { k: "amount", label: "Amount", type: "money", required: true }, { k: "category", label: "Category", list: EXP_CATS }, { k: "description", label: "Description", wide: true }] },
      ads: { label: "Ad spend", single: "Ad spend", columns: [],
        fields: [{ k: "month", label: "Month (YYYY-MM)", required: true, placeholder: "2026-11" }, { k: "spend", label: "Etsy Ads spend", type: "money", required: true },
          { k: "adRevenue", label: "Revenue from Etsy Ads (optional)", type: "money", hint: "Shown in Etsy → Marketing → Etsy Ads" }, { k: "product", label: "Only for this product (optional)", list: () => data.products.map((p) => p.name) }, { k: "notes", label: "Notes", wide: true }],
        onSave(r) { const m = String(r.month || "").trim().match(/^(\d{4})[-\/](\d{1,2})$/) || String(r.month || "").trim().match(/^(\d{1,2})[-\/](\d{4})$/)?.slice(0, 3).reverse(); r.month = m ? `${m[1]}-${String(m[2]).padStart(2, "0")}` : todayISO().slice(0, 7); r.source ||= "manual"; } },
      overheads: { label: "Monthly overheads", single: "Overhead", columns: [], fields: [{ k: "name", label: "What it is", required: true }, { k: "amount", label: "Cost per month", type: "money", required: true }] },
    },
    aiTools, demoData, demoFallback: DEMO_INSIGHTS,
    systemPrompt: () => `You are a profit analyst for an Etsy seller. You turn their sales, Etsy fees, advertising and product costs into clear decisions about pricing, products, ads and income goals. Profit always means after Etsy fees, ads and costs. Currency: ${data.settings.currency}. You are not affiliated with Etsy.`,
    init({ views: v }) {
      Object.assign(v, { dashboard, products: productsView, calculator, goals: goalsView, ads: adsView, inventory: inventoryView, forecast: forecastView, advisor: advisorView, expenses: expensesView, reports: reportView, data: dataView, fees: feesView });
    },
  };
})();
