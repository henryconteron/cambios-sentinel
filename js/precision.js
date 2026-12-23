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

  /* Intervalos que siguen siendo válidos con pocos aciertos raros. La fórmula ± 1.96 S supone normalidad; si
   * en un estrato enorme solo 0 o 1 puntos resultan ser cambio, cubre bastante menos del 95 % y puede dar
   * un límite negativo. Aquí cada proporción nij/ni· tiene distribución a posteriori Beta(nij + ½, ni· − nij + ½)
   * (previa de Jeffreys; Brown et al., 2001) y se propagan N muestras a las áreas y exactitudes.
   * Devuelve percentiles 2.5 y 97.5 por clase de referencia. */
  function intervalos(n, A, opciones) {
    opciones = opciones || {};
    var N = opciones.N || 20000, r = azar(opciones.semilla || 1950), q = n.length;
    var Atot = A.reduce(function (s, a) { return s + a; }, 0);
    var ni = n.map(function (f) { return f.reduce(function (s, v) { return s + v; }, 0); });
    function normal() { return Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r()); }
    function gamma(k) { // Marsaglia y Tsang (2000); para k < 1, G(k) = G(k + 1)·U^(1/k)
      if (k < 1) return gamma(k + 1) * Math.pow(1 - r(), 1 / k);
      var d = k - 1 / 3, c = 1 / Math.sqrt(9 * d);
      for (;;) {
        var x = normal(), v = 1 + c * x; if (v <= 0) continue;
        v = v * v * v;
        if (Math.log(1 - r()) < 0.5 * x * x + d - d * v + d * Math.log(v)) return d * v;
      }
    }
    var area = [], UA = [], PA = [], OA = new Float64Array(N), j, m, i;
    for (j = 0; j < q; j++) { area.push(new Float64Array(N)); UA.push(new Float64Array(N)); PA.push(new Float64Array(N)); }
    for (j = 0; j < q; j++) for (m = 0; m < N; m++) {
      var s = 0, propio = 0;
      for (i = 0; i < q; i++) {
        var g = gamma(n[i][j] + 0.5), p = g / (g + gamma(ni[i] - n[i][j] + 0.5));
        s += A[i] * p;
        if (i === j) { propio = A[i] * p; UA[j][m] = p; }
      }
      area[j][m] = s; PA[j][m] = propio / s; OA[m] += propio / Atot;
    }
    function lim(v) { var o = Array.from(v).sort(function (a, b) { return a - b; }); return [o[Math.floor(0.025 * (N - 1))], o[Math.ceil(0.975 * (N - 1))]]; }
    return { area: area.map(lim), UA: UA.map(lim), PA: PA.map(lim), OA: lim(OA) };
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

  return { estimar: estimar, intervalos: intervalos, tamanoMuestra: tamanoMuestra, repartir: repartir, muestrear: muestrear, azar: azar };
});
