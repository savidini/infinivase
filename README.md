# infinivase

A web app for designing 3D printable vases. Set the size, draw the outline, make it irregular, add seeded waves, then download a hollow vase or a solid one for vase mode. Everything runs in the browser.

```sh
npm install
npm run dev     # local version
npm test        # checks that vases are closed, within 45° and thick enough
npm run build   # static site in dist/, works on any web host
```

## How it stays printable

The outer wall is a grid of radii, one column per angle. Rows can shift sideways (sway), and that shift counts against the same limit. `ease()` in `src/geometry.js` limits how far each column may lean in or out per millimetre of height. Every wall triangle has an edge along a column, so no triangle passes 45°. The limit is applied again after smoothing. The inner wall is set back by the chosen thickness in every direction, then limited the same way.

## Files

| File | Job |
| --- | --- |
| `src/params.js` | Settings, ranges, shape presets, random vases |
| `src/geometry.js` | Outline, waves, 45° limit, inner wall, mesh |
| `src/noise.js` | Seeded random numbers and noise |
| `src/files.js` | STL and 3MF writers |
| `src/code.js` | Design codes: every setting as one line of text |
| `src/filament.js` | Filament types, ready-made colours, finishes |
| `src/viewer.js`, `src/outline.js`, `src/main.js` | 3D preview, outline editor, page |

The solid file is meant for "Spiral vase" in PrusaSlicer, where the slicer sets the wall. The wall and floor settings apply to the hollow file only.

## Preview

The 3D view uses three.js with a physically based material, a studio lighting setup drawn in code, and a small shader in `src/viewer.js` for what makes prints look like prints:

- **Gradient filament** changes along its length, so bands are placed by how much filament each layer uses. They get narrower where the vase is wide.
- **Dual and triple filament** has its colours side by side and does not turn in the nozzle. The colour is chosen by which way each piece of wall faces.
- **Print layers** are drawn at the real layer height as rounded beads. From further away, where single layers are too fine for the screen, only the slight differences between them stay visible.

Filament and layer settings only change the preview, never the files.

## Design codes and saved designs

A design code starts with `IV1` and ends with a check value, so incomplete codes are refused. New settings go at the end of `ORDER` in `src/code.js`; that keeps old codes working. Changing the maths in `geometry.js` changes what existing codes look like.

Saved designs, the current vase and the light or dark choice live in the browser's local storage. Nothing is sent to a server.
