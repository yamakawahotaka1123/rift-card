// Draws the TFT summoner card onto a canvas. Self-contained (doesn't import card.js) so it
// isn't coupled to the LoL-specific image loaders or the language-detection side effects that
// card.js's module-level i18n import triggers.
export const CARD_W = 1200;
export const CARD_H = 675;

const FONT_JP = '"M PLUS 1p", "Hiragino Sans", "Yu Gothic", sans-serif';
const FONT_EN = '"Cinzel", "M PLUS 1p", serif';

export const COST_COLORS = { 1: '#8b9bb4', 2: '#2fa35b', 3: '#3b82e0', 4: '#b24fe0', 5: '#e0b020' };

const imageCache = new Map();
export function loadImage(src) {
  if (!src) return Promise.resolve(null);
  if (!imageCache.has(src)) {
    imageCache.set(src, new Promise((resolve) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => resolve(img);
      img.onerror = () => { imageCache.delete(src); resolve(null); };
      img.src = src;
    }));
  }
  return imageCache.get(src);
}

export function hexToRgba(hex, alpha) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`;
}

export function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export function fitText(ctx, text, maxWidth, weight, size, minSize, family = FONT_JP) {
  let s = size;
  ctx.font = `${weight} ${s}px ${family}`;
  while (ctx.measureText(text).width > maxWidth && s > minSize) {
    s -= 2;
    ctx.font = `${weight} ${s}px ${family}`;
  }
  let out = text;
  if (ctx.measureText(out).width > maxWidth) {
    while (out.length > 1 && ctx.measureText(`${out}…`).width > maxWidth) out = out.slice(0, -1);
    out = `${out}…`;
  }
  return out;
}

function wrapLines(ctx, text, maxWidth, maxLines) {
  const lines = [];
  for (const para of text.split('\n')) {
    let line = '';
    for (const ch of [...para]) {
      if (ctx.measureText(line + ch).width > maxWidth && line) {
        lines.push(line);
        line = ch;
      } else line += ch;
    }
    lines.push(line);
  }
  if (lines.length > maxLines) {
    const kept = lines.slice(0, maxLines);
    let last = kept[maxLines - 1];
    while (last.length > 1 && ctx.measureText(`${last}…`).width > maxWidth) last = last.slice(0, -1);
    kept[maxLines - 1] = `${last}…`;
    return kept;
  }
  return lines;
}

function hexPath(ctx, cx, cy, r) {
  ctx.beginPath();
  for (let i = 0; i < 6; i++) {
    const a = (Math.PI / 3) * i + Math.PI / 6;
    ctx[i ? 'lineTo' : 'moveTo'](cx + r * Math.cos(a), cy + r * Math.sin(a));
  }
  ctx.closePath();
}

export async function ensureFonts(texts) {
  if (!document.fonts) return;
  const sample = `${texts.filter(Boolean).join('')}0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ#.・〜`;
  await Promise.race([
    Promise.all([
      document.fonts.load(`500 24px "M PLUS 1p"`, sample),
      document.fonts.load(`700 24px "M PLUS 1p"`, sample),
      document.fonts.load(`800 24px "M PLUS 1p"`, sample),
      document.fonts.load(`700 24px "Cinzel"`, 'ROLECHAMPIONSUNRANKEDLv0123456789'),
    ]).catch(() => {}),
    new Promise((resolve) => setTimeout(resolve, 1500)),
  ]);
}

// Board layout: a flat row of rounded-square slots that wraps after PER_ROW, centered — not a
// tactical hex board (this widget shows off a favorite comp, not exact tile placement).
const SLOT_SIZE = 72;
const SLOT_GAP = 16;
const ROW_GAP = 20;
const PER_ROW = 5;
export function boardSlots(centerX, topY, count, perRow = PER_ROW) {
  const slots = [];
  let i = 0, row = 0;
  while (i < count) {
    const n = Math.min(perRow, count - i);
    const y = topY + row * (SLOT_SIZE + ROW_GAP);
    const rowW = n * SLOT_SIZE + (n - 1) * SLOT_GAP;
    const startX = centerX - rowW / 2 + SLOT_SIZE / 2;
    for (let c = 0; c < n; c++) slots.push({ x: startX + c * (SLOT_SIZE + SLOT_GAP), y, row, col: c });
    i += n;
    row++;
  }
  return slots;
}

export async function renderTftCard(canvas, state, set, { THEMES, TIERS }) {
  const theme = THEMES.find((t) => t.id === state.theme) || THEMES[0];
  const tier = TIERS.find((t) => t.id === state.tier) || TIERS[0];
  // state.units is a fixed-length, slot-aligned array (nulls for empty slots) so board position is
  // stable; each filled slot is { id, stars, items } — merge in the champion's static data here.
  const units = state.units.map((u) => {
    if (!u) return null;
    const champ = set.champions.find((c) => c.id === u.id);
    return champ ? { ...champ, stars: u.stars || 1, items: u.items || [] } : null;
  });
  const traits = state.traitSummary || [];
  const itemIds = [...new Set(units.flatMap((u) => u?.items || []))];
  const itemById = new Map(itemIds.map((id) => [id, set.items?.find((i) => i.id === id)]));

  const splashUnit = state.splashUnit ? set.champions.find((c) => c.id === state.splashUnit) : null;
  const [icon, splash, unitIcons, traitIcons, itemIcons] = await Promise.all([
    loadImage(state.iconUpload),
    loadImage(state.bgUpload || splashUnit?.splash),
    Promise.all(units.map((u) => loadImage(u?.icon))),
    Promise.all(traits.map((tr) => loadImage(tr.icon))),
    Promise.all(itemIds.map((id) => loadImage(itemById.get(id)?.icon))).then((imgs) => new Map(itemIds.map((id, i) => [id, imgs[i]]))),
    ensureFonts([state.name, state.hours, state.discord, state.x, state.twitch, state.youtube, state.comment, state.compLevel, ...units.map((u) => u?.name)]),
  ]);

  const off = document.createElement('canvas');
  off.width = CARD_W;
  off.height = CARD_H;
  const ctx = off.getContext('2d');
  ctx.textBaseline = 'alphabetic';

  // Background
  const bgGrad = ctx.createLinearGradient(0, 0, CARD_W, CARD_H);
  bgGrad.addColorStop(0, theme.bg1);
  bgGrad.addColorStop(1, theme.bg2);
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, CARD_W, CARD_H);
  if (splash) {
    const scale = Math.max(CARD_W / splash.width, CARD_H / splash.height) * Number(state.bgZoom || 1);
    const dw = splash.width * scale, dh = splash.height * scale;
    ctx.drawImage(splash, (CARD_W - dw) / 2 + Number(state.bgOffX || 0) * CARD_W, (CARD_H - dh) / 2 + Number(state.bgOffY || 0) * CARD_H, dw, dh);
    const d = Number(state.dim ?? 0.6);
    const shade = ctx.createLinearGradient(0, 0, CARD_W, 0);
    shade.addColorStop(0, hexToRgba(theme.bg1, Math.min(1, d + 0.3)));
    shade.addColorStop(0.55, hexToRgba(theme.bg1, d));
    shade.addColorStop(1, hexToRgba(theme.bg1, Math.max(0, d - 0.25)));
    ctx.fillStyle = shade;
    ctx.fillRect(0, 0, CARD_W, CARD_H);
  } else {
    // Faint hex grid so a plain background isn't flat.
    ctx.strokeStyle = hexToRgba(theme.accent, 0.06);
    ctx.lineWidth = 1;
    const r = 34;
    for (let row = 0; row * r * 1.5 < CARD_H + r; row++) {
      for (let col = 0; col * r * Math.sqrt(3) < CARD_W + r * 2; col++) {
        hexPath(ctx, col * r * Math.sqrt(3) + (row % 2 ? (r * Math.sqrt(3)) / 2 : 0), row * r * 1.5, r);
        ctx.stroke();
      }
    }
  }
  // Frame
  ctx.strokeStyle = hexToRgba(theme.accent, 0.8);
  ctx.lineWidth = 2;
  ctx.strokeRect(20, 20, CARD_W - 40, CARD_H - 40);
  ctx.fillStyle = theme.accent;
  for (const [cx, cy] of [[20, 20], [CARD_W - 20, 20], [20, CARD_H - 20], [CARD_W - 20, CARD_H - 20]]) {
    ctx.beginPath();
    ctx.moveTo(cx, cy - 8); ctx.lineTo(cx + 8, cy); ctx.lineTo(cx, cy + 8); ctx.lineTo(cx - 8, cy);
    ctx.closePath();
    ctx.fill();
  }

  // Icon
  const ix = 60, iy = 56, is = 150;
  ctx.save();
  roundRect(ctx, ix, iy, is, is, 18);
  ctx.fillStyle = theme.panel;
  ctx.fill();
  ctx.clip();
  if (icon) ctx.drawImage(icon, ix, iy, is, is);
  else {
    ctx.fillStyle = theme.accent;
    ctx.font = `800 64px ${FONT_JP}`;
    ctx.textAlign = 'center';
    ctx.fillText((state.name || '?').slice(0, 1), ix + is / 2, iy + is / 2 + 22);
  }
  ctx.restore();
  ctx.strokeStyle = theme.accent;
  ctx.lineWidth = 4;
  roundRect(ctx, ix, iy, is, is, 18);
  ctx.stroke();

  if (state.level) {
    const label = `Lv.${state.level}`;
    ctx.font = `700 20px ${FONT_EN}`;
    const lw = ctx.measureText(label).width + 28;
    const lx = ix + is / 2 - lw / 2, ly = iy + is - 14;
    roundRect(ctx, lx, ly, lw, 30, 15);
    ctx.fillStyle = theme.bg1;
    ctx.fill();
    ctx.strokeStyle = theme.accent;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = theme.text;
    ctx.textAlign = 'center';
    ctx.fillText(label, ix + is / 2, ly + 22);
  }

  // Name + tag
  const nx = 240, nameMax = 600;
  ctx.textAlign = 'left';
  ctx.fillStyle = theme.text;
  ctx.shadowColor = theme.light ? 'transparent' : 'rgba(0,0,0,0.6)';
  ctx.shadowBlur = 8;
  const tagText = state.tag ? ` #${state.tag}` : '';
  ctx.font = `700 30px ${FONT_JP}`;
  const tagW = tagText ? ctx.measureText(tagText).width : 0;
  const nameText = fitText(ctx, state.name || 'サモナー名', nameMax - tagW, 800, 56, 32);
  const nameW = ctx.measureText(nameText).width;
  ctx.fillText(nameText, nx, 118);
  if (tagText) {
    ctx.font = `700 30px ${FONT_JP}`;
    ctx.fillStyle = theme.sub;
    ctx.fillText(tagText, nx + nameW, 118);
  }
  ctx.shadowBlur = 0;
  ctx.shadowColor = 'transparent';

  const line = ctx.createLinearGradient(nx, 0, nx + nameMax, 0);
  line.addColorStop(0, theme.accent);
  line.addColorStop(1, hexToRgba(theme.accent, 0));
  ctx.fillStyle = line;
  ctx.fillRect(nx, 138, nameMax, 2);

  const contacts = [];
  if (state.discord) contacts.push(['DISCORD', state.discord]);
  if (state.x) contacts.push(['X', `@${state.x.replace(/^@/, '')}`]);
  if (state.twitch) contacts.push(['TWITCH', state.twitch]);
  if (state.youtube) contacts.push(['YOUTUBE', `@${state.youtube.replace(/^@/, '')}`]);
  const drawInfo = (label, value, x, y, width) => {
    ctx.font = `700 15px ${FONT_EN}`;
    ctx.fillStyle = theme.accent;
    ctx.fillText(label, x, y);
    const labelW = Math.max(100, ctx.measureText(label).width + 14);
    ctx.fillStyle = theme.text;
    ctx.fillText(fitText(ctx, value, width - labelW - 10, 700, 22, 14), x + labelW, y + 1);
  };
  const rows = [];
  if (state.hours) rows.push([['TIME', state.hours]]);
  if (rows.length + contacts.length <= 3) {
    for (const c of contacts) rows.push([c]);
  } else {
    for (let i = 0; i < contacts.length; i += 2) rows.push(contacts.slice(i, i + 2));
  }
  rows.slice(0, 3).forEach((row, r) => {
    const y = 180 + r * 32;
    const colW = nameMax / row.length;
    row.forEach(([label, value], c) => drawInfo(label, value, nx + c * colW, y, colW));
  });

  // Rank (no TFT-specific emblem art available, so a simple diamond badge + tier text)
  const rcx = 1010;
  ctx.strokeStyle = hexToRgba(theme.accent, 0.6);
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(rcx, 60); ctx.lineTo(rcx + 70, 135); ctx.lineTo(rcx, 210); ctx.lineTo(rcx - 70, 135);
  ctx.closePath();
  ctx.stroke();
  ctx.fillStyle = hexToRgba(theme.accent, 0.12);
  ctx.fill();
  ctx.textAlign = 'center';
  ctx.fillStyle = theme.accent;
  ctx.font = `800 13px ${FONT_EN}`;
  ctx.fillText('TFT RANK', rcx, 100);
  ctx.fillStyle = theme.text;
  const tierLabel = tier.divisions ? `${tier.label} ${state.division}` : tier.label;
  ctx.shadowColor = theme.light ? 'transparent' : 'rgba(0,0,0,0.7)';
  ctx.shadowBlur = 6;
  ctx.font = `700 ${tierLabel.length > 6 ? 22 : 28}px ${FONT_JP}`;
  ctx.fillText(fitText(ctx, tierLabel, 150, 700, 28, 18), rcx, 148);
  ctx.shadowBlur = 0;
  ctx.shadowColor = 'transparent';

  // Favorite comp board
  const boardCx = 600, boardTopY = 300;
  const slots = boardSlots(boardCx, boardTopY, units.length);
  ctx.textAlign = 'left';
  ctx.font = `700 15px ${FONT_EN}`;
  ctx.fillStyle = theme.accent;
  ctx.letterSpacing = '3px';
  ctx.fillText('FAVORITE COMP', boardCx - 188, boardTopY - 70);
  ctx.letterSpacing = '0px';
  const tagBits = [];
  if (state.compLevel) tagBits.push(`Lv.${state.compLevel} を目指す`);
  if (state.compDifficulty) tagBits.push(`難易度: ${state.compDifficulty}`);
  if (tagBits.length) {
    ctx.font = `500 14px ${FONT_JP}`;
    ctx.fillStyle = theme.sub;
    ctx.fillText(tagBits.join('　・　'), boardCx - 188, boardTopY - 48);
  }
  slots.forEach((slot, i) => {
    const champ = units[i];
    const sx = slot.x - SLOT_SIZE / 2, sy = slot.y - SLOT_SIZE / 2;
    roundRect(ctx, sx, sy, SLOT_SIZE, SLOT_SIZE, 14);
    ctx.fillStyle = theme.panel;
    ctx.fill();
    if (champ && unitIcons[i]) {
      ctx.save();
      roundRect(ctx, sx + 2, sy + 2, SLOT_SIZE - 4, SLOT_SIZE - 4, 12);
      ctx.clip();
      const img = unitIcons[i];
      const s = Math.max(SLOT_SIZE / img.width, SLOT_SIZE / img.height);
      ctx.drawImage(img, slot.x - (img.width * s) / 2, slot.y - (img.height * s) / 2, img.width * s, img.height * s);
      ctx.restore();
    }
    roundRect(ctx, sx, sy, SLOT_SIZE, SLOT_SIZE, 14);
    ctx.strokeStyle = champ ? (COST_COLORS[champ.cost] || theme.accent) : hexToRgba(theme.accent, 0.25);
    ctx.lineWidth = champ ? 3 : 1.5;
    ctx.stroke();

    if (champ) {
      // Star level, as gold ★ glyphs above the slot.
      ctx.font = `700 13px ${FONT_EN}`;
      ctx.textAlign = 'center';
      ctx.fillStyle = champ.stars >= 3 ? '#ffd54a' : champ.stars >= 2 ? '#e4e4e4' : hexToRgba(theme.text, 0.6);
      ctx.fillText('★'.repeat(Math.min(3, champ.stars || 1)), slot.x, sy - 8);

      // Up to 3 held items, as small circles tucked under the slot's bottom edge.
      const items = (champ.items || []).slice(0, 3);
      if (items.length) {
        const isz = 20, igap = 2;
        const totalW = items.length * isz + (items.length - 1) * igap;
        let ix2 = slot.x - totalW / 2;
        const iy2 = sy + SLOT_SIZE - 10;
        for (const itemId of items) {
          const img = itemIcons.get(itemId);
          ctx.save();
          ctx.beginPath();
          ctx.arc(ix2 + isz / 2, iy2 + isz / 2, isz / 2, 0, Math.PI * 2);
          ctx.fillStyle = theme.bg1;
          ctx.fill();
          ctx.clip();
          if (img) ctx.drawImage(img, ix2, iy2, isz, isz);
          ctx.restore();
          ctx.beginPath();
          ctx.arc(ix2 + isz / 2, iy2 + isz / 2, isz / 2, 0, Math.PI * 2);
          ctx.strokeStyle = theme.accent;
          ctx.lineWidth = 1.2;
          ctx.stroke();
          ix2 += isz + igap;
        }
      }
    }
  });

  // Trait synergy row
  if (traits.length) {
    const maxY = Math.max(...slots.map((s) => s.y));
    const ty = maxY + SLOT_SIZE / 2 + 46;
    let tx = boardCx - (traits.length * 86) / 2;
    traits.forEach((tr, i) => {
      const img = traitIcons[i];
      roundRect(ctx, tx, ty, 78, 34, 8);
      ctx.fillStyle = theme.panel;
      ctx.fill();
      ctx.strokeStyle = hexToRgba(theme.accent, 0.4);
      ctx.lineWidth = 1;
      ctx.stroke();
      if (img) ctx.drawImage(img, tx + 6, ty + 5, 24, 24);
      ctx.fillStyle = theme.text;
      ctx.font = `700 15px ${FONT_EN}`;
      ctx.textAlign = 'left';
      ctx.fillText(`×${tr.count}`, tx + 38, ty + 23);
      tx += 86;
    });
  }

  // Comment
  if (state.comment) {
    const bx = 60, by = 560, bw = CARD_W - 120, bh = 76;
    roundRect(ctx, bx, by, bw, bh, 14);
    ctx.fillStyle = theme.panel;
    ctx.fill();
    ctx.strokeStyle = hexToRgba(theme.accent, 0.35);
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = theme.accent;
    ctx.fillRect(bx, by + 12, 4, bh - 24);
    ctx.font = `500 22px ${FONT_JP}`;
    ctx.fillStyle = theme.text;
    ctx.textAlign = 'left';
    const lines = wrapLines(ctx, state.comment, bw - 56, 2);
    const lh = 28;
    const startY = by + bh / 2 - ((lines.length - 1) * lh) / 2 + 8;
    lines.forEach((l, i) => ctx.fillText(l, bx + 30, startY + i * lh));
  }

  // Watermark
  ctx.textAlign = 'right';
  ctx.font = `700 13px ${FONT_EN}`;
  ctx.fillStyle = hexToRgba(theme.text, 0.5);
  ctx.fillText(state.showCredit !== false ? 'SUMMONER CARD · summonercard.com' : 'SUMMONER CARD', CARD_W - 32, CARD_H - 30);

  canvas.width = CARD_W;
  canvas.height = CARD_H;
  canvas.getContext('2d').drawImage(off, 0, 0);
}
