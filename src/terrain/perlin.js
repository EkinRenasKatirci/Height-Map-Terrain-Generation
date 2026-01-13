function mulberry32(seed) {
  let t = seed >>> 0;
  return function () {
    t += 0x6D2B79F5;
    let x = Math.imul(t ^ (t >>> 15), 1 | t);
    x ^= x + Math.imul(x ^ (x >>> 7), 61 | x);
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

function fade(t) {
  return t * t * t * (t * (t * 6.0 - 15.0) + 10.0); // 6t^5 -15t^4 +10t^3
}
function lerp(a, b, t) { return a + t * (b - a); }

export class Perlin2D {
  constructor(seed = 1234) {
    const rng = mulberry32(seed);
    const p = new Uint8Array(256);
    for (let i = 0; i < 256; i++) p[i] = i;

    // Fisher–Yates shuffle
    for (let i = 255; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      const tmp = p[i]; p[i] = p[j]; p[j] = tmp;
    }

    this.perm = new Uint8Array(512);
    for (let i = 0; i < 512; i++) this.perm[i] = p[i & 255];

    // 8 gradient directions (unit-ish)
    this.grads = [
      [ 1, 0], [-1, 0], [0, 1], [0,-1],
      [ 0.7071, 0.7071], [-0.7071, 0.7071],
      [ 0.7071,-0.7071], [-0.7071,-0.7071]
    ];
  }

  grad(ix, iz) {
    const h = this.perm[(ix + this.perm[iz & 255]) & 255] & 7;
    return this.grads[h];
  }

  noise(x, z) {
    const i = Math.floor(x);
    const j = Math.floor(z);

    const xf = x - i;
    const zf = z - j;

    const g00 = this.grad(i, j);
    const g10 = this.grad(i + 1, j);
    const g01 = this.grad(i, j + 1);
    const g11 = this.grad(i + 1, j + 1);

    const d00x = xf,     d00z = zf;
    const d10x = xf - 1, d10z = zf;
    const d01x = xf,     d01z = zf - 1;
    const d11x = xf - 1, d11z = zf - 1;

    const s00 = g00[0] * d00x + g00[1] * d00z;
    const s10 = g10[0] * d10x + g10[1] * d10z;
    const s01 = g01[0] * d01x + g01[1] * d01z;
    const s11 = g11[0] * d11x + g11[1] * d11z;

    const u = fade(xf);
    const v = fade(zf);

    const a = lerp(s00, s10, u);
    const b = lerp(s01, s11, u);
    const n = lerp(a, b, v);

    // n roughly in [-0.7, 0.7], keep as is; normalize later in fbm
    return n;
  }
}