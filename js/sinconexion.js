/* Guarda la página en el navegador para abrirla sin conexión (ver sw.js). */
"use strict";
if ("serviceWorker" in navigator && (location.protocol === "https:" || /^(localhost|127\.0\.0\.1)$/.test(location.hostname))) {
  window.addEventListener("load", function () { navigator.serviceWorker.register("sw.js").catch(function () { /* sin copia, la página funciona igual */ }); });
}
