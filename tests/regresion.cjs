// Pruebas de regresión sin red. Uso desde la raíz del repositorio con node tests/regresion.cjs
const base=require('node:path').resolve(process.argv[2]||require('node:path').join(__dirname,'..')), J=k=>require(base+'/js/'+k);
const g=J('geo'), c=J('cambio'), p=J('procesado'), f=J('flujo'), l=J('lector'), ex=J('exportar'), st=J('stac');
let n=0,mal=0;
function test(id,ok,dato){n++;if(!ok)mal++; console.log(ok?'OK':'FALLA',id,JSON.stringify(dato))}
function rechaza(id,func){try{func();test(id,false,'aceptado')}catch(e){test(id,true,e.message)}}
const caja=(a,b)=>[[[a,0],[b,0],[b,2],[a,2]]];
let mask=g.mascaraDeZona({w:4,h:2,res:1,x0:0,y0:2,poligonos:[caja(0,3),caja(1,4)]});
test('G1 unión en zona común',mask.every(Boolean),[...mask]);
for (const [k,z] of [['vacía',[]],['null',[[0,null],[0,1],[1,1]]],['texto',[['0',0],[1,1],[2,0]]],['longitud',[[181,0],[182,1],[179,0]]],['degenerada',[[0,1],[0,1],[0,1]]],['cruzada',[[0,0],[2,2],[0,2],[2,0]]]])rechaza('G2 '+k,()=>g.poligonosDeGeoJSON({type:'Polygon',coordinates:[z]}));
const datos=(blue,red)=>({util:[1],bandas:{blue:[blue],red:[red]}});
let comp=p.compuestoMediana([datos(100,p.SIN_DATO),datos(500,1000)],['blue','red'],1);
test('D1 descartar fechas incompletas antes del mínimo azul',comp.n[0]===1&&comp.bandas.red[0]===1000,comp);
comp=p.compuestoMediana(Array(256).fill(datos(100,500)),['blue','red'],1);
test('D1 256 observaciones',comp.n[0]===256,comp.n[0]);
let nc=p.nubesCDI(Float32Array.of(NaN),1,1);
test('D2 nube SCL sin CDI disponible',!p.mascaraValida([9],1,1,{nubeCDI:nc})[0],nc[0]);
const F=x=>new Float32Array(100).fill(x),A={ndvi:F(.75),nbr:F(.75),mndwi:F(-.2)},B={ndvi:F(.1),nbr:F(.1),mndwi:F(.3)},z=F(1);
A.mndwi[0]=NaN; B.ndvi[1]=NaN;B.mndwi[2]=NaN;
let det=c.detectar(A,B,z,10,10,{indice:'nbr',metodo:'fijo'});
test('D3 no inferir agua nueva ni suelo sin índices',det.clase.slice(0,3).every(v=>v===255)&&det.estad.n===97,[...det.clase.slice(0,3),det.estad.n]);
const t=ex.csv([['=1+1',' +2','@prueba','-2+1',-1.2,'-0.25','a\rb']]);
test('S1 texto CSV y números negativos',t.startsWith("'=1+1,' +2,'@prueba,'-2+1,-1.2,-0.25,")&&t.includes('"a\rb"'),t);
const hw=J('hansen');
test('H1 año 0 es ausencia',hw.comparar([1],[0],[1],2000,2021).ambos===0,hw.comparar([1],[0],[1],2000,2021));
const items=require(base+'/tests/fixtures/stac_yutzupino.json').features, it=st.normalizarItem(items[0],'sentinel-2-l2a');
let otra={...it,coleccion:'sentinel-2-c1-l2a'},dups=st.deduplicar([it,otra,it]);
test('D4 duplicado, prevalece C1',dups.length===1&&dups[0]===otra,dups.length);
const bad=structuredClone(items[0]);delete bad.assets.red.href;
test('D4 rechazar banda sin URL',!st.normalizarItem(bad).completo,st.normalizarItem(bad).completo);
(async()=>{
 let avisos=[];
 const pull=async(url,init)=>({ok:!init.body.includes('c1'),status:503,json:async()=>({features:[items[0]]})});
 try{await st.buscar({},'2021-01-01','2021-03-31',{avisar:s=>avisos.push(s)},pull)}catch(e){avisos.push(e.message)}
 test('D4 avisar si falla una colección',!!avisos.length,avisos);
 const m={w:16,h:16,mascara:new Uint8Array(256).fill(1,0,128)};
 const original=l.leerPasada;
 l.leerPasada=async(items,grid,claves)=>Object.fromEntries(claves.map(k=>[k,Int16Array.from({length:grid.w*grid.h},(_,i)=>k==='scl'?9:k==='rededge3'?1500+i%7*100:1200)]));
 let r=await f.leerYEnmascarar([{recursos:{rededge3:{},nir08:{}}}],m,{buffer:0,fmask:false});
 test('D2 rescates CDI dentro de la zona',r.resumen.liberadosCDI===128,r.resumen.liberadosCDI);
 l.leerPasada=original;
 const img=(v)=>({getOrigin:()=>[0,10],getResolution:()=>[10,-10],getWidth:()=>1,getHeight:()=>1,getGeoKeys:()=>({ProjectedCSTypeGeoKey:32717}),readRasters:async()=>[Uint16Array.of(v)]});
 l.configurar({fromUrl:async u=>({getImage:async()=>img(+u)})});
 const tile=(red,nir)=>({recursos:Object.fromEntries(Object.entries({red,nir}).map(([k,v])=>[k,{href:String(v),escala:.0001,offset:0,nodata:0}]))});
 const b=await l.leerPasada([tile(0,2100),tile(700,3300)],{w:1,h:1,x0:0,y0:10,res:10,epsg:32717},['red','nir']);
 test('D1 no mezclar teselas para el mismo píxel',b.red[0]===700&&b.nir[0]===3300,b);
 console.log(n-mal+'/'+n);if(mal)process.exitCode=1;
})().catch(e=>{console.error(e);process.exitCode=1});
