(() => {
  'use strict';

  const CFG = window.MONEY_TRACK_CONFIG || {};
  const CLIENT_ID_KEY = 'mt_google_client_id';
  const CACHE_PREFIX = 'mt_hole_cache_v2_';

  const ICONS = {
    salary:    '<rect x="2" y="6" width="20" height="12" rx="2.5"/><circle cx="12" cy="12" r="2.5"/>',
    freelance: '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>',
    discord:   '<path d="M7.5 8.5c2.8-1 6.2-1 9 0l1.5 7.5c-1.5 1-3.2 1.5-5 1.5h-2c-1.8 0-3.5-.5-5-1.5l1.5-7.5z"/><circle cx="9.5" cy="12.5" r="1"/><circle cx="14.5" cy="12.5" r="1"/>',
    cash:      '<rect x="2" y="6" width="20" height="12" rx="2"/><path d="M6 12h.01M18 12h.01"/><circle cx="12" cy="12" r="2.5"/>',
    bank:      '<path d="M3 10h18M5 10v8M9 10v8M15 10v8M19 10v8M2 20h20M12 3l10 5H2l10-5z"/>',
    bom:       '<circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/>',
    meals:     '<path d="M4 3v7a3 3 0 0 0 3 3v8M10 3v7a3 3 0 0 1-3 3M17 3v18M20 3c0 5-3 6-3 9"/>',
    housing:   '<path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5.5v-6.5h-5V21H4a1 1 0 0 1-1-1z"/>',
    travel:    '<path d="M17.8 19.2 16 11l3.5-3.5a2 2 0 1 0-2.8-2.8L13 8.2 4.8 6.4 3 8.2l6.5 3.6-2.5 2.5-2.5-.5-1.2 1.2 3.3 1.9 1.9 3.3 1.2-1.2-.5-2.5 2.5-2.5 3.6 6.5z"/>',
    subs:      '<rect x="2" y="5" width="20" height="14" rx="3"/><path d="m10 9 5 3-5 3z"/>',
    health:    '<path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"/>',
    misc:      '<circle cx="12" cy="12" r="2"/><circle cx="12" cy="5" r="2"/><circle cx="12" cy="19" r="2"/>',
    kametti:   '<path d="M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/>',
    edu:       '<path d="m2 9 10-5 10 5-10 5-10-5z"/><path d="M6 11.5v4.5c0 1.7 2.7 3 6 3s6-1.3 6-3v-4.5"/>',
  };

  const DEFAULT_LEDGER = {
    schemaVersion: 2,
    updatedAt: null,
    incomeSources: [
      { id: 'inc_salary',    name: 'Salary',    icon: 'salary',    color: '#34c759' },
      { id: 'inc_freelance', name: 'Freelance', icon: 'freelance', color: '#5e5ce6' },
      { id: 'inc_discord',   name: 'Discord',   icon: 'discord',   color: '#7b78e8' },
    ],
    accounts: [
      { id: 'acc_cash', name: 'Cash',                icon: 'cash', color: '#eab308', openingBalance: 0 },
      { id: 'acc_sbi',  name: 'SBI',                 icon: 'bank', color: '#007aff', openingBalance: 0 },
      { id: 'acc_bom',  name: 'Bank of Maharashtra', icon: 'bom',  color: '#22c55e', openingBalance: 0 },
    ],
    expenses: [
      { id: 'exp_meals',   name: 'Meals',         icon: 'meals',   color: '#f97316' },
      { id: 'exp_housing', name: 'Housing',       icon: 'housing', color: '#e05a52' },
      { id: 'exp_travel',  name: 'Travel',        icon: 'travel',  color: '#14b8a6' },
      { id: 'exp_subs',    name: 'Subscriptions', icon: 'subs',    color: '#ec4899' },
      { id: 'exp_health',  name: 'Health',        icon: 'health',  color: '#ef4444' },
      { id: 'exp_misc',    name: 'Miscellaneous', icon: 'misc',    color: '#8e8e93' },
      { id: 'exp_kametti', name: 'Kametti',       icon: 'kametti', color: '#a855f7' },
      { id: 'exp_edu',     name: 'Educational',   icon: 'edu',     color: '#eab308' },
    ],
    transactions: [],
  };

  let tokenClient = null, accessToken = null, tokenExpiresAt = 0, currentUser = null, driveFileId = null;
  let ledger = structuredClone(DEFAULT_LEDGER);
  let activeTab = 'transactions';
  let activeMonth = currentYM();
  let accRange = '1m';
  let detailCtx = null; // { kind: 'income'|'account'|'expense', id }
  let detailRange = '1m';
  let txModalState = { editId: null, fromId: '', toId: '', amountStr: '0' };
  let addNodeKind = 'expense';
  let lastDeleted = null, toastTimer = null, pushTimer = null, deferredInstall = null;

  // Formatters
  const inr = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 });
  const fmt = n => `${n < 0 ? '−' : ''}₹${inr.format(Math.abs(Math.round(Number(n) || 0)))}`;
  function fmtDec(n) {
    const v = Number(n) || 0;
    const abs = Math.abs(v);
    const w = Math.floor(abs);
    const d = String(Math.round((abs - w) * 100)).padStart(2, '0');
    return `${v < 0 ? '−' : ''}₹${inr.format(w)}<span class="dec">.${d}</span>`;
  }
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const uid = p => `${p}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  const svgIcon = k => `<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[k] || ICONS.misc}</svg>`;

  function nowParts() {
    const d = new Date();
    const p = n => String(n).padStart(2, '0');
    return { date: `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`, time: `${p(d.getHours())}:${p(d.getMinutes())}` };
  }
  function currentYM() { return nowParts().date.slice(0, 7); }
  function shiftYM(ym, delta) {
    const [y, m] = ym.split('-').map(Number);
    const d = new Date(y, m - 1 + delta, 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  }
  function fmtMonthLong(ym) {
    const [y, m] = ym.split('-').map(Number);
    return new Date(y, m - 1, 1).toLocaleDateString('en-IN', { month: 'short', year: 'numeric' });
  }
  function fmtMonthShort(ym) {
    const [y, m] = ym.split('-').map(Number);
    return new Date(y, m - 1, 1).toLocaleDateString('en-IN', { month: 'short' });
  }
  function fmtDateNice(iso) {
    if (!iso) return '';
    const today = nowParts().date;
    const diff = Math.round((new Date(today + 'T00:00:00') - new Date(iso + 'T00:00:00')) / 86400000);
    if (diff === 0) return 'Today';
    if (diff === 1) return 'Yesterday';
    return new Date(iso + 'T00:00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
  }
  function fmtTime12(hhmm) {
    if (!hhmm || !hhmm.includes(':')) return '';
    const [h, m] = hhmm.split(':');
    const hn = parseInt(h, 10);
    return `${hn % 12 || 12}:${m}${hn >= 12 ? 'pm' : 'am'}`;
  }
  async function sha256Hex(str) {
    const buf = new TextEncoder().encode(str.trim().toLowerCase());
    const d = await crypto.subtle.digest('SHA-256', buf);
    return [...new Uint8Array(d)].map(b => b.toString(16).padStart(2, '0')).join('');
  }

  // ---- Node lookup ----
  function allNodes() {
    return [
      ...ledger.incomeSources.map(x => ({ ...x, kind: 'income' })),
      ...ledger.accounts.map(x => ({ ...x, kind: 'account' })),
      ...ledger.expenses.map(x => ({ ...x, kind: 'expense' })),
    ];
  }
  const getNode = id => allNodes().find(n => n.id === id) || null;

  function inferTxKind(fromId, toId) {
    const f = getNode(fromId), t = getNode(toId);
    if (!f || !t) return 'expense';
    if (f.kind === 'income' && t.kind === 'account') return 'income';
    if (f.kind === 'account' && t.kind === 'expense') return 'expense';
    if (f.kind === 'account' && t.kind === 'account') return 'transfer';
    return 'expense';
  }

  // ---- Normalization (upgrades old schema v1 cleanly to empty v2 if needed) ----
  function normalizeLedger(raw) {
    if (!raw || raw.schemaVersion !== 2) {
      return structuredClone(DEFAULT_LEDGER);
    }
    return {
      schemaVersion: 2,
      updatedAt: raw.updatedAt || new Date().toISOString(),
      incomeSources: Array.isArray(raw.incomeSources) && raw.incomeSources.length ? raw.incomeSources : structuredClone(DEFAULT_LEDGER.incomeSources),
      accounts: Array.isArray(raw.accounts) && raw.accounts.length ? raw.accounts : structuredClone(DEFAULT_LEDGER.accounts),
      expenses: Array.isArray(raw.expenses) && raw.expenses.length ? raw.expenses : structuredClone(DEFAULT_LEDGER.expenses),
      transactions: Array.isArray(raw.transactions) ? raw.transactions : [],
    };
  }

  // ---- Auth & Google Drive Sync ----
  const getClientId = () => (CFG.GOOGLE_CLIENT_ID || localStorage.getItem(CLIENT_ID_KEY) || '').trim();
  function showAuthAlert(msg) { const el = document.getElementById('authAlert'); el.hidden = !msg; el.textContent = msg || ''; }
  function updateAuthMode(forceSetup = false) {
    const cid = getClientId();
    document.getElementById('originValue').textContent = location.origin;
    const setup = forceSetup || !cid;
    document.getElementById('authSetupBox').hidden = !setup;
    document.getElementById('authSignInBox').hidden = setup;
    if (cid) document.getElementById('setupClientIdInput').value = cid;
  }
  function setSyncUI(state, text) {
    const dot = document.getElementById('syncDot');
    dot.className = 'sync-dot' + (state === 'syncing' ? ' syncing' : state === 'error' ? ' error' : '');
    if (state === 'ok') document.getElementById('setLastSync').textContent = text || new Date().toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true });
  }
  function waitForGIS(ms = 8000) {
    return new Promise((res, rej) => {
      const t0 = Date.now();
      const tick = () => {
        if (window.google?.accounts?.oauth2) return res();
        if (Date.now() - t0 > ms) return rej(new Error('Google Sign-In could not load.'));
        setTimeout(tick, 120);
      };
      tick();
    });
  }
  async function triggerSignIn() {
    showAuthAlert('');
    try {
      await waitForGIS();
      tokenClient = google.accounts.oauth2.initTokenClient({
        client_id: getClientId(),
        scope: CFG.GOOGLE_SCOPE || 'openid email profile https://www.googleapis.com/auth/drive',
        callback: async resp => {
          if (resp.error) return showAuthAlert(resp.error_description || resp.error);
          await onToken(resp.access_token, resp.expires_in);
        },
      });
      tokenClient.requestAccessToken({ prompt: '' });
    } catch (e) { showAuthAlert(e.message); }
  }
  async function onToken(tok, expIn = 3500) {
    accessToken = tok; tokenExpiresAt = Date.now() + (expIn - 60) * 1000;
    try {
      const r = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', { headers: { Authorization: `Bearer ${tok}` } });
      const user = await r.json();
      if (!user.email_verified) return revokeAndLock('Google email is not verified.');
      if (CFG.OWNER_EMAIL_HASH && (await sha256Hex(user.email)) !== CFG.OWNER_EMAIL_HASH) {
        return revokeAndLock('Access denied. Locked exclusively to the owner.');
      }
      currentUser = user;
      const c = localStorage.getItem(CACHE_PREFIX + user.email);
      if (c) { try { ledger = normalizeLedger(JSON.parse(c)); } catch {} }
      document.getElementById('setEmail').textContent = user.email;
      document.getElementById('authGate').hidden = true;
      document.getElementById('appShell').hidden = false;
      render();
      await pullFromDrive();
    } catch (e) { showAuthAlert(e.message); }
  }
  function revokeAndLock(msg) {
    try { if (accessToken && window.google?.accounts?.oauth2) google.accounts.oauth2.revoke(accessToken, () => {}); } catch {}
    accessToken = null; tokenExpiresAt = 0; currentUser = null;
    document.getElementById('appShell').hidden = true;
    document.getElementById('authGate').hidden = false;
    updateAuthMode(false); showAuthAlert(msg || '');
  }
  const hasToken = () => {
    if (accessToken && Date.now() < tokenExpiresAt) return true;
    revokeAndLock('Session expired. Tap Continue with Google.');
    return false;
  };
  async function findOrCreateFile() {
    const name = CFG.LEDGER_FILENAME || 'money-track-ledger.json';
    const folder = CFG.DRIVE_FOLDER_ID || '';
    let q = `name='${name}' and trashed=false` + (folder ? ` and '${folder}' in parents` : '');
    let r = await fetch(`https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(q)}&fields=files(id)&pageSize=5`, { headers: { Authorization: `Bearer ${accessToken}` } });
    let d = await r.json();
    if (d.files?.length) return d.files[0].id;
    if (folder) {
      r = await fetch(`https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(`name='${name}' and trashed=false`)}&fields=files(id)&pageSize=5`, { headers: { Authorization: `Bearer ${accessToken}` } });
      d = await r.json();
      if (d.files?.length) return d.files[0].id;
    }
    const meta = { name, mimeType: 'application/json', ...(folder ? { parents: [folder] } : {}) };
    const form = new FormData();
    form.append('metadata', new Blob([JSON.stringify(meta)], { type: 'application/json' }));
    form.append('file', new Blob([JSON.stringify(ledger, null, 2)], { type: 'application/json' }));
    const cr = await fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id', { method: 'POST', headers: { Authorization: `Bearer ${accessToken}` }, body: form });
    return (await cr.json()).id;
  }
  async function pullFromDrive() {
    if (!hasToken()) return;
    setSyncUI('syncing');
    try {
      if (!driveFileId) driveFileId = await findOrCreateFile();
      const r = await fetch(`https://www.googleapis.com/drive/v3/files/${driveFileId}?alt=media`, { headers: { Authorization: `Bearer ${accessToken}` } });
      const data = await r.json();
      ledger = normalizeLedger(data);
      localStorage.setItem(CACHE_PREFIX + currentUser.email, JSON.stringify(ledger));
      render();
      setSyncUI('ok');
    } catch (e) { setSyncUI('error'); showToast('Sync failed: ' + e.message); }
  }
  async function pushToDrive() {
    if (!hasToken()) return;
    setSyncUI('syncing');
    try {
      ledger.updatedAt = new Date().toISOString();
      localStorage.setItem(CACHE_PREFIX + currentUser.email, JSON.stringify(ledger));
      if (!driveFileId) driveFileId = await findOrCreateFile();
      await fetch(`https://www.googleapis.com/upload/drive/v3/files/${driveFileId}?uploadType=media`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(ledger, null, 2),
      });
      setSyncUI('ok');
    } catch { setSyncUI('error'); showToast('Saved locally; Drive offline.'); }
  }
  function commit() {
    ledger.updatedAt = new Date().toISOString();
    if (currentUser?.email) localStorage.setItem(CACHE_PREFIX + currentUser.email, JSON.stringify(ledger));
    render();
    setSyncUI('syncing');
    clearTimeout(pushTimer);
    pushTimer = setTimeout(pushToDrive, 400);
  }

  // ---- Calculations ----
  const sortedTx = list => [...list].sort((a, b) => `${b.date}T${b.time || '00:00'}`.localeCompare(`${a.date}T${a.time || '00:00'}`));
  const monthTx = ym => ledger.transactions.filter(t => t.date.startsWith(ym));

  function accountBalance(accId, upToDate = null) {
    const acc = ledger.accounts.find(a => a.id === accId);
    let bal = Number(acc?.openingBalance) || 0;
    for (const tx of ledger.transactions) {
      if (upToDate && tx.date > upToDate) continue;
      const amt = Number(tx.amount) || 0;
      if (tx.toId === accId) bal += amt;
      if (tx.fromId === accId) bal -= amt;
    }
    return bal;
  }
  function rangeStartDate(rangeKey) {
    const today = new Date(nowParts().date + 'T00:00:00');
    const days = { '7d': 7, '14d': 14, '1m': 30, '3m': 90, '6m': 180 }[rangeKey] || 30;
    const d = new Date(today.getTime() - (days - 1) * 86400000);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }
  function last12Months(endYM) {
    const out = [];
    for (let i = 11; i >= 0; i--) out.push(shiftYM(endYM, -i));
    return out;
  }

  // ---- Render Top-Level ----
  function render() {
    document.getElementById('pageHeading').textContent = activeTab === 'analytics' ? 'Analytics' : activeTab === 'settings' ? 'Settings' : fmtMonthLong(activeMonth);
    document.getElementById('btnPrevMonth').hidden = activeTab !== 'transactions';
    document.getElementById('btnNextMonth').hidden = activeTab !== 'transactions';
    document.getElementById('mainTopbar').hidden = activeTab === 'detail';

    document.querySelectorAll('.view').forEach(v => v.classList.toggle('active', v.id === `view-${activeTab}`));
    document.querySelectorAll('.hole-tab').forEach(t => t.classList.toggle('active', t.dataset.tab === activeTab));

    if (activeTab === 'transactions') renderBoard();
    if (activeTab === 'analytics') renderAnalytics();
    if (activeTab === 'detail') renderDetail();
    if (activeTab === 'settings') renderSettings();
  }

  // ---- Render Drag-and-Drop Board (Image 1!) ----
  function renderBoard() {
    const mList = monthTx(activeMonth);

    // Income totals for activeMonth
    const incTotals = {};
    let totalInc = 0;
    for (const src of ledger.incomeSources) incTotals[src.id] = 0;
    for (const tx of mList) {
      if (tx.kind === 'income') { incTotals[tx.fromId] = (incTotals[tx.fromId] || 0) + Number(tx.amount); totalInc += Number(tx.amount); }
    }
    document.getElementById('totalIncomeHeader').textContent = fmt(totalInc);
    document.getElementById('incomeBody').innerHTML = ledger.incomeSources.map(s => nodeHTML({ ...s, kind: 'income' }, incTotals[s.id] || 0)).join('') + addBtnHTML('income');

    // Accounts (running live total balance)
    let totalAcc = 0;
    const accBals = {};
    for (const a of ledger.accounts) { const b = accountBalance(a.id); accBals[a.id] = b; totalAcc += b; }
    document.getElementById('totalAccountsHeader').textContent = fmt(totalAcc);
    document.getElementById('accountsBody').innerHTML = ledger.accounts.map(a => nodeHTML({ ...a, kind: 'account' }, accBals[a.id] || 0)).join('') + addBtnHTML('account');

    // Expenses totals for activeMonth (with proportional spend ring!)
    const expTotals = {};
    let totalExp = 0;
    for (const e of ledger.expenses) expTotals[e.id] = 0;
    for (const tx of mList) {
      if (tx.kind === 'expense') { expTotals[tx.toId] = (expTotals[tx.toId] || 0) + Number(tx.amount); totalExp += Number(tx.amount); }
    }
    document.getElementById('totalExpensesHeader').textContent = fmt(totalExp);
    document.getElementById('expensesBody').innerHTML = ledger.expenses.map(e => {
      const pct = totalExp > 0 ? Math.min(1, (expTotals[e.id] || 0) / totalExp) : 0;
      return nodeHTML({ ...e, kind: 'expense' }, expTotals[e.id] || 0, pct);
    }).join('') + addBtnHTML('expense');

    // Bind add buttons
    document.querySelectorAll('[data-add-kind]').forEach(b => b.addEventListener('click', () => openAddNode(b.dataset.addKind)));

    // Bind drag & tap interactions
    document.querySelectorAll('.node-item').forEach(bindNodePointer);

    // Recent transactions
    const rec = sortedTx(mList).slice(0, 8);
    document.getElementById('recentCountLabel').textContent = `${mList.length} ${mList.length === 1 ? 'entry' : 'entries'}`;
    const listEl = document.getElementById('homeRecentList');
    listEl.innerHTML = rec.length ? rec.map(txRowHTML).join('') : `<div class="empty-state">No logs yet for ${fmtMonthLong(activeMonth)}. Drag a circle above or tap + to add one.</div>`;
    bindTxRowClicks(listEl);
  }

  function nodeHTML(n, amount, ringPct = 0) {
    const c = 2 * Math.PI * 33;
    const ring = ringPct > 0
      ? `<svg class="node-ring-svg" viewBox="0 0 72 72"><circle cx="36" cy="36" r="33" fill="none" stroke="rgba(255,255,255,0.12)" stroke-width="2.5"/><circle cx="36" cy="36" r="33" fill="none" stroke="#f4f4f6" stroke-width="2.5" stroke-linecap="round" stroke-dasharray="${(ringPct * c).toFixed(1)} ${c.toFixed(1)}" transform="rotate(-90 36 36)"/></svg>`
      : '';
    return `<div class="node-item" data-id="${esc(n.id)}" data-kind="${n.kind}">
      <div class="node-circle" style="background:${n.kind === 'expense' ? '#2e2e32' : n.color}">
        ${ring}${svgIcon(n.icon)}
      </div>
      <div class="node-name">${esc(n.name)}</div>
      <div class="node-amt tabular">${fmt(amount)}</div>
    </div>`;
  }
  function addBtnHTML(kind) {
    return `<button class="node-add-btn" type="button" data-add-kind="${kind}" aria-label="Add ${kind}">
      <div class="node-add-circle"><svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg></div>
      <span class="node-name">Add</span>
    </button>`;
  }

  // ---- Touch-and-Hold Drag (Android/iOS) + Instant Drag (PC Mouse) ----
  let dragState = null;
  function canDrop(srcKind, tgtKind) {
    if (srcKind === 'income' && tgtKind === 'account') return true;
    if (srcKind === 'account' && tgtKind === 'expense') return true;
    if (srcKind === 'account' && tgtKind === 'account') return true;
    return false;
  }

  function startDraggingNode(s, clientX, clientY) {
    if (s.dragging) return;
    s.dragging = true;
    s.el.classList.remove('hold-arming');
    s.el.classList.add('dragging-source');
    document.body.classList.add('is-dragging');
    if (navigator.vibrate) try { navigator.vibrate(25); } catch {}

    const node = getNode(s.id);
    const ghost = document.getElementById('dragGhost');
    ghost.style.background = node.kind === 'expense' ? '#3a3a3f' : node.color;
    ghost.innerHTML = svgIcon(node.icon);
    ghost.style.left = `${clientX}px`;
    ghost.style.top = `${clientY}px`;
    ghost.hidden = false;

    document.querySelectorAll('.node-item').forEach(n => {
      if (n.dataset.id !== s.id && canDrop(s.kind, n.dataset.kind)) n.classList.add('drop-valid');
    });
  }

  function bindNodePointer(el) {
    el.addEventListener('contextmenu', e => e.preventDefault());
    el.addEventListener('pointerdown', e => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      const id = el.dataset.id;
      const kind = el.dataset.kind;
      const isTouch = e.pointerType === 'touch' || e.pointerType === 'pen';
      const s = {
        el, id, kind, isTouch,
        startX: e.clientX, startY: e.clientY,
        lastX: e.clientX, lastY: e.clientY,
        dragging: false, canceled: false,
        pointerId: e.pointerId, targetEl: null, holdTimer: null,
      };
      dragState = s;

      if (isTouch) {
        // Hold for ~450ms to pick up circle; moving earlier scrolls the page cleanly!
        el.classList.add('hold-arming');
        s.holdTimer = setTimeout(() => {
          if (dragState === s && !s.canceled) {
            el.setPointerCapture?.(s.pointerId);
            startDraggingNode(s, s.lastX, s.lastY);
          }
        }, 450);
      } else {
        el.setPointerCapture?.(e.pointerId);
      }

      const onMove = ev => {
        if (!dragState || dragState !== s || ev.pointerId !== s.pointerId) return;
        s.lastX = ev.clientX;
        s.lastY = ev.clientY;
        const dist = Math.hypot(ev.clientX - s.startX, ev.clientY - s.startY);

        if (s.isTouch && !s.dragging) {
          // User scrolled before hold finished → cancel drag so page scrolls smoothly
          if (dist > 10) {
            s.canceled = true;
            clearTimeout(s.holdTimer);
            el.classList.remove('hold-arming');
          }
          return;
        }

        if (!s.isTouch && !s.dragging && dist > 6) {
          startDraggingNode(s, ev.clientX, ev.clientY);
        }

        if (s.dragging) {
          ev.preventDefault();
          const ghost = document.getElementById('dragGhost');
          ghost.style.left = `${ev.clientX}px`;
          ghost.style.top = `${ev.clientY}px`;
          const hit = document.elementsFromPoint(ev.clientX, ev.clientY).find(
            x => x.classList?.contains('node-item') && x.dataset.id !== id && canDrop(kind, x.dataset.kind)
          );
          if (s.targetEl && s.targetEl !== hit) s.targetEl.classList.remove('drop-hover');
          if (hit) hit.classList.add('drop-hover');
          s.targetEl = hit || null;
        }
      };

      const onEnd = ev => {
        if (!dragState || dragState !== s) return;
        clearTimeout(s.holdTimer);
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onEnd);
        window.removeEventListener('pointercancel', onEnd);

        dragState = null;
        el.classList.remove('hold-arming');
        document.body.classList.remove('is-dragging');
        document.getElementById('dragGhost').hidden = true;
        document.querySelectorAll('.node-item').forEach(n => n.classList.remove('dragging-source', 'drop-valid', 'drop-hover'));

        if (s.dragging && s.targetEl) {
          openCreateTx(s.id, s.targetEl.dataset.id);
        } else if (!s.dragging && !s.canceled && ev.type === 'pointerup') {
          openDetail(s.kind, s.id);
        }
      };

      window.addEventListener('pointermove', onMove, { passive: false });
      window.addEventListener('pointerup', onEnd);
      window.addEventListener('pointercancel', onEnd);
    });
  }

  function txRowHTML(tx) {
    const f = getNode(tx.fromId), t = getNode(tx.toId);
    const badgeNode = tx.kind === 'income' ? (f || t) : (t || f);
    const isIn = tx.kind === 'income';
    const isTr = tx.kind === 'transfer';
    const title = isTr ? `${f?.name || 'Account'} → ${t?.name || 'Account'}` : (tx.comment || badgeNode?.name || 'Transaction');
    const sub = `${isTr ? 'Transfer' : `${f?.name || ''} → ${t?.name || ''}`} · ${fmtDateNice(tx.date)}${tx.time ? ' ' + fmtTime12(tx.time) : ''}`;
    return `<div class="tx-row" data-tx-id="${esc(tx.id)}">
      <div class="tx-ico" style="background:${badgeNode?.color || '#3f3f46'}">${svgIcon(badgeNode?.icon || 'misc')}</div>
      <div style="min-width:0">
        <div class="tx-title">${esc(title)}</div>
        <div class="tx-sub">${esc(sub)}</div>
      </div>
      <div class="tx-amt tabular ${isIn ? 'in' : ''}">${isIn ? '+' : isTr ? '' : '−'}${fmt(tx.amount)}</div>
    </div>`;
  }
  function bindTxRowClicks(container) {
    container.querySelectorAll('[data-tx-id]').forEach(el => el.addEventListener('click', () => openEditTx(el.dataset.txId)));
  }

  // ---- Render Main Analytics Tab (Images 5 & 6!) ----
  function renderMonthRibbon(containerId, yearSideId) {
    const months = last12Months(activeMonth);
    document.getElementById(yearSideId).textContent = activeMonth.slice(0, 4);
    const wrap = document.getElementById(containerId);
    wrap.innerHTML = months.map(ym => `<button class="m-pill ${ym === activeMonth ? 'active' : ''}" data-m="${ym}">${fmtMonthShort(ym)}</button>`).join('');
    wrap.querySelectorAll('[data-m]').forEach(b => b.addEventListener('click', () => { activeMonth = b.dataset.m; render(); }));
    wrap.querySelector('.m-pill.active')?.scrollIntoView({ inline: 'end', block: 'nearest' });
  }

  function renderAnalytics() {
    renderMonthRibbon('analyticsMonthRibbon', 'analyticsYearSide');
    const months = last12Months(activeMonth);
    const mList = monthTx(activeMonth);
    const prevList = monthTx(shiftYM(activeMonth, -1));

    const totalBal = ledger.accounts.reduce((s, a) => s + accountBalance(a.id), 0);
    const inc = mList.filter(t => t.kind === 'income').reduce((s, t) => s + Number(t.amount), 0);
    const exp = mList.filter(t => t.kind === 'expense').reduce((s, t) => s + Number(t.amount), 0);
    const pInc = prevList.filter(t => t.kind === 'income').reduce((s, t) => s + Number(t.amount), 0);
    const pExp = prevList.filter(t => t.kind === 'expense').reduce((s, t) => s + Number(t.amount), 0);
    const net = inc - exp;

    document.getElementById('anTotalBalance').innerHTML = fmtDec(totalBal);
    const pctNet = inc > 0 ? Math.round((net / inc) * 100) : 0;
    const dEl = document.getElementById('anBalanceDelta');
    dEl.textContent = `${net >= 0 ? '▲' : '▼'} ${fmt(Math.abs(net))} · ${pctNet}%`;
    dEl.className = 'delta-line' + (net < 0 ? ' down' : '');

    // 12-month line series with Max Income / Max Expense vertical dashed markers
    const series = months.map(ym => {
      const ml = monthTx(ym);
      const mi = ml.filter(t => t.kind === 'income').reduce((s, t) => s + Number(t.amount), 0);
      const me = ml.filter(t => t.kind === 'expense').reduce((s, t) => s + Number(t.amount), 0);
      const endDate = `${ym}-31`;
      const bal = ledger.accounts.reduce((s, a) => s + accountBalance(a.id, endDate), 0);
      return { ym, label: fmtMonthShort(ym), bal, mi, me };
    });
    renderLineChart('anBalanceChart', series, 'bal');

    // Income / Expense capsule bars
    document.getElementById('anIncomeTotal').textContent = fmt(inc);
    document.getElementById('anExpenseTotal').textContent = fmt(exp);
    const iDiff = inc - pInc, eDiff = exp - pExp;
    document.getElementById('anIncomeDelta').textContent = `${iDiff >= 0 ? '▲' : '▼'} ${fmt(Math.abs(iDiff))}`;
    document.getElementById('anExpenseDelta').textContent = `${eDiff >= 0 ? '▲' : '▼'} ${fmt(Math.abs(eDiff))}`;
    const maxIE = Math.max(1, inc, exp);
    document.getElementById('anAvgBars').innerHTML = `
      <div class="ie-bar-col"><div class="ie-capsule" style="height:${Math.round((inc / maxIE) * 100)}%"></div><div class="ie-bar-lbl">Income</div></div>
      <div class="ie-bar-col"><div class="ie-capsule light" style="height:${Math.round((exp / maxIE) * 100)}%"></div><div class="ie-bar-lbl">Expense</div></div>`;

    // 1. Income Analytics (Salary, Freelance, Discord)
    document.getElementById('anIncomeSumLabel').textContent = fmt(inc);
    document.getElementById('anIncomeList').innerHTML = ledger.incomeSources.map(s => {
      const val = mList.filter(t => t.kind === 'income' && t.fromId === s.id).reduce((sum, t) => sum + Number(t.amount), 0);
      const pct = inc > 0 ? Math.round((val / inc) * 100) : 0;
      return barRowHTML('income', s, val, pct);
    }).join('');

    // 2. Accounts Analytics (Cash, SBI, Bank of Maharashtra) — 7D / 14D / 1M / 3M / 6M + Year
    const startDate = rangeStartDate(accRange);
    document.getElementById('accRangeYear').textContent = activeMonth.slice(0, 4);
    const accData = ledger.accounts.map(a => {
      const bal = accountBalance(a.id);
      const inRange = ledger.transactions.filter(t => t.date >= startDate && (t.toId === a.id || t.fromId === a.id));
      const rIn = inRange.filter(t => t.toId === a.id).reduce((s, t) => s + Number(t.amount), 0);
      const rOut = inRange.filter(t => t.fromId === a.id).reduce((s, t) => s + Number(t.amount), 0);
      return { a, bal, rIn, rOut };
    });
    const absSum = accData.reduce((s, x) => s + Math.max(0, x.bal), 0);
    document.getElementById('anAccountsList').innerHTML = accData.map(({ a, bal, rIn, rOut }) => {
      const pct = absSum > 0 ? Math.round((Math.max(0, bal) / absSum) * 100) : 0;
      return `<div class="br-row" data-open-kind="account" data-open-id="${esc(a.id)}">
        <div class="br-top">
          <span class="br-name-wrap"><span class="br-dot" style="background:${a.color}">${svgIcon(a.icon)}</span>${esc(a.name)}</span>
          <span class="br-stat tabular"><b>${pct}%</b> · ${fmt(bal)}</span>
        </div>
        <div class="br-track"><div class="br-fill" style="width:${pct}%;background:${a.color}"></div></div>
        <div class="muted-sm" style="font-size:11.5px">+${fmt(rIn)} in · −${fmt(rOut)} out (${accRange.toUpperCase()})</div>
      </div>`;
    }).join('');

    // 3. Expenditure Analytics (Meals, Kametti, Travel, Subscriptions, Health, Miscellaneous, Educational, Housing)
    document.getElementById('anExpenseSumLabel').textContent = fmt(exp);
    document.getElementById('anExpenseList').innerHTML = ledger.expenses.map(e => {
      const val = mList.filter(t => t.kind === 'expense' && t.toId === e.id).reduce((sum, t) => sum + Number(t.amount), 0);
      const pct = exp > 0 ? Math.round((val / exp) * 100) : 0;
      return barRowHTML('expense', e, val, pct);
    }).join('');

    document.querySelectorAll('[data-open-kind]').forEach(el => {
      el.addEventListener('click', () => openDetail(el.dataset.openKind, el.dataset.openId));
    });
  }

  function barRowHTML(kind, item, val, pct) {
    return `<div class="br-row" data-open-kind="${kind}" data-open-id="${esc(item.id)}">
      <div class="br-top">
        <span class="br-name-wrap"><span class="br-dot" style="background:${item.color}">${svgIcon(item.icon)}</span>${esc(item.name)}</span>
        <span class="br-stat tabular"><b>${pct}%</b> · ${fmt(val)}</span>
      </div>
      <div class="br-track"><div class="br-fill" style="width:${pct}%;background:${item.color}"></div></div>
    </div>`;
  }

  function renderLineChart(containerId, series, field) {
    const W = 380, H = 165, pX = 18, pT = 16, pB = 26;
    const vals = series.map(s => s[field]);
    const min = Math.min(0, ...vals), max = Math.max(100, ...vals), span = (max - min) || 1;
    const xAt = i => pX + (i / Math.max(1, series.length - 1)) * (W - pX * 2);
    const yAt = v => pT + (1 - (v - min) / span) * (H - pT - pB);
    const path = series.map((s, i) => `${i ? 'L' : 'M'}${xAt(i).toFixed(1)},${yAt(s[field]).toFixed(1)}`).join(' ');

    const maxIncIdx = series.reduce((bi, s, i) => s.mi > series[bi].mi ? i : bi, 0);
    const maxExpIdx = series.reduce((bi, s, i) => s.me > series[bi].me ? i : bi, 0);
    const incMarker = series[maxIncIdx].mi > 0 ? `<line x1="${xAt(maxIncIdx)}" y1="${pT}" x2="${xAt(maxIncIdx)}" y2="${H - pB}" stroke="#4ade80" stroke-width="1.2" stroke-dasharray="3 3"/>` : '';
    const expMarker = series[maxExpIdx].me > 0 ? `<line x1="${xAt(maxExpIdx)}" y1="${pT}" x2="${xAt(maxExpIdx)}" y2="${H - pB}" stroke="#f87171" stroke-width="1.2" stroke-dasharray="3 3"/>` : '';
    const labels = series.map((s, i) => `<text x="${xAt(i)}" y="${H - 6}" font-size="9.5" fill="#7c7c82" text-anchor="middle">${s.label}</text>`).join('');
    const last = series.length - 1;
    document.getElementById(containerId).innerHTML = `<svg viewBox="0 0 ${W} ${H}">${expMarker}${incMarker}<path d="${path}" fill="none" stroke="#f4f4f6" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><circle cx="${xAt(last)}" cy="${yAt(vals[last])}" r="3.5" fill="#fff"/>${labels}</svg>`;
  }

  function renderCapsuleBars(containerId, series) {
    const W = 380, H = 152, pX = 12, pB = 24, pT = 12;
    const maxV = Math.max(100, ...series.map(s => s.val));
    const slot = (W - pX * 2) / series.length;
    const bw = Math.min(20, slot - 7);
    const bars = series.map((s, i) => {
      const h = Math.max(s.val > 0 ? 12 : 8, (s.val / maxV) * (H - pT - pB));
      const x = pX + i * slot + (slot - bw) / 2;
      const y = H - pB - h;
      const fill = i === series.length - 1 ? 'url(#capHi)' : 'url(#capLo)';
      return `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${bw}" height="${h.toFixed(1)}" rx="6" fill="${fill}"/><text x="${(x + bw / 2).toFixed(1)}" y="${H - 6}" font-size="9.5" fill="#7c7c82" text-anchor="middle">${s.label}</text>`;
    }).join('');
    document.getElementById(containerId).innerHTML = `<svg viewBox="0 0 ${W} ${H}">
      <defs>
        <linearGradient id="capLo" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#8e8e93"/><stop offset="100%" stop-color="#2c2c30"/></linearGradient>
        <linearGradient id="capHi" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#f4f4f6"/><stop offset="100%" stop-color="#71717a"/></linearGradient>
      </defs>${bars}</svg>`;
  }

  // ---- Per-Item Drill-Down Views (Images 7 & 8!) ----
  function openDetail(kind, id) {
    detailCtx = { kind, id };
    activeTab = 'detail';
    render();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function renderDetail() {
    if (!detailCtx) return;
    const node = getNode(detailCtx.id);
    if (!node) { activeTab = 'transactions'; render(); return; }

    document.getElementById('dtlIcon').style.background = node.color;
    document.getElementById('dtlIcon').innerHTML = svgIcon(node.icon);
    document.getElementById('dtlTitle').textContent = node.name;
    document.getElementById('dtlYearBadge').textContent = activeMonth.slice(0, 4);

    const isAcc = detailCtx.kind === 'account';
    document.getElementById('dtlMonthWrap').hidden = isAcc;
    document.getElementById('dtlAccRangeBar').hidden = !isAcc;
    const months = last12Months(activeMonth);

    if (isAcc) {
      document.querySelectorAll('#dtlAccRangeBar .r-pill').forEach(b => b.classList.toggle('active', b.dataset.drange === detailRange));
      const bal = accountBalance(node.id);
      const start = rangeStartDate(detailRange);
      const list = sortedTx(ledger.transactions.filter(t => t.date >= start && (t.toId === node.id || t.fromId === node.id)));
      const pIn = list.filter(t => t.toId === node.id).reduce((s, t) => s + Number(t.amount), 0);
      const pOut = list.filter(t => t.fromId === node.id).reduce((s, t) => s + Number(t.amount), 0);
      document.getElementById('dtlMetricLabel').textContent = `Current balance (${detailRange.toUpperCase()})`;
      document.getElementById('dtlHeroVal').innerHTML = fmtDec(bal);
      document.getElementById('dtlDelta').textContent = `+${fmt(pIn)} in · −${fmt(pOut)} out`;
      document.getElementById('dtlDelta').className = 'delta-line';

      const series = months.map(ym => ({
        label: fmtMonthShort(ym),
        bal: accountBalance(node.id, `${ym}-31`),
        mi: monthTx(ym).filter(t => t.toId === node.id).reduce((s, t) => s + Number(t.amount), 0),
        me: monthTx(ym).filter(t => t.fromId === node.id).reduce((s, t) => s + Number(t.amount), 0),
      }));
      renderLineChart('dtlChartWrap', series, 'bal');

      document.getElementById('dtlActionBar').innerHTML = `<div class="acc-actions-pill">
        <button class="acc-act-btn" id="daIn"><span>＋</span><span>Income</span></button>
        <button class="acc-act-btn" id="daOut"><span>－</span><span>Expense</span></button>
        <button class="acc-act-btn" id="daTr"><span>↗</span><span>Transfer</span></button>
      </div>`;
      document.getElementById('daIn').addEventListener('click', () => openCreateTx(ledger.incomeSources[0]?.id, node.id));
      document.getElementById('daOut').addEventListener('click', () => openCreateTx(node.id, ledger.expenses[0]?.id));
      document.getElementById('daTr').addEventListener('click', () => {
        const other = ledger.accounts.find(a => a.id !== node.id);
        openCreateTx(node.id, other?.id || node.id);
      });

      const inSeries = series.map(s => s.mi), outSeries = series.map(s => s.me);
      const mkMini = arr => {
        const mx = Math.max(1, ...arr);
        return arr.map((v, i) => `<div class="mini-bar ${i === arr.length - 1 ? 'last' : ''}" style="height:${Math.max(8, Math.round((v / mx) * 100))}%"></div>`).join('');
      };
      document.getElementById('dtlStatsGrid').innerHTML = `
        <div class="dtl-stat-card"><div class="dtl-stat-big tabular">${fmt(pIn)}</div><div class="mini-bars">${mkMini(inSeries)}</div><div class="dtl-stat-lbl">Income (${detailRange.toUpperCase()})</div></div>
        <div class="dtl-stat-card"><div class="dtl-stat-big tabular">${fmt(pOut)}</div><div class="mini-bars">${mkMini(outSeries)}</div><div class="dtl-stat-lbl">Expenses (${detailRange.toUpperCase()})</div></div>`;

      document.getElementById('dtlTxCount').textContent = `${list.length}`;
      const txEl = document.getElementById('dtlTxList');
      txEl.innerHTML = list.length ? list.map(txRowHTML).join('') : `<div class="empty-state">No account transactions yet.</div>`;
      bindTxRowClicks(txEl);
    } else {
      renderMonthRibbon('dtlMonthRibbon', 'dtlYearSide');
      const isInc = detailCtx.kind === 'income';
      const match = t => isInc ? (t.kind === 'income' && t.fromId === node.id) : (t.kind === 'expense' && t.toId === node.id);
      const mList = sortedTx(monthTx(activeMonth).filter(match));
      const allKindMonth = monthTx(activeMonth).filter(t => t.kind === detailCtx.kind).reduce((s, t) => s + Number(t.amount), 0);
      const val = mList.reduce((s, t) => s + Number(t.amount), 0);
      const pct = allKindMonth > 0 ? Math.round((val / allKindMonth) * 100) : 0;

      const series = months.map(ym => ({ label: fmtMonthShort(ym), val: monthTx(ym).filter(match).reduce((s, t) => s + Number(t.amount), 0) }));
      const activeMonthsCount = series.filter(s => s.val > 0).length || 1;
      const avg = series.reduce((s, x) => s + x.val, 0) / activeMonthsCount;

      document.getElementById('dtlMetricLabel').textContent = isInc ? 'Income' : 'Expense';
      document.getElementById('dtlHeroVal').innerHTML = fmtDec(val);
      document.getElementById('dtlDelta').textContent = `${pct}% of ${isInc ? 'total income' : 'total spending'}`;
      document.getElementById('dtlDelta').className = 'delta-line' + (isInc ? '' : ' down');
      renderCapsuleBars('dtlChartWrap', series);

      document.getElementById('dtlActionBar').innerHTML = `<button class="big-record-btn" id="daRecord">＋ Record ${isInc ? 'Income' : 'Expense'}</button>`;
      document.getElementById('daRecord').addEventListener('click', () => {
        if (isInc) openCreateTx(node.id, ledger.accounts[0]?.id);
        else openCreateTx(ledger.accounts[0]?.id, node.id);
      });

      document.getElementById('dtlStatsGrid').innerHTML = `
        <div class="dtl-stat-card"><div class="dtl-stat-big tabular">${pct}%</div><div class="dtl-stat-lbl">Of total ${isInc ? 'income' : 'expenses'}</div></div>
        <div class="dtl-stat-card"><div class="dtl-stat-big tabular">${fmt(avg)}</div><div class="dtl-stat-lbl">Avg. per month</div></div>`;

      document.getElementById('dtlTxCount').textContent = `${mList.length}`;
      const txEl = document.getElementById('dtlTxList');
      txEl.innerHTML = mList.length ? mList.map(txRowHTML).join('') : `<div class="empty-state">No entries logged for ${node.name} in ${fmtMonthLong(activeMonth)}.</div>`;
      bindTxRowClicks(txEl);
    }
  }

  // ---- Create / Edit Modal with Tactile Keypad ----
  function syncModalFlowUI() {
    const f = getNode(txModalState.fromId), t = getNode(txModalState.toId);
    const kind = inferTxKind(txModalState.fromId, txModalState.toId);
    document.getElementById('txModalTitle').textContent = txModalState.editId ? 'Edit Transaction' : kind === 'income' ? 'Create Income' : kind === 'transfer' ? 'Transfer' : 'Create Expense';
    const fc = document.getElementById('flowFromCircle'), tc = document.getElementById('flowToCircle');
    fc.style.background = f?.color || '#3f3f46'; fc.innerHTML = svgIcon(f?.icon || 'misc');
    tc.style.background = t?.color || '#3f3f46'; tc.innerHTML = svgIcon(t?.icon || 'misc');
    document.getElementById('flowFromName').textContent = f?.name || 'From';
    document.getElementById('flowToName').textContent = t?.name || 'To';
  }
  function populateFlowSelects() {
    const opts = allNodes().map(n => `<option value="${esc(n.id)}">${esc(n.name)} (${n.kind})</option>`).join('');
    document.getElementById('selFrom').innerHTML = opts;
    document.getElementById('selTo').innerHTML = opts;
    document.getElementById('selFrom').value = txModalState.fromId;
    document.getElementById('selTo').value = txModalState.toId;
  }
  function updateKeypadDisplay() {
    const el = document.getElementById('kpDigits');
    el.textContent = txModalState.amountStr || '0';
    el.classList.toggle('is-zero', !txModalState.amountStr || txModalState.amountStr === '0');
  }

  function openCreateTx(fromId, toId) {
    const n = nowParts();
    txModalState = { editId: null, fromId: fromId || ledger.accounts[0]?.id, toId: toId || ledger.expenses[0]?.id, amountStr: '0' };
    document.getElementById('txDate').value = n.date;
    document.getElementById('txTime').value = n.time;
    document.getElementById('txComment').value = '';
    document.getElementById('btnDeleteTx').hidden = true;
    populateFlowSelects();
    syncModalFlowUI();
    updateKeypadDisplay();
    document.getElementById('txModal').hidden = false;
  }

  function openEditTx(id) {
    const tx = ledger.transactions.find(t => t.id === id);
    if (!tx) return;
    txModalState = { editId: tx.id, fromId: tx.fromId, toId: tx.toId, amountStr: String(tx.amount) };
    document.getElementById('txDate').value = tx.date;
    document.getElementById('txTime').value = tx.time || '12:00';
    document.getElementById('txComment').value = tx.comment || '';
    document.getElementById('btnDeleteTx').hidden = false;
    populateFlowSelects();
    syncModalFlowUI();
    updateKeypadDisplay();
    document.getElementById('txModal').hidden = false;
  }

  function handleKey(k) {
    let s = txModalState.amountStr || '0';
    if (k === 'back') s = s.length <= 1 ? '0' : s.slice(0, -1);
    else if (k === '.') { if (!s.includes('.')) s += '.'; }
    else { if (s === '0') s = k; else if (s.length < 10) s += k; }
    txModalState.amountStr = s;
    updateKeypadDisplay();
  }

  function saveTxModal() {
    const amt = parseFloat(txModalState.amountStr);
    if (!(amt > 0)) return showToast('Enter an amount greater than 0');
    if (txModalState.fromId === txModalState.toId) return showToast('Choose two different items');
    const kind = inferTxKind(txModalState.fromId, txModalState.toId);
    const payload = {
      id: txModalState.editId || uid('tx'),
      kind,
      fromId: txModalState.fromId,
      toId: txModalState.toId,
      amount: amt,
      date: document.getElementById('txDate').value || nowParts().date,
      time: document.getElementById('txTime').value || nowParts().time,
      comment: document.getElementById('txComment').value.trim(),
    };
    if (txModalState.editId) {
      const i = ledger.transactions.findIndex(t => t.id === txModalState.editId);
      if (i !== -1) ledger.transactions[i] = payload;
      showToast('Updated');
    } else {
      ledger.transactions.push(payload);
      activeMonth = payload.date.slice(0, 7);
      showToast(`Saved ${fmt(amt)}`);
    }
    document.getElementById('txModal').hidden = true;
    commit();
  }

  // ---- Add Custom Income / Account / Expense ----
  function openAddNode(kind) {
    addNodeKind = kind;
    document.getElementById('addNodeTitle').textContent = kind === 'income' ? 'Add Income Source' : kind === 'account' ? 'Add Account' : 'Add Expense Category';
    document.getElementById('newNodeName').value = '';
    document.getElementById('newNodeBal').value = '0';
    document.getElementById('newNodeBalRow').hidden = kind !== 'account';
    document.getElementById('addNodeModal').hidden = false;
    setTimeout(() => document.getElementById('newNodeName').focus(), 40);
  }
  function saveAddNode() {
    const name = document.getElementById('newNodeName').value.trim();
    if (!name) return;
    const palette = ['#3b82f6', '#22c55e', '#f97316', '#a855f7', '#ec4899', '#14b8a6', '#eab308', '#e05a52'];
    const color = palette[Math.floor(Math.random() * palette.length)];
    if (addNodeKind === 'income') ledger.incomeSources.push({ id: uid('inc'), name, icon: 'salary', color });
    else if (addNodeKind === 'account') ledger.accounts.push({ id: uid('acc'), name, icon: 'bank', color, openingBalance: Number(document.getElementById('newNodeBal').value) || 0 });
    else ledger.expenses.push({ id: uid('exp'), name, icon: 'misc', color });
    document.getElementById('addNodeModal').hidden = true;
    commit();
    showToast(`Added ${name}`);
  }

  function renderSettings() {
    document.getElementById('setTxCount').textContent = `${ledger.transactions.length} entries`;
  }

  function showToast(msg, undo = false) {
    clearTimeout(toastTimer);
    document.getElementById('toastMsg').textContent = msg;
    document.getElementById('toastUndo').hidden = !undo;
    document.getElementById('toast').hidden = false;
    toastTimer = setTimeout(() => { document.getElementById('toast').hidden = true; }, undo ? 5000 : 2500);
  }

  function download(name, content, mime) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([content], { type: mime }));
    a.download = name; document.body.appendChild(a); a.click(); a.remove();
  }

  // ---- Events ----
  function bindEvents() {
    document.getElementById('setupClientForm').addEventListener('submit', e => {
      e.preventDefault();
      const cid = document.getElementById('setupClientIdInput').value.trim();
      if (!cid.includes('.apps.googleusercontent.com')) return showAuthAlert('Client ID should end with .apps.googleusercontent.com');
      localStorage.setItem(CLIENT_ID_KEY, cid);
      showAuthAlert(''); updateAuthMode(false);
    });
    document.getElementById('btnCopyOrigin').addEventListener('click', () => {
      navigator.clipboard?.writeText(location.origin);
      document.getElementById('btnCopyOrigin').textContent = 'Copied';
      setTimeout(() => { document.getElementById('btnCopyOrigin').textContent = 'Copy'; }, 1400);
    });
    document.getElementById('btnEditClientId').addEventListener('click', () => updateAuthMode(true));
    document.getElementById('btnGoogleSignIn').addEventListener('click', triggerSignIn);
    document.getElementById('btnSignOut').addEventListener('click', () => revokeAndLock(''));

    // Dock navigation
    document.querySelectorAll('.hole-tab').forEach(b => b.addEventListener('click', () => { activeTab = b.dataset.tab; render(); }));
    document.getElementById('btnPrevMonth').addEventListener('click', () => { activeMonth = shiftYM(activeMonth, -1); render(); });
    document.getElementById('btnNextMonth').addEventListener('click', () => { activeMonth = shiftYM(activeMonth, 1); render(); });
    document.getElementById('btnQuickTransfer').addEventListener('click', () => openCreateTx(ledger.accounts[0]?.id, ledger.expenses[0]?.id));
    document.getElementById('btnSyncTop').addEventListener('click', pullFromDrive);
    document.getElementById('btnDetailBack').addEventListener('click', () => { activeTab = 'transactions'; render(); });

    // Collapse toggles
    document.querySelectorAll('[data-toggle]').forEach(btn => btn.addEventListener('click', () => {
      btn.classList.toggle('collapsed');
      document.getElementById(btn.dataset.toggle).classList.toggle('collapsed');
    }));

    // Range pills
    document.querySelectorAll('#accRangePills .r-pill').forEach(b => b.addEventListener('click', () => {
      accRange = b.dataset.range;
      document.querySelectorAll('#accRangePills .r-pill').forEach(x => x.classList.toggle('active', x === b));
      renderAnalytics();
    }));
    document.querySelectorAll('#dtlAccRangeBar .r-pill').forEach(b => b.addEventListener('click', () => {
      detailRange = b.dataset.drange;
      renderDetail();
    }));

    // Transaction Modal & Keypad
    document.getElementById('btnCloseTx').addEventListener('click', () => { document.getElementById('txModal').hidden = true; });
    document.getElementById('btnConfirmTx').addEventListener('click', saveTxModal);
    document.getElementById('selFrom').addEventListener('change', e => { txModalState.fromId = e.target.value; syncModalFlowUI(); });
    document.getElementById('selTo').addEventListener('change', e => { txModalState.toId = e.target.value; syncModalFlowUI(); });
    document.getElementById('keypad').addEventListener('click', e => {
      const btn = e.target.closest('[data-key]');
      if (btn) handleKey(btn.dataset.key);
    });
    document.getElementById('btnDeleteTx').addEventListener('click', () => {
      const i = ledger.transactions.findIndex(t => t.id === txModalState.editId);
      if (i === -1) return;
      lastDeleted = { item: ledger.transactions[i], idx: i };
      ledger.transactions.splice(i, 1);
      document.getElementById('txModal').hidden = true;
      commit();
      showToast('Deleted', true);
    });
    document.getElementById('toastUndo').addEventListener('click', () => {
      if (!lastDeleted) return;
      ledger.transactions.splice(lastDeleted.idx, 0, lastDeleted.item);
      lastDeleted = null; commit();
      document.getElementById('toast').hidden = true;
    });

    // Keyboard support for PC inside keypad modal
    document.addEventListener('keydown', e => {
      if (!document.getElementById('txModal').hidden && document.activeElement.tagName !== 'INPUT' && document.activeElement.tagName !== 'SELECT') {
        if (/^[0-9.]$/.test(e.key)) handleKey(e.key);
        else if (e.key === 'Backspace') { e.preventDefault(); handleKey('back'); }
        else if (e.key === 'Enter') { e.preventDefault(); saveTxModal(); }
        else if (e.key === 'Escape') document.getElementById('txModal').hidden = true;
      } else if (e.key === 'Escape') {
        document.getElementById('addNodeModal').hidden = true;
        document.getElementById('installModal').hidden = true;
      }
    });

    // Add node modal
    document.getElementById('btnCloseNodeModal').addEventListener('click', () => { document.getElementById('addNodeModal').hidden = true; });
    document.getElementById('btnSaveNode').addEventListener('click', saveAddNode);

    // Settings
    document.getElementById('btnPullDrive').addEventListener('click', pullFromDrive);
    document.getElementById('btnPushDrive').addEventListener('click', pushToDrive);
    document.getElementById('btnExportCsv').addEventListener('click', () => {
      const q = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
      const rows = sortedTx(ledger.transactions).map(t => [t.date, t.time, t.kind, getNode(t.fromId)?.name || '', getNode(t.toId)?.name || '', t.amount, t.comment].map(q).join(','));
      download('money-track-export.csv', ['Date,Time,Type,From,To,Amount,Comment', ...rows].join('\n'), 'text/csv');
    });
    document.getElementById('btnExportJson').addEventListener('click', () => download('money-track-ledger.json', JSON.stringify(ledger, null, 2), 'application/json'));
    document.getElementById('importJsonInput').addEventListener('change', async e => {
      const f = e.target.files?.[0]; if (!f) return;
      try { ledger = normalizeLedger(JSON.parse(await f.text())); commit(); showToast('Imported & synced'); }
      catch (err) { showToast('Invalid JSON: ' + err.message); }
      e.target.value = '';
    });
    document.getElementById('btnClearAllLogs').addEventListener('click', () => {
      if (!confirm('Remove all transaction logs? Your categories and accounts stay intact.')) return;
      ledger.transactions = [];
      commit();
      showToast('All logs cleared');
    });

    // PWA Install
    window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferredInstall = e; document.getElementById('btnInstallFromAuth').hidden = false; });
    const doInstall = () => deferredInstall ? deferredInstall.prompt().finally(() => { deferredInstall = null; }) : (document.getElementById('installModal').hidden = false);
    document.getElementById('btnInstallFromAuth').addEventListener('click', doInstall);
    document.getElementById('btnInstallApp').addEventListener('click', doInstall);
    document.getElementById('btnCloseInstall').addEventListener('click', () => { document.getElementById('installModal').hidden = true; });
  }

  bindEvents();
  updateAuthMode(false);
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    let reloaded = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!reloaded) { reloaded = true; location.reload(); }
    });
    navigator.serviceWorker.register('./sw.js?v=7', { updateViaCache: 'none' })
      .then(reg => reg.update().catch(() => {}))
      .catch(() => {});
  }
})();
