export function fbm2D(perlin, x, z, {
  octaves = 5,
  persistence = 0.5,
  lacunarity = 2.0
} = {}) {
  let amp = 1.0;
  let freq = 1.0;
  let sum = 0.0;
  let norm = 0.0;

  for (let i = 0; i < octaves; i++) {
    sum += amp * perlin.noise(x * freq, z * freq);
    norm += amp;
    amp *= persistence;
    freq *= lacunarity;
  }
  return sum / Math.max(1e-6, norm); // normalized weighted average
}