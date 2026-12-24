import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

/** 3D preview. Draws only when something changes. */
export function createViewer(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(2, devicePixelRatio));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;

  const scene = new THREE.Scene();
  const env = new THREE.PMREMGenerator(renderer);
  scene.environment = env.fromScene(new RoomEnvironment(), 0.03).texture;
  scene.environmentIntensity = 0.75;
  const key = new THREE.DirectionalLight('#fff', 2.2);
  key.position.set(-2, 1.5, 2.5);
  scene.add(key);

  const material = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.3, metalness: 0.25, clearcoat: 0.35, clearcoatRoughness: 0.3 });
  const vase = new THREE.Mesh(new THREE.BufferGeometry(), material);
  vase.rotation.x = -Math.PI / 2; // files are z up, three.js is y up
  scene.add(vase);

  // A soft contact shadow, painted once.
  const paint = Object.assign(document.createElement('canvas'), { width: 128, height: 128 });
  const g = paint.getContext('2d'), fade = g.createRadialGradient(64, 64, 20, 64, 64, 64);
  fade.addColorStop(0, 'rgba(50,5,15,.6)'); fade.addColorStop(0.55, 'rgba(50,5,15,.25)'); fade.addColorStop(1, 'rgba(50,5,15,0)');
  g.fillStyle = fade; g.fillRect(0, 0, 128, 128);
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1),
    new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(paint), transparent: true, depthWrite: false }));
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = -0.5;
  scene.add(shadow);

  const camera = new THREE.PerspectiveCamera(28, 1, 10, 6000);
  const controls = new OrbitControls(camera, canvas);
  controls.enablePan = false;
  controls.maxPolarAngle = Math.PI * 0.56;

  let queued = false, zoom = 1, reach = 0, size = [120, 120, 200];
  const draw = () => { queued = false; renderer.render(scene, camera); };
  const ask = () => { if (!queued) { queued = true; requestAnimationFrame(draw); } };

  function frame() {
    const [w, d, h] = size, wide = Math.max(w, d);
    const tan = Math.tan((camera.fov * Math.PI) / 360);
    const next = 1.34 * Math.max(h / 2 / tan, wide / 2 / tan / camera.aspect) + wide / 2;
    const offset = camera.position.clone().sub(controls.target);
    if (reach) zoom = offset.length() / reach; else offset.set(0.35, 0.3, 1);
    reach = next;
    controls.minDistance = next * 0.4; controls.maxDistance = next * 2.5;
    controls.target.set(0, h * 0.5, 0);
    camera.position.copy(controls.target).add(offset.setLength(next * zoom));
    controls.update();
    ask();
  }
  controls.addEventListener('change', ask);

  const resize = new ResizeObserver(() => {
    const { clientWidth: w, clientHeight: h } = canvas;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    frame();
  });
  resize.observe(canvas);

  let stops = ['#fff'];
  function tint() {
    const pos = vase.geometry.getAttribute('position');
    if (!pos) return;
    const list = stops.map((s) => new THREE.Color(s)), col = new Float32Array(pos.count * 3), c = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      const t = Math.min(0.9999, pos.getZ(i) / size[2]) * (list.length - 1), k = Math.floor(t), f = t - k;
      c.copy(list[k]).lerp(list[Math.min(k + 1, list.length - 1)], f * f * (3 - 2 * f)).toArray(col, i * 3);
    }
    vase.geometry.setAttribute('color', new THREE.BufferAttribute(col, 3));
  }

  return {
    /** Shows a mesh. parts lists the first index of each region that should keep a crisp edge. */
    show(mesh, { size: bounds, middle }, parts) {
      size = bounds;
      vase.position.set(-middle[0], 0, middle[1]);
      const { positions, indices } = mesh, seen = new Map(), pos = [], idx = new Uint32Array(indices.length);
      let part = 0;
      for (let i = 0; i < indices.length; i++) {
        while (part + 1 < parts.length && i >= parts[part + 1]) { part++; seen.clear(); }
        let n = seen.get(indices[i]);
        if (n === undefined) {
          n = pos.length / 3; seen.set(indices[i], n);
          const o = indices[i] * 3; pos.push(positions[o], positions[o + 1], positions[o + 2]);
        }
        idx[i] = n;
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setIndex(new THREE.BufferAttribute(idx, 1));
      geo.computeVertexNormals();
      vase.geometry.dispose();
      vase.geometry = geo;
      tint();
      shadow.scale.set(size[0] * 1.7, size[1] * 1.7, 1);
      frame();
    },
    colour(list) { stops = list; tint(); ask(); },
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
