/* Preguntas, dibujos e informe de cambios en el terreno. Las piezas comunes (vistas, controles, informe) están en js/marco.js. */
/* global Marco, CS */
(function () {
  "use strict";
  var A = CS.app, E = A.estado, X = CS.exactitud, C = CS.cambio, M = Marco, D = M.D, sig = M.sig, esc = M.esc;
  var COLOR = { zona: "#8be0b4", fechas: "#ffd166", imagenes: "#8fd4f5", cambio: "#ffa98f", prueba: "#d5c3ea" };
  var NOM = { 1: "Pérdida parcial de vegetación", 2: "Suelo desnudo nuevo", 3: "Suelo desnudo en ladera", 4: "Agua nueva" }, ver = "cambio";
  var MES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
  function rgb(k) { return "rgb(" + C.CLASES[k].color.join(",") + ")"; }
  function n(v, d) { return CS.graficos.fmt(v, d === undefined ? (v >= 100 ? 0 : v >= 10 ? 1 : 2) : d); }
  function area(v) {
    if (v > 0 && v < 0.005) return "menos de 0,01";
    return n(v, 2);
  }
  function avisoUmbral(r) {
    if (r.det.mayoriaFuera) return A.avisoMayoria;
    var d = r.det, haOmitida = A.haDe(d.omitidos);
    if (d.omitidos < d.parametros.umcPx || haOmitida <= 0.1 * ha()) return "";
    return "Quedaron fuera del umbral " + area(haOmitida) + " ha con paso de vegetación a NDVI bajo. " +
      (r.par.metodo === "robusto" ? "Si cambió la mayoría, elige una referencia estable en La zona o prueba Otsu en Más detalle." : "Revisa el umbral.");
  }
  function avisoEjemplo() {
    if (!E.ejemplo) return "";
    if (!E.ejZona) return "Se conservan fechas del ejemplo de Yutzupino. Revisa los periodos.";
    return "Zona de ejemplo de Yutzupino, Napo. Comprueba las fechas y los parámetros.";
  }
  function rango(s) { var a = area(Math.min(s[0], s[2])), b = area(Math.max(s[0], s[2])); return a === b ? "Sin aplicar el tamaño mínimo, los dos cortes dan cerca de " + a + " ha." : "Sin aplicar el tamaño mínimo, de " + a + " a " + b + " ha."; }
  function hay() { return !!E.zona || !!E.puesto.fechas; }
  function ej() { return E.ejemplo ? true : false; }
  function mes(f) { if (!f) return "Falta fecha"; var p = f.split("-"); return MES[+p[1] - 1] + " " + p[0]; }
  function lapso(a, b) { if (!a || !b) return "Falta fecha"; return mes(a) === mes(b) ? mes(a) : a.slice(0, 4) === b.slice(0, 4) ? MES[+a.slice(5, 7) - 1] + " a " + mes(b) : mes(a) + " a " + mes(b); }
  function usadas(P) { return E.escenas[P].filter(function (p) { return p.usar; }); }
  function caja() { if (!E.zona) return null; var l = E.zona.type === "Polygon" ? [E.zona.coordinates] : E.zona.coordinates, b = [Infinity, Infinity, -Infinity, -Infinity]; l.forEach(function (p) { p[0].forEach(function (c) { b = [Math.min(b[0], c[0]), Math.min(b[1], c[1]), Math.max(b[2], c[0]), Math.max(b[3], c[1])]; }); }); return b; }
  var K = 111.32;
  function centro() { var b = caja(); return b ? { lon: (b[0] + b[2]) / 2, lat: (b[1] + b[3]) / 2, an: (b[2] - b[0]) * K * Math.cos((b[1] + b[3]) / 2 * Math.PI / 180), al: (b[3] - b[1]) * K } : null; }
  var punto = { lat: null, lon: null, lado: 5 };
  function cuadro() { if (punto.lat === null || punto.lon === null) return; var a = punto.lado / 2 / K, o = a / Math.cos(punto.lat * Math.PI / 180), x = punto.lon, y = punto.lat; A.fijarZona({ type: "Polygon", coordinates: [[[x - o, y - a], [x + o, y - a], [x + o, y + a], [x - o, y + a], [x - o, y - a]].map(function (c) { return c.map(function (v) { return +v.toFixed(5); }); })] }); }
  function otras() { var R = E.res, f = A.fechas(); return R && R.periodos.a.concat(R.periodos.b).join() !== f.join(); }
  function verde() { return "rgb(" + C.ALTERADA.color.join(",") + ")"; }
  // Va aparte del total: bajó, pero después sigue verde.
  function alterada(html) { var v = A.haDe(E.res.det.alteradaPx); if (!E.res.det.alteradaPx) return ""; return "Aparte, " + (html ? "<b>" + area(v) + " ha</b>" : area(v) + " ha") + " bajaron y siguen verdes: una tala que ya rebrota, un pasto, un cultivo o un daño parcial. No suman al total." + (v > ha() ? " Aquí son más que la pérdida, como pasa en zonas de fincas: ahí el total se queda corto." : ""); }
  function ha(k) { var c = A.conteos(E.res.det.clase); return k ? A.haDe(c[k]) : A.haDe(c[1] + c[2] + c[3] + c[4]); }

  // ---------------------------------------------------------------- dibujos
  /* Terreno inventado visto desde arriba: bosque, río y, si se pide, una mina. Solo para cuando todavía no hay imágenes. */
  function terreno(x, y, w, h, u, mina) {
    var id = "t" + Math.random().toString(36).slice(2, 8), g = "<clipPath id='" + id + "'><rect x='" + D.n(x) + "' y='" + D.n(y) + "' width='" + D.n(w) + "' height='" + D.n(h) + "'/></clipPath><g clip-path='url(#" + id + ")'>" + D.rect(x, y, w, h, "#4f9a55"), i, p = [];
    for (i = 0; i < 90; i++) g += D.circ(x + (i * 0.618034 % 1) * w, y + (i * 0.754878 % 1) * h, u * (0.55 + (i % 4) * 0.13), i % 3 ? "#438a4a" : "#62ad62");
    for (i = 0; i <= 24; i++) p.push([x + w * (0.12 + 0.3 * i / 24 + 0.05 * Math.sin(i * 0.8)), y + h * i / 24]);
    if (mina) { g += D.forma([[0.38, 0.3], [0.62, 0.22], [0.8, 0.4], [0.76, 0.68], [0.55, 0.78], [0.36, 0.6]].map(function (q) { return [x + q[0] * w, y + q[1] * h]; }), "#e6bf83", "stroke='#e6bf83' stroke-width='" + D.n(u) + "' stroke-linejoin='round'"); [[0.48, 0.42, 1], [0.62, 0.36, 0.8], [0.58, 0.58, 1.1], [0.69, 0.52, 0.7]].forEach(function (q) { g += D.circ(x + q[0] * w, y + q[1] * h, u * q[2], "#3f93cf"); }); }
    return g + D.trazo(p, "#3f93cf", u * 1.1) + "</g>";
  }
  function nube(x, y, r) { return [[0, 0, 1], [-0.95, 0.25, 0.7], [0.95, 0.2, 0.75], [0.3, -0.45, 0.7]].map(function (c) { return D.circ(x + c[0] * r, y + c[1] * r, r * c[2], "#fff"); }).join(""); }
  function dibZona(o) {
    var u = o.letra, c = centro(), g = D.rect(0, 0, o.w, o.h, "#dcefe2"), rz = c ? c.an / c.al : 1.3; if (E.res && c && !o.sinTexto) return imagenes(o, ["despues"]);
    var L = Math.min(o.h - u * (o.sinTexto ? 2 : 5), (o.w - u * (o.sinTexto ? 2 : 8)) / rz), W = L * rz, x = (o.w - W) / 2, y = (o.h - L) / 2 + (o.sinTexto ? 0 : -u * 0.6);
    g += terreno(x, y, W, L, u, false) + D.rect(x, y, W, L, "none", D.borde(u * 0.24)); [[x, y], [x + W, y], [x, y + L], [x + W, y + L]].forEach(function (p) { g += D.circ(p[0], p[1], u * 0.5, "#ffcf3f", D.borde(u * 0.18)); });
    if (!o.sinTexto && c) g += D.cota(x, y + L + u * 1.3, x + W, y + L + u * 1.3, u * 0.95, sig(c.an) + " km", o) + D.cota(x + W + u * 1.5, y, x + W + u * 1.5, y + L, u * 0.95, sig(c.al) + " km", o); else if (!o.sinTexto) g += D.placa(o.w / 2, y + L / 2, u, "Falta elegirla", o);
    return D.svg(o, g, "Zona de estudio" + (c ? " de " + sig(c.an) + " por " + sig(c.al) + " km" : ""));
  }
  function dibFechas(o, f, esc2) {
    var u = o.letra, t = f.map(function (d) { return Date.parse(d); }), ok = t.every(isFinite), a = Math.min.apply(null, t), b = Math.max.apply(null, t), mg = (b - a) * 0.06 || 1, X = function (d) { return u * 1.2 + (d - a + mg) / (b - a + 2 * mg) * (o.w - u * 2.4); }, y = o.h * 0.6, g = D.rect(0, 0, o.w, o.h, "#fff7e0"), h = o.h * 0.26; if (!ok) return D.svg(o, g, "Fechas");
    for (var A0 = new Date(a).getUTCFullYear(); A0 <= new Date(b).getUTCFullYear() + 1; A0++) { var x = X(Date.UTC(A0, 0, 1)); if (x > u && x < o.w - u) g += D.trazo([[x, y - u * 0.7], [x, y + u * 0.7]], D.tinta, u * 0.18) + (o.sinTexto ? "" : D.letra(x, y + u * 2, u * 0.95, String(A0))); }
    g += D.trazo([[u, y], [o.w - u, y]], D.tinta, u * 0.24); [[0, "#5fae5a", "Antes"], [2, "#e07b4a", "Después"]].forEach(function (z, i) { var x0 = X(t[z[0]]), x1 = Math.max(X(t[z[0] + 1]), X(t[z[0]]) + u * 0.8); g += D.rect(x0, y - h, x1 - x0, h, z[1], "rx='" + D.n(Math.min(u * 0.6, (x1 - x0) / 2)) + "' " + D.borde(u * 0.22)); (esc2 ? esc2[i] : []).forEach(function (p) { g += D.circ(X(Date.parse(p.fecha)), y - h * (0.2 + 0.6 * (1 - p.nubesTesela / 100)), u * 0.32, p.usar ? "#fff" : "none", "stroke='#fff' stroke-width='" + D.n(u * 0.14) + "'"); }); if (!o.sinTexto) g += D.placa((x0 + x1) / 2, y - h - u * 0.95, u, z[2], o); });
    return D.svg(o, g, "Línea de tiempo con el periodo de antes y el de después");
  }
  /* Una fila por periodo; cada cuadro es una pasada y las nubes tapan la parte que dice el catálogo. */
  function dibPasadas(o, q) {
    var u = o.letra, g = D.rect(0, 0, o.w, o.h, "#cfeafa"), id = "p" + Math.random().toString(36).slice(2, 8); [q.A, q.B].forEach(function (l, f) {
      var m = Math.max(6, Math.min(8, l.length), Math.min(12, l.filter(function (p) { return p.usar; }).length)), et = o.sinTexto ? 0 : u * 1.7, H = o.h / 2, L = Math.min((o.w - u * 1.2) / m - u * 0.5, H - et - u * 0.9), x0 = (o.w - m * (L + u * 0.5) + u * 0.5) / 2, y = f * H + et + (H - et - L) / 2; var tot = l.length, elegidas = l.filter(function (p) { return p.usar; }).length; if (tot > m) { var us = l.filter(function (p) { return p.usar; }).concat(l.filter(function (p) { return !p.usar; })).slice(0, m); l = l.filter(function (p) { return us.indexOf(p) >= 0; }); } if (!o.sinTexto) g += D.letra(x0, f * H + u * 1.45, u, (f ? "Después" : "Antes") + (tot ? ": " + M.plural(tot, "fecha") + (elegidas > m ? " (se ven " + m + ")" : "") : ""), { a: "start", halo: "#cfeafa" });
      for (var i = 0; i < m; i++) { var x = x0 + i * (L + u * 0.5), p = l[i]; if (!p) { g += D.rect(x, y, L, L, "#fff", "rx='" + D.n(L * 0.14) + "' opacity='.45'"); continue; } var c = id + f + i; g += "<clipPath id='" + c + "'><rect x='" + D.n(x) + "' y='" + D.n(y) + "' width='" + D.n(L) + "' height='" + D.n(L) + "' rx='" + D.n(L * 0.14) + "'/></clipPath><g clip-path='url(#" + c + ")'>" + D.rect(x, y, L, L, "#5fae5a") + D.trazo([[x + L * 0.2, y], [x + L * 0.38, y + L * 0.45], [x + L * 0.25, y + L]], "#3f93cf", L * 0.1) + (f ? D.circ(x + L * 0.66, y + L * 0.56, L * 0.17, "#e6bf83") : ""); for (var k = 0, N = Math.round(p.nubesTesela / 9); k < N; k++) g += nube(x + ((k * 0.618034 + i * 0.27) % 1) * L, y + ((k * 0.754878 + 0.3) % 1) * L, L * 0.16); g += "</g>" + D.rect(x, y, L, L, "none", "rx='" + D.n(L * 0.14) + "' " + (p.usar ? D.borde(u * 0.22) : "stroke='#8fa6b2' stroke-width='" + D.n(u * 0.12) + "'")); }
    }); return D.svg(o, g, "Pasadas del satélite antes y después");
  }
  // Imágenes reales de la zona, en la cuadrícula del cálculo.
  var memo = {};
  function url(t) {
    var R = E.res, c = memo[t]; if (c && c.det === R.det) return c.u; var m = R.m, b = A.rgbaMalla(R, t === "cambio" ? "despues" : t), i; if (t === "cambio") { var k = A.rgbaMalla(R, "cambio"); for (i = 0; i < b.length; i += 4) { b[i] = b[i] * 0.45 + 90; b[i + 1] = b[i + 1] * 0.45 + 90; b[i + 2] = b[i + 2] * 0.45 + 90; if (k[i + 3] === 90) { b[i] = b[i + 1] = b[i + 2] = 45; b[i + 3] = 255; } else if (k[i + 3] === 255) { b[i] = k[i]; b[i + 1] = k[i + 1]; b[i + 2] = k[i + 2]; b[i + 3] = 255; } } }
    var cv = document.createElement("canvas"); cv.width = m.w; cv.height = m.h; cv.getContext("2d").putImageData(new ImageData(b, m.w, m.h), 0, 0); memo[t] = { det: R.det, u: cv.toDataURL() }; return memo[t].u;
  }
  function imagenes(o, l) {
    var R = E.res, u = o.letra, m = R.m, W = (o.w - (l.length - 1) * u * 0.6) / l.length, rot = { antes: "Antes", despues: "Después", cambio: "El cambio" }, k = Math.min(W / m.w, o.h / m.h), g = D.rect(0, 0, o.w, o.h, "#e9e6ee");
    l.forEach(function (t, i) { var x = i * (W + u * 0.6) + (W - m.w * k) / 2, y = (o.h - m.h * k) / 2; g += "<image href='" + url(t) + "' x='" + D.n(x) + "' y='" + D.n(y) + "' width='" + D.n(m.w * k) + "' height='" + D.n(m.h * k) + "' style='image-rendering:pixelated'/>" + (o.sinTexto ? "" : D.placa(x + u * 0.6 + D.ancho(rot[t], u) / 2 + u * 0.4, y + u * 1.6, u * 0.95, rot[t], o)); if (!i && !o.sinTexto) { var p = [0.05, 0.1, 0.2, 0.5, 1, 2, 5].filter(function (v) { return v * 1000 / m.res * k < u * 7; }).pop() || 0.05, a = p * 1000 / m.res * k, X = x + u, Y = y + m.h * k - u * 0.8; g += D.trazo([[X, Y], [X + a, Y]], "#fff", u * 0.6) + D.trazo([[X, Y], [X + a, Y]], D.tinta, u * 0.26) + D.letra(X + a / 2, Y - u * 0.5, u * 0.9, p < 1 ? p * 1000 + " m" : p + " km"); } });
    return D.svg(o, g, l.map(function (t) { return rot[t]; }).join(", ") + ": imagen de la zona");
  }
  function par(o, a, b, t1, t2, extra) { var u = o.letra, g = a + b + D.trazo([[o.w / 2, 0], [o.w / 2, o.h]], D.tinta, u * 0.26) + (extra || ""); if (!o.sinTexto) g += D.placa(o.w * 0.25, o.h - u, u, t1, o) + D.placa(o.w * 0.75, o.h - u, u, t2, o); return D.svg(o, g, t1 + " y " + t2); }
  function inventado(o) { var u = o.letra; return par(o, terreno(0, 0, o.w / 2, o.h, u, false), terreno(o.w / 2, 0, o.w / 2, o.h, u, true), "Antes", "Después"); }
  function dibPrueba(o) {
    var s = X.estado(); if (!s) return inventado(o); var u = o.letra, L = Math.min(o.w / 2 - u, o.h - u * 2.6), y = (o.h - L) / 2 + u * 0.7, g = D.rect(0, 0, o.w, o.h, "#efe8f8"); ["antes", "despues"].forEach(function (t, i) { var x = o.w * (0.25 + 0.5 * i) - L / 2; g += "<image href='" + X.imagen(t) + "' x='" + D.n(x) + "' y='" + D.n(y) + "' width='" + D.n(L) + "' height='" + D.n(L) + "' style='image-rendering:pixelated'/>" + D.letra(x + L / 2, y - u * 0.5, u, i ? "Después" : "Antes", { halo: "#efe8f8" }); }); return D.svg(o, g, "El punto por revisar, antes y después. El recuadro amarillo marca el píxel");
  }
  function barra() { var a = E.avance; return a ? "<div class='f-barra'><i style='width:" + Math.round(100 * a.f) + "%'></i></div>" + M.pista(esc(a.t) + ". " + n(a.mb, 0) + " MiB de ventanas sin comprimir.") + M.accion("parar", "Cancelar") : ""; }
  function fechaCampo(i, t) { return "<label class='f-campo'>" + t + "<input type='date' data-campo='f" + i + "' value='" + esc(A.fechas()[i]) + "'></label>"; }
  function ponF(i) { return function (v) { if (!v) return "Pon una fecha completa."; var f = A.fechas(); f[i] = v; A.fechas(f); }; }
  function malas() { var f = A.fechas(); if (!f.every(Boolean)) return "Completa las cuatro fechas."; return f[0] > f[1] || f[2] > f[3] ? "Un periodo termina antes de empezar." : f[1] >= f[2] ? "El primer periodo debe terminar antes de que empiece el segundo." : ""; }

  var F = {
    zona: {
      nombre: "La zona", da: "El lugar que quieres revisar", panel: "zona", banda: "Dibuja la zona en el mapa o abre un GeoJSON o KML.",
      pregunta: function () { return "¿Qué lugar?"; },
      estado: function () { return { hay: !!E.zona, texto: area(E.km2) + " km²", falta: "Elegirla" }; },
      datos: function () { var c = centro(), q = c && E.zona.type === "Polygon" && E.zona.coordinates[0].length === 5; if (c) { punto.lat = +c.lat.toFixed(5); punto.lon = +c.lon.toFixed(5); if (q && Math.abs(c.an - c.al) < 0.1) punto.lado = +c.an.toFixed(1); } return M.et("Pon el centro y el tamaño. Usa coma o punto decimal, sin separar miles.") + M.dos(M.campo("lat", "Latitud", punto.lat, "°", { ej: "-1.05" }), M.campo("lon", "Longitud", punto.lon, "°", { ej: "-77.81" })) + M.chips("lado", [[2, "2 km"], [5, "5 km"], [8, "8 km"], [12, "12 km"]], punto.lado, "Lado del cuadrado") + M.accion("gps", "Usar mi ubicación") + M.accion("mapa", "Dibujarla en el mapa") + "<button type='button' class='f-hacer' data-archivo='z-archivo'>Abrir GeoJSON o KML</button>" + (E.malla ? M.accion("referencia", E.referencia ? "Revisar la referencia estable" : "Añadir referencia estable (opcional)") : ""); },
      escena: function (o) { return dibZona(o); }, ejemplo: ej, ejArriba: "der",
      resultado: function () { if (!E.zona) return { tit: "Tu zona", vacio: "Sin elegir", nota: "Hasta " + A.AREA_MAX_KM2 + " km²." }; return { tit: "Tu zona mide", valor: area(E.km2), u: "km²", nota: "Son " + n(E.pixeles, 0) + " píxeles de 10 m de lado.", aviso: E.km2 > A.AREA_MAX_KM2 ? "Pasa del máximo de " + A.AREA_MAX_KM2 + " km². Hazla más pequeña." : E.km2 > 60 ? "Es grande: la comparación puede tardar varios minutos." : "" }; },
      acciones: {
        lat: function (t) { return coord("lat", t, -80, 84); }, lon: function (t) { return coord("lon", t, -180, 180); }, lado: function (v) { punto.lado = +v; cuadro(); }, mapa: function () { A.abrirPanel("zona"); return false; },
        gps: function () { if (!navigator.geolocation) return "Este navegador no da la ubicación."; navigator.geolocation.getCurrentPosition(function (p) { punto.lat = +p.coords.latitude.toFixed(5); punto.lon = +p.coords.longitude.toFixed(5); cuadro(); }, function () { M.aviso("No se pudo obtener la ubicación."); }, { enableHighAccuracy: true, timeout: 15000 }); return "Buscando tu ubicación…"; }
      },
      arte: function (o) { var e = E.res; E.res = null; var g = dibZona(o); E.res = e; return g; }
    },
    fechas: {
      nombre: "Las fechas", da: "Qué antes y qué después", panel: "fechas", banda: "Inicio y fin de cada periodo.",
      pregunta: function () { return "¿Entre qué fechas?"; },
      estado: function () { var f = A.fechas(); return { hay: !!E.puesto.fechas, texto: mes(f[1]) + " y " + mes(f[3]), falta: "Último año" }; },
      datos: function () { var f = A.fechas(), a = anios(f); return M.chips("hace", [["1", "Hace un año"], ["2", "Hace dos"], ["5", "Hace cinco"]], a, "Comparar hoy con") + "<div>" + M.et("Antes") + "<div class='f-fechas'>" + fechaCampo(0, "Desde") + fechaCampo(1, "Hasta") + "</div></div><div>" + M.et("Después") + "<div class='f-fechas'>" + fechaCampo(2, "Desde") + fechaCampo(3, "Hasta") + "</div></div>" + M.pista("Usa la misma época del año. Con nubes, cuatro meses o más por periodo."); },
      escena: function (o) { return dibFechas(o, A.fechas(), [E.escenas.A, E.escenas.B]); }, ejemplo: ej, ejArriba: true,
      resultado: function () { var f = A.fechas(), m = malas(); if (m) return { tit: "Las fechas", vacio: "No cuadran", nota: m }; var d = (Date.parse(f[3]) - Date.parse(f[1])) / 864e5; return { tit: "Entre un final y otro pasan", valor: d >= 60 ? n(d / 30.44, 0) : n(d, 0), u: d >= 60 ? "meses" : "días", nota: "Antes: " + lapso(f[0], f[1]) + ". Después: " + lapso(f[2], f[3]) + ".", aviso: f[0] < "2017-01-01" ? "Hay pocas imágenes anteriores a 2017." : "" }; },
      acciones: { hace: function (v) { var iso = function (d) { return d.toISOString().slice(0, 10); }, h = new Date(), b0 = new Date(h), a1 = new Date(h), a0 = new Date(h); b0.setMonth(b0.getMonth() - 4); a1.setFullYear(a1.getFullYear() - v); a0.setFullYear(a0.getFullYear() - v); a0.setMonth(a0.getMonth() - 4); A.fechas([iso(a0), iso(a1), iso(b0), iso(h)]); }, f0: ponF(0), f1: ponF(1), f2: ponF(2), f3: ponF(3) },
      arte: function (o) { return dibFechas(o, ["2024-08-01", "2024-12-01", "2025-08-01", "2025-12-01"], [[{ fecha: "2024-08-20", nubesTesela: 20, usar: 1 }, { fecha: "2024-10-10", nubesTesela: 70, usar: 1 }], [{ fecha: "2025-09-10", nubesTesela: 60, usar: 1 }, { fecha: "2025-11-01", nubesTesela: 15, usar: 1 }]]); }
    },
    imagenes: {
      nombre: "Las imágenes", da: "Qué vio el satélite", panel: "imagenes", banda: "Pasadas encontradas, nubes y cálculo.",
      pregunta: function () { return "¿Qué vio el satélite?"; },
      estado: function () { var a = usadas("A").length, b = usadas("B").length; return { hay: !!E.res || a > 0 && b > 0, texto: E.res ? "Ya comparadas" : a + " antes, " + b + " después", falta: "Buscarlas" }; },
      datos: function () {
        if (E.avance) return M.et("Comparando") + barra(); if (E.buscando) return M.et("Buscando en el catálogo…"); var hayE = E.escenas.A.length + E.escenas.B.length;
        if (!E.malla) return M.et("Primero elige la zona.") + M.accion("zona", "Elegir la zona"); if (malas()) return M.et(malas()) + M.accion("fechas", "Cambiar las fechas");
        var externa = A.parametros().metodo === "referencia";
        if (externa && !E.referencia) return M.et("Falta la referencia estable.") + M.accion("referencia", "Elegir la referencia");
        return (externa ? M.accion("referencia", "Revisar la referencia activa") : "") + (hayE ? M.accion("comparar", E.res ? "Volver a comparar" : "Comparar antes y después") + M.pista((externa ? "Baja la zona y la referencia. " : "Baja solo tu zona. ") + "Pueden ser decenas de MB. Mejor con wifi.") : M.accion("buscar", "Buscar imágenes") + M.pista("Busca en el catálogo público de Sentinel-2. Esto casi no gasta datos.")) + ["A", "B"].map(function (P) { return E.escenas[P].length ? "<div>" + M.et(P === "A" ? "Antes" : "Después") + "<div class='f-chips'>" + E.escenas[P].map(function (p, i) { return M.chip("usa", P + i, p.fecha.slice(8) + " " + MES[+p.fecha.slice(5, 7) - 1] + ", " + Math.round(p.nubesTesela) + " %", p.usar); }).join("") + "</div></div>" : ""; }).join("") + (hayE ? M.pista("El número es cuánta nube tiene la escena completa. Las marcadas se usan.") + M.accion("buscar", "Buscar otra vez") : "");
      },
      escena: function (o) { return dibPasadas(o, E.escenas); }, ejemplo: ej, ejArriba: "der",
      resultado: function () { var a = E.res ? E.res.comp.A.pasadasUsadas : usadas("A").length, b = E.res ? E.res.comp.B.pasadasUsadas : usadas("B").length; if (E.avance) return { tit: "Comparando", valor: Math.round(100 * E.avance.f), u: "%", nota: "Puedes dejar esta página abierta y esperar." }; if (E.buscando) return { tit: "Las imágenes", vacio: "Buscando…" }; if (!E.escenas.A.length && !E.escenas.B.length) return { tit: "Las imágenes", vacio: E.malla ? "Sin buscar" : "Falta la zona", nota: E.error || "" }; if (!a || !b) return { tit: "Las imágenes", vacio: "Faltan de un periodo", nota: "Marca al menos una de cada uno, o alarga las fechas." }; return { tit: E.res && !otras() ? "Se compararon" : "Se van a comparar", valor: a + b, u: "fechas", nota: a + " de antes y " + b + " de después. Se combinan para tapar las nubes.", aviso: E.error && E.error !== "cancelado" ? "Falló: " + E.error : a < 2 || b < 2 ? "Con una sola fecha en un periodo, una bruma puede parecer un cambio." : E.res ? otras() ? "El resultado que tienes es de otras fechas." : "Ya están comparadas. Mira El cambio." : "" }; },
      acciones: { zona: function () { M.abrir("zona"); return false; }, fechas: function () { M.abrir("fechas"); return false; }, buscar: function () { A.buscar(); }, comparar: function () { A.comparar(); }, parar: function () { A.cancelar(); }, usa: function (v) { A.usar(v[0], +v.slice(1)); } },
      arte: function (o) { var p = function (l) { return l.map(function (c) { return { nubesTesela: c, usar: 1 }; }); }; return dibPasadas(o, { A: p([20, 70, 10, 45, 90, 30]), B: p([60, 15, 80, 25, 40, 5]) }); }
    },
    cambio: {
      nombre: "El cambio", da: "Qué se perdió y cuánto", panel: "cambio", banda: "Parámetros, mapa con todas las capas y resultados.",
      pregunta: function () { return "¿Qué cambió?"; },
      estado: function () { return { hay: !!(E.res && E.res.det), texto: E.res && E.res.det ? area(ha()) + " ha" : "", falta: "Falta comparar" }; },
      datos: function () { var R = E.res; if (!R || !R.det) return M.et("Todavía no hay comparación.") + M.accion("ir", E.zona ? "Buscar las imágenes" : "Elegir la zona"); return M.chips("ver", [["antes", "Antes"], ["despues", "Después"], ["cambio", "El cambio"], ["par", "Lado a lado"]], ver, "Ver") + "<div>" + M.et("Qué pasó") + "<div class='inf-leyenda'>" + [4, 2, 3, 1].map(function (k) { return "<span><i style='background:" + rgb(k) + "'></i>" + NOM[k] + ": <b>" + area(ha(k)) + " ha</b></span>"; }).join("") + (R.det.alteradaPx ? "<span><i style='background:" + verde() + "'></i>" + C.ALTERADA.nombre + ", no suma: <b>" + area(A.haDe(R.det.alteradaPx)) + " ha</b></span>" : "") + "</div></div>" + (R.par.metodo === "robusto" || R.referencia ? M.control("k") : "") +
          (R.referencia ? M.et("Misma zona y tamaño mínimo de parche") + A.tablaReferencia(R).html + M.pista(A.notaReferencia(R)) : "") +
          (R.det.mayoriaFuera || R.referencia ? M.accion("referencia", R.referencia ? "Revisar la referencia" : "Elegir referencia estable") : ""); },
      escena: function (o) { if (!E.res || !E.res.det) return inventado(o); return imagenes(o, ver === "par" ? ["antes", "despues"] : [ver]); }, ejemplo: function () { return E.res ? ej() : "Dibujo de muestra"; }, ejArriba: "der",
      resultado: function () { var R = E.res; if (!R || !R.det) return { tit: "El cambio", vacio: "Sin comparar" }; var s = R.sens.map(function (z) { return A.haDe(z.pixeles); }), m = R.m.pixelesZona, z = 0; for (var i = 0; i < R.zona.length; i++) z += R.zona[i]; var sin = 100 * (1 - z / m); return { tit: "Posible pérdida de vegetación en", valor: area(ha()), u: "ha", nota: "En " + M.plural(R.det.parches, "parche") + ". " + rango(s) + (R.det.alteradaPx ? " " + alterada() : ""), aviso: [avisoUmbral(R), R.referencia ? A.cautelaReferencia : "", sin > 0 ? n(sin, 2) + " % sin datos." : "", "Cada parche es una hipótesis. Revísalo."].filter(Boolean).join(" ") }; },
      acciones: { ver: function (v) { ver = v; }, ir: function () { M.abrir(E.zona ? "imagenes" : "zona"); return false; } },
      arte: function (o) { return E.res && E.res.det ? imagenes(o, ["cambio"]) : inventado(o); }
    },
    prueba: {
      nombre: "La prueba", da: "Si el mapa acierta", panel: "exactitud", banda: "Muestra al azar, respuestas y área corregida con su margen.",
      pregunta: function () { return "¿Acierta el mapa?"; },
      estado: function () { var s = X.estado(); return { hay: !!(s && s.est), parcial: !!(s && s.hechos), texto: s ? s.hechos + " de " + s.n + " puntos" : "", falta: "Opcional" }; },
      datos: function () { if (!E.res || !E.res.det) return M.et("Primero compara las imágenes."); var s = X.estado(); if (!s) return M.et("Mira unos puntos al azar y di si de verdad se perdió vegetación. Con eso se corrige el área.") + M.accion("generar", "Sacar puntos al azar"); var p = s.punto; return M.et("Punto " + (s.pos + 1) + " de " + s.n + ". Mira el recuadro amarillo.") + M.chips("r", [["1", "Sí, se perdió"], ["0", "No cambió"], ["-1", "No se ve"]], p.ref === null || p.ref === undefined ? "" : p.ref, "¿Se perdió la vegetación?") + "<div class='f-chips'>" + M.chip("ir", "-1", "Anterior", false) + M.chip("ir", "1", "Siguiente", false) + "</div>" + M.pista("No se dice qué marcó el mapa, para no influir en tu respuesta."); },
      escena: dibPrueba, ejemplo: function () { return X.estado() ? ej() : "Dibujo de muestra"; }, ejArriba: "der",
      resultado: function () { var s = X.estado(); if (!s) return { tit: "La prueba", vacio: E.res ? "Sin puntos" : "Falta comparar", nota: "Es opcional, pero sin ella el área no tiene margen de error." }; if (!s.est) return { tit: "Llevas", valor: s.hechos, u: "de " + s.n, nota: "Responde al menos dos puntos de cada tipo para ver el área corregida." }; var a = s.est.r.area[1], i = s.est.I.area[1]; return { tit: "El área corregida es", valor: area(a), u: "ha", nota: "Intervalo de credibilidad del 95 % de " + area(i[0]) + " a " + area(i[1]) + " ha. El mapa decía " + area(ha()) + " ha.", aviso: s.hechos < s.n ? "Faltan " + (s.n - s.hechos) + " puntos. La estimación es provisional." : "" }; },
      acciones: { generar: function () { X.mostrar(); X.generar(); }, r: function (v) { X.responder(+v); }, ir: function (v) { X.ir(+v); } },
      arte: function (o) { var u = o.letra, x = function (c) { return D.rect(o.w * c - u * 1.1, o.h * 0.48 - u * 1.1, u * 2.2, u * 2.2, "none", "stroke='#ffcf3f' stroke-width='" + D.n(u * 0.45) + "'"); }; return par(o, terreno(0, 0, o.w / 2, o.h, u, false), terreno(o.w / 2, 0, o.w / 2, o.h, u, true), "Antes", "Después", x(0.29) + x(0.79)); }
    }
  };
  function anios(f) { var d = (Date.parse(f[3]) - Date.parse(f[1])) / 864e5 / 365.25, r = Math.round(d); return Math.abs(d - r) < 0.02 && Math.abs(Date.now() - Date.parse(f[3])) < 2 * 864e5 ? String(r) : ""; }
  function coord(k, t, a, b) { var v = M.leer(t); if (!(v >= a && v <= b)) return "Escribe un número entre " + a + " y " + b + "."; punto[k] = v; cuadro(); var falta = punto.lat === null || punto.lon === null ? "Falta la otra coordenada." : "";
    if (/^[+−-]?\d{1,3}\.\d{3}$/.test(String(t).trim())) return "El punto se interpreta como separador decimal. " + falta;
    if (falta) return falta; }

  // ---------------------------------------------------------------- informe
  function informe(ancho) {
    var R = E.res && E.res.det ? E.res : null, f = R ? R.periodos.a.concat(R.periodos.b) : A.fechas(), cif = [], sec = [], bien = [], rev = [], sup = [], fal = [], refs = ["Drusch"], t, c = centro(), s = R && X.estado(), p = R ? R.par : A.parametros();
    if (R) cif.push(["cambio", "Posible pérdida de vegetación", area(ha()), "ha"]); if (s && s.est) cif.push(["prueba", "Área corregida", area(s.est.r.area[1]), "ha"]); if (E.zona) cif.push(["zona", "Zona", area(E.km2), "km²"]); cif.push(["fechas", "Antes", lapso(f[0], f[1]), ""], ["fechas", "Después", lapso(f[2], f[3]), ""]);
    if (E.zona) { t = M.dl([["Centro", c.lat.toFixed(4) + ", " + c.lon.toFixed(4)], ["Tamaño", sig(c.an) + " por " + sig(c.al) + " km"], ["Área", area(E.km2) + " km²"], ["Cuadrícula", "UTM, EPSG:" + (R ? R.m.epsg : E.epsg)]]); sec.push({ t: "La zona", html: t.html, txt: t.txt }); } else fal.push("La zona que quieres revisar.");
    if (malas()) rev.push(malas());
    sec.push({ t: "Las fechas", html: M.figura(dibFechas(M.caja(ancho, 260), f, [E.escenas.A, E.escenas.B]), "") + "<p>Antes: del " + f[0] + " al " + f[1] + ". Después: del " + f[2] + " al " + f[3] + ".</p>", txt: ["Antes: " + f[0] + " a " + f[1], "Después: " + f[2] + " a " + f[3]] });
    if (R) {
      var de = [4, 2, 3, 1].map(function (k) { return [C.CLASES[k].nombre, n(ha(k), 2)]; }), se = R.sens.map(function (z) { return A.haDe(z.pixeles); }), z = 0, i; for (i = 0; i < R.zona.length; i++) z += R.zona[i]; var sin = 100 * (1 - z / R.m.pixelesZona); t = M.tabla([["Qué pasó"], ["Área (ha)", 1]], de.concat([["Total", n(ha(), 2)]]));
      sec.push({ t: "Antes y después", html: M.figura(imagenes(M.caja(ancho, 420), ["antes", "despues"]), "Color natural. Cada imagen combina las fechas del periodo para quitar las nubes."), txt: [] }, { t: "El cambio", html: M.figura(imagenes(M.caja(ancho, 520), ["cambio"]), "En gris oscuro, sin datos. El fondo atenuado indica que no se detectó cambio.") + "<div class='inf-leyenda'>" + [4, 2, 3, 1].map(function (k) { return "<span><i style='background:" + rgb(k) + "'></i>" + NOM[k] + "</span>"; }).join("") + (R.det.alteradaPx ? "<span><i style='background:" + verde() + "'></i>" + C.ALTERADA.nombre + "</span>" : "") + "</div>" + t.html + "<p>" + rango(se) + "</p>" + (R.det.alteradaPx ? "<p>" + alterada(true) + "</p>" : ""), txt: t.txt.concat(alterada() || [], ["Rango según el corte sin tamaño mínimo: " + area(Math.min(se[0], se[2])) + " a " + area(Math.max(se[0], se[2])) + " ha"]) });
      if (R.loss) { var a0 = +f[1].slice(0, 4), a1 = +f[3].slice(0, 4), h = CS.hansen.comparar(R.det.clase, R.loss, R.zona, a0, a1, R.det.alterada); t = M.tabla([["Comparación con Hansen, " + a0 + " a " + a1], ["Área (ha)", 1]], [["Lo marcan los dos", n(A.haDe(h.ambos))], ["Solo este mapa", n(A.haDe(h.soloMapa))], ["Solo Hansen", n(A.haDe(h.soloHansen))], ["De esas, bajaron y siguen verdes", n(A.haDe(h.hansenAlterada))]]); sec.push({ t: "Otra fuente", html: t.html + "<p class='nota'>Hansen mide pérdida de árboles por año, con imágenes de 30 m. No mide lo mismo.</p>", txt: t.txt }); refs.push("Hansen"); }
      var l = []; ["A", "B"].forEach(function (P) { R.comp[P].detalle.forEach(function (d) { if (d.usada === false || d.resumen.fracUtil < 0.02) return; l.push([P === "A" ? "Antes" : "Después", d.fecha, n(100 * d.resumen.fracUtil, 0) + " %"]); }); }); t = M.tabla([["Periodo"], ["Fecha"], ["Despejado en la zona", 1]], l); sec.push({ t: "Las imágenes", html: t.html, txt: t.txt });
      if (avisoUmbral(R)) rev.push(avisoUmbral(R));
      if (R.referencia) {
        t = A.tablaReferencia(R);
        var nota = A.notaReferencia(R) + " Se comparan los métodos con el mismo tamaño mínimo de parche. La referencia queda fuera del área medida.";
        sec.push({ t: "Referencia estable independiente", html: "<p>" + esc(nota) + "</p>" + t.html, txt: [nota].concat(t.txt) });
        rev.push(A.cautelaReferencia);
      }
      R.avisos.forEach(function (x) { rev.push(x.replace(/<[^>]*>/g, "")); }); if (sin > 0) rev.push("Sin datos en " + area(A.haDe(R.m.pixelesZona - z)) + " ha (" + n(sin, 2) + " %)."); else bien.push("Toda la zona tiene datos en los dos periodos."); if (Math.min(R.comp.A.pasadasUsadas, R.comp.B.pasadasUsadas) < 2) rev.push("Un periodo tiene una sola fecha útil: una bruma puede parecer un cambio.");
      if (Math.abs((Date.parse(f[3]) - Date.parse(f[1])) / 864e5 / 365.25 % 1 - 0.5) < 0.35) rev.push("Los periodos son de épocas distintas del año: parte del cambio puede ser de la estación."); if (otras()) rev.push("El resultado es de las fechas de arriba, no de las que están puestas ahora.");
      sup.push("Se marca posible cambio cuando la diferencia de " + p.indice.toUpperCase() + " es igual o inferior al corte (" + n(R.det.umbral, 3) + ", método " + { robusto: "robusto con k = " + n(p.k, 2), referencia: "referencia estable con k = " + n(p.k, 2), otsu: "de Otsu", fijo: "de valor fijo" }[p.metodo] + ") y antes tenía vegetación (NDVI de " + n(p.vegAntes, 2) + " o más) y después tiene NDVI inferior a " + n(p.vegDespues, 2) + " o agua nueva según MNDWI.", "No se cuentan parches de menos de " + n(p.umcHa, 1) + " ha."); if (R.det.alteradaPx) { sup.push("«Bajó y sigue verde» es vegetación cuya diferencia pasa el corte y cuyo NBR cayó 0,1 o más, pero que después sigue con NDVI de " + n(p.vegDespues, 2) + " o más."); if (p.indice !== "nbr") refs.push("Key"); } if (R.corregidas.length) sup.push(A.notaBrillo(R)); if (R.pend) sup.push("«En ladera» es suelo desnudo con pendiente de " + n(p.pendienteDesl, 0) + "° o más. No prueba que sea un deslizamiento."); else rev.push("No se calculó la pendiente: no se separan los posibles deslizamientos."); refs.push(p.indice === "nbr" ? "Key" : "Rouse", p.metodo === "otsu" ? "Otsu" : (p.metodo === "robusto" || p.metodo === "referencia") ? "Leys" : "Singh", "Main-Knorn");
    } else fal.push("Comparar las imágenes (ficha Las imágenes)." );
    if (s && s.est) rev.push("La revisión con las mismas imágenes no constituye una validación independiente.");
    if (s && s.importada) rev.push("Muestra importada. Comprueba que la selección sea aleatoria por estrato.");
    if (s && s.dudosos) rev.push(s.dudosos + " puntos dudosos excluidos. Pueden sesgar la estimación.");
    if (s && s.est) { t = M.tabla([["El mapa dice"], ["No se perdió", 1], ["Se perdió", 1]], [["Sin cambio", s.est.n[0][0], s.est.n[0][1]], ["Cambio", s.est.n[1][0], s.est.n[1][1]]]); sec.push({ t: "La prueba", html: "<p>Se revisaron " + s.hechos + " de " + s.n + " puntos. El área corregida es de " + area(s.est.r.area[1]) + " ha (credibilidad del 95 % de " + area(s.est.I.area[1][0]) + " a " + area(s.est.I.area[1][1]) + ") y el mapa acierta en el " + n(100 * s.est.r.OA, 0) + " % de la zona.</p>" + t.html, txt: ["Área corregida: " + area(s.est.r.area[1]) + " ha (credibilidad del 95 % de " + area(s.est.I.area[1][0]) + " a " + area(s.est.I.area[1][1]) + ")"].concat(t.txt) }); refs.push("Olofsson", "Brown"); if (s.hechos < s.n) rev.push("Estimación provisional. Faltan " + (s.n - s.hechos) + " puntos de la muestra."); } else if (R) fal.push("La prueba con puntos al azar: sin ella el área no tiene margen de error.");
    if (R) fal.push("Ir al terreno o ver imágenes de más detalle: cada parche es una hipótesis."); if (E.ejZona) refs.push("Villacís"); if (!E.puesto.fechas) sup.push("No cambiaste las fechas: se compara el último año.");
    return { nombre: E.ejZona ? "Yutzupino, Napo" : "Cambios en el terreno", tipo: "Informe de cambios en el terreno", ejemplo: avisoEjemplo(), cifras: cif, secciones: sec, bien: bien, revisar: rev, supuesto: sup, falta: fal, refs: M.referencias(CS.metodologia.html, refs), pie: "Hecho con Cambios en el terreno." + (R ? " Contiene datos modificados de Copernicus Sentinel " + f[0].slice(0, 4) + "–" + f[3].slice(0, 4) + "." : "") };
  }

  ["z-borrar", "i-borrar"].forEach(function (id) {
    document.getElementById(id).addEventListener("click", function () { punto = { lat: null, lon: null, lado: 5 }; }, true);
  });
  M.conComa();
  M.iniciar({
    clave: "cambios-sentinel-v1", color: COLOR, orden: ["zona", "fechas", "imagenes", "cambio", "prueba"], datos: ["zona", "fechas", "imagenes", "prueba"], fichas: F, paneles: ["zona", "fechas", "imagenes", "cambio", "exactitud", "metodologia"], metodo: "metodologia", abrirPanel: A.abrirPanel, antes: { herramienta: "cambio" },
    tuEstudio: "Tu estudio", ejNombre: "Por ejemplo, Minas del Jatunyacu", ejSitio: "Por ejemplo, Napo", pregunta: "¿Qué cambió en este lugar?", sub: "Compara imágenes de satélite de dos épocas y marca posibles pérdidas de vegetación. Cada parche es una hipótesis.", conQue: "Elige una zona.",
    controles: { k: { et: "Qué tan estricto", ayuda: "más alto marca menos", u: "", min: 1, max: 6, base: 3, paso: 0.25, tope: [1, 6], leer: function () { return A.parametros().k; }, poner: function (v) { A.poner("p-k", v); } } },
    acciones: { referencia: function () { A.abrirReferencia(); return false; } },
    hayDatos: hay, ejemplo: { es: ej, abrir: A.ejemplo, get texto() { return avisoEjemplo(); } }, informe: informe
  });
})();
