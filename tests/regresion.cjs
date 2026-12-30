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
 // Desplazamiento de −0.1: la marca del catálogo no basta, decide la imagen (vegetación = SCL 4).
 const lado=40,cam=(v)=>({getOrigin:()=>[0,400],getResolution:()=>[10,-10],getWidth:()=>lado,getHeight:()=>lado,getGeoKeys:()=>({ProjectedCSTypeGeoKey:32718}),
  readRasters:async({window:w})=>[new Uint16Array((w[2]-w[0])*(w[3]-w[1])).fill(v)]});
 l.olvidar();l.configurar({fromUrl:async u=>({getImage:async()=>cam(+u.split('/')[1])})},{esperas:[]});
 const escena=(red,nir,scl,col='sentinel-2-l2a',off=-.1)=>({coleccion:col,recursos:{red:{href:'r/'+red,escala:.0001,offset:off,nodata:0},nir:{href:'n/'+nir,escala:.0001,offset:off,nodata:0},scl:{href:'s/'+scl,escala:1,offset:0,nodata:0}}});
 const g40={w:lado,h:lado,x0:0,y0:400,res:10,epsg:32718},leer=async(...a)=>{const it=escena(...a),b=await l.leerPasada([it],g40,['red','nir','scl']);return [b.red[0],b.nir[0],it.desplazamiento]};
 const igual=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
 let z1=await leer(280,3100,4),z2=await leer(1500,4300,4),z3=await leer(281,3100,8),z4=await leer(282,3100,4,'sentinel-2-c1-l2a'),z5=await leer(283,3100,4,'sentinel-2-l2a',0);
 test('R1 ya restado aunque la marca diga que no',igual(z1,[280,3100,'corregido']),z1);
 test('R1 se resta cuando de verdad falta',igual(z2,[500,3300,'comprobado']),z2);
 test('R1 lo que no se puede comprobar no se usa',igual(z3,[l.SIN_DATO,l.SIN_DATO,'sin comprobar']),z3);
 test('R1 la Colección 1 no se toca',igual(z4,[-718,2100,undefined]),z4);
 test('R1 sin desplazamiento no se mide',igual(z5,[283,3100,undefined]),z5);
 const it6=escena(284,3100,4),s6=await l.leerPasada([it6],g40,['scl','red']),c6=await l.leerPasada([it6],{...g40,w:20,h:20,res:20},['nir']);
 test('R1 la decisión vale para las bandas de 20 m',s6.red[0]===284&&c6.nir[0]===3100,[s6.red[0],c6.nir[0]]);
 console.log(n-mal+'/'+n);if(mal)process.exitCode=1;
})().catch(e=>{console.error(e);process.exitCode=1});
