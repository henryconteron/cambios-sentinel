/* Geometría y proyecciones (UTM WGS84) para la malla de trabajo.
 * Usa proj4 (MIT). En Node se carga con require; en el navegador, desde vendor/. */
(function (raiz, fabrica) {
  if (typeof module === "object" && module.exports) module.exports = fabrica(require("../vendor/proj4.min.js"));
  else { raiz.CS = raiz.CS || {}; raiz.CS.geo = fabrica(raiz.proj4); }
})(typeof self !== "undefined" ? self : this, function (proj4) {
  "use strict";

  var cache = {};

  function zonaUTM(lon) { return Math.min(60, Math.max(1, Math.floor((lon + 180) / 6) + 1)); }
  function epsgUTM(lon, lat) { return (lat < 0 ? 32700 : 32600) + zonaUTM(lon); }
  function esUTM(epsg) { return (epsg > 32600 && epsg <= 32660) || (epsg > 32700 && epsg <= 32760); }

  function definicion(epsg) {
    if (epsg === 4326) return "+proj=longlat +datum=WGS84 +no_defs";
    if (epsg === 3857) return "+proj=merc +a=6378137 +b=6378137 +lat_ts=0 +lon_0=0 +x_0=0 +y_0=0 +k=1 +units=m +nadgrids=@null +no_defs";
    if (!esUTM(epsg)) throw new Error("EPSG no soportado: " + epsg);
    var zona = epsg % 100, sur = epsg > 32700;
    return "+proj=utm +zone=" + zona + (sur ? " +south" : "") + " +datum=WGS84 +units=m +no_defs";
  }

  function conversor(epsg) {
    if (!cache[epsg]) cache[epsg] = proj4("+proj=longlat +datum=WGS84 +no_defs", definicion(epsg));
    return cache[epsg];
  }
  function aProyectado(epsg, lon, lat) { return conversor(epsg).forward([lon, lat]); }
  function aGeografico(epsg, x, y) { return conversor(epsg).inverse([x, y]); }

  /* Factor de escala puntual de la proyección transversa de Mercator (UTM) a una distancia E
   * del meridiano central. k = k0 (1 + E²/(2 k0² R²) + E⁴/(24 k0⁴ R⁴)), con R el radio medio
   * (aproximación esférica cerca del ecuador, no una escala elipsoidal exacta). */
  function factorEscalaUTM(x) {
    var k0 = 0.9996, R = 6371008.8, E = x - 500000;
    var q = E * E / (k0 * k0 * R * R);
    return k0 * (1 + q / 2 + q * q / 24);
  }

  function areaAnillo(anillo) { // fórmula del área de Gauss (con signo; positiva si es antihoraria)
    var s = 0;
    for (var i = 0, n = anillo.length; i < n; i++) {
      var a = anillo[i], b = anillo[(i + 1) % n];
      s += a[0] * b[1] - b[0] * a[1];
    }
    return s / 2;
  }

  /* Par-impar sobre todos los anillos: los agujeros quedan fuera. */
  function puntoEnPoligono(x, y, anillos) {
    var dentro = false;
    for (var r = 0; r < anillos.length; r++) {
      var an = anillos[r];
      for (var i = 0, j = an.length - 1; i < an.length; j = i++) {
        var xi = an[i][0], yi = an[i][1], xj = an[j][0], yj = an[j][1];
        if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) dentro = !dentro;
      }
    }
    return dentro;
  }

  function densificar(anillo, pasos) {
    var out = [];
    for (var i = 0; i < anillo.length; i++) {
      var a = anillo[i], b = anillo[(i + 1) % anillo.length];
      for (var k = 0; k < pasos; k++) out.push([a[0] + (b[0] - a[0]) * k / pasos, a[1] + (b[1] - a[1]) * k / pasos]);
    }
    return out;
  }

  /* Normaliza una geometría GeoJSON (Polygon o MultiPolygon) a una lista de polígonos,
   * cada uno una lista de anillos sin el vértice de cierre repetido. */
  function poligonosDeGeoJSON(geom) {
    if (!geom) throw new Error("Geometría vacía");
    if (geom.type === "Feature") return poligonosDeGeoJSON(geom.geometry);
    if (geom.type === "FeatureCollection") {
      if (!Array.isArray(geom.features) || !geom.features.length) throw new Error("La colección no tiene polígonos.");
      var todos = [];
      geom.features.forEach(function (f) { todos = todos.concat(poligonosDeGeoJSON(f.geometry)); });
      return todos;
    }
    var polis = geom.type === "Polygon" ? [geom.coordinates] : geom.type === "MultiPolygon" ? geom.coordinates : null;
    if (!polis) throw new Error("La zona debe ser un polígono (tipo " + geom.type + " no sirve)");
    if (!Array.isArray(polis) || !polis.length) throw new Error("Geometría vacía.");
    return polis.map(function (p) {
      if (!Array.isArray(p) || !p.length) throw new Error("Falta el contorno exterior.");
      var anillos = p.map(function (an) {
        if (!Array.isArray(an)) throw new Error("Contorno ilegible.");
        var a = an.map(function (c) {
          if (!Array.isArray(c) || !Number.isFinite(c[0]) || !Number.isFinite(c[1]) ||
              Math.abs(c[0]) > 180 || c[1] < -80 || c[1] > 84) throw new Error("Revisa la longitud y latitud en grados WGS84 (UTM entre 80° S y 84° N).");
          return [c[0], c[1]];
        });
        var f = a[0], l = a[a.length - 1];
        if (a.length > 1 && f[0] === l[0] && f[1] === l[1]) a.pop();
        if (a.length < 3 || !areaAnillo(a)) throw new Error("El contorno no encierra área. Revisa los vértices.");
        comprobarCruces(a, a);
        return a;
      });
      for (var i = 1; i < anillos.length; i++) {
        var punto = anillos[i][0];
        if (!puntoEnPoligono(punto[0], punto[1], [anillos[0]])) throw new Error("Hay un hueco fuera del contorno.");
        for (var j = 0; j < i; j++) {
          comprobarCruces(anillos[i], anillos[j]);
          if (j && (puntoEnPoligono(punto[0], punto[1], [anillos[j]]) ||
            puntoEnPoligono(anillos[j][0][0], anillos[j][0][1], [anillos[i]]))) throw new Error("Hay huecos superpuestos.");
        }
      }
      return anillos;
    });
  }

  function comprobarCruces(a, b) {
    function lado(u, v, w) { return (v[0] - u[0]) * (w[1] - u[1]) - (v[1] - u[1]) * (w[0] - u[0]); }
    function tramos(an) {
      return an.map(function (u, i) {
        var v = an[(i + 1) % an.length];
        return { an: an, i: i, u: u, v: v, x: Math.min(u[0], v[0]), fin: Math.max(u[0], v[0]), y: Math.min(u[1], v[1]), alto: Math.max(u[1], v[1]) };
      });
    }
    var t = tramos(a).concat(a === b ? [] : tramos(b)).sort(function (s, r) { return s.x - r.x; });
    for (var i = 0; i < t.length; i++) {
      var s = t[i];
      for (var j = i + 1; j < t.length && t[j].x <= s.fin; j++) {
        var r = t[j], d = Math.abs(r.i - s.i);
        if (r.an === s.an && (a !== b || d === 1 || d === a.length - 1)) continue;
        if (r.y > s.alto || s.y > r.alto) continue;
        if (lado(s.u, s.v, r.u) * lado(s.u, s.v, r.v) <= 0 && lado(r.u, r.v, s.u) * lado(r.u, r.v, s.v) <= 0)
          throw new Error("El contorno se cruza o se toca. Revisa los vértices.");
      }
    }
  }

  // Un control contenido en un hueco sí está fuera del área de estudio.
  function separarReferencia(zona, referencia) {
    var a = poligonosDeGeoJSON(zona), b = poligonosDeGeoJSON(referencia);
    a.forEach(function (p) {
      b.forEach(function (q) {
        try {
          p.forEach(function (u) { q.forEach(function (v) { comprobarCruces(u, v); }); });
        } catch (e) { throw new Error("La referencia debe estar separada de la zona, sin tocar sus bordes."); }
        if (puntoEnPoligono(p[0][0][0], p[0][0][1], q) || puntoEnPoligono(q[0][0][0], q[0][0][1], p))
          throw new Error("La referencia y la zona de estudio se superponen.");
      });
    });
  }

  function cajaGeografica(polis) {
    var b = [Infinity, Infinity, -Infinity, -Infinity];
    polis.forEach(function (p) { p.forEach(function (an) { an.forEach(function (c) {
      if (c[0] < b[0]) b[0] = c[0]; if (c[1] < b[1]) b[1] = c[1];
      if (c[0] > b[2]) b[2] = c[0]; if (c[1] > b[3]) b[3] = c[1];
    }); }); });
    return b;
  }

  /* Malla de trabajo en UTM. El origen se ajusta a múltiplos de `alineacion` metros (60 m por
   * defecto), igual que las mallas de Sentinel-2 en su zona UTM (origen múltiplo de 60 m para las
   * bandas de 10, 20 y 60 m), así que las bandas de 10 m se leen sin remuestrear. */
  function mallaDeZona(geom, opciones) {
    opciones = opciones || {};
    var res = opciones.res || 10, alin = opciones.alineacion || 60;
    var polis = poligonosDeGeoJSON(geom);
    var caja = cajaGeografica(polis);
    var epsg = opciones.epsg || epsgUTM((caja[0] + caja[2]) / 2, (caja[1] + caja[3]) / 2);
    var polisXY = polis.map(function (p) {
      return p.map(function (an) { return densificar(an, 8).map(function (c) { return aProyectado(epsg, c[0], c[1]); }); });
    });
    var minx = Infinity, miny = Infinity, maxx = -Infinity, maxy = -Infinity;
    polisXY.forEach(function (p) { p[0].forEach(function (c) {
      if (c[0] < minx) minx = c[0]; if (c[0] > maxx) maxx = c[0];
      if (c[1] < miny) miny = c[1]; if (c[1] > maxy) maxy = c[1];
    }); });
    var x0 = Math.floor(minx / alin) * alin, y0 = Math.ceil(maxy / alin) * alin;
    var x1 = Math.ceil(maxx / alin) * alin, y1 = Math.floor(miny / alin) * alin;
    var w = Math.round((x1 - x0) / res), h = Math.round((y0 - y1) / res);
    if (!(w > 0 && h > 0) || w * h > 4000000) throw new Error("La extensión de la malla es inválida o supera cuatro millones de píxeles. Divide la zona.");
    var malla = { epsg: epsg, x0: x0, y0: y0, res: res, w: w, h: h, poligonos: polisXY, cajaGeo: caja };
    malla.mascara = mascaraDeZona(malla);
    var n = 0; for (var i = 0; i < malla.mascara.length; i++) n += malla.mascara[i];
    malla.pixelesZona = n;
    if (!n) throw new Error("La zona no contiene centros de píxeles. Amplíala.");
    malla.k = factorEscalaUTM(x0 + w * res / 2);
    malla.areaPixelReal = res * res / (malla.k * malla.k); // m² sobre el elipsoide
    return malla;
  }

  function mascaraDeZona(m) {
    var mask = new Uint8Array(m.w * m.h);
    // por filas: cruces del borde con la línea central de cada fila (par-impar)
    // Paridad solo entre los anillos de un polígono. Los polígonos se unen.
    m.poligonos.forEach(function (anillos) {
    for (var j = 0; j < m.h; j++) {
      var y = m.y0 - (j + 0.5) * m.res, xs = [];
      anillos.forEach(function (an) {
        for (var i = 0, k = an.length - 1; i < an.length; k = i++) {
          var yi = an[i][1], yk = an[k][1];
          if ((yi > y) !== (yk > y)) xs.push(an[i][0] + (y - yi) * (an[k][0] - an[i][0]) / (yk - yi));
        }
      });
      xs.sort(function (a, b) { return a - b; });
      for (var q = 0; q + 1 < xs.length; q += 2) {
        var c0 = Math.max(0, Math.ceil((xs[q] - m.x0) / m.res - 0.5));
        var c1 = Math.min(m.w - 1, Math.floor((xs[q + 1] - m.x0) / m.res - 0.5));
        for (var c = c0; c <= c1; c++) mask[j * m.w + c] = 1;
      }
    }
    });
    return mask;
  }

  function centroPixel(m, col, fila) { return [m.x0 + (col + 0.5) * m.res, m.y0 - (fila + 0.5) * m.res]; }
  function pixelAGeo(m, col, fila) { var p = centroPixel(m, col, fila); return aGeografico(m.epsg, p[0], p[1]); }

  /* Retícula gruesa de transformación: devuelve una función (col, fila) -> [u, v] en otro sistema,
   * interpolada bilinealmente desde una retícula cada `paso` píxeles. Con paso 16 y 10 m el error
   * frente a la transformación exacta es de milímetros (se prueba en tests). */
  function reticula(m, transformar, paso) {
    paso = paso || 16;
    var nc = Math.ceil(m.w / paso) + 1, nf = Math.ceil(m.h / paso) + 1;
    var U = new Float64Array(nc * nf), V = new Float64Array(nc * nf);
    for (var b = 0; b < nf; b++) for (var a = 0; a < nc; a++) {
      var x = m.x0 + Math.min(a * paso, m.w) * m.res, y = m.y0 - Math.min(b * paso, m.h) * m.res;
      var t = transformar(x, y);
      U[b * nc + a] = t[0]; V[b * nc + a] = t[1];
    }
    return function (col, fila) { // col, fila continuos (esquina superior izquierda = 0,0)
      var fa = Math.min(col / paso, nc - 1.000001), fb = Math.min(fila / paso, nf - 1.000001);
      var a = Math.floor(fa), b = Math.floor(fb), da = fa - a, db = fb - b;
      // los bordes reales de la retícula pueden no estar a múltiplos de paso: corrección exacta
      var xa0 = a * paso, xa1 = Math.min((a + 1) * paso, m.w), yb0 = b * paso, yb1 = Math.min((b + 1) * paso, m.h);
      da = xa1 > xa0 ? (col - xa0) / (xa1 - xa0) : 0; db = yb1 > yb0 ? (fila - yb0) / (yb1 - yb0) : 0;
      var i00 = b * nc + a, i10 = i00 + 1, i01 = i00 + nc, i11 = i01 + 1;
      return [
        (U[i00] * (1 - da) + U[i10] * da) * (1 - db) + (U[i01] * (1 - da) + U[i11] * da) * db,
        (V[i00] * (1 - da) + V[i10] * da) * (1 - db) + (V[i01] * (1 - da) + V[i11] * da) * db
      ];
    };
  }

  return {
    zonaUTM: zonaUTM, epsgUTM: epsgUTM, esUTM: esUTM, definicion: definicion,
    aProyectado: aProyectado, aGeografico: aGeografico, factorEscalaUTM: factorEscalaUTM,
    areaAnillo: areaAnillo, puntoEnPoligono: puntoEnPoligono, densificar: densificar,
    separarReferencia: separarReferencia, poligonosDeGeoJSON: poligonosDeGeoJSON, cajaGeografica: cajaGeografica,
    mallaDeZona: mallaDeZona, mascaraDeZona: mascaraDeZona, centroPixel: centroPixel,
    pixelAGeo: pixelAGeo, reticula: reticula
  };
});
