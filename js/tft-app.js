import { DIVISIONS, THEMES, TIERS, availableThemes } from './data.js';
import { COST_COLORS, renderTftCard } from './tft-card.js';
import { BOARD_ROWS, MAX_UNITS, loadTftSet, traitSummary } from './tft-data.js';

const STORAGE_KEY = 'tftcard:v2';
const $ = (sel) => document.querySelector(sel);
const form = $('#form');
const canvas = $('#card');
const MAX_ITEMS = 3;

const emptyUnits = () => Array(MAX_UNITS).fill(null);

const DEFAULT_STATE = {
  name: '', tag: '', level: '', iconUpload: '',
  tier: 'UNRANKED', division: 'IV',
  units: emptyUnits(),
  compLevel: '', compDifficulty: '',
  hours: '', discord: '', x: '', twitch: '', youtube: '', comment: '',
  bgUpload: '', splashUnit: '',
  bgOffX: 0, bgOffY: 0, bgZoom: 1, dim: 0.6,
  theme: 'hextech',
  showCredit: true,
};

// A filled slot is always { id, stars (1-3), items (up to 3 item ids) }.
function normalizeSlot(raw) {
  if (!raw) return null;
  if (typeof raw === 'string') return { id: raw, stars: 1, items: [] };
  return { id: raw.id, stars: Math.min(3, Math.max(1, raw.stars || 1)), items: (raw.items || []).slice(0, MAX_ITEMS) };
}

function loadState() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
    if (saved) {
      const units = (Array.isArray(saved.units) ? saved.units.slice(0, MAX_UNITS) : []).map(normalizeSlot);
      while (units.length < MAX_UNITS) units.push(null);
      return { ...DEFAULT_STATE, ...saved, units };
    }
  } catch { /* storage unavailable */ }
  return { ...DEFAULT_STATE, units: emptyUnits() };
}

function saveState() {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch { /* storage unavailable */ }
}

function toast(message) {
  const el = $('#toast');
  el.textContent = message;
  el.classList.add('show');
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => el.classList.remove('show'), 3200);
}

let state = loadState();
let tftSet = null;
let pickSlot = null; // board slot the unit picker is filling
let editSlot = null; // board slot the slot-editor dialog is showing
let editItemIndex = null; // which of that slot's item boxes the item picker is filling
const PAGE = 28; // CommunityDragon 503s under a burst of concurrent image requests
let pickLimit = PAGE;
let itemPickLimit = PAGE;

let renderQueued = false;
function scheduleRender() {
  if (renderQueued || !tftSet) return;
  renderQueued = true;
  requestAnimationFrame(async () => {
    renderQueued = false;
    const renderState = { ...state, traitSummary: traitSummary(tftSet, state.units.map((u) => u?.id)) };
    await renderTftCard(canvas, renderState, tftSet, { THEMES, TIERS });
    $('#loading').hidden = true;
  });
}

function update(patch) {
  state = { ...state, ...patch };
  saveState();
  renderAll();
}

function setSlot(i, slot) {
  const units = state.units.slice();
  units[i] = slot;
  update({ units });
}

function renderAll() {
  renderBoard();
  renderTraits();
  renderSplashOptions();
  renderThemes();
  syncForm();
  scheduleRender();
  if (editSlot !== null) renderSlotEditor();
}

function renderBoard() {
  let slot = 0;
  $('#board').innerHTML = BOARD_ROWS.map((n) => {
    const html = Array.from({ length: n }, () => {
      const i = slot++;
      const u = state.units[i];
      const champ = u ? tftSet.champions.find((c) => c.id === u.id) : null;
      const style = champ ? `--cost:${COST_COLORS[champ.cost] || '#c8aa6e'};background-image:url('${champ.icon}')` : '';
      const badges = champ
        ? `<span class="hex-stars">${'★'.repeat(u.stars)}</span>${u.items.length ? `<span class="hex-item-count">🧪${u.items.length}</span>` : ''}`
        : '';
      return `<button type="button" class="hex-slot${champ ? ' filled' : ''}" data-slot="${i}" style="${style}" title="${champ ? champ.name : 'ユニットを追加'}">${
        champ ? `<span class="hex-remove" data-remove="${i}" title="外す">×</span>${badges}` : '<span class="hex-plus">+</span>'
      }</button>`;
    }).join('');
    return `<div class="hex-row">${html}</div>`;
  }).join('');
}

function renderTraits() {
  const traits = traitSummary(tftSet, state.units.map((u) => u?.id));
  $('#trait-summary').innerHTML = traits.length
    ? traits.map((tr) => `<span class="trait-chip"><img src="${tr.icon}" alt="" loading="lazy">${tr.name} ×${tr.count}</span>`).join('')
    : '<span class="hint">ユニットを2体以上置くと、発動する特性がここに出ます</span>';
}

function renderSplashOptions() {
  const placed = state.units.filter(Boolean).map((u) => tftSet.champions.find((c) => c.id === u.id)).filter(Boolean);
  const sel = $('#splash-unit');
  sel.innerHTML = '<option value="">背景なし</option>'
    + placed.map((c) => `<option value="${c.id}"${c.id === state.splashUnit ? ' selected' : ''}>${c.name}</option>`).join('');
  if (state.splashUnit && !placed.some((c) => c.id === state.splashUnit)) {
    sel.value = '';
  }
  const hasBg = Boolean(state.bgUpload || (state.splashUnit && placed.some((c) => c.id === state.splashUnit)));
  $('#splash-controls').hidden = !hasBg;
}

function renderThemes() {
  $('#themes').innerHTML = availableThemes(undefined, state.theme).map((theme) => `
    <button type="button" class="theme" data-theme="${theme.id}" style="--a:${theme.accent};--b:${theme.bg1};--c:${theme.bg2}">
      <i></i><span>${theme.label}</span>
    </button>`).join('');
  for (const b of $('#themes').children) b.classList.toggle('on', b.dataset.theme === state.theme);
}

function syncForm() {
  for (const el of form.querySelectorAll('[name]')) {
    if (document.activeElement === el) continue;
    el.value = state[el.name] ?? '';
  }
  $('#division-field').hidden = !TIERS.find((t) => t.id === state.tier)?.divisions;
  $('#comment-count').textContent = `${[...state.comment].length} / 80`;
  $('#show-credit').checked = state.showCredit !== false;
  $('#icon-btn').innerHTML = state.iconUpload
    ? `<img src="${state.iconUpload}" alt=""><span>変更する</span>`
    : '<span class="empty">画像をアップ</span>';
  $('#icon-clear').hidden = !state.iconUpload;
}

function populateSelects() {
  $('#tier').innerHTML = TIERS.map((t) => `<option value="${t.id}">${t.label}</option>`).join('');
  $('#division').innerHTML = DIVISIONS.map((d) => `<option value="${d}">${d}</option>`).join('');
}

// ---------- Unit picker (fills a board slot) ----------

function renderPickerGrid() {
  const q = $('#unit-search').value.trim();
  const used = new Set(state.units.filter(Boolean).map((u) => u.id));
  const items = tftSet.champions.filter((c) => !q || c.name.includes(q));
  $('#unit-grid').innerHTML = items.slice(0, pickLimit).map((c) => `
    <button type="button" class="${used.has(c.id) ? 'on' : ''}" data-id="${c.id}" style="--cost:${COST_COLORS[c.cost] || '#c8aa6e'}">
      <img loading="lazy" src="${c.icon}" alt="">
      <span>${c.name}</span>
      <em>${c.cost}コスト</em>
    </button>`).join('')
    + (items.length > pickLimit ? `<button type="button" class="picker-more" data-more>他 ${items.length - pickLimit} 件を表示</button>` : '')
    || '<p class="picker-empty">見つかりません</p>';
}

function openPicker(slot) {
  pickSlot = slot;
  pickLimit = PAGE;
  $('#unit-search').value = '';
  renderPickerGrid();
  $('#unit-picker').showModal();
}

$('#unit-picker').addEventListener('scroll', () => {
  if (!$('#unit-grid [data-more]')) return;
  if ($('#unit-picker').scrollTop + $('#unit-picker').clientHeight < $('#unit-picker').scrollHeight - 400) return;
  pickLimit += PAGE;
  renderPickerGrid();
});
$('#unit-search').addEventListener('input', () => {
  pickLimit = PAGE;
  renderPickerGrid();
});
$('#unit-picker-close').addEventListener('click', () => $('#unit-picker').close());
$('#unit-picker').addEventListener('click', (e) => {
  if (e.target === $('#unit-picker')) $('#unit-picker').close();
});
$('#unit-grid').addEventListener('click', (e) => {
  if (e.target.closest('[data-more]')) {
    pickLimit += PAGE;
    renderPickerGrid();
    return;
  }
  const btn = e.target.closest('button[data-id]');
  if (!btn || pickSlot === null) return;
  const id = btn.dataset.id;
  const units = state.units.slice();
  const existing = units.findIndex((u) => u?.id === id);
  if (existing !== -1) units[existing] = null;
  units[pickSlot] = { id, stars: 1, items: [] };
  update({ units });
  $('#unit-picker').close();
});

// ---------- Board interaction: empty hex -> unit picker, filled hex -> slot editor ----------

$('#board').addEventListener('click', (e) => {
  const removeBtn = e.target.closest('[data-remove]');
  if (removeBtn) {
    setSlot(Number(removeBtn.dataset.remove), null);
    return;
  }
  const slotBtn = e.target.closest('[data-slot]');
  if (!slotBtn) return;
  const i = Number(slotBtn.dataset.slot);
  if (slotBtn.classList.contains('filled')) openSlotEditor(i);
  else openPicker(i);
});

// ---------- Slot editor: star level + up to 3 items for one placed unit ----------

function renderSlotEditor() {
  const u = state.units[editSlot];
  const champ = u && tftSet.champions.find((c) => c.id === u.id);
  if (!champ) { $('#slot-editor').close(); return; }
  $('#slot-editor-name').textContent = champ.name;
  $('#slot-editor-icon').src = champ.icon;
  for (const b of $('#slot-stars').children) b.classList.toggle('on', Number(b.dataset.star) <= u.stars);
  $('#slot-items').innerHTML = Array.from({ length: MAX_ITEMS }, (_, i) => {
    const itemId = u.items[i];
    const item = itemId && tftSet.items.find((it) => it.id === itemId);
    return item
      ? `<button type="button" class="item-slot filled" data-item-index="${i}" title="${item.name}"><img src="${item.icon}" alt=""><span class="item-remove" data-item-remove="${i}">×</span></button>`
      : `<button type="button" class="item-slot" data-item-index="${i}" title="アイテムを追加"><span class="hex-plus">+</span></button>`;
  }).join('');
}

function openSlotEditor(i) {
  editSlot = i;
  renderSlotEditor();
  $('#slot-editor').showModal();
}

$('#slot-editor-close').addEventListener('click', () => $('#slot-editor').close());
$('#slot-editor').addEventListener('click', (e) => { if (e.target === $('#slot-editor')) $('#slot-editor').close(); });
$('#slot-editor').addEventListener('close', () => { editSlot = null; });

$('#slot-stars').addEventListener('click', (e) => {
  const btn = e.target.closest('[data-star]');
  if (!btn || editSlot === null) return;
  const u = state.units[editSlot];
  setSlot(editSlot, { ...u, stars: Number(btn.dataset.star) });
});

$('#slot-change-unit').addEventListener('click', () => {
  const slot = editSlot;
  $('#slot-editor').close();
  openPicker(slot);
});
$('#slot-remove-unit').addEventListener('click', () => {
  setSlot(editSlot, null);
  $('#slot-editor').close();
});

$('#slot-items').addEventListener('click', (e) => {
  if (editSlot === null) return;
  const removeBtn = e.target.closest('[data-item-remove]');
  if (removeBtn) {
    const u = state.units[editSlot];
    const itemsArr = u.items.slice();
    itemsArr.splice(Number(removeBtn.dataset.itemRemove), 1);
    setSlot(editSlot, { ...u, items: itemsArr });
    return;
  }
  const slotBtn = e.target.closest('[data-item-index]');
  if (slotBtn) openItemPicker(editSlot, Number(slotBtn.dataset.itemIndex));
});

// ---------- Item picker (fills one of a unit's item boxes) ----------

function renderItemPickerGrid() {
  const q = $('#item-search').value.trim();
  const items = tftSet.items.filter((it) => !q || it.name.includes(q));
  $('#item-grid').innerHTML = items.slice(0, itemPickLimit).map((it) => `
    <button type="button" data-id="${it.id}">
      <img loading="lazy" src="${it.icon}" alt="">
      <span>${it.name}</span>
    </button>`).join('')
    + (items.length > itemPickLimit ? `<button type="button" class="picker-more" data-more>他 ${items.length - itemPickLimit} 件を表示</button>` : '')
    || '<p class="picker-empty">見つかりません</p>';
}

function openItemPicker(slot, itemIndex) {
  editSlot = slot;
  editItemIndex = itemIndex;
  itemPickLimit = PAGE;
  $('#item-search').value = '';
  renderItemPickerGrid();
  $('#item-picker').showModal();
}

$('#item-picker').addEventListener('scroll', () => {
  if (!$('#item-grid [data-more]')) return;
  if ($('#item-picker').scrollTop + $('#item-picker').clientHeight < $('#item-picker').scrollHeight - 400) return;
  itemPickLimit += PAGE;
  renderItemPickerGrid();
});
$('#item-search').addEventListener('input', () => {
  itemPickLimit = PAGE;
  renderItemPickerGrid();
});
$('#item-picker-close').addEventListener('click', () => $('#item-picker').close());
$('#item-picker').addEventListener('click', (e) => { if (e.target === $('#item-picker')) $('#item-picker').close(); });
$('#item-grid').addEventListener('click', (e) => {
  if (e.target.closest('[data-more]')) {
    itemPickLimit += PAGE;
    renderItemPickerGrid();
    return;
  }
  const btn = e.target.closest('button[data-id]');
  if (!btn || editSlot === null || editItemIndex === null) return;
  const u = state.units[editSlot];
  const itemsArr = u.items.slice();
  itemsArr[editItemIndex] = btn.dataset.id;
  setSlot(editSlot, { ...u, items: itemsArr.slice(0, MAX_ITEMS) });
  // The slot editor stayed open underneath; setSlot's renderAll() already refreshed it.
  $('#item-picker').close();
});

// ---------- Everything else ----------

async function init() {
  populateSelects();
  tftSet = await loadTftSet();
  $('#set-label').textContent = `Set ${tftSet.setNumber} 対応（更新日: ${tftSet.updatedAt}）`;
  renderAll();
}

form.addEventListener('input', (e) => {
  if (e.target.matches('[name]')) update({ [e.target.name]: e.target.value });
});

$('#themes').addEventListener('click', (e) => {
  const btn = e.target.closest('[data-theme]');
  if (btn) update({ theme: btn.dataset.theme });
});

$('#icon-upload').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  update({ iconUpload: await fileToDataUrl(file) });
  e.target.value = '';
});
$('#icon-clear').addEventListener('click', () => update({ iconUpload: '' }));

$('#bg-upload').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  update({ bgUpload: await fileToDataUrl(file), splashUnit: '' });
  e.target.value = '';
});
$('#bg-clear').addEventListener('click', () => update({ bgUpload: '', splashUnit: '' }));

function fileToDataUrl(file) {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.readAsDataURL(file);
  });
}

$('#btn-reset').addEventListener('click', () => {
  if (!confirm('入力内容をすべてリセットします。よろしいですか？')) return;
  update({ ...DEFAULT_STATE, units: emptyUnits() });
});

$('#btn-download').addEventListener('click', () => {
  const a = document.createElement('a');
  a.download = 'tft-summoner-card.png';
  a.href = canvas.toDataURL('image/png');
  a.click();
  toast('画像を保存しました');
});

init();
