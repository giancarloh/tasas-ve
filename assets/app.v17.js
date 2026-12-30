"use strict";
/* Tasas VE v16 — sin frameworks.
   USD/EUR BCV: DolarApi (republica la tasa oficial) con respaldo Crom Studio.
   COP: TRM oficial datos.gov.co con respaldo de mercado open.er-api.com.
   USDT P2P: CriptoYa (mediana entre mercados); respaldo aproximado
   Yadio (dólar paralelo), porque USDT Hoy no permite CORS.
   Oro spot XAU: gold-api.com; respaldo Yadio XAU/USD (goldprice.dev
   no envía CORS y se retiró). Peticiones simples sin cabeceras extra
   para no disparar preflight CORS. Cada tarjeta guarda su última respuesta
   válida y su origen (primaria o respaldo). */
const URLS = {
  usd: "https://ve.dolarapi.com/v1/dolares/oficial",
  eur: "https://ve.dolarapi.com/v1/euros/oficial",
  bcvBackup: "https://datos.cromstudio.com.ve/tasa",
  cop: "https://www.datos.gov.co/resource/32sa-8pi3.json?$limit=1&$order=vigenciadesde%20DESC",
  copBackup: "https://open.er-api.com/v6/latest/USD",
  usdt: "https://criptoya.com/api/usdt/ves/1",
  usdtBackup: "https://api.yadio.io/convert/1/USD/VES",
  xau: "https://api.gold-api.com/price/XAU",
  xauBackup: "https://api.yadio.io/convert/1/XAU/USD",
};
const CODES = ["usd", "eur", "usdt", "cop"];
const CACHE_KEY = "tasas-ve-v2";
const OLD_CACHE_KEY = "tasas-ve-v1";
const GRAMS_PER_OZ = 31.1034768;
let state = loadCache();
let errors = {}; // detalle técnico interno: nunca se muestra al usuario
let lastConversion = null;

const $ = (s) => document.querySelector(s);
const nf = (min, max) => new Intl.NumberFormat("es-VE", {
  minimumFractionDigits: min, maximumFractionDigits: max });
const fmtRate = (n) => nf(4, 4).format(n);
const fmtMoney = (n) => nf(2, 2).format(n);

/* ---------- preferencias: tema y tamaño de letra ---------- */
function applyPrefs() {
  const theme = document.documentElement.dataset.theme;
  const font = document.documentElement.dataset.font;
  document.querySelectorAll("[data-theme-btn]").forEach((b) =>
    b.setAttribute("aria-pressed", String(b.dataset.themeBtn === theme)));
  document.querySelectorAll("[data-font-btn]").forEach((b) =>
    b.setAttribute("aria-pressed", String(b.dataset.fontBtn === font)));
  const ts = document.querySelector(".theme-switch");
  if (ts) ts.dataset.active = theme === "dark" ? "1" : "0";
  const fs = document.querySelector(".font-switch");
  if (fs) fs.dataset.active = String(Math.max(0, ["s", "m", "l"].indexOf(font)));
  const meta = document.getElementById("theme-color");
  if (meta) meta.content = theme === "dark" ? "#23241f" : "#0b4f3a";
}
document.querySelectorAll("[data-theme-btn]").forEach((b) =>
  b.addEventListener("click", () => {
    document.documentElement.dataset.theme = b.dataset.themeBtn;
    try { localStorage.setItem("tasas-ve-theme", b.dataset.themeBtn); } catch {}
    applyPrefs();
  }));
document.querySelectorAll("[data-font-btn]").forEach((b) =>
  b.addEventListener("click", () => {
    document.documentElement.dataset.font = b.dataset.fontBtn;
    try { localStorage.setItem("tasas-ve-font", b.dataset.fontBtn); } catch {}
    applyPrefs();
  }));
applyPrefs();
$("#year").textContent = new Date().getFullYear();

/* ---------- utilidades UI / portapapeles ---------- */
let shareFeedbackTimer = null;
function announceShare(message) {
  const el = $("#share-feedback");
  if (!el) return;
  el.textContent = message;
  el.classList.add("is-visible");
  clearTimeout(shareFeedbackTimer);
  shareFeedbackTimer = setTimeout(() => {
    el.classList.remove("is-visible");
  }, 3000);
}

async function copyToClipboard(text) {
  let copied = false;
  try {
    await navigator.clipboard.writeText(text);
    copied = true;
  } catch {}
  if (!copied) {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    try { copied = document.execCommand("copy"); } catch {}
    ta.remove();
  }
  return copied;
}

/* ---------- caché por fuente ---------- */
function validRecord(r) {
  return r && Number.isFinite(r.value) && r.value > 0;
}
function loadCache() {
  const out = {};
  try {
    const raw = JSON.parse(localStorage.getItem(CACHE_KEY) || "{}");
    for (const k of CODES) if (validRecord(raw[k])) out[k] = raw[k];
    if (!Object.keys(out).length) { // migración desde la v1
      const old = JSON.parse(localStorage.getItem(OLD_CACHE_KEY) || "{}");
      for (const k of ["usd", "eur", "cop"]) {
        if (validRecord(old[k]))
          out[k] = { ...old[k], source: "primaria",
                     sourceName: k === "cop" ? "datos.gov.co (TRM)" : "DolarApi" };
      }
    }
  } catch {}
  return out;
}
function saveCache() {
  try { localStorage.setItem(CACHE_KEY, JSON.stringify(state)); } catch {}
}

/* ---------- fechas y red ---------- */
function parseDate(s) {
  if (!s) return null;
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d;
}
function fmtDate(s) {
  const d = parseDate(s);
  if (!d) return s || "sin fecha";
  return new Intl.DateTimeFormat("es-VE", {
    day: "numeric", month: "short", year: "numeric", timeZone: "UTC",
  }).format(d).replace(/\.\.$/, ".");
}
function fmtDateTime(s) {
  const d = parseDate(s);
  if (!d) return "";
  return new Intl.DateTimeFormat("es-VE", {
    day: "numeric", month: "short", hour: "numeric", minute: "2-digit",
  }).format(d);
}
async function fetchJson(url) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 12000);
  try {
    const res = await fetch(url, { signal: ctl.signal });
    if (!res.ok) throw new Error("HTTP " + res.status);
    return await res.json();
  } finally { clearTimeout(timer); }
}
function positive(raw, what) {
  const n = typeof raw === "string" ? Number(raw) : raw;
  if (!Number.isFinite(n) || n <= 0) throw new Error("valor no válido para " + what);
  return n;
}
function median(nums) {
  const a = nums.filter((n) => Number.isFinite(n) && n > 0).sort((x, y) => x - y);
  if (!a.length) return null;
  const mid = Math.floor(a.length / 2);
  return a.length % 2 ? a[mid] : (a[mid - 1] + a[mid]) / 2;
}
const nowIso = () => new Date().toISOString();
function errText(e) {
  return e && e.name === "AbortError" ? "tiempo de espera agotado"
    : String((e && e.message) || e);
}
function combined(primary, backup) {
  return new Error("primaria: " + errText(primary) + "; respaldo: " + errText(backup));
}

/* ---------- fuentes con respaldo ---------- */
async function fetchBcv(code) { // code: usd | eur
  try {
    const data = await fetchJson(URLS[code]);
    return { value: positive(data && data.promedio, code === "usd" ? "el dólar BCV" : "el euro BCV"),
             sourceDate: (data && data.fechaActualizacion) || null, until: null,
             source: "primaria", sourceName: "DolarApi", fetchedAt: nowIso() };
  } catch (primaryError) {
    const data = await fetchJson(URLS.bcvBackup).catch((e) => { throw combined(primaryError, e); });
    const key = code === "usd" ? "USD" : "EUR";
    return { value: positive(data && data.tasas && data.tasas[key], "el respaldo BCV"),
             sourceDate: (data && data.actualizado_el) || null,
             fechaValor: (data && data.fecha_valor) || null, until: null,
             source: "respaldo", sourceName: "Crom Studio (respaldo BCV)",
             fetchedAt: nowIso() };
  }
}
async function fetchCop() {
  try {
    const data = await fetchJson(URLS.cop);
    const first = Array.isArray(data) ? data[0] : null;
    if (!first) throw new Error("datos.gov.co no devolvió la TRM");
    return { value: positive(first.valor, "la TRM"),
             sourceDate: first.vigenciadesde || null,
             until: first.vigenciahasta || null,
             source: "primaria", sourceName: "datos.gov.co (TRM oficial)",
             fetchedAt: nowIso() };
  } catch (primaryError) {
    const data = await fetchJson(URLS.copBackup).catch((e) => { throw combined(primaryError, e); });
    return { value: positive(data && data.rates && data.rates.COP, "el respaldo COP"),
             sourceDate: (data && data.time_last_update_utc) || null, until: null,
             source: "respaldo",
             sourceName: "open.er-api.com (respaldo de mercado, no TRM oficial)",
             fetchedAt: nowIso() };
  }
}
async function fetchUsdt() {
  try {
    const data = await fetchJson(URLS.usdt);
    const markets = Object.values(data || {}).filter((m) => m && typeof m === "object");
    const ask = median(markets.map((m) => Number(m.totalAsk)));
    const bid = median(markets.map((m) => Number(m.totalBid)));
    if (!ask) throw new Error("CriptoYa no devolvió precios USDT/VES");
    const times = markets.map((m) => Number(m.time)).filter((t) => t > 0);
    return { value: ask, ask, bid,
             markets: markets.filter((m) => Number(m.totalAsk) > 0).length,
             sourceDate: times.length ? new Date(Math.max(...times) * 1000).toISOString() : null,
             source: "primaria", sourceName: "CriptoYa", fetchedAt: nowIso() };
  } catch (primaryError) {
    /* Respaldo aproximado y etiquetado: Yadio da el dólar paralelo
       USD/VES (USDT Hoy no permite CORS desde el navegador). */
    const data = await fetchJson(URLS.usdtBackup).catch((e) => { throw combined(primaryError, e); });
    const rate = positive(data && data.rate, "el respaldo USDT");
    return { value: rate, ask: rate, bid: null, markets: 0,
             sourceDate: data && data.timestamp
               ? new Date(Number(data.timestamp)).toISOString() : null,
             source: "respaldo",
             sourceName: "Yadio, dólar paralelo (respaldo aproximado, no USDT P2P)",
             fetchedAt: nowIso() };
  }
}
async function fetchGold() {
  try {
    const data = await fetchJson(URLS.xau);
    return { value: positive(data && data.price, "el oro spot"),
             sourceDate: (data && data.updatedAt) || null, delayedMinutes: 0,
             source: "primaria", sourceName: "gold-api.com", fetchedAt: nowIso() };
  } catch (primaryError) {
    const data = await fetchJson(URLS.xauBackup).catch((e) => { throw combined(primaryError, e); });
    return { value: positive(data && data.rate, "el respaldo de oro"),
             sourceDate: data && data.timestamp
               ? new Date(Number(data.timestamp)).toISOString() : null,
             delayedMinutes: 0,
             source: "respaldo", sourceName: "Yadio XAU/USD (respaldo)",
             fetchedAt: nowIso() };
  }
}
const FETCHERS = {
  usd: () => fetchBcv("usd"),
  eur: () => fetchBcv("eur"),
  cop: fetchCop,
  usdt: fetchUsdt,
  xau: fetchGold,
};

/* ---------- derivados ---------- */
function bsPerCop() {
  if (!state.usd || !state.cop) return null;
  return state.usd.value / state.cop.value;
}
function bsPerGramGold() {
  if (!state.xau || !state.usd) return null;
  return state.xau.value * state.usd.value / GRAMS_PER_OZ;
}

/* ---------- tarjetas ---------- */
const TAGS = {
  usd: (r) => r && r.source === "respaldo" ? "BCV · respaldo" : "BCV oficial",
  eur: (r) => r && r.source === "respaldo" ? "BCV · respaldo" : "BCV oficial",
  cop: (r) => r && r.source === "respaldo" ? "Respaldo mercado" : "TRM oficial",
  usdt: (r) => r && r.source === "respaldo" ? "P2P · respaldo" : "P2P · mediana",
  xau: (r) => r && r.source === "respaldo" ? "Spot · respaldo" : "Spot XAU",
};
function metaText(code, r) {
  const parts = [];
  if (r.fechaValor) parts.push("Fecha valor: " + fmtDate(r.fechaValor));
  if (r.source === "respaldo")
    parts.push("Fuente de respaldo: " + (r.sourceName || "respaldo"));
  return parts.join(" · ");
}
function renderDerived(code, derivedEl) {
  if (!derivedEl) return;
  derivedEl.textContent = "";
  if (code === "cop") {
    const b = bsPerCop();
    const r = state.cop;
    derivedEl.textContent = r && b
      ? "100 Bs. = " + fmtMoney(100 / b) + " COP · TRM " + fmtMoney(r.value) + " COP/USD"
      : "Equivalencia pendiente del dólar BCV.";
    return;
  }
  if (code === "usdt") {
    const r = state.usdt;
    if (!r) {
      derivedEl.textContent = "Compra y venta P2P: —";
      return;
    }
    let t = "Comprar USDT " + fmtMoney(r.ask) + " Bs.";
    if (r.bid) t += " · Vender USDT " + fmtMoney(r.bid) + " Bs.";
    derivedEl.appendChild(document.createTextNode(t));
    if (state.usd) {
      const gap = (r.ask / state.usd.value - 1) * 100;
      const pill = document.createElement("span");
      pill.className = "gap-pill";
      pill.textContent = "Brecha " + (gap >= 0 ? "+" : "") + nf(1, 1).format(gap) + " % vs BCV";
      derivedEl.appendChild(pill);
    }
    return;
  }
  if (code === "xau") {
    const r = state.xau;
    if (!r) { derivedEl.textContent = "Equivalencia calculada: —"; return; }
    if (!state.usd) { derivedEl.textContent = "Equivalencia en Bs. pendiente del dólar BCV."; return; }
    const perOz = r.value * state.usd.value;
    derivedEl.textContent = "Calculado con BCV: " + fmtMoney(perOz) + " Bs. / onza troy · "
      + fmtMoney(bsPerGramGold()) + " Bs. / gramo";
  }
}
function formatCardCopyText(code) {
  const r = state[code];
  if (!r) return null;
  if (code === "usd") return "1 USD = " + fmtRate(r.value) + " Bs. (" + TAGS.usd(r) + ")";
  if (code === "eur") return "1 EUR = " + fmtRate(r.value) + " Bs. (" + TAGS.eur(r) + ")";
  if (code === "usdt") return "1 USDT = " + fmtMoney(r.value) + " Bs. (" + TAGS.usdt(r) + ")";
  if (code === "cop") {
    const b = bsPerCop();
    return "TRM: " + fmtMoney(r.value) + " COP / USD"
      + (b ? " (1 COP = " + nf(4, 6).format(b) + " Bs.)" : "");
  }
  return null;
}
function renderCard(code) {
  const card = $("#card-" + code);
  const r = state[code];
  const valueEl = card.querySelector("[data-value]");
  const metaEl = card.querySelector("[data-meta]");
  const errEl = card.querySelector("[data-error]");
  card.querySelector("[data-tag]").textContent = TAGS[code](r);
  if (r) {
    const minorEl = card.querySelector("[data-value-minor]");
    if (code === "cop") {
      const b = bsPerCop();
      if (b) {
        const full = nf(2, 2).format(b * 1000);
        valueEl.textContent = full.slice(0, -2);
        if (minorEl) minorEl.textContent = full.slice(-2);
      } else {
        valueEl.textContent = "—";
        if (minorEl) minorEl.textContent = "";
      }
    } else if (code === "xau" || code === "usdt") {
      valueEl.textContent = fmtMoney(r.value);
      if (minorEl) minorEl.textContent = "";
    } else {
      const full = fmtRate(r.value);
      valueEl.textContent = full.slice(0, -2);
      if (minorEl) minorEl.textContent = full.slice(-2);
    }
    metaEl.textContent = metaText(code, r);
  } else {
    valueEl.textContent = "—";
    metaEl.textContent = errors[code] ? "" : "Sin datos todavía.";
  }
  if (errors[code]) {
    errEl.hidden = false;
    errEl.classList.toggle("no-data", !r);
    errEl.textContent = r
      ? "Último valor válido · no se pudo actualizar ahora"
      : "Sin datos todavía. Revisa tu conexión y toca Actualizar.";
  } else errEl.hidden = true;
  renderDerived(code, card.querySelector("[data-derived]"));
  card.querySelectorAll(".rate-action").forEach((btn) => {
    btn.disabled = !r;
  });
}

/* ---------- acciones rápidas en tarjetas ---------- */
document.querySelectorAll("[data-use-rate]").forEach((btn) => {
  btn.addEventListener("click", () => {
    const cur = btn.dataset.useRate;
    const fromEl = $("#from"), toEl = $("#to"), amountEl = $("#amount");
    fromEl.value = cur;
    if (toEl.value === cur) toEl.value = "VES";
    renderConverter();
    const calc = $("#calculadora");
    if (calc) calc.scrollIntoView({ behavior: "smooth", block: "start" });
    amountEl.focus({ preventScroll: true });
    amountEl.select();
  });
});

document.querySelectorAll("[data-copy-rate]").forEach((btn) => {
  let t = null;
  btn.addEventListener("click", async () => {
    const code = btn.dataset.copyRate;
    const text = formatCardCopyText(code);
    if (!text) return;
    const ok = await copyToClipboard(text);
    const orig = "Copiar";
    btn.textContent = ok ? "Copiado" : "Error";
    btn.classList.toggle("is-copied", ok);
    announceShare(ok ? "Tasa copiada: " + text : "No se pudo copiar la tasa");
    clearTimeout(t);
    t = setTimeout(() => {
      btn.textContent = orig;
      btn.classList.remove("is-copied");
    }, 1800);
  });
});

/* ---------- conversor ---------- */
function rateToBs(cur) {
  if (cur === "VES") return 1;
  if (cur === "USD") return state.usd ? state.usd.value : null;
  if (cur === "EUR") return state.eur ? state.eur.value : null;
  if (cur === "COP") return bsPerCop();
  if (cur === "USDT") return state.usdt ? state.usdt.ask : null;
  if (cur === "XAU") return bsPerGramGold(); // por gramo
  if (window.__extraBs && window.__extraBs[cur]) return window.__extraBs[cur];
  return null;
}
const SYMBOL = { VES: "Bs.", USD: "USD", EUR: "EUR", COP: "COP", USDT: "USDT", MXN: "MXN", PEN: "PEN", ARS: "ARS", CLP: "CLP", BRL: "BRL", XAU: "g de oro" };
function methodNote(from, to) {
  const notes = [];
  if (from === "COP" || to === "COP")
    notes.push(state.cop && state.cop.source === "respaldo"
      ? "equivalencia calculada vía dólar BCV y respaldo de mercado COP (no TRM oficial)"
      : "equivalencia calculada vía dólar BCV y TRM");
  if (from === "USDT" || to === "USDT")
    notes.push(state.usdt && state.usdt.source === "respaldo"
      ? "respaldo aproximado: dólar paralelo Yadio, no USDT P2P"
      : "USDT P2P, mediana de compra (ask)");
  if (from === "XAU" || to === "XAU")
    notes.push("oro calculado: spot XAU × dólar BCV ÷ 31,1035 g/onza");
  if (!notes.length && (from === "USD" || from === "EUR" || to === "USD" || to === "EUR"))
    notes.push("tasa BCV");
  return notes.join(" · ");
}
function parseAmount(s) {
  const clean = String(s).trim().replace(/\s/g, "")
    .replace(/\.(?=\d{3}(\D|$))/g, "").replace(",", ".");
  const n = Number(clean);
  return Number.isFinite(n) && n >= 0 ? n : null;
}
const RECORD_FOR = { USD: ["usd"], EUR: ["eur"], COP: ["cop", "usd"],
  USDT: ["usdt"], XAU: ["xau", "usd"], VES: [] };
function involvedRecords(from, to) {
  const codes = [...new Set([...(RECORD_FOR[from] || []), ...(RECORD_FOR[to] || [])])];
  return { codes, records: codes.map((c) => state[c]).filter(Boolean) };
}
function isOfflineFor(from, to) {
  if (!navigator.onLine) return true;
  const { codes } = involvedRecords(from, to);
  return codes.some((c) => errors[c]);
}
function rateTimestamp(from, to) {
  const { records } = involvedRecords(from, to);
  const times = records.map((r) => parseDate(r.fetchedAt)).filter(Boolean);
  if (!times.length) return null;
  return new Date(Math.min(...times.map((d) => d.getTime()))).toISOString();
}
function updateOfflineBanner() {
  const banner = $("#offline-banner");
  if (!banner) return;
  const failed = CODES.filter((c) => errors[c]);
  const hasData = Object.keys(state).length > 0;
  let text = "";
  if (!navigator.onLine)
    text = hasData
      ? "Sin conexión · mostrando las tasas guardadas"
      : "Sin conexión · revisa tu conexión y toca Actualizar";
  else if (failed.length === CODES.length)
    text = hasData
      ? "No se pudieron actualizar las tasas · mostrando los últimos valores guardados"
      : "No se pudieron consultar las tasas · revisa tu conexión y toca Actualizar";
  else if (failed.length)
    text = failed.every((c) => state[c])
      ? "Algunas tasas no se pudieron actualizar · se muestra su último valor válido"
      : "Algunas tasas no se pudieron actualizar";
  banner.hidden = !text;
  banner.textContent = text;
}
function renderConverter() {
  const amount = parseAmount($("#amount").value);
  const from = $("#from").value, to = $("#to").value;
  const rf = rateToBs(from), rt = rateToBs(to);
  const result = $("#result-input"), note = $("#conv-note");
  document.querySelectorAll("[data-amount]").forEach((b) =>
    b.setAttribute("aria-pressed", String(amount !== null && Number(b.dataset.amount) === amount)));
  lastConversion = null;
  $("#share-wa").disabled = true;
  if (amount === null) {
    if (document.activeElement !== result) result.value = "";
    note.textContent = "Escribe un monto válido.";
    return;
  }
  if (!rf || !rt) {
    if (document.activeElement !== result) result.value = "";
    note.textContent = "Falta una tasa para convertir; actualiza o revisa el error de la fuente.";
    return;
  }
  const out = amount * rf / rt;
  const fmtOut = (to === "XAU" || from === "XAU") ? nf(2, 4) : nf(2, 2);
  if (document.activeElement !== result) result.value = fmtOut.format(out);
  const m = methodNote(from, to);
  note.textContent = fmtMoney(amount) + " " + SYMBOL[from] + " = " + fmtOut.format(out) + " " + SYMBOL[to]
    + " · 1 " + SYMBOL[from] + " = " + nf(4, 6).format(rf / rt) + " " + SYMBOL[to]
    + (m ? " · " + m : "");
  lastConversion = { amount, from, to, out, rate: rf / rt, method: m,
    eq: fmtMoney(amount) + " " + SYMBOL[from] + " = " + fmtOut.format(out) + " " + SYMBOL[to],
    offline: isOfflineFor(from, to), at: rateTimestamp(from, to), fmtOut };
  $("#share-wa").disabled = false;
}
function conversionText() {
  const c = lastConversion;
  if (!c) return null;
  const rateName = c.method || "tasa de referencia";
  const when = c.at ? fmtDateTime(c.at) : "";
  const lines = [
    "💱 *Tasas VE · Conversión*",
    "*" + c.eq + "*",
    "",
    "📊 *Tasa aplicada:* 1 " + SYMBOL[c.from] + " = *"
      + nf(4, 6).format(c.rate) + " " + SYMBOL[c.to] + "*",
    "_Fuente: " + rateName + "_",
  ];
  if (when)
    lines.push("", "🕒 *" + (c.offline ? "Última actualización" : "Fecha")
      + ":* " + when);
  lines.push("🔗 Calculado con *Tasas VE*: https://tasas-ve.pages.dev/");
  return lines.join("\n");
}
function ratesShareText() {
  const usd = state.usd, eur = state.eur;
  if (!usd || !eur) return null;
  const offline = !navigator.onLine || errors.usd || errors.eur;
  const times = [usd, eur].map((r) => parseDate(r.fetchedAt)).filter(Boolean);
  const when = times.length
    ? fmtDateTime(new Date(Math.min(...times.map((d) => d.getTime()))).toISOString())
    : "";
  const backup = usd.source === "respaldo" || eur.source === "respaldo";
  const lines = [
    "💱 *Tasas VE · Dólar y euro BCV*",
    "🇺🇸 *Dólar:* 1 USD = *" + fmtRate(usd.value) + " Bs.*",
    "🇪🇺 *Euro:* 1 € = *" + fmtRate(eur.value) + " Bs.*",
    "",
    backup
      ? "_Fuente: tasa oficial BCV; una tasa viene de la fuente de respaldo._"
      : "_Fuente: tasa oficial BCV, vía DolarApi._",
  ];
  if (when)
    lines.push("🕒 *" + (offline ? "Última actualización" : "Fecha") + ":* " + when);
  lines.push("🔗 Ver en *Tasas VE*: https://tasas-ve.pages.dev/");
  return lines.join("\n");
}
function renderShareRates() {
  const btn = $("#share-rates-wa"), note = $("#share-rates-note");
  if (!btn) return;
  const ready = Boolean(state.usd && state.eur);
  btn.disabled = !ready;
  const imgBtn = $("#share-rates-img");
  if (imgBtn) imgBtn.disabled = !ready;
  if (note) note.textContent = ready
    ? "Comparte las tasas oficiales del dólar y el euro, en texto o en imagen."
    : "Esperando las tasas del dólar y el euro para poder compartirlas.";
}
function render(statusText) {
  for (const code of CODES) renderCard(code);
  renderShareRates();
  renderConverter();
  updateOfflineBanner();
  if (statusText !== undefined) {
    const statusEl = $("#status");
    statusEl.textContent = "";
    if (statusText) {
      const dot = document.createElement("span");
      dot.className = "status-dot";
      dot.setAttribute("aria-hidden", "true");
      statusEl.appendChild(dot);
      statusEl.appendChild(document.createTextNode(statusText));
    }
    statusEl.hidden = !statusText;
  }
}
async function refresh() {
  const btn = $("#refresh");
  btn.disabled = true; btn.classList.add("spinning");
  const results = await Promise.allSettled(CODES.map((c) => FETCHERS[c]()));
  let ok = 0, backups = 0;
  results.forEach((res, i) => {
    const code = CODES[i];
    if (res.status === "fulfilled") {
      state[code] = res.value; delete errors[code]; ok++;
      if (res.value.source === "respaldo") backups++;
    } else {
      errors[code] = res.reason && res.reason.name === "AbortError"
        ? "tiempo de espera agotado" : String((res.reason && res.reason.message) || res.reason);
      console.warn("[Tasas VE] No se pudo actualizar", code + ":", errors[code]);
    }
  });
  if (ok) saveCache();
  const now = fmtDateTime(nowIso());
  render(ok === CODES.length
    ? "Actualizado: " + now +
      (backups ? " · Algunas tasas usan respaldo" : "")
    : "");
  btn.disabled = false; btn.classList.remove("spinning");
}

$("#refresh").addEventListener("click", refresh);
for (const id of ["amount", "from", "to"])
  $("#" + id).addEventListener("input", renderConverter);
$("#result-input").addEventListener("input", () => {
  const target = parseAmount($("#result-input").value);
  const rf = rateToBs($("#from").value), rt = rateToBs($("#to").value);
  if (target === null || !rf || !rt) { renderConverter(); return; }
  $("#amount").value = nf(2, 2).format(target * rt / rf);
  renderConverter();
});
$("#swap").addEventListener("click", () => {
  const f = $("#from"), t = $("#to");
  [f.value, t.value] = [t.value, f.value];
  renderConverter();
});
document.querySelectorAll("[data-amount]").forEach((b) =>
  b.addEventListener("click", () => { $("#amount").value = b.dataset.amount; renderConverter(); }));

let copyTimer = null;
async function copyResult() {
  if (!lastConversion) return;
  const copied = await copyToClipboard(lastConversion.eq);
  const fb = $("#copy-feedback");
  fb.textContent = copied ? "Copiado" : "No se pudo copiar";
  fb.classList.add("is-visible");
  clearTimeout(copyTimer);
  copyTimer = setTimeout(() => {
    fb.classList.remove("is-visible");
  }, 2200);
}
$("#copy-result").addEventListener("click", copyResult);

/* Imagen PNG de precios: se dibuja en el teléfono (canvas), sin servidor
   ni peticiones extra. Se comparte como foto o se descarga. */
function ratesImageBlob() {
  return new Promise((resolve) => {
    const usd = state.usd, eur = state.eur;
    if (!usd || !eur) return resolve(null);
    const W = 1080, H = 1350;
    const cv = document.createElement("canvas");
    cv.width = W; cv.height = H;
    const x = cv.getContext("2d");
    const bg = x.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, "#2b2c26"); bg.addColorStop(1, "#1d1e1a");
    x.fillStyle = bg; x.fillRect(0, 0, W, H);
    x.fillStyle = "#a6e22e"; x.fillRect(0, 0, W, 18);
    const ink = "#f8f8f2", muted = "#b9bcae", accent = "#a6e22e", paper = "#2e2f28";
    const font = (w, px) => w + " " + px + "px system-ui, 'Segoe UI', Roboto, sans-serif";
    x.textAlign = "center";
    x.fillStyle = accent; x.font = font(700, 40);
    x.fillText("VENEZUELA · REFERENCIA CAMBIARIA", W / 2, 130);
    x.fillStyle = ink; x.font = font(850, 118);
    x.fillText("Tasas VE", W / 2, 260);
    x.fillStyle = muted; x.font = font(600, 46);
    x.fillText("Dólar y euro · BCV oficial", W / 2, 335);
    const card = (y, label, value, unit) => {
      x.beginPath(); x.roundRect(90, y, W - 180, 300, 42);
      x.fillStyle = paper; x.fill();
      x.lineWidth = 4; x.strokeStyle = "rgba(166,226,46,.65)"; x.stroke();
      x.fillStyle = muted; x.font = font(750, 44);
      x.fillText(label, W / 2, y + 88);
      x.fillStyle = ink; x.font = font(850, 118);
      x.fillText(value, W / 2, y + 212);
      x.fillStyle = accent; x.font = font(750, 46);
      x.fillText(unit, W / 2, y + 272);
    };
    card(400, "🇺🇸 DÓLAR · USD", fmtRate(usd.value), "bolívares por 1 USD");
    card(740, "🇪🇺 EURO · EUR", fmtRate(eur.value), "bolívares por 1 €");
    const times = [usd, eur].map((r) => parseDate(r.fetchedAt)).filter(Boolean);
    const when = times.length
      ? fmtDateTime(new Date(Math.min(...times.map((d) => d.getTime()))).toISOString()) : "";
    const offline = !navigator.onLine || errors.usd || errors.eur;
    x.fillStyle = muted; x.font = font(600, 42);
    if (when) x.fillText((offline ? "Última actualización: " : "Fecha: ") + when, W / 2, 1125);
    x.fillText("Fuente: tasa oficial BCV, vía DolarApi", W / 2, 1190);
    x.fillStyle = accent; x.font = font(800, 50);
    x.fillText("tasas-ve.pages.dev", W / 2, 1275);
    cv.toBlob((b) => resolve(b), "image/png");
  });
}
async function shareRatesImage() {
  const blob = await ratesImageBlob();
  if (!blob) return;
  const file = new File([blob], "tasas-ve.png", { type: "image/png" });
  const text = ratesShareText() || "Tasas VE · Dólar y euro BCV";
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: "Tasas VE", text });
      announceShare("Imagen compartida");
      return;
    } catch (e) {
      if (e && e.name === "AbortError") return;
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = "tasas-ve.png"; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  announceShare("Imagen descargada (tasas-ve.png)");
}
$("#share-rates-img").addEventListener("click", shareRatesImage);
$("#share-rates-wa").addEventListener("click", () => {
  const text = ratesShareText();
  if (!text) return;
  window.open("https://wa.me/?text=" + encodeURIComponent(text), "_blank", "noopener,noreferrer");
});
$("#share-wa").addEventListener("click", () => {
  const text = conversionText();
  if (!text) return;
  window.open("https://wa.me/?text=" + encodeURIComponent(text), "_blank", "noopener,noreferrer");
});
window.addEventListener("offline", () => render(""));
window.addEventListener("online", refresh);

/* Botón Instalar: solo aparece si el navegador ofrece instalar y la app
   no está instalada; se oculta al instalar (por el botón o por el menú
   del navegador) y cuando ya se ejecuta como app instalada. */
let installPrompt = null;
const installBtn = $("#install");
const isStandalone = () =>
  matchMedia("(display-mode: standalone)").matches ||
  matchMedia("(display-mode: minimal-ui)").matches ||
  navigator.standalone === true;
function hideInstall() {
  installPrompt = null;
  installBtn.hidden = true;
}
if (isStandalone()) hideInstall();
matchMedia("(display-mode: standalone)").addEventListener("change", (e) => {
  if (e.matches) hideInstall();
});
window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  if (isStandalone()) return;
  installPrompt = e;
  installBtn.hidden = false;
});
window.addEventListener("appinstalled", hideInstall);
installBtn.addEventListener("click", async () => {
  if (!installPrompt) return;
  installPrompt.prompt();
  try { await installPrompt.userChoice; } catch {}
  hideInstall();
});
if ("serviceWorker" in navigator) {
  let reloading = false;
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (reloading) return;
    try {
      if (sessionStorage.getItem("tasas-ve-sw-reloaded")) return;
      sessionStorage.setItem("tasas-ve-sw-reloaded", "1");
    } catch {}
    reloading = true;
    location.reload();
  });
  window.addEventListener("load", () =>
    navigator.serviceWorker.register("./sw.js")
      .then((reg) => reg.update())
      .catch(() => {}));
}
render(Object.keys(state).length
  ? "Mostrando las tasas guardadas mientras se actualizan…"
  : "Consultando las tasas…");
refresh();


/* ===== Ajustes: monedas LATAM elegibles y orden (copia) ===== */
(function () {
  const CATALOG = [
    { code: "USD", name: "Dólar BCV", card: "card-usd" },
    { code: "EUR", name: "Euro BCV", card: "card-eur" },
    { code: "USDT", name: "USDT P2P", card: "card-usdt" },
    { code: "COP", name: "Peso colombiano", card: "card-cop" },
    { code: "MXN", name: "Peso mexicano" },
    { code: "PEN", name: "Sol peruano" },
    { code: "ARS", name: "Peso argentino" },
    { code: "CLP", name: "Peso chileno" },
    { code: "BRL", name: "Real brasileño" },
  ];
  const KEY = "tasas-ve-monedas";
  let prefs;
  try { prefs = JSON.parse(localStorage.getItem(KEY)) || null; } catch { prefs = null; }
  if (!prefs || !Array.isArray(prefs.order)) {
    prefs = { order: CATALOG.map((c) => c.code),
              visible: ["USD", "EUR", "USDT", "COP"] };
  }
  window.__extraBs = {};
  const ratesEl = document.querySelector(".rates");

  // Tarjetas extra
  for (const item of CATALOG) {
    if (item.card) continue;
    const el = document.createElement("article");
    el.className = "rate";
    el.id = "card-" + item.code.toLowerCase();
    el.innerHTML =
      '<div class="rate-head"><h3 class="code">' + item.code + '</h3>' +
      '<span class="tag">Referencia</span></div>' +
      '<p class="value"><span data-extra-value>—</span> <small>Bs. / ' + item.code + '</small></p>' +
      '<p class="derived" data-extra-derived>' + item.name + '</p>' +
      '<div class="rate-actions">' +
      '<button type="button" class="rate-action" data-extra-use="' + item.code + '">Usar en calculadora</button>' +
      "</div>";
    ratesEl.appendChild(el);
    item.card = el.id;
  }
  // Opciones extra en la calculadora
  for (const selId of ["from", "to"]) {
    const sel = document.getElementById(selId);
    for (const item of CATALOG) {
      if (!sel.querySelector('option[value="' + item.code + '"]')) {
        const o = document.createElement("option");
        o.value = item.code; o.textContent = item.code;
        sel.appendChild(o);
      }
    }
  }
  document.querySelectorAll("[data-extra-use]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const fromEl = document.getElementById("from");
      const toEl = document.getElementById("to");
      fromEl.value = btn.dataset.extraUse;
      if (toEl.value === btn.dataset.extraUse) toEl.value = "VES";
      renderConverter();
      document.getElementById("calculadora")
        .scrollIntoView({ behavior: "smooth", block: "start" });
    });
  });

  function applyPrefs() {
    prefs.order.forEach((code, i) => {
      const item = CATALOG.find((c) => c.code === code);
      const el = item && document.getElementById(item.card);
      if (!el) return;
      el.style.order = String(i);
      el.hidden = !prefs.visible.includes(code);
    });
    try { localStorage.setItem(KEY, JSON.stringify(prefs)); } catch {}
  }

  async function fetchExtra() {
    try {
      const res = await fetch("https://open.er-api.com/v6/latest/USD");
      const data = await res.json();
      const usdBs = state.usd ? state.usd.value : null;
      if (!data || !data.rates || !usdBs) return;
      for (const item of CATALOG) {
        if (["USD", "EUR", "USDT", "COP"].includes(item.code)) continue;
        const perUsd = data.rates[item.code];
        if (!perUsd) continue;
        const bs = usdBs / perUsd;
        window.__extraBs[item.code] = bs;
        const card = document.getElementById(item.card);
        card.querySelector("[data-extra-value]").textContent =
          bs >= 10 ? fmtMoney(bs) : nf(2, 4).format(bs);
        card.querySelector("[data-extra-derived]").textContent =
          item.name + " · 1 USD = " + fmtMoney(perUsd) + " " + item.code;
      }
      renderConverter();
    } catch {}
  }

  // Panel
  const dialog = document.getElementById("settings");
  const list = document.getElementById("settings-list");
  function renderList() {
    list.innerHTML = "";
    prefs.order.forEach((code, i) => {
      const item = CATALOG.find((c) => c.code === code);
      const li = document.createElement("li");
      li.className = "settings-item";
      li.innerHTML =
        '<label><input type="checkbox" ' +
        (prefs.visible.includes(code) ? "checked" : "") +
        "> <strong>" + code + "</strong> " + item.name + "</label>" +
        '<span class="settings-move">' +
        '<button type="button" data-move="-1" aria-label="Subir ' + code + '"' +
        (i === 0 ? " disabled" : "") + ">↑</button>" +
        '<button type="button" data-move="1" aria-label="Bajar ' + code + '"' +
        (i === prefs.order.length - 1 ? " disabled" : "") + ">↓</button></span>";
      li.querySelector("input").addEventListener("change", (e) => {
        if (e.target.checked) prefs.visible.push(code);
        else prefs.visible = prefs.visible.filter((c) => c !== code);
        applyPrefs();
      });
      li.querySelectorAll("[data-move]").forEach((b) => {
        b.addEventListener("click", () => {
          const j = i + Number(b.dataset.move);
          [prefs.order[i], prefs.order[j]] = [prefs.order[j], prefs.order[i]];
          applyPrefs(); renderList();
        });
      });
      list.appendChild(li);
    });
  }
  document.getElementById("open-settings").addEventListener("click", () => {
    renderList();
    if (dialog.showModal) dialog.showModal(); else dialog.setAttribute("open", "");
  });
  const close = () => { if (dialog.close) dialog.close(); else dialog.removeAttribute("open"); };
  document.getElementById("close-settings").addEventListener("click", close);
  document.getElementById("settings-done").addEventListener("click", close);

  applyPrefs();
  fetchExtra();
  let tries = 0;
  const retry = setInterval(() => {
    tries++;
    if (window.__extraBs.MXN || tries > 10) { clearInterval(retry); return; }
    fetchExtra();
  }, 1200);
  const refreshBtn = document.getElementById("refresh");
  if (refreshBtn) refreshBtn.addEventListener("click", () => setTimeout(fetchExtra, 1500));
})();
