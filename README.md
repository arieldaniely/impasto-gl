<div align="center">

![ImpastoGL](assets/social-preview.png)

# ImpastoGL

**Real-time 3D oil painting engine for WebGL.**
Turn any video, image or live canvas into a mouse-reactive impasto painting, at 60fps, with zero dependencies.

[**Live Demo & Studio**](https://arieldaniely.github.io/impasto-gl/) · [Quick Start](#quick-start) · [API](#api) · [How it works](#how-it-works)

![license](https://img.shields.io/badge/license-MIT-f4b860) ![deps](https://img.shields.io/badge/dependencies-0-72a8ff) ![webgl](https://img.shields.io/badge/WebGL-1.0-990000)

</div>

## Why

Most "oil paint" filters look like a photo with a filter on top. ImpastoGL paints the frame instead:

- **Strokes follow the image**: a GPU structure tensor finds the contour direction at every point.
- **Curved, layered brushstrokes**: about 5,700 strokes, from broad to fine, drawn in painter order.
- **Real paint relief**: a procedural height and normal-map brush atlas gives bristle grooves, thick edges and oil sheen.
- **Smart mouse physics**: strokes and image bend together, so there is no "shower-door" effect. Optional terrain maps make grass bend, foliage sway and trunks stay planted.
- **Fast**: single-draw-call strokes plus adaptive quality for older GPUs.

## Quick start

```html
<canvas id="painting"></canvas>
<img id="photo" src="landscape.jpg" hidden />

<script src="https://arieldaniely.github.io/impasto-gl/dist/impasto-gl.umd.js"></script>
<script>
  ImpastoGL.create({
    canvas: document.getElementById('painting'),
    source: document.getElementById('photo'),
    preset: 'impasto', // 'impasto' | 'palette-knife' | 'impressionist' | 'fine-oil'
  });
</script>
```

ES modules / npm:

```js
import ImpastoGL from 'impasto-gl';
const painter = ImpastoGL.create({ canvas, source: video, poster: 'poster.webp' });
painter.setOptions({ relief: 1.5, brushScale: 1.2 });
```

## API

| Option | Default | Description |
|---|---|---|
| `canvas` | required | Target canvas |
| `source` | – | `<video>`, `<img>` or `<canvas>` |
| `preset` | `impasto` | `impasto`, `palette-knife`, `impressionist`, `fine-oil` |
| `terrainMap` | – | RGB map: red grass, green foliage, blue ridges, white pinned, black sky |
| `brushScale` / `relief` / `specular` | 1 / 1.15 / 0.24 | Stroke size, 3D thickness, oil sheen |
| `flowStrength` / `curvature` | 1 / 1 | Contour alignment, stroke bending |
| `vibrancy` / `canvasWeave` | 1.14 / 1 | Color richness, linen texture |
| `mouseStrength` | 1 | Pointer distortion |
| `liveCanvas` | false | Re-read a canvas source every frame |
| `adaptiveQuality` | true | Auto-reduce fine strokes on slow GPUs |

Methods: `setOptions`, `setSource`, `setTerrainMap`, `play`, `pause`, `resize`, `getStats`, `destroy`. Types are in `dist/impasto-gl.d.ts`.

## How it works

1. Pointer-aware warp of the frame (and of the stroke anchors).
2. Color-aware structure tensor, smoothed by a separable Gaussian into an edge tangent flow.
3. Underpainting along the flow.
4. Three layers of curved ribbon strokes with 3-point pigment sampling and normal-mapped lighting.
5. Linen canvas finish.

## Develop

```
npm run build   # writes dist/impasto-gl.esm.js and dist/impasto-gl.umd.js
```

Serve the folder statically and open `index.html`.

## License

MIT © Ariel Daniely
