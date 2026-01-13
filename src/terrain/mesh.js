function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }

export function buildTerrainMesh(heightmap, res, {
  terrainSize = 200.0,
  heightScale = 25.0
} = {}) {
  const cellSize = terrainSize / (res - 1);
  const half = terrainSize / 2;

  const positions = new Float32Array(res * res * 3);
  const normals   = new Float32Array(res * res * 3);
  const heights01 = new Float32Array(res * res);

  // copy heights (already expected [0,1]) + store vH
  for (let i = 0; i < res * res; i++) heights01[i] = heightmap[i];

  // positions
  for (let z = 0; z < res; z++) {
    for (let x = 0; x < res; x++) {
      const idx = z * res + x;
      const px = x * cellSize - half;
      const pz = z * cellSize - half;
      const py = heights01[idx] * heightScale;

      positions[idx * 3 + 0] = px;
      positions[idx * 3 + 1] = py;
      positions[idx * 3 + 2] = pz;
    }
  }

  // normals via central differences (recommended)
  for (let z = 0; z < res; z++) {
    for (let x = 0; x < res; x++) {
      const idx = z * res + x;

      const xL = clamp(x - 1, 0, res - 1);
      const xR = clamp(x + 1, 0, res - 1);
      const zD = clamp(z - 1, 0, res - 1);
      const zU = clamp(z + 1, 0, res - 1);

      const hL = heights01[z * res + xL];
      const hR = heights01[z * res + xR];
      const hD = heights01[zD * res + x];
      const hU = heights01[zU * res + x];

      let nx = (hL - hR) * heightScale;
      let nz = (hD - hU) * heightScale;
      let ny = 2.0 * cellSize;

      const len = Math.hypot(nx, ny, nz) || 1.0;
      nx /= len; ny /= len; nz /= len;

      normals[idx * 3 + 0] = nx;
      normals[idx * 3 + 1] = ny;
      normals[idx * 3 + 2] = nz;
    }
  }

  // indices
  const quadCount = (res - 1) * (res - 1);
  const indices = new Uint32Array(quadCount * 6);
  let k = 0;
  for (let z = 0; z < res - 1; z++) {
    for (let x = 0; x < res - 1; x++) {
      const topLeft = z * res + x;
      const topRight = topLeft + 1;
      const bottomLeft = (z + 1) * res + x;
      const bottomRight = bottomLeft + 1;

      indices[k++] = topLeft;
      indices[k++] = bottomLeft;
      indices[k++] = topRight;

      indices[k++] = topRight;
      indices[k++] = bottomLeft;
      indices[k++] = bottomRight;
    }
  }

  return { positions, normals, heights01, indices, res };
}