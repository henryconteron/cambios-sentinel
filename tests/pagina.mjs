// Prueba de la página completa en Chrome sin ventana. No necesita instalar nada: solo Node 22 y Chrome.
// Uso: node tests/pagina.mjs   (CHROME=/ruta/al/navegador si no lo encuentra)
// Recorre todas las pestañas en escritorio y en celular y falla si hay errores de JavaScript, archivos
// propios que no cargan, bloqueos de la política de seguridad o contenido más ancho que la pantalla.
// Los servicios externos (mapas de fondo, USGS…) pueden fallar sin que falle la prueba.
import { createServer } from "node:http";
import { readFile, mkdtemp, rm } from "node:fs/promises";
import { existsSync } from "node:fs";
import { spawn } from "node:child_process";
import { tmpdir } from "node:os";
import { join, extname, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const raiz = fileURLToPath(new URL("..", import.meta.url));
const TIPOS = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json",
  ".geojson": "application/geo+json", ".svg": "image/svg+xml", ".png": "image/png", ".woff2": "font/woff2", ".webmanifest": "application/manifest+json" };
const servidor = createServer(async (req, res) => {
  let ruta = normalize(decodeURIComponent(new URL(req.url, "http://x").pathname)).replace(/^([/\\]|\.\.)+/, "");
  if (!ruta || /[/\\]$/.test(ruta)) ruta += "index.html";
  if (ruta === "favicon.ico") { res.writeHead(204); return res.end(); }
  try {
    const datos = await readFile(join(raiz, ruta));
    res.writeHead(200, { "content-type": TIPOS[extname(ruta)] || "application/octet-stream" }); res.end(datos);
  } catch { res.writeHead(404); res.end(); }
});
await new Promise((ok) => servidor.listen(0, "127.0.0.1", ok));
const base = "http://127.0.0.1:" + servidor.address().port + "/";

const candidatos = [process.env.CHROME, "/usr/bin/google-chrome", "/usr/bin/chromium", "/usr/bin/chromium-browser",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe"];
const chrome = candidatos.find((c) => c && existsSync(c));
if (!chrome) { console.error("No encontré Chrome. Indica su ruta en la variable CHROME."); process.exit(2); }
const perfil = await mkdtemp(join(tmpdir(), "pagina-"));
const proceso = spawn(chrome, ["--headless=new", "--no-sandbox", "--disable-gpu", "--no-first-run", "--remote-debugging-port=0",
  "--user-data-dir=" + perfil, "about:blank"], { stdio: ["ignore", "ignore", "pipe"] });
const direccion = await new Promise((ok, mal) => {
  let texto = "";
  proceso.stderr.on("data", (d) => { texto += d; const m = /ws:\/\/\S+/.exec(texto); if (m) ok(m[0]); });
  proceso.on("exit", () => mal(new Error("Chrome se cerró al iniciar")));
  setTimeout(() => mal(new Error("Chrome no respondió")), 30000).unref();
});
const ws = new WebSocket(direccion);
await new Promise((ok, mal) => { ws.onopen = ok; ws.onerror = mal; });
let numero = 0; const espera = new Map(), oyentes = [];
ws.onmessage = ({ data }) => {
  const m = JSON.parse(data);
  if (m.id) { const p = espera.get(m.id); espera.delete(m.id); m.error ? p[1](new Error(m.error.message)) : p[0](m.result); }
  else oyentes.forEach((f) => f(m));
};
const pedir = (method, params = {}, sessionId) => new Promise((ok, mal) => { espera.set(++numero, [ok, mal]); ws.send(JSON.stringify({ id: numero, method, params, sessionId })); });
const pausa = (ms) => new Promise((r) => setTimeout(r, ms));

const fallos = []; let pestanas = 0;
async function revisar(nombre, ancho, alto, movil) {
  const { targetId } = await pedir("Target.createTarget", { url: "about:blank" });
  const { sessionId: s } = await pedir("Target.attachToTarget", { targetId, flatten: true });
  const oir = (m) => {
    if (m.sessionId !== s) return;
    if (m.method === "Runtime.exceptionThrown") { const e = m.params.exceptionDetails; fallos.push(nombre + ": " + (e.exception?.description || e.text).split("\n").slice(0, 2).join(" ")); }
    if (m.method === "Network.responseReceived" && m.params.response.url.startsWith(base) && m.params.response.status >= 400) fallos.push(nombre + ": " + m.params.response.status + " en " + m.params.response.url.slice(base.length));
    if (m.method === "Log.entryAdded" && /Content Security Policy/.test(m.params.entry.text)) fallos.push(nombre + ": " + m.params.entry.text.slice(0, 260));
  };
  oyentes.push(oir);
  for (const d of ["Page", "Runtime", "Network", "Log"]) await pedir(d + ".enable", {}, s);
  await pedir("Emulation.setDeviceMetricsOverride", { width: ancho, height: alto, deviceScaleFactor: 1, mobile: movil }, s);
  const evaluar = async (expression) => {
    const r = await pedir("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true }, s);
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result.value;
  };
  await pedir("Page.navigate", { url: base }, s);
  for (let i = 0; i < 100 && (await evaluar("document.readyState")) !== "complete"; i++) await pausa(100);
  await pausa(1500);
  const sobra = () => evaluar("document.documentElement.scrollWidth - document.documentElement.clientWidth");
  if (!(await evaluar("document.title"))) fallos.push(nombre + ": la página no tiene título");
  const botones = "[...document.querySelectorAll('[role=tab], .pestanas button')]", n = await evaluar(botones + ".length");
  for (let i = -1; i < n; i++) {
    let cual = "inicio";
    if (i >= 0) { cual = await evaluar(`(() => { const b = ${botones}[${i}]; b.click(); return b.textContent.trim(); })()`); await pausa(350); pestanas++; }
    const x = await sobra();
    if (x > 1) fallos.push(`${nombre}: «${cual}» se sale ${x} px de la pantalla`);
  }
  oyentes.splice(oyentes.indexOf(oir), 1);
  await pedir("Target.closeTarget", { targetId });
}
try {
  await revisar("escritorio", 1366, 850, false);
  await revisar("celular", 360, 740, true);
} catch (e) { fallos.push(e.message); }
ws.close(); proceso.kill(); servidor.close(); servidor.closeAllConnections();
await new Promise((ok) => { if (proceso.exitCode !== null) ok(); else { proceso.on("exit", ok); setTimeout(ok, 3000).unref(); } });
await rm(perfil, { recursive: true, force: true, maxRetries: 5 }).catch(() => {});
[...new Set(fallos)].forEach((f) => console.log("FALLA " + f));
console.log(fallos.length ? fallos.length + " fallos" : `Página OK: ${pestanas} pestañas revisadas en escritorio y celular`);
process.exit(fallos.length ? 1 : 0);
