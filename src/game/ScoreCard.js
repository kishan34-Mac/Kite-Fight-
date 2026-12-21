const BUNTING_COLORS = ['#ff9a3c', '#e0527a', '#ffd166', '#2ec4b6', '#fff3dc', '#f15bb5'];

async function ensureFonts() {
  if (typeof document === 'undefined' || !document.fonts || !document.fonts.load) return;
  try {
    const loadTask = Promise.all([
      document.fonts.load('400 72px "Yatra One"'),
      document.fonts.load('400 32px "Hind"'),
      document.fonts.load('600 32px "Hind"'),
    ]);
    const timeout = new Promise((resolve) => setTimeout(resolve, 1400));
    await Promise.race([loadTask, timeout]);
  } catch {
    // Fallback gracefully to serif/sans-serif offline
  }
}

function drawRoundedRect(ctx, x, y, w, h, r) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function wrapWishText(ctx, text, maxWidth) {
  const trimmed = String(text || '').trim().slice(0, 28);
  if (!trimmed) return [];
  const words = trimmed.split(/\s+/);
  const lines = [];
  let current = '';

  for (let i = 0; i < words.length; i++) {
    const candidate = current ? `${current} ${words[i]}` : words[i];
    if (ctx.measureText(candidate).width <= maxWidth || !current) {
      current = candidate;
    } else if (lines.length === 0) {
      lines.push(current);
      current = words[i];
    } else {
      current = candidate;
    }
  }
  if (current) {
    lines.push(current);
  }
  return lines.slice(0, 2);
}

function drawHeroPatang(ctx, cx, cy, colors, wishText) {
  const primary = colors?.primary || '#ff6b35';
  const secondary = colors?.secondary || '#ffd166';
  const accent = colors?.accent || '#3a1f14';

  const halfW = 148;
  const halfH = 180;

  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(-0.08);

  // Soft drop shadow behind kite
  ctx.save();
  ctx.shadowColor = 'rgba(58, 31, 20, 0.34)';
  ctx.shadowBlur = 34;
  ctx.shadowOffsetY = 18;
  ctx.beginPath();
  ctx.moveTo(0, -halfH);
  ctx.lineTo(halfW, 0);
  ctx.lineTo(0, halfH);
  ctx.lineTo(-halfW, 0);
  ctx.closePath();
  ctx.fillStyle = primary;
  ctx.fill();
  ctx.restore();

  // Left triangle (primary)
  ctx.beginPath();
  ctx.moveTo(0, -halfH);
  ctx.lineTo(-halfW, 0);
  ctx.lineTo(0, halfH);
  ctx.closePath();
  ctx.fillStyle = primary;
  ctx.fill();

  // Right triangle (secondary)
  ctx.beginPath();
  ctx.moveTo(0, -halfH);
  ctx.lineTo(halfW, 0);
  ctx.lineTo(0, halfH);
  ctx.closePath();
  ctx.fillStyle = secondary;
  ctx.fill();

  // Subtle top diamond sheen highlight
  const sheen = ctx.createLinearGradient(0, -halfH, 0, halfH * 0.25);
  sheen.addColorStop(0, 'rgba(255, 255, 255, 0.26)');
  sheen.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.beginPath();
  ctx.moveTo(0, -halfH);
  ctx.lineTo(halfW, 0);
  ctx.lineTo(0, 0);
  ctx.lineTo(-halfW, 0);
  ctx.closePath();
  ctx.fillStyle = sheen;
  ctx.fill();

  // Small tail skirt triangle (typical Indian patang keel/base accent)
  ctx.beginPath();
  ctx.moveTo(-26, halfH - 18);
  ctx.lineTo(0, halfH);
  ctx.lineTo(26, halfH - 18);
  ctx.lineTo(0, halfH + 30);
  ctx.closePath();
  ctx.fillStyle = primary;
  ctx.fill();

  // Subtle bamboo spine
  ctx.strokeStyle = 'rgba(58, 31, 20, 0.55)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(0, -halfH + 4);
  ctx.lineTo(0, halfH + 18);
  ctx.stroke();

  // Curved horizontal kamani spar
  ctx.strokeStyle = 'rgba(58, 31, 20, 0.5)';
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.moveTo(-halfW + 6, 0);
  ctx.quadraticCurveTo(0, -76, halfW - 6, 0);
  ctx.stroke();

  // Outer crisp border
  ctx.strokeStyle = 'rgba(58, 31, 20, 0.35)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(0, -halfH);
  ctx.lineTo(halfW, 0);
  ctx.lineTo(0, halfH);
  ctx.lineTo(-halfW, 0);
  ctx.closePath();
  ctx.stroke();

  // Bridle knot & lines (kanna)
  const bridleY = 38;
  ctx.strokeStyle = 'rgba(58, 31, 20, 0.65)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, -56);
  ctx.lineTo(0, bridleY);
  ctx.moveTo(-42, -16);
  ctx.lineTo(0, bridleY);
  ctx.moveTo(42, -16);
  ctx.lineTo(0, bridleY);
  ctx.stroke();

  ctx.fillStyle = accent;
  ctx.beginPath();
  ctx.arc(0, bridleY, 6.5, 0, Math.PI * 2);
  ctx.fill();

  // Flowing kite string curving downward off bridle
  ctx.strokeStyle = 'rgba(255, 243, 220, 0.72)';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(0, bridleY);
  ctx.bezierCurveTo(-18, bridleY + 95, 58, bridleY + 170, 26, bridleY + 260);
  ctx.stroke();

  // Wish text slightly curved inside the upper panel
  const cleanWish = String(wishText || '').trim().slice(0, 28);
  if (cleanWish) {
    ctx.save();
    ctx.font = '600 22px "Hind", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const lines = wrapWishText(ctx, cleanWish, 148);
    ctx.fillStyle = '#3a1f14';
    ctx.strokeStyle = 'rgba(255, 243, 220, 0.75)';
    ctx.lineWidth = 5;
    ctx.lineJoin = 'round';
    const startY = lines.length === 2 ? -86 : -76;
    for (let li = 0; li < lines.length; li++) {
      const line = lines[li];
      const yBase = startY + li * 28;
      const chars = Array.from(line);
      const totalW = ctx.measureText(line).width;
      let cursor = -totalW * 0.5;
      for (let ci = 0; ci < chars.length; ci++) {
        const ch = chars[ci];
        const cw = ctx.measureText(ch).width;
        const midX = cursor + cw * 0.5;
        const archY = yBase + (midX * midX) / 680;
        const rot = midX / 440;
        ctx.save();
        ctx.translate(midX, archY);
        ctx.rotate(rot);
        ctx.strokeText(ch, 0, 0);
        ctx.fillText(ch, 0, 0);
        ctx.restore();
        cursor += cw;
      }
    }
    ctx.restore();
  }

  // Flowing paper-bow tail (7 bows)
  ctx.strokeStyle = 'rgba(58, 31, 20, 0.5)';
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.moveTo(0, halfH + 22);
  for (let i = 1; i <= 28; i++) {
    const f = i / 28;
    const tx = Math.sin(f * Math.PI * 2.4) * 34 * f;
    const ty = halfH + 22 + f * 170;
    ctx.lineTo(tx, ty);
  }
  ctx.stroke();

  for (let b = 1; b <= 7; b++) {
    const f = b / 7.5;
    const bx = Math.sin(f * Math.PI * 2.4) * 34 * f;
    const by = halfH + 22 + f * 170;
    ctx.save();
    ctx.translate(bx, by);
    ctx.rotate(Math.cos(f * Math.PI * 2.4) * 0.35);
    ctx.fillStyle = b % 2 === 0 ? primary : secondary;
    ctx.fillRect(-13, -5, 26, 10);
    ctx.fillStyle = 'rgba(58, 31, 20, 0.35)';
    ctx.fillRect(-2, -5, 4, 10);
    ctx.restore();
  }

  ctx.restore();
}

function drawBunting(ctx, W) {
  const count = 13;
  const x1 = -16;
  const x2 = W + 16;
  const yStart = 28;
  const sag = 48;

  ctx.save();
  ctx.strokeStyle = 'rgba(255, 243, 220, 0.6)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  for (let i = 0; i <= count; i++) {
    const u = i / count;
    const px = x1 + (x2 - x1) * u;
    const py = yStart + Math.sin(u * Math.PI) * sag;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.stroke();

  for (let i = 0; i < count; i++) {
    const u0 = i / count;
    const u1 = (i + 1) / count;
    const um = (u0 + u1) * 0.5;
    const px0 = x1 + (x2 - x1) * u0;
    const py0 = yStart + Math.sin(u0 * Math.PI) * sag;
    const px1 = x1 + (x2 - x1) * u1;
    const py1 = yStart + Math.sin(u1 * Math.PI) * sag;
    const pmx = x1 + (x2 - x1) * um;
    const pmy = yStart + Math.sin(um * Math.PI) * sag;

    ctx.fillStyle = BUNTING_COLORS[i % BUNTING_COLORS.length];
    ctx.beginPath();
    ctx.moveTo(px0 + 4, py0);
    ctx.lineTo(px1 - 4, py1);
    ctx.lineTo(pmx, pmy + 58);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

function drawStatCard(ctx, x, y, w, h, label, value, accent = false) {
  ctx.save();
  ctx.shadowColor = 'rgba(58, 31, 20, 0.22)';
  ctx.shadowBlur = 18;
  ctx.shadowOffsetY = 8;
  drawRoundedRect(ctx, x, y, w, h, 24);
  ctx.fillStyle = accent ? 'rgba(255, 243, 220, 0.96)' : 'rgba(255, 243, 220, 0.90)';
  ctx.fill();
  ctx.restore();

  ctx.save();
  ctx.strokeStyle = accent ? 'rgba(255, 154, 60, 0.7)' : 'rgba(58, 31, 20, 0.1)';
  ctx.lineWidth = accent ? 3 : 2;
  drawRoundedRect(ctx, x, y, w, h, 24);
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  ctx.fillStyle = '#6c4230';
  ctx.font = '600 22px "Hind", sans-serif';
  ctx.fillText(label.toUpperCase(), x + w / 2, y + h * 0.32);

  ctx.fillStyle = accent ? '#c83e63' : '#3a1f14';
  ctx.font = accent ? '400 74px "Yatra One", serif' : '400 54px "Yatra One", serif';
  ctx.fillText(String(value), x + w / 2, y + h * 0.68);
  ctx.restore();
}

export async function downloadScoreCard({
  score = 0,
  kitesCut = 0,
  kitesLooted = 0,
  bestStreak = 0,
  bestScore = 0,
  wishText = '',
  colors = null,
  endReason = 'time',
} = {}) {
  await ensureFonts();

  const W = 1080;
  const H = 1350;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');

  // 1. Rich sunset gradient
  const grad = ctx.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, '#2e1e4b');
  grad.addColorStop(0.32, '#7d3363');
  grad.addColorStop(0.62, '#e0527a');
  grad.addColorStop(0.84, '#ff9a6a');
  grad.addColorStop(1, '#ffd89a');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);

  // 2. Subtle twinkling stars in upper sky
  let starSeed = 1337;
  const starRng = () => {
    starSeed = (starSeed * 1664525 + 1013904223) >>> 0;
    return starSeed / 4294967296;
  };
  for (let i = 0; i < 46; i++) {
    const sx = starRng() * W;
    const sy = starRng() * (H * 0.42);
    const sr = 1 + starRng() * 2.4;
    ctx.fillStyle = `rgba(255, 245, 224, ${(0.25 + starRng() * 0.55).toFixed(2)})`;
    ctx.beginPath();
    ctx.arc(sx, sy, sr, 0, Math.PI * 2);
    ctx.fill();
  }

  // 3. Soft glowing sun halo behind hero kite
  const sunX = W * 0.5;
  const sunY = 470;
  const halo = ctx.createRadialGradient(sunX, sunY, 60, sunX, sunY, 410);
  halo.addColorStop(0, 'rgba(255, 242, 198, 0.72)');
  halo.addColorStop(0.4, 'rgba(255, 196, 118, 0.34)');
  halo.addColorStop(1, 'rgba(255, 140, 100, 0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(sunX, sunY, 410, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = 'rgba(255, 238, 192, 0.65)';
  ctx.beginPath();
  ctx.arc(sunX, sunY, 150, 0, Math.PI * 2);
  ctx.fill();

  // 4. Decorative bunting across top edge
  drawBunting(ctx, W);

  // 5. Subtle rooftop silhouette band at the bottom
  ctx.fillStyle = '#3a1f14';
  ctx.beginPath();
  ctx.moveTo(0, H);
  ctx.lineTo(0, H - 108);
  ctx.lineTo(120, H - 108);
  ctx.lineTo(120, H - 134);
  ctx.lineTo(250, H - 134);
  ctx.lineTo(250, H - 96);
  ctx.lineTo(390, H - 96);
  ctx.arc(448, H - 96, 36, Math.PI, 0);
  ctx.lineTo(540, H - 96);
  ctx.lineTo(540, H - 122);
  ctx.lineTo(710, H - 122);
  ctx.lineTo(710, H - 90);
  ctx.lineTo(860, H - 90);
  ctx.lineTo(860, H - 130);
  ctx.lineTo(990, H - 130);
  ctx.lineTo(990, H - 104);
  ctx.lineTo(W, H - 104);
  ctx.lineTo(W, H);
  ctx.closePath();
  ctx.fill();

  // 6. Big Devanagari title
  const title = endReason === 'time' ? 'शाम ढल गई' : 'डोर कट गई';
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '400 94px "Yatra One", serif';
  ctx.shadowColor = 'rgba(58, 31, 20, 0.38)';
  ctx.shadowBlur = 18;
  ctx.shadowOffsetY = 6;
  ctx.fillStyle = '#fff3dc';
  ctx.fillText(title, W / 2, 198);
  ctx.restore();

  // 7. Player's large diamond patang with wish text
  drawHeroPatang(ctx, W / 2, 472, colors, wishText);

  // 8. Neat stat cards
  const padX = 76;
  const gap = 24;
  const contentW = W - padX * 2;
  const scoreCardY = 770;
  drawStatCard(ctx, padX, scoreCardY, contentW, 152, 'Score', score, true);

  const rowY = scoreCardY + 152 + gap;
  const colW = (contentW - gap) / 2;
  drawStatCard(ctx, padX, rowY, colW, 134, 'Kites Cut', kitesCut);
  drawStatCard(ctx, padX + colW + gap, rowY, colW, 134, 'Kites Looted', kitesLooted);

  const row2Y = rowY + 134 + gap;
  drawStatCard(ctx, padX, row2Y, colW, 134, 'Best Streak', bestStreak);
  drawStatCard(ctx, padX + colW + gap, row2Y, colW, 134, 'Best Score', bestScore);

  // 9. Footer branding
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '600 28px "Hind", sans-serif';
  ctx.fillStyle = '#fff3dc';
  ctx.fillText('PATANG  ·  Makar Sankranti', W / 2, H - 52);
  ctx.restore();

  // 10. Export via canvas.toBlob -> temporary anchor download
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) {
        reject(new Error('Could not generate score card image.'));
        return;
      }
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'patang-score.png';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      resolve(true);
    }, 'image/png');
  });
}
