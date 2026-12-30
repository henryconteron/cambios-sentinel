/* Búsqueda de escenas Sentinel-2 L2A en Earth Search (Element 84, AWS), API STAC pública y sin claves.
 * Colecciones: sentinel-2-c1-l2a (Colección 1, reprocesada por ESA; preferida) y sentinel-2-l2a
 * (procesamiento original; cubre fechas que la Colección 1 aún no tiene en Earth Search). */
(function (raiz, fabrica) {
  if (typeof module === "object" && module.exports) module.exports = fabrica();
  else { raiz.CS = raiz.CS || {}; raiz.CS.stac = fabrica(); }
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  var API = "https://earth-search.aws.element84.com/v1";
  var COLECCIONES = ["sentinel-2-c1-l2a", "sentinel-2-l2a"];
  // nombre de recurso en el ítem STAC -> banda de Sentinel-2
  var BANDAS = { blue: "B02", green: "B03", red: "B04", nir: "B08", swir16: "B11", swir22: "B12", scl: "SCL" };
  var EXTRA = { rededge3: "B07", nir08: "B8A" }; // para el índice de desplazamiento de nubes (CDI)

  function fechaISO(d) { return d.slice(0, 10); }

  /* Convierte un ítem STAC al formato interno. Toma escala y desplazamiento (offset) de cada recurso
   * desde raster:bands: el desplazamiento es −0.1 para la línea base de procesamiento ≥ 04.00
   * (BOA_ADD_OFFSET = −1000) y 0 antes; así reflectancia = ND·escala + offset.
   * Excepción comprobada con los datos: en la colección sentinel-2-l2a, los ítems reprocesados con
   * earthsearch:boa_offset_applied = true ya traen restado el desplazamiento en los ND, aunque su
   * raster:bands siga diciendo −0.1 (los ND de S2A_17MRU_20211013_1 coinciden con los de la versión
   * 03.01 sin desplazamiento, y los de la Colección 1 del mismo día son 1000 más altos). La marca false no
   * es de fiar en parte de 2022: lector.yaRestado la comprueba con la imagen. */
  function normalizarItem(it, coleccion) {
    var p = it.properties || {};
    var yaAplicado = p["earthsearch:boa_offset_applied"] === true;
    var rec = {};
    Object.keys(BANDAS).concat(Object.keys(EXTRA)).forEach(function (k) {
      var a = it.assets && it.assets[k];
      if (!a || typeof a.href !== "string" || !a.href.trim()) return;
      var rb = (a["raster:bands"] && a["raster:bands"][0]) || {};
      if ((rb.scale != null && (!Number.isFinite(rb.scale) || rb.scale <= 0)) ||
          (rb.offset != null && !Number.isFinite(rb.offset)) || (rb.nodata != null && !Number.isFinite(rb.nodata))) return;
      rec[k] = {
        href: a.href,
        escala: rb.scale != null ? rb.scale : (k === "scl" ? 1 : 0.0001),
        offset: yaAplicado ? 0 : (rb.offset != null ? rb.offset : 0),
        nodata: rb.nodata != null ? rb.nodata : 0,
        res: rb.spatial_resolution || null
      };
    });
    var tesela = p["s2:mgrs_tile"] || (p["grid:code"] ? String(p["grid:code"]).replace("MGRS-", "") : null) ||
      ((p["mgrs:utm_zone"] != null) ? (p["mgrs:utm_zone"] + p["mgrs:latitude_band"] + p["mgrs:grid_square"]) : null);
    return {
      id: it.id,
      coleccion: coleccion || it.collection,
      fechaHora: p.datetime,
      fecha: fechaISO(p.datetime || ""),
      plataforma: p.platform || "",
      tesela: tesela,
      epsg: p["proj:epsg"] || (p["proj:code"] ? parseInt(String(p["proj:code"]).split(":")[1], 10) : null),
      nubes: p["eo:cloud_cover"] != null ? p["eo:cloud_cover"] : null,
      lineaBase: p["s2:processing_baseline"] || null,
      secuencia: p["s2:sequence"] != null ? parseInt(p["s2:sequence"], 10) : 0,
      geometria: it.geometry,
      recursos: rec,
      completo: !!tesela && typeof p.datetime === "string" && /^\d{4}-\d{2}-\d{2}T/.test(p.datetime) &&
        Number.isFinite(Date.parse(p.datetime)) && (p["eo:cloud_cover"] == null ||
        (Number.isFinite(p["eo:cloud_cover"]) && p["eo:cloud_cover"] >= 0 && p["eo:cloud_cover"] <= 100)) &&
        Object.keys(BANDAS).every(function (k) { return !!rec[k]; })
    };
  }

  function numLineaBase(s) { var v = parseFloat(s); return isNaN(v) ? 0 : v; }

  /* Una sola versión por tesela y fecha: Colección 1 primero; si no, la línea base más alta y luego
   * la secuencia más alta (Earth Search guarda reprocesos como _1, _2...). */
  function deduplicar(items) {
    var porClave = {};
    items.forEach(function (it) {
      if (!it.completo) return;
      var clave = it.tesela + "|" + it.fecha;
      var act = porClave[clave];
      if (!act || mejor(it, act)) porClave[clave] = it;
    });
    return Object.keys(porClave).map(function (k) { return porClave[k]; })
      .sort(function (a, b) { return a.fechaHora < b.fechaHora ? -1 : a.fechaHora > b.fechaHora ? 1 : (a.tesela < b.tesela ? -1 : 1); });
  }
  function mejor(a, b) {
    var ca = a.coleccion === "sentinel-2-c1-l2a" ? 1 : 0, cb = b.coleccion === "sentinel-2-c1-l2a" ? 1 : 0;
    if (ca !== cb) return ca > cb;
    var la = numLineaBase(a.lineaBase), lb = numLineaBase(b.lineaBase);
    if (la !== lb) return la > lb;
    return a.secuencia > b.secuencia;
  }

  /* Agrupa escenas por fecha (pasadas): una zona puede caer en dos teselas el mismo día. */
  function agruparPorFecha(items) {
    var g = {};
    items.forEach(function (it) { (g[it.fecha] = g[it.fecha] || []).push(it); });
    return Object.keys(g).sort().map(function (f) {
      var lista = g[f];
      var nubes = lista.reduce(function (s, it) { return s + (it.nubes == null ? 100 : it.nubes); }, 0) / lista.length;
      return { fecha: f, items: lista, nubesTesela: nubes, plataforma: lista.map(function (i) { return i.plataforma; }).join(", ") };
    });
  }

  async function buscarColeccion(coleccion, geometria, desde, hasta, opciones, fetchFn) {
    var url = API + "/search";
    var cuerpo = {
      collections: [coleccion],
      intersects: geometria,
      datetime: desde + "T00:00:00Z/" + hasta + "T23:59:59Z",
      limit: 100
    };
    if (opciones.nubesMax != null && opciones.nubesMax < 100) cuerpo.query = { "eo:cloud_cover": { lte: opciones.nubesMax } };
    var salida = [], paginas = 0, metodo = "POST";
    while (url && paginas < 20) {
      var init = metodo === "POST" ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(cuerpo) } : {};
      var r = await fetchFn(url, init);
      if (!r.ok) throw new Error("Earth Search respondió " + r.status + " (" + coleccion + ")");
      var j = await r.json();
      (j.features || []).forEach(function (f) { salida.push(normalizarItem(f, coleccion)); });
      var sig = (j.links || []).filter(function (l) { return l.rel === "next"; })[0];
      url = null;
      if (sig && (j.features || []).length) {
        url = sig.href;
        if ((sig.method || "GET").toUpperCase() === "POST") {
          metodo = "POST";
          if (sig.body) cuerpo = sig.merge === false ? sig.body : Object.assign({}, cuerpo, sig.body);
        } else metodo = "GET";
      }
      paginas++;
    }
    if (url) throw new Error("Hay más de 20 páginas de escenas. Acorta el periodo.");
    return salida;
  }

  /* Variante GET (sin petición previa de CORS): caja en lugar de geometría y nubosidad filtrada aquí. */
  async function buscarColeccionGET(coleccion, geometria, desde, hasta, opciones, fetchFn) {
    var c = [Infinity, Infinity, -Infinity, -Infinity];
    (function rec(x) { if (typeof x[0] === "number") { c[0] = Math.min(c[0], x[0]); c[1] = Math.min(c[1], x[1]); c[2] = Math.max(c[2], x[0]); c[3] = Math.max(c[3], x[1]); } else x.forEach(rec); })(geometria.coordinates);
    var url = API + "/search?collections=" + coleccion + "&bbox=" + c.map(function (v) { return v.toFixed(6); }).join(",") +
      "&datetime=" + desde + "T00:00:00Z/" + hasta + "T23:59:59Z&limit=100", salida = [], paginas = 0;
    while (url && paginas < 20) {
      var r = await fetchFn(url);
      if (!r.ok) throw new Error("Earth Search respondió " + r.status + " (" + coleccion + ")");
      var j = await r.json();
      (j.features || []).forEach(function (f) { salida.push(normalizarItem(f, coleccion)); });
      var sig = (j.links || []).filter(function (l) { return l.rel === "next" && (l.method || "GET").toUpperCase() === "GET"; })[0];
      url = sig && (j.features || []).length ? sig.href : null;
      paginas++;
    }
    if (url) throw new Error("Hay más de 20 páginas de escenas. Acorta el periodo.");
    return salida.filter(function (it) { return opciones.nubesMax == null || it.nubes == null || it.nubes <= opciones.nubesMax; });
  }

  /* geometria: GeoJSON (Polygon/MultiPolygon) en WGS84. Fechas 'AAAA-MM-DD'. */
  async function buscar(geometria, desde, hasta, opciones, fetchFn) {
    opciones = opciones || {};
    fetchFn = fetchFn || (typeof fetch !== "undefined" ? fetch.bind(globalThis) : null);
    var todos = [], errores = [];
    for (var i = 0; i < COLECCIONES.length; i++) {
      try { todos = todos.concat(await buscarColeccion(COLECCIONES[i], geometria, desde, hasta, opciones, fetchFn)); }
      catch (e) {
        // un TypeError suele ser un bloqueo de red o de CORS en la petición POST: se intenta por GET
        if (e instanceof TypeError) {
          try { todos = todos.concat(await buscarColeccionGET(COLECCIONES[i], geometria, desde, hasta, opciones, fetchFn)); continue; }
          catch (e2) { errores.push(e2.message); continue; }
        }
        errores.push(e.message);
      }
    }
    if (!todos.length && errores.length === COLECCIONES.length) throw new Error(errores.join("; "));
    var incompletos = todos.filter(function (it) { return !it.completo; }).length;
    if (incompletos) errores.push("Se omitieron " + incompletos + " escenas con bandas o metadatos incompletos.");
    if (errores.length && opciones.avisar) opciones.avisar("Catálogo incompleto. " + errores.join(". "));
    return deduplicar(todos);
  }

  return { API: API, COLECCIONES: COLECCIONES, BANDAS: BANDAS, normalizarItem: normalizarItem, deduplicar: deduplicar, agruparPorFecha: agruparPorFecha, buscar: buscar };
});
