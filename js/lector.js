/* Lectura de ventanas de COG (GeoTIFF optimizados para la nube) con geotiff.js, por peticiones de rango
 * HTTP: solo se descargan los bloques que tocan la zona. Todo se lleva a la malla de trabajo por vecino
 * más próximo (no se inventan valores; con la malla alineada a 60 m las bandas de 10 m no se remuestrean
 * y cada píxel de 20 m se reparte exactamente en 2 × 2 de 10 m). */
(function (raiz, fabrica) {
  if (typeof module === "object" && module.exports) module.exports = fabrica(require("./geo.js"));
  else { raiz.CS = raiz.CS || {}; raiz.CS.lector = fabrica(raiz.CS.geo); }
})(typeof self !== "undefined" ? self : this, function (geo) {
  "use strict";

  var GT = null;          // módulo geotiff (se inyecta)
  var pool = null;        // pool de decodificación en segundo plano (opcional)
  var abiertos = {};      // url -> promesa de {tiff, imagen, info}
  var bytes = 0;          // bytes pedidos (aprox., para informar)
  var esperas = [1000, 3000, 8000]; // ms antes de repetir una lectura que falló

  function configurar(geotiffModulo, opciones) {
    GT = geotiffModulo;
    opciones = opciones || {};
    if (opciones.pool) pool = opciones.pool;
    if (opciones.esperas) esperas = opciones.esperas;
  }

  /* Una comparación son cientos de peticiones: un corte breve de la conexión no debe perder todo el cálculo.
   * Repite la lectura desde cero (sin el archivo a medio abrir) hasta tres veces más. */
  async function reintentar(url, tarea) {
    for (var k = 0; ; k++) {
      try { return await tarea(); }
      catch (e) {
        if (k >= esperas.length || /proyección/.test(e && e.message)) throw e;
        delete abiertos[url];
        await new Promise(function (r) { setTimeout(r, esperas[k]); });
      }
    }
  }

  function epsgDeImagen(img) {
    var k = img.getGeoKeys ? img.getGeoKeys() : (img.geoKeys || {});
    return k.ProjectedCSTypeGeoKey || k.GeographicTypeGeoKey || null;
  }

  function abrir(url) {
    if (!abiertos[url]) {
      abiertos[url] = GT.fromUrl(url, { allowFullFile: false, cacheSize: 200 }).then(function (tiff) {
        return tiff.getImage(0).then(function (img) {
          var o = img.getOrigin(), r = img.getResolution();
          return { tiff: tiff, imagen: img, info: { ox: o[0], oy: o[1], rx: r[0], ry: r[1], w: img.getWidth(), h: img.getHeight(), epsg: epsgDeImagen(img) } };
        });
      });
      abiertos[url].catch(function () { delete abiertos[url]; });
    }
    return abiertos[url];
  }

  function olvidar() { abiertos = {}; }

  async function leerVentana(img, ventana, relleno) {
    var datos = await img.readRasters({ window: ventana, samples: [0], interleave: false, fillValue: relleno, pool: pool || undefined });
    return datos[0];
  }

  /* Lee un recurso en la malla `m`. Devuelve un arreglo tipado de tamaño m.w*m.h (mismo tipo que el
   * archivo) con `relleno` (0) fuera de la imagen. */
  function leerEnMalla(url, m, opciones) { return reintentar(url, function () { return leerUnaVez(url, m, opciones); }); }
  async function leerUnaVez(url, m, opciones) {
    opciones = opciones || {};
    var relleno = opciones.relleno != null ? opciones.relleno : 0;
    var a = await abrir(url);
    var I = a.info, img = a.imagen;
    var n = m.w * m.h;
    var mismaProy = I.epsg === m.epsg;
    var fcol, ffila; // (col, fila) de la malla -> columna/fila continua de la imagen
    if (mismaProy) {
      fcol = function (c) { return (m.x0 + (c + 0.5) * m.res - I.ox) / I.rx; };
      ffila = function (f) { return (m.y0 - (f + 0.5) * m.res - I.oy) / I.ry; };
    }
    var ret = null;
    if (!mismaProy) {
      if (!I.epsg) throw new Error("La imagen no declara su proyección: " + url);
      ret = geo.reticula(m, function (x, y) {
        var ll = geo.aGeografico(m.epsg, x, y), p = geo.aProyectado(I.epsg, ll[0], ll[1]);
        return [(p[0] - I.ox) / I.rx, (p[1] - I.oy) / I.ry];
      }, 16);
    }
    // ventana de lectura: caja de las posiciones de la malla en la imagen
    var c0 = Infinity, c1 = -Infinity, f0 = Infinity, f1 = -Infinity;
    function incluir(u, v) { if (u < c0) c0 = u; if (u > c1) c1 = u; if (v < f0) f0 = v; if (v > f1) f1 = v; }
    if (mismaProy) { incluir(fcol(0), ffila(0)); incluir(fcol(m.w - 1), ffila(m.h - 1)); }
    else {
      for (var t = 0; t <= 20; t++) {
        var s = t / 20;
        [[s * m.w, 0], [s * m.w, m.h], [0, s * m.h], [m.w, s * m.h]].forEach(function (cf) { var uv = ret(cf[0], cf[1]); incluir(uv[0], uv[1]); });
      }
    }
    var ventana = [Math.floor(c0) - 1, Math.floor(f0) - 1, Math.ceil(c1) + 2, Math.ceil(f1) + 2];
    // recortar a la imagen; si no hay intersección, todo relleno
    var vc0 = Math.max(0, ventana[0]), vf0 = Math.max(0, ventana[1]), vc1 = Math.min(I.w, ventana[2]), vf1 = Math.min(I.h, ventana[3]);
    if (vc1 <= vc0 || vf1 <= vf0) { var vacio = new (opciones.tipo || Uint16Array)(n); if (relleno !== 0) vacio.fill(relleno); return vacio; }
    var vw = vc1 - vc0, vh = vf1 - vf0;
    var datos = await leerVentana(img, [vc0, vf0, vc1, vf1], relleno);
    bytes += vw * vh * (datos.BYTES_PER_ELEMENT || 2);
    var salida = new datos.constructor(n);
    if (relleno !== 0) salida.fill(relleno);
    for (var f = 0; f < m.h; f++) {
      for (var c = 0; c < m.w; c++) {
        var u, v;
        if (mismaProy) { u = fcol(c); v = ffila(f); }
        else { var uv = ret(c + 0.5, f + 0.5); u = uv[0]; v = uv[1]; }
        var cu = Math.floor(u) - vc0, fv = Math.floor(v) - vf0;
        if (cu >= 0 && cu < vw && fv >= 0 && fv < vh) salida[f * m.w + c] = datos[fv * vw + cu];
      }
    }
    return salida;
  }

  var SIN_DATO = -32768;

  /* ¿Los ND de este ítem ya traen restado el desplazamiento de −0.1? Earth Search lo marca en cada ítem de
   * sentinel-2-l2a, pero en parte de 2022 la marca dice que no cuando sí. Restarlo otra vez deja reflectancias
   * negativas (NDVI > 1), así que no se confía en la marca: se mide. En vegetación la reflectancia del rojo
   * está muy por debajo de 0.1; si el 5 % más oscuro queda bajo cero al restar, ya estaba restado.
   * Se mira primero la zona y, si no hay vegetación despejada suficiente, cinco ventanas de 3 km de la tesela.
   * Deja en it.desplazamiento "corregido", "comprobado" o "sin comprobar"; estas últimas no se usan. */
  var MIN_VEG = 1000;
  async function yaRestado(it, m) {
    var rojo = it.recursos.red, scl = it.recursos.scl;
    if (it.coleccion !== "sentinel-2-l2a" || !rojo || !scl || !(rojo.offset < 0)) return false;
    if (!it.desplazamiento) {
      var I = (await abrir(rojo.href)).info, mallas = [m], p5 = null;
      [[.5, .5], [.25, .25], [.75, .75], [.25, .75], [.75, .25]].forEach(function (q) {
        mallas.push({ epsg: I.epsg, res: 10, w: 300, h: 300, x0: I.ox + Math.round(q[0] * I.w * I.rx / 60) * 60 - 1500, y0: I.oy + Math.round(q[1] * I.h * I.ry / 60) * 60 + 1500 });
      });
      for (var k = 0; k < mallas.length && p5 == null; k++) {
        var s = await leerEnMalla(scl.href, mallas[k], { relleno: 0 }), r = await leerEnMalla(rojo.href, mallas[k], { relleno: 0 }), v = [];
        for (var i = 0; i < s.length; i++) if (s[i] === 4 && r[i]) v.push(r[i]);
        if (v.length >= MIN_VEG) p5 = Float64Array.from(v).sort()[Math.floor(0.05 * (v.length - 1))];
      }
      it.desplazamiento = p5 == null ? "sin comprobar" : p5 * rojo.escala + rojo.offset < 0 ? "corregido" : "comprobado";
    }
    return it.desplazamiento === "corregido";
  }

  /* Lee una pasada (una o varias teselas del mismo día). Las bandas espectrales salen como reflectancia
   * de superficie × 10 000 en Int16 (con el offset de cada ítem ya aplicado; SIN_DATO = −32768) y la
   * capa SCL como Uint8 (0 = sin dato). El offset se omite si la imagen ya lo trae restado. Si la zona cruza dos teselas, el primer valor válido gana. */
  async function leerPasada(itemsDelDia, m, claves, alAvanzar) {
    var n = m.w * m.h, salida = {}, cubierto = new Uint8Array(n);
    for (var k = 0; k < claves.length; k++) {
      salida[claves[k]] = claves[k] === "scl" ? new Uint8Array(n) : new Int16Array(n).fill(SIN_DATO);
    }
    // Elegir la misma tesela para todas las bandas y SCL del píxel.
    for (var t = 0; t < itemsDelDia.length; t++) {
      var valido = new Uint8Array(n).fill(1), restado = await yaRestado(itemsDelDia[t], m);
      if (itemsDelDia[t].desplazamiento === "sin comprobar") continue;
      for (var u = 0; u < claves.length; u++) {
        var clave = claves[u], arr = salida[clave];
        var rec = itemsDelDia[t].recursos[clave];
        var nd = rec.nodata != null ? rec.nodata : 0;
        var dn = await leerEnMalla(rec.href, m, { relleno: nd });
        var esc = rec.escala * 10000, off = restado ? 0 : rec.offset * 10000;
        for (var j = 0; j < n; j++) {
          if (cubierto[j] || !valido[j]) continue;
          if (dn[j] === nd) { valido[j] = 0; continue; }
          var v = Math.round(dn[j] * esc + off);
          arr[j] = clave === "scl" ? dn[j] : Math.max(-32767, Math.min(32767, v));
        }
        if (alAvanzar) alAvanzar(clave, t);
      }
      for (var i = 0; i < n; i++) {
        if (valido[i]) cubierto[i] = 1;
        else for (var b = 0; b < claves.length; b++) salida[claves[b]][i] = claves[b] === "scl" ? 0 : SIN_DATO;
      }
    }
    return salida;
  }

  function bytesLeidos() { return bytes; }

  return { configurar: configurar, abrir: abrir, olvidar: olvidar, reintentar: reintentar, leerEnMalla: leerEnMalla, leerPasada: leerPasada, yaRestado: yaRestado, SIN_DATO: SIN_DATO, bytesLeidos: bytesLeidos };
});
