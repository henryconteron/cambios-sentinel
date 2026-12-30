# Cambios

Lo más reciente va primero. En negrita, lo que puede cambiar un resultado anterior.

## Sin publicar

- **Algunas imágenes de marzo a octubre de 2022 se leían con el brillo mal.** El catálogo dice de ellas que falta restar un ajuste que ya viene restado, y la página lo restaba otra vez. Donde una de esas imágenes pesaba en la mediana, el NDVI salía demasiado alto y podía aparecer un cambio falso. Ahora la página lo mide en la vegetación de cada imagen y avisa cuáles corrigió. Una imagen que no se puede comprobar no se usa. El ejemplo de Yutzupino no tiene ninguna y no cambia.
- Probado en otra zona, fincas cerca de Lago Agrio: ve como pérdida solo el 9 % de lo que Hansen da para 2023, y el 51 % contando «Bajó y sigue verde». La página avisa ahora cuando esa capa es mayor que la pérdida, porque ahí el total se queda corto.
- «Bajó y sigue verde» se comparó con el mapa de bosques húmedos del JRC: tres cuartas partes de lo que Hansen no marcaba tocan un cambio que ese mapa sí ve. Son sobre todo bordes y terreno en uso, así que sigue sin sumarse al total.
- Capa nueva, aparte del total: **«Bajó y sigue verde»**. Señala vegetación que cayó y después conserva verdor, como una tala que ya rebrota, un pasto, un cultivo o un daño parcial. En el Punino, lo que cubre de la pérdida de Hansen de 2023 pasa de 56 a 80 %. Sale en el mapa, los resultados, el informe, el CSV y el GeoTIFF (valor 5). Las hectáreas de pérdida no cambian. En selva casi sin cambios la capa marca el 0.09 % de la zona.
- Un corte breve de la conexión ya no pierde todo el cálculo: cada lectura que falla se repite hasta tres veces.
- Primera comparación con mapas hechos por otros, en la minería del río Punino, y una prueba en selva sin cambios. Los resultados y lo que se le escapa están en Cómo se calcula. El cálculo no cambia.

## 2026-12-29

- La página abre sin conexión después de la primera visita y se puede instalar en el celular o en el computador.
- **El tamaño mínimo de parche se cumple de verdad.** Antes entraban parches un poco menores que el anunciado. En el ejemplo de Yutzupino el área pasa de 60.30 a 59.70 ha, porque dos parches medían 0.2993 ha y el mínimo es 0.3 ha.
- **El CSV ya no suma como «sin datos» la superficie que queda fuera de tu zona.** En Yutzupino daba 125.6 ha y son 37.4 ha.
- **Cada píxel usa todas sus bandas de la misma imagen.** Donde la zona cruza dos teselas podían mezclarse.
- Referencia estable, opcional. Si cambió casi toda tu zona, puedes elegir aparte un terreno que no cambió para fijar el corte. La página avisa cuando hace falta.
- Una zona con contornos que se cruzan, huecos mal puestos o coordenadas fuera de rango se rechaza y se conserva la anterior.
- El enlace incluye las zonas de varios polígonos y la referencia. Antes las omitía.
- Al abrir un enlace, tu zona guardada queda intacta.
- La muestra de revisión se comprueba punto por punto al abrir un CSV. Una muestra de otro mapa se rechaza.
- Se avisa cuando el catálogo entrega escenas incompletas o el periodo pasa del último año de Hansen.
- El área se escribe con dos decimales y como posible pérdida. Cada parche es una hipótesis que hay que revisar.
- Con las mismas imágenes completas, el corte y las clases son los mismos que antes.

## 2026-12-26

- El dibujo de Las imágenes muestra primero las fechas que se comparan. Antes enseñaba las ocho primeras y podía dejar fuera algunas de las usadas. El cálculo no cambia.

## 2026-12-25

- Inicio con cinco fichas (la zona, las fechas, las imágenes, el cambio y la prueba), cada una con un dibujo que sale de los datos. Las secciones completas siguen el mismo orden y color.
- La zona se puede poner con un punto y un tamaño, sin abrir el mapa. También se dibuja en el mapa o se abre desde un archivo.
- La prueba con una muestra se responde desde la ficha, punto por punto.
- Informe con lo que haya, incluso solo la zona, en PDF o texto.
- La zona, las fechas y los parámetros se guardan en el navegador. Antes quedaban en la dirección; esos enlaces siguen abriendo.
- Al cambiar de zona se quita el resultado anterior, que era de otra zona. La detección no cambia.

## 2026-12-23

- **El intervalo del área en «Validar con una muestra» cambia.** La fórmula ± 1.96 errores estándar cubría bastante menos del 95 % cuando la muestra casi no encuentra cambio fuera de lo marcado, y podía dar un límite negativo. Ahora se usa un intervalo con previa de Jeffreys (Brown et al., 2001). El área estimada es la misma.

## 2026-12-21

- Avisa cuando el umbral robusto deja fuera un cambio extenso y propone alternativas.
- Vista en celular sin desbordes.
- Política de seguridad de contenido en la página y pruebas automáticas en cada cambio.
