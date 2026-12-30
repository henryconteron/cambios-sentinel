/* Exportación: GeoJSON de los parches de cambio, CSV de resultados y GeoTIFF de la clase. */
(function (raiz, fabrica) {
  if (typeof module === "object" && module.exports) module.exports = fabrica(require("./geo.js"), require("./cambio.js"));
  else { raiz.CS = raiz.CS || {}; raiz.CS.exportar = fabrica(raiz.CS.geo, raiz.CS.cambio); }
})(typeof self !== "undefined" ? self : this, function (geo, cambio) {
  "use strict";

  function redondear(v, d) { var f = Math.pow(10, d); return Math.round(v * f) / f; }

  /* Pasa un anillo en píxeles (col, −fila) a lon/lat. */
  function anilloAGeo(an, m) {
    var out = an.map(function (p) { var ll = geo.aGeografico(m.epsg, m.x0 + p[0] * m.res, m.y0 + p[1] * m.res); return [redondear(ll[0], 7), redondear(ll[1], 7)]; });
    out.push(out[0].slice());
    return out;
  }

  /* Un Feature por parche de cambio (componente conexo de 8 vecinos de cualquier clase de pérdida). La
   * clase del parche es la mayoritaria; se guarda también el área de cada clase dentro del parche. */
  function geojsonCambio(res, m, extra) {
    var feats = [], clase = res.clase, n = m.w * m.h;
    var ha = m.areaPixelReal / 1e4;
    var comp = cambio.componentes(clase, m.w, m.h, function (v) { return v >= 1 && v <= 4; });
    var cajas = [];
    for (var e = 0; e <= comp.n; e++) cajas.push({ b: [Infinity, Infinity, -Infinity, -Infinity], sumaD: 0, px: 0, porClase: [0, 0, 0, 0, 0] });
    for (var y = 0; y < m.h; y++) for (var x = 0; x < m.w; x++) {
      var k = y * m.w + x, et = comp.etiquetas[k]; if (!et) continue;
      var c = cajas[et], b = c.b;
      if (x < b[0]) b[0] = x; if (y < b[1]) b[1] = y; if (x > b[2]) b[2] = x; if (y > b[3]) b[3] = y;
      if (res.d && isFinite(res.d[k])) c.sumaD += res.d[k];
      c.px++; c.porClase[clase[k]]++;
    }
    for (var et2 = 1; et2 <= comp.n; et2++) {
      var cj = cajas[et2], bb = cj.b, bw = bb[2] - bb[0] + 1, bh = bb[3] - bb[1] + 1, sub = new Uint8Array(bw * bh);
      for (var yy = 0; yy < bh; yy++) for (var xx = 0; xx < bw; xx++) if (comp.etiquetas[(yy + bb[1]) * m.w + xx + bb[0]] === et2) sub[yy * bw + xx] = 1;
      var polis = cambio.poligonizar(sub, bw, bh);
      var coords = polis.map(function (p) {
        return [p.exterior].concat(p.hoyos).map(function (an) { return anilloAGeo(an.map(function (q) { return [q[0] + bb[0], q[1] - bb[1]]; }), m); });
      });
      var mayor = 1; for (var q = 2; q <= 4; q++) if (cj.porClase[q] > cj.porClase[mayor]) mayor = q;
      var cx = m.x0 + (bb[0] + bw / 2) * m.res, cy = m.y0 - (bb[1] + bh / 2) * m.res, ll = geo.aGeografico(m.epsg, cx, cy);
      var props = {
        id: et2, clase: cambio.CLASES[mayor].clave, descripcion: cambio.CLASES[mayor].nombre,
        pixeles: cj.px, area_ha: redondear(cj.px * ha, 3),
        delta_indice_medio: res.d ? redondear(cj.sumaD / cj.px, 4) : null,
        lon: redondear(ll[0], 6), lat: redondear(ll[1], 6)
      };
      for (var q2 = 1; q2 <= 4; q2++) props["ha_" + cambio.CLASES[q2].clave] = redondear(cj.porClase[q2] * ha, 3);
      feats.push({ type: "Feature", properties: props,
        geometry: coords.length === 1 ? { type: "Polygon", coordinates: coords[0] } : { type: "MultiPolygon", coordinates: coords } });
    }
    feats.sort(function (a, b) { return b.properties.area_ha - a.properties.area_ha; });
    return { type: "FeatureCollection", properties: extra || {}, features: feats };
  }

  function csv(filas) {
    return filas.map(function (f) {
      return f.map(function (v) {
        var s = v == null ? "" : String(v);
        if (typeof v === "string" && /^[\s\u0000-\u001f]*[=+@\-＝＋＠－]/.test(s) &&
            !/^-?\d+(?:\.\d+)?(?:e[+-]?\d+)?$/i.test(s)) s = "'" + s;
        return /[",;\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
      }).join(",");
    }).join("\n") + "\n";
  }

  /* GeoTIFF de un byte con la clase (0 sin cambio, 1–4 pérdida, 5 bajó y sigue verde, 255 sin datos), en la
   * proyección UTM de la malla. Usa el escritor de geotiff.js. */
  function geotiffClase(GT, clase, m, alterada) {
    var valores = alterada ? clase.map(function (c, i) { return c === 0 && alterada[i] ? 5 : c; }) : clase;
    return GT.writeArrayBuffer(valores, {
      height: m.h, width: m.w,
      ModelPixelScale: [m.res, m.res, 0],
      ModelTiepoint: [0, 0, 0, m.x0, m.y0, 0],
      GTModelTypeGeoKey: 1, GTRasterTypeGeoKey: 1,
      ProjectedCSTypeGeoKey: m.epsg,
      GDAL_NODATA: "255"
    });
  }

  return { geojsonCambio: geojsonCambio, csv: csv, geotiffClase: geotiffClase, anilloAGeo: anilloAGeo };
});
