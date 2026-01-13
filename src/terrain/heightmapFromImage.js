export async function heightmapFromImageFile(file, res, {
  alpha = 0.2126,
  beta = 0.7152,
  gamma = 0.0722,
  flipY = true,
  heightGamma = 1.0,
  contrast = 1.0
} = {}) {
  const bitmap = await createImageBitmap(file);

  const canvas = document.createElement("canvas");
  canvas.width = res;
  canvas.height = res;

  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("2D canvas not supported");

  ctx.imageSmoothingEnabled = false;

  if (flipY) {
    ctx.setTransform(1, 0, 0, -1, 0, res);
  } else {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
  }

  ctx.clearRect(0, 0, res, res);
  ctx.drawImage(bitmap, 0, 0, res, res);

  const img = ctx.getImageData(0, 0, res, res);
  const data = img.data;

  const hm = new Float32Array(res * res);

  let minV = Infinity;
  let maxV = -Infinity;

  for (let i = 0; i < res * res; i++) {
    const r = data[i * 4 + 0];
    const g = data[i * 4 + 1];
    const b = data[i * 4 + 2];

    let h = (alpha * r + beta * g + gamma * b) / 255.0;

    if (heightGamma !== 1.0) h = Math.pow(Math.max(0.0, Math.min(1.0, h)), heightGamma);
    if (contrast !== 1.0) h = (h - 0.5) * contrast + 0.5;

    h = Math.max(0.0, Math.min(1.0, h));

    hm[i] = h;
    if (h < minV) minV = h;
    if (h > maxV) maxV = h;
  }

  const span = Math.max(1e-6, maxV - minV);
  for (let i = 0; i < hm.length; i++) hm[i] = (hm[i] - minV) / span;

  return hm;
}