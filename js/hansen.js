/* Comparación con la pérdida de cobertura arbórea de Hansen et al. (2013), Global Forest Change v1.12
 * (2000–2024), capa lossyear: 0 = sin pérdida, 1–24 = año de pérdida 2001–2024. Licencia CC BY 4.0.
 * Teselas de 10° × 10° en Google Cloud Storage, celdas de 0.00025° (~28 m en Ecuador). */
(function (raiz, fabrica) {
  if (typeof module === "object" && module.exports) module.exports = fabrica(require("./geo.js"), require("./lector.js"));
  else { raiz.CS = raiz.CS || {}; raiz.CS.hansen = fabrica(raiz.CS.geo, raiz.CS.lector); }
})(typeof self !== "undefined" ? self : this, function (geo, lector) {
  "use strict";

  var VERSION = "GFC-2024-v1.12";
  var BASE = "https://storage.googleapis.com/earthenginepartners-hansen/" + VERSION + "/Hansen_" + VERSION + "_lossyear_";
  var ANIO_MAX = 2024;

  /* Nombre de la tesela que contiene (lon, lat): esquina superior izquierda, p. ej. 00N_080W. */
  function nombreTesela(lon, lat) {
    var top = Math.ceil(lat / 10) * 10 + 0, izq = Math.floor(lon / 10) * 10 + 0; // "+ 0" quita el −0
    var ns = top >= 0 ? "N" : "S", ew = izq >= 0 ? "E" : "W";
    var a = String(Math.abs(top)), b = String(Math.abs(izq));
    while (a.length < 2) a = "0" + a; while (b.length < 3) b = "0" + b;
    return a + ns + "_" + b + ew;
  }
  function url(nombre) { return BASE + nombre + ".tif"; }

  /* Lee lossyear en la malla de trabajo (vecino más próximo en grados). Devuelve Uint8Array. */
  async function leerEnMalla(m) {
    var ret = geo.reticula(m, function (x, y) { return geo.aGeografico(m.epsg, x, y); }, 16);
    var nombres = {};
    for (var f = 0; f <= m.h; f += Math.max(1, Math.floor(m.h / 8))) for (var c = 0; c <= m.w; c += Math.max(1, Math.floor(m.w / 8))) {
      var ll = ret(c, f); nombres[nombreTesela(ll[0], ll[1])] = true;
    }
    [[0, 0], [m.w, 0], [0, m.h], [m.w, m.h]].forEach(function (cf) { var ll = ret(cf[0], cf[1]); nombres[nombreTesela(ll[0], ll[1])] = true; });
    var out = new Uint8Array(m.w * m.h);
    var lista = Object.keys(nombres);
    for (var t = 0; t < lista.length; t++) {
      var dir = url(lista[t]), a = await lector.reintentar(dir, function () { return lector.abrir(dir); });
      var I = a.info;
      var lonlat = new Float64Array(2 * m.w * m.h), c0 = Infinity, c1 = -Infinity, f0 = Infinity, f1 = -Infinity;
      for (var ff = 0; ff < m.h; ff++) for (var cc = 0; cc < m.w; cc++) {
        var g = ret(cc + 0.5, ff + 0.5), u = (g[0] - I.ox) / I.rx, v = (g[1] - I.oy) / I.ry, k = ff * m.w + cc;
        lonlat[2 * k] = u; lonlat[2 * k + 1] = v;
        if (u >= 0 && v >= 0 && u < I.w && v < I.h) { if (u < c0) c0 = u; if (u > c1) c1 = u; if (v < f0) f0 = v; if (v > f1) f1 = v; }
      }
      if (c1 < c0) continue;
      var vc0 = Math.floor(c0), vf0 = Math.floor(f0), vc1 = Math.min(I.w, Math.floor(c1) + 1), vf1 = Math.min(I.h, Math.floor(f1) + 1);
      var ventana = [vc0, vf0, vc1, vf1];
      var datos = await lector.reintentar(dir, async function () {
        return (await (await lector.abrir(dir)).imagen.readRasters({ window: ventana, samples: [0], interleave: false }))[0];
      });
      var vw = vc1 - vc0;
      for (var q = 0; q < m.w * m.h; q++) {
        var uu = Math.floor(lonlat[2 * q]) - vc0, vv = Math.floor(lonlat[2 * q + 1]) - vf0;
        if (uu >= 0 && vv >= 0 && uu < vw && vv < vf1 - vf0) out[q] = datos[vv * vw + uu];
      }
    }
    return out;
  }

  /* Tabla de concordancia entre el mapa (pérdida sí/no) y Hansen (pérdida en los años [a0, a1]) dentro de
   * `zona`. Hansen marca pérdida de árboles > 5 m por año calendario; no ve minería en playas sin árboles. */
  function comparar(clase, loss, zona, a0, a1, alterada) {
    var t = { ambos: 0, soloMapa: 0, soloHansen: 0, ninguno: 0, hansenAlterada: 0 };
    var y0 = a0 - 2000, y1 = a1 - 2000;
    for (var i = 0; i < clase.length; i++) {
      if (!zona[i] || clase[i] === 255) continue;
      var mp = clase[i] >= 1 && clase[i] <= 4, hs = loss[i] > 0 && loss[i] <= ANIO_MAX - 2000 && loss[i] >= y0 && loss[i] <= y1;
      if (mp && hs) t.ambos++; else if (mp) t.soloMapa++; else if (hs) { t.soloHansen++; if (alterada && alterada[i]) t.hansenAlterada++; } else t.ninguno++;
    }
    var n = t.ambos + t.soloMapa + t.soloHansen + t.ninguno;
    t.n = n;
    t.coincidenciaMapa = t.ambos / Math.max(1, t.ambos + t.soloMapa);   // fracción del mapa que Hansen también marca
    t.coincidenciaHansen = t.ambos / Math.max(1, t.ambos + t.soloHansen); // fracción de Hansen que el mapa también marca
    return t;
  }

  return { VERSION: VERSION, ANIO_MAX: ANIO_MAX, nombreTesela: nombreTesela, url: url, leerEnMalla: leerEnMalla, comparar: comparar };
});
