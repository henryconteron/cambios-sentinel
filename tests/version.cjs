// Los .js y .css propios se piden con «?v=huella», para que el navegador no mezcle archivos de dos versiones.
// La huella sale del contenido: esta prueba falla si algo cambió y no se actualizó.
// También escribe en sw.js la lista de archivos que se guardan para usar la página sin conexión.
// node tests/version.cjs          comprueba
// node tests/version.cjs --poner  escribe la huella nueva en index.html y en sw.js
const fs = require("fs"), path = require("path"), crypto = require("crypto");
const raiz = path.join(__dirname, ".."), pagina = path.join(raiz, "index.html"), sw = path.join(raiz, "sw.js"), poner = process.argv.includes("--poner");
const leer = (f) => (/\.(html|js|css|json|geojson|svg|webmanifest)$/.test(f) ? fs.readFileSync(path.join(raiz, f), "utf8").replace(/\r\n/g, "\n") : fs.readFileSync(path.join(raiz, f)));
const html = fs.readFileSync(pagina, "utf8");
const patron = /((?:src|href)=")([^"?:]+\.(?:js|css))(?:\?v=([0-9a-f]*))?"/g, ajeno = (f) => /^vendor\/(katex|leaflet)\//.test(f);
const pedidos = [...html.matchAll(patron)].filter((m) => !ajeno(m[2]));
const h = crypto.createHash("sha256");
for (const m of pedidos) h.update(m[2] + "\n" + leer(m[2]));
// Los que no pide la página pero sí otro .js, como un trabajador en segundo plano.
const sueltos = fs.readdirSync(path.join(raiz, "js")).filter((f) => f.endsWith(".js") && !pedidos.some((m) => m[2] === "js/" + f)).sort();
for (const f of sueltos) h.update("js/" + f + "\n" + leer("js/" + f));
const v = h.digest("hex").slice(0, 8);
if (poner) fs.writeFileSync(pagina, html.replace(patron, (t, a, f) => (ajeno(f) ? t : `${a}${f}?v=${v}"`)));

// Copia sin conexión: la página, su código, sus datos, las letras y los iconos.
const enCarpeta = (d) => (fs.existsSync(path.join(raiz, d)) ? fs.readdirSync(path.join(raiz, d), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? enCarpeta(d + "/" + e.name) : [d + "/" + e.name])) : []);
const propios = [...new Set([...pedidos.map((m) => m[2]), ...sueltos.map((f) => "js/" + f)])].sort();
const resto = ["data", "img", "vendor"].flatMap(enCarpeta).filter((f) => !propios.includes(f) && /\.(js|css|woff2|png|svg|json|geojson|gz)$/.test(f)).sort();
const huellaTotal = crypto.createHash("sha256");
for (const f of ["index.html", "manifest.webmanifest", ...propios, ...resto]) huellaTotal.update(f + "\n").update(leer(f));
const lista = ["./", "index.html", "manifest.webmanifest", ...propios.map((f) => f + "?v=" + v), ...resto];
const bloque = `/* lista */\nvar HUELLA = "${v}", VERSION = PREFIJO + "${huellaTotal.digest("hex").slice(0, 8)}", ARCHIVOS = [\n${lista.map((f) => "  " + JSON.stringify(f)).join(",\n")}\n];\n/* fin de la lista */`;
const codigo = fs.readFileSync(sw, "utf8").replace(/\r\n/g, "\n"), nuevo = codigo.replace(/\/\* lista \*\/[\s\S]*\/\* fin de la lista \*\//, () => bloque);
if (poner) {
  fs.writeFileSync(sw, nuevo);
  console.log(`Huella ${v} en ${pedidos.length} archivos y ${lista.length} en la copia sin conexión`);
} else {
  const mal = pedidos.filter((m) => m[3] !== v).map((m) => m[2]);
  if (nuevo !== codigo) mal.push("sw.js");
  if (!pedidos.length || mal.length) { console.error("Falta actualizar la versión: node tests/version.cjs --poner\n" + mal.join("\n")); process.exit(1); }
  console.log(`Versión ${v} OK, ${pedidos.length} archivos y ${lista.length} en la copia sin conexión`);
}
