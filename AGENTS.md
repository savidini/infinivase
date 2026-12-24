# Working on infinivase

A static web app: plain JavaScript modules, [three.js](https://threejs.org) for the 3D view, Vite to build. No framework, no server, no accounts. The README is for visitors and stays free of technical detail. That belongs here.

## Run

Needs Node 22.

```sh
npm ci
npm run dev      # local site that reloads on changes
npm test         # geometry, files and design codes
npm run build    # writes the site to dist/
npm run preview  # serves dist/
```

## Deploy

The site lives at https://savidini.de/infinivase/, served by GitHub Pages under the domain of the `savidini.github.io` repository. This repository needs no CNAME file.

`.github/workflows/deploy.yml` tests, builds and publishes on every commit to `main`, which includes merged pull requests. It does not run for open pull requests or on a schedule. Keep it that way. Pages must have "GitHub Actions" as its source in the repository settings.

All paths in the build are relative, so the site works at any address. If the address changes, update `VITE_SITE` in `.env`, which is only used for link previews.

The legal notice (`legal.html`) needs a name and postal address. They live only in the repository secret `LEGAL_NOTICE`, one line each, and are filled in while building. Never commit them: this repository is public and its history is permanent. Without the secret, the page and its link are left out.

## Files

| File | Job |
| --- | --- |
| `src/params.js` | Settings, ranges, shape presets, random vases |
| `src/geometry.js` | Outline, irregularity, waves, 45° limit, inner wall, mesh |
| `src/noise.js` | Seeded random numbers and noise |
| `src/files.js` | STL and 3MF writers |
| `src/code.js` | Design codes: every setting as one line of text |
| `src/filament.js` | Filament types, ready-made colours, finishes |
| `src/viewer.js` | 3D view, lighting and the filament and layer shader |
| `src/outline.js` | Outline editor |
| `src/main.js` | Page: controls, history, saved designs, downloads |
| `legal.html` | Legal notice, without the address |
| `public/` | Icons and the link preview picture, copied as they are |
| `docs/` | Pictures for the README |

`geometry.js`, `params.js`, `code.js`, `files.js`, `filament.js` and `noise.js` never touch the page, so they can be tested in Node.

## Rules that must hold

- **No overhang above 45°.** The outer wall is a grid of radii, one column per angle. `ease()` limits how far a column may move per millimetre of height, and sway counts against the same limit. Every wall triangle has an edge along a column, so no triangle passes the limit. Anything that changes radii after the last `ease()` can break this.
- **Closed meshes.** Both the hollow and the solid mesh use every edge exactly twice.
- **Walls are never thinner than asked**, measured in every direction.
- **Old design codes keep working.** Add new settings at the end of `ORDER` in `src/code.js`, and never reorder it or the keys of `PATTERNS`, `KINDS` and `FINISHES`. Changing the maths in `geometry.js` changes how existing codes look, so avoid it without a good reason.
- **Private by design.** No trackers, cookies or outside requests. Fonts are bundled. Designs stay in local storage.

The tests cover the first four. Run them after any change to `src/`.

## Preview details

- **Gradient filament** changes along its length, so bands are placed by how much filament each layer uses. They get narrower where the vase is wide.
- **Dual and triple filament** has its colours side by side and does not turn in the nozzle. The colour depends on which way each piece of wall faces.
- **Print layers** are drawn at the real layer height. Where single layers are too fine for the screen, only slight differences between them stay visible.

These settings change the preview only, never the files.
