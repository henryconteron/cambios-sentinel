/* Flujo de un periodo: leer las pasadas elegidas, enmascarar nubes y hacer el compuesto de mediana. */
(function (raiz, fabrica) {
  if (typeof module === "object" && module.exports) module.exports = fabrica(require("./geo.js"), require("./lector.js"), require("./procesado.js"));
  else { raiz.CS = raiz.CS || {}; raiz.CS.flujo = fabrica(raiz.CS.geo, raiz.CS.lector, raiz.CS.procesado); }
})(typeof self !== "undefined" ? self : this, function (geo, lector, proc) {
  "use strict";

  var ESPECTRALES = ["blue", "green", "red", "nir", "swir16", "swir22"];

  function malla20(m) {
    return { epsg: m.epsg, x0: m.x0, y0: m.y0, res: m.res * 2, w: m.w >> 1, h: m.h >> 1 };
  }

  /* Recursos de 20 m para el CDI. Los ítems de Earth Search los traen como rededge3 (B07) y nir08 (B8A). */
  function conRecursosCDI(item) {
    return item.recursos.rededge3 && item.recursos.nir08;
  }

  /* Lee una pasada y devuelve {bandas, scl, util, resumen}. */
  async function leerYEnmascarar(itemsDelDia, m, opciones, avisar) {
    var claves = ESPECTRALES.concat(["scl"]);
    var b = await lector.leerPasada(itemsDelDia, m, claves, avisar);
    var n = m.w * m.h, nCDI = null;
    var cuenta = new Uint32Array(12);
    for (var i = 0; i < n; i++) if (m.mascara[i]) cuenta[b.scl[i]]++;
    var hayNubesSCL = cuenta[8] + cuenta[9] + cuenta[10] > 0;
    if (opciones.cdi !== false && hayNubesSCL && itemsDelDia.every(conRecursosCDI) && m.w >= 14 && m.h >= 14) {
      var m2 = malla20(m);
      var b2 = await lector.leerPasada(itemsDelDia, m2, ["rededge3", "nir08"], avisar);
      var b8 = proc.a20m(b.nir, m.w, m.h);
      var c = proc.cdi(b2.rededge3, b8, b2.nir08, m2.w, m2.h);
      var nc = proc.nubesCDI(c, m2.w, m2.h, { umbral: opciones.umbralCDI });
      nCDI = new Uint8Array(n);
      for (var y = 0; y < m.h; y++) {
        var y2 = Math.min(m2.h - 1, y >> 1);
        for (var x = 0; x < m.w; x++) nCDI[y * m.w + x] = nc[y2 * m2.w + Math.min(m2.w - 1, x >> 1)];
      }
    }
    var util = proc.mascaraValida(b.scl, m.w, m.h, { buffer: opciones.buffer, nubeCDI: nCDI, fmask: opciones.fmask }, b);
    var nz = 0, nu = 0;
    for (var k = 0; k < n; k++) if (m.mascara[k]) { nz++; if (util[k]) nu++; }
    var bandas = {};
    ESPECTRALES.forEach(function (k2) { bandas[k2] = b[k2]; });
    return {
      bandas: bandas, scl: b.scl, util: util,
      resumen: { fracUtil: nz ? nu / nz : 0, clasesSCL: Array.from(cuenta), liberadosCDI: util.liberados, fmask: util.fmask, conCDI: !!nCDI }
    };
  }

  /* pasadas: lista de listas de ítems (una lista por fecha). Devuelve el compuesto y el detalle. */
  async function procesarPeriodo(pasadas, m, opciones, avance) {
    opciones = opciones || {};
    var leidas = [], detalle = [];
    for (var p = 0; p < pasadas.length; p++) {
      var r = await leerYEnmascarar(pasadas[p], m, opciones, function (clave) { if (avance) avance(p, clave); });
      detalle.push({ fecha: pasadas[p][0].fecha, ids: pasadas[p].map(function (it) { return it.id; }), resumen: r.resumen });
      if (r.resumen.fracUtil >= (opciones.minUtil != null ? opciones.minUtil : 0.02)) leidas.push(r);
      else r.descartada = true;
    }
    if (!leidas.length) throw new Error("Ninguna pasada tiene píxeles despejados en la zona");
    var comp = proc.compuestoMediana(leidas, ESPECTRALES, m.w * m.h, { umbralAzul: opciones.temporal === false ? 0 : opciones.umbralAzul });
    comp.detalle = detalle;
    comp.pasadasUsadas = leidas.length;
    return comp;
  }

  return { ESPECTRALES: ESPECTRALES, leerYEnmascarar: leerYEnmascarar, procesarPeriodo: procesarPeriodo, malla20: malla20 };
});
