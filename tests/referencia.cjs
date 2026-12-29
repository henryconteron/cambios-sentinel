// node tests/referencia.cjs [raíz de la copia]. Sin red.
"use strict";
const path = require("node:path"), assert = require("node:assert/strict");
const raiz = path.resolve(process.argv[2] || path.join(__dirname, ".."));
const J = k => require(path.join(raiz, "js", k)), C = J("cambio"), G = J("geo");
let total = 0;
function prueba(t, fn) { fn(); total++; console.log("OK", t); }
function escena(pct, nueva, estacion = 0, inicial = .8, semilla = 12) {
  const ruido = () => ((semilla = semilla * 16807 % 2147483647) / 2147483647 - .5) * .06;
  const vector = x => new Float32Array(10000).fill(x);
  const A = { ndvi: vector(0), mndwi: vector(-.5), nbr: vector(.6) };
  const B = { ndvi: vector(0), mndwi: vector(-.5), nbr: vector(0) };
  for (let i = 0; i < 10000; i++) {
    A.ndvi[i] = inicial + ruido();
    B.ndvi[i] = (i < pct * 100 ? nueva : inicial) + ruido() - estacion;
    B.nbr[i] = (i < pct * 100 ? .15 : .61) + ruido();
  }
  return { A, B, mascara: new Uint8Array(10000).fill(1) };
}
const par = { metodo: "referencia", k: 3, indice: "ndvi", vegAntes: .5, vegDespues: .5, sueloNDVI: .2, aguaMNDWI: 0, umcPx: 31 };
const estable = escena(0,0,0,.8,217);
function calcular(x, ref = estable, p = par) {
  const ajuste = C.referencia(ref.A, ref.B, ref.mascara, p);
  return C.detectar(x.A, x.B, x.mascara, 100, 100, { ...p, referencia: ajuste });
}
const cuantos = r => r.clase.filter(k => k >= 1 && k <= 4).length;
const med = a => { const s = a.slice().sort((v, w) => v - w); return (s[4999] + s[5000]) / 2; };
const control = escena(60, .1);
console.log("Robusto local al cambiar el 60 %", cuantos(C.detectar(control.A, control.B, control.mascara, 100, 100)));
prueba("sin referencia no se sustituye el método", () => assert.throws(() => C.detectar(control.A, control.B, control.mascara, 100, 100, par), /referencia/i));
for (const pct of [0, 10, 45, 50, 60, 90, 100]) {
  for (const fin of [.1, .35]) prueba("cambio " + pct + " %, NDVI final " + fin, () => {
    const x = escena(pct, fin), r = calcular(x);
    assert.equal(cuantos(r), pct * 100);
    assert.equal(r.estad.n, 10000);
    assert.equal(r.parches, pct ? 1 : 0);
    assert.ok(r.clase.slice(0, pct * 100).every(v => v === (fin < .2 ? 2 : 1)));
    const delta = Array.from(estable.A.ndvi, (v, i) => estable.B.ndvi[i] - v), m = med(delta);
    assert.ok(Math.abs(r.umbral - (m - 3 * 1.4826 * med(delta.map(v => Math.abs(v - m))))) < 1e-10);
    assert.equal(r.umbral, calcular(control).umbral);
  });
}
// Reproduce también la caída más sutil del ensayo previo a la implementación.
// La referencia tiene sus propias realizaciones de ruido, distintas de las del objetivo.
for (const pct of [60,100]) prueba("NDVI 0,65 a 0,43 en " + pct + " %", () => {
  let semilla = 31415;
  const ruido = () => ((semilla = semilla * 16807 % 2147483647) / 2147483647 - .5) * .06;
  const x = escena(0), y = escena(0);
  for (let i = 0; i < 10000; i++) {
    x.A.ndvi[i] = .65 + ruido();
    x.B.ndvi[i] = .65 - (i < pct * 100 ? .22 : 0) + ruido();
    y.B.ndvi[i] = .65 + ruido(); y.A.ndvi[i] = .65 + ruido();
  }
  const filas = C.contraste(x.A,x.B,x.mascara,100,100,calcular(x,y));
  assert.deepEqual(filas.map(f => f.pixeles),[pct * 100,0,pct === 60 ? 6000 : 4881,0]);
});
prueba("NBR usa su propio corte", () => {
  const r = calcular(control, estable, { ...par, indice: "nbr" });
  assert.equal(cuantos(r), 6000);
  assert.notEqual(r.umbral, calcular(control).umbral);
});
prueba("agua nueva sin sumar el control", () => {
  const x = escena(60,.35); x.B.mndwi.fill(.3,0,6000);
  assert.equal(calcular(x).clase.filter(v => v === 4).length, 6000);
});
prueba("solo estacionalidad con referencia comparable", () => {
  const x = escena(0,0,.22,.65), y = escena(0,0,.22,.65,217);
  assert.equal(cuantos(calcular(x, y)), 0);
  // Una estacionalidad distinta puede engañar incluso a una referencia con vegetación inicial similar.
  assert.equal(cuantos(calcular(x, escena(0,0,0,.65,217))), 10000);
});
prueba("control de 49 celdas y de 50 con índices finitos", () => {
  const y = escena(0); y.mascara.fill(0,50); y.B.mndwi[0] = NaN;
  assert.throws(() => calcular(control, y), /50/);
  y.B.mndwi[0] = -.4;
  assert.equal(calcular(control, y).parametros.referencia.n,50);
});
prueba("falta de datos y suelo sin vegetación inicial", () => {
  const y = escena(0); y.A.ndvi.fill(NaN);
  assert.throws(() => calcular(control, y), /referencia/i);
  assert.throws(() => calcular(control, escena(0,0,0,.1)), /referencia/i);
});
prueba("referencia cambiada o con agua nueva mayoritaria", () => {
  assert.throws(() => calcular(control, escena(60,.1)), /estable/i);
  const y = escena(0); y.B.mndwi.fill(.4);
  assert.throws(() => calcular(control, y), /estable/i);
});
prueba("control constante, sin dispersión", () => {
  const y = escena(0); y.B.ndvi.set(y.A.ndvi);
  const d = calcular(control,y); assert.equal(d.umbral,0); assert.equal(cuantos(d),6000);
});
prueba("indicador de referencia no se reutiliza en métodos internos", () => {
  const p = calcular(control).parametros;
  for (const metodo of ["robusto","fijo","otsu"]) {
    const d = v => C.detectar(control.A,control.B,control.mascara,100,100,{...v,metodo});
    assert.deepEqual(d(p).clase,d({}).clase);
  }
});
prueba("zona y referencia independientes, con hueco, solape, inclusión y contacto", () => {
  const cuadro = (x,y,u,v) => [[x,y],[x,y+v],[x+u,y+v],[x+u,y],[x,y]];
  const pol = (...anillos) => ({type:"Polygon",coordinates:anillos});
  const z = pol(cuadro(0,0,10,10),cuadro(2,2,5,5));
  const valida = a => G.separarReferencia(z,pol(a));
  valida(cuadro(3,3,1,1)); valida(cuadro(11,0,1,1));
  for (const a of [cuadro(-1,-1,12,12),cuadro(.1,.1,1,1),cuadro(-1,2,13,1),cuadro(10,5,1,1),cuadro(3,3,5,1)])
    assert.throws(() => valida(a), /referencia/i);
});
prueba("los cuatro recuentos coinciden con detecciones separadas y la misma unidad mínima", () => {
  const x = escena(60,.1);
  x.B.ndvi.fill(.1,8500,8520); // 20 píxeles aislados, menores que la unidad mínima
  x.B.ndvi[0] = NaN;
  for (const indice of ["ndvi","nbr"]) {
    const p = {...par, indice, umbralFijo: -.46};
    const r = calcular(x,estable,p);
    const filas = C.contraste(x.A,x.B,x.mascara,100,100,r);
    assert.deepEqual(filas.map(f => f.metodo),["referencia","robusto","otsu","fijo"]);
    assert.equal(filas[0].pixeles,5999);
    for (const f of filas) {
      const d = calcular(x,estable,{...p,metodo:f.metodo});
      assert.equal(f.umbral,d.umbral);
      assert.equal(f.pixeles,cuantos(d));
    }
  }
});
prueba("rechaza corte positivo y estadísticas de otro índice", () => {
  const y = escena(0); y.B.ndvi.fill(.99);
  assert.throws(() => calcular(control,y),/positivo/);
  const p = calcular(control).parametros;
  assert.throws(() => C.detectar(control.A,control.B,control.mascara,100,100,{...p,indice:"nbr"}),/referencia/i);
});
prueba("la selección no excluye las caídas por su magnitud", () => {
  const y = escena(45,.1);
  const ajuste = C.referencia(y.A,y.B,y.mascara,par);
  assert.equal(ajuste.n,10000);
  assert.equal(ajuste.transiciones,4500);
  assert.throws(() => calcular(control,escena(50,.1)),/estable/);
});
async function comprobarFechas() {
  const lector = J("lector"), flujo = J("flujo"), original = lector.leerPasada;
  const m = {w: 20, h: 20, mascara: new Uint8Array(400).fill(1)};
  const dia = fecha => ({items: [{fecha}]}), vistas = [];
  const pas = {A: [dia("a1"), dia("a2"), dia("a3")], B: [dia("b1")]};
  const comp = {A: {detalle:[{usada:true},{usada:false},{usada:true}]}, B: {detalle:[{usada:true}]}};
  let sinDatos;
  try {
    lector.leerPasada = async ([it],grid,keys) => {
      assert.equal(grid,m);
      vistas.push(it.fecha);
      return Object.fromEntries(keys.map(k => [k,k === "scl" ? new Uint8Array(400).fill(it.fecha === sinDatos ? 0 : 4) :
        new Int16Array(400).fill(k === "nir" ? 6500 : 1000)]));
    };
    const leer = () => flujo.leerReferencia(m,pas,comp,{cdi:false,buffer:0,fmask:false,temporal:false});
    const r = await leer();
    prueba("solo se usan las fechas admitidas en el estudio", () => {
      assert.deepEqual(vistas,["a1","a3","b1"]);
      assert.ok(r.A.ndvi[0] > .7 && r.B.ndvi[0] > .7);
    });
    sinDatos = "a3";
    await assert.rejects(leer(), /referencia.*a3/i);
    sinDatos = "b1";
    await assert.rejects(leer(), /referencia.*pasada/i);
    console.log("OK referencia sin cobertura de una fecha o de un periodo"); total++;
  } finally { lector.leerPasada = original; }
}
comprobarFechas().then(() => console.log(total + " pruebas de referencia correctas"))
  .catch(e => { console.error(e); process.exitCode = 1; });
