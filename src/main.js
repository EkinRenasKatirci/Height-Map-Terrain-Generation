// src/main.js (FULL)
// NOTE: Only Resolution UI is changed to slider + mapping to [32,64,128,256,512]. Everything else is untouched.

import { createProgram, resizeCanvasToDisplaySize } from "./gl/gl.js";
import { VS, FS } from "./gl/shaderSources.js";
import { OrbitCamera } from "./camera/orbitCamera.js";
import { Perlin2D } from "./terrain/perlin.js";
import { fbm2D } from "./terrain/fbm.js";
import { heightmapFromImageFile } from "./terrain/heightmapFromImage.js";
import { buildTerrainMesh } from "./terrain/mesh.js";

const canvas = document.getElementById("c");
const gl = canvas.getContext("webgl2");
if (!gl) throw new Error("WebGL2 not supported");

gl.enable(gl.DEPTH_TEST);
gl.disable(gl.CULL_FACE);

const prog = createProgram(gl, VS, FS);
gl.useProgram(prog);

// uniforms
const uModel = gl.getUniformLocation(prog, "uModel");
const uView  = gl.getUniformLocation(prog, "uView");
const uProj  = gl.getUniformLocation(prog, "uProj");
const uLightDir = gl.getUniformLocation(prog, "uLightDir");
const uAmbient  = gl.getUniformLocation(prog, "uAmbient");
const uDiffuse  = gl.getUniformLocation(prog, "uDiffuse");
const uSeaLevel   = gl.getUniformLocation(prog, "uSeaLevel");
const uGrassLevel = gl.getUniformLocation(prog, "uGrassLevel");
const uRockLevel  = gl.getUniformLocation(prog, "uRockLevel");
const uSnowLevel  = gl.getUniformLocation(prog, "uSnowLevel");

// camera
const cam = new OrbitCamera();
cam.attach(canvas);

// state
let mode = "procedural";
let seed = 1337;
let res = 128;
let lastUploadedFile = null;
let perlin = new Perlin2D(seed);

// cache: raw normalized [0,1] before gamma/contrast
let baseHeightmap = null;
let uploadReqId = 0; // latest-only guard for async upload heightmap builds

let params = {
  terrainSize: 200.0,
  heightScale: 25.0,
  noiseScale: 60.0,
  octaves: 6,
  persistence: 0.52,
  lacunarity: 2.2,
  heightGamma: 1.0,
  contrast: 1.0,
};

// GPU
let vao = null;
let ibo = null;
let indexCount = 0;

// UI: panels
const modeSelect = document.getElementById("modeSelect");
const proceduralPanel = document.getElementById("proceduralPanel");
const uploadPanel = document.getElementById("uploadPanel");

// UI: common
const resInput = document.getElementById("resInput");
const resVal = document.getElementById("resVal"); // (NEW) shows actual resolution value

const heightScaleSlider = document.getElementById("heightScale");
const heightScaleVal = document.getElementById("heightScaleVal");
const gammaSlider = document.getElementById("heightGamma");
const gammaVal = document.getElementById("heightGammaVal");
const contrastSlider = document.getElementById("contrast");
const contrastVal = document.getElementById("contrastVal");

// UI: procedural
const regenBtn = document.getElementById("regenBtn");
const noiseScaleSlider = document.getElementById("noiseScale");
const noiseScaleVal = document.getElementById("noiseScaleVal");
const octavesInput = document.getElementById("octaves");
const persistenceSlider = document.getElementById("persistence");
const persistenceVal = document.getElementById("persistenceVal");
const lacunaritySlider = document.getElementById("lacunarity");
const lacunarityVal = document.getElementById("lacunarityVal");

// UI: upload
const fileInput = document.getElementById("fileInput");
const clearUploadBtn = document.getElementById("clearUploadBtn");

// (NEW) Resolution step mapping
const RES_STEPS = [32, 64, 128, 256, 512];

function applyResolutionFromSlider() {
  // slider value is 0..4
  const idx = clampInt(parseInt(resInput?.value ?? "2", 10), 0, RES_STEPS.length - 1);
  res = RES_STEPS[idx];
  if (resVal) resVal.textContent = String(res);
}

function syncUI() {
  if (modeSelect) modeSelect.value = mode;

  // show/hide panels (titles are INSIDE panels now)
  if (proceduralPanel) proceduralPanel.hidden = (mode !== "procedural");
  if (uploadPanel) uploadPanel.hidden = (mode !== "upload");

  // optional: disable hidden-panel controls (clean UX)
  if (regenBtn) regenBtn.disabled = (mode !== "procedural");
  if (fileInput) fileInput.disabled = (mode !== "upload");

  if (clearUploadBtn) {
    clearUploadBtn.disabled = !(mode === "upload" && lastUploadedFile);
  }
}

// --- CORE ---
async function updateTerrain(forceRegenerate = false) {
  if (mode === "procedural") {
    if (forceRegenerate || !baseHeightmap) {
      baseHeightmap = generateRawNoiseMap(res, perlin, params);
    }
  } else if (mode === "upload") {
    if (!lastUploadedFile) return;

    if (forceRegenerate || !baseHeightmap) {
      // If resolution slider is moved quickly, multiple async image->heightmap jobs
      // can overlap. This ensures only the latest one is applied (prevents flicker).
      const myReq = ++uploadReqId;
      const file = lastUploadedFile;
      const r = res;

      const hm = await heightmapFromImageFile(file, r, {
        heightGamma: 1.0,
        contrast: 1.0
      });

      // Drop stale results
      if (myReq !== uploadReqId) return;
      if (mode !== "upload" || lastUploadedFile !== file || res !== r) return;

      baseHeightmap = hm;
    }
  }

  if (!baseHeightmap) return;

  const finalHm = applyVisualFilters(baseHeightmap, params.heightGamma, params.contrast);

  const mesh = buildTerrainMesh(finalHm, res, {
    terrainSize: params.terrainSize,
    heightScale: params.heightScale,
  });

  uploadMesh(mesh);
}

function generateRawNoiseMap(res, perlin, p) {
  const hm = new Float32Array(res * res);
  let minV = Infinity, maxV = -Infinity;

  for (let z = 0; z < res; z++) {
    for (let x = 0; x < res; x++) {
      const idx = z * res + x;

      const v = fbm2D(perlin, x / p.noiseScale, z / p.noiseScale, {
        octaves: p.octaves,
        persistence: p.persistence,
        lacunarity: p.lacunarity,
      });

      hm[idx] = v;
      if (v < minV) minV = v;
      if (v > maxV) maxV = v;
    }
  }

  const span = Math.max(1e-6, maxV - minV);
  for (let i = 0; i < hm.length; i++) hm[i] = (hm[i] - minV) / span;

  return hm;
}

function applyVisualFilters(baseMap, g, c) {
  const output = new Float32Array(baseMap.length);
  for (let i = 0; i < baseMap.length; i++) {
    let v = baseMap[i];
    if (g !== 1.0) v = Math.pow(Math.max(0.0, v), g);
    if (c !== 1.0) v = (v - 0.5) * c + 0.5;
    output[i] = Math.max(0.0, Math.min(1.0, v));
  }
  return output;
}

// --- EVENTS ---
modeSelect?.addEventListener("change", async () => {
  const next = modeSelect.value;

  if (next === "procedural") {
    // going procedural clears upload state
    mode = "procedural";
    lastUploadedFile = null;
    baseHeightmap = null;
    if (fileInput) fileInput.value = "";
    syncUI();
    await updateTerrain(true);
    return;
  }

  // going upload
  mode = "upload";
  baseHeightmap = null;
  syncUI();

  // only rebuild if file exists; otherwise keep current terrain visible
  if (lastUploadedFile) await updateTerrain(true);
});

regenBtn?.addEventListener("click", async () => {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  perlin = new Perlin2D(seed);
  if (mode === "procedural") {
    baseHeightmap = null;
    await updateTerrain(true);
  }
});

fileInput?.addEventListener("change", async () => {
  const f = fileInput.files?.[0];
  if (!f) return;

  lastUploadedFile = f;
  baseHeightmap = null;

  mode = "upload";
  syncUI();
  await updateTerrain(true);
});

clearUploadBtn?.addEventListener("click", async () => {
  lastUploadedFile = null;
  baseHeightmap = null;
  if (fileInput) fileInput.value = "";

  mode = "procedural";
  syncUI();
  await updateTerrain(true);
});

// (CHANGED) Resolution now uses slider input (0..4) -> actual res
resInput?.addEventListener("input", async () => {
  applyResolutionFromSlider();
  baseHeightmap = null;
  await updateTerrain(true);
});

gammaSlider?.addEventListener("input", async () => {
  params.heightGamma = parseFloat(gammaSlider.value);
  if (gammaVal) gammaVal.textContent = params.heightGamma.toFixed(2);
  await updateTerrain(false);
});

contrastSlider?.addEventListener("input", async () => {
  params.contrast = parseFloat(contrastSlider.value);
  if (contrastVal) contrastVal.textContent = params.contrast.toFixed(2);
  await updateTerrain(false);
});

heightScaleSlider?.addEventListener("input", async () => {
  params.heightScale = parseFloat(heightScaleSlider.value);
  if (heightScaleVal) heightScaleVal.textContent = String(params.heightScale);
  await updateTerrain(false);
});

noiseScaleSlider?.addEventListener("input", async () => {
  params.noiseScale = parseFloat(noiseScaleSlider.value);
  if (noiseScaleVal) noiseScaleVal.textContent = String(params.noiseScale);
  if (mode === "procedural") {
    baseHeightmap = null;
    await updateTerrain(true);
  }
});

function onOctavesChanged() {
  params.octaves = clampInt(parseInt(octavesInput.value || String(params.octaves), 10), 1, 10);
  octavesInput.value = String(params.octaves);
  if (mode === "procedural") {
    baseHeightmap = null;
    updateTerrain(true);
  }
}
octavesInput?.addEventListener("input", onOctavesChanged);
octavesInput?.addEventListener("change", onOctavesChanged);

persistenceSlider?.addEventListener("input", async () => {
  params.persistence = parseFloat(persistenceSlider.value) / 100.0;
  if (persistenceVal) persistenceVal.textContent = params.persistence.toFixed(2);
  if (mode === "procedural") {
    baseHeightmap = null;
    await updateTerrain(true);
  }
});

lacunaritySlider?.addEventListener("input", async () => {
  params.lacunarity = parseFloat(lacunaritySlider.value) / 100.0;
  if (lacunarityVal) lacunarityVal.textContent = params.lacunarity.toFixed(2);
  if (mode === "procedural") {
    baseHeightmap = null;
    await updateTerrain(true);
  }
});

// --- GPU ---
function uploadMesh(mesh) {
  if (vao) gl.deleteVertexArray(vao);
  if (ibo) gl.deleteBuffer(ibo);

  vao = gl.createVertexArray();
  gl.bindVertexArray(vao);

  const posBuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
  gl.bufferData(gl.ARRAY_BUFFER, mesh.positions, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);

  const norBuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, norBuf);
  gl.bufferData(gl.ARRAY_BUFFER, mesh.normals, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 0, 0);

  const hBuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, hBuf);
  gl.bufferData(gl.ARRAY_BUFFER, mesh.heights01, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(2);
  gl.vertexAttribPointer(2, 1, gl.FLOAT, false, 0, 0);

  ibo = gl.createBuffer();
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.indices, gl.STATIC_DRAW);

  indexCount = mesh.indices.length;
  gl.bindVertexArray(null);
}

// --- RENDER ---
function render() {
  const resized = resizeCanvasToDisplaySize(canvas);
  if (resized) gl.viewport(0, 0, canvas.width, canvas.height);

  gl.clearColor(0.55, 0.75, 0.95, 1.0);
  gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

  if (!vao || indexCount === 0) {
    requestAnimationFrame(render);
    return;
  }

  gl.useProgram(prog);
  gl.bindVertexArray(vao);

  const { mat4 } = glMatrix;

  const model = mat4.create();
  const view = cam.getViewMatrix();
  const proj = mat4.create();
  mat4.perspective(proj, Math.PI / 4, canvas.width / canvas.height, 0.1, 2000.0);

  gl.uniformMatrix4fv(uModel, false, model);
  gl.uniformMatrix4fv(uView, false, view);
  gl.uniformMatrix4fv(uProj, false, proj);

  gl.uniform3f(uLightDir, 0.35, 1.0, 0.2);
  gl.uniform1f(uAmbient, 0.35);
  gl.uniform1f(uDiffuse, 0.85);

  gl.uniform1f(uSeaLevel, 2.0);
  gl.uniform1f(uGrassLevel, 12.0);
  gl.uniform1f(uRockLevel, 28.0);
  gl.uniform1f(uSnowLevel, 45.0);

  gl.drawElements(gl.TRIANGLES, indexCount, gl.UNSIGNED_INT, 0);

  gl.bindVertexArray(null);
  requestAnimationFrame(render);
}
requestAnimationFrame(render);

function clampInt(v, lo, hi) {
  if (!Number.isFinite(v)) return lo;
  return Math.max(lo, Math.min(hi, v | 0));
}

// --- init UI text ---
if (heightScaleVal) heightScaleVal.textContent = String(params.heightScale);
if (gammaVal) gammaVal.textContent = params.heightGamma.toFixed(2);
if (contrastVal) contrastVal.textContent = params.contrast.toFixed(2);
if (noiseScaleVal) noiseScaleVal.textContent = String(params.noiseScale);
if (persistenceVal) persistenceVal.textContent = params.persistence.toFixed(2);
if (lacunarityVal) lacunarityVal.textContent = params.lacunarity.toFixed(2);
if (octavesInput) octavesInput.value = String(params.octaves);

// (CHANGED) init resolution slider at 128 (index 2)
if (resInput) resInput.value = "2";
applyResolutionFromSlider();

// --- init mode/panels + first build ---
mode = "procedural";
syncUI();
void updateTerrain(true);