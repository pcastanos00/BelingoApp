import { ballColor, needsUnderline } from './colors.js';

function shade(hex, amount) {
  const n = parseInt(hex.slice(1), 16);
  const ch = (v) => Math.max(0, Math.min(255, Math.round(v + amount * (amount < 0 ? v : 255 - v))));
  return `rgb(${ch(n >> 16)},${ch((n >> 8) & 255)},${ch(n & 255)})`;
}

function capPath(ctx, W, H, centerU, radius) {
  // Boundary of a spherical cap centred on the equator, mapped to equirectangular space.
  const cx = centerU * W;
  const left = [];
  const right = [];
  const steps = 96;
  for (let i = 0; i <= steps; i++) {
    const lat = -radius + (2 * radius * i) / steps;
    const ratio = Math.cos(radius) / Math.cos(lat);
    const dLon = Math.acos(Math.min(1, ratio));
    const y = H * (0.5 - lat / Math.PI);
    const dx = (dLon / (2 * Math.PI)) * W;
    left.push([cx - dx, y]);
    right.push([cx + dx, y]);
  }
  ctx.beginPath();
  left.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  right.reverse().forEach(([x, y]) => ctx.lineTo(x, y));
  ctx.closePath();
}

/**
 * Paints an equirectangular bingo ball texture. The front disc is centred at u=0.25,
 * which three.js SphereGeometry maps to +Z (facing the camera at rotation 0).
 */
export function paintBallTexture(canvas, number, { capRadius = 0.72, fontFamily = 'Sora' } = {}) {
  const W = canvas.width;
  const H = canvas.height;
  const ctx = canvas.getContext('2d');
  const color = ballColor(number);

  const body = ctx.createLinearGradient(0, 0, 0, H);
  body.addColorStop(0, shade(color, 0.12));
  body.addColorStop(0.5, color);
  body.addColorStop(1, shade(color, -0.18));
  ctx.fillStyle = body;
  ctx.fillRect(0, 0, W, H);

  for (const u of [0.25, 0.75]) {
    capPath(ctx, W, H, u, capRadius + 0.035);
    ctx.fillStyle = shade(color, -0.25);
    ctx.fill();
    capPath(ctx, W, H, u, capRadius);
    ctx.fillStyle = '#FBFBF8';
    ctx.fill();

    const text = String(number);
    const fontSize = H * (text.length > 1 ? 0.34 : 0.4);
    ctx.font = `800 ${fontSize}px ${fontFamily}, Outfit Variable, sans-serif`;
    ctx.fillStyle = '#121a26';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const x = u * W;
    const y = H * 0.5 + fontSize * 0.04;
    // Slight horizontal condensing keeps two-digit numbers inside the disc.
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(text.length > 1 ? 0.86 : 1, 1);
    ctx.fillText(text, 0, 0);
    if (needsUnderline(number)) {
      const w = ctx.measureText(text).width;
      ctx.fillRect(-w * 0.42, fontSize * 0.4, w * 0.84, fontSize * 0.075);
    }
    ctx.restore();
  }
  return canvas;
}
