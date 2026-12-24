import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { KINDS } from './filament.js';

// The vase material. On top of three.js's physically based material it adds:
// - filament colours, worked out per pixel
// - highlights stretched up the wall, as fine horizontal print lines do to silk plastic
// - shade inside folds and down the neck
// - print layers: each one a rounded bead, with slight differences between layers

const VARYINGS = 'varying vec2 vLook; varying vec3 vSpot; varying vec3 vFacing; varying vec3 vUp;';
const FRAGMENT = `
${VARYINGS}
uniform int uKind; uniform vec3 uColours[5]; uniform float uRepeats, uTurn, uLayer;

float hash1(float n) { return fract(sin(n * 91.3458 + 4.137) * 47453.5453); }

// Slight differences between layers, at several scales. Each fades out before it is too fine for the screen.
float unevenness(float q, float fine) {
  float sum = 0.0, group = 1.0, share = 0.8;
  for (int i = 0; i < 4; i++) {
    float at = q / group, k = floor(at), f = fract(at);
    f = f * f * (3.0 - 2.0 * f);
    sum += (mix(hash1(k + group), hash1(k + 1.0 + group), f) - 0.5) * share * (1.0 - smoothstep(0.3, 0.9, fine / group));
    group *= 2.0; share *= 0.75;
  }
  return sum;
}

vec3 filamentColour(float uneven) {
  if (uKind == 0) return uColours[0];
  if (uKind == 1) { // colours follow one another along the filament
    float t = fract(vLook.x * uRepeats) * 5.0;
    int i = int(min(t, 4.0));
    return mix(uColours[i], uColours[i == 4 ? 0 : i + 1], smoothstep(0.15, 0.85, t - float(i)));
  }
  // Colours lie side by side in the strand, and the strand never turns: what shows
  // depends on which way that piece of wall faces.
  float flatness = length(vFacing.xy) / max(length(vFacing), 1e-4);
  float a = atan(vFacing.y, vFacing.x) - uTurn + uneven * 0.07;
  float firm = smoothstep(0.0, 0.3, flatness);
  if (uKind == 2) return mix(uColours[0], uColours[1], smoothstep(-0.42, 0.42, cos(a) * firm));
  vec3 w = exp(5.0 * firm * cos(vec3(a, a - 2.0944, a + 2.0944)));
  return (uColours[0] * w.x + uColours[1] * w.y + uColours[2] * w.z) / (w.x + w.y + w.z);
}
`;

function vaseMaterial() {
  const uniforms = {
    uKind: { value: 0 }, uColours: { value: Array.from({ length: 5 }, () => new THREE.Color()) },
    uRepeats: { value: 1 }, uTurn: { value: 0 }, uLayer: { value: 0 },
  };
  const material = new THREE.MeshPhysicalMaterial({ anisotropy: 0.7 });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = `attribute vec2 look;\n${VARYINGS}\n${shader.vertexShader}`.replace('#include <begin_vertex>', `#include <begin_vertex>
      vLook = look; vSpot = position; vFacing = normal; vUp = normalMatrix * vec3(0.0, 0.0, 1.0);`);
    const after = (chunk, code) => {
      shader.fragmentShader = shader.fragmentShader.replace(`#include <${chunk}>`, `#include <${chunk}>\n${code}`);
    };
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>\n${FRAGMENT}`);
    after('color_fragment', `
      float layerAt = 0.0, layerSize = 1.0, bead = 0.0, uneven = 0.0;
      if (uLayer > 0.0) {
        layerAt = vSpot.z / uLayer; layerSize = fwidth(layerAt);
        float side = 1.0 - smoothstep(0.7, 0.95, abs(normalize(vFacing).z));
        bead = side * (1.0 - smoothstep(0.35, 0.8, layerSize));
        uneven = side * unevenness(layerAt, layerSize);
      }
      float across = fract(layerAt) * 2.0 - 1.0;
      diffuseColor.rgb = filamentColour(uneven) * (1.0 + 0.10 * uneven);
      diffuseColor.rgb *= 1.0 - 0.45 * bead * smoothstep(0.55, 1.0, abs(across));`);
    after('normal_fragment_maps', 'normal = normalize(normal + normalize(vUp) * (bead * across * abs(across) * 0.85 + uneven * 0.24));');
    after('aomap_fragment', `
      reflectedLight.indirectDiffuse *= vLook.y; reflectedLight.indirectSpecular *= vLook.y;
      reflectedLight.directDiffuse *= mix(1.0, vLook.y, 0.5);`);
  };
  return { material, uniforms };
}

const FINISH = {
  silk: { metalness: 0.36, roughness: 0.29, anisotropy: 0.6, envMapIntensity: 1 },
  satin: { metalness: 0, roughness: 0.42, anisotropy: 0.45, envMapIntensity: 0.75 },
  matte: { metalness: 0, roughness: 0.85, anisotropy: 0.1, envMapIntensity: 0.62 },
};

/** A photo studio, drawn once and used for reflections: soft walls and a few bright light panels. */
function studio(renderer) {
  const room = new THREE.Scene();
  const glow = (v) => new THREE.MeshBasicMaterial({ color: new THREE.Color(v, v, v), side: THREE.DoubleSide });
  room.add(new THREE.Mesh(new THREE.SphereGeometry(20, 32, 16), glow(0.5)));
  const panel = (w, h, power, x, y, z) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), glow(power));
    m.position.set(x, y, z); m.lookAt(0, 0, 0); room.add(m);
  };
  panel(3, 14, 13, -11, 4, 6);
  panel(2, 13, 9, 11, 3, 7);
  panel(1.4, 11, 9, 3.5, 4, 13);
  panel(3, 12, 8, 8, 4, -11);
  panel(3, 12, 8, -9, 4, -10);
  panel(12, 12, 3.2, 0, 14, 0);
  panel(26, 26, 0.7, 0, -9, 0);
  const pmrem = new THREE.PMREMGenerator(renderer), map = pmrem.fromScene(room, 0.012).texture;
  pmrem.dispose();
  return map;
}

/** Per vertex: direction up the wall, place along the filament (0..1), and how open it is to light. */
function surfaceData({ positions: pos }, outer, inner) {
  const count = pos.length / 3, tangent = new Float32Array(count * 4), look = new Float32Array(count * 2);
  const { rows, cols, r } = outer;
  const spent = new Float64Array(rows + 1);
  for (let i = 0; i < rows; i++) {
    let round = 0;
    for (let j = 0; j < cols; j++) round += Math.hypot(r[i * cols + j] * ((2 * Math.PI) / cols), r[i * cols + ((j + 1) % cols)] - r[i * cols + j]);
    spent[i + 1] = spent[i] + round;
  }
  const fill = (grid, offset, light) => {
    for (let i = 0; i < grid.rows; i++) {
      const lo = offset + Math.max(0, i - 1) * cols, hi = offset + Math.min(grid.rows - 1, i + 1) * cols;
      const row = Math.min(rows - 1, Math.round((grid.z[i] / outer.z[rows - 1]) * (rows - 1)));
      for (let j = 0; j < cols; j++) {
        const v = offset + i * cols + j, d = [0, 1, 2].map((k) => pos[(hi + j) * 3 + k] - pos[(lo + j) * 3 + k]), l = Math.hypot(...d) || 1;
        tangent.set([d[0] / l, d[1] / l, d[2] / l, 1], v * 4);
        look[v * 2] = spent[row] / spent[rows]; look[v * 2 + 1] = light(i, j);
      }
    }
  };
  const near = Math.round(cols / 50), wide = Math.round(cols / 18);
  fill(outer, 0, (i, j) => {
    const at = (s) => r[i * cols + ((j + s + cols) % cols)], here = at(0);
    const hollow = Math.max(0, (at(near) + at(-near)) / 2 - here) * 2.2 + Math.max(0, (at(wide) + at(-wide)) / 2 - here);
    return 1 - 0.7 * Math.min(1, (5 * hollow) / here);
  });
  fill(inner, rows * cols, (i) => 0.3 + 0.6 * Math.max(0, 1 - (inner.rows - 1 - i) / (0.35 * inner.rows)) ** 1.5);
  for (const v of [count - 2, count - 1]) { tangent.set([1, 0, 0, 1], v * 4); look.set([0, 0.3], v * 2); }
  return { tangent, look };
}

/** 3D preview. Draws only when something changes. */
export function createViewer(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(2, devicePixelRatio));
  renderer.toneMapping = THREE.NeutralToneMapping; // keeps filament colours true
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.VSMShadowMap;
  renderer.shadowMap.autoUpdate = false;

  const scene = new THREE.Scene();

  const key = new THREE.DirectionalLight('#fffaf2', 1.1);
  key.castShadow = true;
  key.shadow.mapSize.set(512, 512);
  key.shadow.radius = 9; key.shadow.blurSamples = 16; key.shadow.bias = -0.002;
  scene.add(key, key.target);

  const { material, uniforms } = vaseMaterial();
  material.envMap = studio(renderer);
  const vase = new THREE.Mesh(new THREE.BufferGeometry(), material);
  vase.rotation.x = -Math.PI / 2; // files are z up, three.js is y up
  vase.castShadow = true; // shade on the vase itself comes from surfaceData, which has no jagged edges
  scene.add(vase);

  // Ground: the cast shadow, and a darker rim where the vase touches down.
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShadowMaterial({ opacity: 0.11 }));
  ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true;
  const paint = Object.assign(document.createElement('canvas'), { width: 128, height: 128 });
  const g = paint.getContext('2d'), fade = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  for (const [at, a] of [[0, 0.6], [0.5, 0.5], [0.68, 0.2], [0.85, 0.05], [1, 0]]) fade.addColorStop(at, `rgba(0,0,0,${a})`);
  g.fillStyle = fade; g.fillRect(0, 0, 128, 128);
  const contact = new THREE.Mesh(new THREE.PlaneGeometry(1, 1),
    new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(paint), transparent: true, depthWrite: false }));
  contact.rotation.x = -Math.PI / 2;
  ground.position.y = -0.6; contact.position.y = -0.3;
  scene.add(ground, contact);

  const camera = new THREE.PerspectiveCamera(28, 1, 2, 8000);
  const controls = new OrbitControls(camera, canvas);
  controls.enablePan = false;
  controls.zoomToCursor = true; // zoom in on a detail; double click goes back
  controls.maxPolarAngle = Math.PI * 0.53;

  let queued = false, reach = 0, size = [120, 120, 200];
  const draw = () => {
    queued = false;
    renderer.render(scene, camera);
    // Labels get a backing once the vase fills the view behind them.
    canvas.parentElement.classList.toggle('close', camera.position.distanceTo(controls.target) < reach * 0.8);
  };
  const ask = () => { if (!queued) { queued = true; requestAnimationFrame(draw); } };

  /** Fits the vase in view, keeping the angle and zoom the person chose unless fresh. */
  function frame(fresh = false) {
    const [w, d, h] = size, wide = Math.max(w, d), tan = Math.tan((camera.fov * Math.PI) / 360);
    const next = 1.34 * Math.max(h / 2 / tan, wide / 2 / tan / camera.aspect) + wide / 2;
    const offset = camera.position.clone().sub(controls.target);
    if (!reach || fresh) { offset.set(0.35, 0.3, 1).setLength(next); controls.target.set(0, h / 2, 0); }
    else { offset.multiplyScalar(next / reach); controls.target.multiplyScalar(next / reach); if (Math.abs(offset.length() / next - 1) < 0.02) controls.target.set(0, h / 2, 0); }
    reach = next;
    controls.minDistance = next * 0.08; controls.maxDistance = next * 2.5;
    camera.position.copy(controls.target).add(offset);
    controls.update();
    ask();
  }
  controls.addEventListener('change', ask);
  canvas.addEventListener('dblclick', () => frame(true));

  const resize = new ResizeObserver(() => {
    const { clientWidth: w, clientHeight: h } = canvas;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    frame();
  });
  resize.observe(canvas);

  return {
    /** Shows a mesh. parts lists the first index of each region that should keep a crisp edge. */
    show(mesh, { size: bounds, middle }, parts, outer, inner) {
      size = bounds;
      vase.position.set(-middle[0], 0, middle[1]);
      const { positions, indices } = mesh, data = surfaceData(mesh, outer, inner);
      const seen = new Int32Array(positions.length / 3), from = [], idx = new Uint32Array(indices.length);
      let part = 0;
      seen.fill(-1);
      for (let i = 0; i < indices.length; i++) {
        while (part + 1 < parts.length && i >= parts[part + 1]) { part++; seen.fill(-1); }
        const v = indices[i];
        if (seen[v] < 0) { seen[v] = from.length; from.push(v); }
        idx[i] = seen[v];
      }
      const geo = new THREE.BufferGeometry();
      for (const [name, list, n] of [['position', positions, 3], ['tangent', data.tangent, 4], ['look', data.look, 2]]) {
        const out = new Float32Array(from.length * n);
        for (let i = 0; i < from.length; i++) for (let k = 0; k < n; k++) out[i * n + k] = list[from[i] * n + k];
        geo.setAttribute(name, new THREE.BufferAttribute(out, n));
      }
      geo.setIndex(new THREE.BufferAttribute(idx, 1));
      geo.computeVertexNormals();
      vase.geometry.dispose();
      vase.geometry = geo;

      const far = Math.max(...size);
      key.position.set(-0.7 * far, 2.3 * far, 0.9 * far);
      key.target.position.set(0, size[2] * 0.4, 0);
      Object.assign(key.shadow.camera, { left: -far, right: far, top: far, bottom: -far, near: far * 0.2, far: far * 4.5 });
      key.shadow.camera.updateProjectionMatrix();
      renderer.shadowMap.needsUpdate = true;
      ground.scale.setScalar(far * 3.2);
      const foot = [0, 1].map((k) => { // the footprint, not the whole vase
        let lo = Infinity, hi = -Infinity;
        for (let j = 0; j < outer.cols; j++) { lo = Math.min(lo, positions[j * 3 + k]); hi = Math.max(hi, positions[j * 3 + k]); }
        return [(lo + hi) / 2 - middle[k], hi - lo];
      });
      contact.position.set(foot[0][0], -0.3, -foot[1][0]);
      contact.scale.set(foot[0][1] * 1.55, foot[1][1] * 1.55, 1);
      frame();
    },
    /** Applies the filament settings. */
    filament(p) {
      uniforms.uKind.value = Object.keys(KINDS).indexOf(p.kind);
      uniforms.uColours.value.forEach((c, i) => c.setHex(p[`c${i + 1}`]));
      uniforms.uRepeats.value = p.repeats;
      uniforms.uTurn.value = (p.turn * Math.PI) / 180;
      uniforms.uLayer.value = p.layers ? p.layerHeight : 0;
      Object.assign(material, FINISH[p.finish]);
      ask();
    },
    /** A small square picture of the vase, as a data URL. */
    snapshot(side = 220) {
      draw();
      const { width: w, height: h } = canvas, cut = Math.min(w, h) * 0.86; // trims the empty edge
      const out = Object.assign(document.createElement('canvas'), { width: side, height: side });
      out.getContext('2d').drawImage(canvas, (w - cut) / 2, (h - cut) / 2, cut, cut, 0, 0, side, side);
      return out.toDataURL('image/webp', 0.8);
    },
  };
}
