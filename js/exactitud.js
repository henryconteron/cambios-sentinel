/* Pestaña de validación: muestra aleatoria estratificada, revisión punto por punto y estimación del área
 * con su intervalo de confianza (Olofsson et al., 2014). Estratos: 0 = sin cambio, 1 = cambio. */
(function () {
  "use strict";
  var CS = window.CS, P = CS.precision, geo = CS.geo, proc = CS.procesado, fmt = CS.graficos.fmt;
  var $ = function (id) { return document.getElementById(id); };
  var R = null, muestra = null, pos = 0, clave = null;

  function estratos() {
    var n = R.m.w * R.m.h, e = new Uint8Array(n).fill(255);
    for (var i = 0; i < n; i++) {
      if (!R.zona[i]) continue;
      var c = R.det.clase[i];
      e[i] = c >= 1 && c <= 4 ? 1 : c === 0 ? 0 : 255;
    }
    return e;
  }
  function areasPx(e) { var a = [0, 0]; for (var i = 0; i < e.length; i++) if (e[i] < 2) a[e[i]]++; return a; }

  var turnoArchivo = 0;
  function claveAnterior() {
    return "cs-muestra:" + R.periodos.a.join() + "|" + R.periodos.b.join() + "|" + R.m.epsg + "," + R.m.x0 + "," + R.m.y0 + "," + R.m.w + "," + R.m.h + "|" + R.det.umbral.toFixed(4) + "|" + R.par.umcHa;
  }
  function claveResultado() {
    // Además de las fechas, identificar las escenas, los parámetros y el mapa de estratos.
    var firma = 2166136261;
    for (var i = 0; i < R.det.clase.length; i++) firma = Math.imul(firma ^ R.det.clase[i], 16777619);
    return claveAnterior() + "|" + JSON.stringify([R.par, R.comp.A.detalle.map(ids), R.comp.B.detalle.map(ids), firma]) +
      (R.referencia ? "|" + JSON.stringify(CS.app.estado.referencia) : "");
    function ids(d) { return d.ids; }
  }
  function almacen() { return CS.app.estado.compartido ? sessionStorage : localStorage; }
  function indice(lon, lat) {
    if (!Number.isFinite(lon) || !Number.isFinite(lat) || Math.abs(lon) > 180 || lat < -80 || lat > 84) return -1;
    var xy = geo.aProyectado(R.m.epsg, lon, lat);
    var col = Math.floor((xy[0] - R.m.x0) / R.m.res), fil = Math.floor((R.m.y0 - xy[1]) / R.m.res);
    return col >= 0 && fil >= 0 && col < R.m.w && fil < R.m.h ? fil * R.m.w + col : -1;
  }
  function validar(puntos) {
    if (!Array.isArray(puntos) || !puntos.length) throw new Error("faltan puntos");
    var e = estratos(), vistos = new Set();
    puntos.forEach(function (p, k) {
      var fila = "fila " + (k + 2) + ", ";
      if (p.i !== indice(p.lon, p.lat) || !(e[p.i] < 2)) throw new Error(fila + "punto fuera de la zona con datos");
      if (p.e !== e[p.i]) throw new Error(fila + "el estrato no coincide con este mapa");
      if (![null, 0, 1, -1].includes(p.ref)) throw new Error(fila + "referencia incorrecta");
      if (vistos.has(p.i)) throw new Error(fila + "píxel repetido");
      vistos.add(p.i);
    });
  }
  function nuevoResultado(res) { turnoArchivo++; R = res; muestra = null; pos = 0; clave = null; mostrar(); }

  function mostrar() {
    $("ex-vacio").classList.toggle("oculto", !!R);
    $("ex-diseno").classList.toggle("oculto", !R);
    if (!R || !R.det) { muestra = null; pintarRevision(); pintarResultado(); return; }
    if (!clave) {
      clave = claveResultado();
      try {
        var anterior = !R.referencia && !almacen().getItem(clave) && almacen().getItem(claveAnterior());
        var guardada = JSON.parse(almacen().getItem(clave) || anterior || "null");
        if (guardada) {
          validar(guardada.puntos);
          if (!anterior || confirm("Hay una muestra antigua sin identificación completa del mapa. ¿Confirmas que corresponde a esta comparación?")) {
            muestra = guardada; pos = primeraPendiente();
            if (anterior) guardar();
          }
        }
      } catch (e) { CS.app.aviso("No se recuperó la muestra guardada. " + e.message, "error"); }
    }
    actualizarTamano();
    pintarRevision(); pintarResultado();
  }

  function actualizarTamano() {
    var a = areasPx(estratos()), tot = a[0] + a[1];
    var ok = ["ex-ua0", "ex-ua1", "ex-se", "ex-min"].every(function (id) {
      var e = $(id), v = e.valueAsNumber;
      return Number.isFinite(v) && v >= +e.min && v <= +e.max && (id !== "ex-min" || Number.isInteger(v));
    });
    $("ex-generar").disabled = !ok || !tot;
    if (!ok || !tot) {
      $("ex-tamano").textContent = !tot ? "Sin píxeles con datos." : "Revisa los valores y sus límites. El error objetivo debe estar entre 0,005 y 0,05.";
      return null;
    }
    var W = [a[0] / tot, a[1] / tot];
    var n = P.tamanoMuestra(W, [+$("ex-ua0").value, +$("ex-ua1").value], +$("ex-se").value);
    var rep = P.repartir(n, W, +$("ex-min").value);
    if (!a[0] || !a[1]) rep = a.map(function (v) { return v ? Math.max(n, +$("ex-min").value) : 0; });
    rep = rep.map(function (v, i) { return Math.min(a[i], v); });
    $("ex-tamano").innerHTML = "Estratos del mapa: sin cambio " + fmt(100 * W[0], 2) + " %, cambio " + fmt(100 * W[1], 2) + " %. Tamaño de muestra (Olofsson et al., 2014, ec. 13): <b>" + n + "</b>; con el mínimo por estrato quedan <b>" + rep[1] + "</b> puntos en cambio y <b>" + rep[0] + "</b> sin cambio.";
    if (Math.min.apply(null, a) < 2) $("ex-tamano").append(" No se puede estimar con dos estratos. Alguno tiene menos de dos píxeles.");
    return rep;
  }
  ["ex-ua0", "ex-ua1", "ex-se", "ex-min"].forEach(function (id) { $(id).oninput = function () { if (R) actualizarTamano(); }; });

  $("ex-generar").onclick = generar;
  function generar() {
    if (muestra && muestra.puntos.some(function (p) { return p.ref != null; }) && !confirm("Ya hay respuestas en la muestra actual. ¿Empezar otra muestra?")) return;
    var e = estratos(), rep = actualizarTamano();
    if (!rep) { CS.app.aviso($("ex-tamano").textContent, "error"); return; }
    turnoArchivo++;
    var semilla = Math.floor(Math.random() * 1e9);
    var s = P.muestrear(e, [rep[0], rep[1]], semilla);
    muestra = { semilla: semilla, puntos: s.puntos.map(function (p) {
      var col = p.indice % R.m.w, fil = Math.floor(p.indice / R.m.w), ll = geo.pixelAGeo(R.m, col, fil);
      return { i: p.indice, e: p.estrato, lon: ll[0], lat: ll[1], ref: null };
    }) };
    pos = 0; guardar(); pintarRevision(); pintarResultado();
  }

  function guardar() { try { almacen().setItem(clave, JSON.stringify(muestra)); } catch (e) { CS.app.aviso("No se pudo guardar la muestra. Descarga el CSV antes de salir.", "error"); } }
  function primeraPendiente() { if (!muestra) return 0; for (var k = 0; k < muestra.puntos.length; k++) if (muestra.puntos[k].ref == null) return k; return Math.max(0, muestra.puntos.length - 1); }

  function chip(canvas, tipo, idx) {
    var m = R.m, col = idx % m.w, fil = Math.floor(idx / m.w), r = 15, lado = 2 * r + 1;
    var ctx = canvas.getContext("2d"), esc = canvas.width / lado, S = proc.SIN_DATO;
    var b = tipo === "antes" ? R.comp.A.bandas : R.comp.B.bandas;
    var g = function (v, e) { return v === S ? 0 : 255 * Math.pow(Math.max(0, Math.min(1, v / e)), 1 / 1.6); };
    ctx.fillStyle = "#444"; ctx.fillRect(0, 0, canvas.width, canvas.height);
    for (var dy = -r; dy <= r; dy++) for (var dx = -r; dx <= r; dx++) {
      var c = col + dx, f = fil + dy; if (c < 0 || f < 0 || c >= m.w || f >= m.h) continue;
      var i = f * m.w + c; if (b.red[i] === S) continue;
      var rgb = tipo === "falso" ? [g(b.swir16[i], 4500), g(b.nir[i], 5500), g(b.red[i], 2500)] : [g(b.red[i], 2500), g(b.green[i], 2500), g(b.blue[i], 2500)];
      ctx.fillStyle = "rgb(" + rgb.map(Math.round).join(",") + ")";
      ctx.fillRect((dx + r) * esc, (dy + r) * esc, Math.ceil(esc), Math.ceil(esc));
    }
    ctx.strokeStyle = "#ffcc00"; ctx.lineWidth = 2;
    ctx.strokeRect(r * esc, r * esc, esc, esc);
    ctx.beginPath(); ctx.moveTo((r + 0.5) * esc, 0); ctx.lineTo((r + 0.5) * esc, r * esc - 4); ctx.moveTo((r + 0.5) * esc, (r + 1) * esc + 4); ctx.lineTo((r + 0.5) * esc, canvas.height);
    ctx.moveTo(0, (r + 0.5) * esc); ctx.lineTo(r * esc - 4, (r + 0.5) * esc); ctx.moveTo((r + 1) * esc + 4, (r + 0.5) * esc); ctx.lineTo(canvas.width, (r + 0.5) * esc); ctx.stroke();
  }

  function pintarRevision() {
    var hay = !!(muestra && muestra.puntos.length);
    $("ex-revision").classList.toggle("oculto", !hay);
    if (!hay) return;
    var p = muestra.puntos[pos], hechos = muestra.puntos.filter(function (q) { return q.ref != null; }).length;
    $("ex-contador").textContent = "Punto " + (pos + 1) + " de " + muestra.puntos.length + " · revisados " + hechos;
    chip($("ex-c-antes"), "antes", p.i); chip($("ex-c-despues"), "despues", p.i); chip($("ex-c-falso"), "falso", p.i);
    $("ex-punto").textContent = fmt(p.lat, 5) + ", " + fmt(p.lon, 5) + (p.ref == null ? " · sin responder" : " · respuesta: " + (p.ref === 1 ? "pérdida real" : p.ref === 0 ? "sin pérdida" : "no se puede saber"));
    document.querySelectorAll(".ex-respuestas button").forEach(function (b) { b.classList.toggle("elegida", p.ref != null && +b.dataset.ref === p.ref); });
  }
  document.querySelectorAll(".ex-respuestas button").forEach(function (b) {
    b.onclick = function () { responder(+b.dataset.ref); };
  });
  function responder(ref) {
    muestra.puntos[pos].ref = ref; guardar();
    if (pos < muestra.puntos.length - 1) pos++;
    pintarRevision(); pintarResultado();
  }
  $("ex-anterior").onclick = function () { if (pos > 0) { pos--; pintarRevision(); } };
  $("ex-siguiente").onclick = function () { if (muestra && pos < muestra.puntos.length - 1) { pos++; pintarRevision(); } };
  $("ex-irmapa").onclick = function () {
    var p = muestra.puntos[pos];
    CS.app.abrirPanel("cambio");
    setTimeout(function () { CS.app.mapa.setView([p.lat, p.lon], 17); L.popup().setLatLng([p.lat, p.lon]).setContent("Punto " + (pos + 1) + " de la muestra").openOn(CS.app.mapa); }, 80);
  };
  document.addEventListener("keydown", function (e) {
    if (Marco.vista() !== "detalle" || !$("exactitud").classList.contains("activo") || !muestra || e.target.tagName === "INPUT") return;
    if (e.key === "1" || e.key === "s") document.querySelector(".ex-respuestas [data-ref='1']").click();
    if (e.key === "0" || e.key === "n") document.querySelector(".ex-respuestas [data-ref='0']").click();
    if (e.key === "ArrowLeft") $("ex-anterior").click();
    if (e.key === "ArrowRight") $("ex-siguiente").click();
  });

  $("ex-exportar").onclick = function () {
    var filas = [["id", "lon", "lat", "estrato_mapa", "referencia"]];
    muestra.puntos.forEach(function (p, k) { filas.push([k + 1, p.lon.toFixed(7), p.lat.toFixed(7), p.e, p.ref == null ? "" : p.ref]); });
    var b = new Blob([CS.exportar.csv(filas)], { type: "text/csv" }), a = document.createElement("a");
    a.href = URL.createObjectURL(b); a.download = "muestra_validacion.csv"; document.body.appendChild(a); a.click(); setTimeout(function () { a.remove(); }, 500);
  };
  $("ex-archivo").onchange = function (ev) {
    var f = ev.target.files[0]; if (!f) return;
    var turno = ++turnoArchivo;
    f.text().then(function (t) {
      if (turno !== turnoArchivo || !R) return;
      var lineas = t.replace(/^\uFEFF/, "").replace(/(?:\r?\n)+$/, "").split(/\r?\n/);
      function campos(l) {
        return l.split(",").map(function (v) { return /^"[^"]*"$/.test(v) ? v.slice(1, -1) : v; });
      }
      var cab = campos(lineas.shift());
      var iLon = cab.indexOf("lon"), iLat = cab.indexOf("lat"), iRef = cab.indexOf("referencia"), iEst = cab.indexOf("estrato_mapa");
      if (iLon < 0 || iLat < 0 || iRef < 0 || new Set(cab).size !== cab.length)
        throw new Error("usa una sola columna lon, lat y referencia, separadas por comas, con punto decimal");
      var e = estratos(), pts = [];
      lineas.forEach(function (l, k) {
        var v = campos(l), fila = "fila " + (k + 2) + ", ";
        if (v.length !== cab.length) throw new Error(fila + "cantidad incorrecta de columnas. Usa punto decimal");
        if (![v[iLon], v[iLat]].every(function (x) { return /^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(x); })) throw new Error(fila + "coordenadas ausentes o ilegibles");
        if (!["", "0", "1", "-1"].includes(v[iRef])) throw new Error(fila + "la referencia debe ser 0, 1, -1 o estar vacía");
        var lon = +v[iLon], lat = +v[iLat], i = indice(lon, lat);
        if (iEst >= 0 && v[iEst] !== String(e[i])) throw new Error(fila + "el estrato no coincide con este mapa");
        pts.push({ i: i, e: e[i], lon: lon, lat: lat, ref: v[iRef] === "" ? null : +v[iRef] });
      });
      validar(pts);
      if (muestra && muestra.puntos.some(function (p) { return p.ref !== null; }) && !confirm("¿Sustituir las respuestas actuales por las del archivo?")) return;
      muestra = { semilla: null, puntos: pts }; pos = primeraPendiente(); guardar(); pintarRevision(); pintarResultado();
    }).catch(function (err) { alert("No se pudo leer la muestra: " + err.message); });
    ev.target.value = "";
  };

  // Área y exactitudes con su intervalo; sin resultado si faltan respuestas.
  function estimacion() {
    var n = [[0, 0], [0, 0]], dudosos = 0;
    muestra.puntos.forEach(function (p) { if (p.ref === 0 || p.ref === 1) n[p.e][p.ref]++; else if (p.ref === -1) dudosos++; });
    var ni = [n[0][0] + n[0][1], n[1][0] + n[1][1]];
    if (ni[0] < 2 || ni[1] < 2) return null;
    var a = areasPx(estratos()), ha = R.m.areaPixelReal / 1e4;
    var A = [a[0] * ha, a[1] * ha], r = P.estimar(n, A), I = P.intervalos(n, A);
    return { n: n, dudosos: dudosos, a: a, ha: ha, A: A, r: r, I: I };
  }
  function pintarResultado() {
    var cont = $("ex-resultado");
    if (!muestra || !muestra.puntos.length) { cont.innerHTML = ""; return; }
    var E = estimacion(); if (!E) { cont.innerHTML = "<p class='nota'>Responde al menos dos puntos de cada estrato para ver la estimación.</p>"; return; }
    var n = E.n, dudosos = E.dudosos, a = E.a, ha = E.ha, A = E.A, r = E.r, I = E.I;
    var de = function (v, d) { return "<br><small>" + fmt(v[0], d) + " a " + fmt(v[1], d) + "</small>"; };
    var h = "<h3>Estimación con la muestra</h3><div class='cifras'><div class='cifra grande'><span>Área de cambio estimada</span><b>" + fmt(r.area[1], 2) + " ha</b><small>Intervalo de credibilidad del 95 % de " + fmt(I.area[1][0], 2) + " a " + fmt(I.area[1][1], 2) + " ha. El mapa cuenta " + fmt(a[1] * ha, 2) + " ha</small></div></div>";
    h += "<table class='tabla'><thead><tr><th>Mapa \\ referencia</th><th class='num'>Sin pérdida</th><th class='num'>Pérdida</th><th class='num'>Exactitud del usuario</th></tr></thead><tbody>" +
      "<tr><td>Sin cambio</td><td class='num'>" + n[0][0] + "</td><td class='num'>" + n[0][1] + "</td><td class='num'>" + fmt(r.UA[0], 2) + de(I.UA[0], 2) + "</td></tr>" +
      "<tr><td>Cambio</td><td class='num'>" + n[1][0] + "</td><td class='num'>" + n[1][1] + "</td><td class='num'>" + fmt(r.UA[1], 2) + de(I.UA[1], 2) + "</td></tr>" +
      "<tr><td>Exactitud del productor</td><td class='num'>" + (Number.isFinite(r.PA[0]) ? fmt(r.PA[0], 2) + de(I.PA[0], 2) : "Sin referencia") + "</td><td class='num'>" + (Number.isFinite(r.PA[1]) ? fmt(r.PA[1], 2) + de(I.PA[1], 2) : "Sin referencia") + "</td><td class='num'>Global " + fmt(r.OA, 2) + de(I.OA, 2) + "</td></tr></tbody></table>";
    h += "<p class='nota'>Debajo de cada valor, su intervalo al 95 % (previa de Jeffreys, condicionado al modelo y a la calidad de las referencias). Con la fórmula habitual de Olofsson et al. (2014) el área sería " + fmt(r.area[1], 1) + " ± " + fmt(r.ic[1], 1) + " ha" + (n[0][1] < 5 ? ", pero con solo " + n[0][1] + (n[0][1] === 1 ? " pérdida encontrada" : " pérdidas encontradas") + " fuera del cambio esa fórmula se queda corta" : "") + ". Exactitud del usuario del cambio: de lo que el mapa marca, qué fracción es cambio real (errores de comisión). Exactitud del productor: del cambio real, qué fracción encontró el mapa (omisión). Pocos puntos en el estrato sin cambio que resulten ser pérdida pesan mucho porque ese estrato es grande: si la exactitud del productor sale baja con un intervalo enorme, revisa más puntos." + (dudosos ? " Se dejaron fuera " + dudosos + " puntos marcados como «no se puede saber»; si son muchos, la estimación puede sesgarse." : "") + "</p>";
    if (muestra.semilla === null) h += "<p class='aviso'>Muestra importada. Verifica que la selección haya sido aleatoria por estrato.</p>";
    if (n[0][0] + n[0][1] + n[1][0] + n[1][1] + dudosos < muestra.puntos.length) h += "<p class='aviso'>Estimación provisional. Faltan respuestas.</p>";
    cont.innerHTML = h;
  }

  window.CS.exactitud = {
    nuevoResultado: nuevoResultado, mostrar: mostrar, generar: generar, responder: responder,
    // Para la ficha: cuántos puntos van, cuál toca y la estimación si ya alcanza.
    estado: function () { if (!R || !muestra || !muestra.puntos.length) return null; return { importada: muestra.semilla === null, dudosos: muestra.puntos.filter(function (q) { return q.ref === -1; }).length, n: muestra.puntos.length, pos: pos, hechos: muestra.puntos.filter(function (q) { return q.ref != null; }).length, punto: muestra.puntos[pos], est: estimacion() }; },
    ir: function (d) { if (!muestra) return; pos = Math.max(0, Math.min(muestra.puntos.length - 1, pos + d)); pintarRevision(); },
    imagen: function (tipo) { var c = document.createElement("canvas"); c.width = c.height = 310; chip(c, tipo, muestra.puntos[pos].i); return c.toDataURL(); }
  };
})();
