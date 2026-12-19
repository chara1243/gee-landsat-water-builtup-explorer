# Landsat 8/9 Water & Built-up Explorer

An interactive **Google Earth Engine** app that turns open Landsat 8/9 imagery into water, built-up,
vegetation and thermal maps, with statistics, charts and one-click exports.

**Author:** Charan Bhattarai
**License:** MIT  |  **Version:** 1.0.0  |  **Platform:** Google Earth Engine Code Editor (JavaScript)

## Features
- **Open data:** USGS Landsat 8 and 9 Collection 2 Level-2 surface reflectance (`LANDSAT/LC08/C02/T1_L2`, `LANDSAT/LC09/C02/T1_L2`)
- **Cloud, shadow, cirrus and saturation masking** using `QA_PIXEL` and `QA_RADSAT`
- **Six layers:** NDWI, MNDWI, NDBI, NDVI, BUI (NDBI - NDVI) and land surface temperature (deg C)
- **Rule-based land cover:** water, built-up, vegetation, bare/other, with adjustable thresholds
- **Analysis:** area per class (km2), index statistics, mean LST per class, per-scene time series, histogram
- **UI:** parameter panel, layer opacity, legends, click-on-map pixel inspector
- **Exports:** index stack and class map as GeoTIFF to Google Drive (30 m)

## Indices
| Index | Formula (Landsat 8/9 bands) | Highlights |
|---|---|---|
| NDWI | (Green - NIR) / (Green + NIR) | Open water |
| MNDWI | (Green - SWIR1) / (Green + SWIR1) | Water, suppresses built-up noise |
| NDBI | (SWIR1 - NIR) / (SWIR1 + NIR) | Built-up / impervious surfaces |
| NDVI | (NIR - Red) / (NIR + Red) | Vegetation |
| BUI | NDBI - NDVI | Built-up intensity |
| LST | `ST_B10` x 0.00341802 + 149.0, minus 273.15 | Surface temperature (deg C) |

## Quick start
1. Open the [Earth Engine Code Editor](https://code.earthengine.google.com/) (free account required).
2. Draw or import your study area and name the import **`AOI`** (without it, a demo area is used).
3. Create a new script, paste the contents of [`scripts/gee-landsat-water-builtup-explorer.js`](scripts/gee-landsat-water-builtup-explorer.js), and click **Run**.
4. Adjust parameters in the left panel and click **Run analysis**.
5. Use the **Export** buttons, then start the tasks in the **Tasks** tab.

See [`docs/PARAMETERS.md`](docs/PARAMETERS.md) for all controls.

## Tips for large areas
- Raise the **analysis scale** (200 - 500 m) and untick the time-series chart.
- Shorten the date range or lower the cloud limit.
- The time series uses `bestEffort`, so it adapts the scale automatically.

## Limitations
- Thresholds are generic starting values; tune them for your region and season.
- Classification is rule-based, not a trained classifier, and has no accuracy assessment built in.
- LST is derived from Landsat Collection 2 surface temperature and is not atmospherically validated locally.
- Landsat thermal and SWIR bands are 30 m (thermal is resampled from 100 m), so small features are not resolved.

## Citation
If you use this software, please cite:

> Bhattarai, C. (2026). *Landsat 8/9 Water & Built-up Explorer* (Version 1.0.0) [Computer software].
> https://github.com/chara1243/gee-landsat-water-builtup-explorer

GitHub shows a "Cite this repository" button generated from [`CITATION.cff`](CITATION.cff).

## References and acknowledgements
- Gorelick, N. et al. (2017). Google Earth Engine: Planetary-scale geospatial analysis for everyone. *Remote Sensing of Environment*, 202, 18-27.
- McFeeters, S. K. (1996). The use of the Normalized Difference Water Index (NDWI) in the delineation of open water features. *International Journal of Remote Sensing*, 17(7), 1425-1432.
- Xu, H. (2006). Modification of normalised difference water index (NDWI) to enhance open water features in remotely sensed imagery. *International Journal of Remote Sensing*, 27(14), 3025-3033.
- Zha, Y., Gao, J., & Ni, S. (2003). Use of normalized difference built-up index in automatically mapping urban areas from TM imagery. *International Journal of Remote Sensing*, 24(3), 583-594.
- Rouse, J. W. et al. (1974). Monitoring vegetation systems in the Great Plains with ERTS. NASA SP-351.
- Landsat data courtesy of the U.S. Geological Survey, distributed through Google Earth Engine.

## Contributing
Issues and pull requests are welcome. Please describe the AOI, dates and parameters when reporting a bug,
and include the full Console error text.

## License
Released under the [MIT License](LICENSE). Copyright (c) 2026 Charan Bhattarai.
