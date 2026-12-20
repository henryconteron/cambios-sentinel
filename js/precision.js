/* Exactitud y área con muestreo aleatorio estratificado (Olofsson et al., 2013, 2014; Stehman, 2013).
 * El mapa define los estratos; una muestra de puntos se revisa a mano (referencia) y con la matriz de
 * error se estiman exactitudes y un área corregida con su intervalo de confianza. */
(function (raiz, fabrica) {
  if (typeof module === "object" && module.exports) module.exports = fabrica();
  else { raiz.CS = raiz.CS || {}; raiz.CS.precision = fabrica(); }
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  /* n: matriz de conteos de la muestra, filas = clase del mapa i, columnas = clase de referencia j.
   * A: área (o píxeles) de cada clase en el mapa. z: 1.96 para 95 %.
   * Ecuaciones de Olofsson et al. (2014): p̂ij = Wi nij/ni· (ec. 4); UA, PA y OA (ec. 2–3, 5–7 y 9);
   * área p̂·k = Σ Wi nik/ni· (ec. 9) con S(p̂·k) = √Σ Wi² (nik/ni·)(1 − nik/ni·)/(ni· − 1) (ec. 10). */
  function estimar(n, A, z) {
    z = z || 1.96;
    var q = n.length, Atot = A.reduce(function (s, a) { return s + a; }, 0);
    var W = A.map(function (a) { return a / Atot; });
    var ni = n.map(function (f) { return f.reduce(function (s, v) { return s + v; }, 0); });
    var p = n.map(function (f, i) { return f.map(function (v) { return ni[i] ? W[i] * v / ni[i] : 0; }); });
    var pj = []; for (var j = 0; j < q; j++) { var s = 0; for (var i = 0; i < q; i++) s += p[i][j]; pj.push(s); }
    var OA = 0; for (var k = 0; k < q; k++) OA += p[k][k];
    var UA = n.map(function (f, i) { return ni[i] ? f[i] / ni[i] : NaN; });
    var PA = pj.map(function (s, j) { return s > 0 ? p[j][j] / s : NaN; });
    var seUA = UA.map(function (u, i) { return ni[i] > 1 ? Math.sqrt(u * (1 - u) / (ni[i] - 1)) : NaN; });
    var vOA = 0; for (var i2 = 0; i2 < q; i2++) if (ni[i2] > 1) vOA += W[i2] * W[i2] * UA[i2] * (1 - UA[i2]) / (ni[i2] - 1);
    var seP = pj.map(function (_, k2) {
      var v = 0;
      for (var i3 = 0; i3 < q; i3++) if (ni[i3] > 1) { var f = n[i3][k2] / ni[i3]; v += W[i3] * W[i3] * f * (1 - f) / (ni[i3] - 1); }
      return Math.sqrt(v);
    });
    /* Varianza de la exactitud del productor (Olofsson et al., 2014, ec. 7; de Card, 1982). */
    var sePA = pj.map(function (_, j2) {
      var Nj = 0; for (var i4 = 0; i4 < q; i4++) if (ni[i4]) Nj += A[i4] / ni[i4] * n[i4][j2];
      if (!(Nj > 0)) return NaN;
      var P = PA[j2], U = UA[j2];
      var t1 = ni[j2] > 1 ? A[j2] * A[j2] * (1 - P) * (1 - P) * U * (1 - U) / (ni[j2] - 1) : 0;
      var t2 = 0;
      for (var i5 = 0; i5 < q; i5++) if (i5 !== j2 && ni[i5] > 1) { var f2 = n[i5][j2] / ni[i5]; t2 += A[i5] * A[i5] * f2 * (1 - f2) / (ni[i5] - 1); }
      return Math.sqrt((t1 + P * P * t2) / (Nj * Nj));
    });
    return {
      W: W, ni: ni, p: p, OA: OA, seOA: Math.sqrt(vOA), UA: UA, seUA: seUA, PA: PA, sePA: sePA,
      proporcion: pj, seProporcion: seP,
      area: pj.map(function (x) { return x * Atot; }),
      ic: seP.map(function (s) { return z * s * Atot; }),
      areaMapa: A.slice()
    };
  }

  /* Tamaño de muestra total (Olofsson et al., 2014, ec. 13; Cochran, 1977):
   * n = (Σ Wi Si / S(Ô))², con Si = √(Ui(1 − Ui)) y Ui la exactitud del usuario esperada. */
  function tamanoMuestra(W, Uesperada, seObjetivo) {
    var s = 0; for (var i = 0; i < W.length; i++) s += W[i] * Math.sqrt(Uesperada[i] * (1 - Uesperada[i]));
    return Math.ceil(Math.pow(s / seObjetivo, 2));
  }

  /* Reparto: al menos `minimo` por estrato (Olofsson et al., 2014, recomiendan 50–100 en los estratos de
   * cambio, que son raros) y el resto proporcional al área. */
  function repartir(nTotal, W, minimo) {
    var q = W.length, n = W.map(function (w) { return Math.max(minimo, Math.round(w * nTotal)); });
    var exceso = n.reduce(function (s, v) { return s + v; }, 0) - nTotal;
    if (exceso > 0) {
      // quitar del estrato más grande sin bajar del mínimo
      var mayor = 0; for (var i = 1; i < q; i++) if (W[i] > W[mayor]) mayor = i;
      n[mayor] = Math.max(minimo, n[mayor] - exceso);
    }
    return n;
  }

  /* Generador pseudoaleatorio reproducible (mulberry32). */
  function azar(semilla) {
    var a = semilla >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /* Muestra aleatoria estratificada sin reemplazo: `estrato` (Uint8: índice de estrato, 255 = fuera).
   * Devuelve [{indice, estrato}] con `porEstrato[e]` puntos (o todos si hay menos). Algoritmo de
   * reservorio (Vitter, 1985) en una pasada. */
  function muestrear(estrato, porEstrato, semilla) {
    var r = azar(semilla || 1), q = porEstrato.length;
    var res = [], vistos = new Array(q).fill(0);
    for (var e = 0; e < q; e++) res.push([]);
    for (var i = 0; i < estrato.length; i++) {
      var s = estrato[i]; if (s >= q) continue;
      vistos[s]++;
      if (res[s].length < porEstrato[s]) res[s].push(i);
      else { var j = Math.floor(r() * vistos[s]); if (j < porEstrato[s]) res[s][j] = i; }
    }
    var out = [];
    res.forEach(function (lista, e2) { lista.forEach(function (idx) { out.push({ indice: idx, estrato: e2 }); }); });
    // barajar para que la revisión no vaya estrato por estrato
    for (var k = out.length - 1; k > 0; k--) { var m = Math.floor(r() * (k + 1)); var t = out[k]; out[k] = out[m]; out[m] = t; }
    return { puntos: out, tamanosEstrato: vistos };
  }

  return { estimar: estimar, tamanoMuestra: tamanoMuestra, repartir: repartir, muestrear: muestrear, azar: azar };
});
