# Cambios en el terreno con Sentinel-2

Herramienta web para detectar pérdida de vegetación entre dos periodos en una zona que dibujas: suelo desnudo nuevo, agua nueva (pozas de posible minería aluvial) y posibles deslizamientos, con su área, su incertidumbre y una comparación con la pérdida de bosque de Hansen et al. Lee las imágenes Sentinel-2 L2A directamente desde el registro de datos abiertos de AWS: no hace falta cuenta, clave ni servidor.

Página: https://henryconteron.github.io/cambios-sentinel/

## Fichas e informe

El inicio tiene cinco fichas: la zona, las fechas, las imágenes, el cambio y la prueba. Cada una hace una pregunta y responde al momento, con un dibujo que sale de tus datos. El mapa se carga solo al abrir una sección completa. **Más detalle** abre la misma parte en las secciones completas, que siguen el mismo orden y colores, y **Menos detalle** regresa.

El informe se arma con lo que haya, incluso un solo dato, y sale en PDF o como texto. El nombre del estudio, el sitio, el autor y las notas se guardan en el navegador y no van en los enlaces.

## Qué hace

- **Zona**: rectángulo o polígono dibujado en el mapa, o un GeoJSON o KML (hasta 150 km²).
- **Escenas**: busca en Earth Search (Element 84) las pasadas de cada periodo, prefiere la Colección 1 de ESA y deja una versión por tesela y fecha. Lee solo los bloques de los COG que tocan la zona.
- **Nubes**: la clasificación de Sen2Cor más tres pruebas publicadas para los fallos típicos de la Amazonía: el índice de desplazamiento de nubes (Frantz et al., 2018) para no perder la arena de ríos y minas que Sen2Cor marca como nube, las pruebas de nube potencial de Fmask (Zhu y Woodcock, 2012) para los cúmulos que deja como vegetación, y una prueba multitemporal del azul (Hagolle et al., 2010) para la bruma. Luego, compuesto de mediana por periodo.
- **Cambio**: diferencia de NDVI (o NBR) con umbral robusto local o de una referencia estable (mediana − k·1.4826·MAD), de Otsu o fijo. Solo cuenta lo que tenía vegetación antes (NDVI ≥ 0.5) y ya no la tiene después (NDVI < 0.5) o es agua nueva. Clases: suelo desnudo nuevo, en ladera (pendiente de AWS Terrain Tiles), agua nueva (MNDWI) y pérdida parcial. Unidad mínima de mapeo ajustable. Aparte, sin sumar al total, señala lo que bajó y sigue verde: NBR 0.1 menos o más y NDVI todavía alto (talas que rebrotan, pastos, cultivos o daño parcial).
- **Área e incertidumbre**: área real del píxel (con el factor de escala de UTM), sensibilidad al umbral y una sección para validar con una muestra aleatoria estratificada y estimar el área según Olofsson et al. (2014). El intervalo destacado es de credibilidad con previa de Jeffreys. La aproximación normal se muestra por separado.
- **Comparación** con Hansen et al. (Global Forest Change v1.12, pérdida por año).
- **Exporta** los parches de cambio en GeoJSON (con el área de cada clase), un CSV con el resumen y los parámetros, una lámina PNG (antes, después, cambio, leyenda, escala y norte), el mapa de clases en GeoTIFF (5 es «bajó y sigue verde») y un enlace con la zona y los parámetros.

**Cómo se calcula** tiene las ecuaciones, los supuestos, la verificación y las referencias con DOI.

## Si cambió la mayor parte de la zona

El corte robusto local presupone que predomina el terreno estable. Si predomina la pérdida, incluso puede marcar cero. Conserva tu zona de estudio y sigue estos pasos.

1. En **La zona**, abre la referencia estable y dibuja o importa otro polígono, separado de la zona. Elige de antemano un lugar de estabilidad conocida con vegetación y estacionalidad comparables, cubierto por las mismas imágenes.
2. En **Las imágenes**, vuelve a comparar. La referencia activa añade una segunda lectura de las pasadas aceptadas. Debe aportar al menos 50 píxeles con vegetación inicial, sin agua inicial y con datos de ambos periodos. Si no sirve, el cálculo se detiene.
3. En **El cambio**, revisa la mediana, la dispersión y las transiciones de la referencia. Contrasta los cuatro cortes con el mismo tamaño mínimo de parche. El área se cuenta solo dentro de tu zona. Una referencia con otro ciclo estacional puede simular una pérdida generalizada. Cada parche es una hipótesis.
4. Al copiar el enlace se incluyen las coordenadas de la referencia activa. El resumen CSV y los parches GeoJSON incluyen sus estadísticas. Cambiar de zona elimina la referencia.

## Verificación

```
node tests/pruebas.js          # 192 pruebas del núcleo, sin red
node tests/referencia.cjs      # cambio mayoritario y referencia independiente, sin red
node tests/pruebas.js --red    # + 4 con datos reales de AWS (necesita pngjs en NODE_PATH)
npx http-server -p 8125 .      # y en otra terminal:
node tests/interfaz.js         # 18 pruebas de la página completa en Chrome sin ventana (puppeteer)
```

- **Estimador de área**: reproduce el ejemplo de Olofsson et al. (2014, tabla 8): 21 158 ± 6 158 ha, 11 686 ± 3 756 ha, 285 770 ± 15 510 ha y 581 386 ± 16 282 ha, y el tamaño de muestra de 641.
- **Datos**: el desplazamiento de reflectancia se comprobó con los números digitales de tres versiones de la misma escena (tesela 17MRU, 13 oct 2021). En la colección `sentinel-2-l2a` de Earth Search, los ítems con `earthsearch:boa_offset_applied = true` ya traen restado el desplazamiento aunque sus metadatos digan −0.1; la Colección 1 no. Esa marca falla en parte de 2022: en Ecuador, 18 de 27 imágenes marcadas `false` ya lo tenían restado. La página lo mide en la vegetación de cada imagen dudosa en vez de fiarse.
- **Geometría**: malla, máscara, reproyección entre zonas UTM, factor de escala, lectura de ventanas, componentes conexos y paso a polígonos (área exacta, anillos simples y bien orientados) con casos sintéticos.
- **Minería en Yutzupino (Napo)**: con el ejemplo de la página (sep–oct 2021 frente a abr–sep 2022) marca 60.3 ha en el frente minero (31.8 de suelo desnudo, 3.3 de agua, 25.2 de pérdida parcial; corrida en la página publicada el 20 de diciembre de 2026, puede variar un poco si Earth Search cambia su catálogo). MAAP #151 reportó 70 ha nuevas entre octubre de 2021 y enero de 2022 con imágenes Planet; no miden exactamente lo mismo (ver la metodología), pero la ubicación y el orden de magnitud coinciden.
- **Minería en el río Punino, contra mapas ajenos**: en 149 km² marca 441 ha entre finales de 2022 y finales de 2023. Ve cambio en los 62 recuadros donde Amazon Mining Watch detecta minería nueva, y el 85 % de lo marcado lo confirma ese mapa o el de Hansen et al. De la pérdida que Hansen da para 2023 ve el 56 % como pérdida y otro 24 % en la capa aparte «bajó y sigue verde». En 123 km² de selva casi sin cambios, con las mismas fechas, marca 0 ha de pérdida y 10.5 ha (0.09 %) en esa capa. De las 194 ha de la capa que Hansen no marca en 2022 ni 2023, el 29 % coincide con una tala o daño del mapa TMF del JRC (o de Hansen 2024) y otro 45 % queda a menos de 30 m; en el resto de la zona son 5 y 9 %.
- **Fincas cerca de Lago Agrio**: en 149 km², entre 2022 y 2023, ve como pérdida **solo el 9 %** de lo que Hansen da para 2023, y el 51 % contando la capa aparte. Donde la tala reverdece rápido, el total se queda muy corto; la página lo avisa cuando la capa aparte es mayor que la pérdida.
- **Exactitud con una muestra** (136 km² alrededor de Puerto Napo, 150 puntos revisados a ojo): exactitud del usuario del cambio 0.89 (credibilidad del 95 % de 0.78 a 0.96). La omisión no quedó acotada con esa muestra: el área corregida sale 207 ha (credibilidad del 95 % de 82 a 704) frente a 76.7 ha del mapa. Lo revisé con las mismas imágenes, así que no es una validación independiente.

## Límites

Solo óptico (Sentinel-1 no es legible gratis desde una página estática). Con nubes persistentes puede no haber datos de un sitio en todo un periodo. Los umbrales están pensados para vegetación densa que pasa a suelo o agua: no detecta degradación, tala selectiva ni talas que reverdecen antes del periodo después. Cada parche es una hipótesis para revisar en el terreno o con imágenes de más detalle.

## Archivos

```
index.html            página
js/geo.js             proyecciones UTM, malla, máscara de la zona, factor de escala
js/stac.js            búsqueda en Earth Search, escala y desplazamiento, deduplicación
js/lector.js          lectura de ventanas de COG en la malla
js/procesado.js       máscara de nubes (SCL, CDI, Fmask), compuesto de mediana, índices
js/flujo.js           lectura y compuesto de un periodo
js/cambio.js          umbrales, detección, clases, componentes, ráster a polígonos
js/dem.js             pendiente desde AWS Terrain Tiles
js/hansen.js          pérdida de bosque de Hansen et al.
js/precision.js       muestreo estratificado y estimador de Olofsson et al. (2014)
js/exportar.js        GeoJSON, CSV y GeoTIFF
js/graficos.js        histograma
js/exactitud.js       validación con muestra (La prueba)
js/metodologia.js     metodología
js/app.js             interfaz y mapa
js/fichas.js          preguntas, dibujos e informe
js/marco.js           inicio, fichas e informe: piezas comunes con mis otras herramientas
vendor/               Leaflet (BSD-2), proj4js (MIT), geotiff.js (MIT), KaTeX (MIT)
tests/                pruebas
vendor/letras/        Fredoka y Nunito Sans (SIL OFL 1.1)
```

## Datos y licencias

- Código bajo licencia [MIT](LICENSE). Las bibliotecas de `vendor/` conservan sus licencias.
- Imágenes: Copernicus Sentinel-2 (ESA), de uso libre según el aviso legal de los datos Sentinel; los productos exportados contienen datos modificados de Copernicus Sentinel. Servidas por Earth Search (Element 84) en el registro de datos abiertos de AWS.
- Pérdida de bosque: Hansen et al. (2013), Global Forest Change 2000–2024 v1.12, CC BY 4.0.
- Relieve: AWS Terrain Tiles (Tilezen), en tierra derivado de SRTM.
- Mapas base: Esri World Imagery, OpenStreetMap y OpenTopoMap, con sus atribuciones.
- Las letras Fredoka y Nunito Sans van en `vendor/letras/` con su licencia SIL OFL 1.1.

## Sin conexión

Abre [la página](https://henryconteron.github.io/cambios-sentinel/) una vez con internet. Después abre también sin conexión, y el navegador ofrece instalarla («Agregar a pantalla de inicio» en el celular). Las imágenes de satélite, la elevación y el fondo del mapa sí necesitan internet.

`sw.js` guarda la copia. La lista de archivos y la versión las escribe `node tests/version.cjs --poner`: córrelo después de cambiar cualquier archivo de la página. `node tests/sinconexion.cjs` comprueba que la copia está completa, que no mezcla versiones y que no toca las de otras páginas del mismo dominio.

## Citar y cambios

Los datos para citar están en [CITATION.cff](CITATION.cff) (GitHub los muestra en «Cite this repository») y los cambios, en [CHANGELOG.md](CHANGELOG.md). Cada cambio corre las pruebas de cálculo y `node tests/pagina.mjs`, que abre la página en Chrome y recorre pestañas, fichas e informe. Los `.js` y `.css` se piden con `?v=` y una huella de su contenido: después de cambiarlos, `node tests/version.cjs --poner` (necesita Node 22, sin instalar nada más).

Para avisar de un error o proponer un cambio, mira [CONTRIBUTING.md](CONTRIBUTING.md).
