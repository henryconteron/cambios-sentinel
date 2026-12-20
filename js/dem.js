/* Pendiente del terreno desde las teselas Terrarium de AWS Terrain Tiles (Tilezen; en tierra, SRTM de
 * ~30 m). Se muestrea la elevación en una malla de 30 m alineada con la de trabajo y se calcula la
 * pendiente con el método de Horn (1981). Solo se usa como pista para separar deslizamientos. */
(function (raiz, fabrica) {
  if (typeof module === "object" && module.exports) module.exports = fabrica(require("./geo.js"));
  else { raiz.CS = raiz.CS || {}; raiz.CS.dem = fabrica(raiz.CS.geo); }
})(typeof self !== "undefined" ? self : this, function (geo) {
  "use strict";

  var URL_TESELA = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png";

  function urlTesela(z, x, y) { return URL_TESELA.replace("{z}", z).replace("{x}", x).replace("{y}", y); }

  /* Terrarium: elevación = R·256 + G + B/256 − 32768 (m). */
  function decodificar(r, g, b) { return r * 256 + g + b / 256 - 32768; }

  function lonLatAPixelMundo(lon, lat, z) {
    var n = 256 * Math.pow(2, z), s = Math.sin(lat * Math.PI / 180);
    return [(lon + 180) / 360 * n, (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * n];
  }

  /* cargar(z, x, y) -> Promise<{data: RGBA 256×256}> (en el navegador con canvas; en pruebas, inyectado). */
  async function elevacionEnMalla(m, cargar, opciones) {
    opciones = opciones || {};
    var z = opciones.zoom || 13, paso = opciones.paso || 3; // 3 × 10 m = 30 m
    var mc = { epsg: m.epsg, x0: m.x0, y0: m.y0, res: m.res * paso, w: Math.ceil(m.w / paso) + 2, h: Math.ceil(m.h / paso) + 2 };
    mc.x0 -= mc.res; mc.y0 += mc.res; // un borde extra para la pendiente
    var ret = geo.reticula(mc, function (x, y) { var ll = geo.aGeografico(m.epsg, x, y); return lonLatAPixelMundo(ll[0], ll[1], z); }, 8);
    var px = new Float64Array(mc.w * mc.h), py = new Float64Array(mc.w * mc.h);
    var teselas = {};
    for (var f = 0; f < mc.h; f++) for (var c = 0; c < mc.w; c++) {
      var uv = ret(c + 0.5, f + 0.5), i = f * mc.w + c;
      px[i] = uv[0]; py[i] = uv[1];
      for (var dy = -1; dy <= 1; dy++) for (var dx = -1; dx <= 1; dx++) {
        var tx = Math.floor((uv[0] + dx) / 256), ty = Math.floor((uv[1] + dy) / 256);
        teselas[tx + "/" + ty] = [tx, ty];
      }
    }
    var claves = Object.keys(teselas);
    if (claves.length > (opciones.maxTeselas || 64)) throw new Error("Zona demasiado grande para la pendiente (" + claves.length + " teselas)");
    var datos = {};
    await Promise.all(claves.map(function (k) {
      return cargar(z, teselas[k][0], teselas[k][1]).then(function (t) { datos[k] = t.data; });
    }));
    function elev(gx, gy) { // bilineal en píxeles de mundo (centros en +0.5)
      var x = gx - 0.5, y = gy - 0.5, x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0;
      function v(xx, yy) {
        var tx = Math.floor(xx / 256), ty = Math.floor(yy / 256), d = datos[tx + "/" + ty];
        if (!d) return NaN;
        var o = ((yy - ty * 256) * 256 + (xx - tx * 256)) * 4;
        return decodificar(d[o], d[o + 1], d[o + 2]);
      }
      return (v(x0, y0) * (1 - fx) + v(x0 + 1, y0) * fx) * (1 - fy) + (v(x0, y0 + 1) * (1 - fx) + v(x0 + 1, y0 + 1) * fx) * fy;
    }
    var E = new Float64Array(mc.w * mc.h);
    for (var j = 0; j < E.length; j++) E[j] = elev(px[j], py[j]);
    var pend = pendienteHorn(E, mc.w, mc.h, mc.res / (m.k || 1)); // distancia real = distancia UTM / k
    // a la malla de trabajo (vecino más próximo)
    var out = new Float32Array(m.w * m.h), elevOut = new Float32Array(m.w * m.h);
    for (var ff = 0; ff < m.h; ff++) for (var cc = 0; cc < m.w; cc++) {
      var k = (Math.floor(ff / paso) + 1) * mc.w + Math.floor(cc / paso) + 1;
      out[ff * m.w + cc] = pend[k]; elevOut[ff * m.w + cc] = E[k];
    }
    return { pendiente: out, elevacion: elevOut, zoom: z, teselas: claves.length };
  }

  /* Pendiente en grados por Horn (1981): derivadas con pesos 1-2-1 en una ventana de 3 × 3.
   * `res` en metros (distancia real entre centros). Bordes: NaN. */
  function pendienteHorn(E, w, h, res) {
    var out = new Float64Array(w * h).fill(NaN);
    for (var y = 1; y < h - 1; y++) for (var x = 1; x < w - 1; x++) {
      var a = E[(y - 1) * w + x - 1], b = E[(y - 1) * w + x], c = E[(y - 1) * w + x + 1];
      var d = E[y * w + x - 1], f = E[y * w + x + 1];
      var g = E[(y + 1) * w + x - 1], hh = E[(y + 1) * w + x], i = E[(y + 1) * w + x + 1];
      var dzdx = ((c + 2 * f + i) - (a + 2 * d + g)) / (8 * res);
      var dzdy = ((g + 2 * hh + i) - (a + 2 * b + c)) / (8 * res);
      out[y * w + x] = Math.atan(Math.sqrt(dzdx * dzdx + dzdy * dzdy)) * 180 / Math.PI;
    }
    return out;
  }

  return { URL_TESELA: URL_TESELA, urlTesela: urlTesela, decodificar: decodificar, lonLatAPixelMundo: lonLatAPixelMundo, elevacionEnMalla: elevacionEnMalla, pendienteHorn: pendienteHorn };
});
