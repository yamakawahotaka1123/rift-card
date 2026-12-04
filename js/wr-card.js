// Draws the Wild Rift summoner card onto a canvas. Shares its generic drawing helpers and the
// wrapping champion-slot grid with tft-card.js (neither file imports i18n.js, so reusing them
// here carries none of card.js's language-detection side effects), and its champion/rank art
// comes straight from Data Dragon/Community Dragon like the main LoL card, via wr-data.js.
import { CDRAGON } from './data.js';
import { ensureFonts, fitText, hexToRgba, loadImage, roundRect, boardSlots } from './tft-card.js';
import { champSquareUrl, splashUrl, WR_ROLES } from './wr-data.js';

export const CARD_W = 1200;
export const CARD_H = 675;

const FONT_JP = '"M PLUS 1p", "Hiragino Sans", "Yu Gothic", sans-serif';
const FONT_EN = '"Cinzel", "M PLUS 1p", serif';

// The plain "ranked-emblem" set pads its art inside a huge 1280×720 canvas (fine for a banner,
// useless at badge size); "ranked-mini-crests" is tightly cropped instead. Emerald only shipped
// as an .svg there so far — fine, Image() renders svg directly, and there's no unranked crest
// at either path (Riot doesn't draw one), so that tier just falls back to no image.
const SVG_ONLY_CRESTS = new Set(['EMERALD']);
export const emblemUrl = (tier) => `${CDRAGON}/images/ranked-mini-crests/${tier.toLowerCase()}.${SVG_ONLY_CRESTS.has(tier) ? 'svg' : 'png'}`;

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

const SLOT_SIZE = 72;

export async function renderWrCard(canvas, state, ctxData, { THEMES, TIERS }) {
  const theme = THEMES.find((t) => t.id === state.theme) || THEMES[0];
  const tier = TIERS.find((t) => t.id === state.tier) || TIERS[0];
  const { version, champions } = ctxData;
  const champName = (id) => champions.find((c) => c.id === id)?.name || id;
  const roleLabel = WR_ROLES.find((r) => r.id === state.role)?.label || '';

  const splash = await loadImage(state.bgUpload || (state.splashChamp ? splashUrl(state.splashChamp) : null));
  const [icon, emblem, champIcons] = await Promise.all([
    loadImage(state.iconUpload),
    loadImage(emblemUrl(tier.id)),
    Promise.all(state.champs.map((id) => (id ? loadImage(champSquareUrl(version, id)) : null))),
    ensureFonts([state.name, state.hours, state.discord, state.x, state.twitch, state.youtube, state.comment, ...state.champs.map((id) => id && champName(id))]),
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
  if (state.role) rows.push([['ROLE', roleLabel]]);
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

  // Rank: real Riot ranked emblem (shared art across League titles) + tier/division label.
  const rcx = 1010, remSize = 130, remY = 54;
  ctx.textAlign = 'center';
  ctx.fillStyle = theme.accent;
  ctx.font = `800 13px ${FONT_EN}`;
  ctx.letterSpacing = '3px';
  ctx.fillText('RANK', rcx, remY - 10);
  ctx.letterSpacing = '0px';
  if (emblem) {
    const s = Math.min(remSize / emblem.width, remSize / emblem.height);
    const dw = emblem.width * s, dh = emblem.height * s;
    ctx.drawImage(emblem, rcx - dw / 2, remY + (remSize - dh) / 2, dw, dh);
  }
  ctx.fillStyle = theme.text;
  const tierLabel = tier.divisions ? `${tier.label} ${state.division}` : tier.label;
  ctx.shadowColor = theme.light ? 'transparent' : 'rgba(0,0,0,0.7)';
  ctx.shadowBlur = 6;
  ctx.font = `700 ${tierLabel.length > 6 ? 22 : 26}px ${FONT_JP}`;
  ctx.fillText(fitText(ctx, tierLabel, 170, 700, 26, 18), rcx, remY + remSize + 28);
  ctx.shadowBlur = 0;
  ctx.shadowColor = 'transparent';

  // Favorite champions: a flat wrapping row of rounded-square icons (shared with tft-card.js).
  const boardCx = 600, boardTopY = 320;
  const slots = boardSlots(boardCx, boardTopY, state.champs.length);
  ctx.textAlign = 'left';
  ctx.font = `700 15px ${FONT_EN}`;
  ctx.fillStyle = theme.accent;
  ctx.letterSpacing = '3px';
  ctx.fillText('MAIN CHAMPIONS', boardCx - 188, boardTopY - 46);
  ctx.letterSpacing = '0px';
  slots.forEach((slot, i) => {
    const id = state.champs[i];
    const sx = slot.x - SLOT_SIZE / 2, sy = slot.y - SLOT_SIZE / 2;
    roundRect(ctx, sx, sy, SLOT_SIZE, SLOT_SIZE, 14);
    ctx.fillStyle = theme.panel;
    ctx.fill();
    if (id && champIcons[i]) {
      ctx.save();
      roundRect(ctx, sx + 2, sy + 2, SLOT_SIZE - 4, SLOT_SIZE - 4, 12);
      ctx.clip();
      const img = champIcons[i];
      const s = Math.max(SLOT_SIZE / img.width, SLOT_SIZE / img.height);
      ctx.drawImage(img, slot.x - (img.width * s) / 2, slot.y - (img.height * s) / 2, img.width * s, img.height * s);
      ctx.restore();
    }
    roundRect(ctx, sx, sy, SLOT_SIZE, SLOT_SIZE, 14);
    ctx.strokeStyle = id ? theme.accent : hexToRgba(theme.accent, 0.25);
    ctx.lineWidth = id ? 3 : 1.5;
    ctx.stroke();
  });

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
