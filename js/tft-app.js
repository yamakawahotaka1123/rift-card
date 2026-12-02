import { DIVISIONS, THEMES, TIERS, availableThemes } from './data.js';
import { COST_COLORS, renderTftCard } from './tft-card.js';
import { BOARD_ROWS, MAX_UNITS, loadTftSet, traitSummary } from './tft-data.js';

const STORAGE_KEY = 'tftcard:v1';
const $ = (sel) => document.querySelector(sel);
const form = $('#form');
const canvas = $('#card');

const DEFAULT_STATE = {
  name: '', tag: '', level: '', iconUpload: '',
  tier: 'UNRANKED', division: 'IV',
  units: Array(MAX_UNITS).fill(null),
  hours: '', discord: '', x: '', twitch: '', youtube: '', comment: '',
  bgUpload: '', splashUnit: '',
  bgOffX: 0, bgOffY: 0, bgZoom: 1, dim: 0.6,
  theme: 'hextech',
  showCredit: true,
};

function loadState() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
    if (saved) {
      const units = Array.isArray(saved.units) ? saved.units.slice(0, MAX_UNITS) : [];
      while (units.length < MAX_UNITS) units.push(null);
      return { ...DEFAULT_STATE, ...saved, units };
    }
  } catch { /* storage unavailable */ }
  return { ...DEFAULT_STATE, units: DEFAULT_STATE.units.slice() };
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
let pickSlot = null;
const UNIT_PAGE = 28;
let pickLimit = UNIT_PAGE;

let renderQueued = false;
function scheduleRender() {
  if (renderQueued || !tftSet) return;
  renderQueued = true;
  requestAnimationFrame(async () => {
    renderQueued = false;
    const renderState = { ...state, traitSummary: traitSummary(tftSet, state.units) };
    await renderTftCard(canvas, renderState, tftSet, { THEMES, TIERS });
    $('#loading').hidden = true;
  });
}

function update(patch) {
  state = { ...state, ...patch };
  saveState();
  renderAll();
}

function renderAll() {
  renderBoard();
  renderTraits();
  renderSplashOptions();
  renderThemes();
  syncForm();
  scheduleRender();
}

function renderBoard() {
  let slot = 0;
  $('#board').innerHTML = BOARD_ROWS.map((n) => {
    const html = Array.from({ length: n }, () => {
      const i = slot++;
      const id = state.units[i];
      const champ = id ? tftSet.champions.find((c) => c.id === id) : null;
      const style = champ ? `--cost:${COST_COLORS[champ.cost] || '#c8aa6e'};background-image:url('${champ.icon}')` : '';
      return `<button type="button" class="hex-slot${champ ? ' filled' : ''}" data-slot="${i}" style="${style}" title="${champ ? champ.name : 'ユニットを追加'}">${
        champ ? `<span class="hex-remove" data-remove="${i}" title="外す">×</span>` : '<span class="hex-plus">+</span>'
      }</button>`;
    }).join('');
    return `<div class="hex-row">${html}</div>`;
  }).join('');
}

function renderTraits() {
  const traits = traitSummary(tftSet, state.units);
  $('#trait-summary').innerHTML = traits.length
    ? traits.map((tr) => `<span class="trait-chip"><img src="${tr.icon}" alt="" loading="lazy">${tr.name} ×${tr.count}</span>`).join('')
    : '<span class="hint">ユニットを2体以上置くと、発動する特性がここに出ます</span>';
}

function renderSplashOptions() {
  const placed = state.units.filter(Boolean).map((id) => tftSet.champions.find((c) => c.id === id)).filter(Boolean);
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

// CommunityDragon throttles/503s when dozens of images are requested at once, so the grid is
// paginated (same technique as the LoL card's summoner-icon picker) instead of rendering every
// unit's <img> up front.
function renderPickerGrid() {
  const q = $('#unit-search').value.trim();
  const used = new Set(state.units.filter(Boolean));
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
  pickLimit = UNIT_PAGE;
  $('#unit-search').value = '';
  renderPickerGrid();
  $('#unit-picker').showModal();
}

$('#unit-picker').addEventListener('scroll', () => {
  if (!$('#unit-grid [data-more]')) return;
  if ($('#unit-picker').scrollTop + $('#unit-picker').clientHeight < $('#unit-picker').scrollHeight - 400) return;
  pickLimit += UNIT_PAGE;
  renderPickerGrid();
});

async function init() {
  populateSelects();
  tftSet = await loadTftSet();
  $('#set-label').textContent = `Set ${tftSet.setNumber} 対応（更新日: ${tftSet.updatedAt}）`;
  renderAll();
}

form.addEventListener('input', (e) => {
  if (e.target.matches('[name]')) update({ [e.target.name]: e.target.value });
});

$('#board').addEventListener('click', (e) => {
  const removeBtn = e.target.closest('[data-remove]');
  if (removeBtn) {
    const units = state.units.slice();
    units[Number(removeBtn.dataset.remove)] = null;
    update({ units });
    return;
  }
  const slotBtn = e.target.closest('[data-slot]');
  if (slotBtn) openPicker(Number(slotBtn.dataset.slot));
});

$('#unit-search').addEventListener('input', () => {
  pickLimit = UNIT_PAGE;
  renderPickerGrid();
});
$('#unit-picker-close').addEventListener('click', () => $('#unit-picker').close());
$('#unit-picker').addEventListener('click', (e) => {
  if (e.target === $('#unit-picker')) $('#unit-picker').close();
});
$('#unit-grid').addEventListener('click', (e) => {
  if (e.target.closest('[data-more]')) {
    pickLimit += UNIT_PAGE;
    renderPickerGrid();
    return;
  }
  const btn = e.target.closest('button[data-id]');
  if (!btn || pickSlot === null) return;
  const id = btn.dataset.id;
  const units = state.units.slice();
  const existing = units.indexOf(id);
  if (existing !== -1) units[existing] = null;
  units[pickSlot] = id;
  update({ units });
  $('#unit-picker').close();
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
  update({ ...DEFAULT_STATE, units: DEFAULT_STATE.units.slice() });
});

$('#btn-download').addEventListener('click', () => {
  const a = document.createElement('a');
  a.download = 'tft-summoner-card.png';
  a.href = canvas.toDataURL('image/png');
  a.click();
  toast('画像を保存しました');
});

init();
