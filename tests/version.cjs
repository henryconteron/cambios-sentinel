// Los .js y .css propios se piden con «?v=huella», para que el navegador no mezcle archivos de dos versiones.
// La huella sale del contenido: esta prueba falla si algo cambió y no se actualizó.
// node tests/version.cjs          comprueba
// node tests/version.cjs --poner  escribe la huella nueva en index.html
const fs = require("fs"), path = require("path"), crypto = require("crypto");
const raiz = path.join(__dirname, ".."), pagina = path.join(raiz, "index.html");
const html = fs.readFileSync(pagina, "utf8");
const patron = /((?:src|href)=")([^"?:]+\.(?:js|css))(?:\?v=([0-9a-f]*))?"/g;
const pedidos = [...html.matchAll(patron)].filter((m) => !/^vendor\/(katex|leaflet)\//.test(m[2]));
const h = crypto.createHash("sha256");
for (const m of pedidos) h.update(m[2] + "\n" + fs.readFileSync(path.join(raiz, m[2]), "utf8").replace(/\r\n/g, "\n"));
// Los que no pide la página pero sí otro .js, como un trabajador en segundo plano.
const sueltos = fs.readdirSync(path.join(raiz, "js")).filter((f) => f.endsWith(".js") && !pedidos.some((m) => m[2] === "js/" + f)).sort();
for (const f of sueltos) h.update("js/" + f + "\n" + fs.readFileSync(path.join(raiz, "js", f), "utf8").replace(/\r\n/g, "\n"));
const v = h.digest("hex").slice(0, 8);
if (process.argv.includes("--poner")) {
  fs.writeFileSync(pagina, html.replace(patron, (t, a, f) => (/^vendor\/(katex|leaflet)\//.test(f) ? t : `${a}${f}?v=${v}"`)));
  console.log("Huella " + v + " en " + pedidos.length + " archivos");
} else {
  const mal = pedidos.filter((m) => m[3] !== v).map((m) => m[2]);
  if (!pedidos.length || mal.length) { console.error("Falta actualizar la versión: node tests/version.cjs --poner\n" + mal.join("\n")); process.exit(1); }
  console.log("Versión " + v + " OK, " + pedidos.length + " archivos");
}
