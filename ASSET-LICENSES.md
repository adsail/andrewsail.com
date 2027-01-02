# Self-hosted collection assets

| Asset | Source | License and notes |
| --- | --- | --- |
| `static/vendor/maplibre-gl-4.7.1/maplibre-gl.js` and `maplibre-gl.css` | MapLibre GL JS 4.7.1, unmodified files from `https://unpkg.com/maplibre-gl@4.7.1/dist/` | BSD-3-Clause. Full license, including bundled components, in `static/vendor/maplibre-gl-4.7.1/LICENSE.txt`. Pinned to 4.7.1 by the directory name. |
| `static/fonts/fraunces-0.woff2` | Fraunces latin subset from Google Fonts | SIL Open Font License 1.1. See `static/fonts/OFL-Fraunces.txt`. |
| `static/fonts/outfit-1.woff2` | Outfit latin subset from Google Fonts | SIL Open Font License 1.1. See `static/fonts/OFL-Outfit.txt`. |
| `static/images/flying-background.webp` | Resized from existing `static/images/boston_2.jpeg`, 1600 px wide | Same rights as the original image already in this repository. No separate license is recorded for the source photo. |
| `static/images/cellar-background.webp` | Resized from existing `static/images/cellar.jpg`, 1600 px wide | Same rights as the original image already in this repository. No separate license is recorded for the source photo. |
| `static/flying/airports/ne-sectional-overview.webp` | Downsampled existing `static/flying/airports/ne-sectional.webp` | Same rights as the existing sectional mosaic (New York, Montreal, and Halifax, July 2026 cycle). Not for navigation. |

The original images remain in the repository. The airport map still loads the full sectional at zoom 8.5 and above, and the homepage still uses `static/images/boston_2.jpeg`.

Base map tiles and their attribution are unchanged and remain external (OpenFreeMap, OpenMapTiles, OpenStreetMap).
