/* Máscara de nubes con la clasificación de escena (SCL) de Sen2Cor, compuesto de mediana e índices. */
(function (raiz, fabrica) {
  if (typeof module === "object" && module.exports) module.exports = fabrica();
  else { raiz.CS = raiz.CS || {}; raiz.CS.procesado = fabrica(); }
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  var SIN_DATO = -32768;
  /* Clases SCL (ESA, Sen2Cor): 0 sin dato, 1 saturado o defectuoso, 2 zona oscura / sombra topográfica,
   * 3 sombra de nube, 4 vegetación, 5 no vegetado, 6 agua, 7 sin clasificar, 8 nube de probabilidad media,
   * 9 nube de probabilidad alta, 10 cirro fino, 11 nieve o hielo. */
  var SCL_NOMBRES = ["Sin dato", "Saturado o defectuoso", "Zona oscura o sombra topográfica", "Sombra de nube", "Vegetación",
    "No vegetado", "Agua", "Sin clasificar", "Nube (prob. media)", "Nube (prob. alta)", "Cirro fino", "Nieve o hielo"];
  var SCL_INVALIDAS = [0, 1, 3, 8, 9, 10, 11];

  /* Máscara de píxeles útiles de una pasada (1 = útil). Combina:
   *  - SCL de Sen2Cor: excluye sin dato, saturados, sombras de nube y nieve; las clases de nube
   *    (8, 9) y cirro (10) se excluyen solo si el CDI confirma paralaje (`nubeCDI`, si se da). Sen2Cor
   *    suele marcar como nube o cirro la arena y el suelo brillante de ríos y minas.
   *  - Pruebas de nube potencial de Fmask (Zhu y Woodcock, 2012), sin las térmicas: básica
   *    (SWIR2 > 0.03, NDVI < 0.8, NDSI < 0.8), blancura < 0.7, HOT (azul − 0.5·rojo − 0.08 > 0) y
   *    NIR/SWIR1 > 0.75. Detecta los núcleos de cúmulos que Sen2Cor deja como vegetación.
   *  - Un búfer de `buffer` píxeles alrededor de lo excluido por nubes y sombras.
   * `bandas` (Int16, reflectancia × 10 000) hace falta para Fmask; si falta, solo se usa SCL. */
  function mascaraValida(scl, w, h, opciones, bandas) {
    opciones = opciones || {};
    var inval = new Uint8Array(12);
    (opciones.invalidas || SCL_INVALIDAS).forEach(function (c) { inval[c] = 1; });
    var n = w * h, util = new Uint8Array(n), nube = new Uint8Array(n), conf = opciones.nubeCDI || null;
    var usarFmask = opciones.fmask !== false && bandas && bandas.blue;
    var liberados = 0, fmask = 0;
    for (var i = 0; i < n; i++) {
      var c = scl[i];
      if (c === 0) continue;
      if (conf && (c === 8 || c === 9 || c === 10) && conf[i] === 0) c = 5;
      if (c > 11 || inval[c]) { nube[i] = 1; continue; }
      if (usarFmask && nubePotencialFmask(bandas, i)) { nube[i] = 1; fmask++; continue; }
      util[i] = 1;
    }
    var r = opciones.buffer || 0;
    if (r > 0) {
      var dil = dilatar(nube, w, h, r);
      for (var j = 0; j < n; j++) if (dil[j]) util[j] = 0;
    }
    for (var k = 0; k < n; k++) if (util[k] && scl[k] >= 8 && scl[k] <= 10 && (!opciones.zona || opciones.zona[k])) liberados++;
    util.liberados = liberados; util.fmask = fmask;
    return util;
  }

  function nubePotencialFmask(b, i) {
    var B = b.blue[i], G = b.green[i], R = b.red[i], N = b.nir[i], S1 = b.swir16[i], S2 = b.swir22[i];
    if (B === SIN_DATO || G === SIN_DATO || R === SIN_DATO || N === SIN_DATO || S1 === SIN_DATO || S2 === SIN_DATO) return false;
    B /= 1e4; G /= 1e4; R /= 1e4; N /= 1e4; S1 /= 1e4; S2 /= 1e4;
    if (!(S2 > 0.03)) return false;
    var ndvi = (N - R) / (N + R), ndsi = (G - S1) / (G + S1);
    if (!(ndvi < 0.8 && ndsi < 0.8)) return false;
    var mv = (B + G + R) / 3;
    if (!(mv > 0)) return false;
    var blancura = (Math.abs(B - mv) + Math.abs(G - mv) + Math.abs(R - mv)) / mv;
    if (!(blancura < 0.7)) return false;
    if (!(B - 0.5 * R - 0.08 > 0)) return false;
    return S1 > 0 && N / S1 > 0.75;
  }

  /* Dilatación con disco de radio r (píxeles), por transformada de distancia euclidiana exacta
   * (Felzenszwalb y Huttenlocher, 2012) para que el resultado no dependa de la orientación. */
  function dilatar(mask, w, h, r) {
    var d2 = distancia2(mask, w, h);
    var out = new Uint8Array(w * h), r2 = r * r;
    for (var i = 0; i < out.length; i++) out[i] = d2[i] <= r2 ? 1 : 0;
    return out;
  }

  function dt1d(f, n, d, v, z) {
    var k = 0; v[0] = 0; z[0] = -Infinity; z[1] = Infinity;
    for (var q = 1; q < n; q++) {
      var s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
      while (s <= z[k]) { k--; s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]); }
      k++; v[k] = q; z[k] = s; z[k + 1] = Infinity;
    }
    k = 0;
    for (var q2 = 0; q2 < n; q2++) { while (z[k + 1] < q2) k++; d[q2] = (q2 - v[k]) * (q2 - v[k]) + f[v[k]]; }
  }

  /* Distancia euclidiana al cuadrado (en píxeles) al píxel marcado más cercano. */
  function distancia2(mask, w, h) {
    var INF = 1e20, n = Math.max(w, h);
    var g = new Float64Array(w * h);
    for (var i = 0; i < g.length; i++) g[i] = mask[i] ? 0 : INF;
    var f = new Float64Array(n), d = new Float64Array(n), v = new Int32Array(n), z = new Float64Array(n + 1);
    for (var x = 0; x < w; x++) {
      for (var y = 0; y < h; y++) f[y] = g[y * w + x];
      dt1d(f, h, d, v, z);
      for (var y2 = 0; y2 < h; y2++) g[y2 * w + x] = d[y2];
    }
    for (var y3 = 0; y3 < h; y3++) {
      for (var x2 = 0; x2 < w; x2++) f[x2] = g[y3 * w + x2];
      dt1d(f, w, d, v, z);
      for (var x3 = 0; x3 < w; x3++) g[y3 * w + x3] = d[x3];
    }
    return g;
  }

  /* Compuesto de mediana por banda de las pasadas útiles de un periodo. `pasadas` es una lista de
   * {bandas:{clave:Int16Array}, util:Uint8Array}. Devuelve {bandas, n (Uint16 observaciones por píxel)}.
   * Con número par de observaciones se promedian las dos centrales. */
  function compuestoMediana(pasadas, claves, nPix, opciones) {
    opciones = opciones || {};
    var dAzul = opciones.umbralAzul != null ? opciones.umbralAzul : 300; // 0.03 de reflectancia
    var salida = { bandas: {}, n: new Uint16Array(nPix), descartes: 0 };
    claves.forEach(function (k) { salida.bandas[k] = new Int16Array(nPix).fill(SIN_DATO); });
    var P = pasadas.length, tmp = new Int16Array(P), usar = new Uint8Array(P);
    var temporal = dAzul > 0 && P >= 2 && claves.indexOf("blue") >= 0;
    for (var i = 0; i < nPix; i++) {
      var cnt = 0, minAzul = 32767;
      for (var p = 0; p < P; p++) {
        usar[p] = pasadas[p].util[i];
        for (var t = 0; usar[p] && t < claves.length; t++) if (pasadas[p].bandas[claves[t]][i] === SIN_DATO) usar[p] = 0;
        if (temporal && usar[p] && pasadas[p].bandas.blue[i] < minAzul) minAzul = pasadas[p].bandas.blue[i];
      }
      /* Prueba multitemporal (Hagolle et al., 2010): una observación cuyo azul supera en más de 0.03
       * al mínimo del periodo se descarta como nube o bruma. Solo con 2 o más observaciones. */
      for (var p1 = 0; p1 < P; p1++) if (usar[p1]) {
        if (temporal && pasadas[p1].bandas.blue[i] > minAzul + dAzul) { usar[p1] = 0; salida.descartes++; }
        else cnt++;
      }
      salida.n[i] = cnt;
      if (!cnt) continue;
      for (var kk = 0; kk < claves.length; kk++) {
        var k = claves[kk], m = 0, ok = true;
        for (var p2 = 0; p2 < P; p2++) if (usar[p2]) {
          var val = pasadas[p2].bandas[k][i];
          if (val === SIN_DATO) { ok = false; break; }
          tmp[m++] = val;
        }
        if (!ok || !m) continue;
        salida.bandas[k][i] = medianaPequena(tmp, m);
      }
    }
    return salida;
  }

  function medianaPequena(a, m) {
    // ordenación por inserción (m ≤ 12)
    for (var i = 1; i < m; i++) { var x = a[i], j = i - 1; while (j >= 0 && a[j] > x) { a[j + 1] = a[j]; j--; } a[j + 1] = x; }
    return (m & 1) ? a[(m - 1) >> 1] : Math.round((a[m / 2 - 1] + a[m / 2]) / 2);
  }

  /* Índices espectrales (reflectancias ×10 000; el factor se cancela en los cocientes). NaN donde falta
   * un dato o el denominador es cero.
   * NDVI (Rouse et al., 1974) = (NIR − Rojo)/(NIR + Rojo)            B08, B04
   * NBR  (Key y Benson, 2006)  = (NIR − SWIR2)/(NIR + SWIR2)         B08, B12
   * NDMI (Gao, 1996)           = (NIR − SWIR1)/(NIR + SWIR1)         B08, B11
   * MNDWI (Xu, 2006)           = (Verde − SWIR1)/(Verde + SWIR1)     B03, B11
   * BSI (Rikimaru et al., 2002)= ((SWIR1 + Rojo) − (NIR + Azul))/((SWIR1 + Rojo) + (NIR + Azul)) */
  var INDICES = {
    ndvi: { nombre: "NDVI", f: function (b, i) { return nd(b.nir[i], b.red[i]); } },
    nbr: { nombre: "NBR", f: function (b, i) { return nd(b.nir[i], b.swir22[i]); } },
    ndmi: { nombre: "NDMI", f: function (b, i) { return nd(b.nir[i], b.swir16[i]); } },
    mndwi: { nombre: "MNDWI", f: function (b, i) { return nd(b.green[i], b.swir16[i]); } },
    bsi: { nombre: "BSI", f: function (b, i) {
      var s1 = b.swir16[i], r = b.red[i], n = b.nir[i], a = b.blue[i];
      if (s1 === SIN_DATO || r === SIN_DATO || n === SIN_DATO || a === SIN_DATO) return NaN;
      return nd(s1 + r, n + a);
    } }
  };
  function nd(a, b) {
    if (a === SIN_DATO || b === SIN_DATO) return NaN;
    var s = a + b;
    return s === 0 ? NaN : (a - b) / s;
  }

  function calcularIndice(clave, bandas, nPix) {
    var out = new Float32Array(nPix), f = INDICES[clave].f;
    for (var i = 0; i < nPix; i++) out[i] = f(bandas, i);
    return out;
  }


  /* Índice de desplazamiento de nubes (CDI; Frantz et al., 2018). Las bandas 7, 8 y 8A del NIR se
   * captan con ángulos de visión algo distintos: sobre una nube (elevada) hay paralaje y los cocientes
   * B8/B8A y B7/B8A varían localmente; sobre el suelo, no. Se calcula a 20 m:
   *   R₈ = B8/B8A, R₇ = B7/B8A; V = varianza focal en ventana de 7 × 7;
   *   CDI = (V₇ − V₈)/(V₇ + V₈); nube si CDI < −0.5, crecimiento de región hasta −0.25 y erosión de 1 píxel.
   * Simplificación: la banda 8 (10 m) se lleva a 20 m con la media de 2 × 2 en lugar de la
   * deconvolución gaussiana del artículo. Entradas Int16 (reflectancia × 10 000) en la malla de 20 m. */
  function cdi(b7, b8, b8a, w, h) {
    var n = w * h, R8 = new Float64Array(n), R7 = new Float64Array(n), ok = new Uint8Array(n);
    for (var i = 0; i < n; i++) {
      if (b7[i] === SIN_DATO || b8[i] === SIN_DATO || b8a[i] === SIN_DATO || b8a[i] <= 0) continue;
      R8[i] = b8[i] / b8a[i]; R7[i] = b7[i] / b8a[i]; ok[i] = 1;
    }
    var V8 = varianzaFocal(R8, ok, w, h, 3), V7 = varianzaFocal(R7, ok, w, h, 3);
    var out = new Float32Array(n);
    for (var j = 0; j < n; j++) {
      var s = V7[j] + V8[j];
      out[j] = ok[j] && s > 0 ? (V7[j] - V8[j]) / s : NaN;
    }
    return out;
  }

  /* Varianza focal (poblacional) en ventana cuadrada de lado 2r+1 con imágenes integrales; solo cuenta
   * los píxeles válidos. */
  function varianzaFocal(v, ok, w, h, r) {
    var W = w + 1, S = new Float64Array(W * (h + 1)), Q = new Float64Array(W * (h + 1)), C = new Float64Array(W * (h + 1));
    for (var y = 0; y < h; y++) {
      var s = 0, q = 0, c = 0;
      for (var x = 0; x < w; x++) {
        var i = y * w + x;
        if (ok[i]) { s += v[i]; q += v[i] * v[i]; c++; }
        var k = (y + 1) * W + x + 1;
        S[k] = S[k - W] + s; Q[k] = Q[k - W] + q; C[k] = C[k - W] + c;
      }
    }
    var out = new Float64Array(w * h);
    for (var y2 = 0; y2 < h; y2++) {
      var y0 = Math.max(0, y2 - r), y1 = Math.min(h, y2 + r + 1);
      for (var x2 = 0; x2 < w; x2++) {
        var x0 = Math.max(0, x2 - r), x1 = Math.min(w, x2 + r + 1);
        var a = y0 * W + x0, b = y0 * W + x1, c2 = y1 * W + x0, d = y1 * W + x1;
        var cnt = C[d] - C[b] - C[c2] + C[a];
        if (cnt < 2) continue;
        var sm = S[d] - S[b] - S[c2] + S[a], sq = Q[d] - Q[b] - Q[c2] + Q[a];
        var m = sm / cnt;
        out[y2 * w + x2] = Math.max(0, sq / cnt - m * m);
      }
    }
    return out;
  }

  /* Máscara de nubes confirmadas por paralaje (1 = nube) a partir del CDI, según Frantz et al. (2018). */
  function nubesCDI(cdiArr, w, h, opciones) {
    opciones = opciones || {};
    var u1 = opciones.umbral != null ? opciones.umbral : -0.5, u2 = opciones.umbralCrecimiento != null ? opciones.umbralCrecimiento : -0.25;
    var n = w * h, m = new Uint8Array(n), pila = [];
    for (var i = 0; i < n; i++) if (cdiArr[i] < u1) { m[i] = 1; pila.push(i); }
    while (pila.length) { // crecimiento de región (8 vecinos) hacia CDI < −0.25
      var p = pila.pop(), x = p % w, y = (p - x) / w;
      for (var dy = -1; dy <= 1; dy++) for (var dx = -1; dx <= 1; dx++) {
        var xx = x + dx, yy = y + dy;
        if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
        var q = yy * w + xx;
        if (!m[q] && cdiArr[q] < u2) { m[q] = 1; pila.push(q); }
      }
    }
    // erosión de 1 píxel (vecindario de 3 × 3)
    var e = new Uint8Array(n);
    for (var y2 = 0; y2 < h; y2++) for (var x2 = 0; x2 < w; x2++) {
      var k = y2 * w + x2; if (!m[k]) continue;
      var todo = true;
      for (var dy2 = -1; dy2 <= 1 && todo; dy2++) for (var dx2 = -1; dx2 <= 1; dx2++) {
        var x3 = x2 + dx2, y3 = y2 + dy2;
        if (x3 < 0 || y3 < 0 || x3 >= w || y3 >= h) continue;
        if (!m[y3 * w + x3]) { todo = false; break; }
      }
      e[k] = todo ? 1 : 0;
    }
    // 255 indica que no hay evidencia para levantar la máscara de Sen2Cor.
    for (var j = 0; j < n; j++) if (!Number.isFinite(cdiArr[j])) e[j] = 255;
    return e;
  }

  /* Agrega una banda Int16 de 10 m a 20 m (media de 2 × 2; sin dato si falta alguno). */
  function a20m(b, w, h) {
    var w2 = w >> 1, h2 = h >> 1, out = new Int16Array(w2 * h2);
    for (var y = 0; y < h2; y++) for (var x = 0; x < w2; x++) {
      var i = 2 * y * w + 2 * x, a = b[i], c = b[i + 1], d = b[i + w], e = b[i + w + 1];
      out[y * w2 + x] = (a === SIN_DATO || c === SIN_DATO || d === SIN_DATO || e === SIN_DATO) ? SIN_DATO : Math.round((a + c + d + e) / 4);
    }
    return out;
  }

  return {
    cdi: cdi, varianzaFocal: varianzaFocal, nubesCDI: nubesCDI, a20m: a20m,
    SIN_DATO: SIN_DATO, SCL_NOMBRES: SCL_NOMBRES, SCL_INVALIDAS: SCL_INVALIDAS,
    mascaraValida: mascaraValida, nubePotencialFmask: nubePotencialFmask, dilatar: dilatar, distancia2: distancia2,
    compuestoMediana: compuestoMediana, medianaPequena: medianaPequena,
    INDICES: INDICES, calcularIndice: calcularIndice, nd: nd
  };
});
