"use strict";
/* Tasas VE — USD/EUR BCV vía DolarApi (republica la tasa oficial del BCV)
   y TRM oficial del peso colombiano vía datos.gov.co. Sin frameworks. */
const ENDPOINTS = {
  usd: "https://ve.dolarapi.com/v1/dolares/oficial",
  eur: "https://ve.dolarapi.com/v1/euros/oficial",
  cop: "https://www.datos.gov.co/resource/32sa-8pi3.json?$limit=1&$order=vigenciadesde%20DESC",
};
const CACHE_KEY = "tasas-ve-v1";
const LABELS = { usd: "Dólar BCV", eur: "Euro BCV", cop: "TRM del peso" };
let state = loadCache(); // {usd:{value,sourceDate,until,fetchedAt},...}
let errors = {};

const $ = (s) => document.querySelector(s);
const nf = (min, max) => new Intl.NumberFormat("es-VE", {
  minimumFractionDigits: min, maximumFractionDigits: max });
const fmtRate = (n) => nf(4, 4).format(n);
const fmtMoney = (n) => nf(2, 2).format(n);

function loadCache() {
  try {
    const raw = JSON.parse(localStorage.getItem(CACHE_KEY) || "{}");
    const out = {};
    for (const k of Object.keys(ENDPOINTS)) {
      const r = raw[k];
      if (r && Number.isFinite(r.value) && r.value > 0) out[k] = r;
    }
    return out;
  } catch { return {}; }
}
function saveCache() {
  try { localStorage.setItem(CACHE_KEY, JSON.stringify(state)); } catch {}
}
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
  }).format(d);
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
    const res = await fetch(url, { signal: ctl.signal, headers: { accept: "application/json" } });
    if (!res.ok) throw new Error("HTTP " + res.status);
    return await res.json();
  } finally { clearTimeout(timer); }
}
function positive(raw, what) {
  const n = typeof raw === "string" ? Number(raw) : raw;
  if (!Number.isFinite(n) || n <= 0) throw new Error("valor no válido para " + what);
  return n;
}
async function fetchOne(code) {
  const data = await fetchJson(ENDPOINTS[code]);
  const fetchedAt = new Date().toISOString();
  if (code === "cop") {
    const first = Array.isArray(data) ? data[0] : null;
    if (!first) throw new Error("datos.gov.co no devolvió la TRM");
    return { value: positive(first.valor, "la TRM"),
             sourceDate: first.vigenciadesde || null,
             until: first.vigenciahasta || null, fetchedAt };
  }
  return { value: positive(data && data.promedio, LABELS[code]),
           sourceDate: (data && data.fechaActualizacion) || null,
           until: null, fetchedAt };
}

function bsPerCop() {
  if (!state.usd || !state.cop) return null;
  return state.usd.value / state.cop.value;
}
function renderCard(code) {
  const card = $("#card-" + code);
  const r = state[code];
  const valueEl = card.querySelector("[data-value]");
  const metaEl = card.querySelector("[data-meta]");
  const errEl = card.querySelector("[data-error]");
  if (r) {
    valueEl.textContent = code === "cop" ? fmtMoney(r.value) : fmtRate(r.value);
    let meta = code === "cop"
      ? "Vigencia: " + fmtDate(r.sourceDate) + (r.until ? " al " + fmtDate(r.until) : "")
      : "Fecha de la fuente: " + fmtDate(r.sourceDate);
    meta += " · Consultado: " + fmtDateTime(r.fetchedAt);
    metaEl.textContent = meta;
  } else {
    valueEl.textContent = "—";
    metaEl.textContent = "Sin datos todavía.";
  }
  if (errors[code]) {
    errEl.hidden = false;
    errEl.textContent = (r ? "No se pudo actualizar; se muestra el último valor válido. " : "No se pudo consultar. ")
      + "Error: " + errors[code];
  } else errEl.hidden = true;
  if (code === "cop") {
    const b = bsPerCop();
    card.querySelector("[data-derived]").textContent = b
      ? "Equivalencia calculada: 1 COP = " + nf(4, 6).format(b) + " Bs. · 1 Bs. = "
        + nf(2, 4).format(1 / b) + " COP"
      : "Equivalencia calculada: pendiente del dólar BCV y la TRM.";
  }
}
function rateToBs(cur) {
  if (cur === "VES") return 1;
  if (cur === "USD") return state.usd ? state.usd.value : null;
  if (cur === "EUR") return state.eur ? state.eur.value : null;
  if (cur === "COP") return bsPerCop();
  return null;
}
const SYMBOL = { VES: "Bs.", USD: "US$", EUR: "€", COP: "COP" };
function parseAmount(s) {
  const clean = String(s).trim().replace(/\s/g, "")
    .replace(/\.(?=\d{3}(\D|$))/g, "").replace(",", ".");
  const n = Number(clean);
  return Number.isFinite(n) && n >= 0 ? n : null;
}
function renderConverter() {
  const amount = parseAmount($("#amount").value);
  const from = $("#from").value, to = $("#to").value;
  const rf = rateToBs(from), rt = rateToBs(to);
  const result = $("#result"), note = $("#conv-note");
  if (amount === null) { result.textContent = "Escribe un monto válido."; note.textContent = ""; return; }
  if (!rf || !rt) {
    result.textContent = "—";
    note.textContent = "Falta una tasa para convertir; actualiza o revisa el error de la fuente.";
    return;
  }
  const out = amount * rf / rt;
  result.textContent = fmtMoney(amount) + " " + SYMBOL[from] + " = " + fmtMoney(out) + " " + SYMBOL[to];
  note.textContent = "1 " + SYMBOL[from] + " = " + nf(4, 6).format(rf / rt) + " " + SYMBOL[to]
    + ((from === "COP" || to === "COP") ? " · equivalencia calculada vía dólar BCV y TRM" : " · tasa BCV");
}
function render(statusText) {
  for (const code of Object.keys(ENDPOINTS)) renderCard(code);
  renderConverter();
  if (statusText) $("#status").textContent = statusText;
}
async function refresh() {
  const btn = $("#refresh");
  btn.disabled = true; btn.textContent = "Actualizando…";
  const codes = Object.keys(ENDPOINTS);
  const results = await Promise.allSettled(codes.map(fetchOne));
  let ok = 0;
  results.forEach((res, i) => {
    const code = codes[i];
    if (res.status === "fulfilled") { state[code] = res.value; delete errors[code]; ok++; }
    else errors[code] = res.reason && res.reason.name === "AbortError"
      ? "tiempo de espera agotado" : String((res.reason && res.reason.message) || res.reason);
  });
  if (ok) saveCache();
  const now = fmtDateTime(new Date().toISOString());
  render(ok === codes.length
    ? "Actualizado: " + now + "."
    : ok > 0
      ? "Actualización parcial (" + ok + " de " + codes.length + " fuentes): " + now + "."
      : "Sin conexión con las fuentes; se muestra la última respuesta válida guardada.");
  btn.disabled = false; btn.textContent = "Actualizar";
}

$("#refresh").addEventListener("click", refresh);
for (const id of ["amount", "from", "to"])
  $("#" + id).addEventListener("input", renderConverter);
$("#swap").addEventListener("click", () => {
  const f = $("#from"), t = $("#to");
  [f.value, t.value] = [t.value, f.value];
  renderConverter();
});
window.addEventListener("offline", () =>
  render("Estás sin conexión; se muestra la última respuesta válida guardada."));
window.addEventListener("online", refresh);

let installPrompt = null;
window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault(); installPrompt = e; $("#install").hidden = false;
});
$("#install").addEventListener("click", async () => {
  if (!installPrompt) return;
  installPrompt.prompt();
  await installPrompt.userChoice;
  installPrompt = null; $("#install").hidden = true;
});
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () =>
    navigator.serviceWorker.register("./sw.js").catch(() => {}));
}
render(Object.keys(state).length
  ? "Mostrando la última respuesta guardada mientras se consulta…"
  : "Consultando fuentes…");
refresh();
