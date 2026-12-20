/* Genera una respuesta STAC mínima de Earth Search para las pruebas de interfaz (Yutzupino, tesela 17MRU),
 * con los ítems reales de sentinel-2-l2a listados por la API el 20 dic 2026. Los ND de estas versiones ya
 * traen restado el desplazamiento (earthsearch:boa_offset_applied = true). */
"use strict";
const fs = require("fs"), path = require("path");
const ids = [
  "S2A_17MRU_20210903_1_L2A:24", "S2A_17MRU_20210913_1_L2A:32", "S2B_17MRU_20210928_1_L2A:31", "S2A_17MRU_20211013_1_L2A:20",
  "S2B_17MRU_20211018_1_L2A:39", "S2A_17MRU_20211023_1_L2A:48", "S2B_17MRU_20211107_1_L2A:39",
  "S2B_17MRU_20220426_0_L2A:36", "S2A_17MRU_20220501_0_L2A:52", "S2B_17MRU_20220615_0_L2A:54", "S2B_17MRU_20220715_0_L2A:49",
  "S2A_17MRU_20220908_0_L2A:3", "S2A_17MRU_20220918_0_L2A:15"
];
const BANDAS = { blue: "B02", green: "B03", red: "B04", nir: "B08", swir16: "B11", swir22: "B12", scl: "SCL", rededge3: "B07", nir08: "B8A" };
const feats = ids.map(s => {
  const [id, nubes] = s.split(":"), d = id.split("_")[2], y = d.slice(0, 4), m = String(+d.slice(4, 6));
  const base = `https://sentinel-cogs.s3.us-west-2.amazonaws.com/sentinel-s2-l2a-cogs/17/M/RU/${y}/${m}/${id}/`;
  const assets = {};
  for (const k in BANDAS) assets[k] = { href: base + BANDAS[k] + ".tif", "raster:bands": [k === "scl" ? { nodata: 0, data_type: "uint8", spatial_resolution: 20 } : { nodata: 0, data_type: "uint16", scale: 0.0001, offset: -0.1, spatial_resolution: ["blue", "green", "red", "nir"].includes(k) ? 10 : 20 }] };
  return {
    type: "Feature", id, collection: "sentinel-2-l2a",
    geometry: { type: "Polygon", coordinates: [[[-78.3, -0.9], [-77.3, -0.9], [-77.3, -1.9], [-78.3, -1.9], [-78.3, -0.9]]] },
    properties: { datetime: `${y}-${d.slice(4, 6)}-${d.slice(6, 8)}T15:43:30Z`, platform: id.startsWith("S2A") ? "sentinel-2a" : "sentinel-2b", "s2:mgrs_tile": "17MRU", "proj:epsg": 32717, "eo:cloud_cover": +nubes, "s2:processing_baseline": id.endsWith("_1_L2A") ? "05.00" : "04.00", "s2:sequence": id.split("_")[3], "earthsearch:boa_offset_applied": true },
    assets
  };
});
fs.writeFileSync(path.join(__dirname, "stac_yutzupino.json"), JSON.stringify({ type: "FeatureCollection", features: feats }));
console.log(feats.length + " ítems");
