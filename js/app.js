/* Interfaz: mapa, zona, búsqueda de escenas, cálculo, capas, resultados y exportación. */
(function () {
  "use strict";
  var CS = window.CS, geo = CS.geo, stac = CS.stac, lector = CS.lector, proc = CS.procesado, flujo = CS.flujo,
    cambio = CS.cambio, dem = CS.dem, hansen = CS.hansen, ex = CS.exportar, graf = CS.graficos;
  var $ = function (id) { return document.getElementById(id); };
  var fmt = graf.fmt;
  var AREA_MAX_KM2 = 150;
  var revision = 0, archivoZona = 0, avisoCatalogo = "", bytesIniciales = 0;
  var compartido = location.hash.indexOf("=") > 0 || !!(history.state && history.state.csEnlace);
  var idsFechas = ["a-desde", "a-hasta", "b-desde", "b-hasta"];

  lector.configurar(window.GeoTIFF, { pool: window.GeoTIFF.Pool ? new window.GeoTIFF.Pool() : null });

  var est = { referencia: null, zona: null, malla: null, escenas: { A: [], B: [] }, res: null, cancelar: false, capa: "despues", ejemplo: null, puesto: {}, km2: 0, avance: null, buscando: false, listo: false };

  /* ------------------------------------------------------------ pestañas */
  function abrir(panel, sinPaso) {
    if (dibujo && panel !== "zona") terminarDibujo();
    document.querySelectorAll(".pestanas button").forEach(function (x) { x.classList.toggle("activa", x.dataset.panel === panel); x.setAttribute("aria-selected", x.dataset.panel === panel ? "true" : "false"); });
    document.querySelectorAll(".panel").forEach(function (p) { p.classList.toggle("activo", p.id === panel); });
    Marco.detalle(panel, sinPaso);
    // El mapa se crea al abrirlo y pasa de una sección a otra: hasta entonces no se pide nada a otros sitios.
    if (panel === "zona" || panel === "cambio") {
      $("hueco-" + panel).appendChild($("bloque-mapa"));
      if (!mapa) crearMapa();
      setTimeout(function () { mapa.invalidateSize(); if (est.zona) encuadrar(panel === "zona"); }, 50);
    }
    if (panel === "metodologia") CS.metodologia.pintar($("metodologia-texto"));
    if (panel === "exactitud") CS.exactitud.mostrar();
  }
  document.querySelectorAll(".pestanas button").forEach(function (b) { b.addEventListener("click", function () { abrir(b.dataset.panel); }); });

  function aviso(t, tipo) {
    if (t && est.listo && Marco.vista() !== "detalle") Marco.aviso(t);
    var n = $("nota-estado");
    n.textContent = t || ""; n.className = "nota-estado" + (t ? "" : " oculta") + (tipo ? " " + tipo : "");
  }

  /* ------------------------------------------------------------ mapa */
  var mapa = null, capaZona = null, capaReferencia = null, capaRaster = null, capaCambio = null;
  function crearMapa() {
    mapa = L.map("mapa", { zoomControl: true, preferCanvas: true }).setView([-1.5, -78.3], 7);
    var bases = {
      "Satélite (Esri)": L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}", { maxZoom: 19, attribution: "Imágenes &copy; Esri, Maxar, Earthstar Geographics" }),
      "OpenStreetMap": L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: "&copy; colaboradores de OpenStreetMap" }),
      "Topográfico (OpenTopoMap)": L.tileLayer("https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png", { maxZoom: 17, attribution: "Mapa &copy; OpenTopoMap (CC-BY-SA), datos &copy; OpenStreetMap" })
    };
    bases["Satélite (Esri)"].addTo(mapa);
    L.control.layers(bases, null, { position: "topright" }).addTo(mapa);
    L.control.scale({ imperial: false }).addTo(mapa);
    capaZona = L.geoJSON(null, { style: { color: "#ffcc00", weight: 2, fill: false, dashArray: "6 4" } }).addTo(mapa);
    capaReferencia = L.geoJSON(null, { style: { color: "#289cff", weight: 3, fillOpacity: 0.08 } }).addTo(mapa);
    if (est.referencia) { capaReferencia.addData(est.referencia); estadoReferencia(); }
    var leyenda = L.control({ position: "bottomleft" });
    leyenda.onAdd = function () { var d = L.DomUtil.create("div", "leyenda-mapa oculto"); d.id = "leyenda"; return d; };
    leyenda.addTo(mapa);
    mapa.on("click", clicMapa); mapa.on("mousemove", moverMapa);
    mapa.on("dblclick", function () { if (dibujo && dibujo.modo === "poli") cerrarPoligono(); });
    if (est.zona) capaZona.addData(est.zona);
    pintarCapas();
  }

  /* ------------------------------------------------------------ dibujo de la zona */
  function encuadrar(ambas) {
    var limites = capaZona.getBounds();
    if (ambas && est.referencia) limites.extend(capaReferencia.getBounds());
    if (limites.isValid()) mapa.fitBounds(limites, { padding: [20, 20] });
  }
  var dibujo = null;
  function terminarDibujo() {
    if (!mapa) return;
    if (dibujo && dibujo.capa) mapa.removeLayer(dibujo.capa);
    dibujo = null; mapa.getContainer().style.cursor = "";
    ["z-rect", "z-poli", "r-rect", "r-poli"].forEach(function (id) { $(id).classList.remove("modo-activo"); });
    mapa.doubleClickZoom.enable();
  }
  function empezarDibujo(modo, referencia) {
    terminarDibujo();
    archivoZona++;
    dibujo = { modo: modo, referencia: referencia, puntos: [], capa: L.polyline([], { color: referencia ? "#289cff" : "#ffcc00", weight: 2 }).addTo(mapa) };
    if (referencia) aviso(modo === "rect" ? "Marca dos esquinas de la referencia. Esc cancela." : "Marca la referencia y toca el primer vértice para cerrar. Esc cancela.");
    mapa.getContainer().style.cursor = "crosshair";
    $((referencia ? "r-" : "z-") + modo).classList.add("modo-activo");
    mapa.doubleClickZoom.disable();
  }
  $("z-rect").onclick = function () { empezarDibujo("rect"); };
  $("z-poli").onclick = function () { empezarDibujo("poli"); };
  $("r-rect").onclick = function () { empezarDibujo("rect", true); };
  $("r-poli").onclick = function () { empezarDibujo("poli", true); };
  function aplicarDibujo(g) {
    var esRef = dibujo.referencia;
    terminarDibujo();
    if (esRef) fijarReferencia(g);
    else fijarZona(g);
  }
  function clicMapa(e) {
    if (!dibujo) { consultar(e.latlng); return; }
    var p = [e.latlng.lng, e.latlng.lat];
    if (dibujo.modo === "rect") {
      dibujo.puntos.push(p);
      if (dibujo.puntos.length === 2) {
        var a = dibujo.puntos[0], b = dibujo.puntos[1];
        var x0 = Math.min(a[0], b[0]), x1 = Math.max(a[0], b[0]), y0 = Math.min(a[1], b[1]), y1 = Math.max(a[1], b[1]);
        aplicarDibujo({ type: "Polygon", coordinates: [[[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]]] });
      }
    } else {
      if (dibujo.puntos.length >= 3) {
        var p0 = mapa.latLngToContainerPoint([dibujo.puntos[0][1], dibujo.puntos[0][0]]);
        if (p0.distanceTo(e.containerPoint) < 12) { cerrarPoligono(); return; }
      }
      dibujo.puntos.push(p);
    }
    if (dibujo) dibujo.capa.setLatLngs(dibujo.puntos.map(function (q) { return [q[1], q[0]]; }));
  }
  function moverMapa(e) {
    if (!dibujo || !dibujo.puntos.length) return;
    var pts = dibujo.puntos.slice(), c = [e.latlng.lng, e.latlng.lat];
    if (dibujo.modo === "rect") { var a = pts[0]; pts = [a, [c[0], a[1]], c, [a[0], c[1]], a]; } else pts.push(c);
    dibujo.capa.setLatLngs(pts.map(function (q) { return [q[1], q[0]]; }));
  }
  function cerrarPoligono() {
    var pts = dibujo.puntos.slice();
    // el doble clic agrega dos puntos casi iguales: quitar repetidos
    pts = pts.filter(function (q, i) { return i === 0 || Math.abs(q[0] - pts[i - 1][0]) + Math.abs(q[1] - pts[i - 1][1]) > 1e-9; });
    if (pts.length < 3) { terminarDibujo(); aviso("El polígono necesita al menos tres vértices.", "error"); return; }
    pts.push(pts[0]);
    aplicarDibujo({ type: "Polygon", coordinates: [pts] });
  }
  document.addEventListener("keydown", function (e) { if (e.key === "Escape" && dibujo) terminarDibujo(); });
  $("z-borrar").onclick = function () { terminarDibujo(); fijarZona(null); };

  document.querySelectorAll(".panel button[data-archivo]").forEach(function (b) {
    b.onclick = function () { $(b.dataset.archivo).click(); };
  });
  $("z-archivo").onchange = $("r-archivo").onchange = function (e) {
    var esRef = this.id === "r-archivo";
    var f = e.target.files[0]; if (!f) return;
    var turno = ++archivoZona;
    f.text().then(function (t) {
      if (turno !== archivoZona) return;
      var g = /\.kml$/i.test(f.name) || /<kml/i.test(t) ? kmlAGeoJSON(t) : JSON.parse(t);
      var polis = geo.poligonosDeGeoJSON(g);
      terminarDibujo();
      var fijar = esRef ? fijarReferencia : fijarZona;
      fijar(polis.length === 1 ? { type: "Polygon", coordinates: cerrar(polis[0]) } : { type: "MultiPolygon", coordinates: polis.map(cerrar) });
    }).catch(function (err) { if (turno === archivoZona) aviso("No se pudo leer la " + (esRef ? "referencia" : "zona") + ". " + err.message +
      (esRef && est.referencia ? " Se conserva la referencia anterior." : ""), "error"); });
    e.target.value = "";
  };
  function cerrar(p) { return p.map(function (an) { return an.concat([an[0]]); }); }
  function kmlAGeoJSON(t) {
    var doc = new DOMParser().parseFromString(t, "application/xml"), polis = [];
    if (doc.querySelector("parsererror")) throw new Error("XML mal formado");
    doc.querySelectorAll("Polygon").forEach(function (pg) {
      var anillos = [];
      if (pg.querySelectorAll("outerBoundaryIs coordinates").length !== 1) throw new Error("falta el contorno exterior");
      ["outerBoundaryIs", "innerBoundaryIs"].forEach(function (tipo) {
        pg.querySelectorAll(tipo).forEach(function (b) {
          var c = b.querySelector("coordinates");
          if (!c) throw new Error("faltan coordenadas");
          anillos.push(c.textContent.trim().split(/\s+/).map(function (s) {
            var v = s.split(",");
            if (v.length < 2 || v.length > 3 || !v.every(function (x) { return /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(x); }))
              throw new Error("cada punto necesita longitud,latitud con punto decimal");
            return [+v[0], +v[1]];
          }));
        });
      });
      if (anillos.length) polis.push(anillos);
    });
    if (!polis.length) throw new Error("el KML no tiene polígonos");
    return { type: "MultiPolygon", coordinates: polis };
  }

  function usaReferencia() { return $("p-metodo").value === "referencia"; }
  function estadoReferencia() {
    var hay = !!est.referencia, activa = usaReferencia(), falta = activa && !hay;
    ["r-rect", "r-poli", "r-abrir"].forEach(function (id) { $(id).disabled = !est.malla; });
    $("r-borrar").disabled = !hay && !activa;
    $("r-seguir").disabled = !est.malla || falta;
    $("r-info").textContent = !est.malla ? "Primero delimita la zona de estudio." : !hay ? "Elige la referencia en el mapa o abre un archivo." :
      activa ? "Referencia activa. Comprueba los dos contornos antes de comparar." : "Referencia guardada e inactiva. Puedes activarla en El cambio.";
    $("r-cambio").classList.toggle("oculto", !activa);
    $("r-estado").textContent = falta ? "Falta elegir una referencia estable en La zona." :
      "El corte se estima fuera de la zona de estudio. Comprueba la estabilidad con información independiente.";
    $("r-comparar").disabled = falta;
    $("r-imagenes").classList.toggle("oculto", !activa);
    $("r-imagenes").textContent = falta ? "Elegir referencia estable" : "Revisar referencia activa";
    if (capaReferencia) capaReferencia.setStyle({ opacity: activa ? 1 : 0.55, dashArray: activa ? null : "3 6" });
  }
  function abrirReferencia() {
    $("r-panel").open = true;
    abrir("zona");
    $("r-panel").querySelector("summary").focus();
  }
  $("r-ir").onclick = $("r-imagenes").onclick = abrirReferencia;
  $("r-seguir").onclick = $("r-comparar").onclick = function () { abrir("imagenes"); };
  $("r-borrar").onclick = function () { fijarReferencia(null); };

  function mallaReferencia(g, m) {
    if (!m) throw new Error("Elige primero una zona de estudio válida.");
    geo.separarReferencia(est.zona, g);
    var mr = geo.mallaDeZona(g, { res: m.res, epsg: m.epsg });
    if (mr.pixelesZona < 50) throw new Error("Amplía la referencia hasta incluir al menos 50 píxeles.");
    if (mr.pixelesZona * mr.areaPixelReal > AREA_MAX_KM2 * 1e6) throw new Error("La referencia supera " + AREA_MAX_KM2 + " km².");
    return mr;
  }
  function colocarReferencia(g) {
    est.referencia = g;
    if (capaReferencia) {
      capaReferencia.clearLayers();
      if (g) capaReferencia.addData(g);
    }
  }
  function fijarReferencia(g, restaurando) {
    try {
      if (g) mallaReferencia(g, est.malla);
    } catch (err) {
      if (restaurando) throw err;
      aviso(err.message + (est.referencia ? " Se conserva la referencia anterior." : ""), "error"); return false;
    }
    archivoZona++;
    terminarDibujo();
    colocarReferencia(g);
    if (!restaurando) {
      if (g) $("p-metodo").value = "referencia";
      else if (usaReferencia()) $("p-metodo").value = "robusto";
      invalidar(false); mostrarMetodo(); guardar();
      aviso(g ? "Referencia elegida. Compara en Las imágenes." : "Se quitó la referencia. Revisa el método antes de comparar.");
      Marco.refrescar();
    }
    $("r-panel").open = !!g;
    if (mapa && est.zona) encuadrar(true);
    estadoReferencia();
    return true;
  }

  function fijarZona(g, sinZoom) {
    var m;
    try { if (g) m = geo.mallaDeZona(g, { res: 10 }); }
    catch (err) { aviso(err.message + (est.zona ? " Se conserva la zona anterior." : ""), "error"); return false; }
    archivoZona++;
    terminarDibujo();
    if (est.referencia) {
      colocarReferencia(null);
      if (usaReferencia()) $("p-metodo").value = "robusto";
      mostrarMetodo();
      if (g) aviso("Al sustituir la zona se quitó la referencia anterior. Elige otra si la necesitas.");
    }
    est.zona = g; est.malla = null; est.km2 = 0; est.pixeles = 0;
    est.ejZona = !!g && JSON.stringify(g) === JSON.stringify(EJEMPLOS.yutzupino.zona);
    origenEjemplo();
    if (capaZona) capaZona.clearLayers();
    invalidar(true);
    if (!g) { $("z-info").textContent = ""; actualizarBotones(); guardar(); if (est.listo) Marco.refrescar(); return; }
    try {
      var km2 = m.pixelesZona * m.areaPixelReal / 1e6;
      est.km2 = km2; est.pixeles = m.pixelesZona; est.epsg = m.epsg;
      if (capaZona) capaZona.addData(g);
      if (mapa && !sinZoom) mapa.fitBounds(capaZona.getBounds(), { padding: [20, 20] });
      $("z-info").innerHTML = "Área: <b>" + (km2 < 0.005 ? "menos de 0,01" : fmt(km2, 2)) + " km²</b> · malla UTM " + (m.epsg % 100) + (m.epsg > 32700 ? "S" : "N") + " (EPSG:" + m.epsg + "), " + m.w + " × " + m.h + " píxeles de 10 m." +
        (km2 > AREA_MAX_KM2 ? ' <span class="aviso-txt">Es más que el máximo de ' + AREA_MAX_KM2 + " km²: achica la zona.</span>" : km2 > 60 ? ' <span class="aviso-txt">Zona grande: el cálculo puede tardar varios minutos.</span>' : "");
      est.malla = km2 <= AREA_MAX_KM2 ? m : null;
    } catch (err) { aviso(err.message, "error"); }
    actualizarBotones(); guardar(); if (est.listo) Marco.refrescar(); return true;
  }
  function invalidar(busqueda) {
    revision++; $("progreso").classList.add("oculto"); est.buscando = false; est.error = "";
    if (est.avance) { est.cancelar = true; est.avance = null; clearTimeout(est.reloj); $("progreso").classList.add("oculto"); $("cancelar").disabled = true; }
    if (busqueda) { est.escenas = { A: [], B: [] }; $("escenas").innerHTML = ""; avisoCatalogo = ""; }
    if (est.res) quitarResultado();
    actualizarBotones();
  }
  function quitarResultado() {
    est.res = null; cacheCapas = {};
    if (mapa) mapa.closePopup();
    if (mapa) { if (capaRaster) mapa.removeLayer(capaRaster); if (capaCambio) mapa.removeLayer(capaCambio); capaRaster = capaCambio = null; pintarLeyenda(); }
    document.querySelectorAll("#capas button").forEach(function (b) { b.disabled = true; }); $("ver-cambio").disabled = true;
    $("resultados").innerHTML = "<p class='nota'>Todavía no hay una comparación. Hazla en Las imágenes.</p>";
    CS.exactitud.nuevoResultado(null);
  }

  /* ------------------------------------------------------------ fechas y ejemplo */
  var EJEMPLOS = {
    yutzupino: {
      zona: { type: "Polygon", coordinates: [[[-77.835, -1.072], [-77.785, -1.072], [-77.785, -1.035], [-77.835, -1.035], [-77.835, -1.072]]] },
      a: ["2021-09-01", "2021-10-31"], b: ["2022-04-01", "2022-09-30"],
      nota: "Ejemplo de posible cambio de cobertura en la zona donde MAAP documentó minería de oro en Yutzupino, en el río Jatunyacu cerca de Puerto Napo. MAAP #151 (Amazon Conservation y EcoCiencia, 2022) reportó 70 ha nuevas entre octubre de 2021 y enero de 2022, más 6 ha en enero, con imágenes Planet. En enero y febrero de 2022 las pasadas de Sentinel-2 están nubladas sobre la confluencia, por eso el periodo después va de abril a septiembre de 2022."
    }
  };
  function abrirEjemplo(k) {
    var e = EJEMPLOS[k]; if (!e) return;
    $("a-desde").value = e.a[0]; $("a-hasta").value = e.a[1]; $("b-desde").value = e.b[0]; $("b-hasta").value = e.b[1];
    est.puesto.fechas = 1; est.ejFechas = [true, true, true, true]; fijarZona(e.zona); aviso(Marco.vista() === "detalle" ? e.nota : "");
  }
  $("z-ejemplo").onchange = function () { abrirEjemplo(this.value); };
  ["a-desde", "a-hasta", "b-desde", "b-hasta"].forEach(function (id) { $(id).addEventListener("change", cambioFechas); });
  // Las pasadas encontradas son de las fechas anteriores.
  function origenEjemplo() {
    var e = EJEMPLOS.yutzupino, fechas = e.a.concat(e.b);
    est.ejFechas = fechas.map(function (f, i) { return !!(est.ejFechas && est.ejFechas[i]) && $(idsFechas[i]).value === f; });
    est.ejemplo = est.ejZona || est.ejFechas.some(Boolean) ? "yutzupino" : null;
    $("z-ejemplo").value = est.ejZona ? "yutzupino" : "";
  }
  function cambioFechas() { est.puesto.fechas = 1; origenEjemplo(); invalidar(true); guardar(); Marco.refrescar(); }
  function validos(ids) {
    for (var i = 0; i < ids.length; i++) {
      var e = $(ids[i]);
      if (e.value === "" || e.validity.badInput || e.validity.rangeUnderflow || e.validity.rangeOverflow ||
          (e.type === "number" && !Number.isFinite(e.valueAsNumber)) || (e.id === "max-pasadas" && !Number.isInteger(e.valueAsNumber))) {
        aviso("Revisa " + e.closest("label").textContent.trim() + (e.type === "number" ? " (" + e.min + " a " + e.max + ")" : "") + ".", "error");
        return false;
      }
    }
    return true;
  }
  var filtros = ["nubes-max", "max-pasadas"];
  filtros.forEach(function (id) { $(id).onchange = function () { invalidar(true); if (validos(filtros)) guardar(); Marco.refrescar(); }; });
  function fechasIniciales() {
    var hoy = new Date(), iso = function (d) { return d.toISOString().slice(0, 10); };
    var b1 = new Date(hoy), b0 = new Date(hoy); b0.setMonth(b0.getMonth() - 4);
    var a1 = new Date(hoy), a0 = new Date(hoy); a1.setFullYear(a1.getFullYear() - 1); a0.setFullYear(a0.getFullYear() - 1); a0.setMonth(a0.getMonth() - 4);
    $("a-desde").value = iso(a0); $("a-hasta").value = iso(a1); $("b-desde").value = iso(b0); $("b-hasta").value = iso(b1);
  }
  fechasIniciales();

  function actualizarBotones() {
    estadoReferencia();
    $("buscar").disabled = !est.malla || est.buscando || !!est.avance;
    var hayEscenas = est.escenas.A.some(function (p) { return p.usar; }) && est.escenas.B.some(function (p) { return p.usar; });
    $("calcular").disabled = !est.malla || (usaReferencia() && !est.referencia) || !hayEscenas || !!est.avance || est.buscando;
    ["x-geojson", "x-csv", "x-png", "x-tif"].forEach(function (id) { $(id).disabled = !est.res; });
    $("x-zona").disabled = !est.zona;
  }

  /* ------------------------------------------------------------ búsqueda de escenas */
  $("buscar").onclick = async function () {
    if (!validos(filtros)) return;
    var a0 = $("a-desde").value, a1 = $("a-hasta").value, b0 = $("b-desde").value, b1 = $("b-hasta").value;
    if (!(a0 && a1 && b0 && b1) || a0 > a1 || b0 > b1) { aviso("Revisa las fechas de los periodos.", "error"); return; }
    if (a1 >= b0) { aviso("El periodo antes debe terminar antes de que empiece el periodo después.", "error"); return; }
    invalidar(true); var turno = revision, alertas = new Set();
    this.disabled = true; est.buscando = true; aviso("Buscando escenas en Earth Search…"); Marco.refrescar();
    try {
      var nubes = +$("nubes-max").value, maxP = +$("max-pasadas").value;
      var opciones = { nubesMax: nubes, avisar: function (s) { alertas.add(s); } };
      var r = await Promise.all([stac.buscar(est.zona, a0, a1, opciones), stac.buscar(est.zona, b0, b1, opciones)]);
      if (turno !== revision) return;
      avisoCatalogo = Array.from(alertas).join(" ");
      ["A", "B"].forEach(function (P, i) {
        var g = stac.agruparPorFecha(r[i]);
        var orden = g.slice().sort(function (x, y) { return x.nubesTesela - y.nubesTesela; });
        orden.forEach(function (p, k) { p.usar = k < maxP; });
        est.escenas[P] = g;
      });
      pintarEscenas();
      var na = est.escenas.A.length, nb = est.escenas.B.length;
      aviso(na && nb ? "Encontré " + na + " pasadas antes y " + nb + " después. Marqué las " + maxP + " con menos nubes de cada periodo." : "No hay pasadas en " + (!na ? "el periodo antes" : "el periodo después") + " con esa nubosidad. Amplía las fechas o sube la nubosidad máxima.", na && nb ? "" : "error");
      if (avisoCatalogo) aviso(avisoCatalogo, "error");
    } catch (err) {
      if (turno !== revision) return;
      aviso("No pude buscar en Earth Search: " + err.message + ". Si persiste, puede ser un problema de red o del servicio.", "error");
    }
    this.disabled = false; est.buscando = false; actualizarBotones(); Marco.refrescar();
  };

  function pintarEscenas() {
    var cont = $("escenas"); cont.innerHTML = "";
    ["A", "B"].forEach(function (P) {
      var h = document.createElement("div"); h.className = "lista-escenas";
      h.innerHTML = "<h3>" + (P === "A" ? "Antes" : "Después") + " <span class='nota'>(" + est.escenas[P].length + " pasadas)</span></h3>";
      var t = document.createElement("table"); t.className = "tabla escenas-tabla";
      t.innerHTML = "<thead><tr><th></th><th>Fecha</th><th>Satélite</th><th class='num'>Nubes en la tesela</th><th>Colección</th></tr></thead>";
      var tb = document.createElement("tbody");
      est.escenas[P].forEach(function (p, i) {
        var tr = document.createElement("tr");
        var col = p.items.map(function (it) { return it.coleccion === "sentinel-2-c1-l2a" ? "C1" : "L2A " + (it.lineaBase || ""); }).join(", ");
        tr.innerHTML = "<td><input type='checkbox' " + (p.usar ? "checked" : "") + " aria-label='Usar " + Marco.esc(p.fecha) + "'></td><td>" + Marco.esc(p.fecha) + "</td><td>" + Marco.esc(p.plataforma.replace(/sentinel-/gi, "S")) + "</td><td class='num'>" + fmt(p.nubesTesela, 0) + " %</td><td class='nota'>" + Marco.esc(col) + "</td>";
        tr.querySelector("input").onchange = function () { p.usar = this.checked; invalidar(false); };
        tb.appendChild(tr);
      });
      t.appendChild(tb); h.appendChild(t); cont.appendChild(h);
    });
  }

  /* ------------------------------------------------------------ parámetros */
  var DEF = { "p-indice": "ndvi", "p-metodo": "robusto", "p-k": 3, "p-fijo": -0.3, "p-vegA": 0.5, "p-vegB": 0.5, "p-suelo": 0.2, "p-agua": 0, "p-pend": 20, "p-umc": 0.3, "p-buffer": 30, "p-cdi": true, "p-fmask": true, "p-temporal": true, "p-dem": true, "p-hansen": true };
  function leerParametros() {
    return {
      indice: $("p-indice").value, metodo: $("p-metodo").value, k: +$("p-k").value, umbralFijo: +$("p-fijo").value,
      vegAntes: +$("p-vegA").value, vegDespues: +$("p-vegB").value, sueloNDVI: +$("p-suelo").value, aguaMNDWI: +$("p-agua").value,
      pendienteDesl: +$("p-pend").value, umcHa: +$("p-umc").value, bufferM: +$("p-buffer").value,
      cdi: $("p-cdi").checked, fmask: $("p-fmask").checked, temporal: $("p-temporal").checked, dem: $("p-dem").checked, hansen: $("p-hansen").checked
    };
  }
  function ponerParametros(p) {
    Object.keys(DEF).forEach(function (id) {
      var v = p && p[id] != null ? p[id] : DEF[id], e = $(id);
      if (e.type === "checkbox") e.checked = v === true || v === "1" || v === 1; else e.value = v;
    });
    mostrarMetodo();
  }
  function mostrarMetodo() {
    var m = $("p-metodo").value;
    $("c-k").classList.toggle("oculto", m !== "robusto" && m !== "referencia"); $("c-fijo").classList.toggle("oculto", m !== "fijo");
  }
  $("p-metodo").onchange = mostrarMetodo;
  function parametrosValidos() { return validos(Object.keys(DEF).filter(function (id) { return $(id).type !== "checkbox"; })); }
  $("p-defecto").onclick = function () { ponerParametros(null); invalidar(false); guardar(); Marco.refrescar(); };
  Object.keys(DEF).forEach(function (id) {
    $(id).addEventListener("change", function () {
      if (!parametrosValidos()) { invalidar(false); Marco.refrescar(); return; }
      if (est.avance || (usaReferencia() && est.res && !est.res.externa) || /p-(cdi|fmask|temporal|buffer|dem|hansen)/.test(id)) invalidar(false);
      actualizarBotones(); guardar(); if (est.res) redetectar(); else Marco.refrescar();
    });
  });

  /* ------------------------------------------------------------ cálculo */
  function progreso(f, t) {
    $("progreso").classList.remove("oculto"); est.avance = { f: f, t: t, mb: (lector.bytesLeidos() - bytesIniciales) / 1048576 }; clearTimeout(est.reloj); est.reloj = setTimeout(Marco.refrescar, 150);
    $("progreso-barra").style.width = Math.round(100 * f) + "%";
    $("progreso-texto").textContent = t + " · " + fmt((lector.bytesLeidos() - bytesIniciales) / 1048576, 0) + " MiB de ventanas sin comprimir";
  }
  function pausa() { return new Promise(function (r) { setTimeout(r, 0); }); }

  $("cancelar").onclick = function () { invalidar(false); aviso("Cálculo cancelado."); Marco.refrescar(); };

  $("calcular").onclick = async function () {
    var m = est.malla; if (!m || !parametrosValidos() || !validos(filtros)) return;
    if (usaReferencia() && !est.referencia) { aviso("Elige la referencia estable en La zona.", "error"); return; }
    invalidar(false);
    var turno = revision;
    bytesIniciales = lector.bytesLeidos();
    var par = leerParametros();
    var pas = { A: est.escenas.A.filter(function (p) { return p.usar; }), B: est.escenas.B.filter(function (p) { return p.usar; }) };
    /* Si todas las escenas elegidas están en la misma zona UTM, la malla se hace en esa zona: así las
     * bandas se leen sin reproyectar (la zona UTM del centro del área puede ser la vecina). */
    var epsgs = {};
    pas.A.concat(pas.B).forEach(function (p) { p.items.forEach(function (it) { if (it.epsg) epsgs[it.epsg] = (epsgs[it.epsg] || 0) + 1; }); });
    var lista = Object.keys(epsgs);
    if (lista.length === 1 && +lista[0] !== m.epsg && geo.esUTM(+lista[0])) {
      try { m = geo.mallaDeZona(est.zona, { res: 10, epsg: +lista[0] }); }
      catch (err) { aviso(err.message, "error"); return; }
      est.km2 = m.pixelesZona * m.areaPixelReal / 1e6; est.pixeles = m.pixelesZona; est.epsg = m.epsg;
      est.malla = m;
      $("z-info").textContent = "Área aproximada " + (est.km2 < 0.005 ? "menos de 0,01" : fmt(est.km2, 2)) + " km² · EPSG:" + m.epsg + ", " + m.w + " × " + m.h + " píxeles de 10 m.";
    }
    this.disabled = true; $("cancelar").disabled = false; est.cancelar = false; aviso(""); est.avance = { f: 0, t: "Empezando", mb: 0 }; est.error = ""; Marco.refrescar();
    var opcionesNubes = { buffer: Math.round(par.bufferM / m.res), cdi: par.cdi, fmask: par.fmask, temporal: par.temporal };
    try {
      var mr = usaReferencia() ? mallaReferencia(est.referencia, m) : null, externa = null;
      var comp = {}, total = (pas.A.length + pas.B.length) * (mr ? 2 : 1), hechas = 0;
      for (var P of ["A", "B"]) {
        comp[P] = await flujo.procesarPeriodo(pas[P].map(function (p) { return p.items; }), m, opcionesNubes, function (i, clave) {
          if (turno !== revision || est.cancelar) throw new Error("cancelado");
          progreso((hechas + i + 0.5) / (total + 2), (P === "A" ? "Antes" : "Después") + ": pasada " + (i + 1) + " de " + pas[P].length + " (" + pas[P][i].fecha + "), banda " + clave);
        });
        hechas += pas[P].length;
        await pausa();
        if (turno !== revision) return;
      }
      if (mr) {
        externa = await flujo.leerReferencia(mr, pas, comp, opcionesNubes, function (periodo, i, cantidad, banda) {
          if (turno !== revision) throw new Error("cancelado");
          var previas = periodo === "A" ? 0 : comp.A.pasadasUsadas;
          progreso((hechas + previas + i + 0.5) / (total + 2), "Referencia " + (periodo === "A" ? "antes" : "después") +
            " · pasada " + (i + 1) + " de " + cantidad + ", banda " + banda);
        });
        if (turno !== revision) return;
      }
      var brillo = { corregido: [], "sin comprobar": [] };
      ["A", "B"].forEach(function (P) { comp[P].detalle.forEach(function (d, i) { pas[P][i].items.forEach(function (it) { if (brillo[it.desplazamiento] && (d.usada || it.desplazamiento !== "corregido")) brillo[it.desplazamiento].push(it.id); }); }); });
      var n = m.w * m.h, I = {};
      progreso((total + 0.2) / (total + 2), "Calculando índices");
      ["A", "B"].forEach(function (P) { I[P] = {}; ["ndvi", "nbr", "mndwi"].forEach(function (k) { I[P][k] = proc.calcularIndice(k, comp[P].bandas, n); }); });
      var pend = null, loss = null, avisos = avisoCatalogo ? [avisoCatalogo] : [];
      if (brillo["sin comprobar"].length) avisos.push("No se usó " + brillo["sin comprobar"].join(", ") + ": no hay vegetación despejada para comprobar el ajuste de brillo que declara el catálogo.");
      if (par.dem) {
        progreso((total + 0.5) / (total + 2), "Pendiente del terreno");
        try { pend = (await dem.elevacionEnMalla(m, cargarTesela)).pendiente; } catch (e) { avisos.push("No se pudo calcular la pendiente (" + e.message + "): no se separan posibles deslizamientos."); }
      }
      if (turno !== revision) return;
      var anio = +$("b-hasta").value.slice(0, 4);
      if (par.hansen && anio > hansen.ANIO_MAX) avisos.push("Hansen v1.12 solo llega a " + hansen.ANIO_MAX + ". No se puede comparar todo el periodo.");
      else if (par.hansen) {
        progreso((total + 1.2) / (total + 2), "Pérdida de bosque de Hansen");
        try { loss = await hansen.leerEnMalla(m); } catch (e) { avisos.push("No se pudo leer Hansen et al. (" + e.message + ")."); }
      }
      if (turno !== revision) return;
      est.res = { m: m, comp: comp, I: I, externa: externa, pend: pend, loss: loss, pasadas: pas, avisos: avisos, corregidas: brillo.corregido, periodos: { a: [$("a-desde").value, $("a-hasta").value], b: [$("b-desde").value, $("b-hasta").value] }, opcionesNubes: opcionesNubes };
      progreso(1, "Listo");
      redetectar();
      setTimeout(function () { if (turno === revision) $("progreso").classList.add("oculto"); }, 1200);
    } catch (err) {
      if (turno !== revision) return;
      if (est.res) quitarResultado();
      $("progreso").classList.add("oculto");
      est.error = err.message;
      aviso(err.message === "cancelado" ? "Cálculo cancelado." : "Falló el cálculo: " + err.message + (/fetch|network|Failed/i.test(err.message) ? ". Revisa la conexión; los datos vienen de AWS." : ""), "error");
      console.error(err);
    }
    clearTimeout(est.reloj); est.avance = null; $("cancelar").disabled = true; actualizarBotones(); Marco.refrescar();
  };

  /* Tesela Terrarium -> RGBA */
  function cargarTesela(z, x, y) {
    return fetch(dem.urlTesela(z, x, y)).then(function (r) { if (!r.ok) throw new Error("tesela " + r.status); return r.blob(); })
      .then(function (b) { return createImageBitmap(b); })
      .then(function (img) {
        var c = document.createElement("canvas"); c.width = 256; c.height = 256;
        var ctx = c.getContext("2d", { willReadFrequently: true }); ctx.drawImage(img, 0, 0);
        return { data: ctx.getImageData(0, 0, 256, 256).data };
      });
  }

  /* Aplica la detección con los parámetros actuales (rápido, sin volver a descargar). */
  function redetectar() {
    var R = est.res; if (!R) return;
    var m = R.m, n = m.w * m.h, par = leerParametros();
    var zona = new Uint8Array(n);
    for (var i = 0; i < n; i++) zona[i] = m.mascara[i] && R.comp.A.n[i] && R.comp.B.n[i] ? 1 : 0;
    var p = { indice: par.indice, metodo: par.metodo, k: par.k, umbralFijo: par.umbralFijo, vegAntes: par.vegAntes, vegDespues: par.vegDespues, sueloNDVI: par.sueloNDVI, aguaMNDWI: par.aguaMNDWI, pendienteDesl: par.pendienteDesl, umcPx: Math.max(1, Math.ceil(par.umcHa * 1e4 / m.areaPixelReal)) };
    try {
      if (par.metodo === "referencia" && R.externa) {
        p.referencia = cambio.referencia(R.externa.A, R.externa.B, R.externa.mascara, p);
      }
      R.det = cambio.detectar(R.I.A, R.I.B, zona, m.w, m.h, p, R.pend);
    }
    catch (e) { est.error = e.message; quitarResultado(); actualizarBotones(); aviso(e.message, "error"); Marco.refrescar(); return; }
    for (var j = 0; j < n; j++) if (R.det.clase[j] === cambio.SIN_DATOS) zona[j] = 0;
    R.zona = zona; R.par = par;
    R.referencia = p.referencia || null;
    R.contraste = null;
    if (R.referencia) {
      R.contraste = cambio.contraste(R.I.A, R.I.B, zona, m.w, m.h, R.det, R.pend);
    }
    var base = R.referencia || R.det.estad;
    var s = base.sigmaRobusta, med = base.mediana;
    var us = (R.referencia || par.metodo === "robusto") ? [par.k - 0.5, par.k, par.k + 0.5].map(function (k) { return med - k * s; }) : [R.det.umbral - 0.5 * s, R.det.umbral, R.det.umbral + 0.5 * s];
    R.sens = cambio.sensibilidad(R.I.A, R.I.B, zona, m.w, m.h, p, R.pend, us.sort(function (a, b) { return a - b; }));
    CS.exactitud.nuevoResultado(R);
    if (mapa) mapa.closePopup();
    pintarResultados(); pintarCapas(); actualizarBotones(); guardar(); Marco.refrescar();
  }

  /* ------------------------------------------------------------ capas ráster */
  function rgbaMalla(R, tipo) {
    var m = R.m, n = m.w * m.h, out = new Uint8ClampedArray(n * 4), S = proc.SIN_DATO;
    var g = function (v, esc) { return v === S ? 0 : 255 * Math.pow(Math.max(0, Math.min(1, v / esc)), 1 / 1.6); };
    for (var i = 0; i < n; i++) {
      var o = i * 4;
      if (!m.mascara[i]) continue;
      if (tipo === "antes" || tipo === "despues") {
        var b = (tipo === "antes" ? R.comp.A : R.comp.B).bandas;
        if (b.red[i] === S) continue;
        out[o] = g(b.red[i], 2500); out[o + 1] = g(b.green[i], 2500); out[o + 2] = g(b.blue[i], 2500); out[o + 3] = 255;
      } else if (tipo === "falso") {
        var bb = R.comp.B.bandas; if (bb.swir16[i] === S) continue;
        out[o] = g(bb.swir16[i], 4500); out[o + 1] = g(bb.nir[i], 5500); out[o + 2] = g(bb.red[i], 2500); out[o + 3] = 255;
      } else if (tipo === "delta") {
        var d = R.det.d[i]; if (!isFinite(d)) continue;
        var t = Math.max(-1, Math.min(1, d / 0.6));
        if (t < 0) { out[o] = 200; out[o + 1] = Math.round(200 * (1 + t) + 30 * -t); out[o + 2] = Math.round(200 * (1 + t) + 30 * -t); }
        else { out[o] = Math.round(200 * (1 - t) + 30 * t); out[o + 1] = Math.round(200 * (1 - t) + 140 * t); out[o + 2] = Math.round(200 * (1 - t) + 60 * t); }
        out[o + 3] = 230;
      } else if (tipo === "hansen") {
        if (!R.loss) continue;
        var a0 = +R.periodos.a[1].slice(0, 4) - 2000, a1 = +R.periodos.b[1].slice(0, 4) - 2000, y = R.loss[i];
        if (y > 0 && y >= a0 && y <= a1) { out[o] = 255; out[o + 1] = 0; out[o + 2] = 200; out[o + 3] = 230; }
        else if (y > 0) { out[o] = 140; out[o + 1] = 140; out[o + 2] = 140; out[o + 3] = 120; }
      } else if (tipo === "obs") {
        var na = R.comp.A.n[i], nb = R.comp.B.n[i], k = Math.min(na, nb);
        var col = k === 0 ? [40, 40, 40] : k === 1 ? [230, 120, 40] : k === 2 ? [240, 200, 60] : [60, 170, 90];
        out[o] = col[0]; out[o + 1] = col[1]; out[o + 2] = col[2]; out[o + 3] = 200;
      } else if (tipo === "cambio") {
        var c = R.det.clase[i];
        if (c >= 1 && c <= 4) { var cc = cambio.CLASES[c].color; out[o] = cc[0]; out[o + 1] = cc[1]; out[o + 2] = cc[2]; out[o + 3] = 255; }
        else if (R.det.alterada[i]) { var ca = cambio.ALTERADA.color; out[o] = ca[0]; out[o + 1] = ca[1]; out[o + 2] = ca[2]; out[o + 3] = 255; }
        else if (c === 255) { out[o] = 30; out[o + 1] = 30; out[o + 2] = 30; out[o + 3] = 90; }
      }
    }
    return out;
  }

  /* Reproyecta un RGBA de la malla UTM a una imagen alineada con la web Mercator para Leaflet. */
  function aMercator(rgba, m) {
    var caja = [Infinity, Infinity, -Infinity, -Infinity];
    for (var t = 0; t <= 16; t++) {
      [[t / 16 * m.w, 0], [t / 16 * m.w, m.h], [0, t / 16 * m.h], [m.w, t / 16 * m.h]].forEach(function (cf) {
        var ll = geo.aGeografico(m.epsg, m.x0 + cf[0] * m.res, m.y0 - cf[1] * m.res);
        caja[0] = Math.min(caja[0], ll[0]); caja[1] = Math.min(caja[1], ll[1]); caja[2] = Math.max(caja[2], ll[0]); caja[3] = Math.max(caja[3], ll[1]);
      });
    }
    var merc = function (lat) { var s = Math.sin(lat * Math.PI / 180); return 0.5 * Math.log((1 + s) / (1 - s)); };
    var latDe = function (y) { return (2 * Math.atan(Math.exp(y)) - Math.PI / 2) * 180 / Math.PI; };
    var W = Math.min(4096, m.w);
    var H = Math.max(1, Math.min(4096, Math.round(W * (merc(caja[3]) - merc(caja[1])) / ((caja[2] - caja[0]) * Math.PI / 180))));
    var ym0 = merc(caja[3]), ym1 = merc(caja[1]);
    var c = document.createElement("canvas"); c.width = W; c.height = H;
    var ctx = c.getContext("2d"), img = ctx.createImageData(W, H), d = img.data;
    var paso = 16, nc = Math.ceil(W / paso) + 1, nf = Math.ceil(H / paso) + 1, U = new Float64Array(nc * nf), V = new Float64Array(nc * nf);
    for (var b = 0; b < nf; b++) for (var a = 0; a < nc; a++) {
      var lon = caja[0] + Math.min(a * paso, W) / W * (caja[2] - caja[0]), lat = latDe(ym0 - Math.min(b * paso, H) / H * (ym0 - ym1));
      var xy = geo.aProyectado(m.epsg, lon, lat);
      U[b * nc + a] = (xy[0] - m.x0) / m.res; V[b * nc + a] = (m.y0 - xy[1]) / m.res;
    }
    for (var j = 0; j < H; j++) {
      var bj = Math.min(Math.floor(j / paso), nf - 2), fy = (j + 0.5 - bj * paso) / Math.max(1, Math.min(paso, H - bj * paso));
      for (var i = 0; i < W; i++) {
        var ai = Math.min(Math.floor(i / paso), nc - 2), fx = (i + 0.5 - ai * paso) / Math.max(1, Math.min(paso, W - ai * paso));
        var k = bj * nc + ai;
        var u = (U[k] * (1 - fx) + U[k + 1] * fx) * (1 - fy) + (U[k + nc] * (1 - fx) + U[k + nc + 1] * fx) * fy;
        var v = (V[k] * (1 - fx) + V[k + 1] * fx) * (1 - fy) + (V[k + nc] * (1 - fx) + V[k + nc + 1] * fx) * fy;
        var col = Math.floor(u), fil = Math.floor(v);
        if (col < 0 || fil < 0 || col >= m.w || fil >= m.h) continue;
        var s = (fil * m.w + col) * 4, o = (j * W + i) * 4;
        d[o] = rgba[s]; d[o + 1] = rgba[s + 1]; d[o + 2] = rgba[s + 2]; d[o + 3] = rgba[s + 3];
      }
    }
    ctx.putImageData(img, 0, 0);
    return { url: c.toDataURL("image/png"), bounds: [[caja[1], caja[0]], [caja[3], caja[2]]] };
  }

  var cacheCapas = {};
  function pintarCapas() {
    var R = est.res; if (!R) return;
    if (est.capa === "hansen" && !R.loss) est.capa = "despues";
    cacheCapas = {};
    document.querySelectorAll("#capas button").forEach(function (b) { b.disabled = (b.dataset.capa === "hansen" && !R.loss); });
    $("ver-cambio").disabled = false; if (!mapa) return;
    mostrarCapa(est.capa);
    if (capaCambio) mapa.removeLayer(capaCambio);
    var cm = aMercator(rgbaMalla(R, "cambio"), R.m);
    capaCambio = L.imageOverlay(cm.url, cm.bounds, { interactive: false, className: "capa-pixel" });
    if ($("ver-cambio").checked) capaCambio.addTo(mapa);
    pintarLeyenda();
  }
  function mostrarCapa(tipo) {
    est.capa = tipo;
    document.querySelectorAll("#capas button").forEach(function (b) { b.classList.toggle("activa", b.dataset.capa === tipo); });
    if (capaRaster) { mapa.removeLayer(capaRaster); capaRaster = null; }
    if (!est.res || tipo === "ninguna") { pintarLeyenda(); return; }
    if (!cacheCapas[tipo]) cacheCapas[tipo] = aMercator(rgbaMalla(est.res, tipo), est.res.m);
    capaRaster = L.imageOverlay(cacheCapas[tipo].url, cacheCapas[tipo].bounds, { opacity: +$("opacidad").value, interactive: false, className: "capa-pixel" }).addTo(mapa);
    if (capaCambio && mapa.hasLayer(capaCambio)) capaCambio.bringToFront();
    pintarLeyenda();
  }
  document.querySelectorAll("#capas button").forEach(function (b) { b.onclick = function () { mostrarCapa(b.dataset.capa); }; });
  $("opacidad").oninput = function () { if (capaRaster) capaRaster.setOpacity(+this.value); };
  $("ver-cambio").onchange = function () { if (!capaCambio) return; if (this.checked) capaCambio.addTo(mapa); else mapa.removeLayer(capaCambio); pintarLeyenda(); };

  function pintarLeyenda() {
    var d = $("leyenda"); if (!d) return;
    if (!est.res) { d.classList.add("oculto"); return; }
    var h = "";
    if ($("ver-cambio").checked) {
      h += "<b>Cambio</b>";
      for (var c = 1; c <= 4; c++) h += "<div><i style='background:rgb(" + cambio.CLASES[c].color.join(",") + ")'></i>" + cambio.CLASES[c].nombre + "</div>";
      h += "<div><i style='background:rgb(" + cambio.ALTERADA.color.join(",") + ")'></i>" + cambio.ALTERADA.nombre + " (no suma)</div>";
      h += "<div><i style='background:rgba(30,30,30,.4)'></i>Sin datos en algún periodo o índice no calculable</div>";
    }
    if (est.capa === "delta") h += "<b>Δ " + est.res.par.indice.toUpperCase() + "</b><div class='barra-color' style='background:linear-gradient(90deg,#c81e1e,#c8c8c8,#1e8c3c)'></div><div class='barra-color-etq'><span>−0.6</span><span>0</span><span>+0.6</span></div>";
    if (est.capa === "hansen") h += "<b>Hansen et al.</b><div><i style='background:#ff00c8'></i>Pérdida " + est.res.periodos.a[1].slice(0, 4) + "–" + est.res.periodos.b[1].slice(0, 4) + "</div><div><i style='background:#8c8c8c'></i>Pérdida de otros años</div>";
    if (est.capa === "obs") h += "<b>Observaciones útiles (mín. de los dos periodos)</b><div><i style='background:#282828'></i>0</div><div><i style='background:#e67828'></i>1</div><div><i style='background:#f0c83c'></i>2</div><div><i style='background:#3caa5a'></i>3 o más</div>";
    d.innerHTML = h; d.classList.toggle("oculto", !h);
  }

  /* ------------------------------------------------------------ consulta de un píxel */
  function consultar(latlng) {
    var R = est.res; if (!R) return;
    var m = R.m, xy = geo.aProyectado(m.epsg, latlng.lng, latlng.lat);
    var c = Math.floor((xy[0] - m.x0) / m.res), f = Math.floor((m.y0 - xy[1]) / m.res);
    if (c < 0 || f < 0 || c >= m.w || f >= m.h || !m.mascara[f * m.w + c]) return;
    var i = f * m.w + c, d = R.det, num = function (v, k) { return isFinite(v) ? fmt(v, k == null ? 3 : k) : "—"; };
    var cl = d.clase[i], nombre = cl === 255 ? "Sin datos en algún periodo" : d.alterada[i] ? cambio.ALTERADA.nombre : cambio.CLASES[cl].nombre;
    var h = "<b>" + nombre + "</b><table class='consulta'>" +
      "<tr><th></th><th class='num'>Antes</th><th class='num'>Después</th></tr>" +
      "<tr><td>NDVI</td><td class='num'>" + num(R.I.A.ndvi[i]) + "</td><td class='num'>" + num(R.I.B.ndvi[i]) + "</td></tr>" +
      "<tr><td>NBR</td><td class='num'>" + num(R.I.A.nbr[i]) + "</td><td class='num'>" + num(R.I.B.nbr[i]) + "</td></tr>" +
      "<tr><td>MNDWI</td><td class='num'>" + num(R.I.A.mndwi[i]) + "</td><td class='num'>" + num(R.I.B.mndwi[i]) + "</td></tr>" +
      "<tr><td>Observaciones</td><td class='num'>" + R.comp.A.n[i] + "</td><td class='num'>" + R.comp.B.n[i] + "</td></tr></table>" +
      "Δ " + R.par.indice.toUpperCase() + " = " + num(d.d[i]) + " (umbral " + num(d.umbral) + ")" +
      (R.pend ? "<br>Pendiente: " + num(R.pend[i], 0) + "°" : "") +
      (R.loss ? "<br>Hansen: " + (R.loss[i] ? "pérdida en " + (2000 + R.loss[i]) : "sin pérdida") : "") +
      "<br><span class='nota'>" + fmt(latlng.lat, 5) + ", " + fmt(latlng.lng, 5) + "</span>";
    L.popup().setLatLng(latlng).setContent(h).openOn(mapa);
  }

  /* ------------------------------------------------------------ resultados */
  var avisoMayoria = "La mayoría de los píxeles con datos cumple los criterios de vegetación y posible cambio, pero queda fuera del umbral robusto. En La zona elige una referencia estable independiente o contrasta el resultado con Otsu y un umbral fijo.";
  function haDe(px) { return px * est.res.m.areaPixelReal / 1e4; }
  function conteos(clase, mascara) { var c = [0, 0, 0, 0, 0, 0]; for (var i = 0; i < clase.length; i++) { var v = clase[i]; if (v <= 4) c[v]++; else if (v === 255 && (!mascara || mascara[i])) c[5]++; } return c; }
  function notaBrillo(R) { return "El catálogo marca mal el ajuste de brillo de " + (R.corregidas.length > 1 ? R.corregidas.length + " imágenes" : "una imagen") + " (" + R.corregidas.join(", ") + "). La página lo midió en la vegetación y usa el correcto."; }
  function usadas(comp) { return comp.detalle.filter(function (x) { return x.usada != null ? x.usada : x.resumen.fracUtil >= 0.02; }); }

  function notaReferencia(R) {
    var a = R.referencia;
    if (!a) return "";
    var t = "La referencia aporta " + a.n + " de " + a.total + " píxeles. Hay " + a.validos + " con datos en ambos periodos. " +
      "NDVI inicial mediano " + fmt(a.ndviAntes, 3) + ". Mediana de Δ" + a.indice.toUpperCase() + " " + fmt(a.mediana, 4) +
      " y dispersión robusta " + fmt(a.sigmaRobusta, 4) + ". De los " + a.n + " seleccionados, " + a.transiciones +
      " pasan por debajo del límite de vegetación o a agua.";
    if (a.transiciones * 2 >= a.n) t += " Atención, al menos la mitad de la referencia cruza ese límite. Verifica la estación y la estabilidad antes de interpretar.";
    if (a.sigmaRobusta === 0) t += " Dispersión nula. Cambiar k no modifica el corte.";
    return t;
  }
  var cautelaReferencia = "Comprueba que la referencia siguió estable y que su ciclo estacional es comparable. Una referencia distinta puede simular una pérdida generalizada.";
  function tablaReferencia(R) {
    return Marco.tabla([["Método"], ["Corte", 1], ["Posible cambio (ha)", 1]], R.contraste.map(function (fila) {
      return [fila.nombre, fmt(fila.umbral, 4), fmt(haDe(fila.pixeles), 2)];
    }));
  }

  function pintarResultados() {
    var R = est.res, m = R.m, d = R.det, cont = $("resultados"), par = R.par;
    var c = conteos(d.clase), perdida = c[1] + c[2] + c[3] + c[4];
    var zonaPx = m.pixelesZona, sinDatos = 0; for (var i = 0; i < m.mascara.length; i++) if (m.mascara[i] && !R.zona[i]) sinDatos++;
    var sens = R.sens.map(function (s) { return haDe(s.pixeles); });
    var h = "<div class='tarjeta'><h2>Resultado</h2>";
    h += "<div class='cifras'><div class='cifra grande'><span>Posible cambio</span><b>" + fmt(haDe(perdida), 2) + " ha</b><small>" + d.parches + " parches ≥ " + fmt(par.umcHa, 2) + " ha</small></div>" +
      "<div class='cifra'><span>Zona analizada</span><b>" + fmt(haDe(zonaPx - sinDatos), 2) + " ha</b><small>" + fmt(100 * sinDatos / zonaPx, 1) + " % sin datos</small></div></div>";
    h += "<table class='tabla'><thead><tr><th>Clase</th><th class='num'>ha</th><th class='num'>%</th></tr></thead><tbody>";
    for (var k = 1; k <= 4; k++) h += "<tr><td><i class='muestra-color' style='background:rgb(" + cambio.CLASES[k].color.join(",") + ")'></i>" + cambio.CLASES[k].nombre + "</td><td class='num'>" + fmt(haDe(c[k]), 2) + "</td><td class='num'>" + (perdida ? fmt(100 * c[k] / perdida, 0) : "0") + "</td></tr>";
    h += "</tbody></table>";
    if (d.alteradaPx) h += "<p><i class='muestra-color' style='background:rgb(" + cambio.ALTERADA.color.join(",") + ")'></i>Aparte, <b>" + fmt(haDe(d.alteradaPx), 2) + " ha</b> bajaron y siguen verdes. Puede ser una tala que ya rebrota, un pasto, un cultivo o un daño parcial. No suman al total: míralas con las capas antes y después, o acerca el periodo «después» a la fecha de la tala." + (d.alteradaPx > perdida ? " Aquí son más que el posible cambio, como pasa en zonas de fincas: ahí el total se queda corto." : "") + "</p>";
    h += "<p class='nota'>Malla UTM " + (m.epsg % 100) + (m.epsg > 32700 ? "S" : "N") + " (EPSG:" + m.epsg + "). Área contada en el mapa (píxeles × " + fmt(m.areaPixelReal, 2) + " m² estimados con el factor de escala UTM central). Con el umbral " + ((R.referencia || par.metodo === "robusto") ? "k = " + fmt(par.k - 0.5, 2) + " y " + fmt(par.k + 0.5, 2) : "± 0.5 σ") + " el área (sin la unidad mínima de mapeo) iría de <b>" + fmt(Math.min(sens[0], sens[2]), 2) + "</b> a <b>" + fmt(Math.max(sens[0], sens[2]), 2) + " ha</b> (" + fmt(sens[1], 2) + " ha con el umbral elegido). Es la sensibilidad al umbral, no un intervalo de confianza: para eso usa la pestaña <a href='#' id='ir-exactitud'>Validar con una muestra</a>.</p>";
    if (R.referencia) {
      h += "<h3>Referencia estable independiente</h3><p>" + notaReferencia(R) + "</p><p class='aviso'>" + cautelaReferencia +
        "</p><p>La tabla usa la misma zona y el mismo tamaño mínimo de parche en los cuatro métodos. La referencia queda fuera del recuento.</p>" + tablaReferencia(R).html;
    }
    var om = haDe(d.omitidos);
    if (d.mayoriaFuera) h += "<p class='aviso'>" + avisoMayoria + "</p>";
    else if (d.omitidos >= d.parametros.umcPx && om > 0.1 * haDe(perdida)) h += "<p class='aviso'>Quedaron fuera <b>" + fmt(om, 2) + " ha</b> que pasaron de vegetación (NDVI ≥ " + fmt(par.vegAntes, 2) + ") a NDVI bajo (NDVI < " + fmt(par.sueloNDVI, 2) + "), porque su cambio no llega al umbral de " + fmt(d.umbral, 3) + ". " +
      (par.metodo === "robusto" ? "El umbral robusto supone que la mayor parte de la zona no cambió. Prueba una referencia estable en La zona, Otsu o un corte fijo." : "Prueba un umbral menos estricto.") + "</p>";
    h += "<div id='histo'></div>";
    h += "<p class='nota'>Δ " + par.indice.toUpperCase() + " (después − antes) en la zona: mediana " + fmt(d.estad.mediana, 3) + ", σ robusta (1.4826·MAD) " + fmt(d.estad.sigmaRobusta, 3) + ". Umbral usado: <b>" + fmt(d.umbral, 3) + "</b>" + (R.referencia ? " (mediana y σ de la referencia con k = " + fmt(par.k, 2) + ")" : par.metodo === "robusto" ? " (mediana − " + fmt(par.k, 2) + "·σ)" : par.metodo === "otsu" ? " (Otsu; separabilidad η = " + fmt(d.otsu.eta, 2) + (d.otsu.eta < 0.5 ? ", baja: el histograma no tiene dos grupos claros y Otsu no es fiable aquí" : "") + ")" : "") + ". Un píxel cuenta como cambio si además tenía vegetación antes (NDVI ≥ " + fmt(par.vegAntes, 2) + ") y después ya no (NDVI < " + fmt(par.vegDespues, 2) + ") o tiene agua nueva.</p>";
    if (R.loss) {
      var a0 = +R.periodos.a[1].slice(0, 4), a1 = +R.periodos.b[1].slice(0, 4);
      var cmp = hansen.comparar(d.clase, R.loss, R.zona, a0, a1, d.alterada);
      h += "<h3>Comparación con Hansen et al. (" + a0 + "–" + a1 + ")</h3><table class='tabla'><tbody>" +
        "<tr><td>Cambio en este mapa y pérdida en Hansen</td><td class='num'>" + fmt(haDe(cmp.ambos), 2) + " ha</td></tr>" +
        "<tr><td>Solo en este mapa</td><td class='num'>" + fmt(haDe(cmp.soloMapa), 2) + " ha</td></tr>" +
        "<tr><td>Solo en Hansen</td><td class='num'>" + fmt(haDe(cmp.soloHansen), 2) + " ha</td></tr>" +
        "<tr><td>De esas, bajaron y siguen verdes</td><td class='num'>" + fmt(haDe(cmp.hansenAlterada), 2) + " ha</td></tr></tbody></table>" +
        "<p class='nota'>Hansen mide pérdida de cobertura arbórea (árboles de más de 5 m) por año calendario con Landsat de 30 m; este mapa mide vegetación que pasa a suelo desnudo o agua entre los dos periodos. No miden lo mismo: Hansen no ve la minería en playas o islas de río sin bosque, cuenta talas que reverdecen antes del periodo después y puede incluir meses fuera de tus periodos. Sirve para ver dónde mirar, no como verdad de terreno.</p>";
    }
    h += "<h3>Pasadas revisadas</h3><table class='tabla'><thead><tr><th>Periodo</th><th>Fecha</th><th class='num'>Útil en la zona</th><th class='num'>Nube de Sen2Cor rescatada (CDI)</th></tr></thead><tbody>";
    ["A", "B"].forEach(function (P) {
      R.comp[P].detalle.forEach(function (x) {
        h += "<tr><td>" + (P === "A" ? "Antes" : "Después") + "</td><td>" + Marco.esc(x.fecha) + "</td><td class='num'>" + fmt(100 * x.resumen.fracUtil, 0) + " %" + (x.resumen.fracUtil < 0.02 ? " (descartada)" : "") + "</td><td class='num'>" + (x.resumen.conCDI ? fmt(haDe(x.resumen.liberadosCDI), 2) + " ha" : "—") + "</td></tr>";
      });
    });
    h += "</tbody></table><p class='nota'>Prueba multitemporal: se descartaron " + fmt(R.comp.A.descartes, 0) + " observaciones del periodo antes y " + fmt(R.comp.B.descartes, 0) + " del después por bruma o nube no detectada.</p>";
    if (R.corregidas.length) h += "<p class='nota'>" + Marco.esc(notaBrillo(R)) + "</p>";
    var av = R.avisos.slice();
    var minObs = Infinity; ["A", "B"].forEach(function (P) { if (R.comp[P].pasadasUsadas < minObs) minObs = R.comp[P].pasadasUsadas; });
    if (minObs < 2) av.push("Algún periodo tiene una sola pasada útil: sin la prueba multitemporal, la bruma no detectada puede dar falsos cambios. Usa varias pasadas por periodo.");
    if (sinDatos / zonaPx > 0.3) av.push("Más del 30 % de la zona quedó sin datos suficientes en algún periodo. Amplía los periodos o agrega pasadas.");
    if (perdida && c[4] === 0 && c[2] + c[3] === 0) av.push("Todo el cambio es pérdida parcial: puede ser fenología, bruma o un desfase de georreferencia más que una tala o una mina.");
    av.forEach(function (t) { h += "<p class='aviso'>" + Marco.esc(t) + "</p>"; });
    h += "<p class='nota'>Cada parche es una hipótesis: revísalo con las capas antes y después, con el satélite de fondo (Esri, fechas variables) y, si es posible, en el terreno.</p></div>";
    cont.innerHTML = h;
    $("col-res").classList.add("con-res");
    graf.histograma($("histo"), d.ordenado, [{ x: d.umbral, clase: "s-umbral", etiqueta: "umbral " + fmt(d.umbral, 3) }, { x: d.estad.mediana, clase: "s-mediana", etiqueta: "mediana" }], { log: true, umbral: d.umbral, ejeX: "Δ " + par.indice.toUpperCase() + " (después − antes)" });
    $("ir-exactitud").onclick = function (e) { e.preventDefault(); abrir("exactitud"); };
  }

  /* ------------------------------------------------------------ exportación */
  function descargar(nombre, contenido, tipo) {
    var b = contenido instanceof Blob ? contenido : new Blob([contenido], { type: tipo || "application/octet-stream" });
    var a = document.createElement("a"); a.href = URL.createObjectURL(b); a.download = nombre;
    document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }
  function nombreBase() { var R = est.res; return "cambios_" + R.periodos.a[0] + "_" + R.periodos.b[1]; }
  function metadatos() {
    var R = est.res;
    return {
      herramienta: "Cambios en el terreno con Sentinel-2 (henryconteron.github.io/cambios-sentinel)",
      antes: R.periodos.a.join(" a "), despues: R.periodos.b.join(" a "),
      ejemplo: !!est.ejemplo,
      pasadas_antes: usadas(R.comp.A).map(function (x) { return x.ids.join("+"); }),
      pasadas_despues: usadas(R.comp.B).map(function (x) { return x.ids.join("+"); }),
      desplazamiento_corregido: R.corregidas.length ? R.corregidas : undefined,
      referencia: R.referencia || undefined,
      comparacion_umbrales: R.contraste ? R.contraste.map(function (fila) {
        return { metodo: fila.metodo, umbral: fila.umbral, ha: haDe(fila.pixeles) };
      }) : undefined,
      parametros: R.par, umbral: R.det.umbral, epsg: R.m.epsg,
      fuente: "Contiene datos modificados de Copernicus Sentinel " + R.periodos.a[0].slice(0, 4) + "–" + R.periodos.b[1].slice(0, 4) + " (Sentinel-2 L2A, Earth Search / AWS)."
    };
  }
  $("x-geojson").onclick = function () {
    var R = est.res, gj = ex.geojsonCambio(R.det, R.m, metadatos());
    descargar(nombreBase() + ".geojson", JSON.stringify(gj), "application/geo+json");
  };
  $("x-zona").onclick = function () { descargar("zona.geojson", JSON.stringify({ type: "Feature", properties: {}, geometry: est.zona }), "application/geo+json"); };
  $("x-csv").onclick = function () {
    var R = est.res, c = conteos(R.det.clase, R.m.mascara), md = metadatos(), filas = [["campo", "valor"], ["ejemplo", md.ejemplo]];
    for (var k = 1; k <= 4; k++) filas.push(["ha_" + cambio.CLASES[k].clave, haDe(c[k]).toFixed(3)]);
    filas.push(["ha_total", haDe(c[1] + c[2] + c[3] + c[4]).toFixed(3)], ["ha_bajo_y_sigue_verde_no_suma", haDe(R.det.alteradaPx).toFixed(3)], ["ha_sin_datos", haDe(c[5]).toFixed(3)], ["parches", R.det.parches],
      ["umbral", R.det.umbral], ["mediana_delta", R.det.estad.mediana], ["sigma_robusta", R.det.estad.sigmaRobusta],
      ["ha_umbral_bajo", haDe(R.sens[0].pixeles).toFixed(3)], ["ha_umbral_alto", haDe(R.sens[2].pixeles).toFixed(3)],
      ["antes", md.antes], ["despues", md.despues], ["pasadas_antes", md.pasadas_antes.join(" ")], ["pasadas_despues", md.pasadas_despues.join(" ")], ["epsg", md.epsg], ["fuente", md.fuente]);
    if (R.corregidas.length) filas.push(["desplazamiento_corregido", R.corregidas.join(" ")]);
    if (R.referencia) {
      Object.keys(R.referencia).forEach(function (k) { filas.push(["referencia_" + k, R.referencia[k]]); });
      md.comparacion_umbrales.forEach(function (fila) {
        filas.push(["corte_" + fila.metodo, fila.umbral], ["ha_con_umc_" + fila.metodo, fila.ha.toFixed(3)]);
      });
      filas.push(["advertencia_referencia", cautelaReferencia]);
    }
    Object.keys(R.par).forEach(function (k2) { filas.push(["param_" + k2, R.par[k2]]); });
    descargar(nombreBase() + ".csv", ex.csv(filas), "text/csv");
  };
  $("x-tif").onclick = function () {
    var R = est.res;
    descargar(nombreBase() + "_clase.tif", new Blob([ex.geotiffClase(window.GeoTIFF, R.det.clase, R.m, R.det.alterada)], { type: "image/tiff" }));
  };
  $("x-png").onclick = function () { descargar(nombreBase() + ".png", lamina(), "image/png"); };

  /* Lámina: antes | después | cambio, con leyenda, escala, norte y fuente. */
  function lamina() {
    var R = est.res, m = R.m, esc = Math.max(1, Math.min(3, Math.floor(900 / m.w)));
    var anchoP = Math.min(m.w * esc, 1100, 3500 * m.w / m.h), altoP = Math.max(1, Math.round(m.h * anchoP / m.w));
    var pad = 24, cabeza = 72, pie = 120, W = Math.max(1320, pad * 4 + anchoP * 3), H = cabeza + altoP + pie;
    var c = document.createElement("canvas"); c.width = W; c.height = H;
    var x = c.getContext("2d"); x.fillStyle = "#fff"; x.fillRect(0, 0, W, H); x.fillStyle = "#1f2328";
    x.font = "bold 20px system-ui, sans-serif"; x.fillText((est.ejemplo ? "Ejemplo · " : "") + "Posibles cambios en el terreno (Sentinel-2): " + R.periodos.a[0] + " a " + R.periodos.a[1] + "  →  " + R.periodos.b[0] + " a " + R.periodos.b[1], pad, 32);
    ["antes", "despues", "cambio"].forEach(function (t, i) {
      var base = rgbaMalla(R, t === "cambio" ? "despues" : t);
      if (t === "cambio") { // atenuar fondo y superponer clases
        var cl = rgbaMalla(R, "cambio");
        for (var q = 0; q < base.length; q += 4) { base[q] *= 0.55; base[q + 1] *= 0.55; base[q + 2] *= 0.55; if (cl[q + 3] === 90) base[q + 3] = 0; else if (cl[q + 3] === 255) { base[q] = cl[q]; base[q + 1] = cl[q + 1]; base[q + 2] = cl[q + 2]; } }
      }
      var cc = document.createElement("canvas"); cc.width = m.w; cc.height = m.h;
      cc.getContext("2d").putImageData(new ImageData(base, m.w, m.h), 0, 0);
      var x0 = pad + i * ((W - pad) / 3);
      x.fillStyle = "#b8b4ac"; x.fillRect(x0, cabeza, anchoP, altoP);
      x.imageSmoothingEnabled = false; x.drawImage(cc, x0, cabeza, anchoP, altoP);
      x.fillStyle = "#1f2328"; x.font = "15px system-ui, sans-serif";
      x.fillText(["Antes (compuesto de mediana)", "Después (compuesto de mediana)", "Cambio detectado"][i], x0, cabeza - 8);
    });
    // escala gráfica y norte (cuadrícula UTM; el norte de cuadrícula difiere del geográfico en la convergencia de meridianos)
    var mPorPx = m.res * m.w / anchoP, objetivo = mPorPx * anchoP / 4, pot = Math.pow(10, Math.floor(Math.log10(objetivo))), largo = [1, 2, 5].map(function (f) { return f * pot; }).filter(function (v) { return v <= objetivo; }).pop() || pot;
    var yb = cabeza + altoP + 22, xb = pad;
    x.fillRect(xb, yb, largo / mPorPx, 6); x.font = "13px system-ui, sans-serif";
    x.fillText(largo >= 1000 ? largo / 1000 + " km" : largo + " m", xb + largo / mPorPx + 8, yb + 7);
    x.beginPath(); x.moveTo(xb + 6, yb + 44); x.lineTo(xb + 12, yb + 26); x.lineTo(xb + 18, yb + 44); x.fill(); x.fillText("N (cuadrícula UTM " + (m.epsg % 100) + (m.epsg > 32700 ? "S" : "N") + ")", xb + 26, yb + 42);
    var xl = Math.max(320, pad + anchoP + pad), cnt = conteos(R.det.clase);
    for (var k = 1; k <= 4; k++) {
      x.fillStyle = "rgb(" + cambio.CLASES[k].color.join(",") + ")"; x.fillRect(xl + ((k - 1) % 2) * 460, yb - 6 + Math.floor((k - 1) / 2) * 22, 14, 14);
      x.fillStyle = "#1f2328"; x.fillText(cambio.CLASES[k].nombre + ": " + fmt(haDe(cnt[k]), 2) + " ha", xl + ((k - 1) % 2) * 460 + 20, yb + 6 + Math.floor((k - 1) / 2) * 22);
    }
    x.fillStyle = "#b8b4ac"; x.fillRect(xl, yb + 38, 14, 14); x.fillStyle = "#1f2328";
    x.fillText("Sin datos en al menos un periodo o fuera de la zona", xl + 20, yb + 50);
    x.fillStyle = "rgb(" + cambio.ALTERADA.color.join(",") + ")"; x.fillRect(xl + 460, yb + 38, 14, 14); x.fillStyle = "#1f2328";
    x.fillText(cambio.ALTERADA.nombre + " (no suma): " + fmt(haDe(R.det.alteradaPx), 2) + " ha", xl + 480, yb + 50);
    x.fillStyle = "#5f6368"; x.font = "12px system-ui, sans-serif";
    x.fillText("Contiene datos modificados de Copernicus Sentinel " + R.periodos.a[0].slice(0, 4) + "–" + R.periodos.b[1].slice(0, 4) + " (L2A, Earth Search / AWS). Umbral Δ" + R.par.indice.toUpperCase() + " = " + R.det.umbral.toFixed(3) + (R.referencia ? " (referencia estable)" : "") + "; UMC " + R.par.umcHa + " ha. Hipótesis para verificar en el terreno.", pad, H - 16);
    var dataURL = c.toDataURL("image/png"), bin = atob(dataURL.split(",")[1]), arr = new Uint8Array(bin.length);
    for (var b = 0; b < bin.length; b++) arr[b] = bin.charCodeAt(b);
    return new Blob([arr], { type: "image/png" });
  }

  /* ------------------------------------------------------------ enlace */
  var CLAVE = "cambios-sentinel-v1";
  function textoEnlace(local) {
    var p = new URLSearchParams();
    if (est.zona) {
      if (est.zona.type === "Polygon" && est.zona.coordinates.length === 1) p.set("z", est.zona.coordinates[0].map(function (c) { return c.join(","); }).join(";"));
      else p.set("geometria", JSON.stringify(est.zona));
    }
    if (est.referencia && (local || usaReferencia())) p.set("referencia", JSON.stringify(est.referencia));
    if (est.ejemplo) p.set("ejemplo", est.ejFechas.map(Number).join(""));
    ["a-desde", "a-hasta", "b-desde", "b-hasta", "nubes-max", "max-pasadas"].concat(Object.keys(DEF)).forEach(function (id) {
      var e = $(id), v = e.type === "checkbox" ? (e.checked ? "1" : "0") : e.value;
      if (DEF[id] == null || String(DEF[id] === true ? "1" : DEF[id] === false ? "0" : DEF[id]) !== v) p.set(id, v);
    });
    return p.toString();
  }
  // Se guarda la zona, las fechas y los parámetros; las imágenes no.
  function guardar() {
    if (!est.listo) return;
    if (!validos(filtros) || !parametrosValidos()) return;
    var t = textoEnlace(true);
    if (compartido) {
      history.replaceState(Object.assign({}, history.state, { csEnlace: true, csTexto: t }), "");
      marca = history.state;
      return;
    }
    try {
      if (est.zona || est.puesto.fechas) localStorage.setItem(CLAVE, JSON.stringify({ v: 3, t: t, puesto: est.puesto }));
      else localStorage.removeItem(CLAVE);
    } catch (e) { aviso("No se pudo guardar la zona en este navegador.", "error"); }
  }
  function leerEnlace() {
    var texto = location.hash.indexOf("=") > 0 ? location.hash.slice(1) : "", g = null, par = {};
    if (compartido) {
      if (texto) history.replaceState({ csEnlace: true, csTexto: texto }, "", location.pathname + location.search + "#inicio");
      else texto = history.state.csTexto || "";
      Marco.noGuardar(true);
    } else {
      try { g = JSON.parse(localStorage.getItem(CLAVE)); } catch (e) { g = null; }
      if (g && typeof g.t === "string") { texto = g.t; est.puesto = { fechas: g.puesto && g.puesto.fechas ? 1 : 0 }; }
    }
    var p = new URLSearchParams(texto); if (!g && (p.has("a-desde") || p.has("b-desde"))) est.puesto.fechas = 1;
    ["a-desde", "a-hasta", "b-desde", "b-hasta", "nubes-max", "max-pasadas"].forEach(function (id) { if (p.has(id)) $(id).value = p.get(id); });
    Object.keys(DEF).forEach(function (id) { if (p.has(id)) par[id] = typeof DEF[id] === "boolean" ? p.get(id) === "1" : p.get(id); });
    ponerParametros(par);
    try {
      var zona = g && g.z;
      if (p.has("geometria")) zona = JSON.parse(p.get("geometria"));
      else if (p.has("z")) {
        var an = p.get("z").split(";").map(function (s) {
          var partes = s.split(",");
          if (partes.length !== 2 || !partes.every(function (v) { return /^-?\d+(?:\.\d+)?(?:e[+-]?\d+)?$/i.test(v); })) throw new Error("Coordenadas incompletas.");
          return partes.map(Number);
        });
        zona = { type: "Polygon", coordinates: [an] };
      }
      if (zona && !["Polygon", "MultiPolygon"].includes(zona.type)) throw new Error("Tipo de zona incorrecto.");
      var ej = p.get("ejemplo") || (g && g.ejemplo === "yutzupino" ? "1111" : "0000");
      est.ejFechas = ej.split("").map(function (x) { return x === "1"; });
      if (zona) {
        if (!fijarZona(zona)) throw new Error("La zona no es válida.");
        if (p.has("referencia")) {
          var partes = geo.poligonosDeGeoJSON(JSON.parse(p.get("referencia")));
          fijarReferencia(partes.length === 1 ? { type: "Polygon", coordinates: cerrar(partes[0]) } :
            { type: "MultiPolygon", coordinates: partes.map(cerrar) }, true);
        }
        if (est.ejZona && !p.has("ejemplo")) est.ejFechas = [true, true, true, true];
      }
      origenEjemplo();
    } catch (e) {
      // El aviso de las fichas se crea en el siguiente script, después de leer el enlace.
      var parte = est.malla && p.has("referencia") ? "referencia" : "zona";
      document.addEventListener("DOMContentLoaded", function () {
        aviso("No se pudo abrir la " + parte + ". " + e.message, "error");
      }, { once: true });
    }
  }
  $("x-enlace").onclick = function () {
    if (!validos(filtros.concat(idsFechas)) || !parametrosValidos()) return;
    if ($("a-desde").value > $("a-hasta").value || $("a-hasta").value >= $("b-desde").value || $("b-desde").value > $("b-hasta").value) {
      aviso("Revisa las fechas antes de copiar el enlace.", "error"); return;
    }
    if (usaReferencia() && !est.referencia) { aviso("Falta la referencia estable para copiar el enlace.", "error"); return; }
    var url = location.origin + location.pathname + "#" + textoEnlace();
    (navigator.clipboard ? navigator.clipboard.writeText(url) : Promise.reject()).then(function () { aviso("Enlace copiado."); }, function () { window.prompt("Copia el enlace:", url); });
  };

  leerEnlace();
  actualizarBotones();
  $("i-borrar").onclick = function () {
    est.cancelar = true; est.puesto = {}; est.ejemplo = null; est.ejFechas = []; ponerParametros(null); fechasIniciales(); $("z-ejemplo").value = ""; $("nubes-max").value = 80; $("max-pasadas").value = 6; fijarZona(null);
    if (compartido) try {
      Object.keys(sessionStorage).forEach(function (k) { if (k.startsWith("cs-muestra:")) sessionStorage.removeItem(k); });
    } catch (e) { /* sin almacenamiento */ }
    if (!compartido) try {
      localStorage.removeItem(CLAVE);
      Object.keys(localStorage).forEach(function (k) { if (k.startsWith("cs-muestra:")) localStorage.removeItem(k); });
    } catch (e) { /* sin almacenamiento */ }
    Marco.borrar(); aviso("Datos borrados.");
  };
  est.listo = true; est.compartido = compartido;
  if (!compartido) history.replaceState(Object.assign({}, history.state, { csEnlace: false }), "");
  // Lo que recuerda la entrada actual del historial: si viene de un enlace y con qué datos.
  var marca = history.state;
  window.addEventListener("popstate", function () {
    if (location.hash.indexOf("=") > 0) location.reload();
    // Un ancla escrita en la dirección crea una entrada sin marca: sigue siendo esta comparación.
    else if (!history.state || typeof history.state.csEnlace !== "boolean") history.replaceState(marca, "");
    else if (history.state.csEnlace !== compartido) location.reload();
    else marca = history.state;
  });
  // Lo que usan las fichas y el informe.
  window.CS.app = { estado: est, get mapa() { if (!mapa) crearMapa(); return mapa; }, abrirPanel: abrir, abrirReferencia: abrirReferencia, notaReferencia: notaReferencia, notaBrillo: notaBrillo, tablaReferencia: tablaReferencia, cautelaReferencia: cautelaReferencia, fijarZona: function (g) { fijarZona(g); }, AREA_MAX_KM2: AREA_MAX_KM2, parametros: leerParametros, conteos: conteos, haDe: haDe, avisoMayoria: avisoMayoria, redetectar: redetectar, ejemplo: function () { abrirEjemplo("yutzupino"); $("z-ejemplo").value = "yutzupino"; }, notaEjemplo: EJEMPLOS.yutzupino.nota,
    fechas: function (v) { var ids = ["a-desde", "a-hasta", "b-desde", "b-hasta"]; if (v) { ids.forEach(function (id, i) { if (v[i]) $(id).value = v[i]; }); cambioFechas(); } return ids.map(function (id) { return $(id).value; }); },
    poner: function (id, v) { $(id).value = v; $(id).dispatchEvent(new Event("change")); },
    buscar: function () { $("buscar").click(); }, comparar: function () { $("calcular").click(); }, cancelar: function () { $("cancelar").click(); }, usar: function (P, i) { var p = est.escenas[P][i]; p.usar = !p.usar; invalidar(false); pintarEscenas(); }, aMercator: aMercator, rgbaMalla: rgbaMalla, aviso: aviso };
})();
