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

  function claveResultado() {
    return "cs-muestra:" + R.periodos.a.join() + "|" + R.periodos.b.join() + "|" + R.m.epsg + "," + R.m.x0 + "," + R.m.y0 + "," + R.m.w + "," + R.m.h + "|" + R.det.umbral.toFixed(4) + "|" + R.par.umcHa;
  }

  function nuevoResultado(res) { R = res; muestra = null; pos = 0; mostrar(); }

  function mostrar() {
    $("ex-vacio").classList.toggle("oculto", !!R);
    $("ex-diseno").classList.toggle("oculto", !R);
    if (!R || !R.det) { muestra = null; pintarRevision(); pintarResultado(); return; }
    clave = claveResultado();
    var guardada = null;
    try { guardada = JSON.parse(localStorage.getItem(clave) || "null"); } catch (e) { guardada = null; }
    if (guardada && !muestra) { muestra = guardada; pos = primeraPendiente(); }
    actualizarTamano();
    pintarRevision(); pintarResultado();
  }

  function actualizarTamano() {
    var a = areasPx(estratos()), tot = a[0] + a[1];
    if (!tot) return;
    var W = [a[0] / tot, a[1] / tot];
    var n = P.tamanoMuestra(W, [+$("ex-ua0").value, +$("ex-ua1").value], +$("ex-se").value);
    var rep = P.repartir(n, W, +$("ex-min").value);
    if (a[1] === 0) rep[1] = 0;
    $("ex-tamano").innerHTML = "Estratos del mapa: sin cambio " + fmt(100 * W[0], 2) + " %, cambio " + fmt(100 * W[1], 2) + " %. Tamaño de muestra (Olofsson et al., 2014, ec. 13): <b>" + n + "</b>; con el mínimo por estrato quedan <b>" + rep[1] + "</b> puntos en cambio y <b>" + rep[0] + "</b> sin cambio.";
    return rep;
  }
  ["ex-ua0", "ex-ua1", "ex-se", "ex-min"].forEach(function (id) { $(id).oninput = function () { if (R) actualizarTamano(); }; });

  $("ex-generar").onclick = generar;
  function generar() {
    if (muestra && muestra.puntos.some(function (p) { return p.ref != null; }) && !confirm("Ya hay respuestas en la muestra actual. ¿Empezar otra muestra?")) return;
    var e = estratos(), rep = actualizarTamano();
    var semilla = Math.floor(Math.random() * 1e9);
    var s = P.muestrear(e, [rep[0], rep[1]], semilla);
    muestra = { semilla: semilla, puntos: s.puntos.map(function (p) {
      var col = p.indice % R.m.w, fil = Math.floor(p.indice / R.m.w), ll = geo.pixelAGeo(R.m, col, fil);
      return { i: p.indice, e: p.estrato, lon: ll[0], lat: ll[1], ref: null };
    }) };
    pos = 0; guardar(); pintarRevision(); pintarResultado();
  }

  function guardar() { try { localStorage.setItem(clave, JSON.stringify(muestra)); } catch (e) { /* sin espacio */ } }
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
    if (!$("exactitud").classList.contains("activo") || !muestra || e.target.tagName === "INPUT") return;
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
    f.text().then(function (t) {
      var lineas = t.trim().split(/\r?\n/), cab = lineas.shift().split(",");
      var iLon = cab.indexOf("lon"), iLat = cab.indexOf("lat"), iRef = cab.indexOf("referencia");
      if (iLon < 0 || iLat < 0 || iRef < 0) throw new Error("faltan columnas lon, lat o referencia");
      var e = estratos(), pts = [];
      lineas.forEach(function (l) {
        var v = l.split(","), lon = +v[iLon], lat = +v[iLat], xy = geo.aProyectado(R.m.epsg, lon, lat);
        var col = Math.floor((xy[0] - R.m.x0) / R.m.res), fil = Math.floor((R.m.y0 - xy[1]) / R.m.res);
        if (col < 0 || fil < 0 || col >= R.m.w || fil >= R.m.h) return;
        var i = fil * R.m.w + col; if (e[i] > 1) return;
        pts.push({ i: i, e: e[i], lon: lon, lat: lat, ref: v[iRef] === "" ? null : +v[iRef] });
      });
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
    var h = "<h3>Estimación con la muestra</h3><div class='cifras'><div class='cifra grande'><span>Área de cambio estimada</span><b>" + fmt(r.area[1], 1) + " ha</b><small>IC 95 %: de " + fmt(I.area[1][0], 0) + " a " + fmt(I.area[1][1], 0) + " ha. El mapa cuenta " + fmt(a[1] * ha, 1) + " ha</small></div></div>";
    h += "<table class='tabla'><thead><tr><th>Mapa \\ referencia</th><th class='num'>Sin pérdida</th><th class='num'>Pérdida</th><th class='num'>Exactitud del usuario</th></tr></thead><tbody>" +
      "<tr><td>Sin cambio</td><td class='num'>" + n[0][0] + "</td><td class='num'>" + n[0][1] + "</td><td class='num'>" + fmt(r.UA[0], 2) + de(I.UA[0], 2) + "</td></tr>" +
      "<tr><td>Cambio</td><td class='num'>" + n[1][0] + "</td><td class='num'>" + n[1][1] + "</td><td class='num'>" + fmt(r.UA[1], 2) + de(I.UA[1], 2) + "</td></tr>" +
      "<tr><td>Exactitud del productor</td><td class='num'>" + fmt(r.PA[0], 2) + de(I.PA[0], 2) + "</td><td class='num'>" + fmt(r.PA[1], 2) + de(I.PA[1], 2) + "</td><td class='num'>Global " + fmt(r.OA, 2) + de(I.OA, 2) + "</td></tr></tbody></table>";
    h += "<p class='nota'>Debajo de cada valor, su intervalo al 95 % (previa de Jeffreys, válido también con pocos puntos). Con la fórmula habitual de Olofsson et al. (2014) el área sería " + fmt(r.area[1], 1) + " ± " + fmt(r.ic[1], 1) + " ha" + (n[0][1] < 5 ? ", pero con solo " + n[0][1] + (n[0][1] === 1 ? " pérdida encontrada" : " pérdidas encontradas") + " fuera del cambio esa fórmula se queda corta" : "") + ". Exactitud del usuario del cambio: de lo que el mapa marca, qué fracción es cambio real (errores de comisión). Exactitud del productor: del cambio real, qué fracción encontró el mapa (omisión). Pocos puntos en el estrato sin cambio que resulten ser pérdida pesan mucho porque ese estrato es grande: si la exactitud del productor sale baja con un intervalo enorme, revisa más puntos." + (dudosos ? " Se dejaron fuera " + dudosos + " puntos marcados como «no se puede saber»; si son muchos, la estimación puede sesgarse." : "") + "</p>";
    cont.innerHTML = h;
  }

  window.CS.exactitud = {
    nuevoResultado: nuevoResultado, mostrar: mostrar, generar: generar, responder: responder,
    // Para la ficha: cuántos puntos van, cuál toca y la estimación si ya alcanza.
    estado: function () { if (!R || !muestra || !muestra.puntos.length) return null; return { n: muestra.puntos.length, pos: pos, hechos: muestra.puntos.filter(function (q) { return q.ref != null; }).length, punto: muestra.puntos[pos], est: estimacion() }; },
    ir: function (d) { if (!muestra) return; pos = Math.max(0, Math.min(muestra.puntos.length - 1, pos + d)); pintarRevision(); },
    imagen: function (tipo) { var c = document.createElement("canvas"); c.width = c.height = 310; chip(c, tipo, muestra.puntos[pos].i); return c.toDataURL(); }
  };
})();
