/*
 * Prueba de la interfaz completa en un Chrome sin ventana, con datos reales de AWS (Yutzupino).
 * La búsqueda STAC se responde con tests/fixtures/stac_yutzupino.json (ítems reales) para no depender
 * de la API; las imágenes, Terrain Tiles y Hansen se leen de verdad.
 * Necesita puppeteer (npm i puppeteer en otra carpeta y NODE_PATH apuntando a ella) y la página por http:
 *   npx http-server -p 8125 .
 *   node tests/interfaz.js
 * Variables: URL (por defecto http://127.0.0.1:8125/), CAPTURAS (carpeta para capturas de pantalla).
 */
"use strict";
const assert = require("assert"), fs = require("fs"), os = require("os"), path = require("path");
const puppeteer = require("puppeteer");
const URL = process.env.URL || "http://127.0.0.1:8125/";
const CAP = process.env.CAPTURAS || "";
const fixture = JSON.parse(fs.readFileSync(path.join(__dirname, "fixtures", "stac_yutzupino.json"), "utf8"));
const espera = ms => new Promise(r => setTimeout(r, ms));
let ok = 0; const bien = (c, m) => { assert.ok(c, m); ok++; console.log("  ✓ " + m); };

(async () => {
  const nav = await puppeteer.launch({ args: ["--no-sandbox"].concat(process.env.HTTPS_PROXY ? ["--proxy-server=" + process.env.HTTPS_PROXY, "--proxy-bypass-list=127.0.0.1;localhost"] : []), protocolTimeout: 600000 });
  const pg = await nav.newPage();
  const errores = [];
  pg.on("pageerror", e => errores.push(e.message));
  pg.on("console", m => { if (m.type() === "error" && !/Failed to load resource/.test(m.text())) errores.push(m.text()); });
  pg.on("response", r => { if (r.status() >= 400 && !/tile\.openstreetmap|arcgisonline|opentopomap/.test(r.url())) errores.push(r.status() + " " + r.url()); });
  await pg.setViewport({ width: 1366, height: 900 });
  await pg.setRequestInterception(true);
  pg.on("request", req => {
    const u = req.url();
    if (u.startsWith("https://earth-search.aws.element84.com/v1/search") && req.method() === "OPTIONS") {
      req.respond({ status: 204, headers: { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "POST, GET", "Access-Control-Allow-Headers": "content-type" }, body: "" });
      return;
    }
    if (u.startsWith("https://earth-search.aws.element84.com/v1/search")) {
      const cuerpo = JSON.parse(req.postData() || "{}");
      const [d0, d1] = (cuerpo.datetime || "").split("/");
      const feats = (cuerpo.collections || []).includes("sentinel-2-l2a")
        ? fixture.features.filter(f => f.properties.datetime >= d0 && f.properties.datetime <= d1 && (!cuerpo.query || f.properties["eo:cloud_cover"] <= cuerpo.query["eo:cloud_cover"].lte)) : [];
      req.respond({ status: 200, contentType: "application/geo+json", headers: { "Access-Control-Allow-Origin": "*" }, body: JSON.stringify({ type: "FeatureCollection", features: feats, links: [] }) });
      return;
    }
    if (/tile\.openstreetmap|arcgisonline|opentopomap/.test(u)) { req.respond({ status: 204, body: "" }); return; }
    req.continue();
  });
  const descargas = fs.mkdtempSync(path.join(os.tmpdir(), "cs-"));
  const cdp = await pg.createCDPSession();
  await cdp.send("Page.setDownloadBehavior", { behavior: "allow", downloadPath: descargas });

  await pg.goto(URL, { waitUntil: "load" });
  const panel = p => pg.evaluate(k => window.CS.app.abrirPanel(k), p);
  await panel("zona");
  await pg.select("#z-ejemplo", "yutzupino");
  await espera(300);
  bien(await pg.$eval("#z-info", e => /km²/.test(e.textContent)), "el ejemplo fija la zona y muestra su área");
  await panel("imagenes");
  await pg.click("#buscar");
  await pg.waitForFunction(() => document.querySelectorAll("#escenas tbody tr").length > 0, { timeout: 30000 }).catch(async e => { console.log("estado:", await pg.$eval("#nota-estado", x => x.textContent), errores); throw e; });
  const filas = await pg.$$eval("#escenas tbody tr", t => t.length);
  bien(filas === 12, "lista las 12 pasadas de los dos periodos (" + filas + ")");
  const marcadas = await pg.$$eval("#escenas input:checked", t => t.length);
  bien(marcadas === 12, "marca hasta 6 pasadas por periodo (" + marcadas + ")");
  const t0 = Date.now();
  await pg.click("#calcular");
  await pg.waitForFunction(() => document.querySelector("#resultados .cifra.grande b"), { timeout: 900000 });
  console.log("    cálculo: " + ((Date.now() - t0) / 1000).toFixed(0) + " s");
  const res = await pg.evaluate(() => {
    const R = window.CS.app.estado.res, c = [0, 0, 0, 0, 0];
    for (const v of R.det.clase) if (v >= 1 && v <= 4) c[v]++;
    const ha = R.m.areaPixelReal / 1e4;
    return { total: (c[1] + c[2] + c[3] + c[4]) * ha, clases: c.map(x => x * ha), umbral: R.det.umbral, parches: R.det.parches, hansen: !!R.loss, pend: !!R.pend, epsg: R.m.epsg, texto: document.querySelector("#resultados .cifra.grande b").textContent };
  });
  console.log("    " + JSON.stringify(res));
  bien(res.total > 20 && res.total < 300, "detecta la expansión minera de Yutzupino (" + res.total.toFixed(1) + " ha)");
  bien(res.clases[4] > 0 && res.clases[2] > 0, "hay suelo desnudo nuevo y agua nueva");
  bien(res.hansen && res.pend, "leyó Hansen y la pendiente");
  bien(res.epsg === 32717, "malla en la zona UTM de las escenas (" + res.epsg + ")");
  await panel("cambio"); await espera(500);
  for (const capa of ["antes", "falso", "delta", "hansen", "obs", "despues"]) {
    await pg.click(`#capas [data-capa='${capa}']`); await espera(150);
  }
  bien(await pg.$$eval(".leaflet-image-layer", l => l.length) >= 2, "las capas se dibujan sobre el mapa");
  if (CAP) await pg.screenshot({ path: path.join(CAP, "escritorio.png"), fullPage: true });
  // consulta de un píxel: centro del parche mayor
  await pg.evaluate(() => { const m = window.CS.app.mapa; m.fire("click", { latlng: L.latLng(-1.0525, -77.8075), containerPoint: L.point(0, 0) }); });
  await espera(200);
  bien(await pg.$eval(".leaflet-popup-content", e => /NDVI/.test(e.textContent)).catch(() => false), "el clic en el mapa muestra los valores del píxel");
  // exportes
  await pg.evaluate(() => { document.querySelector("details.menu-informe").open = true; });
  for (const id of ["x-geojson", "x-csv", "x-png", "x-tif"]) { await pg.evaluate(i => document.getElementById(i).click(), id); await espera(400); }
  // Chromium puede conservar .crdownload hasta después de que termine la escritura.
  let arch = fs.readdirSync(descargas);
  for (let intento = 0; intento < 300 && ![".geojson", ".csv", ".png", ".tif"].every(ext => arch.some(f => f.endsWith(ext))); intento++) {
    await espera(100);
    arch = fs.readdirSync(descargas);
  }
  bien(arch.some(f => f.endsWith(".geojson")) && arch.some(f => f.endsWith(".csv")) && arch.some(f => f.endsWith(".png")) && arch.some(f => f.endsWith(".tif")), "exporta GeoJSON, CSV, PNG y GeoTIFF (" + arch.join(", ") + ")");
  const gj = JSON.parse(fs.readFileSync(path.join(descargas, arch.find(f => f.endsWith(".geojson"))), "utf8"));
  const sumaHa = gj.features.reduce((s, f) => s + f.properties.area_ha, 0);
  bien(Math.abs(sumaHa - res.total) < 0.01 * res.total + 0.01, "el GeoJSON suma el mismo área que el mapa (" + sumaHa.toFixed(2) + " ha)");
  if (CAP) fs.copyFileSync(path.join(descargas, arch.find(f => f.endsWith(".png"))), path.join(CAP, "lamina.png"));
  // cambiar parámetros recalcula sin descargar
  await pg.$eval("#p-k", e => { e.value = "4"; e.dispatchEvent(new Event("change")); });
  await espera(500);
  const total4 = await pg.evaluate(() => { const R = window.CS.app.estado.res; let c = 0; for (const v of R.det.clase) if (v >= 1 && v <= 4) c++; return c * R.m.areaPixelReal / 1e4; });
  bien(total4 <= res.total + 1e-9, "con k = 4 el área no crece (" + total4.toFixed(1) + " ha)");
  await pg.$eval("#p-k", e => { e.value = "3"; e.dispatchEvent(new Event("change")); });
  await espera(300);
  // validación con muestra
  await panel("exactitud");
  await espera(200);
  await pg.click("#ex-generar");
  await espera(300);
  const nPuntos = await pg.evaluate(() => document.querySelector("#ex-contador").textContent);
  bien(/de \d+/.test(nPuntos), "genera la muestra estratificada (" + nPuntos + ")");
  for (let k = 0; k < 8; k++) { await pg.click(".ex-respuestas [data-ref='" + (k % 3 === 0 ? 1 : 0) + "']"); await espera(60); }
  bien(await pg.$eval("#ex-contador", e => /revisados 8/.test(e.textContent)), "registra las respuestas");
  if (CAP) await pg.screenshot({ path: path.join(CAP, "exactitud.png"), fullPage: true });
  // metodología
  await panel("metodologia");
  await espera(400);
  bien(await pg.$$eval("#metodologia-texto .katex", k => k.length) > 10, "la metodología muestra las ecuaciones");
  bien(await pg.$$eval("#metodologia-texto .katex-error", k => k.length) === 0, "sin errores de KaTeX");
  // celular
  await panel("cambio");
  await pg.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  await espera(500);
  const desborde = await pg.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  bien(desborde <= 1, "en el celular no hay desplazamiento horizontal (" + desborde + " px)");
  if (CAP) await pg.screenshot({ path: path.join(CAP, "celular.png"), fullPage: false });
  bien(errores.length === 0, "sin errores en la consola" + (errores.length ? ": " + errores.join(" | ") : ""));
  await nav.close();
  console.log(ok + " pruebas de interfaz correctas");
})().catch(e => { console.error(e); process.exit(1); });
