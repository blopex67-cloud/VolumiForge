import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { TransformControls } from 'three/examples/jsm/controls/TransformControls.js';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

// ─── State ───────────────────────────────────────────────────────────────────
const state = {
  mode: 'move', // move | rotate | scale
  axes: { x: true, y: true, z: true },
  snap: true,
  wireframe: false,
  selected: null,
  objects: [],
  history: [],
  future: [],
  objectId: 0,
};

// ─── Renderer / scene ────────────────────────────────────────────────────────
const canvas = document.getElementById('viewport');
const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: true,
  powerPreference: 'high-performance',
  alpha: false,
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0b0d12);
scene.fog = new THREE.Fog(0x0b0d12, 28, 70);

const camera = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 0.05, 200);
camera.position.set(6, 5, 8);

const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

// Lights
const hemi = new THREE.HemisphereLight(0xb8c6ff, 0x1a1c22, 0.55);
scene.add(hemi);
const key = new THREE.DirectionalLight(0xffffff, 1.35);
key.position.set(8, 14, 6);
key.castShadow = true;
key.shadow.mapSize.set(2048, 2048);
key.shadow.camera.near = 0.5;
key.shadow.camera.far = 50;
key.shadow.camera.left = -15;
key.shadow.camera.right = 15;
key.shadow.camera.top = 15;
key.shadow.camera.bottom = -15;
key.shadow.bias = -0.0002;
scene.add(key);
const fill = new THREE.DirectionalLight(0x88aaff, 0.35);
fill.position.set(-6, 4, -4);
scene.add(fill);

// Ground + grid
const ground = new THREE.Mesh(
  new THREE.PlaneGeometry(40, 40),
  new THREE.MeshStandardMaterial({
    color: 0x151922,
    metalness: 0.1,
    roughness: 0.92,
  })
);
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
ground.name = '__ground';
scene.add(ground);

const grid = new THREE.GridHelper(40, 40, 0x3a4560, 0x1c2230);
grid.position.y = 0.001;
scene.add(grid);

// Controls
const orbit = new OrbitControls(camera, canvas);
orbit.enableDamping = true;
orbit.dampingFactor = 0.08;
orbit.minDistance = 1.5;
orbit.maxDistance = 40;
orbit.maxPolarAngle = Math.PI * 0.49;
orbit.target.set(0, 1, 0);
orbit.update();

const transform = new TransformControls(camera, canvas);
transform.setSize(0.85);
transform.addEventListener('dragging-changed', (e) => {
  orbit.enabled = !e.value;
});
transform.addEventListener('objectChange', () => {
  if (state.snap && state.selected) applySnap(state.selected);
  refreshProps();
});
transform.addEventListener('mouseUp', () => pushHistory());
scene.add(transform.getHelper());

// Raycaster
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();

// ─── Helpers ─────────────────────────────────────────────────────────────────
function toast(msg) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(toast._t);
  toast._t = setTimeout(() => {
    el.hidden = true;
  }, 1600);
}

function setStatus(msg) {
  document.getElementById('statusText').textContent = msg;
}

function nextName(type) {
  state.objectId += 1;
  return `${type}_${state.objectId}`;
}

function makeMaterial(color = 0x6ea2ff) {
  return new THREE.MeshStandardMaterial({
    color,
    metalness: 0.25,
    roughness: 0.45,
    envMapIntensity: 1,
  });
}

function createPrimitive(type) {
  let geo;
  switch (type) {
    case 'box':
      geo = new THREE.BoxGeometry(1, 1, 1);
      break;
    case 'sphere':
      geo = new THREE.SphereGeometry(0.6, 48, 32);
      break;
    case 'cylinder':
      geo = new THREE.CylinderGeometry(0.5, 0.5, 1.2, 48);
      break;
    case 'cone':
      geo = new THREE.ConeGeometry(0.55, 1.2, 48);
      break;
    case 'torus':
      geo = new THREE.TorusGeometry(0.55, 0.2, 24, 64);
      break;
    case 'plane':
      geo = new THREE.PlaneGeometry(2, 2);
      break;
    case 'icosahedron':
      geo = new THREE.IcosahedronGeometry(0.7, 0);
      break;
    default:
      geo = new THREE.BoxGeometry(1, 1, 1);
  }
  const mat = makeMaterial(
    [0x6ea2ff, 0xff7a8a, 0x5cffb0, 0xffd166, 0xc792ff, 0x7ad7ff][state.objectId % 6]
  );
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.name = nextName(type);
  mesh.userData.type = type;
  mesh.position.set(
    (Math.random() - 0.5) * 2,
    type === 'plane' ? 0.01 : 0.6,
    (Math.random() - 0.5) * 2
  );
  if (type === 'plane') mesh.rotation.x = -Math.PI / 2;
  scene.add(mesh);
  state.objects.push(mesh);
  selectObject(mesh);
  pushHistory();
  refreshHierarchy();
  toast(`Creado ${mesh.name}`);
  setStatus(`Objeto: ${mesh.name}`);
  return mesh;
}

function selectObject(obj) {
  state.selected = obj || null;
  if (obj) {
    transform.attach(obj);
    transform.setMode(state.mode === 'move' ? 'translate' : state.mode);
    applyAxisMask();
  } else {
    transform.detach();
  }
  refreshHierarchy();
  refreshProps();
}

function applyAxisMask() {
  const { x, y, z } = state.axes;
  transform.showX = x;
  transform.showY = y;
  transform.showZ = z;
}

function applySnap(obj) {
  if (!obj) return;
  const step = 0.25;
  if (state.mode === 'move') {
    obj.position.x = Math.round(obj.position.x / step) * step;
    obj.position.y = Math.round(obj.position.y / step) * step;
    obj.position.z = Math.round(obj.position.z / step) * step;
  } else if (state.mode === 'rotate') {
    const r = Math.PI / 12;
    obj.rotation.x = Math.round(obj.rotation.x / r) * r;
    obj.rotation.y = Math.round(obj.rotation.y / r) * r;
    obj.rotation.z = Math.round(obj.rotation.z / r) * r;
  } else if (state.mode === 'scale') {
    const s = 0.1;
    obj.scale.x = Math.max(0.05, Math.round(obj.scale.x / s) * s);
    obj.scale.y = Math.max(0.05, Math.round(obj.scale.y / s) * s);
    obj.scale.z = Math.max(0.05, Math.round(obj.scale.z / s) * s);
  }
}

function cloneSceneState() {
  return state.objects.map((o) => ({
    name: o.name,
    type: o.userData.type,
    position: o.position.toArray(),
    rotation: [o.rotation.x, o.rotation.y, o.rotation.z],
    scale: o.scale.toArray(),
    color: o.material.color.getHex(),
    metalness: o.material.metalness,
    roughness: o.material.roughness,
    emissive: o.material.emissive.getHex(),
  }));
}

function restoreSceneState(snapshot) {
  // clear user objects
  for (const o of [...state.objects]) {
    scene.remove(o);
    o.geometry.dispose();
    o.material.dispose();
  }
  state.objects = [];
  transform.detach();
  state.selected = null;

  for (const s of snapshot) {
    const mesh = createPrimitiveSilent(s.type, s.name);
    mesh.position.fromArray(s.position);
    mesh.rotation.set(...s.rotation);
    mesh.scale.fromArray(s.scale);
    mesh.material.color.setHex(s.color);
    mesh.material.metalness = s.metalness;
    mesh.material.roughness = s.roughness;
    mesh.material.emissive.setHex(s.emissive);
  }
  refreshHierarchy();
  refreshProps();
}

function createPrimitiveSilent(type, name) {
  let geo;
  switch (type) {
    case 'box':
      geo = new THREE.BoxGeometry(1, 1, 1);
      break;
    case 'sphere':
      geo = new THREE.SphereGeometry(0.6, 48, 32);
      break;
    case 'cylinder':
      geo = new THREE.CylinderGeometry(0.5, 0.5, 1.2, 48);
      break;
    case 'cone':
      geo = new THREE.ConeGeometry(0.55, 1.2, 48);
      break;
    case 'torus':
      geo = new THREE.TorusGeometry(0.55, 0.2, 24, 64);
      break;
    case 'plane':
      geo = new THREE.PlaneGeometry(2, 2);
      break;
    case 'icosahedron':
      geo = new THREE.IcosahedronGeometry(0.7, 0);
      break;
    default:
      geo = new THREE.BoxGeometry(1, 1, 1);
  }
  const mesh = new THREE.Mesh(geo, makeMaterial());
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.name = name;
  mesh.userData.type = type;
  scene.add(mesh);
  state.objects.push(mesh);
  return mesh;
}

function pushHistory() {
  state.history.push(cloneSceneState());
  if (state.history.length > 40) state.history.shift();
  state.future = [];
}

function undo() {
  if (state.history.length < 2) {
    toast('Nada que deshacer');
    return;
  }
  const current = state.history.pop();
  state.future.push(current);
  restoreSceneState(state.history[state.history.length - 1]);
  toast('Deshacer');
}

function redo() {
  if (!state.future.length) {
    toast('Nada que rehacer');
    return;
  }
  const next = state.future.pop();
  state.history.push(next);
  restoreSceneState(next);
  toast('Rehacer');
}

function deleteSelected() {
  if (!state.selected) {
    toast('Nada seleccionado');
    return;
  }
  const obj = state.selected;
  transform.detach();
  scene.remove(obj);
  obj.geometry.dispose();
  obj.material.dispose();
  state.objects = state.objects.filter((o) => o !== obj);
  state.selected = null;
  pushHistory();
  refreshHierarchy();
  refreshProps();
  toast(`Eliminado ${obj.name}`);
}

function duplicateSelected() {
  if (!state.selected) {
    toast('Nada seleccionado');
    return;
  }
  const src = state.selected;
  const mesh = src.clone();
  mesh.material = src.material.clone();
  mesh.name = nextName(src.userData.type);
  mesh.userData.type = src.userData.type;
  mesh.position.x += 0.6;
  mesh.position.z += 0.6;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  scene.add(mesh);
  state.objects.push(mesh);
  selectObject(mesh);
  pushHistory();
  refreshHierarchy();
  toast(`Duplicado → ${mesh.name}`);
}

function exportGLB() {
  const exporter = new GLTFExporter();
  const root = new THREE.Group();
  root.name = 'VolumiForge_Scene';
  for (const o of state.objects) root.add(o.clone(true));
  exporter.parse(
    root,
    (result) => {
      const blob = new Blob([result], { type: 'model/gltf-binary' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `volumiforge_${Date.now()}.glb`;
      a.click();
      URL.revokeObjectURL(url);
      toast('GLB exportado');
    },
    (err) => {
      console.error(err);
      toast('Error al exportar');
    },
    { binary: true }
  );
}

// ─── UI ──────────────────────────────────────────────────────────────────────
function refreshHierarchy() {
  const list = document.getElementById('hierarchy');
  list.innerHTML = '';
  for (const o of state.objects) {
    const item = document.createElement('div');
    item.className = 'hier-item' + (o === state.selected ? ' selected' : '');
    item.innerHTML = `<span class="name">${o.name}</span><span class="type">${o.userData.type}</span>`;
    item.addEventListener('pointerup', (e) => {
      e.stopPropagation();
      selectObject(o);
    });
    list.appendChild(item);
  }
  if (!state.objects.length) {
    list.innerHTML = '<p class="hint">Sin objetos</p>';
  }
}

function refreshProps() {
  const body = document.getElementById('propsBody');
  const o = state.selected;
  if (!o) {
    body.innerHTML = '<p class="hint">Toca un objeto para editarlo</p>';
    return;
  }
  const c = '#' + o.material.color.getHexString();
  const e = '#' + o.material.emissive.getHexString();
  body.innerHTML = `
    <div class="field"><label>Nombre</label><input type="text" id="pName" value="${o.name}" /></div>
    <div class="field"><label>Color</label><input type="color" id="pColor" value="${c}" /></div>
    <div class="field"><label>Metalness ${o.material.metalness.toFixed(2)}</label>
      <input type="range" id="pMetal" min="0" max="1" step="0.01" value="${o.material.metalness}" /></div>
    <div class="field"><label>Roughness ${o.material.roughness.toFixed(2)}</label>
      <input type="range" id="pRough" min="0" max="1" step="0.01" value="${o.material.roughness}" /></div>
    <div class="field"><label>Emisión</label><input type="color" id="pEmissive" value="${e}" /></div>
    <div class="field"><label>Posición</label>
      <div class="row3">
        <input type="number" step="0.1" id="px" value="${o.position.x.toFixed(2)}" />
        <input type="number" step="0.1" id="py" value="${o.position.y.toFixed(2)}" />
        <input type="number" step="0.1" id="pz" value="${o.position.z.toFixed(2)}" />
      </div>
    </div>
    <div class="field"><label>Escala</label>
      <div class="row3">
        <input type="number" step="0.1" id="sx" value="${o.scale.x.toFixed(2)}" />
        <input type="number" step="0.1" id="sy" value="${o.scale.y.toFixed(2)}" />
        <input type="number" step="0.1" id="sz" value="${o.scale.z.toFixed(2)}" />
      </div>
    </div>
  `;

  const bind = (id, fn) => {
    const el = document.getElementById(id);
    if (!el) return;
    el.addEventListener('input', () => {
      fn(el);
      if (id === 'pMetal' || id === 'pRough') refreshProps();
    });
    el.addEventListener('change', () => pushHistory());
  };

  bind('pName', (el) => {
    o.name = el.value || o.name;
    refreshHierarchy();
  });
  bind('pColor', (el) => o.material.color.set(el.value));
  bind('pMetal', (el) => {
    o.material.metalness = parseFloat(el.value);
  });
  bind('pRough', (el) => {
    o.material.roughness = parseFloat(el.value);
  });
  bind('pEmissive', (el) => o.material.emissive.set(el.value));
  bind('px', (el) => {
    o.position.x = parseFloat(el.value) || 0;
  });
  bind('py', (el) => {
    o.position.y = parseFloat(el.value) || 0;
  });
  bind('pz', (el) => {
    o.position.z = parseFloat(el.value) || 0;
  });
  bind('sx', (el) => {
    o.scale.x = Math.max(0.05, parseFloat(el.value) || 1);
  });
  bind('sy', (el) => {
    o.scale.y = Math.max(0.05, parseFloat(el.value) || 1);
  });
  bind('sz', (el) => {
    o.scale.z = Math.max(0.05, parseFloat(el.value) || 1);
  });
}

// Mode tabs
document.getElementById('modeTabs').addEventListener('pointerup', (e) => {
  const btn = e.target.closest('[data-mode]');
  if (!btn) return;
  state.mode = btn.dataset.mode;
  document.querySelectorAll('#modeTabs .tab').forEach((t) => t.classList.toggle('active', t === btn));
  transform.setMode(state.mode === 'move' ? 'translate' : state.mode);
  setStatus(`Modo: ${state.mode}`);
});

// Axes
document.getElementById('axisStrip').addEventListener('pointerup', (e) => {
  const btn = e.target.closest('[data-axis]');
  if (!btn) return;
  const a = btn.dataset.axis;
  if (a === 'all') {
    state.axes = { x: true, y: true, z: true };
  } else {
    state.axes[a] = !state.axes[a];
    if (!state.axes.x && !state.axes.y && !state.axes.z) state.axes[a] = true;
  }
  document.querySelectorAll('.axis').forEach((el) => {
    const ax = el.dataset.axis;
    if (ax === 'all') {
      el.classList.toggle('active', state.axes.x && state.axes.y && state.axes.z);
    } else {
      el.classList.toggle('active', state.axes[ax]);
    }
  });
  applyAxisMask();
});

// Left tools
document.querySelector('.hud-left').addEventListener('pointerup', (e) => {
  const prim = e.target.closest('[data-prim]');
  if (prim) {
    createPrimitive(prim.dataset.prim);
    return;
  }
});

document.getElementById('btnDuplicate').addEventListener('pointerup', duplicateSelected);
document.getElementById('btnDelete').addEventListener('pointerup', deleteSelected);
document.getElementById('btnSnap').addEventListener('pointerup', (e) => {
  state.snap = !state.snap;
  e.currentTarget.classList.toggle('active', state.snap);
  toast(state.snap ? 'Snap ON' : 'Snap OFF');
});
document.getElementById('btnWire').addEventListener('pointerup', (e) => {
  state.wireframe = !state.wireframe;
  e.currentTarget.classList.toggle('active', state.wireframe);
  for (const o of state.objects) o.material.wireframe = state.wireframe;
  toast(state.wireframe ? 'Wireframe ON' : 'Wireframe OFF');
});
document.getElementById('btnUndo').addEventListener('pointerup', undo);
document.getElementById('btnRedo').addEventListener('pointerup', redo);
document.getElementById('btnExport').addEventListener('pointerup', exportGLB);

// Selection by tap (ignore if orbit/transform dragged)
let pointerDown = null;
canvas.addEventListener('pointerdown', (e) => {
  if (e.button !== 0 && e.pointerType === 'mouse') return;
  pointerDown = { x: e.clientX, y: e.clientY, t: performance.now() };
});
canvas.addEventListener('pointerup', (e) => {
  if (!pointerDown) return;
  const dx = e.clientX - pointerDown.x;
  const dy = e.clientY - pointerDown.y;
  const dt = performance.now() - pointerDown.t;
  pointerDown = null;
  if (Math.hypot(dx, dy) > 8 || dt > 400) return;
  if (transform.dragging) return;

  const rect = canvas.getBoundingClientRect();
  pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
  pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
  raycaster.setFromCamera(pointer, camera);
  const hits = raycaster.intersectObjects(state.objects, false);
  if (hits.length) selectObject(hits[0].object);
  else selectObject(null);
});

// Resize
function onResize() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setSize(w, h);
}
window.addEventListener('resize', onResize);

// Seed scene
createPrimitive('box');
createPrimitive('sphere');
state.objects[1].position.set(1.6, 0.6, -0.4);
pushHistory(); // baseline after seed
state.history = [cloneSceneState()]; // single baseline
selectObject(state.objects[0]);
document.getElementById('btnSnap').classList.add('active');

// FPS loop
let frames = 0;
let lastFps = performance.now();
function animate() {
  requestAnimationFrame(animate);
  orbit.update();
  renderer.render(scene, camera);
  frames++;
  const now = performance.now();
  if (now - lastFps >= 500) {
    const fps = Math.round((frames * 1000) / (now - lastFps));
    document.getElementById('fpsText').textContent = `${fps} fps`;
    frames = 0;
    lastFps = now;
  }
}
animate();

// Cordova orientation lock if available
document.addEventListener('deviceready', () => {
  if (window.screen?.orientation?.lock) {
    window.screen.orientation.lock('landscape').catch(() => {});
  }
  if (window.AndroidFullScreen?.immersiveMode) {
    window.AndroidFullScreen.immersiveMode();
  }
});

setStatus('Listo · 1 dedo órbita · 2 dedos pan/zoom · toca para seleccionar');
