/* Pestaña de metodología (ecuaciones con KaTeX). */
(function () {
  "use strict";
  var pintado = false;
  var H = String.raw`
<h2>Metodología</h2>
<p>La herramienta compara dos compuestos de imágenes Sentinel-2 de nivel 2A (reflectancia de superficie) de la misma zona y marca los píxeles que tenían vegetación y pasaron a suelo desnudo o a agua. Todo corre en tu navegador: las imágenes se leen por partes desde AWS y nada se sube a ningún servidor.</p>

<h3>1. Datos</h3>
<ul>
<li><b>Imágenes.</b> Sentinel-2 L2A (MSI, ESA; Drusch et al., 2012), corregidas atmosféricamente con Sen2Cor (Main-Knorn et al., 2017). Se buscan en la API STAC de Earth Search (Element 84) y se leen como GeoTIFF optimizados para la nube (COG) desde el registro de datos abiertos de AWS, con peticiones de rango: solo se bajan los bloques que tocan la zona. Se usan las bandas B02, B03, B04 y B08 (10 m), B11, B12, B07 y B8A (20 m) y la clasificación de escena SCL (20 m).</li>
<li><b>Dos colecciones.</b> Se prefiere la Colección 1 (<code>sentinel-2-c1-l2a</code>, reprocesada por ESA con un procesamiento uniforme). Donde Earth Search aún no la tiene se usa <code>sentinel-2-l2a</code>. De cada tesela y fecha se toma una sola versión: Colección 1, y si no, la línea base de procesamiento más alta.</li>
<li><b>Reflectancia.</b> \(\rho = \mathrm{ND}\cdot 10^{-4} + o\), con el desplazamiento \(o\) de los metadatos de cada ítem (−0.1 desde la línea base 04.00, por el BOA_ADD_OFFSET de −1000). Comprobado con los datos: en los ítems de <code>sentinel-2-l2a</code> que traen <code>earthsearch:boa_offset_applied = true</code> el desplazamiento ya está restado en los ND aunque los metadatos digan −0.1 (los ND de la versión 05.00 del 13 oct 2021 en la tesela 17MRU coinciden con los de la versión 03.01, y los de la Colección 1 del mismo día son 1000 más altos); en esos ítems se usa \(o = 0\). La marca no siempre es cierta: en Ecuador, de 27 imágenes de 2022 marcadas <code>false</code> y con vegetación despejada, las 18 tomadas entre el 14 de marzo y el 30 de octubre ya tenían restado el desplazamiento, y las 9 de enero y febrero no. Restarlo otra vez da reflectancias negativas y un NDVI mayor que 1. Por eso, en cada imagen de esa colección con desplazamiento pendiente, la página mide la banda roja en la vegetación (SCL 4, al menos 1000 píxeles de la zona o de cinco ventanas de 3 km de la tesela): si el percentil 5 queda bajo cero al restar, ya estaba restado y usa \(o = 0\). En 69 imágenes medidas ese percentil fue de 99 a 702 con el desplazamiento ya restado y de 1291 a 1550 sin restar; el corte está en 1000. Las 42 marcadas <code>true</code> eran correctas. Una imagen sin vegetación despejada para comprobarlo no se usa.</li>
<li><b>Malla.</b> UTM WGS84 de la zona del centro del área, a 10 m, con el origen en múltiplos de 60 m como las mallas de Sentinel-2: las bandas de 10 m se leen sin remuestrear y cada píxel de 20 m se reparte en 2 × 2. Si la zona cae en otra zona UTM que la imagen, se reproyecta por vecino más próximo. Las áreas se aproximan mediante un único factor de escala en el centro de la malla, \(A = r^2/k^2\), con \(k = k_0\,(1 + E^2/2k_0^2R^2 + E^4/24k_0^4R^4)\) y \(E\) la distancia en la cuadrícula al meridiano central. Se usa una aproximación esférica con radio de 6 371 008,8 m. Para la formulación elipsoidal véase Snyder (1987).</li>
</ul>

<h3>2. Nubes, sombras y bruma</h3>
<p>En la Amazonía la clasificación de Sen2Cor falla de dos formas que importan aquí: marca como nube o cirro la arena y el suelo brillante de ríos y minas (justo lo que se quiere detectar) y deja como vegetación los cúmulos y la bruma. Por eso la máscara combina cuatro pruebas publicadas:</p>
<ol>
<li><b>SCL.</b> Se excluyen sin dato (0), saturado (1), sombra de nube (3) y nieve (11).</li>
<li><b>Índice de desplazamiento de nubes</b> (CDI; Frantz et al., 2018). Las bandas B07, B08 y B8A se captan con ángulos de visión distintos; sobre una nube, que está elevada, hay paralaje. A 20 m:
\[R_8 = \frac{B8}{B8A},\quad R_7 = \frac{B7}{B8A},\qquad \mathrm{CDI} = \frac{V(R_7) - V(R_8)}{V(R_7) + V(R_8)}\]
con \(V\) la varianza en una ventana de 7 × 7. Es nube si CDI < −0.5, con crecimiento de región hasta −0.25 y erosión de un píxel, en esta adaptación. Las clases de nube (8, 9) y cirro (10) se conservan en la máscara si falta el CDI o si confirma nube. En otro caso pueden recuperarse como superficie brillante, sujetas al resto de los filtros. Simplificación: B08 se lleva a 20 m con la media de 2 × 2 en lugar de la deconvolución del artículo.</li>
<li><b>Adaptación de la prueba de nube potencial de Fmask a reflectancia de superficie</b> (Zhu y Woodcock, 2012), sin las pruebas térmicas que Sentinel-2 no permite: \(\rho_{12} > 0.03\), NDVI < 0.8, NDSI < 0.8, blancura \(\sum_{b\in\{2,3,4\}}|\rho_b - \bar\rho|/\bar\rho < 0.7\), HOT \(\rho_2 - 0.5\,\rho_4 - 0.08 > 0\) y \(\rho_8/\rho_{11} > 0.75\). Atrapa los núcleos de cúmulos; la arena no pasa la prueba HOT porque su rojo es mayor que su azul.</li>
<li><b>Prueba multitemporal</b> inspirada en Hagolle et al. (2010). El mínimo del periodo y el corte fijo son criterios de esta herramienta. Dentro de cada periodo, una observación cuyo azul supera en más de 0.03 al mínimo de las observaciones útiles de ese píxel se descarta como nube o bruma. Necesita dos o más observaciones. También puede excluir suelo nuevo si varía su reflectancia.</li>
</ol>
<p>Alrededor de lo excluido por nubes y sombras se quita un búfer (30 m por defecto), con la transformada de distancia euclidiana exacta (Felzenszwalb y Huttenlocher, 2012). Las sombras de nube que Sen2Cor no detecta no tienen prueba propia: el NDVI es un cociente y cambia poco en sombra, y la mediana de varias fechas las diluye.</p>
<p>Esta combinación se probó en Yutzupino (Napo) con las pasadas del 11 ene 2022 (cúmulos sin marcar) y del 5 feb 2022 (arena marcada como nube): ver la sección 8.</p>

<h3>3. Compuesto de mediana</h3>
<p>Para cada periodo, banda por banda, se toma la mediana de las observaciones con bandas completas por píxel (con número par, la media de las dos centrales redondeada a una unidad de reflectancia por diez mil). El compuesto tapa las nubes de cada fecha con las otras y reduce el ruido. La capa «Observaciones» muestra cuántas fechas útiles tiene cada píxel. Las dos colecciones y las distintas líneas base pueden diferir algo en reflectancia; los índices normalizados atenúan esa diferencia.</p>

<h3>4. Índices</h3>
\[\mathrm{NDVI} = \frac{\rho_8 - \rho_4}{\rho_8 + \rho_4}\ \text{(Rouse et al., 1974)},\qquad \mathrm{NBR} = \frac{\rho_8 - \rho_{12}}{\rho_8 + \rho_{12}}\ \text{(Key y Benson, 2006)}\]
\[\mathrm{MNDWI} = \frac{\rho_3 - \rho_{11}}{\rho_3 + \rho_{11}}\ \text{(Xu, 2006)}\]
<p>La diferencia que se umbraliza es \(\Delta = I_{\text{después}} - I_{\text{antes}}\) con el índice elegido (NDVI por defecto).</p>

<h3>5. Umbral de cambio</h3>
<p>Detección por diferencia de imágenes (Singh, 1989; Lu et al., 2004). Se usan píxeles con datos en los dos periodos. El método determina dónde se calcula el corte.</p>
<ul>
<li><b>Robusto (por defecto):</b> \(\Delta \le \tilde\Delta - k\,\hat\sigma\), con \(\tilde\Delta\) la mediana y \(\hat\sigma = 1.4826\,\mathrm{MAD}\), una estimación de dispersión que supone una mayoría estable (Rousseeuw y Croux, 1993). Leys et al. (2013) recomiendan k entre 2.5 y 3; se usa k = 3. Si cambia la mayor parte de la zona, el corte puede ocultar incluso todo el cambio. Incluye terreno estable y comprueba el resultado con otro corte.</li>
<li><b>Referencia estable independiente.</b> Si sospechas que cambió la mayoría, señala fuera de la zona una superficie que sepas estable, con vegetación y ciclo estacional comparables. Decide dónde antes de ajustar el corte. Se usa la misma fórmula robusta, calculada solo en esa referencia. Se leen las mismas escenas aceptadas para la zona y se exige al menos un 2 % útil por pasada en la referencia. Solo participan los píxeles con vegetación inicial (NDVI igual o superior al límite inicial), sin agua al inicio (MNDWI igual o inferior al límite de agua) y con datos de ambos periodos. Se incluyen también las caídas fuertes para evitar sesgar el corte. El recuento y el tamaño mínimo de parche se aplican exclusivamente a la zona de estudio.
<p>Como precaución se requieren 50 píxeles aptos, un corte no positivo y que menos de la mitad pase a NDVI de suelo o agua. Son límites operativos. La estabilidad debe comprobarse aparte. Si la dispersión es cero, variar k no cambia el corte. Una estación distinta puede simular una pérdida generalizada. Compara con el robusto local, Otsu y el corte fijo en la tabla, con igual tamaño mínimo de parche. Valida las hipótesis con una muestra independiente.</p></li>
<li><b>Otsu (1979):</b> el umbral que maximiza la varianza entre clases del histograma. Solo es fiable si el histograma tiene dos grupos claros; la página muestra la separabilidad η y avisa si es baja. Si toda la zona cambia, puede dividir un único grupo aunque la separabilidad parezca alta. Contrasta el mapa con las imágenes.</li>
<li><b>Fijo:</b> un valor que elijas.</li>
</ul>
<p>Además del umbral, un píxel solo cuenta como pérdida si:</p>
<ul>
<li>tenía vegetación antes: \(\mathrm{NDVI}_{\text{antes}} \ge 0.5\), un criterio adaptado de Sobrino et al. (2004) para emisividad en Landsat, sin calibración local;</li>
<li>y después ya no la tiene, \(\mathrm{NDVI}_{\text{después}} < 0.5\), o hay agua nueva. Esta condición puede reducir el efecto de la bruma, pero no lo elimina.</li>
</ul>

<h3>6. Tipo de cambio</h3>
<p>Reglas sobre los píxeles de pérdida, en este orden. Son hipótesis para interpretar, no una clasificación verificada:</p>
<ol>
<li><b>Agua nueva</b> (pozas, posible minería aluvial): \(\mathrm{MNDWI}_{\text{después}} > 0\) y \(\mathrm{MNDWI}_{\text{antes}} \le 0\) (Xu, 2006).</li>
<li><b>Suelo desnudo nuevo</b>: \(\mathrm{NDVI}_{\text{después}} < 0.2\), criterio también adaptado de Sobrino et al. (2004). Si la pendiente es de 20° o más es <b>posible deslizamiento</b>. La pendiente sale de AWS Terrain Tiles (en tierra, SRTM de ~30 m) muestreado a 30 m, con el método de Horn (1981). El umbral de 20° es un criterio práctico ajustable, no un valor publicado: tala, vías y minas también pueden estar en ladera.</li>
<li><b>Pérdida parcial de vegetación</b>: el resto (NDVI después entre 0.2 y 0.5): cultivos o pastos nuevos, suelo con algo de vegetación, bordes de parches.</li>
</ol>
<p>Luego se agrupan los píxeles de pérdida en parches (8 vecinos) y se quitan los menores que la unidad mínima de mapeo (0.3 ha por defecto, con el número mínimo de píxeles redondeado hacia arriba tras corregir el área), lo que elimina píxeles sueltos por ruido o desfase de georreferencia entre fechas.</p>
<p><b>Bajó y sigue verde.</b> Aparte de la pérdida, la página señala la vegetación cuya diferencia pasa el umbral y cuyo NBR cayó 0.1 o más, pero que después conserva \(\mathrm{NDVI}_{\text{después}} \ge 0.5\). Es lo que deja una tala que ya rebrota, y también un pasto, un cultivo o un daño parcial. El corte de 0.1 es el menor de Key y Benson (2006): por debajo consideran la vegetación sin cambios. Se usa el NBR porque el verdor vuelve antes que la estructura: tras incendios en bosques de Australia, el NDVI regresa a su valor en 3 a 5 años y el NBR en 8 a 10 (Hislop et al., 2018). Los parches se miden junto con la pérdida que tocan. <b>No suma al total</b>, porque no se sabe cuál de esas cosas es sin mirar la imagen.</p>

<h3>7. Área e incertidumbre</h3>
<p>El área del mapa es el número de píxeles por el área real del píxel. Ese conteo arrastra los errores de omisión y comisión, así que la página da dos medidas de incertidumbre:</p>
<ul>
<li><b>Sensibilidad al umbral</b>: el área sin filtrar por tamaño mínimo con k ± 0.5 (o el umbral ± 0.5 σ̂). No es un intervalo de confianza: dice cuánto depende el resultado de una decisión.</li>
<li><b>Estimación con una muestra</b> (sección <i>La prueba</i>), la buena práctica de Olofsson et al. (2014). Los estratos son las clases del mapa (cambio y sin cambio, con pesos \(W_i\) = fracción del área). Se revisa a mano una muestra aleatoria estratificada y, con la matriz de error \(n_{ij}\) (mapa \(i\), referencia \(j\)):
\[\hat p_{ij} = W_i\,\frac{n_{ij}}{n_{i\cdot}},\qquad \hat A_j = A_{\text{total}} \sum_i \hat p_{ij},\qquad S(\hat p_{\cdot j}) = \sqrt{\sum_i W_i^2\,\frac{\frac{n_{ij}}{n_{i\cdot}}\left(1 - \frac{n_{ij}}{n_{i\cdot}}\right)}{n_{i\cdot} - 1}}\]
y el intervalo habitual al 95 % es \(\hat A_j \pm 1.96\,A_{\text{total}}\,S(\hat p_{\cdot j})\). Ese intervalo supone normalidad y falla cuando casi no hay omisiones en la muestra del estrato sin cambio, que es enorme: en simulaciones con 77 ha de cambio en 13 500 ha y 50 + 100 puntos solo contiene el área real el 63 % de las veces, y en más de la mitad da un límite negativo. Por eso la página muestra un intervalo de credibilidad condicionado al modelo, distinto del intervalo de confianza de diseño. Para cada clase, cada proporción \(n_{ij}/n_{i\cdot}\) se sortea de una \(\mathrm{Beta}(n_{ij}+\tfrac12,\ n_{i\cdot}-n_{ij}+\tfrac12)\) (previa de Jeffreys, recomendada por Brown et al., 2001, para muestras pequeñas), se propaga al área y se toman los percentiles 2.5 y 97.5; en esas mismas simulaciones contiene el área real el 98 %. La exactitud del usuario es \(n_{ii}/n_{i\cdot}\), la del productor \(\hat p_{jj}/\hat p_{\cdot j}\) con la varianza de la ecuación 7 de Olofsson et al. (2014; de Card, 1982), y la global \(\sum_j \hat p_{jj}\). El tamaño de muestra sale de \(n = \left(\sum_i W_i S_i / S(\hat O)\right)^2\) con \(S_i = \sqrt{U_i(1 - U_i)}\) (Cochran, 1977) y se asegura un mínimo por estrato porque el cambio es raro. La muestra se sortea con un algoritmo de reservorio (Vitter, 1985).</li>
</ul>

<h3>8. Verificación</h3>
<ul id="verificacion">
<li><b>Estimador de área.</b> Con la matriz y las áreas del ejemplo de Olofsson et al. (2014, tabla 8) la página reproduce sus resultados: deforestación 21 158 ± 6 158 ha, ganancia de bosque 11 686 ± 3 756 ha, bosque estable 285 770 ± 15 510 ha y no bosque estable 581 386 ± 16 282 ha; tamaño de muestra 641. La varianza de la exactitud del productor sigue la misma fórmula que el paquete <code>mapaccuracy</code> de R.</li>
<li><b>Lectura de datos.</b> Desplazamiento de reflectancia comprobado con los ND, por colección, línea base y marca del catálogo (sección 1). Lectura de ventanas contra la lectura directa de geotiff.js; malla, máscara de la zona, reproyección y áreas con casos sintéticos (pruebas automáticas).</li>
<li><b>Ráster a polígonos.</b> El área de cada polígono exportado coincide con su número de píxeles; anillos exteriores antihorarios y agujeros horarios (RFC 7946); los píxeles que solo se tocan en diagonal no generan anillos que se crucen.</li>
<li><b>Caso real: minería en Yutzupino (Napo).</b> Con el ejemplo de la página (22.75 km² alrededor de la confluencia del Jatunyacu y el Anzu; antes, 6 pasadas de septiembre y octubre de 2021; después, 6 pasadas de abril a septiembre de 2022) la herramienta marca 60.3 ha en 37 parches: 31.8 de suelo desnudo nuevo, 3.3 de agua nueva y 25.2 de pérdida parcial (corrida del 20 de diciembre de 2026; si Earth Search cambia su catálogo las cifras pueden moverse un poco), casi todo en el frente minero entre los brazos del río. MAAP #151 (Villacís et al., 2022) reportó 70 ha nuevas entre octubre de 2021 y enero de 2022, y 6 más en enero, con imágenes Planet de 3 a 5 m. No miden lo mismo: aquí solo cuenta lo que tenía vegetación antes (la minería sobre playas ya desnudas no entra), los píxeles de 10 m pierden los bordes y parte de la zona quedó sin datos. La ubicación y el orden de magnitud coinciden.</li>
<li><b>Minería en el río Punino (Napo y Orellana), contra dos mapas ajenos.</b> En 149 km², de agosto a diciembre de 2022 frente a los mismos meses de 2023, la página marca 441 ha. Las detecciones anuales de Amazon Mining Watch (Earth Genome, versión 3.2–3.7) marcan minería nueva ahí en 2023 en 62 recuadros de unos 480 m: en los 62 la página marca al menos 1 ha. El 85 % de lo marcado cae en esos recuadros o en pérdida de Hansen de 2022 o 2023, y el 95 % si se admiten 30 m de diferencia. MAAP #206 da 784 ha para todo el Punino en 2023, con imágenes Planet y sin publicar el límite de su zona, así que las cifras no se pueden restar.</li>
<li><b>Lo que se le escapa, y lo que ahora se señala aparte.</b> En esa misma zona, de las 430 ha que Hansen marca como perdidas en 2023 la página ve 239 como pérdida (56 %). Otro 24 % sale en «bajó y sigue verde», así que entre las dos cosas cubre el 80 %. Casi todo el resto (15 %) no cae más que el umbral entre los dos periodos: puede ser rebrote completo o borde del píxel de 30 m de Hansen. Esa capa aparte suma 318 ha en la zona, y 194 están fuera de lo que Hansen marca en 2022 y 2023. Se cruzaron con otro mapa, el de bosques húmedos tropicales del JRC (TMF; Vancutsem et al., 2021), hecho con Landsat:</li></ul>
<table class="tabla"><thead><tr><th>Fuera de Hansen 2022–23</th><th class="num">La capa (194 ha)</th><th class="num">El resto de la zona</th></tr></thead><tbody>
<tr><td>Tala o daño de 2022 a 2024 en TMF, o Hansen 2024</td><td class="num">29 %</td><td class="num">5 %</td></tr>
<tr><td>A menos de 30 m de uno de esos eventos</td><td class="num">45 %</td><td class="num">9 %</td></tr>
<tr><td>Abierto desde antes de 2022, o a 30 m</td><td class="num">18 %</td><td class="num">13 %</td></tr>
<tr><td>Nada en ninguno de los dos mapas</td><td class="num">8 %</td><td class="num">73 %</td></tr>
</tbody></table>
<p>Tres cuartas partes tocan un cambio que otro mapa también ve. Pero son sobre todo bordes y terreno que ya se usaba, no bosque talado de nuevo, así que siguen sin sumarse al total.</p>
<ul>
<li><b>Fincas cerca de Lago Agrio: aquí el total se queda muy corto.</b> En 149 km² (entre 76.995° y 76.885° O y entre 0.103° y 0.213° N), de mediados de junio a octubre de 2022 frente a los mismos meses de 2023, la página marca 117 ha de pérdida y 826 ha que bajaron y siguen verdes. De las 317 ha que Hansen da para 2023 ve <b>solo el 9 % como pérdida</b>, y el 51 % si se cuenta la capa aparte; donde Hansen y TMF coinciden en 2023 (101 ha), el 13 y el 68 %. El motivo se ve en las imágenes: el 88 % de lo que Hansen da por perdido en 2023 tiene NDVI de 0.5 o más en el segundo periodo, y en el Punino, donde la minería deja el suelo desnudo, solo el 43 %. Si la capa aparte es mayor que la pérdida, la página lo avisa.</li>
<li><b>Imágenes de 2022 mal marcadas, otra zona.</b> En esa zona 2 de las 6 imágenes de 2022 traían la marca equivocada (sección 1). Sin la corrección, la página daba 20 ha de pérdida y 86 ha en la capa aparte, y de la pérdida de Hansen de 2023 veía el 2 y el 5 %. Con dos bastaba: el filtro de bruma compara cada fecha con la más oscura, así que tomaba esas dos como buenas y descartaba las otras cuatro.</li>
<li><b>Bosque casi sin cambios.</b> Con las mismas fechas, en 123 km² de selva del este de Ecuador (entre 76.30° y 76.20° O y entre 1.00° y 0.90° S) marca 0 ha de pérdida. En «bajó y sigue verde» salen 10.5 ha, el 0.09 % de la zona, y 4.3 de ellas son pérdida de Hansen de 2023. Esta prueba descubrió el error de brillo de la sección 1: antes de corregirlo, una sola imagen mal marcada llenaba esa capa con 771 ha falsas.</li>
<li><b>Exactitud con una muestra.</b> En un área mayor alrededor de Puerto Napo (136 km², mismos periodos, 76.7 ha marcadas) revisé a ojo 150 puntos de una muestra estratificada (50 en el cambio y 100 fuera) en los compuestos antes y después, sin ver a qué estrato pertenecía cada punto; 6 quedaron como «no se puede saber». Exactitud del usuario del cambio: 0.89, IC 95 % de 0.78 a 0.96 (5 de 46 puntos eran falsas alarmas); sin cambio, 0.99. Solo 1 de 98 puntos fuera del cambio tenía pérdida, pero como ese estrato es 177 veces más grande, el área corregida queda muy incierta (207 ha, IC 95 % de 82 a 704) y la exactitud del productor casi sin acotar (0.33, de 0.10 a 0.82). La comisión está medida; la omisión no, y para acotarla hace falta una muestra mucho mayor fuera del cambio. La revisión no es independiente: la hice yo con las mismas imágenes de 10 m.</li>
<li><b>Hansen et al.</b> En el ejemplo de Yutzupino los dos mapas coinciden en 6.0 ha; Hansen marca 59 ha más (sobre todo talas pequeñas que ya reverdecieron en el periodo después o de fines de 2022) y no marca la mina, que está en islas de río sin cobertura arbórea alta.</li>
</ul>

<h3>9. Límites</h3>
<ul>
<li>Solo óptico. Sentinel-1 (radar, que ve a través de las nubes) no está: en Earth Search sus datos son de pago por solicitud y en Microsoft Planetary Computer piden cuenta, así que no se pueden leer gratis desde una página estática.</li>
<li>Con nubes persistentes puede no haber ninguna observación útil de un sitio en todo un periodo (le pasa a Yutzupino en enero y febrero de 2022): esos píxeles quedan «sin datos», no «sin cambio».</li>
<li>Los umbrales están pensados para pérdida de vegetación densa a suelo o agua. En zonas de fincas y rebrote rápido ven una parte pequeña de la tala (9 % cerca de Lago Agrio). No sirven para degradación, tala selectiva, incendios de sotobosque ni zonas áridas.</li>
<li>Sen2Cor, Fmask y el CDI se diseñaron para escenas completas; aquí se aplican en zonas pequeñas, sin las pruebas que necesitan la escena entera (por ejemplo, la proyección geométrica de sombras de Fmask).</li>
<li>El desfase de georreferencia entre fechas de Sentinel-2 es de una fracción de píxel; la unidad mínima de mapeo quita casi todos los falsos cambios en los bordes, pero no todos.</li>
<li>El área de los parches pequeños tiene un error relativo grande por el tamaño del píxel (10 m).</li>
</ul>

<h3>Referencias</h3>
<ol class="referencias">
<li>Brown, L. D., Cai, T. T., y DasGupta, A. (2001). Interval estimation for a binomial proportion. <i>Statistical Science</i>, 16(2), 101–133. https://doi.org/10.1214/ss/1009213286</li>
<li>Card, D. H. (1982). Using known map category marginal frequencies to improve estimates of thematic map accuracy. <i>Photogrammetric Engineering and Remote Sensing</i>, 48(3), 431–439.</li>
<li>Cochran, W. G. (1977). <i>Sampling techniques</i> (3.ª ed.). Wiley.</li>
<li>Drusch, M., et al. (2012). Sentinel-2: ESA's optical high-resolution mission for GMES operational services. <i>Remote Sensing of Environment</i>, 120, 25–36. https://doi.org/10.1016/j.rse.2011.11.026</li>
<li>Earth Genome (2024). <i>Amazon Mining Watch: gold mine detector</i>, detecciones 2018–2024, conjunto 48px v3.2–3.7. <a href="https://github.com/earthrise-media/mining-detector" target="_blank" rel="noopener">github.com/earthrise-media/mining-detector</a>.</li>
<li>Felzenszwalb, P. F., y Huttenlocher, D. P. (2012). Distance transforms of sampled functions. <i>Theory of Computing</i>, 8, 415–428. https://doi.org/10.4086/toc.2012.v008a019</li>
<li>Folhadella, A. (2024). <i>Rapid expansion of illegal mining in Ecuadorian Amazon</i> (MAAP #206). Amazon Conservation y EcoCiencia.</li>
<li>Frantz, D., Haß, E., Uhl, A., Stoffels, J., y Hill, J. (2018). Improvement of the Fmask algorithm for Sentinel-2 images: Separating clouds from bright surfaces based on parallax effects. <i>Remote Sensing of Environment</i>, 215, 471–481. https://doi.org/10.1016/j.rse.2018.04.046</li>
<li>Hagolle, O., Huc, M., Villa Pascual, D., y Dedieu, G. (2010). A multi-temporal method for cloud detection, applied to FORMOSAT-2, VENµS, LANDSAT and SENTINEL-2 images. <i>Remote Sensing of Environment</i>, 114(8), 1747–1755. https://doi.org/10.1016/j.rse.2010.03.002</li>
<li>Hansen, M. C., et al. (2013). High-resolution global maps of 21st-century forest cover change. <i>Science</i>, 342(6160), 850–853. https://doi.org/10.1126/science.1244693 (datos: Global Forest Change 2000–2024, v1.12, CC BY 4.0).</li>
<li>Hislop, S., Jones, S., Soto-Berelov, M., Skidmore, A., Haywood, A., y Nguyen, T. H. (2018). Using Landsat spectral indices in time-series to assess wildfire disturbance and recovery. <i>Remote Sensing</i>, 10(3), 460. https://doi.org/10.3390/rs10030460</li>
<li>Horn, B. K. P. (1981). Hill shading and the reflectance map. <i>Proceedings of the IEEE</i>, 69(1), 14–47. https://doi.org/10.1109/PROC.1981.11918</li>
<li>Key, C. H., y Benson, N. C. (2006). Landscape assessment (LA): Sampling and analysis methods. En <i>FIREMON: Fire effects monitoring and inventory system</i> (Gen. Tech. Rep. RMRS-GTR-164-CD). USDA Forest Service.</li>
<li>Leys, C., Ley, C., Klein, O., Bernard, P., y Licata, L. (2013). Detecting outliers: Do not use standard deviation around the mean, use absolute deviation around the median. <i>Journal of Experimental Social Psychology</i>, 49(4), 764–766. https://doi.org/10.1016/j.jesp.2013.03.013</li>
<li>Lu, D., Mausel, P., Brondízio, E., y Moran, E. (2004). Change detection techniques. <i>International Journal of Remote Sensing</i>, 25(12), 2365–2401. https://doi.org/10.1080/0143116031000139863</li>
<li>Main-Knorn, M., Pflug, B., Louis, J., Debaecker, V., Müller-Wilm, U., y Gascon, F. (2017). Sen2Cor for Sentinel-2. <i>Proc. SPIE</i>, 10427, 1042704. https://doi.org/10.1117/12.2278218</li>
<li>Olofsson, P., Foody, G. M., Herold, M., Stehman, S. V., Woodcock, C. E., y Wulder, M. A. (2014). Good practices for estimating area and assessing accuracy of land change. <i>Remote Sensing of Environment</i>, 148, 42–57. https://doi.org/10.1016/j.rse.2014.02.015</li>
<li>Otsu, N. (1979). A threshold selection method from gray-level histograms. <i>IEEE Transactions on Systems, Man, and Cybernetics</i>, 9(1), 62–66. https://doi.org/10.1109/TSMC.1979.4310076</li>
<li>Rouse, J. W., Haas, R. H., Schell, J. A., y Deering, D. W. (1974). Monitoring vegetation systems in the Great Plains with ERTS. En <i>Third ERTS Symposium</i>, NASA SP-351, 309–317.</li>
<li>Rousseeuw, P. J., y Croux, C. (1993). Alternatives to the median absolute deviation. <i>Journal of the American Statistical Association</i>, 88(424), 1273–1283. https://doi.org/10.1080/01621459.1993.10476408</li>
<li>Singh, A. (1989). Digital change detection techniques using remotely-sensed data. <i>International Journal of Remote Sensing</i>, 10(6), 989–1003. https://doi.org/10.1080/01431168908903939</li>
<li>Snyder, J. P. (1987). <i>Map projections: A working manual</i> (USGS Professional Paper 1395). https://doi.org/10.3133/pp1395</li>
<li>Sobrino, J. A., Jiménez-Muñoz, J. C., y Paolini, L. (2004). Land surface temperature retrieval from LANDSAT TM 5. <i>Remote Sensing of Environment</i>, 90(4), 434–440. https://doi.org/10.1016/j.rse.2004.02.003</li>
<li>Vancutsem, C., Achard, F., Pekel, J.-F., Vieilledent, G., Carboni, S., Simonetti, D., Gallego, J., Aragão, L. E. O. C., y Nasi, R. (2021). Long-term (1990–2019) monitoring of forest cover changes in the humid tropics. <i>Science Advances</i>, 7(10), eabe1603. https://doi.org/10.1126/sciadv.abe1603 (datos: Tropical Moist Forest, Comisión Europea, JRC, versión 2025, con cambios hasta ese año; copia de Epoch en Source Cooperative).</li>
<li>Villacís, S., Ochoa, J., Borja, M. O., Josse, C., Finer, M., y Mamani, N. (2022). <i>Minería ilegal en la Amazonía ecuatoriana</i> (MAAP #151). Amazon Conservation y EcoCiencia.</li>
<li>Vitter, J. S. (1985). Random sampling with a reservoir. <i>ACM Transactions on Mathematical Software</i>, 11(1), 37–57. https://doi.org/10.1145/3147.3165</li>
<li>Xu, H. (2006). Modification of normalised difference water index (NDWI) to enhance open water features in remotely sensed imagery. <i>International Journal of Remote Sensing</i>, 27(14), 3025–3033. https://doi.org/10.1080/01431160600589179</li>
<li>Zhu, Z., y Woodcock, C. E. (2012). Object-based cloud and cloud shadow detection in Landsat imagery. <i>Remote Sensing of Environment</i>, 118, 83–94. https://doi.org/10.1016/j.rse.2011.10.028</li>
</ol>
`;
  function pintar(cont) {
    if (pintado) return;
    cont.innerHTML = H;
    if (window.renderMathInElement) window.renderMathInElement(cont, { delimiters: [{ left: "\\[", right: "\\]", display: true }, { left: "\\(", right: "\\)", display: false }], throwOnError: false });
    cont.querySelectorAll(".katex-display").forEach(function (formula) { formula.tabIndex = 0; });
    pintado = true;
  }
  window.CS.metodologia = { pintar: pintar, html: H };
})();
