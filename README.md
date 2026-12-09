<p align="center"><img src="assets/banner.svg" alt="Capybara EWS: multi-hazard early warning in Google Earth Engine, reported under JANUS" width="100%"></p>

<p align="center">
<img src="https://img.shields.io/badge/status-production%20%C2%B7%20v4%20(30%20Nov%202026)-C1440E?style=flat-square" alt="status: production, v4 (30 Nov 2026)">
<img src="https://img.shields.io/badge/platform-Google%20Earth%20Engine-C1440E?style=flat-square" alt="platform: Google Earth Engine">
<img src="https://img.shields.io/badge/language-JavaScript-C1440E?style=flat-square" alt="language: JavaScript">
<a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-C1440E?style=flat-square" alt="license: MIT"></a>
<a href="https://doi.org/10.21203/rs.3.rs-7580516/v1"><img src="https://img.shields.io/badge/JANUS%20preprint-10.21203%2Frs.3.rs--7580516%2Fv1-C1440E?style=flat-square" alt="JANUS preprint 10.21203/rs.3.rs-7580516/v1"></a>
</p>

Capybara EWS maps wildfire and flood risk for any area of interest, from a municipality to a country, as self-contained JavaScript that runs in the Google Earth Engine Code Editor: no install, no build step, no private assets. Each run gives a risk surface and an exposure panel (population, cropland, urban area, roads, power lines, protected areas), and is written up as a public situation report. The model is half of the project; the other half is the discipline around its numbers: every published figure traces to a run and its full configuration, and every report ends with tests that could refute it, scored in public when the evidence arrives, including when they fail.

That discipline is the [JANUS](https://github.com/alejandrofeged/Janus) framework applied to operational forecasting. Published reports: [capybaracenter.blogspot.com](https://capybaracenter.blogspot.com/).

## Highlights

<table>
<tr>
<td align="center" width="25%"><h3>299</h3><sub>fire-brigade ground-truth fires (Bogotá Cerros Orientales, 2009 to 2025) behind the wildfire method</sub></td>
<td align="center" width="25%"><h3>+0.829 / -0.002</h3><sub>rank correlation with the validated heterogeneity raster: explicit estimator vs the in-model shortcut</sub></td>
<td align="center" width="25%"><h3>1.89 → 1.04</h3><sub>oil-palm fire-to-flood exposure ratio once ENSO phases were matched; the claim was retracted the next day</sub></td>
<td align="center" width="25%"><h3>9 of 14</h3><sub>Tijuana flood places within 150 m of a populated channel, against a 40% baseline (p = 0.06)</sub></td>
</tr>
</table>

- **Wildfire.** Priority is receptivity × size potential × ignition. Receptivity is a Liebig minimum, so the weakest necessary condition governs. The method was validated against 299 fire-brigade fires (manuscript in preparation).
- **Flood.** Forecast rain (WeatherNext 3 or GFS) against an ENSO-conditioned CHIRPS baseline, with soil moisture, terrain and drainage. Version 4 fixed four defects found in an audit of a Jalisco run.
- **Numbers travel with their configuration.** No figure is quoted without its configuration string, and every report's tests are scored in public, including the ones that fail or turn out to be too easy.
- **The main limitation is stated up front.** Without a precomputed heterogeneity asset, the wildfire map is not for choosing intervention sites.

## How it fits together

```text
WILDFIRE                                     FLOOD
receptivity                                  forecast rain (WeatherNext 3 or GFS)
  Liebig minimum of fuel presence,             against a CHIRPS baseline
  fuel load, dryness, fire weather             conditioned on ENSO phase
x size potential                             + soil moisture (SMAP L4)
  homogeneity of AlphaEarth embeddings       + terrain and drainage
x ignition
  FIRMS three-year kernel density
        |                                            |
        +----------------------+---------------------+
                               |
               risk surface + exposure panel
        (priority-weighted expected values by asset class)
                               |
        situation report: configuration string on every figure,
        binding falsifiable tests scored when the evidence arrives,
        corrections at the top of the next report
```

## What is here

| Path | Contents |
|---|---|
| `gee/integrated-multihazard-model-v4.js` | The production model: wildfire and flood runners, control panel, exposure panel, map layers. Paste and run. The header records the v4 audit fixes and what v4 does not fix. |
| `gee/h-precompute-export.js` | Batch export of the validated (explicit) vegetation-heterogeneity layer as an Earth Engine asset, read by the model through `V3.hAsset`. See Status and limitations. |
| `gee/bogota-moisture-monitor-v3.js` | Weekly soil-moisture monitor for the Bogotá Cerros Orientales on WeatherNext 3. Four Drive exports: observed weekly NDWI, soil moisture and rain since 2015; a daily forecast with p10, mean and p90 rain, vapour pressure deficit and wind; 1991 to 2020 weekly rain normals; and a heterogeneity-by-forecast sample for a phase diagram. |
| `LICENSE` | MIT. |

## Quick start

### Run a model

1. Open the [Earth Engine Code Editor](https://code.earthengine.google.com/).
2. Paste the whole of `gee/integrated-multihazard-model-v4.js` into a new script and click **Run**.
3. Use the control panel (top right): hazard, area of interest (a country, optionally one state or department), forecast horizon, ENSO phase. The script picks the size profile and processing scale from the area.
4. The WeatherNext 2 and WeatherNext 3 horizons need access through Google's WeatherNext Data Request form. GFS, CFSv2 and CMIP6 do not.

### Precompute heterogeneity (needed before a wildfire map is used to choose sites)

1. Open `gee/h-precompute-export.js`. Set the area (`name`, `country`, `admin1` or `bbox`), `embYear`, and `assetRoot` to your own Earth Engine project (the default points to the author's).
2. Set `hetScale` to the value the model prints for that area ("Embedding heterogeneity grid: N m"): 100 m under 20,000 km², 250 m under 100,000, 500 m under 500,000, 1000 m under 2,000,000, 2000 m above.
3. Run, then start the task in the Tasks tab.
4. Paste the printed asset id into `V3.hAsset` in the model and run the model on the same area.

## How it works

**Wildfire.** Priority is the product of three terms: receptivity, size potential and ignition. Receptivity is a Liebig minimum over necessary conditions (fuel presence, fuel load, dryness, fire weather), so the weakest condition governs and conditions do not compensate for each other. Size potential comes from the homogeneity of vegetation in Google's AlphaEarth satellite embeddings: homogeneous fuel carries large fires, a diverse mosaic buffers them. Ignition is a three-year FIRMS kernel density. The method was validated against 299 fire-brigade ground-truth fires in the Bogotá Cerros Orientales, 2009 to 2025 (manuscript in preparation).

**Flood.** A hazard index combining forecast rain (WeatherNext 3 ensemble statistics or GFS) against a CHIRPS baseline conditioned on ENSO phase, soil moisture (SMAP L4), terrain and drainage, weighted by exposure.

**Exposure.** Reported as priority-weighted expected values by asset class, in the same format for both hazards, so runs can be compared over time on the same area.

**Forecast horizons.** Short term: GFS (up to three weeks), WeatherNext 3 (0.1 degree ensemble, 1 to 15 days, ensemble mean or adverse percentile) or WeatherNext 2 (ML ensemble, 1 to 15 days). Medium term: CFSv2 seasonal analog (1 to 9 month window). Long term: CMIP6 scenario projection (SSP, model and target year). ENSO phase: `all_years` (default), `el_nino`, `la_nina` or `neutral`.

## Rules for quoting a number

A figure from this model is never quoted without its configuration string: hazard, forecast source and horizon, ensemble statistic, ENSO phase, structure weight, heterogeneity scale, exposure scale, size profile and rain suppression. Two runs that differ in any of these are different measurements.

Three settings move the numbers more than any bug:

- **The ENSO selector conditions the baseline, not the forecast.** A dry baseline suppresses fire risk and amplifies flood risk, so no single phase setting is right for both hazards.
- **The "adverse" WeatherNext percentile is not a physical realisation.** It is per-variable pessimistic percentiles: a conservative bracket, never "the forecast".
- **Exposure percentages do not compare across dissimilar geographies.** Same-area comparisons are valid; cross-region league tables are not.

## Status and limitations

Stated here because they change what the maps can be used for.

- **Vegetation heterogeneity in the wildfire runner.** Computing the validated estimator inline exceeds Earth Engine's interactive memory over large areas, and the fast pyramid shortcut does not reproduce it: against the validated raster it scores a rank correlation of -0.002, where the explicit estimator scores +0.829. The model's default (`V3.hAsset: null`, `hMethod: 'pyramid'`) runs, but it is this known defect. Until the explicit layer is precomputed with `h-precompute-export.js` and set in `V3.hAsset` for the same area and scale, **the wildfire map should not be used to choose intervention sites**. Aggregate exposure figures survive as orders of magnitude.
- **The precompute script is untested at scale.** Its header says it has been syntax-checked but not yet run. A whole country may take hours or fail.
- **The risk surface is relative.** It is percentile-stretched inside the area of interest, so it fills 0 to 1 in a dry week too. For that reason the flood panel also prints an absolute forecast-rain check.
- **The medium-range term in the wildfire runner is a 1990 to 2019 CFSv2 climatology**, not a forecast. The flood runner conditions on the current year correctly.
- **Data latency.** ERA5-Land runs about two weeks behind and revises preliminary values by up to 0.65 standard deviations with no directional bias; CHIRPS about three weeks. Ranking claims are made only on weeks with two matching exports.
- **Version 4 (30 November 2026)** fixed four flood-runner defects found in an audit of a Jalisco run: the hazard index was evaluated on the coarse forecast grid, the CHIRPS baseline was summed rather than averaged over ENSO years, the SMAP product had been discontinued, and population came from the year-2000 layer. The audit and the fixes are recorded in the code header.
- **Not fixed in v4** (from the same header): the heterogeneity estimator unless `V3.hAsset` is set; the CFSv2 wildfire climatology; stale land cover, forest loss, night lights and flood-event archive; and whether the wildfire runner inherits the WeatherNext 3 grid the way the flood runner did (not audited). The header's references to `DEV/` and `handoff/` point to working files that are not published here.
- **Moisture monitor.** Its fourth export computes heterogeneity with the same block estimator the production model uses, so the caution above applies to it too. Its own header also warns against correlating heterogeneity with forecast weather: the embedding is a static annual signature and the forecast is next week, so only the joint distribution is meaningful, and it is descriptive.

## JANUS in operation: how a situation report is held to account

[JANUS](https://github.com/alejandrofeged/Janus) ([preprint](https://doi.org/10.21203/rs.3.rs-7580516/v1)) was built as an enforceable contract for LLM-assisted qualitative analysis: two ledgers, one for evidence and one for claims, with the rule "no claim without a trace"; quality gates (privacy, coding, traceability, adversarial review, references, disclosure) that must all pass before anything is exported; and disclosure of AI use. The same contract governs these reports, with model runs in place of coded interview segments.

**Claim-evidence contracts.** Every figure traces to a model run (with its configuration string) or to a named source. Model numbers and media numbers are never blended into one sentence without saying which is which.

**Triangulation.** What the model implies is checked against independent reporting, with inline source attribution.

**Binding falsifiable tests.** Every report ends with tests that could refute it. They are scored when the evidence arrives, including when they fail.

**Corrections at the top.** The next report opens with what was wrong and what survives.

**AI-use disclosure.** Stated in every report.

### What this looks like when it costs something

- **A revised reading.** A preliminary ERA5 moisture value was revised by 0.65 standard deviations and invalidated four published claims, including a Super Niño comparison. The next report led with a correction table listing all four, and a standing rule followed: rankings only on weeks with two consecutive matching exports.
- **A retraction.** "Oil palm is the only land use where fire exposure exceeds flood exposure" was published as the most interesting figure of a report. With ENSO phases matched the ratio went from 1.89 to 1.04. It was retracted the next day and replaced with the claim that survived.
- **A half-refuted prediction.** "Exposure should rise in both hazards under El Niño" was committed publicly, then scored: 8 of 8 for flood, 4 of 8 for fire, and the stated mechanism for fire was wrong. Both were reported.
- **A test that was too easy.** The Tijuana report of 29 November 2026 put the alert on 1 and 2 December, named the cañadas and arroyos as the danger and listed colonias at landslide risk. The storm arrived the night of 30 November, the one death came from a current in a storm drain, and three of the named colonias appeared on Protección Civil's incident list. One binding test, "at least 2 of 3 reported flood places within 300 m of a populated channel", passed 10 of 14. But 70 per cent of the urban population lives within 300 m of such a channel, so the test could hardly have failed. Tightened to 150 m it scores 9 of 14 against a 40 per cent baseline (binomial p = 0.06). The pass was reported together with the reason it should not count for much.

The pattern is the point: a forecast that cannot be scored is not a forecast, and a test that cannot fail is not a test.

## Lineage

Earlier versions of the wildfire and flood runners, kept for provenance, are not included here. The topological analysis of fuel connectivity that sits downstream of this model is in [Capybara](https://github.com/alejandrofeged/Capybara).

## Citation

If you use the model or the reporting protocol, please cite:

- Feged-Rivadeneira, A. (2025). The JANUS Framework: Leveraging Large Language Models for Qualitative Analysis and Manuscript Writing. Research Square preprint. https://doi.org/10.21203/rs.3.rs-7580516/v1

The wildfire validation manuscript is in preparation.

## License

Code under the MIT License (see [`LICENSE`](LICENSE)). Reports published on the blog are CC BY 4.0.

Contact: Alejandro Feged-Rivadeneira, alejandrofeged@gmail.com
