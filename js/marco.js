/* Inicio, fichas e informe. Es la misma pieza en varias herramientas: aquí no hay nada del tema, solo cómo se
   pregunta, se responde y se arma el informe. Las preguntas, los dibujos y los textos están en js/fichas.js. */
(function (root) {
  "use strict";
  var C = null, abierta = null, vista = "inicio", papel = 0, cuadro = 0, espera = null, listo = false, guardar = true, coma = false;
  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s === null || s === undefined ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function unir(l) { return l.length > 1 ? l.slice(0, -1).join(", ") + (/^h?i[^aeo]/i.test(l[l.length - 1]) ? " e " : " y ") + l[l.length - 1] : l.join(""); }
  function plural(n, uno, varios) { varios = varios || uno + "s"; return n + " " + (n === 1 ? uno : varios); }
  function leer(t) { var s = String(t).trim().replace("−", "-").replace(",", "."); return /^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(s) && isFinite(+s) ? +s : NaN; }
  // Número corto: n cifras significativas, sin notación científica en lo cotidiano.
  function sig(x, n) {
    if (x === null || x === undefined || !isFinite(x)) return "—"; if (x === 0) return "0";
    n = n || 3; var a = Math.abs(x), e = Math.floor(Math.log10(a)), t;
    if (e < -4 || e > 7) { t = (x / Math.pow(10, e)).toFixed(1).replace(/\.0$/, ""); return (coma ? t.replace(".", ",") : t) + "×10" + String(e).replace("-", "⁻").replace(/\d/g, function (d) { return "⁰¹²³⁴⁵⁶⁷⁸⁹"[d]; }); }
    t = e >= n ? String(Math.round(x)) : x.toFixed(Math.max(0, n - 1 - e)); if (t.indexOf(".") >= 0) t = t.replace(/\.?0+$/, "");
    if (coma) t = t.replace(".", ",");
    return t.replace(/\B(?=(\d{3})+$)/g, /^-?\d{5,}$/.test(t) ? "\u202f" : "");
  }

  // ---------------------------------------------------------------- piezas para las preguntas
  function chip(acc, val, texto, activa, extra) { return "<button type='button' data-acc='" + acc + "' data-val='" + esc(val) + "' aria-pressed='" + (activa ? "true" : "false") + "'" + (extra || "") + ">" + texto + "</button>"; }
  function chips(acc, lista, activo, titulo) { return (titulo ? "<div><p class='f-et'>" + titulo + "</p>" : "") + "<div class='f-chips' role='group' aria-label='" + esc(titulo || acc) + "'>" + lista.map(function (z) { return chip(acc, z[0], z[1], String(z[0]) === String(activo)); }).join("") + "</div>" + (titulo ? "</div>" : ""); }
  function opciones(acc, lista, activo, titulo) { return "<div class='f-opciones' role='group' aria-label='" + esc(titulo || acc) + "'>" + lista.map(function (z) { return chip(acc, z[0], z[1] + (z[2] ? "<small>" + z[2] + "</small>" : ""), String(z[0]) === String(activo)); }).join("") + "</div>"; }
  function filas(acc, lista, activo) { return "<div class='f-lista'>" + lista.map(function (z) { return chip(acc, z[0], "<b>" + z[1] + "</b><span>" + (z[2] || "") + "</span>", String(z[0]) === String(activo)); }).join("") + "</div>"; }
  function accion(acc, texto, val) { return "<button type='button' class='f-hacer' data-acc='" + acc + "' data-val='" + esc(val === undefined ? "" : val) + "'>" + texto + "</button>"; }
  function campo(acc, et, valor, u, op) { op = op || {}; return "<label class='f-campo'>" + et + "<span class='f-num chico'><input data-campo='" + acc + "' inputmode='" + (op.texto ? "text" : "decimal") + "' autocomplete='off' value='" + esc(valor === null || valor === undefined || (typeof valor === "number" && !isFinite(valor)) ? "" : valor) + "' size='" + (op.ancho || 5) + "' placeholder='" + esc(op.ej || "") + "'>" + (u ? "<span class='f-u" + (u === "°" ? " grado" : "") + "'>" + u + "</span>" : "") + "</span></label>"; }
  function texto(acc, et, valor, ej) { return "<label class='f-campo'>" + et + "<input class='f-texto' data-campo='" + acc + "' autocomplete='off' value='" + esc(valor) + "' placeholder='" + esc(ej || "") + "'></label>"; }
  function lista(acc, et, ops, activo) { return "<label class='f-campo'>" + et + "<select data-campo='" + acc + "'>" + ops.map(function (z) { return "<option value='" + esc(z[0]) + "'" + (String(z[0]) === String(activo) ? " selected" : "") + ">" + esc(z[1]) + "</option>"; }).join("") + "</select></label>"; }
  function pega(acc, valor, ej, filasN, et) { return "<textarea class='f-pega' data-pega='" + acc + "' rows='" + (filasN || 5) + "' spellcheck='false' aria-label='" + esc(et || "Datos") + "' placeholder='" + esc(ej || "").replace(/\n/g, "&#10;") + "'>" + esc(valor) + "</textarea>"; }
  function archivo(id, t) { return "<button type='button' data-archivo='" + id + "'>" + (t || "Abrir un archivo") + "</button>"; }
  // Campo de archivo oculto para una ficha: M.archivo(id) lo abre y aquí llega el texto.
  function alArchivo(id, tipos, fn) {
    document.body.insertAdjacentHTML("beforeend", "<input type='file' id='" + id + "' accept='" + tipos + "' hidden>");
    $(id).addEventListener("change", function () { var a = this.files[0], yo = this; if (!a) return; var l = new FileReader(); l.onload = function () { fn(String(l.result), a.name); yo.value = ""; armar(); }; l.readAsText(a); });
  }
  function dos() { return "<div class='f-dos'>" + Array.prototype.join.call(arguments, "") + "</div>"; }
  function pista(t) { return "<p class='f-pista'>" + t + "</p>"; }
  function et(t) { return "<p class='f-et'>" + t + "</p>"; }
  function pieza(k) { var e = C.fichas[k].estado(); return "<button type='button' class='f-pieza' data-paso='" + k + "' style='--t2:" + C.color[k] + "'><span>" + C.fichas[k].nombre + "</span><b" + (e.hay ? "" : " class='falta'") + ">" + esc(e.hay ? e.texto : e.falta || "Elegir") + "</b></button>"; }
  function piezas(l) { return "<div class='f-piezas'>" + l.map(pieza).join("") + "</div>"; }
  function pestanas(acc, l, activo, mas, quitar) {
    return "<div class='f-tabs' role='group' aria-label='Elegir cuál'>" + l.map(function (t, i) { return chip(acc, i, esc(t), i === activo); }).join("") + (mas ? "<button type='button' class='mas' data-acc='" + mas[0] + "'>" + mas[1] + "</button>" : "") + (quitar ? "<button type='button' class='quita' data-acc='" + quitar[0] + "'>" + quitar[1] + "</button>" : "") + "</div>";
  }

  // Número grande con deslizador. log: el recorrido es por factores.
  function aPos(c, x) { x = Math.max(c.min, Math.min(c.max, x)); return 1000 * (c.log ? Math.log(x / c.min) / Math.log(c.max / c.min) : (x - c.min) / (c.max - c.min)); }
  function dePos(c, p) {
    var x = c.log ? c.min * Math.pow(c.max / c.min, p / 1000) : c.min + (c.max - c.min) * p / 1000;
    if (c.paso) return +(Math.round(x / c.paso) * c.paso).toFixed(6);
    if (c.log) return +x.toPrecision(2); return +x.toFixed(c.dec || 0);
  }
  function num(c, x) { return x === null || x === undefined || !isFinite(x) ? "" : c.fmt ? c.fmt(x) : String(+(+x).toPrecision(6)).replace(".", coma ? "," : "."); }
  function control(k) {
    var c = C.controles[k], x = c.leer(), hay = x !== null && x !== undefined && isFinite(x), pos = aPos(c, hay ? x : c.base), t = num(c, x);
    return "<div class='f-control" + (hay ? "" : " sin") + "' data-control='" + k + "'><div class='f-linea'><label for='c-" + k + "'>" + c.et + (c.ayuda ? "<small>" + c.ayuda + "</small>" : "") + "</label><span class='f-num'><input id='c-" + k + "' inputmode='decimal' autocomplete='off' value='" + t + "' placeholder='?' size='4'>" + (c.u ? "<span class='f-u" + (c.u === "°" ? " grado" : "") + "'>" + c.u + "</span>" : "") + "</span></div>" +
      "<input type='range' min='0' max='1000' step='any' value='" + pos.toFixed(1) + "' style='--p:" + (pos / 1000).toFixed(3) + "' aria-label='" + esc(c.et) + "' aria-valuetext='" + (hay ? t + " " + (c.u || "") : "sin poner") + "'></div>";
  }

  // ---------------------------------------------------------------- vistas y dirección
  function aviso(t) { var a = $("m-aviso"); a.textContent = t; a.hidden = !t; clearTimeout(a._t); if (t) a._t = setTimeout(function () { a.hidden = true; }, 4500); }
  function irA(cual, ancla, sinPaso) {
    var igual = vista === cual && cual !== "ficha"; vista = cual; document.body.dataset.vista = cual;
    if (!sinPaso) { if (igual || location.hash === "#" + ancla) history.replaceState(history.state, "", "#" + ancla); else history.pushState(history.state, "", "#" + ancla); window.scrollTo(0, 0); }
    if (cual === "inicio") inicio();
  }
  function esPanel(id) { return C.paneles.indexOf(id) >= 0; }
  // Lo llama la herramienta cuando la persona abre una sección completa.
  function detalle(id, sinPaso) {
    irA("detalle", id, sinPaso);
    var b = document.querySelector(".pestanas [data-panel='" + id + "']"); if (b) { var c = b.parentElement; c.scrollLeft = b.offsetLeft - (c.clientWidth - b.offsetWidth) / 2; }
    avisoEjemplo();
  }
  function ruta() {
    var h = ""; try { h = decodeURIComponent(location.hash.slice(1)).split("?")[0]; } catch (err) { aviso("El enlace está dañado."); }
    if (C.antes && Object.hasOwn(C.antes, h)) h = C.antes[h];
    if (h.indexOf("ficha-") === 0 && Object.hasOwn(C.fichas, h.slice(6))) abrir(h.slice(6), true);
    else if (h === "informe") informe(true);
    else if (esPanel(h)) C.abrirPanel(h, true);
    else irA("inicio", "inicio", true);
  }
  function avisoEjemplo() { var a = $("m-ejemplo"), t = C.ejemplo && C.ejemplo.es() ? C.ejemplo.texto || "Son datos de ejemplo, no medidas reales." : ""; a.hidden = !t || vista !== "detalle"; a.textContent = t; }

  // ---------------------------------------------------------------- inicio
  function inicio() {
    if (!listo) return;
    $("m-fichas").innerHTML = C.orden.map(function (k) {
      var x = C.fichas[k], e = x.estado(), a; try { a = x.arte({ w: 380, h: 200, letra: 15, sinTexto: true }); } catch (err) { a = "<svg viewBox='0 0 380 200'></svg>"; setTimeout(function () { throw err; }); }
      return "<button type='button' class='ficha" + (e.hay ? " lista" : e.parcial ? " parcial" : "") + "' data-ficha='" + k + "' style='--tono:" + C.color[k] + "'><span class='ficha-nombre'>" + x.nombre + "</span><span class='ficha-da'>" + (e.hay || e.parcial ? esc(e.texto) : x.da) + "</span>" + a.replace(/<svg /, "<svg preserveAspectRatio='xMidYMid slice' aria-hidden='true' ").replace(/ role='img'/, "").replace(/ aria-label='[^']*'/, "") + "</button>";
    }).join("");
    // El dibujo se rehace con la forma real de cada tarjeta, para que no se corte.
    $("m-fichas").querySelectorAll(".ficha").forEach(function (b) {
      var s = b.querySelector("svg"), r = s.clientWidth / Math.max(1, s.clientHeight); if (r > 1.7 && r < 2.1) return;
      var t = document.createElement("template"); try { t.innerHTML = C.fichas[b.dataset.ficha].arte({ w: Math.max(230, Math.min(820, 200 * r)), h: 200, letra: 15, sinTexto: true }); } catch (err) { return; }
      var g = t.content.querySelector("svg"); g.setAttribute("preserveAspectRatio", "xMidYMid slice"); g.setAttribute("aria-hidden", "true"); g.removeAttribute("role"); g.removeAttribute("aria-label"); s.replaceWith(g);
    });
    var n = C.datos.filter(function (k) { return C.fichas[k].estado().hay; }).length, b = $("m-pie-informe"), con = C.hayDatos();
    b.classList.toggle("con", con);
    b.innerHTML = con ? "<p>" + (C.datos.length > 1 ? "<b>" + n + " de " + C.datos.length + "</b> con datos" : "<b>" + esc(C.fichas[C.datos[0]].estado().texto) + "</b>") + "</p><button type='button' class='boton claro' data-hacer='informe'>Ver el informe</button>" : "<p>Tu informe se arma con lo que pongas.</p>";
  }
  function estudio() { var o = {}; C.estudio.forEach(function (z) { o[z[0]] = $("e-" + z[0]).value.trim(); }); return o; }
  function guardarEstudio() { if (!guardar) return; try { var o = estudio(); if (Object.keys(o).some(function (k) { return o[k]; })) localStorage.setItem(C.clave + "-estudio", JSON.stringify(o)); else localStorage.removeItem(C.clave + "-estudio"); } catch (e) { /* sin almacenamiento */ } }
  function borrar() { C.estudio.forEach(function (z) { $("e-" + z[0]).value = ""; }); if (guardar) try { localStorage.removeItem(C.clave + "-estudio"); } catch (e) { /* sin almacenamiento */ } if (vista !== "detalle") irA("inicio", "inicio"); refrescar(); }

  // ---------------------------------------------------------------- ficha abierta
  function abrir(k, sinPaso) {
    if (k === "informe") return informe(sinPaso);
    abierta = k; var x = C.fichas[k]; if (x.alAbrir) x.alAbrir();
    irA("ficha", "ficha-" + k, sinPaso); armar();
    if (!sinPaso) { var h = $("m-ficha").querySelector("h2"); if (h) h.focus({ preventScroll: true }); }
  }
  function armar() {
    if (!abierta || vista !== "ficha") return;
    var x = C.fichas[abierta], i = C.orden.indexOf(abierta), va = x.va || (i < C.orden.length - 1 ? C.orden[i + 1] : "informe");
    $("m-ficha").innerHTML = "<nav class='f-ruta' aria-label='Fichas' style='--n:" + C.orden.length + "'>" + C.orden.map(function (o) { return "<button type='button' data-paso='" + o + "' style='--tono:" + C.color[o] + "'" + (o === abierta ? " aria-current='step'" : "") + " title='" + C.fichas[o].nombre + "'></button>"; }).join("") + "</nav>" +
      "<div class='f-caja' style='--tono:" + C.color[abierta] + "'><div class='f-datos'><h2 tabindex='-1'>" + x.pregunta() + "</h2>" + x.datos() + "</div><div class='f-corte" + (x.toque ? " se-toca" : "") + "'></div><div class='f-res' aria-live='polite'></div>" +
      "<div class='f-mas'><button type='button' class='boton claro' data-paso='" + va + "'>" + (va === "informe" ? "Ver el informe" : "Siguiente: " + C.fichas[va].nombre.charAt(0).toLowerCase() + C.fichas[va].nombre.slice(1)) + "</button><button type='button' class='boton contorno' data-detalle>Más detalle</button></div></div>";
    pintar();
  }
  function lineas(l) { return "<ul class='f-filas'>" + l.map(function (z) { return "<li><span>" + z[0] + "</span><b>" + z[1] + (z[2] ? "<small> " + z[2] + "</small>" : "") + "</b></li>"; }).join("") + "</ul>"; }
  /* resultado(): { tit, valor, u, clase } o { tit, vacio } o { tit, filas }, y además nota, aviso (texto) y avisoHtml. tit, valor y filas son HTML ya escapado. */
  function pintar() {
    if (!abierta || vista !== "ficha") return;
    var x = C.fichas[abierta], r = x.resultado(), v = $("m-ficha"), largo = String(r.valor).replace(/<[^>]*>|&[a-z]+;/g, "x").length;
    v.querySelector(".f-res").innerHTML = "<p class='f-tit'>" + r.tit + "</p>" + (r.vacio ? "<p class='f-valor vacio'>" + esc(r.vacio) + "</p>" : r.valor !== undefined ? "<p class='f-valor " + (r.clase !== undefined ? r.clase : largo > 11 ? "nombre" : largo > 6 ? "largo" : "") + "'>" + r.valor + (r.u ? "<small" + (r.u === "°" ? " class='grado'" : "") + ">" + (r.u === "°" ? "°" : " " + r.u) + "</small>" : "") + "</p>" : "") + (r.filas && !r.vacio ? lineas(r.filas) : "") +
      (r.nota ? "<p class='f-nota'>" + esc(r.nota) + "</p>" : "") + (r.aviso ? "<p class='f-aviso'>" + esc(r.aviso) + "</p>" : "") + (r.avisoHtml ? "<p class='f-aviso'>" + r.avisoHtml + "</p>" : "");
    // Después del resultado, porque su alto define el espacio que le queda al dibujo.
    var caja = v.querySelector(".f-corte"), alto = caja.clientHeight || 330, W = Math.max(300, Math.min(1500, 330 * (caja.clientWidth || 480) / alto)), u = (alto < 250 ? 13.5 : 17) * 330 / alto, ej = x.ejemplo && x.ejemplo();
    caja.innerHTML = x.escena({ w: W, h: 330, letra: u }) + (ej ? "<span class='f-ej" + (x.ejArriba ? " arriba" + (x.ejArriba === "der" ? " der" : "") : "") + "'>" + (ej === true ? "Ejemplo" : ej) + "</span>" : "");
    v.querySelectorAll(".f-ruta [data-paso]").forEach(function (b) { var hay = C.fichas[b.dataset.paso].estado().hay; b.classList.toggle("lista", hay); b.setAttribute("aria-label", C.fichas[b.dataset.paso].nombre + (hay ? ", con datos" : "")); });
  }
  // La herramienta avisa que terminó de calcular. Si la persona está escribiendo, no se rehace el campo.
  function refrescar() {
    if (!listo) return;
    if (vista === "inicio") inicio(); else if (vista === "informe") pintarInforme(); else if (vista === "detalle") avisoEjemplo();
    else { if (C.fichas[abierta].alAbrir) C.fichas[abierta].alAbrir(); var a = document.activeElement; if (a && $("m-ficha").contains(a) && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) pintar(); else armar(); }
  }
  function hacer(nombre, val, el) {
    var f = C.fichas[abierta], g = (f.acciones && f.acciones[nombre]) || (C.acciones && C.acciones[nombre]); if (!g) throw new Error("Sin acción " + nombre);
    var r = g(val, el); if (typeof r === "string") aviso(r); return r;
  }
  function escuchar(v) {
    v.addEventListener("input", function (ev) {
      var t = ev.target, c = t.closest("[data-control]");
      if (t.type === "range" && c) {
        var z = C.controles[c.dataset.control], x = dePos(z, +t.value), o = c.querySelector(".f-num input"); t.style.setProperty("--p", (t.value / 1000).toFixed(3)); o.value = num(z, x); t.setAttribute("aria-valuetext", o.value + " " + (z.u || "")); c.classList.remove("sin");
        if (!cuadro) cuadro = requestAnimationFrame(function () { cuadro = 0; z.poner(dePos(z, +t.value)); pintar(); });
      } else if (t.dataset.pega) { clearTimeout(espera); espera = setTimeout(function () { hacer(t.dataset.pega, t.value, t); pintar(); }, 350); }
      else if (t.dataset.busca) { hacer(t.dataset.busca, t.value, t); }
    });
    v.addEventListener("change", function (ev) {
      var t = ev.target, c = t.closest("[data-control]");
      if (t.type === "range" && c) { var y = C.controles[c.dataset.control]; y.poner(dePos(y, +t.value)); return armar(); }
      if (c) {
        var z = C.controles[c.dataset.control], x = z.lee ? z.lee(t.value) : leer(t.value), li = z.tope || [z.min, z.max];
        if (!(x >= li[0] && x <= li[1])) { aviso("Escribe un número entre " + num(z, li[0]) + " y " + num(z, li[1]) + (z.u ? (z.u === "°" ? "°" : " " + z.u) : "") + "."); return armar(); }
        z.poner(x); return armar();
      }
      if (t.dataset.campo) { hacer(t.dataset.campo, t.value, t); armar(); }
      else if (t.dataset.pega) { clearTimeout(espera); hacer(t.dataset.pega, t.value, t); pintar(); }
    });
    v.addEventListener("keydown", function (ev) { if (ev.key === "Enter" && ev.target.tagName === "INPUT" && ev.target.type !== "range") ev.target.blur(); });
    v.addEventListener("click", function (ev) {
      var b = ev.target.closest("button"), s = ev.target.closest(".f-corte svg");
      if (s && C.fichas[abierta].toque) { var r = s.getBoundingClientRect(), vb = s.viewBox.baseVal, k = Math.min(r.width / vb.width, r.height / vb.height); if (C.fichas[abierta].toque((ev.clientX - r.left - (r.width - vb.width * k) / 2) / k, (ev.clientY - r.top - (r.height - vb.height * k) / 2) / k, vb.width, vb.height) !== false) armar(); return; }
      if (!b) return; var d = b.dataset;
      if (d.paso) abrir(d.paso); else if ("detalle" in d) C.abrirPanel(C.fichas[abierta].panel); else if (d.archivo) $(d.archivo).click();
      else if (d.acc) { if (hacer(d.acc, d.val, b) !== false && !document.body.classList.contains("m-fuera")) armar(); }
    });
  }

  // ---------------------------------------------------------------- informe
  /* C.informe() devuelve { nombre, tipo, ejemplo, cifras: [[ficha, etiqueta, valor, unidad]], secciones: [{ t, html, txt: [líneas] }], bien, revisar, supuesto, falta, refs, pie, despues(ancho) } */
  function cabecera() { var o = estudio(), l = C.estudio.filter(function (z) { return z[0] !== "nombre" && z[0] !== "notas" && o[z[0]]; }).map(function (z) { return [z[1], z[3] === "date" ? new Date(o[z[0]] + "T12:00").toLocaleDateString("es", { year: "numeric", month: "long", day: "numeric" }) : o[z[0]]]; }); return l.concat([["Fecha del informe", new Date().toLocaleDateString("es", { year: "numeric", month: "long", day: "numeric" })]]); }
  function sec(t, h) { return h ? "<section><h3>" + t + "</h3>" + h + "</section>" : ""; }
  function ul(l, c) { return l && l.length ? "<ul" + (c ? " class='" + c + "'" : "") + ">" + l.map(function (t) { return "<li>" + esc(t) + "</li>"; }).join("") + "</ul>" : ""; }
  function lista2(x) { return !x ? [] : Array.isArray(x) ? x : [x]; }
  function titulo() { return "Informe " + (estudio().nombre || (C.hayDatos() ? C.informe(720).nombre : "")); }
  function pintarInforme() {
    var h = $("m-hoja"), hay = C.hayDatos(), o = estudio(); ["m-pdf", "m-copiar"].forEach(function (id) { $(id).disabled = !hay; });
    if (!hay) { h.innerHTML = "<h2 class='inf-tit'>" + esc(o.nombre || "Tu informe") + "</h2><p>Todavía no hay datos. " + (C.conQue || "Con uno solo ya sale el informe.") + "</p><p><button type='button' class='boton' data-hacer='inicio'>Elegir qué tengo</button></p>"; return false; }
    var ancho = papel || Math.max(280, Math.min(860, (h.clientWidth || 740) - 40)), r = C.informe(ancho);
    h.innerHTML = "<header><p class='inf-sub'>" + esc(r.tipo) + "</p><h2 class='inf-tit'>" + esc(o.nombre || r.nombre) + "</h2><dl class='inf-datos'>" + cabecera().map(function (z) { return "<div><dt>" + esc(z[0]) + "</dt><dd>" + esc(z[1]) + "</dd></div>"; }).join("") + "</dl></header>" +
      (r.ejemplo ? "<p class='aviso'>" + esc(r.ejemplo) + "</p>" : "") +
      (r.cifras && r.cifras.length ? "<div class='inf-cifras'>" + r.cifras.map(function (z) { return "<div style='--tono:" + C.color[z[0]] + "'><span>" + esc(z[1]) + "</span><b" + (String(z[2]).length > 7 ? " class='largo'" : "") + ">" + esc(z[2]) + (z[3] ? "<small> " + esc(z[3]) + "</small>" : "") + "</b></div>"; }).join("") + "</div>" : "") +
      r.secciones.filter(Boolean).map(function (s) { return sec(s.t, s.html); }).join("") +
      sec("¿Cuadran los datos?", lista2(r.bien).map(function (t) { return "<p class='inf-bien'>" + esc(t) + "</p>"; }).join("") + lista2(r.revisar).map(function (t) { return "<p class='aviso'>" + esc(t) + "</p>"; }).join("")) +
      sec("Notas", o.notas ? "<p class='inf-notas'>" + esc(o.notas) + "</p>" : "") + sec("Qué se supuso", ul(r.supuesto)) + sec("Qué falta", ul(r.falta)) + sec("Referencias", ul(r.refs, "referencias")) + "<p class='inf-pie'>" + esc(r.pie) + "</p>";
    if (r.despues) r.despues(papel || 0);
    return true;
  }
  function comoTexto() {
    var r = C.informe(720), o = estudio(), l = [titulo()].concat(cabecera().map(function (z) { return z[0] + ": " + z[1]; })); if (r.ejemplo) l.push(r.ejemplo);
    l.push(""); (r.cifras || []).forEach(function (z) { l.push(z[1] + ": " + z[2] + (z[3] ? " " + z[3] : "")); });
    r.secciones.filter(function (s) { return s && s.html && s.txt && s.txt.length; }).forEach(function (s) { l = l.concat(["", s.t.toUpperCase()], s.txt); });
    [["¿CUADRAN LOS DATOS?", lista2(r.bien).concat(lista2(r.revisar))], ["NOTAS", lista2(o.notas)], ["QUÉ SE SUPUSO", r.supuesto], ["QUÉ FALTA", r.falta], ["REFERENCIAS", r.refs]].forEach(function (s) { if (s[1] && s[1].length) l = l.concat(["", s[0]], s[1].map(function (t) { return "- " + t; })); });
    return l.concat(["", r.pie]).join("\n");
  }
  function informe(sinPaso) { irA("informe", "informe", sinPaso); pintarInforme(); }
  function imprimir() { if (!C.hayDatos()) return aviso("Todavía no hay datos para el informe."); if (vista !== "informe") informe(); window.print(); }
  // Tabla con sus líneas de texto. cab: [[título, "num"?]]
  function tabla(cab, filasT, et) {
    return { html: "<div class='tabla' tabindex='0' role='region' aria-label='" + esc(et || "Tabla, se desliza de lado") + "'><table><thead><tr>" + cab.map(function (c) { return "<th" + (c[1] ? " class='num'" : "") + ">" + esc(c[0]) + "</th>"; }).join("") + "</tr></thead><tbody>" + filasT.map(function (f) { return "<tr>" + f.map(function (x, i) { return "<td" + (cab[i][1] ? " class='num'" : "") + ">" + esc(x) + "</td>"; }).join("") + "</tr>"; }).join("") + "</tbody></table></div>",
      txt: filasT.map(function (f) { return f.map(function (x, i) { return cab[i][0] + ": " + x; }).join("; "); }) };
  }
  function datosDl(l) { return { html: "<dl class='inf-med'>" + l.map(function (z) { return "<div><dt>" + esc(z[0]) + "</dt><dd>" + esc(z[1]) + "</dd></div>"; }).join("") + "</dl>", txt: l.map(function (z) { return z[0] + ": " + z[1]; }) }; }
  // Medidas de un dibujo del informe: en una hoja angosta el texto crece y el dibujo se hace más alto.
  function caja(ancho, alto) { var u = 14.5 * 900 / ancho; return { w: 900, h: Math.max(alto, Math.min(900, u * alto / 21)), letra: u }; }
  function figura(s, nota) { return "<div class='inf-figura'>" + s + "</div>" + (nota ? "<p class='nota'>" + esc(nota) + "</p>" : ""); }
  // Referencias tomadas del texto de «Cómo se calcula», para no escribirlas dos veces.
  function referencias(html, claves) {
    var t = document.createElement("template"); t.innerHTML = html;
    var l = Array.from(t.content.querySelectorAll(".referencias li, ol:last-of-type li")).map(function (e) { return e.textContent.replace(/\s+/g, " ").trim(); });
    return l.filter(function (r, i) { return l.indexOf(r) === i && claves.some(function (k) { return r.indexOf(k) === 0; }); });
  }

  // ---------------------------------------------------------------- arranque
  function iniciar(c) {
    C = c; C.estudio = [["nombre", "Nombre", c.ejNombre || ""], ["sitio", "Sitio", c.ejSitio || ""], ["autor", "Quién lo hizo", ""], ["fecha", "Fecha", "", "date"], ["notas", "Notas", ""]];
    var cab = document.querySelector(".cab-fila"), men = cab.querySelector(".menu-informe"), main = document.querySelector("main");
    cab.insertAdjacentHTML("afterbegin", "<button type='button' class='boton volver' data-hacer='inicio'>Inicio</button>");
    (men || cab).insertAdjacentHTML(men ? "beforebegin" : "beforeend", "<button type='button' class='boton' id='v-informe' data-hacer='informe'>Informe</button>");
    if (men) men.querySelector(".menu").insertAdjacentHTML("afterbegin", "<button type='button' data-hacer='pdf'>Informe en PDF</button>");
    var e = C.estudio;
    function inp(z) { return "<label>" + z[1] + "<input type='" + (z[3] || "text") + "' id='e-" + z[0] + "' maxlength='120' autocomplete='off' placeholder='" + esc(z[2]) + "'></label>"; }
    main.insertAdjacentHTML("afterbegin", "<p id='m-aviso' class='nota-estado' role='status' hidden></p><section class='vista-inicio' aria-label='Inicio'><div class='estudio' id='m-estudio'><div class='est-tit'><h2>" + c.tuEstudio + "</h2><p>Opcional. Sale en el informe.</p></div>" + inp(e[0]) + inp(e[1]) + "<details><summary>Más datos</summary><div class='est-mas'>" + inp(e[2]) + inp(e[3]) + "<label class='est-notas'>Notas<textarea id='e-notas' rows='3' maxlength='1200'></textarea></label></div></details></div>" +
      "<h2 class='ini-tit'>" + c.pregunta + "</h2><p class='ini-sub'>" + c.sub + "</p><div class='fichas' id='m-fichas' data-n='" + c.orden.length + "'></div><div class='ini-informe' id='m-pie-informe'></div><div class='ini-pie'>" + (c.ejemplo ? "<button type='button' class='boton suave' data-hacer='ejemplo'>Abrir un ejemplo</button>" : "") + "<button type='button' class='boton suave' data-hacer='completo'>Secciones completas</button>" + (c.metodo ? "<button type='button' class='boton suave' data-hacer='metodo'>Cómo se calcula</button>" : "") + "</div></section>" +
      "<section class='vista-ficha' id='m-ficha' aria-label='Ficha'></section><section class='vista-informe' aria-label='Informe'><div class='inf-barra'><button type='button' class='boton' id='m-pdf' data-hacer='pdf'>Guardar en PDF</button><button type='button' class='boton suave' id='m-copiar' data-hacer='copiar'>Copiar texto</button></div><article class='hoja' id='m-hoja'></article></section><p id='m-ejemplo' class='aviso' hidden></p>");
    // Cada sección completa lleva arriba el color y el nombre de su ficha, y el botón para regresar.
    C.orden.forEach(function (k) { var p = $(C.fichas[k].panel); if (!p || p.querySelector(".banda-m")) return; p.style.setProperty("--tono", C.color[k]); p.insertAdjacentHTML("afterbegin", "<div class='banda banda-m'><div><p class='banda-nombre'>" + C.fichas[k].nombre + "</p><p>" + (C.fichas[k].banda || "") + "</p></div><button type='button' class='boton' data-menos='" + k + "'>Menos detalle</button></div>"); });
    document.querySelectorAll(".pestanas [data-panel]").forEach(function (b) { var k = C.orden.filter(function (o) { return C.fichas[o].panel === b.dataset.panel; })[0]; b.style.setProperty("--t", k ? C.color[k] : "var(--panel)"); if (!k) b.style.setProperty("--tt", "var(--texto)"); });
    if (guardar) try { var g = JSON.parse(localStorage.getItem(C.clave + "-estudio") || "null"); if (g) C.estudio.forEach(function (z) { if (typeof g[z[0]] === "string") $("e-" + z[0]).value = g[z[0]]; }); } catch (err) { /* sin almacenamiento */ }
    $("m-estudio").addEventListener("input", guardarEstudio);
    $("m-fichas").addEventListener("click", function (ev) { var b = ev.target.closest("[data-ficha]"); if (b) abrir(b.dataset.ficha); });
    escuchar($("m-ficha"));
    document.addEventListener("click", function (ev) {
      var b = ev.target.closest("[data-hacer],[data-menos]"); if (!b) return; if (b.dataset.menos) return abrir(b.dataset.menos);
      var h = b.dataset.hacer;
      if (h === "inicio") irA("inicio", "inicio"); else if (h === "informe") informe(); else if (h === "pdf") imprimir(); else if (h === "completo") C.abrirPanel(C.paneles[0]); else if (h === "metodo") C.abrirPanel(C.metodo);
      else if (h === "ejemplo") { C.ejemplo.abrir(); irA("inicio", "inicio"); }
      else if (h === "copiar") { var t = comoTexto(); (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(function () { aviso("Informe copiado."); }, function () { window.prompt("Copia el informe:", t); }); }
    });
    var w = window.innerWidth, hh = window.innerHeight;
    window.addEventListener("resize", function () { var ancho = window.innerWidth !== w; if (!ancho && Math.abs(window.innerHeight - hh) < 120) return; w = window.innerWidth; hh = window.innerHeight; if (vista === "ficha") pintar(); else if (vista === "inicio" && ancho) inicio(); else if (vista === "informe" && ancho) pintarInforme(); });
    window.addEventListener("popstate", ruta);
    // Cualquier impresión sale como informe, con los dibujos al ancho de la hoja.
    var antes = null;
    window.addEventListener("beforeprint", function () { if (antes !== null) return; papel = 720; var ok = pintarInforme(); papel = 0; if (!ok) return; antes = document.title; document.title = titulo(); document.body.classList.add("imprime"); });
    window.addEventListener("afterprint", function () { if (antes === null) return; document.title = antes; antes = null; document.body.classList.remove("imprime"); if (vista === "informe") pintarInforme(); });
    // Lo que se desliza de lado también se puede recorrer con el teclado.
    var pend = 0; new MutationObserver(function () { if (!pend) pend = setTimeout(function () { pend = 0; document.querySelectorAll(".panel.activo .tabla, .panel.activo .ecuacion, .panel.activo .katex-display, .panel.activo .grafico-cont, .hoja .grafico-cont, .panel.activo .desliza").forEach(function (e) { if (e.scrollWidth > e.clientWidth + 1 && !e.hasAttribute("tabindex")) { e.tabIndex = 0; e.setAttribute("role", "region"); e.setAttribute("aria-label", "Se desliza de lado"); } }); }, 120); }).observe(main, { childList: true, subtree: true, attributes: true, attributeFilter: ["class"] });
    listo = true; ruta();
  }

  // ---------------------------------------------------------------- dibujo: lo que comparten todas
  var T = "#1c1a3a";
  function n1(x) { return +x.toFixed(1); }
  var D = {
    tinta: T, n: n1,
    svg: function (o, dentro, texto) { return "<svg viewBox='0 0 " + n1(o.w) + " " + n1(o.h) + "' role='img' aria-label='" + esc(texto || "Dibujo") + "'>" + dentro + "</svg>"; },
    rect: function (x, y, w, h, c, extra) { return "<rect x='" + n1(x) + "' y='" + n1(y) + "' width='" + n1(Math.max(0, w)) + "' height='" + n1(Math.max(0, h)) + "' fill='" + c + "' " + (extra || "") + "/>"; },
    circ: function (x, y, r, c, extra) { return "<circle cx='" + n1(x) + "' cy='" + n1(y) + "' r='" + n1(r) + "' fill='" + c + "' " + (extra || "") + "/>"; },
    borde: function (g) { return "stroke='" + T + "' stroke-width='" + n1(g) + "' stroke-linejoin='round' stroke-linecap='round'"; },
    trazo: function (p, c, g, extra) { return "<path d='" + D.camino(p) + "' fill='none' stroke='" + c + "' stroke-width='" + n1(g) + "' stroke-linejoin='round' stroke-linecap='round' " + (extra || "") + "/>"; },
    forma: function (p, c, extra) { return "<path d='" + D.camino(p) + "Z' fill='" + c + "' " + (extra || "") + "/>"; },
    camino: function (p) { return "M" + p.map(function (q) { return n1(q[0]) + " " + n1(q[1]); }).join("L"); },
    ancho: function (t, u) { return String(t).length * u * 0.56; },
    letra: function (x, y, u, t, op) { op = op || {}; return "<text x='" + n1(x) + "' y='" + n1(y) + "' font-size='" + n1(u) + "' font-weight='" + (op.peso || 800) + "' text-anchor='" + (op.a || "middle") + "' fill='" + (op.c || T) + "'" + (op.halo === false ? "" : " stroke='" + (op.halo || "#fff") + "' stroke-width='" + n1(u * 0.28) + "' stroke-linejoin='round' paint-order='stroke'") + ">" + esc(t) + "</text>"; },
    // Texto en una etiqueta blanca, para que se lea encima de líneas.
    placa: function (x, y, u, t, o, c) { var a = D.ancho(t, u) + u * 1.3, X = Math.max(4 + a / 2, Math.min(o.w - 4 - a / 2, x)), Y = Math.max(u * 1.3, Math.min(o.h - u * 0.75, y)); return D.rect(X - a / 2, Y - u * 1.08, a, u * 1.6, "#fff", "rx='" + n1(u * 0.8) + "' " + D.borde(u * 0.13)) + D.letra(X, Y, u, t, { halo: false, c: c }); },
    cota: function (x0, y0, x1, y1, u, t, o) { var h = Math.abs(y1 - y0) < 1, k = u * 0.45, d = h ? "M" + n1(x0) + " " + n1(y0 - k) + "v" + n1(2 * k) + "M" + n1(x1) + " " + n1(y1 - k) + "v" + n1(2 * k) : "M" + n1(x0 - k) + " " + n1(y0) + "h" + n1(2 * k) + "M" + n1(x1 - k) + " " + n1(y1) + "h" + n1(2 * k); return "<path d='" + d + "M" + n1(x0) + " " + n1(y0) + "L" + n1(x1) + " " + n1(y1) + "' fill='none' " + D.borde(u * 0.16) + "/>" + (t ? D.placa((x0 + x1) / 2, (y0 + y1) / 2 + u * 0.35, u, t, o) : ""); },
    estrella: function (x, y, r, c) { var p = []; for (var i = 0; i < 10; i++) { var a = -Math.PI / 2 + i * Math.PI / 5, k = i % 2 ? r * 0.45 : r; p.push([x + k * Math.cos(a), y + k * Math.sin(a)]); } return D.forma(p, c || "#ffcf3f", D.borde(r * 0.24)); },
    pin: function (x, y, r) { return "<path d='M" + n1(x) + " " + n1(y) + "C" + n1(x - r * 0.5) + " " + n1(y - r * 0.9) + " " + n1(x - r) + " " + n1(y - r * 1.3) + " " + n1(x - r) + " " + n1(y - r * 2) + "A" + n1(r) + " " + n1(r) + " 0 1 1 " + n1(x + r) + " " + n1(y - r * 2) + "C" + n1(x + r) + " " + n1(y - r * 1.3) + " " + n1(x + r * 0.5) + " " + n1(y - r * 0.9) + " " + n1(x) + " " + n1(y) + "Z' fill='" + T + "' stroke='#fff' stroke-width='" + n1(r * 0.28) + "'/>" + D.circ(x, y - r * 2, r * 0.38, "#fff"); }
  };
  root.Marco = { iniciar: iniciar, detalle: detalle, abrir: abrir, informe: informe, vista: function () { return vista; }, irA: irA, refrescar: refrescar, armar: armar, pintar: pintar, aviso: aviso, borrar: borrar, noGuardar: function (x) { guardar = !x; }, conComa: function () { coma = true; }, estudio: estudio, config: function () { return C; }, comoTexto: comoTexto, titulo: titulo, enInforme: function () { return vista === "informe" || papel > 0; },
    $: $, esc: esc, unir: unir, plural: plural, leer: leer, sig: sig, chip: chip, chips: chips, opciones: opciones, filas: filas, accion: accion, campo: campo, texto: texto, lista: lista, pega: pega, archivo: archivo, alArchivo: alArchivo, dos: dos, pista: pista, et: et, piezas: piezas, pestanas: pestanas, control: control, tabla: tabla, dl: datosDl, figura: figura, caja: caja, referencias: referencias, D: D };
})(window);
