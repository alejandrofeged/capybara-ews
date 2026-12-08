/**
 * h-precompute-export.js
 * ===========================================================================
 * Compute the EXPLICIT embedding heterogeneity H once, as a batch task, and
 * store it as an Earth Engine asset that integrated-multihazard-model-v3.js
 * reads through V3.hAsset.
 *
 * WHY A SEPARATE SCRIPT. The explicit estimator is the validated one
 * (Spearman +0.829 against cerros_hetero_clean.tif; the pyramid shortcut the
 * model used scores -0.002). But it has to read every 10 m pixel, and the
 * interactive map gives up: v3 timed out at 250 m over 24,550 km2. A batch
 * export has no such limit. H depends only on the embedding year and the
 * grid, not on the forecast, so it is computed once per AOI and reused.
 *
 * NOT YET RUN. Syntax-checked only. Start with the default below
 * (Cundinamarca, 250 m), which is the smallest case that failed interactively.
 * A whole country is far heavier and may need hours or may fail; if it fails,
 * send the error text.
 *
 * HOW TO USE
 *   1. Set the AOI and hetScale below. hetScale MUST equal what the model
 *      prints for that AOI ("Embedding heterogeneity grid: N m"):
 *        under 20,000 km2 -> 100 | under 100,000 -> 250 | under 500,000 -> 500
 *        under 2,000,000 -> 1000 | above -> 2000
 *   2. Run. Start the task in the Tasks tab.
 *   3. When it finishes, paste the printed asset id into V3.hAsset in the
 *      model and run the model on the SAME AOI.
 */

// ============================== CONFIGURATION ==============================
var CFG = {
  name: 'cundinamarca',           // used in the asset name, lowercase, no spaces
  country: 'Colombia',            // FAO GAUL ADM0_NAME, as in the model's selector
  admin1: 'Cundinamarca',         // FAO GAUL ADM1_NAME, or null for the whole country
  bbox: null,                     // [W, S, E, N] overrides country/admin1 if set
  hetScale: 250,
  embYear: 2024,                  // same as CFG.embYear in the model
  assetRoot: 'projects/tda-reserva/assets/'
};

// ============================== AOI ========================================
// Same boundaries the model uses, so the asset covers exactly the model's AOI.
var aoi;
if (CFG.bbox) {
  aoi = ee.Geometry.Rectangle(CFG.bbox, null, false);
} else if (CFG.admin1) {
  aoi = ee.FeatureCollection('FAO/GAUL_SIMPLIFIED_500m/2015/level1')
    .filter(ee.Filter.eq('ADM0_NAME', CFG.country))
    .filter(ee.Filter.eq('ADM1_NAME', CFG.admin1)).geometry();
} else {
  aoi = ee.FeatureCollection('FAO/GAUL_SIMPLIFIED_500m/2015/level0')
    .filter(ee.Filter.eq('ADM0_NAME', CFG.country)).geometry();
}

// ============================== BLOCK MEAN =================================
// Mean of the 10 m unit vectors over each hetScale block, taken per tile
// BEFORE mosaicking, while each tile still carries a valid projection.
// Done in two stages when the block is large: 10 m -> s1, then s1 -> hetScale.
// A mean of equal-sized block means is the mean, and neither stage has to hold
// more than a few hundred input pixels per output pixel, which is what keeps
// memory per tile bounded at 1000 m and above.
var s1 = (CFG.hetScale >= 500) ? 100 : (CFG.hetScale >= 250 ? 50 : CFG.hetScale);
if (CFG.hetScale % s1 !== 0) { throw 'hetScale must be a multiple of ' + s1; }

var col = ee.ImageCollection('GOOGLE/SATELLITE_EMBEDDING/V1/ANNUAL')
  .filterDate(CFG.embYear + '-01-01', (CFG.embYear + 1) + '-01-01')
  .filterBounds(aoi);

var blockMean = col.map(function (img) {
  var p = img.projection();
  var m = img.reduceResolution({reducer: ee.Reducer.mean(), maxPixels: 256})
             .reproject(p.atScale(s1));
  if (s1 < CFG.hetScale) {
    m = m.reduceResolution({reducer: ee.Reducer.mean(), maxPixels: 1024})
         .reproject(p.atScale(CFG.hetScale));
  }
  return m;
}).mosaic();

// H = 1 - |block mean vector|. 0 for a perfectly uniform block.
var H = ee.Image(1).subtract(blockMean.pow(2).reduce(ee.Reducer.sum()).sqrt())
          .rename('H').toFloat().clip(aoi);

// ============================== EXPORT =====================================
var assetId = CFG.assetRoot + 'H_explicit_' + CFG.name + '_' +
              CFG.hetScale + 'm_' + CFG.embYear;

Export.image.toAsset({
  image: H,
  description: 'H_explicit_' + CFG.name + '_' + CFG.hetScale + 'm',
  assetId: assetId,
  region: aoi,
  scale: CFG.hetScale,
  crs: 'EPSG:4326',
  maxPixels: 1e13,
  pyramidingPolicy: {'.default': 'mean'}
});

print('embedding tiles over the AOI:', col.size());
print('stages: 10 m -> ' + s1 + ' m' + (s1 < CFG.hetScale ? ' -> ' + CFG.hetScale + ' m' : ''));
print('Task queued. Start it in the Tasks tab.');
print('When it finishes, set in the model:   V3.hAsset = \'' + assetId + '\'');
print('and run the model on the same AOI (' +
      (CFG.bbox ? 'bbox' : (CFG.admin1 || CFG.country)) + ').');

Map.centerObject(aoi, 8);
Map.addLayer(ee.Image().byte().paint(ee.FeatureCollection([ee.Feature(aoi)]), 1, 2),
             {palette: ['0d3b66']}, 'AOI');
