# Parameters

| Control | Default | Meaning |
|---|---|---|
| Start / End date | 2025-01-01 / 2025-12-31 | Image acquisition window (YYYY-MM-DD) |
| Max scene cloud cover | 20 % | Scene-level `CLOUD_COVER` filter (pixel-level masking is applied as well) |
| Composite method | median | `median` is robust to residual clouds; `mean` smooths more |
| Water index | MNDWI | Index used for the water class (`MNDWI` or `NDWI`) |
| Water threshold | 0.0 | Water if index > value |
| Built-up: NDBI > | 0.0 | Built-up requires NDBI above this value |
| Built-up: NDVI < | 0.2 | ...and NDVI below this value (and not water) |
| Vegetation: NDVI > | 0.3 | Vegetation if NDVI above this (and not water / built-up) |
| Analysis scale | 60 m | Scale for statistics and charts (exports are always 30 m) |

Class codes: 1 = Water, 2 = Built-up, 3 = Vegetation, 4 = Bare / other.
