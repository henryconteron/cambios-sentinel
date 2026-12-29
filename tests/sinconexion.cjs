/* Pruebas del trabajador de servicio (sw.js) sin navegador. Uso: node tests/sinconexion.cjs
   Todas las páginas de un mismo usuario de GitHub Pages comparten el almacén de cachés. */
"use strict";
const assert = require("assert"), fs = require("fs"), path = require("path"), vm = require("vm");
const raiz = path.join(__dirname, ".."), html = fs.readFileSync(path.join(raiz, "index.html"), "utf8");
const base = "https://ejemplo.github.io/app/", manejadores = {}, almacen = new Map();
let red = async () => { throw new TypeError("sin red"); };
const abs = (q) => new URL(typeof q === "string" ? q : q.url, base).href, sinConsulta = (u) => u.split("?")[0];
const resp = (texto, status = 200) => ({ status, text: async () => texto, texto });
class Peticion { constructor(q, o = {}) { this.url = abs(q); this.method = "GET"; this.mode = q.mode || o.mode || "cors"; this.cache = o.cache; } }
const cache = (n) => ({
  addAll: async (l) => { const r = []; for (const q of l) { const x = await red(q); if (x.status !== 200) throw new TypeError("falta " + q.url); r.push([abs(q), x]); } r.forEach(([u, x]) => almacen.get(n).set(u, x)); },
  match: async (q, o = {}) => { for (const [u, r] of almacen.get(n)) if (u === abs(q) || o.ignoreSearch && sinConsulta(u) === sinConsulta(abs(q))) return r; }
});
const caches = { keys: async () => [...almacen.keys()], delete: async (k) => almacen.delete(k), open: async (n) => { if (!almacen.has(n)) almacen.set(n, new Map()); return cache(n); } };
const self = { addEventListener: (n, f) => { manejadores[n] = f; }, skipWaiting: async () => {}, clients: { claim: async () => {} }, registration: { scope: base } };
const ctx = vm.createContext({ self, caches, URL, Request: Peticion, Response: { error: () => resp("error", 0) }, fetch: (q) => red(q), setTimeout: (f) => { reloj = f; return 1; }, clearTimeout: () => {} });
let reloj = null;
vm.runInContext(fs.readFileSync(path.join(raiz, "sw.js"), "utf8"), ctx);
const { VERSION, PREFIJO, HUELLA, ARCHIVOS } = vm.runInContext("({ VERSION, PREFIJO, HUELLA, ARCHIVOS })", ctx), lista = [...ARCHIVOS];
const evento = async (n) => { let p; manejadores[n]({ waitUntil: (x) => { p = x; } }); await p; };
const pide = (u, mode = "cors") => { let p; manejadores.fetch({ request: Object.assign(new Peticion(u, { mode })), respondWith: (x) => { p = x; } }); return p; };
const servidor = async (q) => { const n = abs(q).slice(base.length).split("?")[0] || "index.html", f = path.join(raiz, n); return fs.existsSync(f) ? resp(n === "index.html" ? html : "red " + abs(q)) : resp("no está", 404); };

(async () => {
  // La lista: todo lo que pide la página, con su huella, y todo existe.
  const piden = [...html.matchAll(/<(?:script[^>]* src|link rel="(?:stylesheet|preload|manifest|apple-touch-icon)"[^>]* href)="([^"]+)"/g)].map((m) => m[1]);
  assert.ok(piden.length > 5);
  assert.deepStrictEqual(piden.filter((u) => !lista.includes(u)), [], "la copia tiene todo lo que pide la página");
  assert.deepStrictEqual(lista.filter((u) => u !== "./" && !fs.existsSync(path.join(raiz, u.split("?")[0]))), [], "los archivos de la lista existen");
  const manifiesto = JSON.parse(fs.readFileSync(path.join(raiz, "manifest.webmanifest"), "utf8"));
  assert.deepStrictEqual(manifiesto.icons.filter((i) => !lista.includes(i.src)), [], "los iconos están en la copia");
  assert.strictEqual(manifiesto.start_url + manifiesto.scope, "././");
  const codigo = lista.filter((u) => /\.js\?v=/.test(u)).map((u) => fs.readFileSync(path.join(raiz, u.split("?")[0]), "utf8")).join("\n");
  const datos = [...codigo.matchAll(/fetch\("(data\/[^"?]+)/g)].map((m) => m[1]);
  assert.deepStrictEqual(datos.filter((u) => !lista.includes(u)), [], "los datos que carga la página están en la copia");

  // Una portada de otra versión no se guarda: la copia nunca mezcla versiones.
  red = async (q) => (/index\.html$|\/app\/$/.test(abs(q)) ? resp('<script src="js/app.js?v=00000000">') : servidor(q));
  await assert.rejects(evento("install"), /otra versión/); assert.ok(!almacen.has(VERSION));
  red = async (q) => (/manifest/.test(abs(q)) ? resp("", 500) : servidor(q));
  await assert.rejects(evento("install")); assert.ok(!almacen.has(VERSION), "una descarga a medias no deja copia");

  // Al activarse solo borra lo suyo y conserva la copia anterior para las pestañas abiertas.
  const ajenas = ["estrato-/estrato-pwa/-v1.13.1", "mapa-sismos-v4", "mapa-sismos-teselas-v1", "log-trinchera-v9", "otra-app-sw-1234"].filter((k) => !k.startsWith(PREFIJO));
  ajenas.concat([PREFIJO + "muyvieja", PREFIJO + "anterior"]).forEach((k) => almacen.set(k, new Map()));
  almacen.get(PREFIJO + "anterior").set(base + "js/app.js?v=vieja", resp("código viejo"));
  red = servidor; await evento("install"); await evento("activate");
  assert.deepStrictEqual([...almacen.keys()], ajenas.concat([PREFIJO + "anterior", VERSION]));
  assert.strictEqual(almacen.get(VERSION).size, lista.length);

  // Con red, la portada viene de la red; el código con huella, de la copia exacta.
  let vistas = []; red = async (q) => { vistas.push(abs(q)); return resp("nuevo"); };
  assert.strictEqual((await pide("./", "navigate")).texto, "nuevo");
  const propio = lista.find((u) => /^js\/.*\?v=/.test(u)); vistas = [];
  assert.strictEqual((await pide(propio)).texto, "red " + base + propio); assert.strictEqual(vistas.length, 0);
  assert.strictEqual((await pide("js/app.js?v=vieja")).texto, "código viejo", "una pestaña anterior recibe su código");
  assert.strictEqual((await pide("js/app.js?v=otra")).texto, "nuevo", "una huella que no está guardada va a la red");
  assert.strictEqual(pide("https://ejemplo.github.io/otra-app/js/app.js?v=1"), undefined, "no toca otras páginas del dominio");
  assert.strictEqual(pide("https://earthquake.usgs.gov/x.json"), undefined, "no toca otros sitios");

  // Sin red sale la copia, también con un enlace que lleva datos. El código de otra versión falla en vez de mezclarse.
  red = async () => { throw new TypeError("sin red"); };
  assert.strictEqual((await pide("?mw=7#d=1", "navigate")).texto, html); assert.strictEqual((await pide("index.html", "navigate")).texto, html);
  await assert.rejects(pide("js/app.js?v=otra"));
  const letra = lista.find((u) => /woff2$/.test(u)); assert.strictEqual((await pide(letra)).status, 200);
  const dato = lista.find((u) => /^(data|img)\//.test(u)); assert.strictEqual((await pide(dato + "?v=1")).status, 200);
  assert.strictEqual((await pide("no-existe.html", "navigate")).status, 0);
  // Un servidor con errores o que tarda más de 5 segundos tampoco deja la pantalla en blanco.
  red = async () => resp("caído", 503); assert.strictEqual((await pide("./", "navigate")).texto, html);
  red = () => new Promise(() => {}); const lenta = pide("./", "navigate"); await new Promise((x) => setImmediate(x)); reloj(); assert.strictEqual((await lenta).texto, html);
  console.log("Copia sin conexión OK, " + lista.length + " archivos con la huella " + HUELLA);
})().catch((e) => { console.error(e); process.exit(1); });
