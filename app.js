/* ================================================
   WMS LOCATOR v3 — Single Smart Input
   ================================================ */
'use strict';

let allRecords   = [];
let searchResults = [];
let searchVisible = 0;
const PAGE_SIZE   = 20;

// Scanner detection: chars arriving very fast = scanner, slow typing = search
let _lastKeyTime  = 0;
let _scanBuffer   = '';
let _flushTimer   = null;
let _searchTimer  = null;
let _isSearchMode = false;
const SCANNER_GAP = 80;   // ms — gap above this = human typing
const FLUSH_DELAY = 200;  // ms — wait after last char before processing scan

// ── Init ─────────────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {
  document.getElementById('yr').textContent = new Date().getFullYear();
  loadData();
  document.getElementById('mainInput').focus();
});

function loadData() {
  if (typeof INVENTORY_DATA === 'undefined') return;
  allRecords = INVENTORY_DATA;
  document.getElementById('totalCount').textContent = allRecords.length.toLocaleString();
}

// ── GS1 / Barcode Parser ─────────────────────────
function parseBarcode(raw) {
  const s = raw.replace(/\s+/g, '').trim();
  if (!s) return [];
  const cands = new Set([s]);
  // GS1-128/QR: starts with AI "01" + 14-digit GTIN
  if (/^01\d/.test(s) && s.length >= 16) {
    const gtin = s.substring(2, 16);
    cands.add(gtin);
    if (gtin.startsWith('0')) cands.add(gtin.substring(1));
    cands.add(gtin.replace(/^0+/, ''));
  }
  // numeric: try with/without leading zero
  if (/^\d+$/.test(s)) {
    if (s.startsWith('0')) cands.add(s.substring(1));
    else                    cands.add('0' + s);
  }
  return [...cands];
}

function findByCode(raw) {
  for (const c of parseBarcode(raw)) {
    const hits = allRecords.filter(r =>
      r.Barcode === c || r.Material === c ||
      String(r.Barcode) === c || String(r.Material) === c
    );
    if (hits.length) return hits;
  }
  return [];
}

// ── Single smart input handler ────────────────────
function onMainInput(e) {
  const input = document.getElementById('mainInput');
  const val   = input.value;
  const now   = Date.now();
  const gap   = now - _lastKeyTime;
  _lastKeyTime = now;

  toggleClear('mainClear', val);

  if (!val) { resetAll(); return; }

  // Decide: scanner fires chars fast (gap < SCANNER_GAP per char)
  // Manual typing has larger gaps
  const isFastChar = gap < SCANNER_GAP;

  if (isFastChar) {
    // ── SCANNER MODE ──
    clearTimeout(_flushTimer);
    clearTimeout(_searchTimer);
    _scanBuffer = val;            // accumulate (input already has full value)
    switchMode('scan');

    _flushTimer = setTimeout(() => {
      const code = _scanBuffer.trim();
      _scanBuffer = '';
      if (code.length >= 4) {
        processScan(code);
        // Clear input silently so scanner is ready for next item
        input.value = '';
        toggleClear('mainClear', '');
      }
    }, FLUSH_DELAY);

  } else {
    // ── SEARCH MODE ──
    clearTimeout(_flushTimer);
    switchMode('search');
    clearTimeout(_searchTimer);
    if (val.trim().length >= 1) {
      _searchTimer = setTimeout(() => runSearch(val.trim()), 250);
    } else {
      hideSearch();
    }
  }
}

function onMainKey(e) {
  if (e.key === 'Enter') {
    e.preventDefault();
    clearTimeout(_flushTimer);
    clearTimeout(_searchTimer);
    const val = document.getElementById('mainInput').value.trim();
    if (!val) return;

    if (!_isSearchMode) {
      // Treat as scan
      processScan(val);
      document.getElementById('mainInput').value = '';
      toggleClear('mainClear', '');
      _scanBuffer = '';
    } else {
      // Treat as search confirmation (already live-searching; just keep results)
    }
  }
  if (e.key === 'Escape') { clearMain(); }
}

function switchMode(mode) {
  _isSearchMode = (mode === 'search');
  const pill = document.getElementById('modePill');
  const text = document.getElementById('modeText');
  const iconB = document.getElementById('iconBarcode');
  const iconS = document.getElementById('iconSearch');

  if (mode === 'search') {
    pill.classList.add('search-mode');
    text.textContent = 'Search mode';
    iconB.classList.add('hidden');
    iconS.classList.remove('hidden');
  } else {
    pill.classList.remove('search-mode');
    text.textContent = 'Scan mode';
    iconB.classList.remove('hidden');
    iconS.classList.add('hidden');
  }
}

// ── Scan processing ───────────────────────────────
function processScan(raw) {
  const hits = findByCode(raw);
  if (hits.length >= 1) {
    showScanResult(hits[0]);
    clearScanError();
    hideSearch();
  } else {
    showScanError('Not found: ' + raw);
    clearScanResult();
  }
}

function showScanResult(item) {
  document.getElementById('srcName').textContent    = item.Description || '(No description)';
  document.getElementById('srcMatNum').textContent  = 'Material #' + item.Material;
  document.getElementById('srcZone').textContent    = item.Zone    || '—';
  document.getElementById('srcBin').textContent     = item.Bin     || '—';
  document.getElementById('srcWh').textContent      = item.Wh      || '—';
  document.getElementById('srcBarcode').textContent = item.Barcode || '—';

  const wrap = document.getElementById('scanResultWrap');
  wrap.classList.remove('hidden');

  // Flash border
  const card = document.getElementById('scanResultCard');
  card.style.outline = '3px solid #3B82F6';
  card.style.outlineOffset = '0px';
  setTimeout(() => { card.style.outline = ''; }, 500);
}

function clearScanResult() {
  document.getElementById('scanResultWrap').classList.add('hidden');
}

function showScanError(msg) {
  document.getElementById('scanErrorMsg').textContent = msg;
  document.getElementById('scanErrorWrap').classList.remove('hidden');
  clearTimeout(window._errTimer);
  window._errTimer = setTimeout(clearScanError, 3000);
}

function clearScanError() {
  clearTimeout(window._errTimer);
  document.getElementById('scanErrorWrap').classList.add('hidden');
}

// ── Search ────────────────────────────────────────
function runSearch(q) {
  const terms = q.toLowerCase().split(/\s+/).filter(Boolean);
  searchResults = allRecords.filter(r => {
    const h = ((r.Description||'') + ' ' + r.Material + ' ' + r.Barcode).toLowerCase();
    return terms.every(t => h.includes(t));
  });
  searchVisible = Math.min(PAGE_SIZE, searchResults.length);

  document.getElementById('detailWrap').classList.add('hidden');
  document.getElementById('searchSection').classList.remove('hidden');
  document.getElementById('searchCountLabel').textContent =
    searchResults.length === 0
      ? 'No results'
      : searchResults.length.toLocaleString() + ' Result' + (searchResults.length !== 1 ? 's' : '');
  renderSearchList(terms);
}

function renderSearchList(terms) {
  const list = document.getElementById('searchList');
  list.innerHTML = '';

  if (!searchResults.length) {
    list.innerHTML = '<div style="text-align:center;padding:24px 0;font-size:.84rem;color:var(--slate-400);font-weight:500;">No items matched your search.</div>';
    document.getElementById('searchMore').classList.add('hidden');
    return;
  }

  for (let i = 0; i < searchVisible; i++) {
    const r  = searchResults[i];
    const el = document.createElement('div');
    el.className = 'list-item';
    el.onclick   = () => openDetail(r);
    el.innerHTML = `
      <div class="li-icon">
        <svg viewBox="0 0 20 20" fill="none">
          <rect x="3" y="3" width="14" height="14" rx="2.5" stroke="currentColor" stroke-width="1.4"/>
          <path d="M6 7h8M6 10h8M6 13h5" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/>
        </svg>
      </div>
      <div class="li-body">
        <div class="li-name">${highlight(r.Description||'(No description)', terms)}</div>
        <div class="li-meta">
          <span class="chip chip-mat">#${highlight(String(r.Material), terms)}</span>
          <span class="chip chip-zone">Zone ${esc(r.Zone)}</span>
          <span class="chip chip-bin">Bin ${esc(r.Bin)}</span>
        </div>
      </div>
      <div class="li-arrow"><svg viewBox="0 0 14 14" fill="none"><path d="M5 2l5 5-5 5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg></div>`;
    list.appendChild(el);
  }
  document.getElementById('searchMore').classList.toggle('hidden', searchVisible >= searchResults.length);
}

function showMore() {
  searchVisible = Math.min(searchVisible + PAGE_SIZE, searchResults.length);
  const terms = document.getElementById('mainInput').value.trim().toLowerCase().split(/\s+/).filter(Boolean);
  renderSearchList(terms);
}

function hideSearch() {
  document.getElementById('searchSection').classList.add('hidden');
  document.getElementById('detailWrap').classList.add('hidden');
}

// ── Detail ────────────────────────────────────────
function openDetail(item) {
  document.getElementById('detName').textContent    = item.Description || '(No description)';
  document.getElementById('detMatNum').textContent  = 'Material #' + item.Material;
  document.getElementById('detZone').textContent    = item.Zone    || '—';
  document.getElementById('detBin').textContent     = item.Bin     || '—';
  document.getElementById('detWh').textContent      = item.Wh      || '—';
  document.getElementById('detBarcode').textContent = item.Barcode || '—';
  document.getElementById('searchSection').classList.add('hidden');
  document.getElementById('detailWrap').classList.remove('hidden');
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function closeDetail() {
  document.getElementById('detailWrap').classList.add('hidden');
  document.getElementById('searchSection').classList.remove('hidden');
}

// ── Clear / Reset ─────────────────────────────────
function clearMain() {
  document.getElementById('mainInput').value = '';
  toggleClear('mainClear', '');
  resetAll();
  document.getElementById('mainInput').focus();
  switchMode('scan');
}

function resetAll() {
  clearTimeout(_flushTimer);
  clearTimeout(_searchTimer);
  _scanBuffer = '';
  hideSearch();
  clearScanError();
}

// ── Utils ─────────────────────────────────────────
function toggleClear(id, val) {
  document.getElementById(id).classList.toggle('visible', String(val).length > 0);
}

function esc(s) {
  return String(s||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
}

function highlight(text, terms) {
  if (!terms?.length) return esc(text);
  let r = esc(text);
  terms.forEach(t => {
    r = r.replace(new RegExp('(' + t.replace(/[.*+?^${}()|[\]\\]/g,'\\$&') + ')', 'gi'), '<mark>$1</mark>');
  });
  return r;
}
