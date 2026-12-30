/* Cambios en el terreno con Sentinel-2: trabajador de servicio para usar la página sin conexión. */
"use strict";
// Las páginas del mismo dominio comparten el almacén de cachés: aquí solo se tocan las que empiezan por PREFIJO.
var PREFIJO = "cambios-sentinel-sw-";
// «node tests/version.cjs --poner» escribe estas líneas. No se editan a mano.
/* lista */
var HUELLA = "c7276f33", VERSION = PREFIJO + "80464cd8", ARCHIVOS = [
  "./",
  "index.html",
  "manifest.webmanifest",
  "css/estilo.css?v=c7276f33",
  "js/app.js?v=c7276f33",
  "js/cambio.js?v=c7276f33",
  "js/dem.js?v=c7276f33",
  "js/exactitud.js?v=c7276f33",
  "js/exportar.js?v=c7276f33",
  "js/fichas.js?v=c7276f33",
  "js/flujo.js?v=c7276f33",
  "js/geo.js?v=c7276f33",
  "js/graficos.js?v=c7276f33",
  "js/hansen.js?v=c7276f33",
  "js/lector.js?v=c7276f33",
  "js/marco.js?v=c7276f33",
  "js/metodologia.js?v=c7276f33",
  "js/precision.js?v=c7276f33",
  "js/procesado.js?v=c7276f33",
  "js/sinconexion.js?v=c7276f33",
  "js/stac.js?v=c7276f33",
  "vendor/geotiff.min.js?v=c7276f33",
  "vendor/proj4.min.js?v=c7276f33",
  "img/icono-192.png",
  "img/icono-512.png",
  "img/icono-lleno-512.png",
  "img/icono.svg",
  "vendor/katex/auto-render.min.js",
  "vendor/katex/fonts/KaTeX_AMS-Regular.woff2",
  "vendor/katex/fonts/KaTeX_Caligraphic-Bold.woff2",
  "vendor/katex/fonts/KaTeX_Caligraphic-Regular.woff2",
  "vendor/katex/fonts/KaTeX_Fraktur-Bold.woff2",
  "vendor/katex/fonts/KaTeX_Fraktur-Regular.woff2",
  "vendor/katex/fonts/KaTeX_Main-Bold.woff2",
  "vendor/katex/fonts/KaTeX_Main-BoldItalic.woff2",
  "vendor/katex/fonts/KaTeX_Main-Italic.woff2",
  "vendor/katex/fonts/KaTeX_Main-Regular.woff2",
  "vendor/katex/fonts/KaTeX_Math-BoldItalic.woff2",
  "vendor/katex/fonts/KaTeX_Math-Italic.woff2",
  "vendor/katex/fonts/KaTeX_SansSerif-Bold.woff2",
  "vendor/katex/fonts/KaTeX_SansSerif-Italic.woff2",
  "vendor/katex/fonts/KaTeX_SansSerif-Regular.woff2",
  "vendor/katex/fonts/KaTeX_Script-Regular.woff2",
  "vendor/katex/fonts/KaTeX_Size1-Regular.woff2",
  "vendor/katex/fonts/KaTeX_Size2-Regular.woff2",
  "vendor/katex/fonts/KaTeX_Size3-Regular.woff2",
  "vendor/katex/fonts/KaTeX_Size4-Regular.woff2",
  "vendor/katex/fonts/KaTeX_Typewriter-Regular.woff2",
  "vendor/katex/katex.min.css",
  "vendor/katex/katex.min.js",
  "vendor/leaflet/images/layers-2x.png",
  "vendor/leaflet/images/layers.png",
  "vendor/leaflet/images/marker-icon-2x.png",
  "vendor/leaflet/images/marker-icon.png",
  "vendor/leaflet/images/marker-shadow.png",
  "vendor/leaflet/leaflet.css",
  "vendor/leaflet/leaflet.js",
  "vendor/letras/fredoka.woff2",
  "vendor/letras/nunito-sans.woff2"
];
/* fin de la lista */

// La copia se guarda entera o no se guarda. Si el servidor todavía entrega la portada anterior, se intenta en otra visita.
self.addEventListener("install", function (e) {
  e.waitUntil(caches.open(VERSION).then(function (c) {
    return c.addAll(ARCHIVOS.map(function (u) { return new Request(u, { cache: "no-cache" }); }))
      .then(function () { return c.match("index.html"); }).then(function (r) { return r.text(); })
      .then(function (t) { if (t.indexOf("?v=" + HUELLA) < 0) throw new Error("La portada es de otra versión."); });
  }).then(function () { return self.skipWaiting(); }, function (error) {
    return caches.delete(VERSION).then(function () { throw error; });
  }));
});
// Se conserva también la copia anterior: una pestaña abierta antes de actualizar todavía puede pedir sus archivos.
self.addEventListener("activate", function (e) {
  e.waitUntil(propias().then(function (ks) {
    return Promise.all(ks.filter(function (k) { return k !== VERSION; }).slice(0, -1).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
function propias() { return caches.keys().then(function (ks) { return ks.filter(function (k) { return k.indexOf(PREFIJO) === 0; }); }); }

function deLaCopia(peticion, opciones) { return caches.open(VERSION).then(function (c) { return c.match(peticion, opciones); }); }
// Un archivo con huella no cambia: se busca igual, letra por letra, en la copia actual y en la anterior.
function conHuella(peticion) {
  return propias().then(function (ks) {
    return ks.reduce(function (antes, k) {
      return antes.then(function (r) { return r || caches.open(k).then(function (c) { return c.match(peticion); }); });
    }, Promise.resolve());
  });
}
// La portada viene de la red. Si no hay conexión, o tarda más de 5 segundos, sale la copia, que es de una sola versión.
function portada(peticion, esLaPagina) {
  var copia = deLaCopia(esLaPagina ? "index.html" : peticion, { ignoreSearch: true });
  return new Promise(function (listo) {
    var espera = setTimeout(function () { copia.then(function (r) { if (r) listo(r); }); }, 5000);
    // Se pregunta siempre al servidor si la portada cambió, en vez de usar la que guardó el navegador.
    fetch(esLaPagina ? new Request(peticion.url, { cache: "no-cache", credentials: "same-origin" }) : peticion).then(function (r) {
      clearTimeout(espera);
      return r.status < 500 ? r : copia.then(function (c) { return c || r; });
    }, function () { clearTimeout(espera); return copia.then(function (c) { return c || Response.error(); }); }).then(listo);
  });
}
self.addEventListener("fetch", function (e) {
  var q = e.request, base = self.registration.scope;
  if (q.method !== "GET" || q.url.indexOf(base) !== 0) return;
  var ruta = q.url.slice(base.length).split("#")[0], nombre = ruta.split("?")[0];
  if (q.mode === "navigate") e.respondWith(portada(q, nombre === "" || nombre === "index.html"));
  else if (/\.(js|css)\?v=/.test(ruta)) e.respondWith(conHuella(q).then(function (r) { return r || fetch(q); }));
  else if (nombre.indexOf("vendor/") === 0) e.respondWith(deLaCopia(q).then(function (r) { return r || fetch(q); }));
  else e.respondWith(fetch(new Request(q, { cache: "no-cache" })).then(function (r) {
    return r.status < 500 ? r : deLaCopia(q, { ignoreSearch: true }).then(function (c) { return c || r; });
  }, function () { return deLaCopia(q, { ignoreSearch: true }).then(function (c) { return c || Response.error(); }); }));
});
