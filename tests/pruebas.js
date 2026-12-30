/* Pruebas del núcleo (Node 18 o más nuevo):  node tests/pruebas.js
 * Con --red también lee datos reales de AWS (Sentinel-2, Terrain Tiles y Hansen). */
"use strict";
const assert = require("assert");
const path = require("path");
const J = p => require(path.join(__dirname, "..", "js", p));
const geo = J("geo.js"), stac = J("stac.js"), proc = J("procesado.js"), cambio = J("cambio.js"), P = J("precision.js"),
  dem = J("dem.js"), hansen = J("hansen.js"), ex = J("exportar.js"), lector = J("lector.js");
const RED = process.argv.includes("--red");
let ok = 0, grupo = "";
const bien = (c, m) => { assert.ok(c, grupo + ": " + m); ok++; };
const cerca = (a, b, tol, m) => bien(Math.abs(a - b) <= tol, m + " (" + a + " vs " + b + ")");
const titulo = t => { grupo = t; console.log("· " + t); };
const pendientes = [];

/* ------------------------------------------------------------ geo */
titulo("geo");
{
  bien(geo.epsgUTM(-77.8, -1.05) === 32718 && geo.epsgUTM(-78.5, 0.2) === 32617 && geo.epsgUTM(-80.5, -2) === 32717, "zona UTM por longitud y hemisferio");
  const xy = geo.aProyectado(32717, -81, 0); cerca(xy[0], 500000, 1e-6, "meridiano central de la zona 17 en x = 500 000");
  cerca(xy[1], 10000000, 1e-6, "ecuador en y = 10 000 000 (hemisferio sur)");
  const ida = geo.aProyectado(32717, -77.81, -1.05), vuelta = geo.aGeografico(32717, ida[0], ida[1]);
  cerca(vuelta[0], -77.81, 1e-9, "ida y vuelta lon"); cerca(vuelta[1], -1.05, 1e-9, "ida y vuelta lat");
  // factor de escala frente a la proyección: 100 m de cuadrícula hacia el este frente a la distancia en el paralelo
  for (const lon of [-81, -79.5, -78.2, -77.3]) {
    const p = geo.aProyectado(32717, lon, -1), q = geo.aGeografico(32717, p[0] + 100, p[1]);
    const a = 6378137, f = 1 / 298.257223563, e2 = f * (2 - f), phi = -1 * Math.PI / 180;
    const N = a / Math.sqrt(1 - e2 * Math.sin(phi) ** 2);
    const real = N * Math.cos(phi) * Math.abs(q[0] - lon) * Math.PI / 180;
    cerca(geo.factorEscalaUTM(p[0]), 100 / real, 2e-5, "factor de escala UTM a " + lon + "°");
  }
  const zona = { type: "Polygon", coordinates: [[[-77.835, -1.072], [-77.785, -1.072], [-77.785, -1.035], [-77.835, -1.035], [-77.835, -1.072]]] };
  const m = geo.mallaDeZona(zona, { epsg: 32717 });
  bien(m.x0 % 60 === 0 && m.y0 % 60 === 0, "origen de la malla en múltiplos de 60 m");
  // área de la máscara frente al área del polígono proyectado
  const anillo = geo.densificar(zona.coordinates[0].slice(0, 4), 50).map(c => geo.aProyectado(32717, c[0], c[1]));
  const areaPoli = Math.abs(geo.areaAnillo(anillo));
  cerca(m.pixelesZona * 100 / areaPoli, 1, 0.003, "la máscara cubre el área del polígono");
  const L = geo.poligonosDeGeoJSON({ type: "Feature", geometry: zona });
  bien(L.length === 1 && L[0][0].length === 4, "lee Feature y quita el vértice de cierre");
  bien(geo.puntoEnPoligono(0.5, 0.5, [[[0, 0], [1, 0], [1, 1], [0, 1]]]) && !geo.puntoEnPoligono(0.5, 0.5, [[[0, 0], [1, 0], [1, 1], [0, 1]], [[0.25, 0.25], [0.75, 0.25], [0.75, 0.75], [0.25, 0.75]]]), "punto en polígono con agujero");
  // retícula interpolada frente a la transformación exacta
  const r = geo.reticula(m, (x, y) => geo.aGeografico(32717, x, y), 16);
  let maxErr = 0;
  for (let k = 0; k < 200; k++) {
    const c = Math.random() * m.w, f = Math.random() * m.h;
    const a = r(c, f), b = geo.aGeografico(32717, m.x0 + c * m.res, m.y0 - f * m.res);
    maxErr = Math.max(maxErr, Math.abs(a[0] - b[0]) * 111320, Math.abs(a[1] - b[1]) * 110574);
  }
  bien(maxErr < 0.01, "retícula interpolada: error máximo " + (maxErr * 1000).toFixed(3) + " mm");
}

/* ------------------------------------------------------------ stac */
titulo("stac");
{
  const base = (props, off) => ({ id: "X", properties: Object.assign({ datetime: "2022-01-01T15:00:00Z", "s2:mgrs_tile": "17MRU", "proj:epsg": 32717, "eo:cloud_cover": 10 }, props),
    assets: Object.fromEntries(Object.keys(stac.BANDAS).map(k => [k, { href: k, "raster:bands": [{ scale: k === "scl" ? undefined : 0.0001, offset: k === "scl" ? undefined : off, nodata: 0 }] }])) });
  const a = stac.normalizarItem(base({ "s2:processing_baseline": "04.00", "earthsearch:boa_offset_applied": false }, -0.1), "sentinel-2-l2a");
  const b = stac.normalizarItem(base({ "s2:processing_baseline": "05.00", "earthsearch:boa_offset_applied": true }, -0.1), "sentinel-2-l2a");
  const c = stac.normalizarItem(base({ "s2:processing_baseline": "05.11" }, -0.1), "sentinel-2-c1-l2a");
  bien(a.recursos.red.offset === -0.1 && b.recursos.red.offset === 0 && c.recursos.red.offset === -0.1, "desplazamiento: −0.1 salvo si Earth Search ya lo aplicó");
  bien(a.completo && a.tesela === "17MRU" && a.epsg === 32717, "campos básicos");
  const it = (col, lb, seq, fecha) => Object.assign(stac.normalizarItem(base({ "s2:processing_baseline": lb, "s2:sequence": String(seq), datetime: fecha + "T15:00:00Z" }, 0), col), { id: col + lb + seq });
  const d = stac.deduplicar([it("sentinel-2-l2a", "03.01", 0, "2021-10-13"), it("sentinel-2-l2a", "05.00", 1, "2021-10-13"), it("sentinel-2-c1-l2a", "05.00", 0, "2021-10-13"), it("sentinel-2-l2a", "03.01", 0, "2021-10-18"), it("sentinel-2-l2a", "05.00", 1, "2021-10-18"), it("sentinel-2-l2a", "05.00", 2, "2021-10-18")]);
  bien(d.length === 2 && d[0].coleccion === "sentinel-2-c1-l2a" && d[1].id === "sentinel-2-l2a05.002", "una versión por tesela y fecha: C1, luego línea base y secuencia");
  const g = stac.agruparPorFecha(d);
  bien(g.length === 2 && g[0].fecha === "2021-10-13", "agrupa por fecha");
}

titulo("stac (búsqueda simulada)");
pendientes.push((async () => {
  const feat = (id, nubes, col) => ({ id, collection: col, properties: { datetime: "2022-0" + (id % 9 + 1) + "-01T15:00:00Z", "s2:mgrs_tile": "17MRU" + (id % 3), "proj:epsg": 32717, "eo:cloud_cover": nubes }, assets: Object.fromEntries(Object.keys(stac.BANDAS).map(k => [k, { href: k + id }])) });
  const geom = { type: "Polygon", coordinates: [[[-77.8, -1.1], [-77.7, -1.1], [-77.7, -1.0], [-77.8, -1.0], [-77.8, -1.1]]] };
  let llamadas = [];
  const fetchPOST = async (url, init) => {
    llamadas.push(init && init.method);
    const b = JSON.parse(init.body), col = b.collections[0];
    if (col !== "sentinel-2-l2a") return { ok: true, json: async () => ({ features: [], links: [] }) };
    if (!b.next) return { ok: true, json: async () => ({ features: [feat(1, 10, col), feat(2, 20, col)], links: [{ rel: "next", method: "POST", href: url, body: { next: "t2" }, merge: true }] }) };
    return { ok: true, json: async () => ({ features: [feat(3, 30, col)], links: [] }) };
  };
  const r = await stac.buscar(geom, "2022-01-01", "2022-12-31", { nubesMax: 80 }, fetchPOST);
  bien(r.length === 3 && llamadas.filter(m => m === "POST").length === 3, "POST con paginación (token next)");
  const fetchCORS = async (url, init) => {
    if (init && init.method === "POST") throw new TypeError("Failed to fetch");
    bien(/bbox=-77\.800000,-1\.100000,-77\.700000,-1\.000000/.test(url), "GET con la caja de la zona");
    const col = /collections=([^&]+)/.exec(url)[1];
    return { ok: true, json: async () => ({ features: col === "sentinel-2-l2a" ? [feat(4, 10, col), feat(5, 95, col)] : [], links: [] }) };
  };
  const r2 = await stac.buscar(geom, "2022-01-01", "2022-12-31", { nubesMax: 80 }, fetchCORS);
  bien(r2.length === 1 && r2[0].id === 4, "si el POST falla por red o CORS, busca por GET y filtra la nubosidad");
})());

/* ------------------------------------------------------------ procesado */
titulo("procesado");
{
  const w = 40, h = 30, n = w * h, scl = new Uint8Array(n).fill(4);
  scl[5 * w + 5] = 9; scl[20 * w + 30] = 3; scl[0] = 0;
  const u = proc.mascaraValida(scl, w, h, {});
  bien(u[5 * w + 5] === 0 && u[20 * w + 30] === 0 && u[0] === 0 && u[10 * w + 10] === 1, "SCL: nube, sombra y sin dato fuera");
  const u2 = proc.mascaraValida(scl, w, h, { buffer: 3 });
  bien(u2[5 * w + 8] === 0 && u2[5 * w + 9] === 1 && u2[7 * w + 7] === 0 && u2[8 * w + 8] === 1, "búfer circular de 3 píxeles");
  const conf = new Uint8Array(n); // CDI no confirma la nube -> se rescata
  const u3 = proc.mascaraValida(scl, w, h, { nubeCDI: conf });
  bien(u3[5 * w + 5] === 1 && u3.liberados === 1, "nube de SCL sin paralaje se trata como superficie brillante");
  // dilatación exacta frente a fuerza bruta
  const mk = new Uint8Array(n); for (let i = 0; i < 25; i++) mk[Math.floor(Math.random() * n)] = 1;
  const dil = proc.dilatar(mk, w, h, 4); let igual = true;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let cerca2 = 0; for (let yy = 0; yy < h; yy++) for (let xx = 0; xx < w; xx++) if (mk[yy * w + xx] && (xx - x) ** 2 + (yy - y) ** 2 <= 16) cerca2 = 1;
    if (cerca2 !== dil[y * w + x]) igual = false;
  }
  bien(igual, "transformada de distancia exacta = fuerza bruta");
  // mediana y prueba multitemporal
  const mkP = (azul, util) => ({ bandas: { blue: Int16Array.of(azul), green: Int16Array.of(500), red: Int16Array.of(300), nir: Int16Array.of(3000), swir16: Int16Array.of(1500), swir22: Int16Array.of(700) }, util: Uint8Array.of(util) });
  const cmp = proc.compuestoMediana([mkP(200, 1), mkP(250, 1), mkP(1500, 1), mkP(300, 0)], ["blue", "red"], 1);
  bien(cmp.n[0] === 2 && cmp.bandas.blue[0] === 225 && cmp.descartes === 1, "mediana sin la observación brumosa (azul > mínimo + 0.03)");
  const cmp2 = proc.compuestoMediana([mkP(200, 1), mkP(250, 1), mkP(1500, 1)], ["blue"], 1, { umbralAzul: 0 });
  bien(cmp2.bandas.blue[0] === 250 && cmp2.n[0] === 3, "sin prueba multitemporal: mediana de las tres");
  bien(proc.medianaPequena(Int16Array.of(5, 1, 3, 2), 4) === 3 && proc.medianaPequena(Int16Array.of(9, 1, 3), 3) === 3, "mediana pequeña par e impar");
  // índices
  const b = { nir: Int16Array.of(3000, proc.SIN_DATO), red: Int16Array.of(500, 400), green: Int16Array.of(600, 0), swir16: Int16Array.of(1500, 0), swir22: Int16Array.of(800, 0), blue: Int16Array.of(300, 0) };
  const nd = proc.calcularIndice("ndvi", b, 2);
  cerca(nd[0], 2500 / 3500, 1e-6, "NDVI"); bien(isNaN(nd[1]), "NDVI sin dato = NaN");
  cerca(proc.calcularIndice("mndwi", b, 2)[0], -900 / 2100, 1e-6, "MNDWI");
  cerca(proc.calcularIndice("nbr", b, 2)[0], 2200 / 3800, 1e-6, "NBR");
  // Fmask: nube blanca sí, arena y bosque no
  const esp = (B, G, R, N, S1, S2) => ({ blue: [B], green: [G], red: [R], nir: [N], swir16: [S1], swir22: [S2] });
  bien(proc.nubePotencialFmask(esp(3000, 3000, 2900, 3500, 2800, 2000), 0), "Fmask: cúmulo blanco es nube potencial");
  bien(!proc.nubePotencialFmask(esp(900, 1100, 1400, 2000, 2600, 2200), 0), "Fmask: arena de río no (falla HOT)");
  bien(!proc.nubePotencialFmask(esp(200, 450, 250, 3400, 1500, 700), 0), "Fmask: bosque no");
  // CDI: parche con paralaje (B8 desplazado) frente a suelo homogéneo
  const W2 = 30, H2 = 30, b7 = new Int16Array(W2 * H2), b8 = new Int16Array(W2 * H2), b8a = new Int16Array(W2 * H2);
  for (let y = 0; y < H2; y++) for (let x = 0; x < W2; x++) {
    const i = y * W2 + x, ruido = ((x * 7 + y * 13) % 5) * 10;
    const nubeA = x >= 10 && x < 20 && y >= 10 && y < 20, nubeB = x >= 12 && x < 22 && y >= 10 && y < 20; // B8 ve la nube corrida
    b8a[i] = (nubeA ? 5000 : 2000) + ruido; b7[i] = (nubeA ? 5000 : 1800) + ruido; b8[i] = (nubeB ? 5000 : 2100) + ruido;
  }
  const c = proc.cdi(b7, b8, b8a, W2, H2), nc = proc.nubesCDI(c, W2, H2);
  bien(nc[15 * W2 + 11] === 1 || nc[15 * W2 + 19] === 1, "CDI marca el borde con paralaje");
  bien(nc[3 * W2 + 3] === 0, "CDI no marca el suelo homogéneo");
}

/* ------------------------------------------------------------ cambio */
titulo("cambio");
{
  const r = cambio.robusta([1, 2, 3, 4, 100]);
  bien(r.mediana === 3 && r.mad === 1 && Math.abs(r.sigmaRobusta - 1.4826) < 1e-9, "mediana y MAD");
  // Otsu en una mezcla bimodal
  const v = []; let s = 7;
  const azar = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  const normal = () => Math.sqrt(-2 * Math.log(azar())) * Math.cos(2 * Math.PI * azar());
  for (let i = 0; i < 6000; i++) v.push(i < 4000 ? 0 + 0.05 * normal() : -0.6 + 0.05 * normal());
  const ot = cambio.otsu(v, 256);
  bien(ot.umbral > -0.45 && ot.umbral < -0.15 && ot.eta > 0.8, "Otsu separa dos modos (umbral " + ot.umbral.toFixed(3) + ", η " + ot.eta.toFixed(2) + ")");
  // detección sintética
  const w = 60, h = 40, n = w * h;
  const A = { ndvi: new Float32Array(n), nbr: new Float32Array(n), mndwi: new Float32Array(n) };
  const B = { ndvi: new Float32Array(n), nbr: new Float32Array(n), mndwi: new Float32Array(n) };
  const zona = new Uint8Array(n).fill(1), pend = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = i % w, y = Math.floor(i / w);
    A.ndvi[i] = 0.85 + 0.02 * normal(); B.ndvi[i] = A.ndvi[i] - 0.05 + 0.02 * normal(); A.mndwi[i] = -0.5; B.mndwi[i] = -0.5;
    if (x >= 5 && x < 15 && y >= 5 && y < 15) { B.ndvi[i] = 0.1; }               // suelo nuevo (100 px)
    if (x >= 20 && x < 30 && y >= 5 && y < 15) { B.ndvi[i] = 0.05; B.mndwi[i] = 0.3; } // agua nueva
    if (x >= 35 && x < 45 && y >= 5 && y < 15) { B.ndvi[i] = 0.1; pend[i] = 35; }   // en ladera
    if (x >= 5 && x < 15 && y >= 25 && y < 35) { B.ndvi[i] = 0.35; }              // pérdida parcial
    if (x >= 50 && x < 52 && y >= 30 && y < 32) { B.ndvi[i] = 0.1; }              // 4 px: bajo la UMC
    if (x >= 20 && x < 30 && y >= 25 && y < 35) { B.ndvi[i] = 0.62; }             // bruma: baja pero sigue > 0.5
    if (x >= 40 && x < 50 && y >= 25 && y < 35) { A.ndvi[i] = 0.3; B.ndvi[i] = 0.05; } // ya era suelo/pasto
  }
  const d = cambio.detectar(A, B, zona, w, h, { umcPx: 10 }, pend);
  const cnt = [0, 0, 0, 0, 0]; for (const c of d.clase) if (c <= 4) cnt[c]++;
  bien(cnt[2] === 100 && cnt[4] === 100 && cnt[3] === 100 && cnt[1] === 100, "clases suelo, agua, ladera y parcial (" + cnt.join(",") + ")");
  bien(d.parches === 4, "4 parches; el de 4 px cae por la UMC");
  cerca(d.estad.mediana, -0.05, 0.01, "la mediana sigue el corrimiento general");
  const sens = cambio.sensibilidad(A, B, zona, w, h, {}, pend, [-0.9, -0.3, -0.1]);
  bien(sens[0].pixeles <= sens[1].pixeles && sens[1].pixeles <= sens[2].pixeles, "sensibilidad monótona con el umbral");
  bien(d.omitidos === 0, "sin omisiones cuando el cambio ocupa una parte pequeña de la zona");
  // Bajó y sigue verde: NDVI de 0.85 a 0.62. Con el NBR igual es bruma; si el NBR también cae, rebrote o daño.
  bien(d.alteradaPx === 0, "la bruma, con el NBR igual, no se marca como alterada");
  const An = Object.assign({}, A, { nbr: new Float32Array(n).fill(0.6) }), Bn = Object.assign({}, B, { ndvi: B.ndvi.slice(), nbr: new Float32Array(n).fill(0.6) });
  const bloque = (x0, x1, y0, y1, nd, nb) => { for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { Bn.ndvi[y * w + x] = nd; Bn.nbr[y * w + x] = nb; } };
  bloque(20, 30, 25, 35, 0.62, 0.4);                       // 100 px: tala que ya rebrota
  bloque(33, 36, 36, 38, 0.62, 0.4);                       // 6 px sueltos: bajo la unidad mínima
  bloque(15, 17, 5, 15, 0.62, 0.4);                        // 20 px pegados al suelo nuevo: borde del claro
  bloque(52, 58, 20, 26, 0.62, 0.52);                      // el NBR baja solo 0.08
  const dn = cambio.detectar(An, Bn, zona, w, h, { umcPx: 10 }, pend), en = (x, y) => dn.alterada[y * w + x];
  bien(dn.alteradaPx === 120 && en(25, 30) === 1 && en(16, 10) === 1 && !en(34, 36) && !en(55, 22), "bajó y sigue verde: parche y borde sí; suelto y NBR leve no (" + dn.alteradaPx + " px)");
  bien(dn.clase.every((c, i) => c === d.clase[i]), "y las clases de pérdida no cambian");
  // cambio en el 60 % de la zona: la mediana ya es cambio y el umbral robusto no sirve
  const A6 = { ndvi: new Float32Array(n), mndwi: new Float32Array(n).fill(-0.5) }, B6 = { ndvi: new Float32Array(n), mndwi: new Float32Array(n).fill(-0.5) };
  for (let i = 0; i < n; i++) { A6.ndvi[i] = 0.8 + 0.02 * normal(); B6.ndvi[i] = (i < 0.6 * n ? 0.1 : 0.8) + 0.02 * normal(); }
  const r6 = cambio.detectar(A6, B6, zona, w, h, { umcPx: 10 }), o6 = cambio.detectar(A6, B6, zona, w, h, { umcPx: 10, metodo: "otsu" });
  const area = q => q.clase.reduce((a, c) => a + (c >= 1 && c <= 4 ? 1 : 0), 0) / n;
  bien(area(r6) < 0.05 && r6.omitidos / n > 0.55, "con el 60 % cambiado el umbral robusto falla y lo delata (" + (100 * r6.omitidos / n).toFixed(0) + " % omitido)");
  bien(area(o6) > 0.55 && o6.omitidos / n < 0.01, "Otsu sí lo detecta (" + (100 * area(o6)).toFixed(0) + " %)");
  // componentes frente a etiquetado por inundación
  const mk = new Uint8Array(50 * 50); for (let i = 0; i < mk.length; i++) mk[i] = azar() < 0.35 ? 1 : 0;
  const comp = cambio.componentes(mk, 50, 50, v2 => v2 === 1);
  const vis = new Int32Array(mk.length); let k = 0;
  for (let i = 0; i < mk.length; i++) if (mk[i] && !vis[i]) {
    k++; const pila = [i]; vis[i] = k;
    while (pila.length) { const p = pila.pop(), x = p % 50, y = (p - x) / 50;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= 50 || yy >= 50) continue; const q = yy * 50 + xx; if (mk[q] && !vis[q]) { vis[q] = k; pila.push(q); } } }
  }
  let mismo = comp.n === k;
  const mapa = {}; for (let i = 0; i < mk.length; i++) if (mk[i]) { const a = comp.etiquetas[i], b2 = vis[i]; if (mapa[a] == null) mapa[a] = b2; else if (mapa[a] !== b2) mismo = false; }
  bien(mismo, "componentes de 8 vecinos = inundación (" + k + " parches)");
  // polígonos: área, orientación, diagonal y agujero
  const pol = (filas) => { const hh = filas.length, ww = filas[0].length, m2 = new Uint8Array(ww * hh); filas.forEach((f, y) => [...f].forEach((ch, x) => m2[y * ww + x] = ch === "#" ? 1 : 0)); return { r: cambio.poligonizar(m2, ww, hh), px: m2.reduce((a, b2) => a + b2, 0) }; };
  const t1 = pol(["####", "#..#", "####"]);
  bien(t1.r.length === 1 && t1.r[0].hoyos.length === 1 && t1.r[0].areaPx === t1.px, "anillo con agujero, área = píxeles");
  bien(cambio.areaFirmada(t1.r[0].exterior) > 0 && cambio.areaFirmada(t1.r[0].hoyos[0]) < 0, "exterior antihorario, agujero horario");
  const t2 = pol(["#.", ".#"]);
  bien(t2.r.length === 2 && t2.r.every(p => p.areaPx === 1), "píxeles en diagonal: dos anillos sin cruces");
  const t3 = pol(["##.", "#.#", ".##"]);
  bien(t3.r.reduce((a, p) => a + p.areaPx, 0) === t3.px, "forma con contactos diagonales conserva el área");
  // aleatorio: suma de áreas = píxeles y vértices únicos por anillo
  let todoBien = true;
  for (let rep = 0; rep < 30; rep++) {
    const ww = 12, hh = 9, m3 = new Uint8Array(ww * hh); for (let i = 0; i < m3.length; i++) m3[i] = azar() < 0.5 ? 1 : 0;
    const r3 = cambio.poligonizar(m3, ww, hh), px = m3.reduce((a, b2) => a + b2, 0);
    if (r3.reduce((a, p) => a + p.areaPx, 0) !== px) todoBien = false;
    r3.forEach(p => [p.exterior].concat(p.hoyos).forEach(an => { const s2 = new Set(an.map(q => q.join())); if (s2.size !== an.length) todoBien = false; }));
  }
  bien(todoBien, "30 máscaras aleatorias: área exacta y anillos simples");
}

/* ------------------------------------------------------------ precisión (Olofsson et al., 2014) */
titulo("precisión");
{
  const n = [[66, 0, 5, 4], [0, 55, 8, 12], [1, 0, 153, 11], [2, 1, 9, 313]];
  const A = [200000, 150000, 3200000, 6450000].map(x => x * 0.09);
  const r = P.estimar(n, A);
  const ref = [[21158, 6158], [11686, 3756], [285770, 15510], [581386, 16282]];
  ref.forEach((x, i) => { cerca(Math.round(r.area[i]), x[0], 0, "área clase " + (i + 1) + " = tabla de Olofsson et al."); cerca(Math.round(r.ic[i]), x[1], 0, "IC 95 % clase " + (i + 1)); });
  cerca(r.UA[0], 0.88, 0.0005, "exactitud del usuario, deforestación"); cerca(r.PA[0], 0.75, 0.002, "exactitud del productor, deforestación");
  cerca(r.OA, 0.947, 0.0005, "exactitud global");
  // intervalos con previa de Jeffreys: cuantiles de Beta(41.5, 5.5) y Beta(1.5, 97.5) calculados con SciPy
  const I = P.intervalos([[97, 1], [5, 41]], [13576, 76.7]);
  cerca(I.UA[1][0], 0.77807, 0.004, "Jeffreys: exactitud del usuario, límite inferior"); cerca(I.UA[1][1], 0.95729, 0.004, "Jeffreys: exactitud del usuario, límite superior");
  cerca(I.area[1][0], 82.54, 4, "Jeffreys: área, límite inferior"); cerca(I.area[1][1], 701.68, 20, "Jeffreys: área, límite superior");
  bien(P.intervalos([[100, 0], [5, 45]], [13500, 77]).area[1][0] > 0, "sin omisiones en la muestra el límite inferior sigue siendo positivo");
  bien(P.tamanoMuestra([0.02, 0.015, 0.32, 0.645], [0.7, 0.6, 0.9, 0.95], 0.01) === 641, "tamaño de muestra = 641 (ejemplo del artículo)");
  const rep = P.repartir(641, [0.02, 0.015, 0.32, 0.645], 75);
  bien(rep[0] === 75 && rep[1] === 75 && rep.reduce((a, b) => a + b, 0) === 641, "reparto con mínimo por estrato");
  const est = new Uint8Array(10000); for (let i = 0; i < 300; i++) est[i * 7] = 1;
  const mu = P.muestrear(est, [50, 50], 3), cuenta = [0, 0];
  mu.puntos.forEach(p => { cuenta[p.estrato]++; bien(est[p.indice] === p.estrato, "punto en su estrato"); });
  bien(cuenta[0] === 50 && cuenta[1] === 50 && new Set(mu.puntos.map(p => p.indice)).size === 100, "muestra estratificada sin repetidos");
  const mu2 = P.muestrear(est, [50, 50], 3);
  bien(JSON.stringify(mu2.puntos) === JSON.stringify(mu.puntos), "reproducible con la misma semilla");
}

/* ------------------------------------------------------------ dem, hansen, exportar */
titulo("dem");
{
  cerca(dem.decodificar(128, 0, 0), 0, 1e-9, "Terrarium: 128,0,0 = 0 m"); cerca(dem.decodificar(129, 244, 128), 500.5, 1e-9, "Terrarium: 129,244,128 = 500.5 m");
  const w = 5, h = 5, E = new Float64Array(25); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) E[y * w + x] = 0.5 * x * 30 + 0.2 * y * 30;
  cerca(dem.pendienteHorn(E, w, h, 30)[12], Math.atan(Math.hypot(0.5, 0.2)) * 180 / Math.PI, 1e-9, "Horn en un plano");
  const px = dem.lonLatAPixelMundo(0, 0, 1); bien(px[0] === 256 && px[1] === 256, "píxel de mundo en (0,0) z1");
}
titulo("hansen");
{
  bien(hansen.nombreTesela(-77.8, -1.05) === "00N_080W" && hansen.nombreTesela(-78.5, 0.3) === "10N_080W" && hansen.nombreTesela(-90.5, -0.7) === "00N_100W", "nombres de teselas");
  const ta = hansen.comparar(Uint8Array.of(2, 0, 0, 0), Uint8Array.of(22, 22, 22, 5), Uint8Array.of(1, 1, 1, 1), 2021, 2022, Uint8Array.of(0, 1, 0, 1));
  bien(ta.soloHansen === 2 && ta.hansenAlterada === 1, "lo que solo marca Hansen y sigue verde");
  const t = hansen.comparar(Uint8Array.of(2, 2, 0, 0, 255), Uint8Array.of(21, 0, 22, 5, 21), Uint8Array.of(1, 1, 1, 1, 1), 2021, 2022);
  bien(t.ambos === 1 && t.soloMapa === 1 && t.soloHansen === 1 && t.ninguno === 1, "tabla de concordancia");
}
titulo("exportar");
{
  const zona = { type: "Polygon", coordinates: [[[-77.81, -1.06], [-77.80, -1.06], [-77.80, -1.05], [-77.81, -1.05], [-77.81, -1.06]]] };
  const m = geo.mallaDeZona(zona, { epsg: 32717 }), clase = new Uint8Array(m.w * m.h);
  for (let y = 10; y < 30; y++) for (let x = 10; x < 25; x++) clase[y * m.w + x] = x < 15 ? 4 : 2;
  for (let y = 15; y < 18; y++) for (let x = 18; x < 21; x++) clase[y * m.w + x] = 0; // agujero
  const gj = ex.geojsonCambio({ clase }, m);
  bien(gj.features.length === 1 && gj.features[0].geometry.coordinates.length === 2, "un parche con agujero");
  const f = gj.features[0], xy = f.geometry.coordinates.map(an => an.slice(0, -1).map(c => geo.aProyectado(32717, c[0], c[1])));
  const area = geo.areaAnillo(xy[0]) + geo.areaAnillo(xy[1]);
  cerca(area / (f.properties.pixeles * 100), 1, 2e-3, "área del polígono = píxeles (coordenadas a 7 decimales)");
  bien(f.properties.clase === "suelo" && f.properties.ha_agua > 0, "clase mayoritaria y área por clase");
  bien(ex.csv([["a", "b,c"], [1, 'x"y']]) === 'a,"b,c"\n1,"x""y"\n', "CSV con comillas");
}

/* ------------------------------------------------------------ lector (GeoTIFF sintético) */
titulo("lector");
pendientes.push((async () => {
  const GT = await import(path.join(__dirname, "..", "vendor", "geotiff.min.js")).then(m => m.default || m).catch(() => null) || require(path.join(__dirname, "..", "vendor", "geotiff.min.js"));
  // imagen 20 m de 50 × 40 en UTM 17S con valores = 1000 + col + 100·fila
  const W = 50, H = 40, vals = new Uint16Array(W * H);
  for (let f = 0; f < H; f++) for (let c = 0; c < W; c++) vals[f * W + c] = 1000 + c + 100 * f;
  const ox = 864000, oy = 9884040;
  const buf = await GT.writeArrayBuffer(vals, { height: H, width: W, ModelPixelScale: [20, 20, 0], ModelTiepoint: [0, 0, 0, ox, oy, 0], GTModelTypeGeoKey: 1, GTRasterTypeGeoKey: 1, ProjectedCSTypeGeoKey: 32717, BitsPerSample: [16], SampleFormat: [1] });
  const url = "data:image/tiff;base64," + Buffer.from(buf).toString("base64");
  lector.configurar({ fromUrl: async () => GT.fromArrayBuffer(buf) }); // la prueba no usa red
  const m = { epsg: 32717, x0: ox + 120, y0: oy - 60, res: 10, w: 30, h: 20 };
  const r = await lector.leerEnMalla(url, m);
  let bienL = true;
  for (let f = 0; f < m.h; f++) for (let c = 0; c < m.w; c++) {
    const col = Math.floor((m.x0 + (c + 0.5) * 10 - ox) / 20), fil = Math.floor((oy - (m.y0 - (f + 0.5) * 10)) / 20);
    if (r[f * m.w + c] !== vals[fil * W + col]) bienL = false;
  }
  bien(bienL, "ventana de 20 m llevada a 10 m por vecino más próximo");
  const m2 = { epsg: 32717, x0: ox - 100, y0: oy + 100, res: 10, w: 20, h: 20 };
  const r2 = await lector.leerEnMalla(url, m2);
  bien(r2[0] === 0 && r2[19 * 20 + 19] === vals[Math.floor(85 / 20) * W + Math.floor(95 / 20)], "fuera de la imagen = 0, dentro = valor");
  // otra proyección: la malla en 18S sobre la imagen en 17S
  const llc = geo.aGeografico(32717, ox + 500, oy - 400), p18 = geo.aProyectado(32718, llc[0], llc[1]);
  const m3 = { epsg: 32718, x0: Math.round(p18[0]), y0: Math.round(p18[1]), res: 10, w: 5, h: 5 };
  const r3 = await lector.leerEnMalla(url, m3);
  const ll = geo.aGeografico(32718, m3.x0 + 25, m3.y0 - 25), p = geo.aProyectado(32717, ll[0], ll[1]);
  bien(r3[2 * 5 + 2] === vals[Math.floor((oy - p[1]) / 20) * W + Math.floor((p[0] - ox) / 20)], "reproyección entre zonas UTM");

  // Un servidor que corta conexiones: la lectura se repite y da lo mismo. Si no vuelve, el error sale.
  let veces = 0, caido = false;
  const srv = require("http").createServer((q, z) => {
    veces++;
    if (caido || veces === 1 || veces === 3 || veces === 5) return q.socket.destroy();
    const g = /bytes=(\d+)-(\d+)/.exec(q.headers.range || ""), a = g ? +g[1] : 0, b = g ? Math.min(+g[2], buf.byteLength - 1) : buf.byteLength - 1;
    z.writeHead(206, { "Content-Range": "bytes " + a + "-" + b + "/" + buf.byteLength, "Content-Length": b - a + 1 }); z.end(Buffer.from(buf).subarray(a, b + 1));
  });
  await new Promise(r => srv.listen(0, "127.0.0.1", r));
  const local = "http://127.0.0.1:" + srv.address().port + "/x.tif";
  lector.configurar(GT, { esperas: [5, 5, 5] }); lector.olvidar();
  const r4 = await lector.leerEnMalla(local, m);
  bien(veces > 3 && r4.every((x, i) => x === r[i]), "la lectura aguanta conexiones cortadas (" + veces + " peticiones)");
  caido = true; lector.olvidar(); veces = 10;
  const fallo = await lector.leerEnMalla(local, m).then(() => null, e => e);
  bien(fallo && veces === 14, "tras tres repeticiones avisa del error (" + (veces - 10) + " intentos)");
  lector.configurar(GT, { esperas: [1000, 3000, 8000] }); lector.olvidar();
  srv.closeAllConnections(); srv.close();
})());

/* ------------------------------------------------------------ con red */
if (RED) pendientes.push(Promise.all(pendientes.slice()).then(async () => {
  process.env.NODE_USE_ENV_PROXY = process.env.NODE_USE_ENV_PROXY || "1";
  titulo("red");
  const GT = require(path.join(__dirname, "..", "vendor", "geotiff.min.js"));
  lector.configurar(GT); lector.olvidar();
  const zona = { type: "Polygon", coordinates: [[[-77.70, -1.17], [-77.66, -1.17], [-77.66, -1.13], [-77.70, -1.13], [-77.70, -1.17]]] };
  const m = geo.mallaDeZona(zona, { epsg: 32717 });
  const base = "https://sentinel-cogs.s3.us-west-2.amazonaws.com/sentinel-s2-l2a-cogs/17/M/RU/2021/10/";
  const med = async u => { const r = await lector.leerEnMalla(u, m); const v = Array.from(r).filter(x => x > 0).sort((a, b) => a - b); return v[v.length >> 1]; };
  const v0 = await med(base + "S2A_17MRU_20211013_0_L2A/B04.tif"), v1 = await med(base + "S2A_17MRU_20211013_1_L2A/B04.tif");
  const c1 = await med("https://e84-earth-search-sentinel-data.s3.us-west-2.amazonaws.com/sentinel-2-c1-l2a/17/M/RU/2021/10/S2A_T17MRU_20211013T153809_L2A/B04.tif");
  cerca(v1 - v0, 0, 30, "versión 05.00 (_1) con el desplazamiento ya restado: ND ≈ versión 03.01");
  cerca(c1 - v0, 1000, 30, "Colección 1: ND = versión 03.01 + 1000");
  const loss = await hansen.leerEnMalla(m);
  bien(loss.some(x => x > 0) && loss.every(x => x <= 24), "Hansen lossyear leído (0–24)");
  const cargar = (z, x, y) => fetch(dem.urlTesela(z, x, y)).then(r => r.arrayBuffer()).then(b => ({ data: require(path.join(process.env.NODE_PATH || "", "pngjs")).PNG.sync.read(Buffer.from(b)).data }));
  const d = await dem.elevacionEnMalla(m, cargar);
  const e = Array.from(d.elevacion).sort((a, b) => a - b);
  bien(e[e.length >> 1] > 300 && e[e.length >> 1] < 900, "elevación cerca de Tena (" + e[e.length >> 1].toFixed(0) + " m)");
}));

Promise.all(pendientes).then(() => { console.log(ok + " pruebas correctas"); }).catch(e => { console.error(e); process.exit(1); });
