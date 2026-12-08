/************************************************************************************
V4 (30 Nov 2026) - FLOOD RUNNER REPAIRS AFTER THE JALISCO AUDIT
================================================================
Generated from v3 by DEV/src/python/make_integrated_model_v4.py. Do not edit by hand;
edit the generator. See handoff/11-FLOOD-JALISCO-RUN-AUDIT.md and 02-KNOWN-BUGS.md.
  BUG 3  The flood hazard index was evaluated on the 0.1 deg WN3 grid (the rain term
         carried a fixed projection and was the first operand). The rain term is now
         brought to fineScale before the terrain terms are combined with it.
  BUG 4  The CHIRPS baseline was summed over the ENSO-phase years. Now a per-year mean.
         Baseline floor raised from 0.01 mm to 1 mm and the deviation capped at +400 %.
  BUG 5  SMAP L4 007 ended June 2025; both runners now read 008.
  BUG 6  Population was GPW year 2000 (.first()). Now GHS-POP 2025, summed from its
         native 100 m grid.
  NEW    Flood panel prints an absolute forecast-rain check. The risk surface is
         percentile-stretched inside the AOI, so it fills 0 to 1 in a dry week too.
NOT FIXED HERE: heterogeneity estimator (BUG 1) unless V3.hAsset is set; CFSv2 wildfire
climatology; stale land cover, forest loss, night lights and flood-event archive;
whether the wildfire runner inherits the WN3 grid the same way (not audited).
************************************************************************************/
/************************************************************************************
V2 - WILDFIRE COMPONENT REPLACED WITH THE CERROS-VALIDATED METHOD
================================================================
The wildfire runner now implements the method validated on the Bogota
Cerros Orientales (Feged 2026, Tecnologico de Monterrey; 299 Bomberos
ground-truth fires 2009-2025):
    priority = receptivity x size-potential x ignition
  - receptivity   : Liebig MIN of necessary conditions (fuel presence,
                    fuel load, dryness, fire weather). The weakest
                    condition governs.
  - size-potential: vegetation homogeneity from Google AlphaEarth
                    Satellite Embedding (H = 1 - |neighborhood mean unit
                    vector|, inverted). Homogeneous fuel carries large
                    fires; diverse mosaic buffers them.
  - ignition      : FIRMS 3-year kernel density, raw / skewed by design.
Output: a continuous priority surface. Exposure is reported as
priority-weighted expected values, which keeps the panel comparable
across runs, across hazards (the flood runner uses the same format) and
with every situation report published to date.
The three-class cut (ACT NOW / WATCH / MONITOR) trialled in an earlier
v2 build was removed: it rendered coarse, was the most expensive layer
in the model (44-band exposure stack vs 22), and repeatedly hit tile
capacity limits at national scale. If a class framing is wanted for a
specific briefing, threshold the exported priority GeoTIFF locally --
it costs nothing and does not burn Earth Engine quota.
REMOVED relative to v1 wildfire: Bayesian log-odds and intersection
fusion, prior rescaling/clamping, naive calibration, fire-archetype
embedding prior, legacy_simple multiplicative mode, prior-balance
presets, fusion-mode and sharpening controls.
UNCHANGED: forecast horizons (GFS / WeatherNext 2 / CFSv2 / CMIP6),
ENSO conditioning, exposure datasets, size profiles, sub-region
selector, terrain-shaded visualization, reference features, active
fires overlay, basin aggregation, and the entire flood runner.
The v1 file remains at integrated-multihazard-model-tuned.js as archive.
************************************************************************************/
/************************************************************************************
INTEGRATED MULTI-HAZARD MODEL — WILDFIRE + FLOOD IN ONE SCRIPT
================================================================
TWO PRODUCTION MODELS IN A SINGLE SCRIPT. Pick which one to run from the
top of the UI:

  - "wildfire"  → Capybara Bayesian wildfire risk model
                  (VIIRS fire-density prior + Google Satellite Embedding +
                   calibration + log-odds fusion with forecast hazard)

  - "flood"     → Capybara flood risk model with two model classes:
                    "simple"   = 6-component hazard index only (fast)
                    "bayesian" = flood-density + embedding priors + calibration
                                 + log-odds fusion

SHARED UI:
+ Top-level hazard selector ("wildfire" | "flood")
+ Single minimize button (− / +) for the whole control panel
+ Shared widgets: country, AOI, run mode, country size profile,
                  forecast horizon (GFS / WeatherNext 2 / CFSv2 / CMIP6),
                  ENSO phase filter
+ Hazard-specific sub-sections show/hide based on the top-level selector

This script is designed for volunteers and students who want both models
available without juggling two files.

TUNING REVISION (anti history-dominance):
The Bayesian fusion in both runners was being dominated by the historical
event record (VIIRS fire density, flood archives, embedding similarity).
Four changes rebalance it toward the forecast hazard, without removing the
prior:

  1. rescalePrior(): every raw prior is percentile-recentered inside the
     AOI and bounded to [priorFloorP, priorCeilP] = [0.20, 0.80]. Absence
     of recorded events now reads as MILD evidence (odds about 1:4), not
     near-certainty. Event archives are observation-biased (VIIRS misses
     understory fire, flood archives undercount rural events), so a hard
     "no history = no risk" prior was also statistically unsafe.

  2. Prior components are combined as a weighted MEAN of logits instead of
     a weighted SUM. The old weights summed to >1 (wildfire 1.65, flood
     2.1), which double-counted the same historical signal and saturated
     the prior before priorStrength could temper it. Inactive components
     (embeddings off, big-country mode) now carry weight 0 instead of
     injecting a neutral 0.5 that diluted nothing.

  3. The prior entering the posterior fusion is clamped to
     [priorClampEps, 1 - priorClampEps] = [0.05, 0.95]. The prior can
     contribute at most about +/-2.94 logits, while the forecast
     likelihood keeps its full +/-6.9 range. Calibration output is clamped
     the same way before blending, since empirical bin rates of 0 or 1
     used to re-saturate the prior after step 1.

  4. Presets retuned: "balanced" is now priorStrength 0.55 / hazardWeight
     1.6 / calibStrength 0.5; "hazard_dominant" is now 0.30 / 2.0 / 0.4.
     "prior_dominant" is unchanged for users who explicitly want the
     historical record to lead.

Net effect: rankings inside historically active zones are preserved, but
the forecast hazard can now lift a no-history pixel into the high-risk
class when the meteorology justifies it.

SCALABILITY REVISION (large-country support, single-script):
The interactive script previously timed out or exhausted memory on large
countries (Mexico, Argentina, Brazil...). Five changes make large AOIs
runnable without splitting the script or asking users to tune anything:

  1. AUTO size profile. "Country size profile" now defaults to "auto":
     the script measures the AOI area before running and picks
     standard (< 1.5M km2), big_country (1.5M - 4M km2) or
     huge_country (> 4M km2). Each tier scales resolution, statistics
     scales, sample counts and exposure scales accordingly. Manual
     override is still available.

  2. NEW huge_country tier for Brazil / USA / Russia-class AOIs:
     coarser analysis grid (>= 6 km), coarser display, percentile and
     calibration statistics at 50 km, embeddings + calibration off
     (same as big_country), shorter forecast accumulation.

  3. SUB-REGION SELECTOR (state / department, GAUL level 1). Users of
     big countries can pick e.g. Brazil > Amazonas and the model runs
     that region at FULL standard resolution. This is the intended
     fine-scale path for large countries: national overview coarse,
     regional drill-down fine. Non-technical users only touch two
     dropdowns.

  4. SINGLE-PASS exposure panel. The old panel issued ~22 separate
     country-wide reduceRegion+evaluate calls (each one an interactive
     request that can hit the 5-minute limit). All area, line and
     population exposures are now packed into ONE multi-band image,
     aggregated mass-preservingly (reduceResolution sum/mean) to a
     profile-driven exposureScale, and reduced in ONE reduceRegion +
     ONE evaluate. Point exposures (oil/wind/solar) share a second
     single evaluate. 22 requests -> 2.

  5. Density priors compute their neighborhood kernel on a coarse
     working projection instead of the default fine one (the kernel
     result was being smoothed and reprojected to >= displayScale
     anyway, so no information is lost).

  6. (Hotfix) Roads now come from the GRIP4 regional vector collections,
     merged and clipped to the AOI. The previous wildfire source
     'CSP/ERGo/1_0/GlobalRoads' was removed from the GEE catalog and
     errored every run; the previous flood source covered Latin America
     only. Lines are rasterized with a 1-pixel paint width (length =
     covered area / pixel size) instead of per-feature buffering, and
     point exposures (oil/wind/solar) are rasterized counts inside the
     same exposure stack instead of sampleRegions over the raw points.
     Both changes fix "User memory limit exceeded" on USA/Brazil/China,
     where GRIP4 and OGIM contain millions of features. The whole
     exposure panel is now ONE evaluate.

DYNAMIC FUEL-DRYNESS REVISION (wildfire, anti-staticness):
The wildfire forecast term was driven almost entirely by coarse weather
(GFS ~25 km, smoothed), so the live signal washed out the ridge-scale
texture the old prototype caught (dry slopes around Bogota, California
canyons). A fine-scale dryness modifier now multiplies the forecast
hazard inside finalizeHazard, so ALL four horizons (GFS / WeatherNext 2
/ CFSv2 / CMIP6) inherit it. It feeds p_like only; priors, calibration
and the Bayesian fusion are untouched. Three sub-terms:

  (a) ENSO-conditional CHIRPS precipitation anomaly. Current trailing
      90-day rainfall minus the SAME ENSO phase's climatology for that
      pixel and day-of-year, standardized. Deviation from what this
      phase normally delivers, not from the all-years mean: a La Nina
      Andes is already dry, and we want drier-than-La-Nina. This is the
      meteorologically honest backbone, and it is what ties the ENSO
      selector into the live signal (previously ENSO only filtered the
      historical prior).
  (b) MODIS NDWI surface dryness (MOD09GA, ~500 m). Directly sensed
      near-surface moisture, the high-resolution texture source.
  (c) SRTM aspect modulation. South/southwest slopes read drier
      (insolation). Pure terrain, fine detail for free.

The modifier is centered on 1.0 (drynessGain 0.6 -> factor ~[0.7, 1.3]):
drier-than-norm pixels are amplified, wetter ones suppressed. It cannot
invent risk where the forecast says none, it only sharpens contrast.
Note on the embeddings: they are a STATIC annual landscape signature
(standing susceptibility, a prior). They cannot capture this week's
moisture, which is why this dynamic dryness lives on the likelihood
side and is orthogonal to them, not redundant. Toggle in the wildfire
panel; on big/huge AOIs the MODIS term is dropped and the weight moves
to CHIRPS + aspect to stay in budget.

BURNABLE-FUEL MASK (wildfire, suppress non-fuel false positives):
The dryness modifier reads urban, bare rock and quarries as "dry" (low
NDWI, low greenness) and was amplifying them into false high risk. A
landcover mask (MCD12Q1) now suppresses the non-fuel classes (water,
urban, barren, permanent snow/ice) toward a small floor, and gates the
dryness boost so it cannot amplify non-fuel at all. Crucially, the fire
density and embedding priors act as a ONE-DIRECTIONAL RESCUE: any pixel
they flag as fire-prone keeps its full hazard even if landcover
misclassified it, so the mask can dampen false positives but never veto
a genuinely fire-prone pixel. This is the safe way to fold the
historical record back in without re-creating the observation-bias trap
the earlier tuning removed. Toggle in the wildfire panel.

INTERSECTION FUSION (wildfire, default):
The additive log-odds fusion saturates wherever EITHER the prior or the
likelihood is strong, which painted huge persistent red blobs over the
historic hotspots (La Guajira, Llanos) and clipped away the fine dryness
texture. The new default fuses with a weighted GEOMETRIC MEAN instead:
final = p_prior^wP x p_like^wL, with wL = hazardWeight /
(hazardWeight + priorStrength) from the prior-balance preset. This is a
soft AND: risk is high ONLY where the place is susceptible AND current
conditions are dry, hotspot blobs fade unless the weather backs them,
and the dryness texture multiplies through to the output. Absolute
probabilities (and hence expected-exposure percentages) come out lower
and more honest than the saturated legacy values. The legacy log-odds
fusion remains selectable in the wildfire panel.

Source files this is built from:
  PROD/src/earth-engine/heatwaves-forest-fires/interactive-wildfire-risk-model.js
  DEV /src/earth-engine/floods-slides/integrated-flood-risk-model.js (unified edition)
************************************************************************************/

// ============================================================
// =============== SHARED: ENSO YEAR LOOKUP ===================
// ============================================================
var ENSO_YEAR_TABLE = {
  2019: 'el_nino',
  2020: 'la_nina',
  2021: 'la_nina',
  2022: 'la_nina',
  2023: 'el_nino',
  2024: 'el_nino',
  2025: 'la_nina'
};

function getEnsoDateRanges(phase) {
  var ranges = [];
  var years = [2019, 2020, 2021, 2022, 2023, 2024, 2025];
  for (var i = 0; i < years.length; i++) {
    var y = years[i];
    if (phase === 'all_years' || ENSO_YEAR_TABLE[y] === phase) {
      ranges.push({start: y + '-01-01', end: y + '-12-31', year: y});
    }
  }
  return ranges;
}

function getEnsoYearsLabel(phase) {
  var ranges = getEnsoDateRanges(phase);
  var yrs = [];
  for (var i = 0; i < ranges.length; i++) yrs.push(ranges[i].year);
  if (yrs.length === 0) return 'No years matched - falling back to all years';
  return yrs.join(', ');
}

// (alias used inside the flood runner — both functions accept the same phase strings)
function getEnsoYears(phase) {
  var rs = getEnsoDateRanges(phase);
  return rs.map(function(r){ return r.year; });
}

// ============================================================
// ================ UI: HAZARD SELECTOR =======================
// ============================================================
var hazardSelect = ui.Select({
  items: [
    {label: 'Wildfire (Bayesian)',                 value: 'wildfire'},
    {label: 'Flood — choose simple or Bayesian',   value: 'flood'}
  ],
  value: 'wildfire',
  style: {stretch: 'horizontal'}
});

// ============================================================
// ===== UI: SHARED WIDGETS (used by both hazards) ============
// ============================================================
var countriesFC_UI = ee.FeatureCollection('FAO/GAUL_SIMPLIFIED_500m/2015/level0');
var customAOI_UI = (typeof geometry !== 'undefined') ? geometry : null;

var countrySelect            = ui.Select({placeholder: 'Loading countries...'});
var runModeSelect            = ui.Select({items: ['fast', 'robust', 'debugging'], value: 'robust'});
// 'auto' measures the AOI area before running and picks the right tier.
var countrySizeProfileSelect = ui.Select({items: ['auto', 'standard', 'big_country', 'huge_country'], value: 'auto'});
var aoiModeSelect            = ui.Select({items: ['country', 'buffer', 'custom', 'debug_bogota'], value: 'country'});
var showRefFeaturesToggle    = ui.Checkbox({label: 'Show reference features (roads + major rivers)', value: true});

// --- Sub-region (GAUL admin level 1) ---
// Lets users of large countries run one state/department at full resolution
// instead of the whole country at coarse resolution.
var ALL_REGIONS_LABEL = 'Whole country';
var subRegionSelect = ui.Select({items: [ALL_REGIONS_LABEL], value: ALL_REGIONS_LABEL, style: {stretch: 'horizontal'}});
var admin1FC_UI = ee.FeatureCollection('FAO/GAUL_SIMPLIFIED_500m/2015/level1');
function repopulateSubRegions(countryName) {
  subRegionSelect.items().reset([ALL_REGIONS_LABEL]);
  subRegionSelect.setValue(ALL_REGIONS_LABEL, false);
  if (!countryName) return;
  admin1FC_UI.filter(ee.Filter.eq('ADM0_NAME', countryName))
    .aggregate_array('ADM1_NAME').distinct().sort()
    .evaluate(function(list) {
      // Guard against a stale callback after the user switched country again.
      if (countrySelect.getValue() !== countryName) return;
      subRegionSelect.items().reset([ALL_REGIONS_LABEL].concat(list || []));
      subRegionSelect.setValue(ALL_REGIONS_LABEL, false);
    });
}

var bufferLon = ui.Textbox({placeholder: 'Lon', value: '-74.0721'});
var bufferLat = ui.Textbox({placeholder: 'Lat', value: '4.7110'});

var ensoPhaseSelect = ui.Select({items: ['all_years', 'el_nino', 'la_nina', 'neutral'], value: 'all_years'});

// --- Forecast horizon (shared structure) ---
var forecastHorizonSelect = ui.Select({
  items: [
    {label: 'Short-term (GFS, up to 3 weeks)',                      value: 'short_term'},
    {label: 'Short-term (WeatherNext 3, 0.1 deg ensemble, 1-15 d)', value: 'short_term_wn3'},
    {label: 'Short-term (WeatherNext 2, ML ensemble, 1-15 d)',      value: 'short_term_wn2'},
    {label: 'Medium-term (CFSv2 seasonal analog, 1-9 month window)',value: 'medium_term'},
    {label: 'Long-term (CMIP6 scenario projection)',                value: 'long_term'}
  ],
  value: 'short_term',
  style: {stretch: 'horizontal'}
});

var wn2LeadDaysSlider   = ui.Slider({min: 1, max: 15, step: 1, value: 7,  style: {stretch: 'horizontal'}});
var wn3LeadDaysSlider   = ui.Slider({min: 1, max: 15, step: 1, value: 7,  style: {stretch: 'horizontal'}});
// WeatherNext 3 ships PRECOMPUTED ensemble statistics (mean, p10, p25, p50,
// p75, p90) rather than raw members. That makes an adverse-scenario surface
// available for free, which the model has never had before.
var wn3HiResToggle      = ui.Checkbox({label: '0.05 deg station-trained T + dewpoint (hybrid)', value: false});
var wn3ModeSelect       = ui.Select({
  items: [
    {label: 'Ensemble mean (central estimate)',      value: 'mean'},
    {label: 'Adverse percentile (bad-day scenario)', value: 'adverse'}
  ], value: 'mean', style: {stretch: 'horizontal'}});
var cfsLookAheadSlider  = ui.Slider({min: 1, max: 9,  step: 1, value: 3,  style: {stretch: 'horizontal'}});
var cmip6ScenarioSelect = ui.Select({
  items: [
    {label: 'SSP2-4.5 (intermediate)', value: 'ssp245'},
    {label: 'SSP3-7.0 (high)',         value: 'ssp370'},
    {label: 'SSP5-8.5 (very high)',    value: 'ssp585'}
  ],
  value: 'ssp245',
  style: {stretch: 'horizontal'}
});
var cmip6ModelBox   = ui.Textbox({placeholder: 'e.g. ACCESS-CM2', value: 'ACCESS-CM2', style:{stretch:'horizontal'}});
var cmip6YearSlider = ui.Slider({min: 2025, max: 2100, step: 1, value: 2040, style:{stretch:'horizontal'}});

var wn2Panel = ui.Panel({
  widgets: [
    ui.Label('WeatherNext 2 lead-time window (days) — 64-member ensemble mean from latest init', {color:'#555', fontSize:'11px'}),
    wn2LeadDaysSlider
  ],
  style: {shown: false}
});
var wn3Panel = ui.Panel({
  widgets: [
    ui.Label('WeatherNext 3 lead-time window (days) - 0.1 deg (~11 km), hourly steps', {color:'#555', fontSize:'11px'}),
    wn3LeadDaysSlider,
    wn3HiResToggle,
    ui.Label('Wildfire only. Takes temperature and dewpoint from the 0.05 deg (~5.6 km) station-trained heads, which carry 0.65 of the fire-weather index. Wind and rain have no 0.05 deg product and stay 11 km, resampled. Flood is unaffected: there is no precipitation at 0.05 deg.',
             {color:'#777', fontSize:'10px'}),
    ui.Label('Ensemble statistic', {color:'#555', fontSize:'11px'}),
    wn3ModeSelect,
    ui.Label('Adverse = the pessimistic percentile of EACH variable (fire: p90 temp / p10 dewpoint / p90 wind / p10 rain; flood: p90 rain). It is a conservative composite, NOT a physically consistent ensemble member.',
             {color:'#777', fontSize:'10px'})
  ],
  style: {shown: false}
});
var cfsPanel = ui.Panel({
  widgets: [
    ui.Label('Look-ahead window (months)', {color:'#555', fontSize:'11px'}),
    cfsLookAheadSlider
  ],
  style: {shown: false}
});
var cmip6Panel = ui.Panel({
  widgets: [
    ui.Label('CMIP6 scenario (SSP)', {color:'#555'}),
    cmip6ScenarioSelect,
    ui.Label('CMIP6 model (exact GEE model name)', {color:'#555'}),
    cmip6ModelBox,
    ui.Label('CMIP6 target year', {color:'#555'}),
    cmip6YearSlider
  ],
  style: {shown: false}
});

forecastHorizonSelect.onChange(function(val){
  wn3Panel  .style().set('shown', val === 'short_term_wn3');
  wn2Panel  .style().set('shown', val === 'short_term_wn2');
  cfsPanel  .style().set('shown', val === 'medium_term');
  cmip6Panel.style().set('shown', val === 'long_term');
});

// ============================================================
// ===== UI: WILDFIRE-SPECIFIC WIDGETS (v2, Cerros method) ====
// ============================================================
// v2 replaces the Bayesian fusion machinery with the method validated
// on the Bogota Cerros Orientales (Feged 2026, Tec de Monterrey):
//   priority = receptivity (Liebig min of necessary conditions)
//            x size-potential (vegetation homogeneity, AlphaEarth H)
//            x historic ignition density (FIRMS)
// Three operational classes: ACT NOW / WATCH / MONITOR.
var wf_structWeightSlider = ui.Slider({min: 0,   max: 1,   step: 0.05, value: 0.5,  style: {stretch: 'horizontal'}});
var wf_vizLayersSelect    = ui.Select({items: ['priority_only', 'priority_plus_components', 'all'], value: 'priority_plus_components'});
var wf_rainToggle         = ui.Checkbox({label: 'Forecast-rain suppression', value: true});
var wf_exportToggle       = ui.Checkbox({label: 'Enable exports', value: false});
// ============================================================
// ===== UI: FLOOD-SPECIFIC WIDGETS ===========================
// ============================================================
var fl_modelClassSelect = ui.Select({
  items: [
    {label: 'Simple — hazard index only (fast)',     value: 'simple'},
    {label: 'Bayesian — fusion with priors (richer)', value: 'bayesian'}
  ],
  value: 'bayesian',
  style: {stretch: 'horizontal'}
});
var fl_priorBalanceSelect = ui.Select({items: ['prior_dominant', 'balanced', 'hazard_dominant'], value: 'balanced'});
var fl_vizLayersSelect = ui.Select({
  items: ['posterior_only', 'posterior_plus_hazard', 'posterior_plus_priors', 'all'],
  value: 'posterior_only'
});
var fl_useEmbeddingsToggle   = ui.Checkbox({label: 'Use embedding prior (heavier)', value: true});
var fl_useCalibrationToggle  = ui.Checkbox({label: 'Use calibration (heavier)',     value: true});
var fl_showComponentsToggle  = ui.Checkbox({label: 'Show risk components on map',   value: false});
var fl_useExportsToggle      = ui.Checkbox({label: 'Enable exports',                value: false});

// ============================================================
// ===== SHARED: AOI BUILDER + AUTO SIZE PROFILE ==============
// ============================================================
// One AOI constructor used by BOTH runners and by the auto-sizing step,
// so the area that is measured is exactly the area that is modeled.
function buildAoiGeom(s) {
  if (s.aoiMode === 'debug_bogota') {
    return ee.Geometry.Point(-74.0721, 4.7110).buffer((s.bogotaBufferKm || 120) * 1000);
  }
  if (s.aoiMode === 'buffer') {
    var lon = isFinite(s.bufferLon) ? s.bufferLon : -74.0721;
    var lat = isFinite(s.bufferLat) ? s.bufferLat :  4.7110;
    return ee.Geometry.Point(lon, lat).buffer((s.bufferKm || 250) * 1000);
  }
  if (s.aoiMode === 'custom') {
    if (!customAOI_UI) throw 'AOI mode=custom but no geometry found.';
    return customAOI_UI;
  }
  // country mode, optionally narrowed to one admin-1 region
  if (s.adminRegion && s.adminRegion !== ALL_REGIONS_LABEL) {
    return ee.FeatureCollection('FAO/GAUL_SIMPLIFIED_500m/2015/level1')
      .filter(ee.Filter.eq('ADM0_NAME', s.countryName))
      .filter(ee.Filter.eq('ADM1_NAME', s.adminRegion))
      .geometry();
  }
  return ee.FeatureCollection('FAO/GAUL_SIMPLIFIED_500m/2015/level0')
    .filter(ee.Filter.eq('ADM0_NAME', s.countryName)).geometry();
}

// Global roads from GRIP4 regional collections, merged and clipped to the AOI.
// Replaces 'CSP/ERGo/1_0/GlobalRoads', which was removed from the GEE catalog.
function grip4AllRoads(region) {
  var ids = [
    'projects/sat-io/open-datasets/GRIP4/North-America',
    'projects/sat-io/open-datasets/GRIP4/Central-South-America',
    'projects/sat-io/open-datasets/GRIP4/Africa',
    'projects/sat-io/open-datasets/GRIP4/Europe',
    'projects/sat-io/open-datasets/GRIP4/Middle-East-Central-Asia',
    'projects/sat-io/open-datasets/GRIP4/South-East-Asia',
    'projects/sat-io/open-datasets/GRIP4/Oceania'
  ];
  var merged = ee.FeatureCollection(ids[0]).filterBounds(region);
  for (var i = 1; i < ids.length; i++) {
    merged = merged.merge(ee.FeatureCollection(ids[i]).filterBounds(region));
  }
  return merged;
}

// ============================================================
// ===== SHARED: TERRAIN-SHADED VISUALIZATION HELPER =========
// ============================================================
// Modern hillshade-blended visualization: takes a data image + viz params,
// returns an RGB image where the colors come from the data palette but the
// brightness is modulated by SRTM hillshade. This is the "terrain-follows"
// look that's been trending in modern EO visualizations (Mapbox Terrain,
// Google's hillshaded flood layer, Esri Living Atlas relief products).
//
// Two things happen inside:
//   (1) SRTM 90 m DEM, clipped to the AOI, fed into ee.Terrain.hillshade
//       with NW lighting (azimuth 315, elevation 45). Hillshade returns
//       [0, 255]; we stretch and floor it to [shadeFloor, 1.0] so flat
//       ground stays near full color and steep shadows darken by at most
//       1 - shadeFloor (default 0.55 -> shadows drop to 55% brightness).
//       GEE auto-scales the hillshade to whatever zoom the user is at, so
//       it works from country overview to neighborhood.
//   (2) The data image is rendered to RGB via image.visualize(vizParams)
//       and multiplied by the hillshade factor. The data palette is
//       expected to include a low-end neutral color (typically grey) so
//       that low-risk / no-threat pixels read as terrain-shaded grey
//       across the full AOI -- NO MASKING. Combined with the default
//       0.75 opacity in Map.addLayer, low-risk areas show as semi-
//       transparent grey with hillshade texture, and the basemap reads
//       through cleanly.
//
// Recommended Map.addLayer pattern:
//   Map.addLayer(
//     terrainShade(myImage, {min:0, max:1, palette:['888888', ...]}, aoi),
//     {},                                  // empty viz - image is already RGB
//     'My layer',
//     true,
//     0.75                                 // 5th arg = opacity (0-1)
//   );
function terrainShade(dataImg, vizParams, region, opts) {
  opts = opts || {};
  var shadeFloor    = (opts.shadeFloor    !== undefined) ? opts.shadeFloor    : 0.35;
  var demScale      = (opts.demScale      !== undefined) ? opts.demScale      : 500;
  var azimuth       = (opts.azimuth       !== undefined) ? opts.azimuth       : 315;
  var elevation     = (opts.elevation     !== undefined) ? opts.elevation     : 35;
  var exaggeration  = (opts.exaggeration  !== undefined) ? opts.exaggeration  : 5;

  // IMPORTANT: reproject the SRTM DEM to a moderate scale (default 500 m)
  // BEFORE computing hillshade. Native 90 m hillshade averages into flat
  // grey at country-overview zoom (display tiles ~3-5 km/pixel), which is
  // where the shading needs to be visible. 500 m DEM preserves cordillera
  // ridge structure at country zoom while keeping per-tile compute cheap.
  // For neighborhood-zoom drill-down, pass {demScale: 90} to get the full
  // SRTM native detail.
  //
  // VERTICAL EXAGGERATION (the key knob for "more visible terrain"):
  // multiply the elevations themselves before computing hillshade. Slopes
  // appear steeper, ridges and valleys deepen, hillshade contrast climbs
  // dramatically -- but the output still ranges [0, 1], so colors are NOT
  // crushed darker (unlike a gamma curve or a lower shadeFloor). This is
  // the standard cartographic move (Google Earth 3D, ArcGIS Pro relief
  // renderer, Mapbox terrain). Default 5x is noticeable without looking
  // alien. For absurdly dramatic relief pass {exaggeration: 10}; for
  // a subtle effect pass {exaggeration: 2}.
  var srtm = ee.Image('CGIAR/SRTM90_V4').clip(region)
    .reproject({crs: 'EPSG:4326', scale: demScale})
    .multiply(exaggeration);

  // Readable cartographic relief: low sun (elevation 35 deg) for visible
  // shadows, 40-240 stretch on the hillshade, floored at 0.35 so shadow
  // pixels stay at 35% brightness while highlights stay at 100%. A 65-point
  // swing -- enough to see ridge structure clearly without crushing colors.
  // The exaggerated DEM above is what makes the terrain "pop" -- this part
  // of the chain just controls how dark the shadows get.
  var hillshade = ee.Terrain.hillshade(srtm, azimuth, elevation)
    .unitScale(40, 240).clamp(0, 1)
    .multiply(1 - shadeFloor).add(shadeFloor)
    .rename('shade');

  // Render data as RGB and multiply by hillshade. No masking: full AOI
  // coverage; low palette stops (grey) carry the no-threat regions.
  var rgb = dataImg.visualize(vizParams);
  return rgb.multiply(hillshade);
}

// ============================================================
// === SHARED: REFERENCE-FEATURES OVERLAY HELPER ============
// ============================================================
// Adds roads + major rivers as thin reference layers ABOVE the posterior
// risk surface. Both are hillshade-modulated using the same DEM exaggeration
// as terrainShade(), so the lines visually "follow" the terrain in the same
// way the risk surface does -- consistent cartographic feel.
//
// CITY NAMES come from the underlying Google basemap labels, which read
// through the 0.75 opacity of the posterior layer. To bring labels forward,
// users can switch Map basemaps in the GEE editor (Map > Roads / Hybrid).
//
// Roads:  GRIP4 (the same global merged vector source the model already
//         uses for exposure analysis). Painted at 1 pixel width, white,
//         hillshade-modulated, semi-transparent.
// Rivers: HydroSHEDS Free Flowing Rivers, filtered to major rivers
//         (default >= 1000 km^2 upstream catchment) to avoid stream-network
//         clutter at country zoom. Painted at 2 pixel width, medium blue,
//         hillshade-modulated.
//
// Both layers are added with default opacity values that let the posterior
// risk surface stay the visual centerpiece while reference features
// provide spatial context.
function addReferenceFeatures(aoi, opts) {
  opts = opts || {};
  var hsExag        = (opts.exaggeration   !== undefined) ? opts.exaggeration   : 5;
  var roadsOpacity  = (opts.roadsOpacity   !== undefined) ? opts.roadsOpacity   : 0.65;
  // Rivers sit ABOVE the risk surface, so a heavy line competes with the very
  // thing the map is about. Dropped to 0.40: still legible as orientation,
  // no longer reading as data.
  var riversOpacity = (opts.riversOpacity  !== undefined) ? opts.riversOpacity  : 0.40;
  var minUpstreamSkm= (opts.minUpstreamSkm !== undefined) ? opts.minUpstreamSkm : 1000;
  // GRIP4 road-type filter. GP_RTP values: 1 highways, 2 primary,
  // 3 secondary, 4 tertiary, 5 local. Default 2 = highways + primary
  // (the "Google Earth at country zoom" look). For sub-region or
  // neighborhood drill-down, pass {maxRoadType: 3 or 4} for more detail.
  var maxRoadType   = (opts.maxRoadType    !== undefined) ? opts.maxRoadType    : 2;

  // Reuse the terrainShade hillshade chain for visual consistency with
  // the posterior layer.
  var srtm = ee.Image('CGIAR/SRTM90_V4').clip(aoi)
    .reproject({crs: 'EPSG:4326', scale: 500})
    .multiply(hsExag);
  var hs = ee.Terrain.hillshade(srtm, 315, 35)
    .unitScale(40, 240).clamp(0, 1)
    .multiply(0.65).add(0.35);

  // Roads (white): major roads only, thin, hillshade-modulated.
  // The full GRIP4 network is too dense for country-zoom display, so we
  // filter by GP_RTP <= maxRoadType.
  var roads = grip4AllRoads(aoi)
    .filter(ee.Filter.lte('GP_RTP', maxRoadType));
  var roadsImg = ee.Image().byte()
    .paint(roads, 1, 1).clip(aoi)
    .selfMask().visualize({palette: ['ffffff']});
  // Roads OFF by default -- the user toggles them on when needed. Keeps
  // the default map clean for the posterior surface + rivers + cities.
  Map.addLayer(roadsImg.multiply(hs).clip(aoi),
    {}, 'Reference: major roads (GRIP4)', false, roadsOpacity);

  // Rivers (medium blue): thin, hillshade-modulated, major rivers only.
  var rivers = ee.FeatureCollection('WWF/HydroSHEDS/v1/FreeFlowingRivers')
    .filterBounds(aoi)
    .filter(ee.Filter.gte('UPLAND_SKM', minUpstreamSkm));
  var riversImg = ee.Image().byte()
    .paint(rivers, 1, 2).clip(aoi)
    .selfMask().visualize({palette: ['1565c0']});
  Map.addLayer(riversImg.multiply(hs).clip(aoi),
    {}, 'Reference: major rivers (HydroSHEDS)', true, riversOpacity);

  // ----- CITY-CENTER DOTS: REMOVED -----
  // A GPW-threshold + reduceToVectors pass painted gold dots at population
  // centres. Removed: the dots duplicated the basemap's own city labels
  // without naming anything, and reduceToVectors at 5 km over a country AOI
  // is a real cost for a purely decorative layer. The basemap label restyling
  // below is what actually makes city names readable, and it is kept.

  // ----- BASEMAP LABEL EMPHASIS -----
  // Restyles the underlying Google Maps basemap so city / state / country
  // labels are bold-black with a thick white halo, making them read clearly
  // through the 0.75 posterior opacity. Pass {applyLabelStyle: false} to
  // leave the basemap untouched.
  if (opts.applyLabelStyle !== false) {
    Map.setOptions('CapybaraLabels', {
      CapybaraLabels: [
        // De-emphasize basemap roads (we provide our own roads layer)
        {featureType: 'road', elementType: 'geometry', stylers: [{visibility: 'off'}]},
        {featureType: 'road', elementType: 'labels',   stylers: [{visibility: 'off'}]},
        // Soften basemap geometry so labels stand out
        {featureType: 'landscape', elementType: 'geometry',
         stylers: [{lightness: 25}, {saturation: -30}]},
        // City labels: bold black with thick white halo
        {featureType: 'administrative.locality', elementType: 'labels.text.fill',
         stylers: [{color: '#000000'}, {weight: 700}]},
        {featureType: 'administrative.locality', elementType: 'labels.text.stroke',
         stylers: [{color: '#ffffff'}, {weight: 4}]},
        // Country labels
        {featureType: 'administrative.country', elementType: 'labels.text.fill',
         stylers: [{color: '#000000'}]},
        {featureType: 'administrative.country', elementType: 'labels.text.stroke',
         stylers: [{color: '#ffffff'}, {weight: 5}]},
        // State / department / province labels
        {featureType: 'administrative.province', elementType: 'labels.text.fill',
         stylers: [{color: '#222222'}]},
        {featureType: 'administrative.province', elementType: 'labels.text.stroke',
         stylers: [{color: '#ffffff'}, {weight: 3}]}
      ]
    });
  }
}

// ============================================================
// === SHARED: ACTIVE-FIRES OVERLAY (FIRMS, last N days) =====
// ============================================================
// Adds a bright-red active-fire detection layer ABOVE the posterior.
// Pulls from FIRMS (combined VIIRS S-NPP + NOAA-20 + MODIS near-real-
// time fire detections) over the last N days (default 7). Pixels where
// the brightness temperature exceeds the standard fire threshold light
// up; everything else is transparent. Default ON for wildfire mode --
// active fires are immediate operational context.
//
// To customize: pass {daysBack: 14} for a longer trailing window, or
// {threshold: 310} for a more permissive (lower-temperature) detection
// (default 320 K = standard fire detection threshold).
function addActiveFiresLayer(aoi, opts) {
  opts = opts || {};
  var daysBack  = (opts.daysBack  !== undefined) ? opts.daysBack  : 7;
  var threshold = (opts.threshold !== undefined) ? opts.threshold : 320;
  var shown     = (opts.shown     !== undefined) ? opts.shown     : true;
  var nowD   = ee.Date(Date.now());
  var startD = nowD.advance(-daysBack, 'day');
  var firms  = ee.ImageCollection('FIRMS').filterDate(startD, nowD).filterBounds(aoi);
  // FIRMS provides T21 (MODIS brightness) and confidence. Take the max
  // brightness over the window so any pixel touched by fire stands out.
  var firesMax  = firms.select('T21').max().clip(aoi);
  var fireMask  = firesMax.gt(threshold).selfMask().rename('active_fire');
  Map.addLayer(
    fireMask,
    {palette: ['ff3300'], min: 0, max: 1},
    'Active fires (FIRMS, last ' + daysBack + ' d)',
    shown,
    0.9
  );
}

// ============================================================
// === SHARED: BASIN-AGGREGATED RISK OVERLAY ================
// ============================================================
// Aggregates the per-pixel posterior risk surface to HydroATLAS basins
// and paints each basin with its mean posterior. Gives a cleaner
// "watershed-level" reading than the per-pixel surface, useful when a
// decision-maker is allocating resources by basin (which is how a lot
// of civil-protection geography is organised). Default OFF -- the user
// toggles it on for the watershed view.
//
// Basin level: default 8 (sub-basin, ~1000-5000 km^2). For very small
// AOIs pass {basinLevel: '10'} or '12' for finer breakdown; for huge
// countries pass '6' or '7' for major basins.
function addBasinAggregatedRiskLayer(threatImg, aoi, name, palette, opts) {
  opts = opts || {};
  var basinLevel    = (opts.basinLevel    !== undefined) ? opts.basinLevel    : '08';
  var reduceScale   = (opts.reduceScale   !== undefined) ? opts.reduceScale   : 5000;
  var paintScale    = (opts.paintScale    !== undefined) ? opts.paintScale    : 1000;
  var shown         = (opts.shown         !== undefined) ? opts.shown         : false;

  // PERFORMANCE: collapse the deep compute graph of the posterior into a
  // single coarse image BEFORE the per-basin reduce. Otherwise EE re-walks
  // the whole legacy + Bayes chain once per basin, which times out on
  // dense L8 grids (Colombia ~7000 basins). Pre-aggregating to reduceScale
  // turns the per-basin reduce into a cheap pixel-average.
  var threatCoarse = threatImg
    .reduceResolution({reducer: ee.Reducer.mean(), maxPixels: 4096, bestEffort: true})
    .reproject({crs: 'EPSG:4326', scale: reduceScale})
    .unmask(0)
    .rename('risk');

  var basins = ee.FeatureCollection('WWF/HydroATLAS/v1/Basins/level' + basinLevel)
    .filterBounds(aoi);

  // PERFORMANCE: reduceRegions (plural) is much cheaper than mapping
  // reduceRegion over the FC -- it batches the operation server-side.
  var basinsAgg = threatCoarse.reduceRegions({
    collection: basins,
    reducer: ee.Reducer.mean().setOutputs(['risk_mean']),
    scale: reduceScale,
    tileScale: 16
  }).map(function(f) {
    return f.set('risk_mean',
      ee.Number(ee.Algorithms.If(f.get('risk_mean'), f.get('risk_mean'), 0)));
  });

  // Paint per-basin mean back as an image.
  var basinImg = ee.Image.constant(0).float()
    .paint({featureCollection: basinsAgg, color: 'risk_mean'})
    .reproject({crs: 'EPSG:4326', scale: paintScale})
    .clip(aoi);
  Map.addLayer(
    basinImg,
    {min: 0, max: 1, palette: palette || ['888888','ffe6b3','ff7a3d','cc0000']},
    name + ' (basin-aggregated, HydroATLAS L' + basinLevel + ')',
    shown,
    0.8
  );
  // Basin boundaries as a thin outline layer, also default off.
  var basinOutline = ee.Image().byte().paint(basins, 1, 1).selfMask();
  Map.addLayer(
    basinOutline,
    {palette: ['ffffff']},
    name + ' (basin boundaries, L' + basinLevel + ')',
    false,
    0.5
  );
}

// ============================================================
// === SHARED: COLLAPSIBLE EXPOSURE PANEL ====================
// ============================================================
// The exposure table is 11 rows plus a header and occupies a large block of
// the map's bottom-left corner. Over a small AOI it covers the area being
// analysed. Same minimize affordance as the control panel: the header row
// keeps the title and a button, everything else lives in a body panel whose
// visibility toggles.
//
// Returns {panel, body}. Callers add rows to .body and Map.add(.panel).
function makeCollapsiblePanel(titleText, subtitleText, widthPx) {
  widthPx = widthPx || 700;
  var COLLAPSED_W = 340;
  var body = ui.Panel({style: {shown: true, padding: '0', margin: '4px 0 0 0'}});
  var btn = ui.Button({
    label: '-',
    style: {padding: '0 8px', margin: '0', fontWeight: 'bold',
            backgroundColor: '#0d3b66', color: '#ffffff'}
  });
  var outer = ui.Panel({style: {
    position: 'bottom-left', padding: '10px',
    width: widthPx + 'px', backgroundColor: 'rgba(255,255,255,0.96)'}});
  var headerRow = ui.Panel({layout: ui.Panel.Layout.flow('horizontal')});
  headerRow.add(ui.Label(titleText, {
    fontSize: '14px', fontWeight: 'bold', color: '#0d3b66',
    margin: '2px 4px 4px 0', stretch: 'horizontal'}));
  headerRow.add(btn);
  btn.onClick(function() {
    var nowShown = !body.style().get('shown');
    body.style().set('shown', nowShown);
    btn.setLabel(nowShown ? '-' : '+');
    outer.style().set('width', (nowShown ? widthPx : COLLAPSED_W) + 'px');
  });
  outer.add(headerRow);
  // The run-parameter line lives INSIDE the body: when collapsed the user
  // wants the corner back, not a two-line stub.
  if (subtitleText) {
    body.add(ui.Label(subtitleText, {fontSize: '11px', color: '#555', margin: '2px 0 8px 0'}));
  }
  outer.add(body);
  return {panel: outer, body: body};
}

// ============================================================
// === SHARED: EXPOSURE-CATEGORY LAYERS (default OFF) =======
// ============================================================
// Adds one toggleable layer per exposure CATEGORY the model already
// computes (population, cropland, urban, oil palm, protected areas,
// built-up, electric grid, oil & gas, wind farms, solar farms). All
// default OFF so the map stays clean; a user toggles on the category
// they want to inspect against the posterior risk surface.
//
// Each layer uses the SAME upstream FC/image the exposure panel already
// loaded -- so the toggle and the panel numbers are guaranteed to agree.
//
// Colour conventions (chosen to be distinguishable when stacked):
//   Population    -> white-to-red gradient (heatmap)
//   Cropland      -> bright green
//   Urban         -> medium grey
//   Oil palm      -> orange
//   Protected     -> teal polygon outlines
//   Built-up      -> brown
//   Electric grid -> amber lines
//   Oil & gas     -> black dots
//   Wind farms    -> cyan triangles
//   Solar farms   -> yellow squares
//
// Each input is optional; the helper just skips any category not passed.
function addExposureCategoryLayers(opts) {
  opts = opts || {};

  if (opts.population) {
    Map.addLayer(
      opts.population.updateMask(opts.population.gt(0)),
      {min: 0, max: 1000, palette: ['ffffff','ffc4c4','ff5050','b30000']},
      'Exposure: Population (GPWv4)',
      false, 0.75
    );
  }
  if (opts.cropland) {
    Map.addLayer(opts.cropland.selfMask(),
      {palette: ['7cb342']}, 'Exposure: Cropland (MODIS LC 12,14)', false, 0.6);
  }
  if (opts.urban) {
    Map.addLayer(opts.urban.selfMask(),
      {palette: ['9e9e9e']}, 'Exposure: Urban area (MODIS LC 13)', false, 0.6);
  }
  if (opts.oilPalm) {
    Map.addLayer(opts.oilPalm.selfMask(),
      {palette: ['ff8f00']}, treeCropLayerLabel(), false, 0.7);
  }
  if (opts.protectedAreas) {
    Map.addLayer(opts.protectedAreas,
      {color: '00897b'}, 'Exposure: Protected areas (WDPA)', false, 0.6);
  }
  if (opts.builtup) {
    Map.addLayer(opts.builtup.selfMask(),
      {palette: ['6d4c41']}, 'Exposure: Built-up footprint (GHSL)', false, 0.6);
  }
  if (opts.electricGrid) {
    Map.addLayer(opts.electricGrid,
      {color: 'ffb300'}, 'Exposure: Electric grid (sat-io + GMV)', false, 0.85);
  }
  if (opts.oilGasSites) {
    Map.addLayer(opts.oilGasSites,
      {color: '000000'}, 'Exposure: Oil & gas sites (OGIM)', false);
  }
  if (opts.windFarms) {
    Map.addLayer(
      opts.windFarms.style({
        color: 'ffffff', fillColor: '00bcd4',
        pointShape: 'triangle', pointSize: 8, width: 2
      }),
      {}, 'Exposure: Wind farms (WRI GPPD)', false
    );
  }
  if (opts.solarFarms) {
    Map.addLayer(
      opts.solarFarms.style({
        color: 'ffffff', fillColor: 'ffeb3b',
        pointShape: 'square', pointSize: 8, width: 2
      }),
      {}, 'Exposure: Solar farms (WRI GPPD)', false
    );
  }
}

// Area thresholds (km2) for the auto profile. Colombia (1.14M) stays
// 'standard' as before; Mexico/Argentina land in 'big_country';
// Brazil/USA/China/Russia/Canada/Australia land in 'huge_country'.
var SIZE_TIER_THRESH = { big: 1.5e6, huge: 4.0e6 };
function profileFromAreaKm2(a) {
  if (a >= SIZE_TIER_THRESH.huge) return 'huge_country';
  if (a >= SIZE_TIER_THRESH.big)  return 'big_country';
  return 'standard';
}

// Status line so non-technical users see what the auto step is doing.
var runStatusLabel = ui.Label('', {fontSize: '11px', color: '#0d3b66', margin: '2px 0 2px 0'});

// Resolve the size profile (sync if manual, async if 'auto'), then run.
function resolveProfileAndRun(s, runnerFn, runnerName) {
  if (s.COUNTRY_SIZE_PROFILE !== 'auto') {
    runStatusLabel.setValue('');
    print('Running ' + runnerName + ' model with settings:', s);
    runnerFn(s);
    return;
  }
  runStatusLabel.setValue('Measuring AOI to pick a size profile...');
  var geom = buildAoiGeom(s);
  geom.area(1e4).divide(1e6).evaluate(function(areaKm2, err) {
    if (err || !isFinite(areaKm2)) {
      // Safe fallback: big_country never crashes, only coarsens.
      s.COUNTRY_SIZE_PROFILE = 'big_country';
      print('AUTO PROFILE: area measurement failed (' + err + '). Falling back to big_country.');
    } else {
      s.COUNTRY_SIZE_PROFILE = profileFromAreaKm2(areaKm2);
      // Carry the measured area into the runner so cost guards that need
      // real area (e.g. the embedding grid) do not have to re-measure or
      // rely on the coarse tier.
      s._aoiAreaKm2 = areaKm2;
      print('AUTO PROFILE: AOI area = ' + Math.round(areaKm2).toLocaleString() +
            ' km2 -> ' + s.COUNTRY_SIZE_PROFILE);
    }
    runStatusLabel.setValue('Profile: ' + s.COUNTRY_SIZE_PROFILE + '. Running...');
    print('Running ' + runnerName + ' model with settings:', s);
    runnerFn(s);
  });
}

// ============================================================
// ===== UI: RUN BUTTON — dispatches to right runner ==========
// ============================================================
var runButton = ui.Button({
  label: '▶  Run model',
  style: {stretch: 'horizontal', fontWeight: 'bold'},
  onClick: function() {
    Map.clear();
    Map.add(controlPanel);

    var hazard = hazardSelect.getValue();
        if (hazard === 'wildfire') {
      var s = {
        countryName: countrySelect.getValue() || 'Colombia',
        adminRegion: subRegionSelect.getValue() || ALL_REGIONS_LABEL,
        runMode: runModeSelect.getValue(),
        COUNTRY_SIZE_PROFILE: countrySizeProfileSelect.getValue(),
        aoiMode: aoiModeSelect.getValue(),
        bufferLon: parseFloat(bufferLon.getValue()),
        bufferLat: parseFloat(bufferLat.getValue()),
        bufferKm: 250,
        bogotaBufferKm: 120,
        vizLayers: wf_vizLayersSelect.getValue(),
        ensoPhase: ensoPhaseSelect.getValue(),
        forecastHorizon: forecastHorizonSelect.getValue(),
        wn2LeadDays: wn2LeadDaysSlider.getValue(),
        wn3LeadDays: wn3LeadDaysSlider.getValue(),
        wn3Mode: wn3ModeSelect.getValue(),
        wn3HiRes: wn3HiResToggle.getValue(),
        cfsLookAheadMonths: cfsLookAheadSlider.getValue(),
        cmip6Scenario: cmip6ScenarioSelect.getValue(),
        cmip6Model: cmip6ModelBox.getValue() || 'ACCESS-CM2',
        cmip6Year: Math.round(cmip6YearSlider.getValue()),
        structureWeight: wf_structWeightSlider.getValue(),
        useRainSuppression: wf_rainToggle.getValue(),
        exportOutputs: wf_exportToggle.getValue(),
        showReferenceFeatures: showRefFeaturesToggle.getValue()
      };
      resolveProfileAndRun(s, runWildfireModel, 'WILDFIRE');
    } else {
      var s = {
        modelClass: fl_modelClassSelect.getValue(),
        countryName: countrySelect.getValue() || 'Colombia',
        adminRegion: subRegionSelect.getValue() || ALL_REGIONS_LABEL,
        runMode: runModeSelect.getValue(),
        PRIOR_BALANCE_MODE: fl_priorBalanceSelect.getValue(),
        COUNTRY_SIZE_PROFILE: countrySizeProfileSelect.getValue(),
        aoiMode: aoiModeSelect.getValue(),
        bufferLon: parseFloat(bufferLon.getValue()),
        bufferLat: parseFloat(bufferLat.getValue()),
        bufferKm: 250,
        bogotaBufferKm: 120,
        ensoPhase: ensoPhaseSelect.getValue(),
        vizLayers: fl_vizLayersSelect.getValue(),

        forecastHorizon: forecastHorizonSelect.getValue(),
        wn2LeadDays: wn2LeadDaysSlider.getValue(),
        wn3LeadDays: wn3LeadDaysSlider.getValue(),
        wn3Mode: wn3ModeSelect.getValue(),
        cfsLookAheadMonths: cfsLookAheadSlider.getValue(),
        cmip6Scenario: cmip6ScenarioSelect.getValue(),
        cmip6Model: cmip6ModelBox.getValue() || 'ACCESS-CM2',
        cmip6Year: Math.round(cmip6YearSlider.getValue()),

        useEmbeddingPriors: fl_useEmbeddingsToggle.getValue(),
        useCalibration:     fl_useCalibrationToggle.getValue(),
        showComponents:     fl_showComponentsToggle.getValue(),
        exportOutputs:      fl_useExportsToggle.getValue(),
        showReferenceFeatures: showRefFeaturesToggle.getValue()
      };
      resolveProfileAndRun(s, runFloodModel, 'FLOOD');
    }
  }
});

// ============================================================
// ============= CONTROL PANEL ASSEMBLY =======================
// ============================================================

var controlPanel = ui.Panel({
  style: {
    position: 'top-right',
    padding: '8px',
    width: '360px',
    maxHeight: '88%',
    backgroundColor: 'rgba(255,255,255,0.97)'
  }
});

// Body (collapsible) + minimize button
var controlPanelBody = ui.Panel({style: {shown: true, padding: '0', margin: '4px 0 0 0'}});
var minimizeButton = ui.Button({
  label: '−',
  style: {padding: '0 8px', margin: '0', fontWeight: 'bold', backgroundColor: '#0d3b66', color: '#ffffff'}
});
minimizeButton.onClick(function(){
  var nowShown = !controlPanelBody.style().get('shown');
  controlPanelBody.style().set('shown', nowShown);
  minimizeButton.setLabel(nowShown ? '−' : '+');
  controlPanel.style().set('width', nowShown ? '360px' : '230px');
});

var headerRow = ui.Panel({layout: ui.Panel.Layout.flow('horizontal')});
headerRow.add(ui.Label('Capybara EWS — Multi-Hazard Model', {
  fontWeight: 'bold', fontSize: '14px', color: '#0d3b66',
  margin: '2px 4px 4px 0', stretch: 'horizontal'
}));
headerRow.add(minimizeButton);
controlPanel.add(headerRow);
controlPanel.add(controlPanelBody);

function makeSection(title, startOpen, accent){
  var content = ui.Panel({
    style: {shown: !!startOpen, padding: '4px 6px 6px 10px', backgroundColor: '#fafafa', margin: '0 0 4px 0'}
  });
  var header = ui.Button({
    label: (startOpen ? 'v  ' : '>  ') + title,
    style: {stretch: 'horizontal', textAlign: 'left', backgroundColor: accent || '#eef4fa', margin: '3px 0 0 0', padding: '3px 6px'}
  });
  header.onClick(function(){
    var nowShown = !content.style().get('shown');
    content.style().set('shown', nowShown);
    header.setLabel((nowShown ? 'v  ' : '>  ') + title);
  });
  return {header: header, content: content};
}
function tinyLabel(t){ return ui.Label(t, {fontSize:'11px', color:'#444', margin:'4px 0 1px 0'}); }
function helpLabel(t){ return ui.Label(t, {fontSize:'10px', color:'#777', margin:'0 0 4px 0'}); }

// --- Top of body: hazard selector + run button + country ---
controlPanelBody.add(tinyLabel('Hazard'));
controlPanelBody.add(hazardSelect);
controlPanelBody.add(runButton);
controlPanelBody.add(runStatusLabel);
controlPanelBody.add(tinyLabel('Country'));
controlPanelBody.add(countrySelect);
controlPanelBody.add(tinyLabel('Sub-region (state / department)'));
controlPanelBody.add(helpLabel('For big countries: pick one region to run it at full resolution.'));
controlPanelBody.add(subRegionSelect);

// --- Section: Forecast horizon (shared, open by default) ---
var secFcst = makeSection('Forecast horizon', true);
secFcst.content.add(helpLabel('Forecast dataset that drives the hazard layer.'));
secFcst.content.add(forecastHorizonSelect);
secFcst.content.add(wn3Panel);
secFcst.content.add(wn2Panel);
secFcst.content.add(cfsPanel);
secFcst.content.add(cmip6Panel);
controlPanelBody.add(secFcst.header);
controlPanelBody.add(secFcst.content);

// --- Section: Region & AOI (shared) ---
var secAoi = makeSection('Region & AOI', false);
secAoi.content.add(tinyLabel('AOI mode'));
secAoi.content.add(aoiModeSelect);
var llRow = ui.Panel({layout: ui.Panel.Layout.flow('horizontal')});
llRow.add(ui.Label('Lon:', {color:'#555', margin:'6px 2px 0 0'}));
llRow.add(bufferLon);
llRow.add(ui.Label('Lat:', {color:'#555', margin:'6px 2px 0 6px'}));
llRow.add(bufferLat);
secAoi.content.add(helpLabel('Buffer center (used when AOI=buffer)'));
secAoi.content.add(llRow);
controlPanelBody.add(secAoi.header);
controlPanelBody.add(secAoi.content);

// --- Section: Model behavior (shared) ---
var secModel = makeSection('Model behavior (shared)', false);
secModel.content.add(tinyLabel('Run mode'));
secModel.content.add(runModeSelect);
secModel.content.add(tinyLabel('Country size profile'));
secModel.content.add(helpLabel('auto = measures the AOI and picks standard / big_country / huge_country for you.'));
secModel.content.add(countrySizeProfileSelect);
secModel.content.add(showRefFeaturesToggle);
controlPanelBody.add(secModel.header);
controlPanelBody.add(secModel.content);

// --- Section: ENSO (shared) ---
var secEnso = makeSection('ENSO phase (baseline filter)', false);
secEnso.content.add(helpLabel(
  'Wildfire: default all_years. Flood: la_nina is the WET phase (default) — semantically inverted from fires.'
));
secEnso.content.add(ensoPhaseSelect);
controlPanelBody.add(secEnso.header);
controlPanelBody.add(secEnso.content);

// --- Section: WILDFIRE-specific options (v2 Cerros method) ---
var wfSection = makeSection('Wildfire options', true, '#fbeae6');
wfSection.content.add(helpLabel('v2 model: priority = receptivity (necessary conditions, Liebig min) x size-potential (vegetation homogeneity from satellite embeddings) x historic ignition density. Output is a continuous priority surface; exposure is reported as priority-weighted expected values, comparable across runs and with the flood model.'));
wfSection.content.add(tinyLabel('Structure weight'));
wfSection.content.add(helpLabel('0 = receptivity-led (this week dominates). 1 = structure-led (landscape dominates). Default 0.5 balances both.'));
wfSection.content.add(wf_structWeightSlider);
wfSection.content.add(wf_rainToggle);
wfSection.content.add(helpLabel('Forecast precipitation over the hazard window suppresses fire weather (GFS and WeatherNext 2). Applied as a multiplicative gate so rain can override hot/windy conditions, with a floor so a missed forecast cannot zero the surface. CFSv2 and CMIP6 already carry precipitation in their own index and are unaffected.'));
wfSection.content.add(tinyLabel('Visualization layers'));
wfSection.content.add(wf_vizLayersSelect);
wfSection.content.add(wf_exportToggle);
controlPanelBody.add(wfSection.header);
controlPanelBody.add(wfSection.content);
// --- Section: FLOOD-specific options ---
var flSection = makeSection('Flood options', false, '#eaf2fa');
flSection.content.add(tinyLabel('Model class'));
flSection.content.add(fl_modelClassSelect);
flSection.content.add(helpLabel('Simple = 6-component hazard only. Bayesian = fusion with priors.'));
flSection.content.add(tinyLabel('Prior balance (Bayesian only)'));
flSection.content.add(fl_priorBalanceSelect);
flSection.content.add(tinyLabel('Visualization layers'));
flSection.content.add(fl_vizLayersSelect);
flSection.content.add(fl_useEmbeddingsToggle);
flSection.content.add(fl_useCalibrationToggle);
flSection.content.add(fl_showComponentsToggle);
flSection.content.add(fl_useExportsToggle);
controlPanelBody.add(flSection.header);
controlPanelBody.add(flSection.content);

// Visibility: show only the active hazard's section
function applyHazardVisibility(h){
  wfSection.header.style().set('shown',  h === 'wildfire');
  wfSection.content.style().set('shown', h === 'wildfire');
  flSection.header.style().set('shown',  h === 'flood');
  flSection.content.style().set('shown', h === 'flood');
  // Sensible ENSO defaults per hazard (do NOT override the user's explicit choice in subsequent runs)
  ensoPhaseSelect.setValue(h === 'wildfire' ? 'all_years' : 'la_nina');
}
hazardSelect.onChange(applyHazardVisibility);
applyHazardVisibility(hazardSelect.getValue());

Map.add(controlPanel);

countriesFC_UI.aggregate_array('ADM0_NAME').sort().evaluate(function(list){
  countrySelect.items().reset(list);
  countrySelect.setValue('Colombia', false);
  repopulateSubRegions('Colombia');
});
countrySelect.onChange(function(c){ repopulateSubRegions(c); });

// ============================================================
// ===== SHARED: WEATHERNEXT 3 ACCESS LAYER ===================
// ============================================================
// WeatherNext 3 (0.1 deg) differs from WN2 in four ways that matter, and
// each one is a place where copying the WN2 code would be wrong:
//
//  1. BANDS ARE ALREADY ENSEMBLE STATISTICS. 19 variables x 6 statistics
//     (mean, p10, p25, p50, p75, p90) = 114 bands. WN2 shipped raw member
//     fields that we divided by 64 to get the ensemble mean. Doing that
//     here would divide an already-averaged field by 64. NO DIVISION.
//  2. PROPERTIES ARE RENAMED: start_time (init), end_time (valid),
//     forecast_hour (SINGULAR; WN2 used forecast_hour too, GFS uses
//     forecast_hourS - all three spellings now appear in this file).
//  3. HUMIDITY IS DEWPOINT, NOT SPECIFIC HUMIDITY. That is an upgrade:
//     relative humidity can be computed properly from T and Td instead of
//     unit-scaling specific humidity over an arbitrary range, which is
//     what the WN2 branch does.
//  4. NATIVE 1-HOUR TIMESTEPS at 0.1 deg (~11 km, vs WN2's 0.25 deg
//     ~25 km). Finer, but a 7-day window is 168 images instead of 28, so
//     the mean fields are strided (see WN3_STRIDE_H).
//
// Access requires the same WeatherNext Data Request form as WN2.
var WN3_ID      = 'projects/gcp-public-data-weathernext/assets/weathernext_3_0_0_0p1deg';
var WN3_SCALE   = 11132;   // documented native pixel size, metres

// ---- WeatherNext 3 at 0.05 deg (~5.6 km): STATION-TRAINED HEADS ONLY ----
// Read the band list before assuming this is "WN3 but finer". It is not a
// higher-resolution copy of the 0.1 deg product: it carries TWELVE bands,
// namely station_head_temperature_2m and station_head_dewpoint_temperature_2m
// at six percentiles each. There is NO wind and NO precipitation at 0.05 deg,
// so it cannot drive the fire-weather index alone and is useless to the flood
// runner (which needs precipitation and nothing else).
//
// What it IS good for: those two variables are trained directly against raw
// weather-station observations rather than reanalysis grids, so they match
// what a thermometer on the ground actually reads. In the fire-weather index
// temperature (0.35) plus relative humidity from dewpoint (0.30) carry 0.65 of
// the total weight, so sourcing them at 5.6 km and station-calibrated is a
// real gain in steep terrain -- the Cerros span roughly two pixels at 11 km
// and about four at 5.6 km.
//
// The hybrid is therefore honest but PARTIAL: T and RH at 5.6 km, wind and
// rain still 11 km resampled onto the finer grid. Resampling adds no
// information to those two, and the run label says so.
var WN3_ID_HI    = 'projects/gcp-public-data-weathernext/assets/weathernext_3_0_0_0p05deg';
var WN3_SCALE_HI = 5566;   // documented native pixel size, metres
var WN3_STRIDE_H = 3;      // sample mean fields every N hours; precip is NEVER
                           // strided (a sum must see every timestep)

// Relative humidity from temperature and dewpoint, Magnus-Tetens.
// Both inputs in kelvin; returns percent. This replaces the specific-humidity
// proxy the WN2 branch uses, and is the physically correct fire-weather term.
function rhFromDewpoint(tK, tdK) {
  var a = 17.625, b = 243.04;
  var tC  = tK.subtract(273.15);
  var tdC = tdK.subtract(273.15);
  var num = tdC.multiply(a).divide(tdC.add(b));
  var den = tC.multiply(a).divide(tC.add(b));
  return num.subtract(den).exp().multiply(100).clamp(0, 100).rename('rh');
}

// Resolve the most recent initialization that ACTUALLY REACHES the requested
// lead. WN3 mixes two init cadences: synoptic runs (00/06/12/18 UTC) go to
// 360 h, interim hourly runs only to 48 h. Naively taking the latest init
// would silently truncate a 7-day request to 48 h whenever an interim run is
// newest. Probing for images that already carry the target forecast_hour and
// taking the latest start_time among those returns the newest init that can
// serve the request. start_time is an ISO-8601 string, which sorts
// lexicographically in chronological order, so a string sort is valid here.
function wn3LatestInitFor(leadH, aoi) {
  var nowMs = Date.now();
  var recent = ee.ImageCollection(WN3_ID)
    .filterDate(ee.Date(nowMs - 4 * 86400000), ee.Date(nowMs + 17 * 86400000))
    .filterBounds(aoi);
  var probe = recent.filter(ee.Filter.eq('forecast_hour', leadH));
  probe = ee.ImageCollection(ee.Algorithms.If(probe.size().gt(0), probe, recent));
  return ee.String(ee.Image(probe.sort('start_time', false).first()).get('start_time'));
}

// One initialization, trimmed to the lead window.
//   strided = true  -> every WN3_STRIDE_H hours (mean fields, cost control)
//   strided = false -> every hour (precipitation sums)
function wn3Run(initStr, leadH, strided, aoi, collectionId) {
  var c = ee.ImageCollection(collectionId || WN3_ID)
    .filter(ee.Filter.eq('start_time', initStr))
    .filter(ee.Filter.gt('forecast_hour', 0))
    .filter(ee.Filter.lte('forecast_hour', leadH))
    .filterBounds(aoi);
  if (strided) {
    c = c.filter(ee.Filter.inList('forecast_hour',
      ee.List.sequence(WN3_STRIDE_H, leadH, WN3_STRIDE_H)));
  }
  return c;
}

// Pick the band suffix for a variable given the scenario mode and the
// DIRECTION in which that variable becomes dangerous. This is the subtle
// part: "adverse" is not one percentile. Hot is p90 but dry is p10; for
// wildfire less rain is adverse (p10) while for flood more rain is adverse
// (p90). Passing the direction explicitly at each call site keeps that
// asymmetry visible instead of hidden in a global flag.
//   dir = 'high' -> adverse is the p90 band
//   dir = 'low'  -> adverse is the p10 band
function wn3Band(varName, mode, dir) {
  if (mode !== 'adverse') return varName + '_mean';
  return varName + (dir === 'low' ? '_p10' : '_p90');
}

// ============================================================
// =================== RUNNER FUNCTIONS =======================
// ============================================================
// The two runner functions below come from each model's PROD/DEV source
// file and are self-contained. The prior-tempering changes documented in
// the TUNING REVISION block at the top are applied inside each runner.
// ============================================================


// =====================================================
// === runWildfireModel (from PROD wildfire model) =====
// =====================================================


// ============================================================================
// V3 ADDITIONS (24 Nov 2026). Everything new in v3 is switched from this one
// object so a run can be returned to v2 behaviour without hunting for flags.
// NOT YET RUN IN EARTH ENGINE: syntax-checked only. Run a small AOI first.
// ============================================================================
var V3 = {
  // Tree-crop exposure row. 'biopama' keeps the v2 oil-palm layer (Descals et
  // al., BIOPAMA). 'forty' uses ForTy 2020 class 5, Tree Crops and
  // Agroforestry (Neumann et al. 2026, doi:10.31223/X58R27). ForTy class 5 is
  // a SUPERSET of oil palm: it also holds rubber, orchards and agroforestry,
  // so the row is relabelled and the two settings are not comparable.
  // Heterogeneity estimator. 'explicit' is the repaired block mean (see the
  // BLOCK-DISPERSION H section); 'pyramid' is the v2 estimator, kept only as
  // a fallback if 'explicit' is too heavy for a very large AOI.
  // Run 1 (24 Nov 2026, 24,550 km2 at 250 m) showed 'explicit' cannot finish
  // interactively, so the route that works is: precompute once with
  // h-precompute-export.js, paste the asset id into hAsset. With hAsset null
  // the default falls back to 'pyramid', which RUNS but is the known defect.
  hAsset: null,                     // e.g. 'projects/tda-reserva/assets/H_explicit_cundinamarca_250m_2024'
  hMethod: 'pyramid',               // 'pyramid' | 'explicit' (tiny AOIs only); ignored if hAsset is set

  treeCropSource: 'biopama',        // 'biopama' | 'forty'
  fortyMinProb: 0.5,                // class-5 probability threshold

  // Antecedent observed rain, wildfire only. Rain already fallen in the last
  // 72 h suppresses fire weather, in addition to the forecast-rain gate.
  // Direction and rough size from the WFIGS case-control fit in
  // kentstephen/aef-landcover-fosberg-cog, docs/hour-memory.md (rain past
  // 72 h: -0.28 per sd, 22,204 ignitions). That is a modest effect, so the
  // floor is mild. The mm thresholds are judgement, not fitted.
  // OFF since run 1: IMERG in Earth Engine lags about 38 h (67 of 144
  // half-hours present), so the window is half empty and the term would be
  // neither the 72 h quantity that was fitted nor a clean zero. Kept for when
  // a timely observed-rain source is wired in.
  useAntecedentRain: false,
  antRainHours: 72, antNilMm: 5, antFullMm: 40, antFloor: 0.6,

  // Flood runner: terrain typing of the rain hazards. Added to the map
  // hidden; it is a display layer and changes no numbers.
  showRainHazardType: true
};

/** Tree-crop / oil-palm boolean layer, by V3.treeCropSource. */
function treeCropBool(aoi, bandName) {
  if (V3.treeCropSource === 'forty') {
    var forty = ee.ImageCollection(
        'projects/nature-trace/assets/forest_typology/forest_typology_2020_v1_0_collection')
      .select('TreeCropsAndAgroforestry').mosaic().clip(aoi);
    // Stored 0-250 with scale 0.004, so probability = value / 250.
    return forty.divide(250).gte(V3.fortyMinProb).rename(bandName);
  }
  var op = ee.ImageCollection('BIOPAMA/GlobalOilPalm/v1')
             .select('classification').mosaic().clip(aoi);
  return op.eq(1).or(op.eq(2)).rename(bandName);
}
function treeCropRowLabel() {
  return V3.treeCropSource === 'forty'
    ? 'Tree crops & agroforestry, ForTy (expected exposed)'
    : 'Oil palm area (expected exposed)';
}
function treeCropLayerLabel() {
  return V3.treeCropSource === 'forty'
    ? 'Exposure: Tree crops & agroforestry (ForTy 2020)'
    : 'Exposure: Oil palm (BIOPAMA)';
}

/**
 * Observed rain over the last V3.antRainHours, as a factor in [antFloor, 1].
 * IMERG V07 is half-hourly in mm/hr, so mm = sum * 0.5. A zero image is
 * merged in so an empty window sums to 0 instead of a band-less image; with
 * IMERG latency the window is usually short of its newest hours, which
 * UNDERSTATES rain and therefore errs toward less suppression.
 */
function antecedentRainMm() {
  var end = ee.Date(Date.now());
  var start = end.advance(-V3.antRainHours, 'hour');
  var zero = ee.ImageCollection([ee.Image(0).toFloat().rename('precipitation')]);
  var col = ee.ImageCollection('NASA/GPM_L3/IMERG_V07')
              .filterDate(start, end).select('precipitation');
  print('v3 antecedent rain: IMERG half-hours in window (144 = complete):', col.size());
  return col.map(function (i) { return i.toFloat(); }).merge(zero)
            .sum().multiply(0.5).rename('ant_rain_mm');
}
function antecedentRainFactor(mm) {
  var f = mm.unitScale(V3.antNilMm, V3.antFullMm).clamp(0, 1);
  return ee.Image(1).subtract(f.multiply(1 - V3.antFloor)).rename('ant_rain_factor');
}

/**
 * Terrain typing of the three rain hazards. The same storm produces
 * different hazards depending on where the water goes, and terrain is what
 * decides that:
 *   3 landslide-prone : slope >= 15 deg
 *   2 flash flood     : near a channel (HAND <= 10 m), small catchment
 *                       (10 to 1000 km2 upstream), slope < 15 deg
 *   1 riverine flood  : valley floor (HAND <= 5 m), large catchment
 *                       (>= 1000 km2 upstream), slope < 5 deg
 * Thresholds are conventional starting values, not calibrated here. This is
 * a WHERE layer only. WHEN differs too and is not in this layer: riverine
 * floods answer to multi-day basin accumulation, flash floods to hourly
 * intensity, landslides to intensity on already-wet ground.
 */
function rainHazardType(aoi) {
  var slope = ee.Terrain.slope(ee.Image('USGS/SRTMGL1_003'));
  var mh = ee.Image('MERIT/Hydro/v1_0_1');
  var hnd = mh.select('hnd'), upa = mh.select('upa');
  var riverine = hnd.lte(5).and(upa.gte(1000)).and(slope.lt(5));
  var flash = hnd.lte(10).and(upa.gte(10)).and(upa.lt(1000)).and(slope.lt(15));
  var slide = slope.gte(15);
  return ee.Image(0).where(riverine, 1).where(flash, 2).where(slide, 3)
           .selfMask().clip(aoi).rename('rain_hazard_type');
}

function runWildfireModel(settings) {
  // ==========================================================
  // WILDFIRE v2 - CERROS-VALIDATED METHOD
  // ----------------------------------------------------------
  // priority = receptivity x size-potential x ignition, where:
  //   receptivity   = Liebig MIN of necessary conditions
  //                   (fuel presence, fuel load, dryness, fire weather).
  //                   The weakest condition governs; abundant fuel
  //                   cannot compensate a wet soil.
  //   size-potential= vegetation homogeneity from Google AlphaEarth
  //                   Satellite Embedding: H = 1 - |neighborhood mean
  //                   unit vector|, inverted and percentile-normalized.
  //                   Homogeneous fuel carries large fires; diverse
  //                   mosaic buffers them (Feged 2026, validated on
  //                   299 Bomberos ground-truth fires, 2009-2025).
  //   ignition      = FIRMS 3-year kernel density, p98-normalized,
  //                   kept RAW (skewed) - that is the point-at-hotspots
  //                   character that makes the output prioritizable.
  //
  // Output: a continuous priority surface, reported through a
  // priority-weighted expected-exposure panel (same format as v1 and as
  // the flood runner, so numbers stay comparable across runs).
  //
  // What was removed relative to v1: Bayesian log-odds / intersection
  // fusion, prior rescaling and clamping, naive calibration, the
  // fire-archetype embedding prior, the legacy_simple multiplicative
  // mode (PML frozen at 2020), prior-balance presets, fusion-mode and
  // sharpening controls. The forecast horizons (GFS / WeatherNext 2 /
  // CFSv2 / CMIP6), ENSO conditioning, exposure accounting, size
  // profiles and the flood runner are unchanged.
  // ==========================================================
  var runMode              = settings.runMode;
  var countryName          = settings.countryName;
  var COUNTRY_SIZE_PROFILE = settings.COUNTRY_SIZE_PROFILE;
  var ensoPhase            = settings.ensoPhase || 'all_years';
  var vizLayers            = settings.vizLayers || 'priority_plus_components';
  var DEBUG                = (runMode === 'debugging');
  var forecastHorizon      = settings.forecastHorizon || 'short_term';
  var wn2LeadDays          = settings.wn2LeadDays || 7;
  var wn3LeadDays          = settings.wn3LeadDays || 7;
  var wn3Mode              = settings.wn3Mode || 'mean';
  var cfsLookAheadMonths   = settings.cfsLookAheadMonths || 3;
  var cmip6Scenario        = settings.cmip6Scenario || 'ssp245';
  var cmip6Model           = settings.cmip6Model || 'ACCESS-CM2';
  var cmip6Year            = settings.cmip6Year || 2040;
  var W_STRUCT    = (settings.structureWeight  !== undefined) ? settings.structureWeight  : 0.5;
  var EXPORTS_ON  = settings.exportOutputs === true;

  print('=== WILDFIRE v2 (Cerros method): receptivity x size-potential x ignition ===');
  print('Structure weight ' + W_STRUCT +
        ' (0 = receptivity-led / this week dominates, 1 = structure-led / landscape dominates)');

  // ---- CONFIG ----
  var CFG = {
    fineScale: 500, displayScale: 2000, fineCrs: 'EPSG:4326',
    hetScale: 100, embYear: 2024,   // hetRadiusPx retired: block dispersion replaces the moving window
    maxPixels: 1e13, statsScale: 6000, exposureScale: 1000,
    maxForecastHours: 504,
    igniteYears: 3, igniteKernelM: 20000, igniteSmoothM: 8000, ignitePctlHi: 98,
    chirpsTrailDays: 90, chirpsBaselineYrs: 10, chirpsSmoothM: 8000,
    ndwiDays: 48, ndwiScale: 250,
    weatherPctlLo: 8, weatherPctlHi: 92, weatherSharpness: 2.5,
    // FORECAST-RAIN SUPPRESSION. Forecast precipitation over the hazard
    // window suppresses fire weather. Applied as a MULTIPLICATIVE GATE,
    // not a fourth additive term: in an additive index a downpour could
    // only pull the score down by its own weight, whereas physically rain
    // removes the fire-weather condition regardless of how hot or windy
    // it is. That is also the Liebig logic the rest of the model uses.
    //   <= rainNilMm      over the window -> factor 1.00 (no suppression)
    //   >= rainFullMm     over the window -> factor rainFloor
    //   between           -> smooth (squared) ramp, because light rain on
    //                        cured fine fuel re-dries within hours while
    //                        heavy rain genuinely wets the profile.
    // rainFloor is deliberately NOT zero: forecast rain misses, and a
    // floor keeps the surface honest about forecast uncertainty.
    useRainSuppression: true,
    rainNilMm: 5, rainFullMm: 30, rainFloor: 0.15,
    loadFloor: 0.3,
    populationScale: 1000, croplandScale: 500, urbanScale: 500,
    oilPalmScale: 250, protectedAreaScale: 500, builtupScale: 500,
    probEps: 0.001
  };
  if (settings.useRainSuppression === false) CFG.useRainSuppression = false;
  if (runMode === 'fast')      { CFG.fineScale = 1000; CFG.displayScale = 4000; CFG.hetScale = 250; }
  if (runMode === 'debugging') { CFG.fineScale = 2000; CFG.displayScale = 6000; CFG.hetScale = 500; CFG.maxForecastHours = 24; }

  // ---- AOI + SIZE PROFILE ----
  var aoi = buildAoiGeom(settings);
  var SIZE_TIER = (COUNTRY_SIZE_PROFILE === 'huge_country') ? 2 :
                  (COUNTRY_SIZE_PROFILE === 'big_country')  ? 1 : 0;

  // ---------------------------------------------------------------
  // HETEROGENEITY SCALE IS DRIVEN BY AOI AREA, NOT BY SIZE_TIER.
  // The 64-band embedding chain is the single most expensive operation
  // in this model, and the tier thresholds (1.5 M / 4 M km2) are set for
  // overall compute, not for it. Colombia at 1.14 M km2 classifies as
  // 'standard' and would keep hetScale at 100 m, which exceeds the user
  // memory limit. Scale the embedding grid off measured area instead, so
  // the guard fires regardless of which tier the AOI lands in.
  //   < 20 k km2   (municipal / sub-region)  ->  100 m   full detail
  //   < 100 k km2  (department)              ->  250 m
  //   < 500 k km2  (large department group)  ->  500 m
  //   < 2 M km2    (country)                 -> 1000 m
  //   >= 2 M km2   (continental)             -> 2000 m
  // Sub-region runs keep the fine grid, which is the intended path for
  // detail: national overview coarse, regional drill-down fine.
  var _aoiKm2 = settings._aoiAreaKm2;
  if (!isFinite(_aoiKm2)) {
    _aoiKm2 = (SIZE_TIER >= 2) ? 5.0e6 : (SIZE_TIER >= 1) ? 2.0e6 : 5.0e5;
  }
  var _hetFloor = (_aoiKm2 <  2.0e4) ?  100 :
                  (_aoiKm2 <  1.0e5) ?  250 :
                  (_aoiKm2 <  5.0e5) ?  500 :
                  (_aoiKm2 <  2.0e6) ? 1000 : 2000;
  CFG.hetScale = Math.max(CFG.hetScale, _hetFloor);
  print('Embedding heterogeneity grid: ' + CFG.hetScale + ' m ' +
        '(AOI ~' + Math.round(_aoiKm2).toLocaleString() + ' km2). ' +
        'For finer structure, run a sub-region.');
  if (SIZE_TIER >= 1) {
    CFG.fineScale = Math.max(CFG.fineScale, 3000);
    CFG.displayScale = Math.max(CFG.displayScale, 20000);
    CFG.statsScale = Math.max(CFG.statsScale, 25000);
    CFG.exposureScale = Math.max(CFG.exposureScale, 3000);
    // (hetScale already floored by area above; Math.max keeps the stricter one)
    CFG.hetScale = Math.max(CFG.hetScale, 500);
    CFG.igniteKernelM = Math.max(CFG.igniteKernelM, 50000);
    CFG.maxForecastHours = Math.min(CFG.maxForecastHours, 24);
    CFG.ndwiScale = Math.max(CFG.ndwiScale, 2000);
    print('BIG COUNTRY MODE active - heterogeneity at ' + CFG.hetScale + ' m.');
  }
  if (SIZE_TIER >= 2) {
    CFG.fineScale = Math.max(CFG.fineScale, 6000);
    CFG.displayScale = Math.max(CFG.displayScale, 30000);
    CFG.statsScale = Math.max(CFG.statsScale, 50000);
    CFG.exposureScale = Math.max(CFG.exposureScale, 6000);
    CFG.hetScale = Math.max(CFG.hetScale, 1000);
    print('HUGE COUNTRY MODE active - pick a sub-region for full resolution.');
  }
  var fineScale = CFG.fineScale, fineCrs = CFG.fineCrs;
  var displayScale = CFG.displayScale, maxPixels = CFG.maxPixels;

  // ---- Validated-domain disclosure (JANUS) ----
  var CERROS_BBOX = ee.Geometry.Rectangle([-74.35, 4.30, -73.90, 4.95]);
  aoi.intersects(CERROS_BBOX, 1000).evaluate(function(inside) {
    if (!inside) {
      print('NOTE (validated domain): the heterogeneity -> fire-size relationship ' +
            'was validated on the Bogota Cerros Orientales (299 ground-truth fires, ' +
            '2009-2025). This AOI lies outside that domain: the size-potential layer ' +
            'is an extrapolation and class thresholds should be treated as provisional.');
    }
  });

  // ---- ENSO ----
  var ensoRanges = getEnsoDateRanges(ensoPhase);
  var ensoYearsLabel = getEnsoYearsLabel(ensoPhase);
  if (ensoRanges.length === 0) {
    ensoRanges = getEnsoDateRanges('all_years');
    ensoYearsLabel = getEnsoYearsLabel('all_years') + ' (fallback)';
  }
  print('=== FORECAST HORIZON:', forecastHorizon, '| ENSO:', ensoPhase, '(', ensoYearsLabel, ') ===');

  Map.centerObject(aoi, (SIZE_TIER >= 2) ? 3 : (SIZE_TIER >= 1) ? 4 : (DEBUG ? 9 : 6));
  Map.addLayer(ee.Image().byte().paint(
    ee.FeatureCollection(aoi.simplify((SIZE_TIER >= 1) ? 20000 : 5000)), 1, 2),
    {palette: ['00ff66']}, 'AOI outline', false);

  // ---- Small helpers ----
  function clampProb(p) { return p.clamp(CFG.probEps, 1 - CFG.probEps); }
  function sigmoid(x) { return ee.Image(1).divide(ee.Image(1).add(x.multiply(-1).exp())); }
  function safeMean(ic, bandName, fallbackValue) {
    var fb = ee.Image.constant(fallbackValue || 0).rename(bandName).toFloat();
    return ee.Image(ee.Algorithms.If(ic.size().gt(0),
      ic.mean().rename(bandName).toFloat(), fb)).rename(bandName);
  }
  function pctStretch(img, region, pLo, pHi) {
    var d = img.reduceRegion({
      reducer: ee.Reducer.percentile([pLo, pHi]), geometry: region,
      scale: Math.max(CFG.statsScale, 6000), crs: fineCrs,
      maxPixels: maxPixels, tileScale: 8, bestEffort: true });
    var vals = ee.Dictionary(d).values();
    var lo = ee.Number(ee.Algorithms.If(vals.length().gt(0), vals.get(0), 0));
    var hi = ee.Number(ee.Algorithms.If(vals.length().gt(1), vals.get(1), lo.add(1)));
    var hiSafe = lo.add(hi.subtract(lo).max(1e-6));
    return img.unitScale(lo, hiSafe).clamp(0, 1);
  }
  var smIC = ee.ImageCollection('NASA/SMAP/SPL4SMGP/008').filterBounds(aoi);
  function smapRecentMean(endDate) {
    var start = endDate.advance(-30, 'day');
    var ic = smIC.filterDate(start, endDate);
    var meanRaw = safeMean(ic.select(ic.first() ? ee.List(['sm_surface_wetness']) : ['sm_surface_wetness']), 'sm', 0.5);
    return meanRaw.clip(aoi).rename('soil_moisture_surface');
  }

  // ---- Exposure datasets (unchanged sources) ----
  // v4: GHS-POP 2025, 100 m (was GPW .first() = year 2000).
  var population_count = ee.Image('JRC/GHSL/P2023A/GHS_POP/2025').select('population_count').clip(aoi);
  var LC = ee.ImageCollection('MODIS/006/MCD12Q1')
    .filterDate('2019-01-01', '2019-12-31').first().select('LC_Type1').clip(aoi);
  var croplandBool = LC.eq(12).or(LC.eq(14)).rename('croplandBool');
  var urbanBool    = LC.eq(13).rename('urbanBool');
  var oilPalmBool  = treeCropBool(aoi, 'oilPalmBool');   // v3: V3.treeCropSource
  var protectedAreas = ee.FeatureCollection('WCMC/WDPA/current/polygons').filterBounds(aoi);
  var protectedBool  = ee.Image().byte().paint(protectedAreas, 1).clip(aoi).eq(1).rename('protectedBool');
  var builtupBool = ee.Image('JRC/GHSL/P2016/BUILT_LDSMT_GLOBE_V1').select('built').clip(aoi).gte(3).rename('builtupBool');  // v3: 1=water, 2=unbuilt land
  var electricGridLines = ee.FeatureCollection('projects/sat-io/open-datasets/predictive-global-power-system/distribution-transmission-lines')
    .merge(ee.FeatureCollection('projects/sat-io/open-datasets/facebook/gmv_grid')).filterBounds(aoi);
  var oilInfrastructurePts = ee.FeatureCollection('projects/sat-io/open-datasets/OGIM/oil_and_natural_gas_wells').filterBounds(aoi);
  var powerPlants = ee.FeatureCollection('WRI/GPPD/power_plants').filterBounds(aoi);
  function fuelIsLike(prop, candidates) {
    var filters = candidates.map(function(sv) { return ee.Filter.eq(prop, sv); });
    var f = filters[0];
    for (var i = 1; i < filters.length; i++) f = ee.Filter.or(f, filters[i]);
    return f;
  }
  var wind_farms  = powerPlants.filter(fuelIsLike('fuel1', ['Wind', 'WIND', 'wind', 'Wind ']));
  var solar_farms = powerPlants.filter(fuelIsLike('fuel1', ['Solar', 'SOLAR', 'solar', 'Solar PV', 'SolarPV', 'PV']));
  var roads = grip4AllRoads(aoi);

  // ==========================================================
  // LAYER 1: NECESSARY CONDITIONS -> RECEPTIVITY (Liebig min)
  // ==========================================================
  var nowD = ee.Date(Date.now());

  // Condition A: fuel presence. MCD12Q1 non-fuel classes (urban 13,
  // snow/ice 15, barren 16, water 17) go to 0, everything else 1.
  var nonFuel = LC.eq(13).or(LC.eq(15)).or(LC.eq(16)).or(LC.eq(17));
  var condFuel = ee.Image(1).subtract(nonFuel)
    .focal_mean({radius: 500, units: 'meters'})
    .reproject({crs: fineCrs, scale: Math.max(fineScale, 250)})
    .rename('cond_fuel');

  // Condition B: fuel load (greenness proxy, soft-floored so seasonally
  // brown savanna is dampened, not vetoed). MOD13Q1 NDVI 1-year median.
  var ndviMed = safeMean(
    ee.ImageCollection('MODIS/061/MOD13Q1')
      .filterDate(nowD.advance(-1, 'year'), nowD).filterBounds(aoi).select('NDVI'),
    'NDVI', 5000).clip(aoi);
  var loadN = ndviMed.unitScale(2000, 8000).clamp(0, 1);
  var condLoad = loadN.multiply(1 - CFG.loadFloor).add(CFG.loadFloor)
    .reproject({crs: fineCrs, scale: Math.max(fineScale, 250)})
    .rename('cond_load');

  // Condition C: dryness. Two views of the same condition, averaged:
  //   C1 ENSO-conditional CHIRPS precip anomaly (drier than THIS phase's norm)
  //   C2 MODIS NDWI surface dryness (dropped on huge tier)
  var chirps = ee.ImageCollection('UCSB-CHG/CHIRPS/DAILY').select('precipitation');
  var curAccum = safeMean(
      chirps.filterDate(nowD.advance(-CFG.chirpsTrailDays, 'day'), nowD), 'precipitation', 100)
    .multiply(CFG.chirpsTrailDays).clip(aoi);
  var doyEnd = ee.Number(nowD.getRelative('day', 'year'));
  var thisYear = (new Date()).getUTCFullYear();
  var baseYearsList = [];
  for (var yy = thisYear - 1; yy >= thisYear - CFG.chirpsBaselineYrs; yy--) {
    var phaseOk = (ensoPhase === 'all_years') ||
                  (ENSO_YEAR_TABLE[yy] === undefined) ||
                  (ENSO_YEAR_TABLE[yy] === ensoPhase);
    if (phaseOk) baseYearsList.push(yy);
  }
  if (baseYearsList.length < 3) {
    baseYearsList = [];
    for (var yz = thisYear - 1; yz >= thisYear - CFG.chirpsBaselineYrs; yz--) baseYearsList.push(yz);
  }
  var baseAccums = ee.ImageCollection(ee.List(baseYearsList).map(function(y) {
    y = ee.Number(y);
    var end = ee.Date.fromYMD(y, 1, 1).advance(doyEnd, 'day');
    var start = end.advance(-CFG.chirpsTrailDays, 'day');
    return chirps.filterDate(start, end).sum().rename('precipitation');
  }));
  var baseMeanP = baseAccums.mean().clip(aoi);
  var baseStdP = baseAccums.reduce(ee.Reducer.stdDev()).clip(aoi).max(1);
  var precipZ = curAccum.subtract(baseMeanP).divide(baseStdP);
  var chirpsDry = ee.Image(0.5).subtract(precipZ.multiply(0.25)).clamp(0, 1)
    .focal_mean({radius: CFG.chirpsSmoothM, units: 'meters'})
    .resample('bilinear').rename('chirps_dry');
  var wNdwi = (SIZE_TIER >= 2) ? 0 : 0.5;
  var ndwiDry = ee.Image.constant(0.5).rename('ndwi_dry').clip(aoi);
  if (wNdwi > 0) {
    var modNdwi = ee.ImageCollection('MODIS/061/MOD13Q1')
      .filterDate(nowD.advance(-CFG.ndwiDays, 'day'), nowD).filterBounds(aoi)
      .select(['sur_refl_b02', 'sur_refl_b07']);
    ndwiDry = ee.Image(ee.Algorithms.If(modNdwi.size().gt(0), (function() {
      var refl = modNdwi.median().multiply(0.0001);
      var nir = refl.select('sur_refl_b02');
      var swir = refl.select('sur_refl_b07');
      var ndwi = nir.subtract(swir).divide(nir.add(swir).max(1e-6));
      return ee.Image(1).subtract(ndwi.unitScale(-0.2, 0.4).clamp(0, 1))
        .rename('ndwi_dry').reproject({crs: fineCrs, scale: CFG.ndwiScale});
    })(), ee.Image.constant(0.5).rename('ndwi_dry').clip(aoi)));
  }
  var condDry = chirpsDry.multiply(1 - wNdwi).add(ndwiDry.multiply(wNdwi))
    .clamp(0, 1).rename('cond_dry')
    .reproject({crs: fineCrs, scale: fineScale});

  // ==========================================================
  // LAYER 2: SIZE POTENTIAL (embedding heterogeneity H)
  // ==========================================================
  var embMosaic = ee.ImageCollection('GOOGLE/SATELLITE_EMBEDDING/V1/ANNUAL')
    .filterDate(CFG.embYear + '-01-01', (CFG.embYear + 1) + '-01-01')
    .mosaic().clip(aoi);
  // ---------------------------------------------------------------
  // BLOCK-DISPERSION H (the country-scale fix).
  // The manuscript computes H = 1 - |mean(unit vectors)| over a moving
  // circular neighbourhood. Implemented literally as reduceNeighborhood
  // over 64 bands, that is ~29 neighbour reads x 64 bands per output
  // pixel; at 100 m over Colombia (~114 M output pixels) it exceeds the
  // user memory limit.
  //
  // Identical quantity, far cheaper estimator: let the NEIGHBOURHOOD BE
  // THE AGGREGATION BLOCK. Pyramid-averaging the 10 m unit vectors up to
  // hetScale yields the block mean vector directly, read lazily per tile
  // instead of materializing a moving window. Block vs circular window
  // changes the neighbourhood shape, not the metric: both measure angular
  // dispersion of unit vectors over a local patch, which is what the
  // fire-size result rests on. Cost drops by roughly the neighbourhood
  // size (~29x).
  // NOTE ON THE IMPLEMENTATION (two failure modes already hit here):
  //   setDefaultProjection(10 m) + reduceResolution -> "pixels requested
  //     exceeds 2^31" on a country AOI (asks EE to materialize the full
  //     10 m grid).
  //   resample() alone + reduceResolution -> "input does not have a valid
  //     default projection" (mosaic() strips it; resample does not restore it).
  // Resolution: skip reduceResolution. Reprojecting to a COARSER scale
  // already serves from the asset's image pyramid, and pyramid levels are
  // built by averaging, so this returns the block mean vector we want at
  // hetScale. Lazy, per-tile, no default projection required.
  // v3 REPAIR (24 Nov 2026). The pyramid route below does NOT return the
  // block mean vector. Tested over the Bogota Cerros at 100 m with
  // TDA/aef_overview_norm_test.js against cerros_hetero_clean.tif:
  //   pyramid route  : Spearman -0.002, mean H 0.225 (ten times too high)
  //   explicit route : Spearman +0.829, mean H 0.022 (validated: 0.017)
  // The explicit route takes the mean of the 10 m unit vectors per tile with
  // reduceResolution BEFORE mosaicking, while each tile still carries a valid
  // projection. Acceptance was rho > 0.7; it passes.
  // LIMIT OF THE EVIDENCE: one site, one scale (100 m). Cost and behaviour at
  // country scale (hetScale 1000 to 2000 m) are untested; if a national run
  // fails on memory or time, set V3.hMethod = 'pyramid' to get v2 behaviour
  // back, and treat the structure term as unrepaired for that run.
  var embBlockMean;
  if (V3.hMethod === 'explicit') {
    var hetMaxPx = Math.min(65536, Math.ceil(Math.pow(CFG.hetScale / 10, 2) * 1.5));
    embBlockMean = ee.ImageCollection('GOOGLE/SATELLITE_EMBEDDING/V1/ANNUAL')
      .filterDate(CFG.embYear + '-01-01', (CFG.embYear + 1) + '-01-01')
      .filterBounds(aoi)
      .map(function (img) {
        return img.reduceResolution({reducer: ee.Reducer.mean(), maxPixels: hetMaxPx})
                  .reproject(img.projection().atScale(CFG.hetScale));
      }).mosaic().clip(aoi);
  } else {
    embBlockMean = embMosaic
      .resample('bilinear')
      .reproject({crs: fineCrs, scale: CFG.hetScale});
  }
  // |block mean vector|: 1 for a perfectly uniform patch, < 1 as the
  // unit vectors within the block diverge.
  var H = ee.Image(1).subtract(
      embBlockMean.pow(2).reduce(ee.Reducer.sum()).sqrt())
    .rename('H')
    .reproject({crs: fineCrs, scale: CFG.hetScale});
  // v3: a PRECOMPUTED explicit H, when one exists for this AOI. The explicit
  // estimator is the validated one but it reads every 10 m pixel, which the
  // interactive map cannot finish (it timed out at 250 m over 24,550 km2).
  // h-precompute-export.js computes it once as a batch task and stores it as
  // an asset; the model then only reads it. The asset must have been made at
  // this run's hetScale, otherwise it is a different quantity.
  if (V3.hAsset) {
    H = ee.Image(V3.hAsset).select([0]).rename('H').clip(aoi)
          .reproject({crs: fineCrs, scale: CFG.hetScale});
    print('v3 H: precomputed explicit asset ' + V3.hAsset +
          ' | CHECK it was exported at ' + CFG.hetScale + ' m');
  } else if (V3.hMethod === 'pyramid') {
    print('v3 H: PYRAMID estimator. This is the UNREPAIRED v2 structure term ' +
          '(Spearman -0.002 against the validated raster). Aggregates only; ' +
          'do not use this map to select sites. Set V3.hAsset to fix.');
  }
  // Invert + normalize: homogeneous (low H) -> high size potential.
  var sizePot = ee.Image(1).subtract(pctStretch(H, aoi, 10, 90))
    .rename('size_pot')
    .reproject({crs: fineCrs, scale: CFG.hetScale});

  // ==========================================================
  // LAYER 3: IGNITION DENSITY (FIRMS, raw / skewed by design)
  // ==========================================================
  var igniteWork = Math.max(displayScale, 6000);
  var fireDays = ee.ImageCollection('FIRMS').select('T21')
    .filterDate(nowD.advance(-CFG.igniteYears, 'year'), nowD.advance(-1, 'day'))
    .filterBounds(aoi)
    .map(function(img) { return img.gt(0).rename('fire').unmask(0); })
    .sum().rename('fire');
  var igniteDens = fireDays
    .setDefaultProjection(ee.Projection(fineCrs).atScale(1000))
    .reduceResolution({reducer: ee.Reducer.sum(), bestEffort: true})
    .reproject({crs: fineCrs, scale: igniteWork})
    .reduceNeighborhood({reducer: ee.Reducer.sum(),
      kernel: ee.Kernel.circle({radius: CFG.igniteKernelM, units: 'meters'})})
    .focal_mean({radius: CFG.igniteSmoothM, units: 'meters'});
  var ignPct = igniteDens.reduceRegion({
    reducer: ee.Reducer.percentile([CFG.ignitePctlHi]), geometry: aoi,
    scale: Math.max(CFG.statsScale, 6000), crs: fineCrs,
    maxPixels: maxPixels, tileScale: 8, bestEffort: true });
  var ignVals = ee.Dictionary(ignPct).values();
  var ignHi = ee.Number(ee.Algorithms.If(ignVals.length().gt(0), ignVals.get(0), 1)).max(1e-6);
  var ignition = igniteDens.divide(ignHi).clamp(0, 1)
    .rename('ignition').unmask(0)
    .reproject({crs: fineCrs, scale: igniteWork});

  // ==========================================================
  // CONDITION D: FIRE WEATHER (forecast horizon) - async build
  // ==========================================================
  // Forecast rain -> suppression factor in [rainFloor, 1].
  // rainMm is the accumulated forecast precipitation over the hazard window.
  function rainSuppressionFactor(rainMm) {
    if (!CFG.useRainSuppression) return ee.Image(1).rename('rain_suppress');
    var f = rainMm.unitScale(CFG.rainNilMm, CFG.rainFullMm).clamp(0, 1);
    // Squared ramp: gentle at the dry end, steep once rain is meaningful.
    var supp = ee.Image(1).subtract(f.pow(2).multiply(1 - CFG.rainFloor));
    return supp.clamp(CFG.rainFloor, 1).rename('rain_suppress');
  }
  var _rainCache = null;   // exposed for the map layer below

  function buildFireWeather(onReady) {
    function finalize(rawIdx, label) {
      var w = rawIdx.resample('bilinear')
        .reproject({crs: fineCrs, scale: fineScale}).rename('weather_raw');
      var wN = pctStretch(w, aoi, CFG.weatherPctlLo, CFG.weatherPctlHi);
      var cW = sigmoid(wN.subtract(0.5).multiply(CFG.weatherSharpness * 4.0));
      // Multiplicative forecast-rain gate (see CFG note). Applied AFTER the
      // percentile stretch so the stretch describes fire weather itself and
      // the rain term is an interpretable, separable suppression.
      if (CFG.useRainSuppression && _rainCache !== null) {
        cW = cW.multiply(rainSuppressionFactor(_rainCache))
               .reproject({crs: fineCrs, scale: fineScale});
        label = label + ' + rain-suppressed';
      }
      // v3: observed rain of the last 72 h, a second and milder gate.
      if (V3.useAntecedentRain) {
        cW = cW.multiply(antecedentRainFactor(antecedentRainMm()))
               .reproject({crs: fineCrs, scale: fineScale});
        label = label + ' + ant-rain' + V3.antRainHours + 'h';
      }
      onReady(clampProb(cW).rename('cond_weather'), label);
    }
    if (forecastHorizon === 'short_term') {
      var gfs = ee.ImageCollection('NOAA/GFS0P25');
      var latestCT = ee.Date(ee.Algorithms.If(
        gfs.aggregate_max('creation_time'),
        gfs.aggregate_max('creation_time'),
        gfs.aggregate_max('system:time_start')));
      var run = gfs.filter(ee.Filter.eq('creation_time', latestCT.millis()));
      run = ee.ImageCollection(ee.Algorithms.If(run.size().gt(0), run,
        gfs.filterDate(latestCT.advance(-2, 'day'), latestCT.advance(7, 'day'))));
      var fc = run.filter(ee.Filter.gt('forecast_hours', 0))
        .filterBounds(aoi)
        .filter(ee.Filter.lte('forecast_hours', CFG.maxForecastHours));
      var bn = fc.first().bandNames();
      var tempMean = fc.select('temperature_2m_above_ground').mean();
      var rhMean = ee.Image(ee.Algorithms.If(bn.contains('relative_humidity_2m_above_ground'),
        fc.select('relative_humidity_2m_above_ground').mean(),
        ee.Image.constant(50).clip(aoi)));
      var windMean = ee.Image(ee.Algorithms.If(bn.contains('u_component_of_wind_10m_above_ground'),
        (function() {
          var u = fc.select('u_component_of_wind_10m_above_ground').mean();
          var v = fc.select('v_component_of_wind_10m_above_ground').mean();
          return u.pow(2).add(v.pow(2)).sqrt();
        })(), ee.Image.constant(2).clip(aoi)));
      var sm = smapRecentMean(latestCT);
      // GFS total_precipitation_surface accumulates WITHIN each 6-hour
      // block and resets, so it must be de-accumulated before summing.
      // Same pattern the flood runner uses.
      var fcSorted = fc.sort('forecast_hours');
      var gfsIter = ee.List(fcSorted.toList(fcSorted.size())).iterate(function(curr, prev) {
        prev = ee.Dictionary(prev); curr = ee.Image(curr);
        var F = ee.Number(curr.get('forecast_hours'));
        var isFirst = F.subtract(1).mod(6).add(1).eq(1);
        var cum = curr.select('total_precipitation_surface');
        var inc = ee.Image(ee.Algorithms.If(isFirst, cum,
          cum.subtract(ee.Image(prev.get('prevCum')))));
        return ee.Dictionary({prevCum: cum, inc: ee.List(prev.get('inc')).add(inc)});
      }, ee.Dictionary({prevCum: ee.Image.constant(0), inc: ee.List([])}));
      var gfsIncs = ee.List(ee.Dictionary(gfsIter).get('inc'));
      _rainCache = ee.Image(ee.Algorithms.If(gfsIncs.size().gt(0),
        ee.ImageCollection(gfsIncs).sum(),
        ee.Image.constant(0))).rename('rain_mm').max(0).clip(aoi);
      var idx = tempMean.unitScale(273.15 + 10, 273.15 + 40).clamp(0, 1).multiply(0.35)
        .add(ee.Image(1).subtract(rhMean.unitScale(10, 90).clamp(0, 1)).multiply(0.30))
        .add(windMean.unitScale(0, 15).clamp(0, 1).multiply(0.20))
        .add(ee.Image(1).subtract(sm.clamp(0, 1)).multiply(0.15))
        .rename('weather_raw');
      fc.size().evaluate(function(n) {
        if (!n) finalize(ee.Image.constant(0.5).clip(aoi).rename('weather_raw'), 'GFS short-term (no data)');
        else { print('GFS forecast images:', n); finalize(idx, 'GFS short-term (<=' + CFG.maxForecastHours + 'h)'); }
      });
    } else if (forecastHorizon === 'short_term_wn3') {
      // ---- WeatherNext 3 (0.1 deg) fire weather ----
      var leadH3 = wn3LeadDays * 24;
      var init3  = wn3LatestInitFor(leadH3, aoi);
      var fc3    = wn3Run(init3, leadH3, true,  aoi);   // strided: mean fields
      var fc3p   = wn3Run(init3, leadH3, false, aoi);   // full: precipitation sum
      function pin3(img) {
        return img.reproject({crs: 'EPSG:4326', scale: WN3_SCALE}).clip(aoi);
      }
      // Adverse directions: hot (high), dry -> LOW dewpoint, windy (high).
      var bT  = wn3Band('temperature_2m',          wn3Mode, 'high');
      var bTd = wn3Band('dewpoint_temperature_2m', wn3Mode, 'low');
      var bW  = wn3Band('wind_speed_10m',          wn3Mode, 'high');
      // No divide-by-64: these bands are already ensemble statistics.
      var t3  = pin3(fc3.select([bT]).mean());
      var td3 = pin3(fc3.select([bTd]).mean());
      var w3  = pin3(fc3.select([bW]).mean());

      // ---- OPTIONAL 0.05 deg STATION-HEAD SUBSTITUTION ----
      // Same model run (identical start_time), finer grid, station-calibrated.
      // Only temperature and dewpoint exist at 0.05 deg; wind and rain stay on
      // the 0.1 deg fields above. The fallback is server-side via
      // ee.Algorithms.If rather than an async size check, so a missing 0.05 deg
      // init silently degrades to the 0.1 deg fields instead of erroring.
      var hiTag = '';
      if (settings.wn3HiRes === true) {
        var fcHi = wn3Run(init3, leadH3, true, aoi, WN3_ID_HI);
        var pinHi = function(img) {
          return img.reproject({crs: 'EPSG:4326', scale: WN3_SCALE_HI}).clip(aoi);
        };
        var bTh  = wn3Band('station_head_temperature_2m',          wn3Mode, 'high');
        var bTdh = wn3Band('station_head_dewpoint_temperature_2m', wn3Mode, 'low');
        var hiOk = fcHi.size().gt(0);
        t3  = ee.Image(ee.Algorithms.If(hiOk, pinHi(fcHi.select([bTh]).mean()),  t3));
        td3 = ee.Image(ee.Algorithms.If(hiOk, pinHi(fcHi.select([bTdh]).mean()), td3));
        // Wind resampled up to the finer grid so the output grid is consistent.
        // Interpolation, not new information -- see the constants note above.
        w3  = w3.resample('bilinear')
                .reproject({crs: 'EPSG:4326', scale: WN3_SCALE_HI});
        hiTag = ' + 0.05deg station heads (T/RH only)';
        fcHi.size().evaluate(function(n) {
          if (!n) print('[WN3] 0.05 deg unavailable for this init - fell back to 0.1 deg T/Td.');
          else    print('[WN3] 0.05 deg station-head images:', n);
        });
      }
      // Real relative humidity, not a specific-humidity proxy.
      var rh3 = rhFromDewpoint(t3, td3);
      var sm3 = smapRecentMean(ee.Date(Date.now()));
      // Rain gate input. total_precipitation_1hr is in METRES per hour;
      // summing every hour over the window and x1000 gives mm. For fire the
      // adverse case is LESS rain, hence the p10 band.
      var bP = wn3Band('total_precipitation_1hr', wn3Mode, 'low');
      _rainCache = pin3(fc3p.select([bP]).sum()).multiply(1000)
        .rename('rain_mm').max(0).clip(aoi);
      var idx3 = t3.unitScale(273.15 + 10, 273.15 + 40).clamp(0, 1).multiply(0.35)
        .add(ee.Image(1).subtract(rh3.unitScale(10, 90).clamp(0, 1)).multiply(0.30))
        .add(w3.unitScale(0, 15).clamp(0, 1).multiply(0.20))
        .add(ee.Image(1).subtract(sm3.clamp(0, 1)).multiply(0.15))
        .rename('weather_raw');
      ee.ImageCollection(WN3_ID).limit(1).size().evaluate(function(ok) {
        if (!ok) print('[WN3] ACCESS CHECK FAILED - submit the WeatherNext Data Request form.');
      });
      init3.evaluate(function(s) { print('[WN3] initialization (UTC):', s); });
      fc3.size().evaluate(function(n) {
        if (!n) {
          finalize(ee.Image.constant(0.5).clip(aoi).rename('weather_raw'),
                   'WeatherNext 3 (no data - check access)');
        } else {
          print('WeatherNext 3 images (strided ' + WN3_STRIDE_H + 'h):', n);
          finalize(idx3, 'WeatherNext 3 0.1deg ' +
            (wn3Mode === 'adverse' ? 'ADVERSE percentile' : 'ensemble mean') +
            ' (<=' + leadH3 + 'h)' + hiTag);
        }
      });
    } else if (forecastHorizon === 'short_term_wn2') {
      var WN2_ID = 'projects/gcp-public-data-weathernext/assets/weathernext_2_0_0';
      var wn2Raw = ee.ImageCollection(WN2_ID);
      var nowMs = Date.now();
      var ds = wn2Raw.filterDate(ee.Date(nowMs - 7 * 86400000), ee.Date(nowMs + 86400000));
      ds = ee.ImageCollection(ee.Algorithms.If(ds.size().gt(0), ds,
        wn2Raw.filterDate(ee.Date(nowMs - 30 * 86400000), ee.Date(nowMs + 86400000))));
      var latestInit = ee.Date(ds.aggregate_max('system:time_start'));
      var maxLeadH = wn2LeadDays * 24;
      var fcW = ds.filterDate(latestInit, latestInit.advance(1, 'minute'))
        .filter(ee.Filter.gt('forecast_hour', 0))
        .filter(ee.Filter.lte('forecast_hour', maxLeadH));
      fcW = ee.ImageCollection(ee.Algorithms.If(fcW.size().gt(0), fcW,
        ds.filterDate(latestInit.advance(-1, 'hour'), latestInit.advance(1, 'hour'))
          .filter(ee.Filter.gt('forecast_hour', 0))
          .filter(ee.Filter.lte('forecast_hour', maxLeadH))));
      var WN2_SCALE = 25000;
      function pin(img) { return img.reproject({crs: 'EPSG:4326', scale: WN2_SCALE}).clip(aoi); }
      var wbn = fcW.first().bandNames();
      var wTemp = ee.Image(ee.Algorithms.If(wbn.contains('2m_temperature'),
        pin(fcW.select('2m_temperature').mean()), ee.Image.constant(295).clip(aoi)));
      var wSH = ee.Image(ee.Algorithms.If(wbn.contains('1000_specific_humidity'),
        pin(fcW.select('1000_specific_humidity').mean()), ee.Image.constant(0.010).clip(aoi)));
      var wWind = ee.Image(ee.Algorithms.If(wbn.contains('10m_u_component_of_wind'),
        (function() {
          var u = fcW.select('10m_u_component_of_wind').mean();
          var v = fcW.select('10m_v_component_of_wind').mean();
          return pin(u.pow(2).add(v.pow(2)).sqrt());
        })(), ee.Image.constant(3).clip(aoi)));
      var wSm = smapRecentMean(latestInit);
      // WN2 precipitation: per-step totals summed over the lead window,
      // divided by the 64-member ensemble, converted m -> mm.
      var wPrBand = ee.String(ee.Algorithms.If(wbn.contains('total_precipitation_6hr'), 'total_precipitation_6hr',
        ee.Algorithms.If(wbn.contains('total_precipitation'), 'total_precipitation', '')));
      _rainCache = ee.Image(ee.Algorithms.If(wPrBand.length().gt(0),
        pin(fcW.select([wPrBand]).sum()).divide(64).multiply(1000),
        ee.Image.constant(0))).rename('rain_mm').max(0).clip(aoi);
      var idxW = wTemp.unitScale(273.15 + 10, 273.15 + 40).clamp(0, 1).multiply(0.35)
        .add(ee.Image(1).subtract(wSH.unitScale(0.001, 0.018).clamp(0, 1)).multiply(0.30))
        .add(wWind.unitScale(0, 15).clamp(0, 1).multiply(0.20))
        .add(ee.Image(1).subtract(wSm.clamp(0, 1)).multiply(0.15))
        .rename('weather_raw');
      fcW.size().evaluate(function(n) {
        if (!n) finalize(ee.Image.constant(0.5).clip(aoi).rename('weather_raw'), 'WeatherNext 2 (no data - check access)');
        else { print('WeatherNext 2 images:', n); finalize(idxW, 'WeatherNext 2 ensemble mean (<=' + maxLeadH + 'h)'); }
      });
    } else if (forecastHorizon === 'medium_term') {
      var todayJs = new Date();
      var months = [];
      for (var mi = 0; mi < cfsLookAheadMonths; mi++) months.push(((todayJs.getMonth() + mi) % 12) + 1);
      var uniqueMonths = months.filter(function(v, i, a) { return a.indexOf(v) === i; });
      var cfsBandsNeeded = ['Temperature_height_above_ground', 'Specific_humidity_height_above_ground',
        'u-component_of_wind_height_above_ground', 'v-component_of_wind_height_above_ground',
        'Precipitation_rate_surface_6_Hour_Average'];
      var cfsIC = ee.ImageCollection(ee.List.sequence(1990, 2019).map(function(yr) {
        yr = ee.Number(yr);
        var monthImages = ee.List(uniqueMonths.map(function(mo) {
          var start = ee.Date.fromYMD(yr, mo, 1);
          var img = ee.ImageCollection('NOAA/CFSV2/FOR6H').filterDate(start, start.advance(1, 'month')).first();
          return ee.Algorithms.If(img, img,
            ee.Image.constant([295, 0.010, 0, 0, 2e-5]).rename(cfsBandsNeeded));
        }));
        return ee.ImageCollection(monthImages).mean();
      }));
      var cfsMean = cfsIC.mean().reproject({crs: 'EPSG:4326', scale: 25000}).clip(aoi);
      var cT = cfsMean.select('Temperature_height_above_ground');
      var cSH = cfsMean.select('Specific_humidity_height_above_ground');
      var cW2 = cfsMean.select('u-component_of_wind_height_above_ground').pow(2)
        .add(cfsMean.select('v-component_of_wind_height_above_ground').pow(2)).sqrt();
      var cPr = cfsMean.select('Precipitation_rate_surface_6_Hour_Average');
      var idxC = cT.unitScale(273.15 + 5, 273.15 + 42).clamp(0, 1).multiply(0.35)
        .add(ee.Image(1).subtract(cSH.unitScale(0.001, 0.018).clamp(0, 1)).multiply(0.30))
        .add(cW2.unitScale(0, 18).clamp(0, 1).multiply(0.20))
        .add(ee.Image(1).subtract(cPr.unitScale(0, 5e-4).clamp(0, 1)).multiply(0.15))
        .rename('weather_raw');
      finalize(idxC, 'CFSv2 seasonal analog - months [' + uniqueMonths.join(',') + ']');
    } else {
      var cmip6IC = ee.ImageCollection('NASA/GDDP-CMIP6')
        .filter(ee.Filter.date(cmip6Year + '-01-01', cmip6Year + '-12-31'))
        .filter(ee.Filter.eq('model', cmip6Model))
        .filter(ee.Filter.eq('scenario', cmip6Scenario))
        .filterBounds(aoi);
      var c6b = cmip6IC.first().bandNames();
      var c6T = ee.Image(ee.Algorithms.If(c6b.contains('tasmax'),
        cmip6IC.select('tasmax').mean(), ee.Image.constant(300).clip(aoi)));
      var c6RH = ee.Image(ee.Algorithms.If(c6b.contains('hurs'),
        cmip6IC.select('hurs').mean(), ee.Image.constant(55).clip(aoi)));
      var c6W = ee.Image(ee.Algorithms.If(c6b.contains('sfcWind'),
        cmip6IC.select('sfcWind').mean(), ee.Image.constant(3).clip(aoi)));
      var c6P = ee.Image(ee.Algorithms.If(c6b.contains('pr'),
        cmip6IC.select('pr').mean(), ee.Image.constant(2e-5).clip(aoi)));
      var idx6 = c6T.unitScale(273.15 + 5, 273.15 + 50).clamp(0, 1).multiply(0.35)
        .add(ee.Image(1).subtract(c6RH.unitScale(10, 95).clamp(0, 1)).multiply(0.30))
        .add(c6W.unitScale(0, 20).clamp(0, 1).multiply(0.20))
        .add(ee.Image(1).subtract(c6P.unitScale(0, 5e-4).clamp(0, 1)).multiply(0.15))
        .rename('weather_raw');
      cmip6IC.size().evaluate(function(n) {
        var label = 'CMIP6 (' + cmip6Model + ' / ' + cmip6Scenario + ' / ' + cmip6Year + ')';
        if (!n) finalize(ee.Image.constant(0.5).clip(aoi).rename('weather_raw'), label + ' [no data]');
        else finalize(idx6, label);
      });
    }
  }

  // ==========================================================
  // BUILD WEATHER -> CROSS -> CLASSES -> PANEL
  // ==========================================================
  buildFireWeather(function(condWeather, forecastLabel) {
    print('Fire weather ready:', forecastLabel);

    // ---- RECEPTIVITY: Liebig min of the four conditions ----
    var receptivity = condFuel
      .min(condLoad)
      .min(condDry)
      .min(condWeather)
      .rename('receptivity')
      .reproject({crs: fineCrs, scale: fineScale});

    // ---- CONTINUOUS PRIORITY SURFACE ----
    // Weighted geometric mean of receptivity and structure, then the
    // ignition factor (0.4 floor so no-history pixels are dampened to
    // 40%, never vetoed - observation bias in FIRMS is real).
    var wS = Math.max(0, Math.min(1, W_STRUCT));
    var wR = 1 - wS;
    var priority = receptivity.pow(wR)
      .multiply(sizePot.pow(wS))
      .multiply(ignition.multiply(0.6).add(0.4))
      .rename('priority')
      .reproject({crs: fineCrs, scale: fineScale});

    var ensoSuffix = (ensoPhase !== 'all_years') ? ' [ENSO: ' + ensoPhase + ']' : '';
    var horizonSuffix = ' [' + forecastLabel + ']';

    // ---- MAP LAYERS ----
    Map.addLayer(
      terrainShade(
        priority.unmask(0).reproject({crs: fineCrs, scale: Math.max(displayScale, 1000)}).clip(aoi),
        {min: 0, max: 0.7, palette: ['888888', 'ffe6b3', 'ff7a3d', 'cc0000']},
        aoi),
      {}, 'Wildfire priority (recept x structure x ignition)' + ensoSuffix + horizonSuffix,
      true, 0.75);
    if (vizLayers === 'priority_plus_components' || vizLayers === 'all') {
      Map.addLayer(receptivity.clip(aoi),
        {min: 0, max: 1, palette: ['1a9850', 'ffffbf', 'd73027']}, 'Receptivity (Liebig min)', false);
      Map.addLayer(sizePot.clip(aoi),
        {min: 0, max: 1, palette: ['2166ac', 'f7f7f7', 'b2182b']},
        'Size potential (blue=diverse buffer, red=homogeneous fuel)', false);
      Map.addLayer(ignition.clip(aoi),
        {min: 0, max: 1, palette: ['ffffff', 'ffe6b3', 'cc0000']}, 'Ignition density (FIRMS 3y)', false);
    }
    if (vizLayers === 'all') {
      if (CFG.useRainSuppression && _rainCache !== null) {
        Map.addLayer(_rainCache.clip(aoi),
          {min: 0, max: 60, palette: ['ffffff', 'b3d9ff', '3399ff', '0033cc']},
          'Forecast rain over window (mm)', false);
        Map.addLayer(rainSuppressionFactor(_rainCache).clip(aoi),
          {min: CFG.rainFloor, max: 1, palette: ['0033cc', 'b3d9ff', 'ffffff']},
          'Rain suppression factor (blue = suppressed)', false);
      }
      Map.addLayer(condWeather.clip(aoi),
        {min: 0, max: 1, palette: ['001f3f', '7fdbff', 'ffff99', 'ff4136']}, 'Fire weather' + horizonSuffix, false);
      Map.addLayer(condDry.clip(aoi),
        {min: 0, max: 1, palette: ['1a9850', 'ffffbf', 'd73027']}, 'Dryness condition', false);
      Map.addLayer(condFuel.clip(aoi),
        {min: 0, max: 1, palette: ['d73027', 'ffffbf', '1a9850']}, 'Fuel presence condition', false);
    }

    addExposureCategoryLayers({
      population: population_count, cropland: croplandBool, urban: urbanBool,
      oilPalm: oilPalmBool, protectedAreas: protectedAreas, builtup: builtupBool,
      electricGrid: electricGridLines, oilGasSites: oilInfrastructurePts,
      windFarms: wind_farms, solarFarms: solar_farms
    });
    addBasinAggregatedRiskLayer(priority, aoi, 'Wildfire priority',
      ['888888', 'ffe6b3', 'ff7a3d', 'cc0000']);
    addActiveFiresLayer(aoi);
    if (settings.showReferenceFeatures !== false) addReferenceFeatures(aoi);

    // ---- PRIORITY-WEIGHTED EXPOSURE PANEL ----
    // Continuous expected values: exposure x priority, summed. Same format
    // as v1 and as the flood runner, so percentages stay comparable across
    // runs, hazards and published situation reports.
    var expoScale = CFG.exposureScale;
    var pExpo = priority.unmask(0).rename('p')
      .reproject({crs: fineCrs, scale: expoScale});

    var popExpo = population_count.unmask(0)
      .reduceResolution({reducer: ee.Reducer.mean(), maxPixels: 65535})
      .reproject({crs: fineCrs, scale: expoScale})
      .multiply(ee.Image.pixelArea().reproject({crs: fineCrs, scale: expoScale})).divide(10000).rename('pop');
    function fracExpo(boolImg, nativeScale, name) {
      return boolImg.unmask(0)
        .setDefaultProjection(ee.Projection(fineCrs).atScale(nativeScale))
        .reduceResolution({reducer: ee.Reducer.mean(), bestEffort: true})
        .reproject({crs: fineCrs, scale: expoScale}).rename(name);
    }
    var linePaintScale = Math.min(expoScale, 2000);
    function lineFracExpo(lineFC, name) {
      var raster = ee.Image().byte()
        .paint(ee.FeatureCollection(lineFC).filterBounds(aoi), 1, 1)
        .unmask(0).clip(aoi);
      return raster
        .setDefaultProjection(ee.Projection(fineCrs).atScale(linePaintScale))
        .reduceResolution({reducer: ee.Reducer.mean(), bestEffort: true})
        .reproject({crs: fineCrs, scale: expoScale}).rename(name);
    }
    function pointCountExpo(fc, name) {
      return ee.FeatureCollection(fc).filterBounds(aoi)
        .map(function(f) { return f.set('one', 1); })
        .reduceToImage(['one'], ee.Reducer.sum())
        .unmask(0).reproject({crs: fineCrs, scale: expoScale}).rename(name);
    }
    var areaExpo = ee.Image.pixelArea().reproject({crs: fineCrs, scale: expoScale});
    var frCrop = fracExpo(croplandBool, CFG.croplandScale, 'crop');
    var frUrb = fracExpo(urbanBool, CFG.urbanScale, 'urb');
    var frPalm = fracExpo(oilPalmBool, CFG.oilPalmScale, 'palm');
    var frPA = fracExpo(protectedBool, CFG.protectedAreaScale, 'pa');
    var frBuilt = fracExpo(builtupBool, CFG.builtupScale, 'built');
    var frGrid = lineFracExpo(electricGridLines, 'grid');
    var frRoad = lineFracExpo(roads, 'road');
    var ptOil = pointCountExpo(oilInfrastructurePts, 'oil');
    var ptWind = pointCountExpo(wind_farms, 'wind');
    var ptSolar = pointCountExpo(solar_farms, 'solar');

    // Two bands per variable (expected, total) instead of four. Halves the
    // stack the single reduceRegion has to carry.
    function pair(img, base) {
      return ee.Image.cat([
        img.multiply(pExpo).rename(base + '_exp'),
        img.rename(base + '_tot')
      ]);
    }
    var expoStack = ee.Image.cat([
      pair(popExpo, 'pop'),
      pair(frCrop.multiply(areaExpo), 'crop'),
      pair(frUrb.multiply(areaExpo), 'urb'),
      pair(frPalm.multiply(areaExpo), 'palm'),
      pair(frPA.multiply(areaExpo), 'pa'),
      pair(frBuilt.multiply(areaExpo), 'built'),
      pair(frGrid.multiply(areaExpo), 'grid'),
      pair(frRoad.multiply(areaExpo), 'road'),
      pair(ptOil, 'oil'),
      pair(ptWind, 'wind'),
      pair(ptSolar, 'solar')
    ]).toFloat();
    var expoSums = expoStack.reduceRegion({
      reducer: ee.Reducer.sum(), geometry: aoi,
      scale: expoScale, crs: fineCrs,
      maxPixels: maxPixels, tileScale: 16, bestEffort: true
    });

    function clampJs(x, lo, hi) { return Math.max(lo, Math.min(hi, x)); }
    function heatColor(pct) { var tt = clampJs(pct / 100, 0, 1); var g = Math.round(255 - tt * 135); return 'rgb(255,' + g + ',' + g + ')'; }
    function makeHeaderCell(text, w) { return ui.Label(text, {margin: '0', padding: '6px', textAlign: 'center', width: (w || 240) + 'px', border: '1px solid #d0d0d0', backgroundColor: '#f7f7f7', fontWeight: 'bold', fontSize: '12px'}); }
    function makeRowLabel(text) { return ui.Label(text, {margin: '0', padding: '6px', textAlign: 'left', width: '210px', border: '1px solid #d0d0d0', backgroundColor: '#f7f7f7', fontWeight: 'bold', fontSize: '12px'}); }
    function makeCell(text) { return ui.Label(text || '...', {margin: '0', padding: '6px', textAlign: 'right', width: '440px', border: '1px solid #e0e0e0', backgroundColor: '#ffffff', fontSize: '12px'}); }
    function fmtPeople(x) { return Math.round(x).toLocaleString() + ' ppl'; }
    function fmtHa(x) { return Math.round(x).toLocaleString() + ' ha'; }
    function fmtKm(x) { return Number(x).toFixed(0) + ' km'; }
    function fmtCount(x) { return Math.round(x).toLocaleString(); }
    function setCell(cell, e, tot, fmt) {
      var ev = Number(e || 0), tv = Number(tot || 0);
      if (tv <= 0) { cell.setValue('N/A'); cell.style().set({backgroundColor: '#eee', color: '#444'}); return; }
      var pct = (ev / tv) * 100;
      cell.setValue(pct.toFixed(2) + '%  .  ' + fmt(ev) + '  (of ' + fmt(tv) + ')');
      cell.style().set({backgroundColor: heatColor(pct), color: '#111'});
    }

    var expoUI = makeCollapsiblePanel(
      'Priority-weighted expected exposure - wildfire v3 (Cerros method)',
      'Forecast: ' + forecastLabel +
      ' | structure weight=' + W_STRUCT +
      ' | hetScale=' + CFG.hetScale + 'm (H=' + (V3.hAsset ? 'explicit-asset' : V3.hMethod + (V3.hMethod === 'pyramid' ? ' UNREPAIRED' : '')) + ') | exposureScale=' + expoScale +
      ' | profile=' + COUNTRY_SIZE_PROFILE +
      ' | tree crops=' + V3.treeCropSource + ' | built-up=GHSL>=3' +
      ' | ENSO: ' + (ensoPhase !== 'all_years' ? ensoPhase + ' (' + ensoYearsLabel + ')' : 'all years'),
      700);
    var panel = expoUI.panel, panelBody = expoUI.body;
    var head = ui.Panel({layout: ui.Panel.Layout.flow('horizontal')});
    head.add(makeHeaderCell('Variable', 210));
    head.add(makeHeaderCell('% of total  .  expected (absolute)', 440));
    panelBody.add(head);
    function addRow(label) {
      var row = ui.Panel({layout: ui.Panel.Layout.flow('horizontal')});
      row.add(makeRowLabel(label));
      var cell = makeCell('Computing...');
      row.add(cell); panelBody.add(row);
      return cell;
    }
    var cPop = addRow('Population (expected exposed)');
    var cCrop = addRow('Cropland area (expected exposed)');
    var cUrb = addRow('Urban area (expected exposed)');
    var cPalm = addRow(treeCropRowLabel());
    var cPA = addRow('Protected areas (expected exposed)');
    var cBuilt = addRow('Built-up footprint (expected)');
    var cGrid = addRow('Electric grid length (expected exposed)');
    var cRoad = addRow('Roads length (expected exposed)');
    var cOil = addRow('Oil & gas sites (expected exposed)');
    var cWind = addRow('Wind farms (expected exposed)');
    var cSolar = addRow('Solar farms (expected exposed)');
    // v3: the run as a one-row CSV (raw sums plus the full configuration
    // string), so a run is reported by attaching a file instead of copying
    // the panel. Appears in the Tasks tab; press Run there once.
    Export.table.toDrive({
      collection: ee.FeatureCollection([ee.Feature(null, ee.Dictionary(expoSums)
        .set('hazard', 'wildfire')
        .set('config', 'v4 | Forecast: ' + forecastLabel +
             ' | structure weight=' + W_STRUCT +
             ' | hetScale=' + CFG.hetScale + 'm (H=' + (V3.hAsset ? 'explicit-asset' : V3.hMethod) + ')' +
             ' | exposureScale=' + expoScale +
             ' | profile=' + COUNTRY_SIZE_PROFILE +
             ' | tree crops=' + V3.treeCropSource + ' | built-up=GHSL>=3' +
             ' | ENSO: ' + ensoPhase)
        .set('run_utc', new Date().toISOString()))]),
      description: 'ews_v4_wildfire_run_' + Date.now(),
      fileNamePrefix: 'ews_v4_wildfire_run_' + Date.now(),
      fileFormat: 'CSV'
    });
    expoSums.evaluate(function(d, err) {
      var allCells = [cPop, cCrop, cUrb, cPalm, cPA, cBuilt, cGrid, cRoad, cOil, cWind, cSolar];
      if (err || !d) { allCells.forEach(function(c) { c.setValue('Error: ' + err); }); return; }
      var m2ha = 1e4;
      var lineDiv = linePaintScale * 1000;
      setCell(cPop,   d.pop_exp,             d.pop_tot,             fmtPeople);
      setCell(cCrop,  d.crop_exp  / m2ha,    d.crop_tot  / m2ha,    fmtHa);
      setCell(cUrb,   d.urb_exp   / m2ha,    d.urb_tot   / m2ha,    fmtHa);
      setCell(cPalm,  d.palm_exp  / m2ha,    d.palm_tot  / m2ha,    fmtHa);
      setCell(cPA,    d.pa_exp    / m2ha,    d.pa_tot    / m2ha,    fmtHa);
      setCell(cBuilt, d.built_exp / m2ha,    d.built_tot / m2ha,    fmtHa);
      setCell(cGrid,  d.grid_exp  / lineDiv, d.grid_tot  / lineDiv, fmtKm);
      setCell(cRoad,  d.road_exp  / lineDiv, d.road_tot  / lineDiv, fmtKm);
      setCell(cOil,   d.oil_exp,             d.oil_tot,             fmtCount);
      setCell(cWind,  d.wind_exp,            d.wind_tot,            fmtCount);
      setCell(cSolar, d.solar_exp,           d.solar_tot,           fmtCount);
    });
    Map.add(panel);

    // ---- EXPORTS ----
    if (EXPORTS_ON) {
      var ensoTag = (ensoPhase !== 'all_years') ? '_ENSO_' + ensoPhase : '';
      var horizonTag = '_' + forecastHorizon.toUpperCase();
      var regionTag = (settings.adminRegion && settings.adminRegion !== ALL_REGIONS_LABEL)
        ? '_' + settings.adminRegion.replace(/\s+/g, '_') : '';
      Export.image.toDrive({
        image: priority.clip(aoi),
        description: 'WildfirePriority_' + countryName.replace(/\s+/g, '_') + regionTag + ensoTag + horizonTag,
        scale: fineScale, region: aoi, maxPixels: maxPixels
      });
    } else {
      print('Exports disabled.');
    }
  });
}

// =====================================================
// === runFloodModel (from DEV flood, unified edition) =
// =====================================================

function runFloodModel(s){
  var modelClass            = s.modelClass || 'bayesian';   // 'simple' | 'bayesian'
  var runMode               = s.runMode;
  var COUNTRY_SIZE_PROFILE  = s.COUNTRY_SIZE_PROFILE;
  var PRIOR_BALANCE_MODE    = s.PRIOR_BALANCE_MODE || 'balanced';
  var ensoPhase             = s.ensoPhase || 'la_nina';
  var vizLayers             = s.vizLayers || 'posterior_only';
  var DEBUG                 = (runMode === 'debugging');
  var IS_SIMPLE             = (modelClass === 'simple');

  print('=== MODEL CLASS:', modelClass, '===');

  var STAGE = {
    // In simple mode, skip the Bayesian apparatus entirely. Priors / calibration /
    // posterior fusion are all bypassed; the final threat is the 6-component
    // hazard index, smoothed and percentile-stretched to [0,1] for display +
    // exposure weighting. This matches the original Capybara flood-damage flow.
    computeFloodDensity:     !IS_SIMPLE,
    computeEmbeddingPriors:  !IS_SIMPLE && s.useEmbeddingPriors === true,
    computeCalibration:      !IS_SIMPLE && s.useCalibration === true,
    computePosterior:        !IS_SIMPLE,
    buildDamageUI:           true,
    showComponents:          s.showComponents === true,
    exportOutputs:           s.exportOutputs === true
  };

  // ---- CONFIG ----
  var CFG = (function(){
    var cfg = {
      fineScale: 750, displayScale: 3000, fineCrs: 'EPSG:4326', smoothMeters: 500,
      maxForecastHours: 168, maxPixels: 1e13,
      basinScale: 5000,
      // priors
      embYear: 2022, embSignatureN: 2500, embSeed: 13, priorSmoothMeters: 3000,
      floodDensityKernelMeters: 50000, floodDensitySmoothMeters: 25000, floodDensityPctlHi: 98,
      wPriorFloodEmb: 1.00, wPriorAllHazard: 0.45, wPriorFloodDens: 0.65,
      priorStrength: 1.00, hazardWeight: 1.10,
      // hazard -> likelihood
      likePctlLo: 5, likePctlHi: 95, hazardSharpness: 2.0,
      // calibration
      calibBins: 20, posBufferMeters: 10000, calibPosN: 400,
      negMultiplier: 2, calibOversampleNeg: 3, calibSampleScale: 6000,
      laplaceAlpha: 1.0, calibStrength: 1.0,
      probEps: 0.001,
      // --- prior tempering (anti history-dominance), see banner ---
      // priorFloorP/priorCeilP: raw priors are AOI-recentered onto this band,
      //   so absence of recorded events = mild evidence (odds ~1:4), not zero.
      //   The 1985-2016 flood archive undercounts rural Latin American events
      //   badly, so this floor is also an observation-bias correction.
      // priorClampEps: hard clamp on the prior at fusion time (~+/-2.94 logits
      //   max, vs ~+/-6.9 for the forecast likelihood).
      priorFloorP: 0.20, priorCeilP: 0.80, priorClampEps: 0.05,
      // statsScale: AOI-wide percentile/statistics reducer scale.
      // exposureScale: common grid for the single-pass exposure stack.
      // Both are raised by the big/huge profiles below.
      statsScale: 6000, exposureScale: 1000,
      // exposure scales (the POPULATION scale fix matters here)
      populationScale: 1000,                // GPWv4 native ~1 km; explicit reproject below
      croplandScale: 500, urbanScale: 500,
      oilPalmScale: 250, protectedAreaScale: 500, builtupScale: 500,
      lineBufferMeters: 250,
      gridRasterScale:  2500,
      roadRasterScale:  6000,
      pointSampleScale: 250,
      aggScaleMax: 20000
    };
    if (runMode === 'fast') {
      cfg.fineScale = 2000; cfg.displayScale = 8000; cfg.smoothMeters = 300;
      cfg.maxForecastHours = 72; cfg.embSignatureN = 1500;
      cfg.calibPosN = 250; cfg.calibSampleScale = 8000;
    }
    if (runMode === 'robust') {
      cfg.fineScale = 500; cfg.displayScale = 2000; cfg.smoothMeters = 750;
      cfg.maxPixels = 1e13; cfg.embSignatureN = 6000;
      cfg.calibPosN = 600; cfg.calibSampleScale = 5000;
    }
    if (runMode === 'debugging') {
      cfg.fineScale = 3000; cfg.displayScale = 12000; cfg.smoothMeters = 0;
      cfg.maxForecastHours = 24; cfg.embSignatureN = 500;
      cfg.hazardSharpness = 1.2; cfg.calibBins = 15; cfg.calibPosN = 250;
      cfg.calibSampleScale = 7000;
    }
    return cfg;
  })();

  // ---- Apply prior-balance profile ----
  // RETUNED (see banner): same retune as the wildfire runner.
  // balanced 0.55/1.6/0.5, hazard_dominant 0.30/2.0/0.4, prior_dominant unchanged.
  (function applyPriorBalance() {
    if (PRIOR_BALANCE_MODE === 'prior_dominant') {
      CFG.wPriorFloodEmb = 1.0; CFG.wPriorAllHazard = 0.45; CFG.wPriorFloodDens = 0.8;
      CFG.priorStrength = 1.0;  CFG.hazardWeight = 1.0;     CFG.calibStrength = 0.8;
      CFG.priorSmoothMeters = 3500;
      CFG.likePctlLo = 5; CFG.likePctlHi = 95; CFG.hazardSharpness = 1.8;
      print('PRIOR_BALANCE: prior_dominant — structural susceptibility dominates.');
    } else if (PRIOR_BALANCE_MODE === 'hazard_dominant') {
      CFG.wPriorFloodEmb = 0.6; CFG.wPriorAllHazard = 0.2;  CFG.wPriorFloodDens = 0.4;
      CFG.priorStrength = 0.3;  CFG.hazardWeight = 2.0;     CFG.calibStrength = 0.4;
      CFG.priorSmoothMeters = 2000;
      CFG.likePctlLo = 10; CFG.likePctlHi = 90; CFG.hazardSharpness = 3.2;
      print('PRIOR_BALANCE: hazard_dominant — forecast hazard dominates.');
    } else {
      CFG.wPriorFloodEmb = 0.8; CFG.wPriorAllHazard = 0.35; CFG.wPriorFloodDens = 0.6;
      CFG.priorStrength = 0.55; CFG.hazardWeight = 1.6;     CFG.calibStrength = 0.5;
      CFG.priorSmoothMeters = 2500;
      CFG.likePctlLo = 8; CFG.likePctlHi = 92; CFG.hazardSharpness = 2.5;
      print('PRIOR_BALANCE: balanced — operational default (retuned).');
    }
  })();

  // ---- AOI ----
  // Built by the shared helper (same geometry the auto-profile measured;
  // honors the sub-region selector).
  var aoi = buildAoiGeom(s);

  // ---- SIZE PROFILE (standard | big_country | huge_country) ----
  var SIZE_TIER = (COUNTRY_SIZE_PROFILE === 'huge_country') ? 2 :
                  (COUNTRY_SIZE_PROFILE === 'big_country')  ? 1 : 0;
  if (SIZE_TIER >= 1) {
    CFG.fineScale = Math.max(CFG.fineScale, 3000);
    CFG.displayScale = Math.max(CFG.displayScale, 20000);
    CFG.statsScale = Math.max(CFG.statsScale, 25000);
    CFG.exposureScale = Math.max(CFG.exposureScale, 3000);
    CFG.populationScale = Math.max(CFG.populationScale, 5000);
    CFG.basinScale = Math.max(CFG.basinScale, 10000);
    CFG.maxForecastHours = Math.min(CFG.maxForecastHours, 72);
    STAGE.computeEmbeddingPriors = false; STAGE.computeCalibration = false;
    print('BIG COUNTRY MODE active — embeddings + calibration auto-disabled.');
  }
  if (SIZE_TIER >= 2) {
    CFG.fineScale = Math.max(CFG.fineScale, 6000);
    CFG.displayScale = Math.max(CFG.displayScale, 30000);
    CFG.statsScale = Math.max(CFG.statsScale, 50000);
    CFG.exposureScale = Math.max(CFG.exposureScale, 6000);
    CFG.populationScale = Math.max(CFG.populationScale, 10000);
    CFG.basinScale = Math.max(CFG.basinScale, 20000);
    CFG.maxForecastHours = Math.min(CFG.maxForecastHours, 48);
    print('HUGE COUNTRY MODE active — coarsest interactive tier. ' +
          'Tip: pick a sub-region in the panel to run it at full resolution.');
  }

  Map.centerObject(aoi, (SIZE_TIER >= 2) ? 3 : (SIZE_TIER >= 1) ? 4 : (DEBUG ? 9 : 6));
  Map.addLayer(
    ee.Image().byte().paint(ee.FeatureCollection(aoi.simplify((SIZE_TIER >= 1) ? 20000 : 5000)), 1, 2),
    {palette:['00aaff']}, 'AOI outline', false
  );

  // ---- ENSO years ----
  var ensoYears = getEnsoYears(ensoPhase);
  if (!ensoYears.length) ensoYears = getEnsoYears('all_years');
  var ensoLabel = getEnsoYearsLabel(ensoPhase);
  print('=== FORECAST HORIZON:', s.forecastHorizon, '===');
  print('=== ENSO PHASE:', ensoPhase, '| Baseline years:', ensoLabel, '===');

  // Convenience locals
  var fineScale    = CFG.fineScale;
  var fineCrs      = CFG.fineCrs;
  var displayScale = CFG.displayScale;
  var smoothMeters = CFG.smoothMeters;
  var maxPixels    = CFG.maxPixels;

  // ============================================================
  // ======================== DATASETS ==========================
  // ============================================================

  var chirps    = ee.ImageCollection('UCSB-CHG/CHIRPS/DAILY');
  // Basin granularity scales with AOI size: per-basin precip-deviation
  // statistics over level-12 basins are intractable for Brazil-class AOIs.
  var basinLevel = (SIZE_TIER >= 2) ? 'level07' : (SIZE_TIER >= 1) ? 'level10' : 'level12';
  var basinFC   = ee.FeatureCollection('WWF/HydroATLAS/v1/Basins/' + basinLevel).filterBounds(aoi);
  print('Basin level for precip deviation:', basinLevel);
  var srtm      = ee.Image('CGIAR/SRTM90_V4').clip(aoi);
  var gsw       = ee.Image('JRC/GSW1_3/GlobalSurfaceWater').clip(aoi);
  var forestCh  = ee.Image('UMD/hansen/global_forest_change_2021_v1_9').clip(aoi);
  var smIC      = ee.ImageCollection('NASA/SMAP/SPL4SMGP/008').filterBounds(aoi);
  var nightIC   = ee.ImageCollection('NOAA/DMSP-OLS/CALIBRATED_LIGHTS_V4')
                    .filterDate('2005-01-01', '2013-12-31').select('avg_vis');

  // Historical event points (priors)
  var floodEventsFC = ee.FeatureCollection('projects/sat-io/open-datasets/events/large_flood_events_1985-2016')
                       .filterBounds(aoi);
  var gdisFC        = ee.FeatureCollection('projects/sat-io/open-datasets/gdis_1960-2018').filterBounds(aoi);
  var landslideFC   = ee.FeatureCollection('projects/sat-io/open-datasets/events/global_landslide_1970-2019').filterBounds(aoi);
  var allHazardFC   = floodEventsFC.merge(gdisFC).merge(landslideFC);

  // Google Satellite Embedding for embedding priors
  var embIC = ee.ImageCollection('GOOGLE/SATELLITE_EMBEDDING/V1/ANNUAL');

  // Exposure datasets
  // NOTE: Use .first() unfiltered so we always get a usable population image
  // even when the GPWv4 year filter would otherwise empty the collection.
  // v4: GHS-POP 2025, 100 m (was GPW .first() = year 2000).
  var population_count = ee.Image('JRC/GHSL/P2023A/GHS_POP/2025').select('population_count').clip(aoi);
  var LC = ee.ImageCollection('MODIS/006/MCD12Q1').filterDate('2019-01-01','2019-12-31')
            .first().select('LC_Type1').clip(aoi);
  var croplandBool = LC.eq(12).or(LC.eq(14)).rename('cropland');
  var urbanBool    = LC.eq(13).rename('urban');
  var oilPalmBool  = treeCropBool(aoi, 'oilpalm');       // v3: V3.treeCropSource
  var protectedAreas = ee.FeatureCollection('WCMC/WDPA/current/polygons').filterBounds(aoi);
  var protectedBool  = ee.Image().byte().paint(protectedAreas, 1).clip(aoi).eq(1).rename('protected');
  var ghslBuilt      = ee.Image('JRC/GHSL/P2016/BUILT_LDSMT_GLOBE_V1').select('built').clip(aoi);
  var builtupBool    = ghslBuilt.gte(3).rename('builtup');  // v3: 1=water, 2=unbuilt land
  var electricGrid   = ee.FeatureCollection('projects/sat-io/open-datasets/predictive-global-power-system/distribution-transmission-lines')
                        .merge(ee.FeatureCollection('projects/sat-io/open-datasets/facebook/gmv_grid'))
                        .filterBounds(aoi);
  var oilInfrastructure = ee.FeatureCollection('projects/sat-io/open-datasets/OGIM/oil_and_natural_gas_wells').filterBounds(aoi);
  // Roads: GRIP4 merged regional vectors (was Central-South-America only,
  // which silently emptied the roads row outside Latin America).
  var roads = grip4AllRoads(aoi);
  var powerPlants = ee.FeatureCollection('WRI/GPPD/power_plants').filterBounds(aoi);
  function fuelIsLike(prop, candidates) {
    var fs = candidates.map(function(s){ return ee.Filter.eq(prop, s); });
    var f = fs[0];
    for (var i=1; i<fs.length; i++) f = ee.Filter.or(f, fs[i]);
    return f;
  }
  var wind_farms  = powerPlants.filter(fuelIsLike('fuel1', ['Wind','WIND','wind','Wind ']));
  var solar_farms = powerPlants.filter(fuelIsLike('fuel1', ['Solar','SOLAR','solar','Solar PV','SolarPV','PV']));

  // ============================================================
  // ======================== HELPERS ===========================
  // ============================================================

  function smapRecentMean(endDate) {
    var start = endDate.advance(-30, 'day');
    var ic = smIC.filterDate(start, endDate).select('sm_surface');
    return ee.Image(ee.Algorithms.If(
      ic.size().gt(0),
      ic.mean(),
      ee.Image.constant(0.2)
    )).rename('sm_surface').unmask(0);
  }

  function clampProb(p){ return p.clamp(CFG.probEps, 1 - CFG.probEps); }
  function logit(p){ p = clampProb(p); return p.divide(ee.Image(1).subtract(p)).log(); }
  function sigmoid(x){ return ee.Image(1).divide(ee.Image(1).add(x.multiply(-1).exp())); }

  // Hard odds cap for the PRIOR only (likelihood keeps the tighter probEps).
  function clampPriorProb(p){ return p.clamp(CFG.priorClampEps, 1 - CFG.priorClampEps); }

  // rescalePrior: recenter a raw prior inside the AOI and bound its odds.
  // Same rationale as the wildfire runner: raw density priors sit near 0
  // almost everywhere and embedding-similarity priors sit high almost
  // everywhere, so unrescaled logit fusion lets the historical archive
  // dominate the posterior. Maps the AOI's P10-P90 onto
  // [priorFloorP, priorCeilP].
  function rescalePrior(pRaw01, region, name){
    var pctScaleLocal = Math.max(CFG.statsScale, 6000);
    var d = pRaw01.reduceRegion({
      reducer: ee.Reducer.percentile([10, 90]), geometry: region,
      scale: pctScaleLocal, crs: fineCrs, maxPixels: maxPixels, tileScale: 8, bestEffort: true
    });
    var vals = ee.Dictionary(d).values();
    var lo = ee.Number(ee.Algorithms.If(vals.length().gt(0), vals.get(0), 0));
    var hi = ee.Number(ee.Algorithms.If(vals.length().gt(1), vals.get(1), lo.add(1)));
    var hiSafe = lo.add(hi.subtract(lo).max(1e-6));
    var span = CFG.priorCeilP - CFG.priorFloorP;
    return pRaw01.unitScale(lo, hiSafe).clamp(0, 1)
      .multiply(span).add(CFG.priorFloorP).rename(name);
  }

  function toDisplaySafe(imgFine){
    return imgFine.unmask(0)
      .reduceResolution({reducer: ee.Reducer.mean(), maxPixels: 2048})
      .reproject({crs: fineCrs, scale: displayScale});
  }

  // ============================================================
  // ============ ENSO-FILTERED CHIRPS BASELINE =================
  // ============================================================

  function chirpsBaselineForWindow(start, end) {
    var ic = ee.ImageCollection([]);
    var startMonth = start.get('month');
    var startDay   = start.get('day');
    var endMonth   = end.get('month');
    var endDay     = end.get('day');
    for (var i = 0; i < ensoYears.length; i++) {
      var y = ensoYears[i];
      var s2 = ee.Date.fromYMD(y, startMonth, startDay);
      var e2 = ee.Date.fromYMD(y, endMonth, endDay);
      ic = ic.merge(chirps.filterDate(s2, e2));
    }
    return ee.Image(ee.Algorithms.If(
      ic.size().gt(0),
      ic.select('precipitation').sum().divide(Math.max(ensoYears.length, 1)).rename('baseline_precip'),  // v4: per-year mean
      ee.Image.constant(1).rename('baseline_precip').clip(aoi)
    ));
  }

  // ============================================================
  // ============ FORECAST PRECIP BUILDER (4 MODES) =============
  // ============================================================

  function buildForecastPrecip(onReady) {

    // ---- SHORT TERM: GFS ----
    if (s.forecastHorizon === 'short_term') {
      var gfs = ee.ImageCollection('NOAA/GFS0P25');
      var latestCT = ee.Date(ee.Algorithms.If(
        gfs.aggregate_max('creation_time'),
        gfs.aggregate_max('creation_time'),
        gfs.aggregate_max('system:time_start')
      ));
      var run = gfs.filter(ee.Filter.eq('creation_time', latestCT.millis()));
      run = ee.ImageCollection(ee.Algorithms.If(
        run.size().gt(0), run,
        gfs.filterDate(latestCT.advance(-2, 'day'), latestCT.advance(8, 'day'))
      ));
      var fc = run.filter(ee.Filter.gt('forecast_hours', 0))
                  .filterBounds(aoi)
                  .filter(ee.Filter.lte('forecast_hours', CFG.maxForecastHours))
                  .sort('forecast_hours');
      var imgList = fc.toList(fc.size());
      var iter = ee.List(imgList).iterate(function(curr, prev){
        prev = ee.Dictionary(prev);
        curr = ee.Image(curr);
        var F = ee.Number(curr.get('forecast_hours'));
        var N = F.subtract(1).mod(6).add(1);
        var isFirst = N.eq(1);
        var cum = curr.select('total_precipitation_surface');
        var prevCum = ee.Image(prev.get('prevCum'));
        var inc = ee.Image(ee.Algorithms.If(isFirst, cum, cum.subtract(prevCum)));
        return ee.Dictionary({prevCum: cum, inc: ee.List(prev.get('inc')).add(inc)});
      }, ee.Dictionary({prevCum: ee.Image.constant(0), inc: ee.List([])}));
      var precipInc = ee.List(ee.Dictionary(iter).get('inc'));
      var accumulated = ee.Image(ee.Algorithms.If(
        precipInc.size().gt(0),
        ee.ImageCollection(precipInc).sum(),
        ee.Image.constant(5)
      )).rename('precipitation');

      var firstImg = ee.Image(imgList.get(0));
      var lastImg  = ee.Image(imgList.get(imgList.size().subtract(1)));
      var startD   = ee.Date(firstImg.get('creation_time'))
                       .advance(ee.Number(firstImg.get('forecast_hours')), 'hour');
      var endD     = ee.Date(lastImg.get('creation_time'))
                       .advance(ee.Number(lastImg.get('forecast_hours')), 'hour');

      fc.size().evaluate(function(n){
        print('[GFS] forecast images:', n);
        if (!n) {
          onReady(ee.Image.constant(5).rename('precipitation').clip(aoi),
                  chirpsBaselineForWindow(ee.Date(Date.now()), ee.Date(Date.now()+7*86400000)),
                  latestCT, 'GFS short-term (no data)');
        } else {
          onReady(accumulated.clip(aoi), chirpsBaselineForWindow(startD, endD), latestCT,
                  'GFS short-term (≤' + CFG.maxForecastHours + 'h)');
        }
      });

    // ---- SHORT TERM: WeatherNext 3 (0.1 deg) ----
    } else if (s.forecastHorizon === 'short_term_wn3') {
      var leadH3 = (s.wn3LeadDays || 7) * 24;
      var mode3  = s.wn3Mode || 'mean';
      var init3  = wn3LatestInitFor(leadH3, aoi);
      var fc3    = wn3Run(init3, leadH3, false, aoi);   // full hourly for the sum
      // DIRECTION FLIPS RELATIVE TO WILDFIRE: for flooding the adverse case
      // is MORE rain, so the p90 band. Same helper, opposite direction.
      var bP3 = wn3Band('total_precipitation_1hr', mode3, 'high');
      // Metres per hour, summed over the window, x1000 -> mm. Already an
      // ensemble statistic, so unlike WN2 there is no /64.
      var acc3 = ee.Image(fc3.select([bP3]).sum())
        .multiply(1000).rename('precipitation')
        .reproject({crs: 'EPSG:4326', scale: WN3_SCALE}).clip(aoi);
      ee.ImageCollection(WN3_ID).limit(1).size().evaluate(function(ok){
        if (!ok) print('[WN3 DIAG] ACCESS CHECK FAILED. Fill the WeatherNext Data Request form.');
        else     print('[WN3 DIAG] Access OK.');
      });
      init3.evaluate(function(v){ print('[WN3] initialization (UTC):', v); });
      var startD3 = ee.Date(Date.now());
      var endD3   = startD3.advance(s.wn3LeadDays || 7, 'day');
      fc3.size().evaluate(function(n){
        print('[WN3] images in lead window:', n);
        if (!n) {
          onReady(ee.Image.constant(5).rename('precipitation').clip(aoi),
                  chirpsBaselineForWindow(startD3, endD3),
                  startD3, 'WeatherNext 3 (no data - check access)');
        } else {
          onReady(acc3, chirpsBaselineForWindow(startD3, endD3), startD3,
                  'WeatherNext 3 0.1deg ' +
                  (mode3 === 'adverse' ? 'ADVERSE p90' : 'ensemble mean') +
                  ' (<=' + leadH3 + 'h, ' + (s.wn3LeadDays || 7) + 'd window)');
        }
      });
    // ---- SHORT TERM: WeatherNext 2 ----
    } else if (s.forecastHorizon === 'short_term_wn2') {
      var WN2_ID = 'projects/gcp-public-data-weathernext/assets/weathernext_2_0_0';
      var wn2Raw = ee.ImageCollection(WN2_ID);

      wn2Raw.limit(1).size().evaluate(function(n){
        if (!n) print('[WN2 DIAG] ACCESS CHECK FAILED. Fill the WeatherNext Data Request form.');
        else    print('[WN2 DIAG] Access OK.');
      });

      var nowMs = Date.now();
      var winDays = 7;
      var winStart = ee.Date(nowMs - winDays * 86400000);
      var winEnd   = ee.Date(nowMs + 86400000);
      var ds = wn2Raw.filterDate(winStart, winEnd);
      ds = ee.ImageCollection(ee.Algorithms.If(
        ds.size().gt(0), ds,
        wn2Raw.filterDate(ee.Date(nowMs - 30 * 86400000), winEnd)
      ));

      var latestInit = ee.Date(ds.aggregate_max('system:time_start'));
      latestInit.format('YYYY-MM-dd HH:mm:ss').evaluate(function(t){ print('[WN2] latest init UTC:', t); });

      var maxLeadH = s.wn2LeadDays * 24;
      var fc = ds
        .filterDate(latestInit, latestInit.advance(1, 'minute'))
        .filter(ee.Filter.gt('forecast_hour', 0))
        .filter(ee.Filter.lte('forecast_hour', maxLeadH));
      fc = ee.ImageCollection(ee.Algorithms.If(
        fc.size().gt(0), fc,
        ds.filterDate(latestInit.advance(-1, 'hour'), latestInit.advance(1, 'hour'))
          .filter(ee.Filter.gt('forecast_hour', 0))
          .filter(ee.Filter.lte('forecast_hour', maxLeadH))
      ));
      fc.size().evaluate(function(n){ print('[WN2] images in lead window:', n); });

      var WN2_SCALE = 25000;
      function pin(img){ return img.reproject({crs:'EPSG:4326', scale: WN2_SCALE}).clip(aoi); }
      var bn = fc.first().bandNames();
      var prBand = ee.String(ee.Algorithms.If(bn.contains('total_precipitation_6hr'), 'total_precipitation_6hr',
        ee.Algorithms.If(bn.contains('total_precipitation'), 'total_precipitation', '')));
      var ensembleSize = 64;
      var precipSum = ee.Image(ee.Algorithms.If(prBand.length().gt(0),
        fc.select([prBand]).sum().rename('precipitation'),
        ee.Image.constant(0.005).rename('precipitation').clip(aoi)));
      var accumulatedMM = pin(precipSum.divide(ensembleSize).multiply(1000)).rename('precipitation');

      var startD = latestInit;
      var endD   = latestInit.advance(s.wn2LeadDays, 'day');

      fc.size().evaluate(function(n){
        if (!n) {
          onReady(ee.Image.constant(5).rename('precipitation').clip(aoi),
                  chirpsBaselineForWindow(ee.Date(Date.now()), ee.Date(Date.now()+7*86400000)),
                  ee.Date(Date.now()), 'WeatherNext 2 (no data - check access)');
        } else {
          onReady(accumulatedMM, chirpsBaselineForWindow(startD, endD), latestInit,
                  'WeatherNext 2 ensemble mean (≤' + maxLeadH + 'h, ' + s.wn2LeadDays + 'd window)');
        }
      });

    // ---- MEDIUM TERM: CFSv2 (CHIRPS analog) ----
    } else if (s.forecastHorizon === 'medium_term') {
      var today = new Date();
      var startM = today.getMonth() + 1;
      var months = [];
      for (var i = 0; i < s.cfsLookAheadMonths; i++) {
        months.push(((startM - 1 + i) % 12) + 1);
      }
      print('CFSv2 seasonal analog (CHIRPS-based) | months =', months.join(','));

      function chirpsForMonths(years, monthList) {
        var ic = ee.ImageCollection([]);
        for (var yi = 0; yi < years.length; yi++) {
          for (var mi = 0; mi < monthList.length; mi++) {
            var y = years[yi], m = monthList[mi];
            var sD = ee.Date.fromYMD(y, m, 1);
            var eD = sD.advance(1, 'month');
            ic = ic.merge(chirps.filterDate(sD, eD));
          }
        }
        return ee.Image(ee.Algorithms.If(
          ic.size().gt(0),
          ic.select('precipitation').sum().rename('precipitation').divide(years.length),
          ee.Image.constant(50).rename('precipitation').clip(aoi)
        ));
      }
      var fcImg = chirpsForMonths(ensoYears, months);
      var allYears = [2019, 2020, 2021, 2022, 2023, 2024, 2025];
      var baseline = chirpsForMonths(allYears, months).rename('baseline_precip');
      onReady(fcImg.clip(aoi), baseline.clip(aoi), ee.Date(Date.now()),
              'CFSv2 seasonal analog (CHIRPS, months [' + months.join(',') + ']) | ENSO ' + ensoPhase);

    // ---- LONG TERM: CMIP6 ----
    } else {
      var cmip6IC = ee.ImageCollection('NASA/GDDP-CMIP6')
        .filterDate(s.cmip6Year + '-01-01', s.cmip6Year + '-12-31')
        .filter(ee.Filter.eq('model',    s.cmip6Model))
        .filter(ee.Filter.eq('scenario', s.cmip6Scenario))
        .filterBounds(aoi);
      var c6Bands = cmip6IC.first().bandNames();
      var c6Pr = ee.Image(ee.Algorithms.If(c6Bands.contains('pr'),
        cmip6IC.select('pr').mean().multiply(86400 * 365).rename('precipitation'),
        ee.Image.constant(2000).rename('precipitation').clip(aoi)));
      function chirpsAnnualMean(years) {
        var ic = ee.ImageCollection([]);
        for (var i = 0; i < years.length; i++) {
          var y = years[i];
          ic = ic.merge(chirps.filterDate(y + '-01-01', y + '-12-31'));
        }
        return ee.Image(ee.Algorithms.If(
          ic.size().gt(0),
          ic.select('precipitation').sum().rename('baseline_precip').divide(years.length),
          ee.Image.constant(2000).rename('baseline_precip').clip(aoi)
        ));
      }
      var baseline = chirpsAnnualMean(ensoYears);
      cmip6IC.size().evaluate(function(n){
        var label = 'CMIP6 long-term (' + s.cmip6Model + ' / ' + s.cmip6Scenario + ' / ' + s.cmip6Year + ')';
        if (!n) {
          print('No CMIP6 images. Neutral hazard.');
          onReady(ee.Image.constant(2000).rename('precipitation').clip(aoi), baseline.clip(aoi), ee.Date(Date.now()), label + ' [no data]');
        } else {
          onReady(c6Pr.clip(aoi), baseline.clip(aoi), ee.Date(Date.now()), label);
        }
      });
    }
  }

  // ============================================================
  // ============ PRIOR BUILDERS (legacy logic) =================
  // ============================================================

  // Flood density: kernel-smoothed event-point density, normalised by P98
  function floodDensityProb(eventFC, region) {
    var fc = ee.FeatureCollection(eventFC).filterBounds(region);
    var n = fc.size();
    var neutral = ee.Image.constant(0.5).rename('p_flood_density').clip(region)
      .reproject({crs: fineCrs, scale: Math.max(displayScale, 6000)});
    return ee.Image(ee.Algorithms.If(n.gt(0), (function(){
      var pts = fc.map(function(f){ return ee.Feature(f.geometry().centroid(1), {v:1}); });
      var img = ee.Image().byte().paint(pts, 'v').clip(region).unmask(0);
      // Coarse working projection for the kernel (see wildfire runner note).
      var densWorkScale = Math.max(displayScale, 6000);
      var dens = img.reproject({crs: fineCrs, scale: densWorkScale}).reduceNeighborhood({
        reducer: ee.Reducer.sum(),
        kernel: ee.Kernel.circle({radius: CFG.floodDensityKernelMeters, units:'meters'})
      }).rename('flood_density');
      if (CFG.floodDensitySmoothMeters > 0) {
        dens = dens.focal_mean({radius: CFG.floodDensitySmoothMeters, units:'meters'});
      }
      var pctDict = dens.reduceRegion({
        reducer: ee.Reducer.percentile([CFG.floodDensityPctlHi]),
        geometry: region,
        scale: Math.max(CFG.statsScale, 5000),
        crs: fineCrs, maxPixels: maxPixels, tileScale: 8, bestEffort: true
      });
      var vals = ee.Dictionary(pctDict).values();
      var hiRaw = ee.Algorithms.If(vals.length().gt(0), vals.get(0), 0);
      var hi = ee.Number(ee.Algorithms.If(hiRaw, hiRaw, 0)).max(1);
      return dens.divide(hi).clamp(0, 1).rename('p_flood_density')
        .clip(region).reproject({crs: fineCrs, scale: Math.max(displayScale, 6000)});
    })(), neutral));
  }

  // Embedding signature prior: cosine similarity of pixel embedding to mean embedding at event centroids
  function getEmbeddingMosaic(year, region) {
    return embIC.filterDate(ee.Date.fromYMD(year,1,1), ee.Date.fromYMD(year,12,31))
                .mosaic().clip(region);
  }
  function embeddingSignaturePriorFromFC(eventFC, region, seed, nLimit, outName) {
    var emb = getEmbeddingMosaic(CFG.embYear, region);
    var bands = emb.bandNames();
    var pts = ee.FeatureCollection(eventFC).filterBounds(region)
      .map(function(f){ return ee.Feature(f.geometry().centroid(1), {}); })
      .randomColumn('r', seed).limit(nLimit, 'r');
    var nPts = pts.size();
    var neutral = ee.Image.constant(0.5).rename(outName || 'prior_emb').clip(region)
      .reproject({crs: fineCrs, scale: Math.max(displayScale, 6000)});
    return ee.Image(ee.Algorithms.If(nPts.gt(0), (function(){
      var samp = emb.sampleRegions({
        collection: pts, properties: [],
        scale: Math.max(displayScale, 6000), geometries: false, tileScale: 8
      });
      var meanDict = ee.Dictionary(bands.iterate(function(b, d){
        b = ee.String(b); d = ee.Dictionary(d);
        return d.set(b, samp.aggregate_mean(b));
      }, ee.Dictionary({})));
      var meanList = meanDict.values(bands);
      var meanImg  = ee.Image.constant(meanList).rename(bands).toFloat();
      var dot   = emb.multiply(meanImg).reduce(ee.Reducer.sum());
      var xN    = emb.pow(2).reduce(ee.Reducer.sum()).sqrt();
      var mN    = meanImg.pow(2).reduce(ee.Reducer.sum()).sqrt();
      var cos   = dot.divide(xN.multiply(mN).max(1e-6));
      var prior = cos.add(1).divide(2).clamp(0, 1)
        .focal_mean({radius: CFG.priorSmoothMeters, units:'meters'})
        .reproject({crs: fineCrs, scale: Math.max(displayScale, 6000)});
      return prior.rename(outName || 'prior_emb');
    })(), neutral));
  }

  // Naive calibration with Laplace-smoothed binning
  function buildPresenceMaskFromPoints(pointsFC, region, bufferMeters) {
    var n = ee.FeatureCollection(pointsFC).filterBounds(region).size();
    var neutral = ee.Image.constant(0).rename('presence').clip(region);
    return ee.Image(ee.Algorithms.If(n.gt(0), (function(){
      var polys = ee.FeatureCollection(pointsFC).filterBounds(region)
        .map(function(f){ return ee.Feature(f.geometry().buffer(bufferMeters), {p:1}); });
      return ee.Image().byte().paint(polys, 'p').clip(region).unmask(0).rename('presence');
    })(), neutral));
  }
  function naiveCalibratePrior(pPriorRaw01, presenceMask01, region) {
    var posN = ee.Number(CFG.calibPosN);
    var negN = posN.multiply(CFG.negMultiplier);
    var negOversample = negN.multiply(CFG.calibOversampleNeg).toInt();
    var posPix = presenceMask01.selfMask().rename('presence').addBands(pPriorRaw01.rename('score'))
      .sample({region: region, scale: CFG.calibSampleScale, numPixels: posN,
        seed: CFG.embSeed + 101, geometries: true, tileScale: 8})
      .map(function(f){ return f.set({label:1}); });
    var bg = ee.FeatureCollection.randomPoints({region: region, points: negOversample, seed: CFG.embSeed + 202, maxError: 1});
    var bgSamp = presenceMask01.rename('presence').addBands(pPriorRaw01.rename('score'))
      .sampleRegions({collection: bg, properties: [], scale: CFG.calibSampleScale, geometries: true, tileScale: 8});
    var neg = bgSamp.filter(ee.Filter.eq('presence', 0)).limit(negN, 'system:index')
      .map(function(f){ return f.set({label:0}); });
    var samples = posPix.merge(neg);
    var B = ee.Number(CFG.calibBins);
    var withBin = samples.map(function(f){
      var b = ee.Number(f.get('score')).multiply(B).floor().min(B.subtract(1)).max(0);
      return f.set({bin: b});
    });
    var binsList = ee.List.sequence(0, B.subtract(1));
    var alpha = ee.Number(CFG.laplaceAlpha);
    var defaultRate = ee.Number(ee.Algorithms.If(withBin.aggregate_mean('label'), withBin.aggregate_mean('label'), 0.5));
    var probByBin = ee.Dictionary(binsList.iterate(function(b, acc){
      b = ee.Number(b); acc = ee.Dictionary(acc);
      var sub = withBin.filter(ee.Filter.eq('bin', b));
      var nTot = ee.Number(sub.size()); var nPos = ee.Number(sub.aggregate_sum('label'));
      var p = ee.Number(ee.Algorithms.If(nTot.gt(0), nPos.add(alpha).divide(nTot.add(alpha.multiply(2))), defaultRate));
      return acc.set(b.format(), p);
    }, ee.Dictionary({})));
    var toProbs = ee.List(binsList.map(function(b){ return ee.Number(probByBin.get(ee.Number(b).format())); }));
    var score  = pPriorRaw01.rename('score').clamp(0, 1);
    var binImg = score.multiply(B).floor().toInt().min(B.subtract(1)).max(0).rename('bin');
    var pCal   = binImg.remap(binsList, toProbs, defaultRate).toFloat().rename('p_prior_cal');
    var w = ee.Number(CFG.calibStrength).max(0).min(1);
    // TUNING: clamp the calibrated probability before taking its logit so that
    // near-0 / near-1 empirical bin rates cannot re-saturate the blended prior.
    var blendedLogit = logit(score).multiply(ee.Image(1).subtract(w))
      .add(logit(pCal.clamp(CFG.priorClampEps, 1 - CFG.priorClampEps)).multiply(w));
    return { p_prior_cal: pCal, p_prior_blended: sigmoid(blendedLogit).rename('p_prior_blended') };
  }

  // ============================================================
  // ============ EXPECTED-EXPOSURE HELPERS =====================
  // ============================================================

  // Population FIX: explicit reproject of both inputs to a common CRS+scale
  // BEFORE multiplying, and supply the same CRS+scale to reduceRegion.
  // This avoids the "implicit reprojection at the wrong scale -> null" failure
  // mode that caused the previous "Population: N/A" output.
  function expectedPopulation(popImage, pPost01, crs, scale) {
    var pop = popImage.rename('pop').unmask(0).reproject({crs: crs, scale: scale});
    var p   = pPost01.rename('p').unmask(0).reproject({crs: crs, scale: scale});
    var wPop = pop.multiply(p).rename('wpop');
    var est   = wPop.reduceRegion({reducer: ee.Reducer.sum(), geometry: aoi, scale: scale, crs: crs, maxPixels: maxPixels, tileScale: 8, bestEffort: true}).get('wpop');
    var total = pop.reduceRegion({reducer: ee.Reducer.sum(), geometry: aoi, scale: scale, crs: crs, maxPixels: maxPixels, tileScale: 8, bestEffort: true}).get('pop');
    return {
      expected: ee.Number(ee.Algorithms.If(est, est, 0)),
      total:    ee.Number(ee.Algorithms.If(total, total, 0))
    };
  }

  function forceDefaultProj(img, crs, scale){ return img.setDefaultProjection(ee.Projection(crs).atScale(scale)); }
  function autoAggScale(scaleFine){ return ee.Number(Math.min(CFG.aggScaleMax, scaleFine * Math.sqrt(4096))).divide(1000).round().multiply(1000); }

  function expectedAreaHa(exposureBool01, pPost01, crs, scaleFine) {
    var aggScale = autoAggScale(scaleFine);
    var exp = forceDefaultProj(exposureBool01.unmask(0).rename('exp'), crs, scaleFine);
    var p   = forceDefaultProj(pPost01.unmask(0).rename('p'), crs, scaleFine);
    var wAreaFine = forceDefaultProj(exp.eq(1).multiply(p).multiply(ee.Image.pixelArea()).rename('warea_m2'), crs, scaleFine);
    var wAreaCoarse = wAreaFine.reduceResolution({reducer: ee.Reducer.sum(), maxPixels: 4096}).reproject({crs: crs, scale: aggScale});
    return ee.Number(ee.Algorithms.If(
      wAreaCoarse.reduceRegion({reducer: ee.Reducer.sum(), geometry: aoi, scale: aggScale, crs: crs, maxPixels: maxPixels, tileScale: 8, bestEffort: true}).get('warea_m2'),
      wAreaCoarse.reduceRegion({reducer: ee.Reducer.sum(), geometry: aoi, scale: aggScale, crs: crs, maxPixels: maxPixels, tileScale: 8, bestEffort: true}).get('warea_m2'),
      0)).divide(1e4);
  }
  function totalAreaHa(exposureBool01, crs, scaleFine) {
    var aggScale = autoAggScale(scaleFine);
    var exp = forceDefaultProj(exposureBool01.unmask(0).rename('exp'), crs, scaleFine);
    var areaFine = forceDefaultProj(exp.eq(1).multiply(ee.Image.pixelArea()).rename('area_m2'), crs, scaleFine);
    var areaCoarse = areaFine.reduceResolution({reducer: ee.Reducer.sum(), maxPixels: 4096}).reproject({crs: crs, scale: aggScale});
    return ee.Number(ee.Algorithms.If(
      areaCoarse.reduceRegion({reducer: ee.Reducer.sum(), geometry: aoi, scale: aggScale, crs: crs, maxPixels: maxPixels, tileScale: 8, bestEffort: true}).get('area_m2'),
      areaCoarse.reduceRegion({reducer: ee.Reducer.sum(), geometry: aoi, scale: aggScale, crs: crs, maxPixels: maxPixels, tileScale: 8, bestEffort: true}).get('area_m2'),
      0)).divide(1e4);
  }
  function expectedLineKm(lineFC, pPost01, bufferM, rasterScale, crs) {
    lineFC = ee.FeatureCollection(lineFC).filterBounds(aoi);
    return ee.Number(ee.Algorithms.If(lineFC.size().gt(0), (function(){
      var buffered = lineFC.map(function(f){ return f.buffer(bufferM).set('c',1); });
      var raster = ee.Image().byte().paint(buffered, 'c').clip(aoi).unmask(0).reproject({crs: crs, scale: rasterScale});
      var p = pPost01.unmask(0).reproject({crs: crs, scale: rasterScale});
      var w = raster.multiply(p).multiply(ee.Image.pixelArea()).rename('warea_m2').reproject({crs: crs, scale: rasterScale});
      var agg = autoAggScale(rasterScale);
      var wC = w.reduceResolution({reducer: ee.Reducer.sum(), maxPixels: 4096}).reproject({crs: crs, scale: agg});
      return ee.Number(ee.Algorithms.If(
        wC.reduceRegion({reducer: ee.Reducer.sum(), geometry: aoi, scale: agg, crs: crs, maxPixels: maxPixels, tileScale: 16, bestEffort: true}).get('warea_m2'),
        wC.reduceRegion({reducer: ee.Reducer.sum(), geometry: aoi, scale: agg, crs: crs, maxPixels: maxPixels, tileScale: 16, bestEffort: true}).get('warea_m2'), 0)
      ).divide(2 * bufferM).divide(1000);
    })(), 0));
  }
  function totalLineKm(lineFC, bufferM, rasterScale, crs) {
    lineFC = ee.FeatureCollection(lineFC).filterBounds(aoi);
    return ee.Number(ee.Algorithms.If(lineFC.size().gt(0), (function(){
      var buffered = lineFC.map(function(f){ return f.buffer(bufferM).set('c',1); });
      var raster = ee.Image().byte().paint(buffered, 'c').clip(aoi).unmask(0).reproject({crs: crs, scale: rasterScale});
      var areaFine = raster.multiply(ee.Image.pixelArea()).rename('area_m2').reproject({crs: crs, scale: rasterScale});
      var agg = autoAggScale(rasterScale);
      var aC = areaFine.reduceResolution({reducer: ee.Reducer.sum(), maxPixels: 4096}).reproject({crs: crs, scale: agg});
      return ee.Number(ee.Algorithms.If(
        aC.reduceRegion({reducer: ee.Reducer.sum(), geometry: aoi, scale: agg, crs: crs, maxPixels: maxPixels, tileScale: 16, bestEffort: true}).get('area_m2'),
        aC.reduceRegion({reducer: ee.Reducer.sum(), geometry: aoi, scale: agg, crs: crs, maxPixels: maxPixels, tileScale: 16, bestEffort: true}).get('area_m2'), 0)
      ).divide(2 * bufferM).divide(1000);
    })(), 0));
  }
  function expectedPointCount(pointsFC, pPost01, sampleScale, crs) {
    pointsFC = ee.FeatureCollection(pointsFC).filterBounds(aoi);
    var total = pointsFC.size();
    return ee.Dictionary(ee.Algorithms.If(total.gt(0), (function(){
      var pImg = pPost01.unmask(0).rename('p').reproject({crs: crs, scale: sampleScale});
      var samp = pImg.sampleRegions({collection: pointsFC, properties: [], scale: sampleScale, tileScale: 8});
      return ee.Dictionary({expected: ee.Number(samp.aggregate_sum('p')), total: total});
    })(), ee.Dictionary({expected: 0, total: 0})));
  }

  // ---- UI heatmap helpers (matching wildfire/old-flood style) ----
  function clampJs(x, lo, hi){ return Math.max(lo, Math.min(hi, x)); }
  function heatColor(pct){ var t = clampJs(pct/100, 0, 1); var g = Math.round(255 - t*135); var b = g; return 'rgb(255,'+g+','+b+')'; }
  function makeHeaderCell(text, w){ return ui.Label(text, {margin:'0', padding:'6px', textAlign:'center', width:(w||240)+'px', border:'1px solid #d0d0d0', backgroundColor:'#eef4fa', fontWeight:'bold', fontSize:'12px'}); }
  function makeRowLabel(text){ return ui.Label(text, {margin:'0', padding:'6px', textAlign:'left', width:'260px', border:'1px solid #d0d0d0', backgroundColor:'#f7f7f7', fontWeight:'bold', fontSize:'12px'}); }
  function makeCell(text){ return ui.Label(text || '...', {margin:'0', padding:'6px', textAlign:'right', width:'360px', border:'1px solid #e0e0e0', backgroundColor:'#ffffff', fontSize:'12px'}); }
  function setCell(cell, e, t, fmt){
    var ev = Number(e || 0), tv = Number(t || 0);
    if (tv <= 0) { cell.setValue('N/A'); cell.style().set({backgroundColor:'#eee', color:'#444'}); return; }
    var pct = (ev / tv) * 100;
    cell.setValue(pct.toFixed(2) + '%  ·  ' + fmt(ev) + '  (of ' + fmt(tv) + ')');
    cell.style().set({backgroundColor: heatColor(pct), color: '#111'});
  }
  function fmtPpl(x){ return Math.round(x).toLocaleString() + ' ppl'; }
  function fmtHa(x){ return Number(x).toFixed(2) + ' ha'; }
  function fmtKm(x){ return Number(x).toFixed(2) + ' km'; }
  function fmtCount(x){ return Math.round(x).toLocaleString() + ' sites'; }

  // ============================================================
  // ============ BUILD PRIORS (cheap, computed once) ===========
  // ============================================================

  var pFloodDens = ee.Image.constant(0.5).rename('p_flood_density').clip(aoi);
  var pFloodEmb  = ee.Image.constant(0.5).rename('p_flood_emb').clip(aoi);
  var pAllEmb    = ee.Image.constant(0.5).rename('p_all_emb').clip(aoi);

  if (STAGE.computeFloodDensity)    pFloodDens = floodDensityProb(floodEventsFC, aoi);
  if (STAGE.computeEmbeddingPriors) {
    pFloodEmb = embeddingSignaturePriorFromFC(floodEventsFC, aoi, CFG.embSeed + 1, CFG.embSignatureN, 'p_flood_emb');
    pAllEmb   = embeddingSignaturePriorFromFC(allHazardFC,   aoi, CFG.embSeed + 2, CFG.embSignatureN, 'p_all_emb');
  }

  // TUNING: recenter each raw prior onto a bounded [priorFloorP, priorCeilP] band
  // before fusion. The flood archives (DFO 1985-2016, GDIS, landslide catalog)
  // suffer strong observation bias: "no recorded event" mostly means "nobody
  // reported it", not "no risk". Rescaling stops the skewed raw distributions
  // (density piled at 0, embedding similarity piled near 1) from saturating
  // the prior logit.
  if (STAGE.computeFloodDensity)    pFloodDens = rescalePrior(pFloodDens, aoi, 'p_flood_density');
  if (STAGE.computeEmbeddingPriors) {
    pFloodEmb = rescalePrior(pFloodEmb, aoi, 'p_flood_emb');
    pAllEmb   = rescalePrior(pAllEmb,   aoi, 'p_all_emb');
  }

  // TUNING: weighted MEAN of logits instead of weighted SUM.
  // The old sum (weights totalling up to 2.1) double-counted the same
  // historical signal across the three components and saturated the prior.
  // Inactive components carry weight 0 so the mean stays correct.
  var wEmbFl  = STAGE.computeEmbeddingPriors ? CFG.wPriorFloodEmb  : 0;
  var wAllFl  = STAGE.computeEmbeddingPriors ? CFG.wPriorAllHazard : 0;
  var wDensFl = STAGE.computeFloodDensity    ? CFG.wPriorFloodDens : 0;
  var wSumFl  = Math.max(wEmbFl + wAllFl + wDensFl, 1e-6);
  var priorLogit = logit(clampProb(pFloodEmb)).multiply(wEmbFl)
                .add(logit(clampProb(pAllEmb)).multiply(wAllFl))
                .add(logit(clampProb(pFloodDens)).multiply(wDensFl))
                .divide(wSumFl);
  var pPriorRaw = sigmoid(priorLogit.multiply(CFG.priorStrength)).rename('p_prior_raw');

  var pPriorForFusion = pPriorRaw.rename('p_prior');
  if (STAGE.computeCalibration) {
    var presenceMask = buildPresenceMaskFromPoints(floodEventsFC, aoi, CFG.posBufferMeters);
    var calib = naiveCalibratePrior(pPriorRaw, presenceMask, aoi);
    pPriorForFusion = calib.p_prior_blended.rename('p_prior');
  }

  print('Flood event points used for priors:', floodEventsFC.size());
  print('All hazard points (priors):', allHazardFC.size());

  // ============================================================
  // ============ KICK OFF FORECAST -> THEN FUSE ================
  // ============================================================

  buildForecastPrecip(function(accumulatedPrecip, baselinePrecip, anchorDate, forecastLabel) {
    print('Forecast precipitation ready:', forecastLabel);
    // v4: absolute check. The posterior is stretched inside the AOI and says nothing
    // about whether rain is coming; this does.
    var V4_GATE_MM = 25;
    var fpStats = accumulatedPrecip.reduceRegion({
      reducer: ee.Reducer.mean().combine(ee.Reducer.max(), '', true),
      geometry: aoi, scale: 11132, maxPixels: 1e10, bestEffort: true, tileScale: 4
    });
    var bpMean = baselinePrecip.reduceRegion({
      reducer: ee.Reducer.mean(), geometry: aoi, scale: 11132, maxPixels: 1e10, bestEffort: true, tileScale: 4
    }).get('baseline_precip');

    // ---- Per-basin deviation (legacy) ----
    var basinsFC = basinFC.map(function(f) {
      var fp = accumulatedPrecip.reduceRegion({
        reducer: ee.Reducer.mean(), geometry: f.geometry(),
        scale: CFG.basinScale, maxPixels: 1e10, bestEffort: true
      }).get('precipitation');
      var bp = baselinePrecip.reduceRegion({
        reducer: ee.Reducer.mean(), geometry: f.geometry(),
        scale: CFG.basinScale, maxPixels: 1e10, bestEffort: true
      }).get('baseline_precip');
      fp = ee.Number(ee.Algorithms.If(fp, fp, 0)).max(0);
      bp = ee.Number(ee.Algorithms.If(bp, bp, 1)).max(1);          // v4: 1 mm floor
      var dev = fp.subtract(bp).divide(bp).multiply(100).min(400);  // v4: cap at +400 %
      return f.set('precipDeviation', dev);
    });

    var deviationImg = ee.Image.constant(0).float()
      .paint({featureCollection: basinsFC, color: 'precipDeviation'})
      .rename('precipDeviation')
      .reproject({crs: fineCrs, scale: CFG.basinScale})
      .unmask(0)
      .clip(aoi);

    // ---- Hazard components (6-term, same as legacy) ----
    var precipZ = accumulatedPrecip.unitScale(0, 200).multiply(4).add(1);
    var risk1   = precipZ.multiply(3.20);
    var risk1Adj= risk1.multiply(deviationImg.divide(100).add(1));

    var slope    = ee.Terrain.slope(srtm).rename('slope');
    var slopeZ   = slope.unitScale(0, 10).multiply(4).add(1).unitScale(1, 2.29).multiply(4).add(1);
    var risk2    = slopeZ.multiply(0.0495);

    var nightMean = nightIC.map(function(im){ return im.resample('bilinear'); }).mean().clip(aoi).rename('night');
    var nightZ    = nightMean.unitScale(0, 100).multiply(4).add(1).unitScale(1.01, 1.102).multiply(4).add(1);
    var risk3     = nightZ.multiply(0.0015);

    var change    = gsw.select('change_abs').unmask(0);
    var changeZ   = change.unitScale(-50, 50).multiply(4).add(1).unitScale(-2.12, 6.99).multiply(4).add(1);
    var risk4     = changeZ.multiply(1.9);

    var lossImg   = forestCh.select('loss').unmask(0);
    var risk5     = lossImg.multiply(0.10);

    var smSurface = smapRecentMean(anchorDate);
    var risk6     = smSurface.multiply(3.2);

    // ---- Hazard index -> p_like ----
    // v4 (BUG 3): the rain term carries the fixed projection of the forecast grid. As first
    // operand it made the WHOLE index, slope included, evaluate on that grid. Bring it to
    // fineScale first; the terrain terms then evaluate at fineScale.
    var risk1Fine = risk1Adj.resample('bilinear').reproject({crs: fineCrs, scale: fineScale});
    var hazardIndex = risk1Fine.subtract(risk2).add(risk3).subtract(risk4).add(risk5).add(risk6)
                              .rename('hazard_index_raw');
    var hazardFine = hazardIndex
      .resample('bilinear')
      .reproject({crs: fineCrs, scale: fineScale})
      .rename('hazard_index');
    if (smoothMeters && smoothMeters > 0) {
      hazardFine = hazardFine
        .focal_mean({radius: smoothMeters, units: 'meters'})
        .reproject({crs: fineCrs, scale: fineScale})
        .rename('hazard_index');
    }

    var pctScale = (SIZE_TIER >= 1) ? CFG.statsScale : fineScale;
    var pct = hazardFine.reduceRegion({
      reducer: ee.Reducer.percentile([CFG.likePctlLo, CFG.likePctlHi]),
      geometry: aoi, scale: pctScale, crs: fineCrs, maxPixels: maxPixels, tileScale: 8, bestEffort: true
    });
    var pctVals = ee.Dictionary(pct).values();
    var hLo = ee.Number(ee.Algorithms.If(pctVals.length().gt(0), pctVals.get(0), 0));
    var hHi = ee.Number(ee.Algorithms.If(pctVals.length().gt(1), pctVals.get(1), hLo.add(1)));
    var hHiSafe = hLo.add(hHi.subtract(hLo).max(1e-6));
    var pLikeBase = hazardFine.unitScale(hLo, hHiSafe).clamp(0, 1);
    var pLike = sigmoid(pLikeBase.subtract(0.5).multiply(CFG.hazardSharpness * 4.0));
    pLike = clampProb(pLike).rename('p_like');

    // ---- Final threat: SIMPLE vs BAYESIAN ----
    // Simple : final_threat = p_like (percentile-stretched hazard, already in [0,1]).
    //          Bypasses prior + calibration + posterior fusion entirely.
    // Bayesian: posterior = sigmoid( logit(clamped p_prior) + hazardWeight x logit(p_like) ).
    // TUNING: the prior is clamped to [priorClampEps, 1 - priorClampEps] at fusion
    // time, capping its logit pull at roughly +/-2.94 while the forecast
    // likelihood keeps its full +/-6.9 range. History can rank, not veto.
    var finalThreatFine;
    if (IS_SIMPLE) {
      finalThreatFine = pLike.rename('final_threat')
        .reproject({crs: fineCrs, scale: fineScale});
      print('[SIMPLE] final_threat = p_like (no priors, no fusion).');
    } else if (STAGE.computePosterior) {
      var postLogit = logit(clampPriorProb(pPriorForFusion)).add(logit(pLike).multiply(CFG.hazardWeight));
      finalThreatFine = sigmoid(postLogit).rename('final_threat')
        .reproject({crs: fineCrs, scale: fineScale});
      print('[BAYESIAN] final_threat = sigmoid(logit(clamp(p_prior)) + ' + CFG.hazardWeight + ' x logit(p_like)).');
    } else {
      finalThreatFine = ee.Image.constant(0.5).rename('final_threat').clip(aoi);
    }

    // ---- Map layers ----
    var ensoSuffix    = (ensoPhase !== 'all_years') ? ' [ENSO: ' + ensoPhase + ']' : '';
    var horizonSuffix = ' [' + forecastLabel + ']';
    var modelTag      = IS_SIMPLE ? ' [SIMPLE]' : ' [BAYESIAN]';

    // Terrain-shaded RGB + 0.75 opacity (modern hillshade-blended viz).
    // See the terrainShade banner near the top of the file for the rationale.
    // The palette's low-end grey ('888888') renders no-threat pixels as
    // semi-transparent shaded grey across the full AOI (no masking, no
    // transparent holes). Swap terrainShade(...) back to toDisplaySafe(...)
    // and drop the 5th opacity arg to revert to a flat solid-color render.
    Map.addLayer(
      terrainShade(
        toDisplaySafe(finalThreatFine).clip(aoi),
        {min:0, max:1, palette:['888888','b3d9ff','3399ff','0033cc','660066']},
        aoi
      ),
      {},
      'Flood ' + (IS_SIMPLE ? 'hazard' : 'posterior') + ' risk' + modelTag + ensoSuffix + horizonSuffix,
      true,
      0.75
    );

    // Exposure-category layers (population, cropland, urban, oil palm,
    // protected areas, built-up, grid, oil & gas, wind, solar). All OFF
    // by default -- the user toggles the category they want to inspect
    // against the posterior risk surface.
    addExposureCategoryLayers({
      population:     population_count,
      cropland:       croplandBool,
      urban:          urbanBool,
      oilPalm:        oilPalmBool,
      protectedAreas: protectedAreas,
      builtup:        builtupBool,
      electricGrid:   electricGrid,
      oilGasSites:    oilInfrastructure,
      windFarms:      wind_farms,
      solarFarms:     solar_farms
    });
    // v3: where each rain hazard can physically occur. Display only.
    if (V3.showRainHazardType) {
      Map.addLayer(rainHazardType(aoi),
        {min: 1, max: 3, palette: ['2f6f9f', '8a55a8', 'c1651a']},
        'Rain hazard type by terrain (blue riverine, purple flash, orange landslide)',
        false, 0.65);
    }

    // Basin-aggregated risk (HydroATLAS L8). Default OFF. Especially
    // useful for floods since civil-protection geography is often
    // organised by watershed already.
    addBasinAggregatedRiskLayer(
      finalThreatFine,
      aoi,
      'Flood risk',
      ['888888','b3d9ff','3399ff','0033cc','660066']
    );

    // Reference features (roads + major rivers + city centres). Roads
    // default OFF inside the helper; rivers and city dots default on.
    if (s.showReferenceFeatures !== false) {
      addReferenceFeatures(aoi);
    }

    if (vizLayers === 'posterior_plus_hazard' || vizLayers === 'all') {
      Map.addLayer(toDisplaySafe(hazardFine).clip(aoi),
        {min:0, max:1, palette:['001f3f','7fdbff','ffff99','ff4136']},
        'Hazard index' + horizonSuffix, false);
    }
    if (vizLayers === 'posterior_plus_priors' || vizLayers === 'all') {
      Map.addLayer(toDisplaySafe(pLike).clip(aoi),
        {min:0, max:1, palette:['ffffff','ffccaa','ff0000']}, 'p_like (forecast hazard)' + horizonSuffix, false);
      Map.addLayer(toDisplaySafe(pPriorForFusion).clip(aoi),
        {min:0, max:1, palette:['ffffff','cfe8ff','2b6cb0']}, 'p_prior (for fusion)', false);
      Map.addLayer(toDisplaySafe(pFloodDens).clip(aoi),
        {min:0, max:1, palette:['ffffff','e6ffe6','1a9850']}, 'p_flood_density', false);
      if (STAGE.computeEmbeddingPriors) {
        Map.addLayer(toDisplaySafe(pFloodEmb).clip(aoi),
          {min:0, max:1, palette:['ffffff','e6f0ff','4575b4']}, 'p_flood_emb', false);
        Map.addLayer(toDisplaySafe(pAllEmb).clip(aoi),
          {min:0, max:1, palette:['ffffff','f7e6ff','8e44ad']}, 'p_all_hazard_emb', false);
      }
    }
    if (STAGE.showComponents) {
      Map.addLayer(accumulatedPrecip.clip(aoi),
        {min: 0, max: 200, palette: ['ffffff','b3d9ff','0066cc','002966']},
        'Accumulated precipitation', false);
      Map.addLayer(deviationImg.clip(aoi),
        {min: -100, max: 200, palette: ['8b0000','ffffff','002966']},
        'Per-basin precip deviation (%)', false);
      Map.addLayer(smSurface.clip(aoi),
        {min: 0, max: 0.5, palette:['cc6600','ffffff','0066cc']},
        'SMAP soil moisture', false);
    }

    // ============================================================
    // =========== EXPOSURE PANEL (single-pass) ===================
    // ============================================================
    // Same large-country fix as the wildfire runner: one multi-band stack,
    // one reduceRegion, one evaluate for raster exposures; one evaluate for
    // point exposures. Replaces ~22 separate interactive requests.
    if (STAGE.buildDamageUI) {
      var expoScale = CFG.exposureScale;

      var pExpo = finalThreatFine.unmask(0).rename('p')
        .reproject({crs: fineCrs, scale: expoScale});

      // Mass-preserving population aggregation (keeps the "Population: N/A" fix).
      var popExpo = population_count.unmask(0)
        .reduceResolution({reducer: ee.Reducer.mean(), maxPixels: 65535})
        .reproject({crs: fineCrs, scale: expoScale})
        .multiply(ee.Image.pixelArea().reproject({crs: fineCrs, scale: expoScale})).divide(10000).rename('pop');

      function fracExpo(boolImg, nativeScale, name) {
        return boolImg.unmask(0)
          .setDefaultProjection(ee.Projection(fineCrs).atScale(nativeScale))
          .reduceResolution({reducer: ee.Reducer.mean(), bestEffort: true})
          .reproject({crs: fineCrs, scale: expoScale}).rename(name);
      }
      // 1-px width-painted line coverage (no per-feature buffering; see
      // wildfire runner note on the USA/Brazil/China memory failure).
      var linePaintScale = Math.min(expoScale, 2000);
      function lineFracExpo(lineFC, name) {
        var raster = ee.Image().byte()
          .paint(ee.FeatureCollection(lineFC).filterBounds(aoi), 1, 1)
          .unmask(0).clip(aoi);
        return raster
          .setDefaultProjection(ee.Projection(fineCrs).atScale(linePaintScale))
          .reduceResolution({reducer: ee.Reducer.mean(), bestEffort: true})
          .reproject({crs: fineCrs, scale: expoScale}).rename(name);
      }
      // Rasterized point counts (replaces sampleRegions over millions of
      // OGIM wells, which exceeded the memory limit).
      function pointCountExpo(fc, name) {
        return ee.FeatureCollection(fc).filterBounds(aoi)
          .map(function(f){ return f.set('one', 1); })
          .reduceToImage(['one'], ee.Reducer.sum())
          .unmask(0)
          .reproject({crs: fineCrs, scale: expoScale}).rename(name);
      }

      var areaExpo = ee.Image.pixelArea().reproject({crs: fineCrs, scale: expoScale});

      var frCrop  = fracExpo(croplandBool,  CFG.croplandScale,      'crop');
      var frUrb   = fracExpo(urbanBool,     CFG.urbanScale,         'urb');
      var frPalm  = fracExpo(oilPalmBool,   CFG.oilPalmScale,       'palm');
      var frPA    = fracExpo(protectedBool, CFG.protectedAreaScale, 'pa');
      var frBuilt = fracExpo(builtupBool,   CFG.builtupScale,       'built');
      var frGrid  = lineFracExpo(electricGrid, 'grid');
      var frRoad  = lineFracExpo(roads,        'road');
      var ptOil   = pointCountExpo(oilInfrastructure, 'oil');
      var ptWind  = pointCountExpo(wind_farms,  'wind');
      var ptSolar = pointCountExpo(solar_farms, 'solar');

      var expoStack = ee.Image.cat([
        popExpo.multiply(pExpo).rename('pop_exp'),                       popExpo.rename('pop_tot'),
        frCrop .multiply(pExpo).multiply(areaExpo).rename('crop_exp'),   frCrop .multiply(areaExpo).rename('crop_tot'),
        frUrb  .multiply(pExpo).multiply(areaExpo).rename('urb_exp'),    frUrb  .multiply(areaExpo).rename('urb_tot'),
        frPalm .multiply(pExpo).multiply(areaExpo).rename('palm_exp'),   frPalm .multiply(areaExpo).rename('palm_tot'),
        frPA   .multiply(pExpo).multiply(areaExpo).rename('pa_exp'),     frPA   .multiply(areaExpo).rename('pa_tot'),
        frBuilt.multiply(pExpo).multiply(areaExpo).rename('built_exp'),  frBuilt.multiply(areaExpo).rename('built_tot'),
        frGrid .multiply(pExpo).multiply(areaExpo).rename('grid_exp'),   frGrid .multiply(areaExpo).rename('grid_tot'),
        frRoad .multiply(pExpo).multiply(areaExpo).rename('road_exp'),   frRoad .multiply(areaExpo).rename('road_tot'),
        ptOil  .multiply(pExpo).rename('oil_exp'),                       ptOil  .rename('oil_tot'),
        ptWind .multiply(pExpo).rename('wind_exp'),                      ptWind .rename('wind_tot'),
        ptSolar.multiply(pExpo).rename('solar_exp'),                     ptSolar.rename('solar_tot')
      ]).toFloat();

      var expoSums = expoStack.reduceRegion({
        reducer: ee.Reducer.sum(), geometry: aoi,
        scale: expoScale, crs: fineCrs,
        maxPixels: maxPixels, tileScale: 16, bestEffort: true
      });

      var expoUI = makeCollapsiblePanel(
        (IS_SIMPLE ? 'Hazard-weighted' : 'Posterior-weighted') + ' expected exposure — ' +
        (IS_SIMPLE ? 'Simple' : 'Bayesian') + ' flood model',
        'Forecast: ' + forecastLabel +
        ' | model=' + modelClass +
        ' | fineScale=' + fineScale + ' | exposureScale=' + expoScale +
        ' | profile=' + COUNTRY_SIZE_PROFILE +
        ' | ENSO: ' + (ensoPhase !== 'all_years' ? ensoPhase + ' (' + ensoLabel + ')' : 'all years') +
        (IS_SIMPLE ? '' : ' | prior_balance=' + PRIOR_BALANCE_MODE) +
        ' | v4 | pop=GHS-POP2025 | SMAP=008 | tree crops=' + V3.treeCropSource + ' | built-up=GHSL>=3',
        700);
      var panel = expoUI.panel, panelBody = expoUI.body;

      var gateLabel = ui.Label('Forecast rain check: computing...', {fontSize: '12px', margin: '2px 8px 6px 8px'});
      panelBody.add(gateLabel);
      ee.Dictionary(fpStats).set('bp', bpMean).evaluate(function(g, err) {
        if (err || !g) { gateLabel.setValue('Forecast rain check failed: ' + err); return; }
        var mx = g.precipitation_max, mn = g.precipitation_mean, bp = g.bp;
        var txt = 'Forecast rain in the window: AOI mean ' + (mn === null ? 'n/a' : mn.toFixed(1)) +
          ' mm, wettest cell ' + (mx === null ? 'n/a' : mx.toFixed(1)) + ' mm; climatological mean ' +
          (bp === null ? 'n/a' : bp.toFixed(1)) + ' mm.';
        if (mx !== null && mx < V4_GATE_MM) {
          gateLabel.setValue('NO FORECAST RAIN THREAT (no cell reaches ' + V4_GATE_MM + ' mm). ' + txt +
            ' The map and the percentages below are relative susceptibility only.');
          gateLabel.style().set({color: '#b00020', fontWeight: 'bold'});
        } else {
          gateLabel.setValue(txt);
        }
        print('[v4 gate] ' + gateLabel.getValue());
      });

      var head = ui.Panel({layout: ui.Panel.Layout.flow('horizontal')});
      head.add(makeHeaderCell('Variable', 260));
      head.add(makeHeaderCell('% of total  ·  expected (absolute)', 360));
      panelBody.add(head);

      function addRow(label){
        var row = ui.Panel({layout: ui.Panel.Layout.flow('horizontal')});
        row.add(makeRowLabel(label));
        var cell = makeCell('Computing...');
        row.add(cell); panelBody.add(row);
        return cell;
      }
      var cPop   = addRow('Population (expected exposed)');
      var cCrop  = addRow('Cropland area (expected exposed)');
      var cUrb   = addRow('Urban area (expected exposed)');
      var cPalm  = addRow(treeCropRowLabel());
      var cPA    = addRow('Protected areas (expected exposed)');
      var cBuilt = addRow('Built-up footprint (expected exposed)');
      var cGrid  = addRow('Electric grid length (expected exposed)');
      var cRoad  = addRow('Roads length (expected exposed)');
      var cOil   = addRow('Oil & gas sites (expected exposed)');
      var cWind  = addRow('Wind farms (expected exposed)');
      var cSolar = addRow('Solar farms (expected exposed)');

      // v3: the run as a one-row CSV, same purpose as in the wildfire runner.
      Export.table.toDrive({
        collection: ee.FeatureCollection([ee.Feature(null, ee.Dictionary(expoSums)
          .set('hazard', 'flood')
          .set('fp_mean_mm', fpStats.get('precipitation_mean')).set('fp_max_mm', fpStats.get('precipitation_max'))
          .set('baseline_mean_mm', bpMean)
          .set('config', 'v4 | Forecast: ' + forecastLabel +
               ' | model=' + modelClass +
               ' | fineScale=' + fineScale + ' | exposureScale=' + expoScale +
               ' | profile=' + COUNTRY_SIZE_PROFILE +
               ' | ENSO: ' + ensoPhase +
               (IS_SIMPLE ? '' : ' | prior_balance=' + PRIOR_BALANCE_MODE) +
               ' | tree crops=' + V3.treeCropSource + ' | built-up=GHSL>=3')
          .set('run_utc', new Date().toISOString()))]),
        description: 'ews_v4_flood_run_' + Date.now(),
        fileNamePrefix: 'ews_v4_flood_run_' + Date.now(),
        fileFormat: 'CSV'
      });
      // ONE evaluate fills the whole panel (raster + line + point rows).
      expoSums.evaluate(function(d, err){
        var allCells = [cPop,cCrop,cUrb,cPalm,cPA,cBuilt,cGrid,cRoad,cOil,cWind,cSolar];
        if (err || !d) {
          allCells.forEach(function(c){ c.setValue('Error: ' + err); });
          return;
        }
        var m2ha = 1e4;
        var lineDiv = linePaintScale * 1000;   // 1-px paint: m2 -> km of line
        setCell(cPop,   d.pop_exp,              d.pop_tot,              fmtPpl);
        setCell(cCrop,  d.crop_exp  / m2ha,     d.crop_tot  / m2ha,     fmtHa);
        setCell(cUrb,   d.urb_exp   / m2ha,     d.urb_tot   / m2ha,     fmtHa);
        setCell(cPalm,  d.palm_exp  / m2ha,     d.palm_tot  / m2ha,     fmtHa);
        setCell(cPA,    d.pa_exp    / m2ha,     d.pa_tot    / m2ha,     fmtHa);
        setCell(cBuilt, d.built_exp / m2ha,     d.built_tot / m2ha,     fmtHa);
        setCell(cGrid,  d.grid_exp  / lineDiv,  d.grid_tot  / lineDiv,  fmtKm);
        setCell(cRoad,  d.road_exp  / lineDiv,  d.road_tot  / lineDiv,  fmtKm);
        setCell(cOil,   d.oil_exp,              d.oil_tot,              fmtCount);
        setCell(cWind,  d.wind_exp,             d.wind_tot,             fmtCount);
        setCell(cSolar, d.solar_exp,            d.solar_tot,            fmtCount);
      });

      Map.add(panel);
    }

    // ============================================================
    // ======================== EXPORTS ===========================
    // ============================================================
    if (STAGE.exportOutputs) {
      var ensoTag    = (ensoPhase !== 'all_years') ? '_ENSO_' + ensoPhase : '';
      var horizonTag = '_' + s.forecastHorizon.toUpperCase();
      var scenarioTag = (s.forecastHorizon === 'long_term') ? '_' + s.cmip6Scenario + '_' + s.cmip6Year : '';
      var modelTagExport = IS_SIMPLE ? '_SIMPLE' : '_BAYESIAN';
      var regionTag = (s.adminRegion && s.adminRegion !== ALL_REGIONS_LABEL)
        ? '_' + s.adminRegion.replace(/\s+/g,'_') : '';
      Export.image.toDrive({
        image: finalThreatFine.clip(aoi),
        description: 'FloodRisk_' + s.countryName.replace(/\s+/g,'_') + regionTag + modelTagExport + ensoTag + horizonTag + scenarioTag,
        scale: fineScale,
        region: aoi,
        maxPixels: maxPixels
      });
    } else {
      print('Exports disabled.');
    }
  });
}
