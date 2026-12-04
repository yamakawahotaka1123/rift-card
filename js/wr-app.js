import { DIVISIONS, THEMES, TIERS, availableThemes } from './data.js';
import { renderWrCard } from './wr-card.js';
import { MAX_CHAMPS, WR_ROLES, champSquareUrl, loadChampions } from './wr-data.js';

const STORAGE_KEY = 'wrcard:v1';
const $ = (sel) => document.querySelector(sel);
const form = $('#form');
const canvas = $('#card');

const emptyChamps = () => Array(MAX_CHAMPS).fill(null);

const DEFAULT_STATE = {
  name: '', tag: '', level: '', iconUpload: '',
  tier: 'UNRANKED', division: 'IV',
  role: '',
  champs: emptyChamps(),
  hours: '', discord: '', x: '', twitch: '', youtube: '', comment: '',
  bgUpload: '', splashChamp: '',
  bgOffX: 0, bgOffY: 0, bgZoom: 1, dim: 0.6,
  theme: 'hextech',
  showCredit: true,
};

function loadState() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
    if (saved) {
      const champs = (Array.isArray(saved.champs) ? saved.champs.slice(0, MAX_CHAMPS) : []);
      while (champs.length < MAX_CHAMPS) champs.push(null);
      return { ...DEFAULT_STATE, ...saved, champs };
    }
  } catch { /* storage unavailable */ }
  return { ...DEFAULT_STATE, champs: emptyChamps() };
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
let ctxData = null; // { version, champions }
let pickSlot = null; // champ slot the picker is filling
const PAGE = 40;
let pickLimit = PAGE;

let renderQueued = false;
function scheduleRender() {
  if (renderQueued || !ctxData) return;
  renderQueued = true;
  requestAnimationFrame(async () => {
    renderQueued = false;
    await renderWrCard(canvas, state, ctxData, { THEMES, TIERS });
    $('#loading').hidden = true;
  });
}

function update(patch) {
  state = { ...state, ...patch };
  saveState();
  renderAll();
}

function setChamp(i, id) {
  const champs = state.champs.slice();
  champs[i] = id;
  update({ champs });
}

function renderAll() {
  renderBoard();
  renderSplashOptions();
  renderThemes();
  syncForm();
  scheduleRender();
}

function renderBoard() {
  $('#board').innerHTML = state.champs.map((id, i) => {
    const champ = id && ctxData.champions.find((c) => c.id === id);
    const style = champ ? `background-image:url('${champSquareUrl(ctxData.version, champ.id)}')` : '';
    return `<button type="button" class="unit-slot${champ ? ' filled' : ''}" data-slot="${i}" style="${style}" title="${champ ? champ.name : 'チャンピオンを追加'}">${
      champ ? `<span class="slot-remove" data-remove="${i}" title="外す">×</span>` : '<span class="slot-plus">+</span>'
    }</button>`;
  }).join('');
}

function renderSplashOptions() {
  const placed = state.champs.filter(Boolean).map((id) => ctxData.champions.find((c) => c.id === id)).filter(Boolean);
  const sel = $('#splash-champ');
  sel.innerHTML = '<option value="">背景なし</option>'
    + placed.map((c) => `<option value="${c.id}"${c.id === state.splashChamp ? ' selected' : ''}>${c.name}</option>`).join('');
  if (state.splashChamp && !placed.some((c) => c.id === state.splashChamp)) {
    sel.value = '';
  }
  const hasBg = Boolean(state.bgUpload || (state.splashChamp && placed.some((c) => c.id === state.splashChamp)));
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
  $('#role').innerHTML = '<option value="">未設定</option>' + WR_ROLES.map((r) => `<option value="${r.id}">${r.label}</option>`).join('');
}

// ---------- Champion picker (fills a board slot) ----------

function renderPickerGrid() {
  const q = $('#champ-search').value.trim();
  const used = new Set(state.champs.filter(Boolean));
  const items = ctxData.champions.filter((c) => !q || c.name.includes(q));
  $('#champ-grid').innerHTML = items.slice(0, pickLimit).map((c) => `
    <button type="button" class="${used.has(c.id) ? 'on' : ''}" data-id="${c.id}">
      <img loading="lazy" src="${champSquareUrl(ctxData.version, c.id)}" alt="">
      <span>${c.name}</span>
    </button>`).join('')
    + (items.length > pickLimit ? `<button type="button" class="picker-more" data-more>他 ${items.length - pickLimit} 件を表示</button>` : '')
    || '<p class="picker-empty">見つかりません</p>';
}

function openPicker(slot) {
  pickSlot = slot;
  pickLimit = PAGE;
  $('#champ-search').value = '';
  renderPickerGrid();
  $('#champ-picker').showModal();
}

$('#champ-picker').addEventListener('scroll', () => {
  if (!$('#champ-grid [data-more]')) return;
  if ($('#champ-picker').scrollTop + $('#champ-picker').clientHeight < $('#champ-picker').scrollHeight - 400) return;
  pickLimit += PAGE;
  renderPickerGrid();
});
$('#champ-search').addEventListener('input', () => {
  pickLimit = PAGE;
  renderPickerGrid();
});
$('#champ-picker-close').addEventListener('click', () => $('#champ-picker').close());
$('#champ-picker').addEventListener('click', (e) => {
  if (e.target === $('#champ-picker')) $('#champ-picker').close();
});
$('#champ-grid').addEventListener('click', (e) => {
  if (e.target.closest('[data-more]')) {
    pickLimit += PAGE;
    renderPickerGrid();
    return;
  }
  const btn = e.target.closest('button[data-id]');
  if (!btn || pickSlot === null) return;
  const id = btn.dataset.id;
  const champs = state.champs.slice();
  const existing = champs.findIndex((c) => c === id);
  if (existing !== -1) champs[existing] = null;
  champs[pickSlot] = id;
  update({ champs });
  $('#champ-picker').close();
});

// ---------- Board interaction: empty slot -> picker, filled slot -> remove ----------

$('#board').addEventListener('click', (e) => {
  const removeBtn = e.target.closest('[data-remove]');
  if (removeBtn) {
    setChamp(Number(removeBtn.dataset.remove), null);
    return;
  }
  const slotBtn = e.target.closest('[data-slot]');
  if (!slotBtn) return;
  const i = Number(slotBtn.dataset.slot);
  if (!slotBtn.classList.contains('filled')) openPicker(i);
});

// ---------- Everything else ----------

async function init() {
  populateSelects();
  ctxData = await loadChampions();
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
  update({ bgUpload: await fileToDataUrl(file), splashChamp: '' });
  e.target.value = '';
});
$('#bg-clear').addEventListener('click', () => update({ bgUpload: '', splashChamp: '' }));

function fileToDataUrl(file) {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.readAsDataURL(file);
  });
}

$('#btn-reset').addEventListener('click', () => {
  if (!confirm('入力内容をすべてリセットします。よろしいですか？')) return;
  update({ ...DEFAULT_STATE, champs: emptyChamps() });
});

$('#btn-download').addEventListener('click', () => {
  const a = document.createElement('a');
  a.download = 'wr-summoner-card.png';
  a.href = canvas.toDataURL('image/png');
  a.click();
  toast('画像を保存しました');
});

init();
