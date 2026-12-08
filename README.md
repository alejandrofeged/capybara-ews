# Capybara EWS: multi-hazard early warning in Google Earth Engine, reported under JANUS

Wildfire and flood risk for any area of interest, from a municipality to a country, built as self-contained JavaScript that runs inside the Google Earth Engine Code Editor. No install, no build step, no private assets. The output is a risk surface plus an exposure panel (population, cropland, urban area, roads, power lines, protected areas), and it is written up as a public situation report.

The model is half of the project. The other half is the discipline that governs what gets said about it: every published number traces to a run with its full configuration, every report ends with tests that could refute it, and those tests are scored in public when the evidence arrives, including when they fail. That discipline is the [JANUS](https://github.com/alejandrofeged/Janus) framework applied to operational forecasting.

Published reports: [capybaracenter.blogspot.com](https://capybaracenter.blogspot.com/)

---

## What is in this repository

| File | What it does |
|---|---|
| `gee/integrated-multihazard-model-v4.js` | The production model. Wildfire and flood runners, control panel, exposure panel, map layers. Paste and run. |
| `gee/h-precompute-export.js` | Batch export of the validated vegetation-heterogeneity layer as an Earth Engine asset, read by the model through `V3.hAsset`. See *Known limitations*. |
| `gee/bogota-moisture-monitor-v3.js` | Weekly soil-moisture monitor for the Bogotá Cerros Orientales on WeatherNext 3, with p10, p50 and p90 bands propagated into a moisture envelope. |

## Running it

1. Open the [Earth Engine Code Editor](https://code.earthengine.google.com/).
2. Paste the whole of `gee/integrated-multihazard-model-v4.js` into a new script and click **Run**.
3. Use the control panel (top right): hazard, area of interest, forecast horizon, ENSO phase. The script picks the processing scale from the size of the area.

## How the model works

**Wildfire.** Priority is the product of three terms: receptivity, size potential and ignition. Receptivity is a Liebig minimum over necessary conditions (fuel presence, fuel load, dryness, fire weather), so the weakest condition governs and conditions do not compensate for each other. Size potential comes from the homogeneity of vegetation in Google's AlphaEarth satellite embeddings: homogeneous fuel carries large fires, a diverse mosaic buffers them. Ignition is a three-year FIRMS kernel density. The method was validated against 299 fire-brigade ground-truth fires in the Bogotá Cerros Orientales, 2009 to 2025 (manuscript in preparation).

**Flood.** A hazard index combining forecast rain (WeatherNext 3 ensemble statistics or GFS) against a CHIRPS baseline conditioned on ENSO phase, soil moisture (SMAP L4), terrain and drainage, weighted by exposure.

**Exposure.** Reported as priority-weighted expected values by asset class, in the same format for both hazards, so runs can be compared over time on the same area.

## Rules for quoting a number

A figure from this model is never quoted without its configuration string: hazard, forecast source and horizon, ensemble statistic, ENSO phase, structure weight, heterogeneity scale, exposure scale, size profile and rain suppression. Two runs that differ in any of these are different measurements.

Three settings move the numbers more than any bug:

- **The ENSO selector conditions the baseline, not the forecast.** A dry baseline suppresses fire risk and amplifies flood risk, so no single phase setting is right for both hazards.
- **The "adverse" WeatherNext percentile is not a physical realisation.** It is per-variable pessimistic percentiles: a conservative bracket, never "the forecast".
- **Exposure percentages do not compare across dissimilar geographies.** Same-area comparisons are valid; cross-region league tables are not.

## Known limitations

Stated here because they change what the maps can be used for.

- **Vegetation heterogeneity in the wildfire runner.** Computing the validated estimator inline exceeds Earth Engine's interactive memory over large areas, and the fast pyramid shortcut does not reproduce it (rank correlation near zero against the validated raster; the explicit estimator scores +0.83). Until the explicit layer is precomputed with `h-precompute-export.js` and set in `V3.hAsset` for the same area and scale, **the wildfire map should not be used to choose intervention sites**. Aggregate exposure figures survive as orders of magnitude.
- **The medium-range term in the wildfire runner is a 1990 to 2019 CFSv2 climatology**, not a forecast. The flood runner conditions on the current year correctly.
- **Data latency.** ERA5-Land runs about two weeks behind and revises preliminary values by up to 0.65 standard deviations with no directional bias; CHIRPS about three weeks. Ranking claims are made only on weeks with two matching exports.
- Version 4 (30 November 2026) fixed four flood-runner defects found in an audit of a Jalisco run: the hazard index was evaluated on the coarse forecast grid, the CHIRPS baseline was summed rather than averaged over ENSO years, the SMAP product had been discontinued, and population came from the year-2000 layer. The audit and the fixes are recorded in the code header.

---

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

---

## Lineage

Earlier versions of the wildfire and flood runners, kept for provenance, are not included here. The topological analysis of fuel connectivity that sits downstream of this model is in [Capybara](https://github.com/alejandrofeged/Capybara).

## License and citation

Code under the MIT License (see `LICENSE`). Reports published on the blog are CC BY 4.0.

If you use the model or the reporting protocol, please cite:

- Feged-Rivadeneira, A. (2025). The JANUS Framework: Leveraging Large Language Models for Qualitative Analysis and Manuscript Writing. Research Square preprint. https://doi.org/10.21203/rs.3.rs-7580516/v1

Contact: Alejandro Feged-Rivadeneira, alejandrofeged@gmail.com
