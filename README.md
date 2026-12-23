# infinivase

A web app for designing 3D printable vases. Set the size, draw the outline, add seeded waves, then download a hollow vase or a solid one for vase mode. Everything runs in the browser.

```sh
npm install
npm run dev     # local version
npm test        # checks that vases are closed, within 45° and thick enough
npm run build   # static site in dist/, works on any web host
```

## How it stays printable

The outer wall is a grid of radii, one column per angle. `ease()` in `src/geometry.js` limits how far each column may lean in or out per millimetre of height. Every wall triangle has an edge along a column, so no triangle passes 45°. Later smoothing only averages columns, which keeps the limit. The inner wall is set back by the chosen thickness in every direction, then limited the same way.

## Files

| File | Job |
| --- | --- |
| `src/params.js` | Settings, ranges, shape presets, random vases |
| `src/geometry.js` | Outline, waves, 45° limit, inner wall, mesh |
| `src/noise.js` | Seeded random numbers and noise |
| `src/files.js` | STL and 3MF writers |
| `src/viewer.js`, `src/outline.js`, `src/main.js` | 3D preview, outline editor, page |

The solid file is meant for "Spiral vase" in PrusaSlicer, where the slicer sets the wall. The wall and floor settings apply to the hollow file only.
