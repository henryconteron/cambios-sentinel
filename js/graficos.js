/* Gráficos SVG: histograma de Δ índice con el umbral, y sensibilidad del área al umbral. */
(function (raiz) {
  "use strict";
  var NS = "http://www.w3.org/2000/svg";
  function el(tag, at, padre) { var e = document.createElementNS(NS, tag); for (var k in at) e.setAttribute(k, at[k]); if (padre) padre.appendChild(e); return e; }
  function txt(padre, x, y, s, at) { var t = el("text", Object.assign({ x: x, y: y, class: "etiqueta" }, at || {}), padre); t.textContent = s; return t; }
  function fmt(v, d) { return v.toLocaleString("es-EC", { minimumFractionDigits: d, maximumFractionDigits: d }); }

  /* ordenado: Float64Array ordenado de Δ; marcas: [{x, clase, etiqueta}] */
  function histograma(cont, ordenado, marcas, opciones) {
    opciones = opciones || {};
    cont.innerHTML = "";
    var W = 560, H = 230, m = { i: 52, d: 14, s: 14, b: 40 };
    var svg = el("svg", { viewBox: "0 0 " + W + " " + H, class: "grafico", role: "img", "aria-label": opciones.titulo || "Histograma" }, cont);
    var n = ordenado.length;
    var lo = ordenado[Math.floor(0.002 * (n - 1))], hi = ordenado[Math.floor(0.998 * (n - 1))];
    marcas.forEach(function (mk) { if (mk.x < lo) lo = mk.x; if (mk.x > hi) hi = mk.x; });
    var pad = (hi - lo) * 0.04 || 0.05; lo -= pad; hi += pad;
    var nb = 80, ancho = (hi - lo) / nb, cuentas = new Float64Array(nb);
    for (var i = 0; i < n; i++) { var b = Math.floor((ordenado[i] - lo) / ancho); if (b >= 0 && b < nb) cuentas[b]++; }
    var maxC = 0; for (var j = 0; j < nb; j++) maxC = Math.max(maxC, cuentas[j]);
    var escalaY = opciones.log ? function (c) { return c > 0 ? Math.log10(c) / Math.log10(maxC) : 0; } : function (c) { return c / maxC; };
    var X = function (v) { return m.i + (v - lo) / (hi - lo) * (W - m.i - m.d); };
    var Y = function (f) { return H - m.b - f * (H - m.s - m.b); };
    // ejes
    el("line", { x1: m.i, y1: H - m.b, x2: W - m.d, y2: H - m.b, class: "eje" }, svg);
    var paso = Math.pow(10, Math.floor(Math.log10((hi - lo) / 4)));
    if ((hi - lo) / paso > 8) paso *= 2;
    for (var t = Math.ceil(lo / paso) * paso; t <= hi; t += paso) {
      el("line", { x1: X(t), y1: H - m.b, x2: X(t), y2: H - m.b + 4, class: "eje" }, svg);
      txt(svg, X(t), H - m.b + 16, fmt(t, paso < 0.1 ? 2 : 1), { "text-anchor": "middle" });
    }
    txt(svg, (m.i + W - m.d) / 2, H - 6, opciones.ejeX || "Δ índice", { "text-anchor": "middle" });
    txt(svg, 12, (H - m.b + m.s) / 2, opciones.log ? "píxeles (log)" : "píxeles", { transform: "rotate(-90 12 " + (H - m.b + m.s) / 2 + ")", "text-anchor": "middle" });
    var g = el("g", { class: "barras s-edad" }, svg);
    for (var k = 0; k < nb; k++) {
      if (!cuentas[k]) continue;
      var x0 = X(lo + k * ancho), x1 = X(lo + (k + 1) * ancho), y = Y(escalaY(cuentas[k]));
      el("rect", { x: x0, y: y, width: Math.max(0.5, x1 - x0 - 0.5), height: H - m.b - y, class: lo + (k + 0.5) * ancho <= (opciones.umbral != null ? opciones.umbral : -Infinity) ? "barra-cambio" : "" }, g);
    }
    marcas.forEach(function (mk, idx) {
      el("line", { x1: X(mk.x), y1: m.s, x2: X(mk.x), y2: H - m.b, class: "guia " + (mk.clase || "") }, svg);
      txt(svg, X(mk.x) + 4, m.s + 12 + idx * 13, mk.etiqueta, { class: "etiqueta chica" });
    });
    return svg;
  }

  raiz.CS = raiz.CS || {};
  raiz.CS.graficos = { histograma: histograma, fmt: fmt };
})(typeof self !== "undefined" ? self : this);
