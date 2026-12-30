/* Detección de cambio entre dos compuestos, clasificación del tipo de cambio, unidad mínima de mapeo
 * y paso de ráster a polígonos. */
(function (raiz, fabrica) {
  if (typeof module === "object" && module.exports) module.exports = fabrica(require("./procesado.js"));
  else { raiz.CS = raiz.CS || {}; raiz.CS.cambio = fabrica(raiz.CS.procesado); }
})(typeof self !== "undefined" ? self : this, function (proc) {
  "use strict";

  var CLASES = [
    { id: 0, clave: "sin", nombre: "Sin cambio" },
    { id: 1, clave: "parcial", nombre: "Pérdida parcial de vegetación", color: [255, 200, 60] },
    { id: 2, clave: "suelo", nombre: "Suelo desnudo nuevo", color: [230, 60, 40] },
    { id: 3, clave: "ladera", nombre: "Suelo desnudo nuevo en ladera (posible deslizamiento)", color: [170, 40, 170] },
    { id: 4, clave: "agua", nombre: "Agua nueva (pozas, posible minería aluvial)", color: [30, 120, 255] }
  ];
  var SIN_DATOS = 255;
  /* Vegetación que bajó y sigue verde. No es una clase de pérdida: va aparte y no suma al total. */
  var ALTERADA = { id: 5, clave: "alterada", nombre: "Bajó y sigue verde", color: [110, 225, 190] };

  /* ---------- estadística ---------- */
  function cuantil(ordenado, p) {
    if (!ordenado.length) return NaN;
    var h = (ordenado.length - 1) * p, i = Math.floor(h), f = h - i;
    return i + 1 < ordenado.length ? ordenado[i] * (1 - f) + ordenado[i + 1] * f : ordenado[i];
  }

  /* Mediana y MAD escalada (1.4826·MAD estima σ para una normal; Rousseeuw y Croux, 1993;
   * Leys et al., 2013). */
  function robusta(valores) {
    var a = Float64Array.from(valores).sort();
    var med = cuantil(a, 0.5);
    var dev = new Float64Array(a.length);
    for (var i = 0; i < a.length; i++) dev[i] = Math.abs(a[i] - med);
    dev.sort();
    var mad = cuantil(dev, 0.5);
    var media = 0; for (var j = 0; j < a.length; j++) media += a[j];
    media /= a.length || 1;
    var v = 0; for (var k = 0; k < a.length; k++) v += (a[k] - media) * (a[k] - media);
    return { n: a.length, mediana: med, mad: mad, sigmaRobusta: 1.4826 * mad, media: media, desv: Math.sqrt(v / Math.max(1, a.length - 1)), p01: cuantil(a, 0.01), p99: cuantil(a, 0.99), ordenado: a };
  }

  /* Umbral de Otsu (1979): maximiza la varianza entre clases del histograma. */
  function otsu(valores, nbins, rango) {
    nbins = nbins || 256;
    var lo = rango ? rango[0] : Infinity, hi = rango ? rango[1] : -Infinity;
    if (!rango) for (var i = 0; i < valores.length; i++) { if (valores[i] < lo) lo = valores[i]; if (valores[i] > hi) hi = valores[i]; }
    if (!(hi > lo)) return { umbral: lo, eta: 0 };
    var hist = new Float64Array(nbins), ancho = (hi - lo) / nbins, n = 0;
    for (var j = 0; j < valores.length; j++) {
      var v = valores[j]; if (v < lo || v > hi) continue;
      var b = Math.min(nbins - 1, Math.floor((v - lo) / ancho)); hist[b]++; n++;
    }
    var sumaT = 0; for (var k = 0; k < nbins; k++) sumaT += k * hist[k];
    var w0 = 0, s0 = 0, mejor = -1, kMejor = 0, varT = 0, muT = sumaT / n;
    for (var q = 0; q < nbins; q++) varT += (q - muT) * (q - muT) * hist[q];
    varT /= n;
    for (var t = 0; t < nbins - 1; t++) {
      w0 += hist[t]; s0 += t * hist[t];
      if (w0 === 0 || w0 === n) continue;
      var m0 = s0 / w0, m1 = (sumaT - s0) / (n - w0);
      var sb = (w0 / n) * (1 - w0 / n) * (m0 - m1) * (m0 - m1);
      if (sb > mejor) { mejor = sb; kMejor = t; }
    }
    return { umbral: lo + (kMejor + 1) * ancho, eta: varT > 0 ? mejor / varT : 0 };
  }

  /* Referencia externa. Se elige la vegetación por el estado inicial, sin recortar
   * la cola de descensos según el resultado que se pretende medir. */
  function referencia(A, B, mascara, par) {
    var delta = [], inicio = [], total = 0, validos = 0, fuertes = 0, transiciones = 0;
    for (var i = 0; i < mascara.length; i++) {
      if (!mascara[i]) continue;
      total++;
      var v = B[par.indice][i] - A[par.indice][i];
      if (!Number.isFinite(v) || !Number.isFinite(A.ndvi[i]) || !Number.isFinite(B.ndvi[i]) ||
          !Number.isFinite(A.mndwi[i]) || !Number.isFinite(B.mndwi[i])) continue;
      validos++;
      if (A.ndvi[i] < par.vegAntes || A.mndwi[i] > par.aguaMNDWI) continue;
      inicio.push(A.ndvi[i]); delta.push(v);
      if (B.ndvi[i] < par.sueloNDVI || B.mndwi[i] > par.aguaMNDWI) fuertes++;
      if (B.ndvi[i] < par.vegDespues || B.mndwi[i] > par.aguaMNDWI) transiciones++;
    }
    if (delta.length < 50) throw new Error("La referencia necesita 50 píxeles con vegetación inicial y datos en ambos periodos. Hay " + delta.length + ".");
    if (fuertes * 2 >= delta.length) throw new Error("La referencia no parece estable. Al menos la mitad de su vegetación inicial pasa a NDVI de suelo o a agua. Elige otra.");
    var r = robusta(delta);
    return { indice: par.indice, n: r.n, total: total, validos: validos, mediana: r.mediana, sigmaRobusta: r.sigmaRobusta,
      ndviAntes: cuantil(Float32Array.from(inicio).sort(), 0.5), transiciones: transiciones };
  }

  /* ---------- detección ---------- */
  /* entradas: {A, B} con índices (Float32: ndvi, nbr, mndwi, bsi...) de cada periodo; `zona` Uint8 (1 = en la
   * zona y con datos en ambos periodos); `pendiente` Float32 en grados (opcional).
   * Parámetros (con sus valores por defecto):
   *   indice "ndvi" | "nbr"   índice cuya diferencia d = I_B − I_A se umbraliza
   *   metodo "robusto"        z = (d − mediana)/(1.4826·MAD) ≤ −k  (k = 3)
   *          "referencia"     mediana y dispersión de una zona independiente
   *          "otsu"           d ≤ umbral de Otsu sobre d
   *          "fijo"           d ≤ umbralFijo
   *   vegAntes 0.5            NDVI_A mínimo: había vegetación (Sobrino et al., 2004: NDVI > 0.5 vegetación plena)
   *   vegDespues 0.5          NDVI_B máximo para contar como pérdida (descarta la bruma, que baja el NDVI de un
   *                           bosque pero no a niveles de suelo); vale salvo si hay agua nueva
   *   sueloNDVI 0.2           NDVI_B < 0.2: suelo desnudo (Sobrino et al., 2004)
   *   aguaMNDWI 0             MNDWI_B > 0: agua (Xu, 2006)
   *   pendienteDesl 20        grados; suelo nuevo sobre esa pendiente = posible deslizamiento
   *   umcPx                   unidad mínima de mapeo en píxeles (parches más chicos se descartan)
   *   caidaNBR 0.1            caída mínima del NBR para «bajó y sigue verde» (Key y Benson, 2006: desde 0.1 hay daño) */
  function detectar(A, B, zona, w, h, par, pendiente) {
    par = Object.assign({ indice: "ndvi", metodo: "robusto", k: 3, umbralFijo: -0.3, vegAntes: 0.5, vegDespues: 0.5, sueloNDVI: 0.2, aguaMNDWI: 0, pendienteDesl: 20, umcPx: 30, caidaNBR: 0.1 }, par || {});
    var n = w * h, IA = A[par.indice], IB = B[par.indice];
    var d = new Float32Array(n).fill(NaN), lista = [];
    for (var i = 0; i < n; i++) {
      if (!zona[i] || !Number.isFinite(A.ndvi[i]) || !Number.isFinite(B.ndvi[i]) ||
          !Number.isFinite(A.mndwi[i]) || !Number.isFinite(B.mndwi[i])) continue;
      var v = IB[i] - IA[i];
      if (isFinite(v)) { d[i] = v; lista.push(v); }
    }
    if (lista.length < 50) throw new Error("Muy pocos píxeles con datos en ambos periodos (" + lista.length + ")");
    var est = robusta(lista);
    var ot = otsu(lista, 256, [est.p01, est.p99]);
    var umbral;
    if (par.metodo === "otsu") umbral = ot.umbral;
    else if (par.metodo === "fijo") umbral = par.umbralFijo;
    else if (par.metodo === "referencia") {
      var ref = par.referencia;
      if (!ref || ref.indice !== par.indice || !(ref.n >= 50) || !Number.isFinite(ref.mediana) ||
          !Number.isFinite(ref.sigmaRobusta) || ref.sigmaRobusta < 0)
        throw new Error("Falta una referencia estable válida para este índice.");
      umbral = ref.mediana - par.k * ref.sigmaRobusta;
      if (!Number.isFinite(umbral) || umbral > 0)
        throw new Error("La referencia da un corte positivo o inválido para buscar pérdidas. Revisa las fechas y la zona de referencia.");
    } else umbral = est.mediana - par.k * est.sigmaRobusta;
    var r = clasificar(A, B, zona, w, h, par, pendiente, d, umbral), alt = par.sinAlteradas ? { mascara: null, pixeles: 0 } : alteradas(A, B, r.clase, d, umbral, w, h, par);
    return { clase: r.clase, alterada: alt.mascara, alteradaPx: alt.pixeles, d: d, umbral: umbral, estad: { mediana: est.mediana, sigmaRobusta: est.sigmaRobusta, media: est.media, desv: est.desv, n: est.n, p01: est.p01, p99: est.p99 }, otsu: ot,
      quitadosUMC: r.quitados, omitidos: r.omitidos, mayoriaFuera: par.metodo === "robusto" && r.candidatosFuera > lista.length / 2,
      parches: r.parches, parametros: par, ordenado: est.ordenado };
  }

  function clasificar(A, B, zona, w, h, par, pendiente, d, umbral) {
    var n = w * h, clase = new Uint8Array(n).fill(SIN_DATOS), omitidos = 0, candidatosFuera = 0;
    for (var j = 0; j < n; j++) {
      if (!zona[j] || !isFinite(d[j])) continue;
      clase[j] = 0;
      var nA = A.ndvi[j], nB = B.ndvi[j], wB = B.mndwi[j], wA = A.mndwi[j];
      if (!(nA >= par.vegAntes)) continue;
      var aguaNueva = wB > par.aguaMNDWI && !(wA > par.aguaMNDWI);
      if (!(d[j] <= umbral)) {
        // El diagnóstico de mayoría incluye también la pérdida parcial y el agua nueva.
        if (nB < par.sueloNDVI) omitidos++;
        if (aguaNueva || nB < par.vegDespues) candidatosFuera++;
        continue;
      }
      if (!aguaNueva && !(nB < par.vegDespues)) continue;
      if (aguaNueva) clase[j] = 4;
      else if (nB < par.sueloNDVI) clase[j] = (pendiente && pendiente[j] >= par.pendienteDesl) ? 3 : 2;
      else clase[j] = 1;
    }
    var comp = componentes(clase, w, h, function (c) { return c >= 1 && c <= 4; });
    var quitados = 0, parches = 0;
    for (var p = 0; p < n; p++) {
      var e = comp.etiquetas[p];
      if (e > 0 && comp.tamanos[e] < par.umcPx) { clase[p] = 0; quitados++; }
    }
    for (var q = 1; q < comp.tamanos.length; q++) if (comp.tamanos[q] >= par.umcPx) parches++;
    return { clase: clase, quitados: quitados, omitidos: omitidos, candidatosFuera: candidatosFuera, parches: parches };
  }

  /* Había vegetación, su índice cayó más que el umbral y el NBR bajó 0.1 o más, pero el NDVI de después sigue por
   * encima del límite de pérdida. Es lo que deja una tala que ya rebrota, y también un pasto, un cultivo o un daño
   * parcial. El rebrote recupera el NDVI en meses y el NBR más despacio, porque el infrarrojo de onda corta ve la
   * estructura y el agua de la copa. El parche se mide junto con la pérdida que toca. */
  function alteradas(A, B, clase, d, umbral, w, h, par) {
    var n = w * h, m = new Uint8Array(n), px = 0;
    for (var i = 0; i < n; i++) {
      if (clase[i] >= 1 && clase[i] <= 4) { m[i] = 2; continue; }
      if (clase[i] !== 0 || !(A.ndvi[i] >= par.vegAntes) || !(d[i] <= umbral)) continue;
      if (B.nbr && A.nbr && B.nbr[i] - A.nbr[i] <= -par.caidaNBR) m[i] = 1;
    }
    var comp = componentes(m, w, h, function (c) { return c > 0; });
    for (var j = 0; j < n; j++) {
      if (m[j] === 1 && comp.tamanos[comp.etiquetas[j]] >= par.umcPx) { m[j] = 1; px++; } else m[j] = 0;
    }
    return { mascara: m, pixeles: px };
  }

  // Reutiliza los deltas de la zona. La UMC se aplica igual en las cuatro filas.
  function contraste(A, B, zona, w, h, resultado, pendiente) {
    var p = resultado.parametros;
    var cortes = [
      ["referencia", "Referencia estable", resultado.umbral],
      ["robusto", "Robusto local", resultado.estad.mediana - p.k * resultado.estad.sigmaRobusta],
      ["otsu", "Otsu", resultado.otsu.umbral],
      ["fijo", "Fijo", p.umbralFijo]
    ];
    return cortes.map(function (fila, i) {
      var clase = i === 0 ? resultado.clase : clasificar(A, B, zona, w, h, p, pendiente, resultado.d, fila[2]).clase;
      var px = 0;
      for (var j = 0; j < clase.length; j++) if (clase[j] >= 1 && clase[j] <= 4) px++;
      return { metodo: fila[0], nombre: fila[1], umbral: fila[2], pixeles: px };
    });
  }

  /* Área perdida para varios umbrales (sensibilidad), sin la UMC, sobre las mismas reglas. */
  function sensibilidad(A, B, zona, w, h, par, pendiente, umbrales) {
    return umbrales.map(function (u) {
      var r = detectar(A, B, zona, w, h, Object.assign({}, par, { metodo: "fijo", umbralFijo: u, umcPx: 1, sinAlteradas: true }), pendiente);
      var c = 0; for (var i = 0; i < r.clase.length; i++) if (r.clase[i] >= 1 && r.clase[i] <= 4) c++;
      return { umbral: u, pixeles: c };
    });
  }

  /* ---------- componentes conexos (8 vecinos), con unión-búsqueda en dos pasadas ---------- */
  function componentes(arr, w, h, pertenece) {
    var n = w * h, et = new Int32Array(n), padre = [0];
    function raiz(x) { while (padre[x] !== x) { padre[x] = padre[padre[x]]; x = padre[x]; } return x; }
    function unir(a, b) { a = raiz(a); b = raiz(b); if (a !== b) { if (a < b) padre[b] = a; else padre[a] = b; } }
    for (var y = 0; y < h; y++) for (var x = 0; x < w; x++) {
      var i = y * w + x;
      if (!pertenece(arr[i])) continue;
      var vec = [];
      if (x > 0 && et[i - 1]) vec.push(et[i - 1]);
      if (y > 0) {
        if (et[i - w]) vec.push(et[i - w]);
        if (x > 0 && et[i - w - 1]) vec.push(et[i - w - 1]);
        if (x < w - 1 && et[i - w + 1]) vec.push(et[i - w + 1]);
      }
      if (!vec.length) { var nuevo = padre.length; padre.push(nuevo); et[i] = nuevo; }
      else {
        var m = vec[0]; for (var k = 1; k < vec.length; k++) if (vec[k] < m) m = vec[k];
        et[i] = m; for (var k2 = 0; k2 < vec.length; k2++) unir(m, vec[k2]);
      }
    }
    var mapa = new Int32Array(padre.length), sig = 1;
    for (var e = 1; e < padre.length; e++) { var r = raiz(e); if (!mapa[r]) mapa[r] = sig++; mapa[e] = mapa[r]; }
    var tam = new Int32Array(sig);
    for (var p = 0; p < n; p++) if (et[p]) { et[p] = mapa[et[p]]; tam[et[p]]++; }
    return { etiquetas: et, tamanos: tam, n: sig - 1 };
  }

  /* ---------- ráster a polígonos ----------
   * Recorre los bordes de los píxeles marcados. Cada lado de píxel que separa "dentro" de "fuera" es una
   * arista orientada con el interior a la izquierda; las aristas se encadenan en anillos. En vértices
   * donde dos píxeles solo se tocan en diagonal se gira para mantener separados los anillos, así ningún
   * anillo se cruza consigo mismo. Los anillos exteriores quedan antihorarios y los agujeros horarios
   * (regla de la mano derecha de GeoJSON, RFC 7946). Coordenadas en píxeles (x a la derecha, y hacia
   * abajo en la imagen, pero se devuelven con y hacia arriba: (col, −fila)). */
  function poligonizar(mask, w, h) {
    // vértices en una retícula (w+1)×(h+1); clave = y*(w+1)+x
    var W = w + 1, salida = {}, aristas = 0;
    function en(x, y) { return x >= 0 && y >= 0 && x < w && y < h && mask[y * w + x]; }
    function agregar(x0, y0, x1, y1) {
      var k = y0 * W + x0; (salida[k] = salida[k] || []).push(y1 * W + x1); aristas++;
    }
    // Con y hacia abajo, recorrer con el interior a la derecha en pantalla = antihorario en coordenadas
    // con y hacia arriba (interior a la izquierda).
    for (var y = 0; y < h; y++) for (var x = 0; x < w; x++) {
      if (!mask[y * w + x]) continue;
      if (!en(x, y - 1)) agregar(x + 1, y, x, y);       // lado superior, hacia la izquierda
      if (!en(x - 1, y)) agregar(x, y, x, y + 1);       // lado izquierdo, hacia abajo
      if (!en(x, y + 1)) agregar(x, y + 1, x + 1, y + 1); // lado inferior, hacia la derecha
      if (!en(x + 1, y)) agregar(x + 1, y + 1, x + 1, y); // lado derecho, hacia arriba
    }
    var anillos = [];
    var claves = Object.keys(salida);
    for (var c = 0; c < claves.length; c++) {
      var inicio = +claves[c];
      while (salida[inicio] && salida[inicio].length) {
        var anillo = [], actual = inicio, previo = -1;
        var siguiente = salida[actual].pop();
        previo = actual; actual = siguiente;
        anillo.push(previo);
        var guarda = 0;
        while (actual !== inicio && guarda++ < 4 * aristas + 10) {
          anillo.push(actual);
          var op = salida[actual];
          var elegido;
          if (op.length === 1) elegido = op.pop();
          else {
            // vértice de contacto diagonal: el interior queda a la izquierda de la marcha (en pantalla, con y
            // hacia abajo); girar hacia el interior mantiene el anillo pegado al mismo píxel y separa los
            // píxeles que solo se tocan en una esquina.
            var dx = (actual % W) - (previo % W), dy = Math.floor(actual / W) - Math.floor(previo / W);
            var mejor = -1, mejorPuntaje = Infinity;
            for (var o = 0; o < op.length; o++) {
              var ex = (op[o] % W) - (actual % W), ey = Math.floor(op[o] / W) - Math.floor(actual / W);
              var cruz = dx * ey - dy * ex; // < 0: giro a la izquierda en pantalla (y hacia abajo)
              var punt = cruz < 0 ? 0 : cruz === 0 ? 1 : 2;
              if (punt < mejorPuntaje) { mejorPuntaje = punt; mejor = o; }
            }
            elegido = op.splice(mejor, 1)[0];
          }
          previo = actual; actual = elegido;
        }
        partirEnRepetidos(anillo).forEach(function (sub) {
          anillos.push(simplificar(sub.map(function (k) { return [k % W, -Math.floor(k / W)]; })));
        });
      }
    }
    return agruparAnillos(anillos);
  }

  /* Un anillo que pasa dos veces por el mismo vértice (contacto en diagonal entre un agujero y el exterior,
   * o entre dos partes) se parte en anillos simples en ese vértice; el signo del área de cada parte dice si
   * es exterior o agujero. Así todos los anillos son simples (válidos según OGC y RFC 7946). */
  function partirEnRepetidos(anillo) {
    var pend = [anillo], out = [];
    while (pend.length) {
      var a = pend.pop(), visto = {}, corte = -1, previo = -1;
      for (var i = 0; i < a.length; i++) {
        if (visto[a[i]] != null) { corte = i; previo = visto[a[i]]; break; }
        visto[a[i]] = i;
      }
      if (corte < 0) { out.push(a); continue; }
      pend.push(a.slice(previo, corte));
      pend.push(a.slice(0, previo).concat(a.slice(corte)));
    }
    return out.filter(function (r) { return r.length >= 4; });
  }

  function simplificar(an) { // quita vértices colineales
    var out = [];
    for (var i = 0; i < an.length; i++) {
      var a = an[(i - 1 + an.length) % an.length], b = an[i], c = an[(i + 1) % an.length];
      if ((b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]) !== 0) out.push(b);
    }
    return out;
  }

  function areaFirmada(an) { var s = 0; for (var i = 0; i < an.length; i++) { var a = an[i], b = an[(i + 1) % an.length]; s += a[0] * b[1] - b[0] * a[1]; } return s / 2; }
  function dentro(p, an) {
    var r = false;
    for (var i = 0, j = an.length - 1; i < an.length; j = i++) {
      var xi = an[i][0], yi = an[i][1], xj = an[j][0], yj = an[j][1];
      if ((yi > p[1]) !== (yj > p[1]) && p[0] < (xj - xi) * (p[1] - yi) / (yj - yi) + xi) r = !r;
    }
    return r;
  }

  /* Exteriores (área > 0) y agujeros (área < 0); cada agujero va al exterior más pequeño que lo contiene. */
  function agruparAnillos(anillos) {
    var ext = [], hoyos = [];
    anillos.forEach(function (a) { var s = areaFirmada(a); if (s > 0) ext.push({ anillo: a, area: s, hoyos: [] }); else if (s < 0) hoyos.push(a); });
    hoyos.forEach(function (hh) {
      // punto de prueba: centro del primer segmento, desplazado un cuarto de píxel hacia el interior del hoyo
      var a = hh[0], b = hh[1], mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
      var nx = -(b[1] - a[1]), ny = b[0] - a[0], L = Math.hypot(nx, ny) || 1; // normal izquierda
      var p = [mx - 0.25 * nx / L, my - 0.25 * ny / L]; // el hoyo es horario: su interior queda a la derecha
      var mejor = null;
      ext.forEach(function (e) { if (dentro(p, e.anillo) && (!mejor || e.area < mejor.area)) mejor = e; });
      if (mejor) mejor.hoyos.push(hh);
    });
    return ext.map(function (e) { return { exterior: e.anillo, hoyos: e.hoyos, areaPx: e.area - e.hoyos.reduce(function (s, hh) { return s - areaFirmada(hh); }, 0) }; });
  }

  return { CLASES: CLASES, ALTERADA: ALTERADA, SIN_DATOS: SIN_DATOS, cuantil: cuantil, robusta: robusta, otsu: otsu, referencia: referencia, contraste: contraste, detectar: detectar, sensibilidad: sensibilidad, componentes: componentes, poligonizar: poligonizar, areaFirmada: areaFirmada };
});
