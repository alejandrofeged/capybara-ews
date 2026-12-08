/**
 * bogota-moisture-monitor-v3.js
 * ============================================================================
 * Cerros Orientales moisture monitor, WeatherNext 3 edition.
 *
 * WHY v3 EXISTS (what WN3 actually fixes here, beyond "newer model"):
 *
 *  1. THE AOI WAS SMALLER THAN THE FORECAST PIXEL. The Cerros box is roughly
 *     39 x 55 km. GFS at 0.25 deg (~25 km) covers it with about 2 x 2 pixels,
 *     so "forecast rain over the Cerros" was an average of ~4 numbers and
 *     could not resolve the range at all. WN3 at 0.1 deg (~11 km) gives about
 *     4 x 5, and the 0.05 deg station heads give about 7 x 10. Only at that
 *     point is a spatial forecast field meaningful over this AOI.
 *
 *  2. UNCERTAINTY BECOMES REPORTABLE. WN3 ships precomputed p10/p50/p90 per
 *     variable. The w34 sitrep had to publish a hole where the forecast term
 *     should have been; with percentiles the honest output is a BAND
 *     ("6 / 18 / 41 mm") that propagates into a soil-moisture envelope, not a
 *     single number pretending to precision it does not have.
 *
 *  3. DEWPOINT ENABLES VPD. WN3 carries dewpoint, so vapour pressure deficit
 *     is computable. VPD is the physical driver of drying; wind and
 *     temperature on their own are proxies for it. This is the honest way to
 *     answer "should we include wind": wind belongs inside evaporative
 *     demand, not as a separate line on a moisture chart.
 *
 * FOUR EXPORTS:
 *   1. bogota_moisture_monitor    observed weekly ndwi / sm / precip (2015->)
 *   2. bogota_wn3_forecast        daily forecast: rain p10/mean/p90, T, Td,
 *                                 VPD, wind -- the forward term, with spread
 *   3. bogota_precip_climatology  1991-2020 weekly normals (RUN ONCE - if you
 *                                 already have this CSV, skip the task)
 *   4. bogota_structure_forecast  per-pixel sample crossing STATIC embedding
 *                                 heterogeneity with the DYNAMIC forecast.
 *                                 This is the phase-diagram input.
 *
 * ON EXPORT 4 -- READ BEFORE INTERPRETING:
 * Do NOT correlate H against forecast weather. The embedding is a static 2024
 * annual landscape signature; the forecast is next week. They share no time
 * axis, so a correlation coefficient between them is not a finding, it is a
 * confound (elevation, land use and urban proximity drive both).
 * What IS meaningful is the JOINT DISTRIBUTION, because it is the model's own
 * decomposition: priority = receptivity (dynamic) x size-potential (static).
 * Plotted as a phase diagram the quadrants are operational:
 *   low H  + dry forecast  -> homogeneous fuel about to arm      (act now)
 *   low H  + wet forecast  -> structural risk, not yet armed     (preseason)
 *   high H + dry forecast  -> will ignite, fires stay small      (monitor)
 *   high H + wet forecast  -> quiet
 * That is a descriptive joint distribution, not a claimed relationship.
 * ============================================================================
 */

var REGION = ee.Geometry.Rectangle([-74.30, 4.35, -73.95, 4.85]);   // Cerros Orientales
var YEAR_START = 2015, YEAR_END = 2026;
var CLIM_START = 1991, CLIM_END = 2020;
var FORECAST_DAYS = 10;        // WN3 synoptic inits reach 15 d; skill decays first
var EMB_YEAR      = 2024;
var HET_SCALE     = 100;       // AOI ~2100 km2 -> full detail is affordable
var SAMPLE_N      = 4000;      // points for the phase diagram

var now = ee.Date(Date.now());

// ============================================================================
// SOURCES
// ============================================================================
var ndwiCol = ee.ImageCollection('MODIS/061/MOD09GA').map(function (im) {
  var nir  = im.select('sur_refl_b02').multiply(1e-4);
  var swir = im.select('sur_refl_b06').multiply(1e-4);
  return nir.subtract(swir).divide(nir.add(swir).max(1e-4)).rename('ndwi')
           .copyProperties(im, ['system:time_start']);
});
var smCol     = ee.ImageCollection('ECMWF/ERA5_LAND/DAILY_AGGR')
                  .select(['volumetric_soil_water_layer_1'], ['sm']);
var chirpsCol = ee.ImageCollection('UCSB-CHG/CHIRPS/DAILY').select('precipitation');

var WN3_ID      = 'projects/gcp-public-data-weathernext/assets/weathernext_3_0_0_0p1deg';
var WN3_ID_HI   = 'projects/gcp-public-data-weathernext/assets/weathernext_3_0_0_0p05deg';
var WN3_SCALE   = 11132;
var WN3_SCALE_HI= 5566;

// ============================================================================
// EXPORT 1 - OBSERVED WEEKLY (unchanged from v2; this part works)
// ============================================================================
var years = ee.List.sequence(YEAR_START, YEAR_END);
var weeks = ee.List.sequence(0, 51);

var feats = ee.FeatureCollection(years.map(function (y) {
  y = ee.Number(y);
  var jan1 = ee.Date.fromYMD(y, 1, 1);
  return ee.FeatureCollection(weeks.map(function (i) {
    i = ee.Number(i);
    var w0 = jan1.advance(i.multiply(7), 'day');
    var w1 = w0.advance(7, 'day');
    var validWk = w0.difference(now, 'day').lt(0);
    var ndD = ee.Dictionary(ndwiCol.filterDate(w0, w1).mean()
               .reduceRegion({reducer: ee.Reducer.mean(), geometry: REGION, scale: 500,   maxPixels: 1e10}));
    var smD = ee.Dictionary(smCol.filterDate(w0, w1).mean()
               .reduceRegion({reducer: ee.Reducer.mean(), geometry: REGION, scale: 10000, maxPixels: 1e10}));
    var prD = ee.Dictionary(chirpsCol.filterDate(w0, w1).sum()
               .reduceRegion({reducer: ee.Reducer.mean(), geometry: REGION, scale: 5500,  maxPixels: 1e10}));
    return ee.Feature(null, {
      year: y, week: i.add(1), doy: i.multiply(7).add(1),
      ndwi:      ee.Algorithms.If(ndD.contains('ndwi'),          ndD.get('ndwi'),          null),
      sm:        ee.Algorithms.If(smD.contains('sm'),            smD.get('sm'),            null),
      precip_mm: ee.Algorithms.If(prD.contains('precipitation'), prD.get('precipitation'), null),
      valid: validWk
    });
  }));
})).flatten().filter(ee.Filter.eq('valid', 1));

Export.table.toDrive({
  collection: feats, description: 'bogota_moisture_monitor',
  fileNamePrefix: 'bogota_moisture_monitor', fileFormat: 'CSV',
  selectors: ['year', 'week', 'doy', 'ndwi', 'sm', 'precip_mm']
});

// ============================================================================
// WN3 ACCESS HELPERS
// ============================================================================
// Resolve the newest init that ACTUALLY REACHES the requested lead. WN3 mixes
// synoptic inits (00/06/12/18 UTC, 360 h) with interim hourly inits (48 h).
// Taking the plain latest init would silently truncate a 10-day request to
// 48 h whenever an interim run is newest. start_time is ISO-8601, so a string
// sort is chronological.
var leadH = FORECAST_DAYS * 24;
var wn3Recent = ee.ImageCollection(WN3_ID)
  .filterDate(now.advance(-4, 'day'), now.advance(17, 'day'))
  .filterBounds(REGION);
var probe = wn3Recent.filter(ee.Filter.eq('forecast_hour', leadH));
probe = ee.ImageCollection(ee.Algorithms.If(probe.size().gt(0), probe, wn3Recent));
var INIT = ee.String(ee.Image(probe.sort('start_time', false).first()).get('start_time'));

function wn3(id, strideH) {
  var c = ee.ImageCollection(id)
    .filter(ee.Filter.eq('start_time', INIT))
    .filter(ee.Filter.gt('forecast_hour', 0))
    .filter(ee.Filter.lte('forecast_hour', leadH))
    .filterBounds(REGION);
  if (strideH) {
    c = c.filter(ee.Filter.inList('forecast_hour', ee.List.sequence(strideH, leadH, strideH)));
  }
  return c;
}

// Saturation vapour pressure, Tetens (kPa, input kelvin).
function svp(tK) {
  var tC = tK.subtract(273.15);
  return tC.multiply(17.27).divide(tC.add(237.3)).exp().multiply(0.6108);
}
// VPD = es(T) - es(Td). The physical drying demand: how much more water the
// air could hold than it currently does. Wind modulates how fast that demand
// is realised at the surface, which is why wind belongs here and not as its
// own moisture series.
function vpd(tK, tdK) { return svp(tK).subtract(svp(tdK)).max(0).rename('vpd_kpa'); }

// ============================================================================
// EXPORT 2 - DAILY FORECAST WITH SPREAD
// ============================================================================
// Precipitation is summed over EVERY hour (a total must see every timestep).
// The mean fields are strided 3-hourly for cost.
var fcP  = wn3(WN3_ID, null);      // hourly, for sums
var fcM  = wn3(WN3_ID, 3);         // 3-hourly, for means
var fcHi = wn3(WN3_ID_HI, 3);      // 0.05 deg station heads, T and Td only

var fcDays = ee.FeatureCollection(ee.List.sequence(1, FORECAST_DAYS).map(function (d) {
  d = ee.Number(d);
  var lo = d.subtract(1).multiply(24), hi = d.multiply(24);
  var dayFilter = ee.Filter.and(ee.Filter.gt('forecast_hour', lo),
                                ee.Filter.lte('forecast_hour', hi));
  var pDay = fcP.filter(dayFilter);
  var mDay = fcM.filter(dayFilter);
  var hDay = fcHi.filter(dayFilter);

  function mmSum(band) {
    return ee.Image(ee.Algorithms.If(pDay.size().gt(0),
      pDay.select([band]).sum().multiply(1000),      // m -> mm; already ens. stat
      ee.Image.constant(0))).rename('v');
  }
  function meanOf(col, band, fallback) {
    return ee.Image(ee.Algorithms.If(col.size().gt(0),
      col.select([band]).mean(), ee.Image.constant(fallback))).rename('v');
  }
  function aoiMean(img) {
    var dct = ee.Dictionary(img.reduceRegion({
      reducer: ee.Reducer.mean(), geometry: REGION,
      scale: WN3_SCALE, maxPixels: 1e10, bestEffort: true}));
    return ee.Algorithms.If(dct.contains('v'), dct.get('v'), null);
  }

  // Temperature and dewpoint from the 0.05 deg station-trained heads where
  // available (they are calibrated against real station observations), with a
  // server-side fallback to the 0.1 deg grid.
  var hiOk = hDay.size().gt(0);
  var tK = ee.Image(ee.Algorithms.If(hiOk,
    meanOf(hDay, 'station_head_temperature_2m_mean', 288),
    meanOf(mDay, 'temperature_2m_mean', 288)));
  var tdK = ee.Image(ee.Algorithms.If(hiOk,
    meanOf(hDay, 'station_head_dewpoint_temperature_2m_mean', 283),
    meanOf(mDay, 'dewpoint_temperature_2m_mean', 283)));

  return ee.Feature(null, {
    lead_day:      d,
    date:          ee.Date.parse('YYYY-MM-dd\'T\'HH:mm:ss\'Z\'', INIT).advance(d, 'day').format('YYYY-MM-dd'),
    init_utc:      INIT,
    // Rain with ensemble spread -> the projection envelope
    rain_mm_p10:   aoiMean(mmSum('total_precipitation_1hr_p10')),
    rain_mm_mean:  aoiMean(mmSum('total_precipitation_1hr_mean')),
    rain_mm_p90:   aoiMean(mmSum('total_precipitation_1hr_p90')),
    // IMERG-calibrated alternative. Google calibrates WN3 precipitation
    // against IMERG, so over Colombia (sparse ground radar) this is worth
    // carrying alongside the model-native band rather than choosing blind.
    rain_mm_imerg: aoiMean(mmSum('imerg_tp_1hr_mean')),
    temp_c:        aoiMean(tK.subtract(273.15).rename('v')),
    dewpoint_c:    aoiMean(tdK.subtract(273.15).rename('v')),
    vpd_kpa:       aoiMean(vpd(tK, tdK).rename('v')),
    // Wind: reported because it is free from the same run and matters for
    // fire BEHAVIOUR. It is second-order for soil drying -- do not read it as
    // a moisture driver.
    wind_ms:       aoiMean(meanOf(mDay, 'wind_speed_10m_mean', 2)),
    wind_ms_p90:   aoiMean(meanOf(mDay, 'wind_speed_10m_p90', 3)),
    hires_used:    ee.Algorithms.If(hiOk, 1, 0)
  });
}));

Export.table.toDrive({
  collection: fcDays, description: 'bogota_wn3_forecast',
  fileNamePrefix: 'bogota_wn3_forecast', fileFormat: 'CSV',
  selectors: ['lead_day', 'date', 'init_utc',
              'rain_mm_p10', 'rain_mm_mean', 'rain_mm_p90', 'rain_mm_imerg',
              'temp_c', 'dewpoint_c', 'vpd_kpa', 'wind_ms', 'wind_ms_p90',
              'hires_used']
});

// ============================================================================
// EXPORT 3 - CLIMATOLOGY (run once; skip if you already have the CSV)
// ============================================================================
var climYears = ee.List.sequence(CLIM_START, CLIM_END);
var climFeats = ee.FeatureCollection(weeks.map(function (i) {
  i = ee.Number(i);
  var perYear = ee.List(climYears.map(function (y) {
    var w0 = ee.Date.fromYMD(ee.Number(y), 1, 1).advance(i.multiply(7), 'day');
    var v  = ee.Dictionary(chirpsCol.filterDate(w0, w0.advance(7, 'day')).sum()
      .reduceRegion({reducer: ee.Reducer.mean(), geometry: REGION, scale: 5500, maxPixels: 1e10}));
    return ee.Algorithms.If(v.contains('precipitation'), v.get('precipitation'), null);
  })).removeAll([null]);
  var arr = ee.Array(ee.Algorithms.If(perYear.size().gt(0), perYear, ee.List([0])));
  return ee.Feature(null, {
    week:           i.add(1),
    precip_mm_mean: arr.reduce(ee.Reducer.mean(),   [0]).get([0]),
    precip_mm_sd:   arr.reduce(ee.Reducer.stdDev(), [0]).get([0])
  });
}));
Export.table.toDrive({
  collection: climFeats, description: 'bogota_precip_climatology',
  fileNamePrefix: 'bogota_precip_climatology', fileFormat: 'CSV',
  selectors: ['week', 'precip_mm_mean', 'precip_mm_sd']
});

// ============================================================================
// EXPORT 4 - STRUCTURE x FORECAST (the phase-diagram sample)
// ============================================================================
// STATIC AXIS: embedding heterogeneity H = 1 - |mean unit vector| over a
// block, the same block-dispersion estimator the production model uses.
// Low H = homogeneous vegetation = carries large fires.
var embMosaic = ee.ImageCollection('GOOGLE/SATELLITE_EMBEDDING/V1/ANNUAL')
  .filterDate(EMB_YEAR + '-01-01', (EMB_YEAR + 1) + '-01-01')
  .mosaic().clip(REGION);
var embBlock = embMosaic.resample('bilinear')
  .reproject({crs: 'EPSG:4326', scale: HET_SCALE});
var H = ee.Image(1).subtract(embBlock.pow(2).reduce(ee.Reducer.sum()).sqrt())
  .rename('H').reproject({crs: 'EPSG:4326', scale: HET_SCALE});

// DYNAMIC AXIS: forecast rain and VPD over the whole window, as fields.
var rainWin = ee.Image(ee.Algorithms.If(fcP.size().gt(0),
  fcP.select(['total_precipitation_1hr_mean']).sum().multiply(1000),
  ee.Image.constant(0))).rename('fc_rain_mm')
  .reproject({crs: 'EPSG:4326', scale: WN3_SCALE});

var tWin  = ee.Image(ee.Algorithms.If(fcHi.size().gt(0),
  fcHi.select(['station_head_temperature_2m_mean']).mean(),
  fcM.select(['temperature_2m_mean']).mean()));
var tdWin = ee.Image(ee.Algorithms.If(fcHi.size().gt(0),
  fcHi.select(['station_head_dewpoint_temperature_2m_mean']).mean(),
  fcM.select(['dewpoint_temperature_2m_mean']).mean()));
var vpdWin = vpd(tWin, tdWin).rename('fc_vpd_kpa')
  .reproject({crs: 'EPSG:4326', scale: WN3_SCALE_HI});
var windWin = ee.Image(ee.Algorithms.If(fcM.size().gt(0),
  fcM.select(['wind_speed_10m_mean']).mean(),
  ee.Image.constant(2))).rename('fc_wind_ms')
  .reproject({crs: 'EPSG:4326', scale: WN3_SCALE});

// Terrain, because it is the obvious confound and must be exportable so the
// phase diagram can be checked against it rather than quietly conditioned on it.
var dem    = ee.Image('CGIAR/SRTM90_V4').clip(REGION);
var elev   = dem.rename('elev_m');
var slope  = ee.Terrain.slope(dem).rename('slope_deg');
var aspect = ee.Terrain.aspect(dem).rename('aspect_deg');

// Current observed wetness, so each point carries where it IS as well as
// where it is going.
var ndwiNow = ndwiCol.filterDate(now.advance(-21, 'day'), now).mean()
  .rename('ndwi_now').reproject({crs: 'EPSG:4326', scale: 500});

var stack = H.addBands([rainWin, vpdWin, windWin, elev, slope, aspect, ndwiNow]);

var sample = stack.sample({
  region: REGION, scale: HET_SCALE, numPixels: SAMPLE_N,
  seed: 42, geometries: true, tileScale: 8, dropNulls: true
}).map(function (f) {
  var c = f.geometry().coordinates();
  return f.set({lon: ee.List(c).get(0), lat: ee.List(c).get(1)});
});

Export.table.toDrive({
  collection: sample, description: 'bogota_structure_forecast',
  fileNamePrefix: 'bogota_structure_forecast', fileFormat: 'CSV',
  selectors: ['lon', 'lat', 'H', 'fc_rain_mm', 'fc_vpd_kpa', 'fc_wind_ms',
              'elev_m', 'slope_deg', 'aspect_deg', 'ndwi_now']
});

// ============================================================================
// CONSOLE
// ============================================================================
ee.ImageCollection(WN3_ID).limit(1).size().evaluate(function (ok) {
  if (!ok) print('[WN3] ACCESS CHECK FAILED - submit the WeatherNext Data Request form.');
  else     print('[WN3] Access OK.');
});
INIT.evaluate(function (v) { print('WN3 initialization (UTC):', v); });
fcP.size().evaluate(function (n) { print('WN3 hourly images (precip):', n); });
fcHi.size().evaluate(function (n) {
  print('WN3 0.05 deg station-head images:', n,
        n ? '' : '(unavailable for this init - T/Td fall back to 0.1 deg)');
});

print(ui.Chart.feature.byFeature(fcDays, 'lead_day',
        ['rain_mm_p10', 'rain_mm_mean', 'rain_mm_p90'])
  .setChartType('LineChart')
  .setOptions({
    title: 'WN3 forecast rain over the Cerros, with ensemble spread (mm/day)',
    hAxis: {title: 'lead day'}, vAxis: {title: 'mm'},
    colors: ['#9ecae1', '#2171b5', '#08306b'], lineWidth: 2
  }));

print(ui.Chart.feature.byFeature(fcDays, 'lead_day', ['vpd_kpa'])
  .setChartType('LineChart')
  .setOptions({
    title: 'Forecast vapour pressure deficit (kPa) - the drying demand',
    hAxis: {title: 'lead day'}, vAxis: {title: 'VPD (kPa)'},
    colors: ['#c0392b'], lineWidth: 2, legend: {position: 'none'}
  }));

Map.centerObject(REGION, 11);
Map.addLayer(H, {min: 0.02, max: 0.35, palette: ['b2182b', 'f7f7f7', '2166ac']},
  'Embedding heterogeneity H (red = homogeneous = carries large fires)');
Map.addLayer(rainWin, {min: 0, max: 80, palette: ['ffffff', 'b3d9ff', '0033cc']},
  'WN3 forecast rain over window (mm)', false);
Map.addLayer(vpdWin, {min: 0, max: 1.5, palette: ['2166ac', 'f7f7f7', 'b2182b']},
  'WN3 forecast VPD (kPa)', false);

print('Run these export tasks and send the CSVs:');
print('  1. bogota_moisture_monitor      observed weekly (ndwi, sm, precip)');
print('  2. bogota_wn3_forecast          daily forecast with p10/mean/p90 spread');
print('  3. bogota_precip_climatology    SKIP if you already have this CSV');
print('  4. bogota_structure_forecast    phase-diagram sample (H x forecast)');
