(() => {
  'use strict';

  const CFG = window.MONEY_TRACK_CONFIG || {};
  const CLIENT_ID_KEY = 'mt_google_client_id';
  const CACHE_PREFIX = 'mt_ledger_cache_';
  const THEME_KEY = 'mt_theme_v3';

  const MONTHS_RANGE = [
    '2026-11', '2026-12',
    '2027-01', '2027-02', '2027-03', '2027-04', '2027-05', '2027-06',
    '2027-07', '2027-08', '2027-09', '2027-10', '2027-11', '2027-12'
  ];

  // Crisp single-weight SVG icons (no noisy emoji icons inside UI badges!)
  const ICONS = {
    home: '<path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5.5v-6.5h-5V21H4a1 1 0 0 1-1-1z"/>',
    food: '<path d="M4 3v7a3 3 0 0 0 3 3v8M10 3v7a3 3 0 0 1-3 3M17 3v18M20 3c0 5-3 6-3 9"/>',
    salary: '<rect x="2" y="6" width="20" height="12" rx="2.5"/><circle cx="12" cy="12" r="2.5"/>',
    discord: '<path d="M7.5 8.5c2.8-1 6.2-1 9 0l1.5 7.5c-1.5 1-3.2 1.5-5 1.5h-2c-1.8 0-3.5-.5-5-1.5l1.5-7.5z"/><circle cx="9.5" cy="12.5" r="1"/><circle cx="14.5" cy="12.5" r="1"/>',
    edu: '<path d="m2 9 10-5 10 5-10 5-10-5z"/><path d="M6 11.5v4.5c0 1.7 2.7 3 6 3s6-1.3 6-3v-4.5"/>',
    asset: '<circle cx="12" cy="12" r="8"/><path d="M12 8v8M9.5 10.5h4a1.5 1.5 0 0 1 0 3h-3a1.5 1.5 0 0 0 0 3h4"/>',
    pc: '<rect x="2" y="4" width="20" height="13" rx="2"/><path d="M8 21h8M12 17v4"/>',
    plugin: '<path d="M9 3v5M15 3v5M6 8h12v4a6 6 0 0 1-12 0V8zM12 18v3"/>',
    kametti: '<path d="M3 10h18M5 10v8M9 10v8M15 10v8M19 10v8M2 20h20M12 3l10 5H2l10-5z"/>',
    travel: '<path d="M17.8 19.2 16 11l3.5-3.5a2 2 0 1 0-2.8-2.8L13 8.2 4.8 6.4 3 8.2l6.5 3.6-2.5 2.5-2.5-.5-1.2 1.2 3.3 1.9 1.9 3.3 1.2-1.2-.5-2.5 2.5-2.5 3.6 6.5z"/>',
    shop: '<path d="M6 8h12l1 12H5L6 8z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/>',
    bills: '<path d="M13 2 4 14h7l-1 8 9-12h-7l1-8z"/>',
    other: '<circle cx="12" cy="12" r="2"/><circle cx="12" cy="5" r="2"/><circle cx="12" cy="19" r="2"/>',
  };

  const CATEGORIES = [
    { name: 'Family / Home',       color: '#e05a52', icon: 'home' },
    { name: 'Food',                color: '#de8b52', icon: 'food' },
    { name: 'Education',           color: '#e3a04f', icon: 'edu' },
    { name: 'Kametti',             color: '#946cd6', icon: 'kametti' },
    { name: 'Gold / Assets',       color: '#4c82f7', icon: 'asset' },
    { name: 'PC & Tech',           color: '#56b672', icon: 'pc' },
    { name: 'Tools & Plugins',     color: '#7b78e8', icon: 'plugin' },
    { name: 'Shopping / Personal', color: '#d86592', icon: 'shop' },
    { name: 'Travel / Commute',    color: '#3eb6a2', icon: 'travel' },
    { name: 'Bills & Utilities',   color: '#d4b445', icon: 'bills' },
    { name: 'Salary',              color: '#4cd964', icon: 'salary' },
    { name: 'Side Income',         color: '#5e5ce6', icon: 'discord' },
    { name: 'Other',               color: '#7a7a82', icon: 'other' },
  ];
  const CAT_MAP = Object.fromEntries(CATEGORIES.map(c => [c.name, c]));

  const EMPTY_LEDGER = {
    schemaVersion: 1,
    updatedAt: null,
    settings: { salary: 0, home: 0, college: 0, kametti: 0 },
    transactions: [],
  };

  let tokenClient = null;
  let accessToken = null;
  let tokenExpiresAt = 0;
  let currentUser = null;
  let driveFileId = null;
  let ledger = structuredClone(EMPTY_LEDGER);

  let currentView = 'home';
  let globalMonth = 'ALL';
  let statsRange = 'all';
  let bubbleFilterCat = null;
  let historyFilter = 'ALL';
  let searchQuery = '';
  let activeDetailId = null;
  let lastDeleted = null;
  let toastTimer = null;
  let pushTimer = null;
  let deferredInstall = null;

  // Formatters (signature muted decimal ".00")
  const inrInt = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 });
  function fmtPartsHTML(n, { sign = false, prefix = '' } = {}) {
    const val = Number(n) || 0;
    const abs = Math.abs(val);
    const whole = Math.floor(abs);
    const dec = String(Math.round((abs - whole) * 100)).padStart(2, '0');
    const s = val < 0 ? '−' : (sign && val > 0 ? '+' : prefix);
    return `${s}₹${inrInt.format(whole)}<span class="dec">.${dec}</span>`;
  }
  const fmtPlain = n => `${n < 0 ? '−' : ''}₹${inrInt.format(Math.abs(Math.round(Number(n) || 0)))}`;
  const esc = s => String(s ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  const uid = () => 'tx_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6);

  function catSvg(name) {
    const key = CAT_MAP[name]?.icon || 'other';
    return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[key]}</svg>`;
  }

  function nowParts() {
    const d = new Date();
    const p = n => String(n).padStart(2, '0');
    return { date: `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`, time: `${p(d.getHours())}:${p(d.getMinutes())}` };
  }
  function fmtTime12(hhmm) {
    if (!hhmm || !hhmm.includes(':')) return '';
    const [hS, mS] = hhmm.split(':');
    const h = parseInt(hS, 10);
    return `${String(h % 12 || 12).padStart(2, '0')}:${mS}${h >= 12 ? 'pm' : 'am'}`;
  }
  function fmtMonthLabel(ym) {
    const [y, m] = ym.split('-').map(Number);
    return new Date(y, m - 1, 1).toLocaleDateString('en-IN', { month: 'short', year: 'numeric' });
  }
  function fmtDateLabel(iso) {
    const { date: today } = nowParts();
    const diff = Math.round((new Date(today + 'T00:00:00') - new Date(iso + 'T00:00:00')) / 86400000);
    if (diff === 0) return 'Today';
    if (diff === 1) return 'Yesterday';
    return new Date(iso + 'T00:00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
  }
  function fmtDateFull(iso) {
    const { date: today } = nowParts();
    const diff = Math.round((new Date(today + 'T00:00:00') - new Date(iso + 'T00:00:00')) / 86400000);
    const full = new Date(iso + 'T00:00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' });
    if (diff === 0) return 'Today';
    if (diff === 1) return 'Yesterday';
    return full;
  }

  async function sha256Hex(str) {
    const buf = new TextEncoder().encode(str.trim().toLowerCase());
    const d = await crypto.subtle.digest('SHA-256', buf);
    return [...new Uint8Array(d)].map(b => b.toString(16).padStart(2, '0')).join('');
  }

  // ---- Theme ----
  function getTheme() { return localStorage.getItem(THEME_KEY) || 'dark'; }
  function applyTheme(t) {
    document.documentElement.setAttribute('data-theme', t);
    document.getElementById('themeLabel').textContent = t === 'dark' ? 'Light' : 'Dark';
    document.getElementById('metaThemeColor').content = t === 'dark' ? '#000000' : '#eef2f9';
  }
  function toggleTheme() {
    const next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
    localStorage.setItem(THEME_KEY, next);
    applyTheme(next);
  }

  // ---- Sync UI ----
  function setSyncUI(state, text) {
    const dot = document.getElementById('syncDot');
    dot.className = 'sync-dot' + (state === 'syncing' ? ' syncing' : state === 'error' ? ' error' : '');
    document.getElementById('syncBadgeSidebar').textContent = text;
    if (state === 'ok') {
      document.getElementById('settingsLastSync').textContent = new Date().toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true });
    }
  }

  // ---- Auth ----
  const getClientId = () => (CFG.GOOGLE_CLIENT_ID || localStorage.getItem(CLIENT_ID_KEY) || '').trim();
  function showAuthAlert(msg) {
    const el = document.getElementById('authAlert');
    el.hidden = !msg;
    el.textContent = msg || '';
  }
  function updateAuthMode(forceSetup = false) {
    const cid = getClientId();
    document.getElementById('originValue').textContent = location.origin;
    const setup = forceSetup || !cid;
    document.getElementById('authSetupBox').hidden = !setup;
    document.getElementById('authSignInBox').hidden = setup;
    if (cid) document.getElementById('setupClientIdInput').value = cid;
  }

  function waitForGIS(ms = 8000) {
    return new Promise((res, rej) => {
      const t0 = Date.now();
      const tick = () => {
        if (window.google?.accounts?.oauth2) return res();
        if (Date.now() - t0 > ms) return rej(new Error('Google Sign-In could not load. Check your connection.'));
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
          if (resp.error) { showAuthAlert(resp.error_description || resp.error); return; }
          await onToken(resp.access_token, resp.expires_in);
        },
      });
      tokenClient.requestAccessToken({ prompt: '' });
    } catch (e) { showAuthAlert(e.message); }
  }

  async function onToken(tok, expIn = 3500) {
    accessToken = tok;
    tokenExpiresAt = Date.now() + (expIn - 60) * 1000;
    try {
      const r = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', { headers: { Authorization: `Bearer ${tok}` } });
      if (!r.ok) throw new Error('Unable to verify Google account.');
      const user = await r.json();
      if (!user.email_verified) return revokeAndLock('Google email is not verified.');
      if (CFG.OWNER_EMAIL_HASH && (await sha256Hex(user.email)) !== CFG.OWNER_EMAIL_HASH) {
        return revokeAndLock('Access denied. This private ledger is locked to its owner.');
      }
      currentUser = user;
      const cached = localStorage.getItem(CACHE_PREFIX + user.email);
      if (cached) { try { ledger = normalizeLedger(JSON.parse(cached)); } catch {} }

      const pic = user.picture || './icons/icon-192.png';
      document.getElementById('userAvatar').src = pic;
      document.getElementById('mobileAvatar').src = pic;
      document.getElementById('userName').textContent = user.name || 'Owner';
      document.getElementById('userEmail').textContent = user.email;
      document.getElementById('settingsEmail').textContent = user.email;
      document.getElementById('authGate').hidden = true;
      document.getElementById('appShell').hidden = false;

      populateSelects();
      render();
      await pullFromDrive();

      const q = new URLSearchParams(location.search).get('quick');
      if (q) openPreset(q);
    } catch (e) {
      showAuthAlert(e.message);
      setSyncUI('error', 'Sync error');
    }
  }

  function revokeAndLock(msg) {
    try { if (accessToken && window.google?.accounts?.oauth2) google.accounts.oauth2.revoke(accessToken, () => {}); } catch {}
    accessToken = null; tokenExpiresAt = 0; currentUser = null;
    document.getElementById('appShell').hidden = true;
    document.getElementById('authGate').hidden = false;
    updateAuthMode(false);
    showAuthAlert(msg || '');
  }

  const hasValidToken = () => {
    if (accessToken && Date.now() < tokenExpiresAt) return true;
    revokeAndLock('Session expired. Tap Continue with Google to reconnect.');
    return false;
  };

  function normalizeLedger(d) {
    return {
      schemaVersion: 1,
      updatedAt: d?.updatedAt || new Date().toISOString(),
      settings: {
        salary: Number(d?.settings?.salary) || 0,
        home: Number(d?.settings?.home) || 0,
        college: Number(d?.settings?.college) || 0,
        kametti: Number(d?.settings?.kametti) || 0,
      },
      transactions: Array.isArray(d?.transactions) ? d.transactions : [],
    };
  }

  async function findOrCreateDriveFile() {
    const name = CFG.LEDGER_FILENAME || 'money-track-ledger.json';
    const folder = CFG.DRIVE_FOLDER_ID || '';
    let q = `name='${name}' and trashed=false` + (folder ? ` and '${folder}' in parents` : '');
    let r = await fetch(`https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(q)}&fields=files(id,name)&pageSize=5`, { headers: { Authorization: `Bearer ${accessToken}` } });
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
    const cr = await fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id', {
      method: 'POST', headers: { Authorization: `Bearer ${accessToken}` }, body: form,
    });
    if (!cr.ok) throw new Error('Could not create Drive file.');
    return (await cr.json()).id;
  }

  async function pullFromDrive() {
    if (!hasValidToken()) return;
    setSyncUI('syncing', 'Syncing');
    try {
      if (!driveFileId) driveFileId = await findOrCreateDriveFile();
      const r = await fetch(`https://www.googleapis.com/drive/v3/files/${driveFileId}?alt=media`, { headers: { Authorization: `Bearer ${accessToken}` } });
      if (!r.ok) throw new Error('Drive read failed');
      ledger = normalizeLedger(await r.json());
      if (currentUser?.email) localStorage.setItem(CACHE_PREFIX + currentUser.email, JSON.stringify(ledger));
      populateSelects();
      render();
      setSyncUI('ok', 'Synced');
    } catch (e) { setSyncUI('error', 'Offline'); showToast(e.message); }
  }

  async function pushToDrive() {
    if (!hasValidToken()) return;
    setSyncUI('syncing', 'Saving');
    try {
      ledger.updatedAt = new Date().toISOString();
      if (currentUser?.email) localStorage.setItem(CACHE_PREFIX + currentUser.email, JSON.stringify(ledger));
      if (!driveFileId) driveFileId = await findOrCreateDriveFile();
      const r = await fetch(`https://www.googleapis.com/upload/drive/v3/files/${driveFileId}?uploadType=media`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(ledger, null, 2),
      });
      if (!r.ok) throw new Error('Drive save failed');
      setSyncUI('ok', 'Synced');
    } catch (e) { setSyncUI('error', 'Retry'); showToast('Saved locally; Drive offline.'); }
  }

  function commit() {
    ledger.updatedAt = new Date().toISOString();
    if (currentUser?.email) localStorage.setItem(CACHE_PREFIX + currentUser.email, JSON.stringify(ledger));
    populateSelects();
    render();
    setSyncUI('syncing', 'Saving');
    clearTimeout(pushTimer);
    pushTimer = setTimeout(pushToDrive, 450);
  }

  // ---- Analytics ----
  const sortedTx = list => [...list].sort((a, b) => `${b.date}T${b.time || '00:00'}`.localeCompare(`${a.date}T${a.time || '00:00'}`));
  function calcMetrics(list) {
    let income = 0, expense = 0, food = 0, foodCount = 0, assets = 0, kametti = 0, discordIn = 0, discordOut = 0;
    const cats = {};
    for (const tx of list) {
      const a = Number(tx.amount) || 0;
      if (tx.type === 'Income') {
        income += a;
        if (tx.source === 'Discord Server') discordIn += a;
      } else {
        if (tx.source === 'Discord Server') discordOut += a;
        cats[tx.category] = (cats[tx.category] || 0) + a;
        if (tx.type === 'Expense') { expense += a; if (tx.category === 'Food') { food += a; foodCount++; } }
        else if (tx.type === 'Asset') assets += a;
        else if (tx.type === 'Savings / Kametti') kametti += a;
      }
    }
    const outflow = expense + assets + kametti;
    const cashLeft = income - outflow;
    const netWorth = cashLeft + kametti + assets;
    const keptPct = income > 0 ? Math.max(0, Math.min(100, Math.round((netWorth / income) * 100))) : 0;
    const outcomePct = income > 0 ? Math.min(100, Math.max(0, (outflow / income) * 100)) : 0;
    return { income, expense, food, foodCount, assets, kametti, outflow, cashLeft, netWorth, keptPct, outcomePct, discordIn, discordOut, cats };
  }

  // ---- Render Helpers ----
  function populateSelects() {
    document.getElementById('txCategory').innerHTML = CATEGORIES.map(c => `<option value="${esc(c.name)}">${esc(c.name)}</option>`).join('');
    const months = new Set(MONTHS_RANGE);
    for (const tx of ledger.transactions) if (tx.date) months.add(tx.date.slice(0, 7));
    const ordered = [...months].sort();
    const sel = document.getElementById('globalMonthSelect');
    sel.innerHTML = `<option value="ALL">All Time</option>` + ordered.map(m => `<option value="${m}">${fmtMonthLabel(m)}</option>`).join('');
    sel.value = globalMonth;
  }

  function updateHeader() {
    const titles = {
      home: currentUser?.name?.split(' ')[0] || 'Owner',
      stats: 'Statistics',
      history: 'History',
      plan: 'Monthly Plan',
      settings: 'Settings',
    };
    const subs = {
      home: 'Hey there!',
      stats: 'Breakdown by category',
      history: 'Every timestamped entry',
      plan: 'Nov 2026 to Dec 2027',
      settings: 'Account & Drive sync',
    };
    document.getElementById('pageTitle').textContent = titles[currentView];
    document.getElementById('greetSub').textContent = subs[currentView];
  }

  function render() {
    updateHeader();
    const filtered = globalMonth === 'ALL' ? ledger.transactions : ledger.transactions.filter(t => t.date.startsWith(globalMonth));
    const allM = calcMetrics(ledger.transactions);
    renderHome(filtered, allM);
    renderStats();
    renderHistory(filtered);
    renderPlan();
    renderSettings();
  }

  function renderHome(filtered, allM) {
    const m = calcMetrics(filtered);
    document.getElementById('heroPeriodLabel').textContent = globalMonth === 'ALL' ? 'All Time Balance:' : `${fmtMonthLabel(globalMonth)}:`;
    document.getElementById('heroBalance').innerHTML = fmtPartsHTML(m.netWorth);
    document.getElementById('ratioIncomeVal').innerHTML = fmtPartsHTML(m.income);
    document.getElementById('ratioOutcomeVal').innerHTML = fmtPartsHTML(m.outflow);

    // Nested cobalt outcome block scaled proportionally inside Income block
    const boxW = m.income > 0 ? Math.max(40, Math.min(100, m.outcomePct)) : (m.outflow > 0 ? 100 : 42);
    document.getElementById('ratioOutcomeBox').style.width = `${boxW}%`;

    renderSparkline(filtered);
    renderScoreRing(m);

    document.getElementById('scoreDeltaText').textContent = `${m.keptPct}% kept`;
    document.getElementById('scoreAmount').innerHTML = fmtPartsHTML(m.cashLeft);
    document.getElementById('scoreRange').textContent = `Cash left · ${fmtPlain(m.kametti)} Kametti · ${fmtPlain(m.assets)} Assets`;

    document.getElementById('tileFoodVal').innerHTML = fmtPartsHTML(m.food);
    document.getElementById('tileFoodSub').textContent = `${m.foodCount} ${m.foodCount === 1 ? 'entry' : 'entries'}`;
    document.getElementById('tileAssetsVal').innerHTML = fmtPartsHTML(m.assets);
    document.getElementById('tileKamettiVal').innerHTML = fmtPartsHTML(m.kametti);

    const recent = sortedTx(filtered).slice(0, 5);
    const listEl = document.getElementById('recentTxList');
    listEl.innerHTML = recent.length ? recent.map(txRowHTML).join('') : `<div class="empty-state">No entries yet. Tap + to log your first rupee.</div>`;
    bindTxClicks(listEl);

    const dNet = allM.discordIn - allM.discordOut;
    document.getElementById('discordStrip').innerHTML = `
      <div class="pool-left">
        <div class="cat-circle" style="background:var(--c-plugin)">${catSvg('Side Income')}</div>
        <div>
          <div class="pool-title">Discord Server Pool</div>
          <div class="pool-sub">${fmtPlain(allM.discordIn)} in, ${fmtPlain(allM.discordOut)} out</div>
        </div>
      </div>
      <div class="pool-val tabular" style="color:${dNet >= 0 ? 'var(--green)' : 'var(--c-food)'}">${fmtPartsHTML(dNet, { sign: true })}</div>
    `;
  }

  function renderSparkline(list) {
    const asc = [...list].sort((a, b) => `${a.date}T${a.time || '00:00'}`.localeCompare(`${b.date}T${b.time || '00:00'}`));
    let running = 0;
    const pts = asc.length ? asc.map(t => { running += (t.type === 'Income' ? Number(t.amount) : -Number(t.amount)); return running; }) : [0, 0];
    if (pts.length === 1) pts.unshift(0);
    const min = Math.min(...pts), max = Math.max(...pts), span = (max - min) || 1;
    const W = 140, H = 36;
    const coords = pts.map((v, i) => [((i / (pts.length - 1)) * W).toFixed(1), (H - 4 - ((v - min) / span) * (H - 8)).toFixed(1)]);
    const d = coords.map((p, i) => `${i ? 'L' : 'M'}${p[0]},${p[1]}`).join(' ');
    const area = `${d} L${W},${H} L0,${H} Z`;
    document.getElementById('sparklineWrap').innerHTML = `
      <svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">
        <defs><linearGradient id="spGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#2e64ff" stop-opacity="0.32"/>
          <stop offset="100%" stop-color="#2e64ff" stop-opacity="0"/>
        </linearGradient></defs>
        <path d="${area}" fill="url(#spGrad)"/>
        <path d="${d}" fill="none" stroke="#4c82f7" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
      </svg>`;
  }

  function renderScoreRing(m) {
    const pct = m.keptPct;
    const assetPct = m.income > 0 ? Math.min(100, Math.round(((m.assets + m.kametti) / m.income) * 100)) : 0;
    const c1 = 2 * Math.PI * 40;
    const c2 = 2 * Math.PI * 28;
    const d1 = (pct / 100) * c1;
    const d2 = (assetPct / 100) * c2;
    document.getElementById('scoreRing').innerHTML = `
      <svg viewBox="0 0 108 108" width="108" height="108">
        <defs>
          <linearGradient id="arc1" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#8b5cf6"/><stop offset="100%" stop-color="#ec4899"/></linearGradient>
          <linearGradient id="arc2" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#f472b6"/><stop offset="100%" stop-color="#a855f7"/></linearGradient>
        </defs>
        <circle cx="54" cy="54" r="40" fill="none" stroke="var(--surface-2)" stroke-width="11"/>
        <circle cx="54" cy="54" r="40" fill="none" stroke="url(#arc1)" stroke-width="11" stroke-linecap="round"
          stroke-dasharray="${d1} ${c1}" transform="rotate(-90 54 54)"/>
        <circle cx="54" cy="54" r="28" fill="none" stroke="var(--surface-2)" stroke-width="9"/>
        <circle cx="54" cy="54" r="28" fill="none" stroke="url(#arc2)" stroke-width="9" stroke-linecap="round"
          stroke-dasharray="${d2} ${c2}" transform="rotate(-90 54 54)"/>
        <text x="54" y="58" text-anchor="middle" fill="var(--text)" font-size="12" font-weight="700">${pct}%</text>
      </svg>`;
  }

  function filterByStatsRange(list) {
    if (statsRange === 'all') return list;
    const today = new Date(nowParts().date + 'T00:00:00');
    const days = statsRange === 'week' ? 7 : statsRange === 'month' ? 31 : 366;
    return list.filter(t => (today - new Date(t.date + 'T00:00:00')) / 86400000 <= days);
  }

  function renderStats() {
    const list = filterByStatsRange(ledger.transactions);
    const m = calcMetrics(list);
    const entries = Object.entries(m.cats).sort((a, b) => b[1] - a[1]);
    const total = m.outflow;

    document.getElementById('statsTotalLbl').textContent = bubbleFilterCat ? `${bubbleFilterCat} total` : 'Total costs';
    document.getElementById('statsTotalVal').innerHTML = fmtPartsHTML(bubbleFilterCat ? (m.cats[bubbleFilterCat] || 0) : total);
    document.getElementById('btnClearBubbleFilter').hidden = !bubbleFilterCat;

    // Signature Proportional Bubble Cluster SVG
    const stage = document.getElementById('bubbleCluster');
    if (!entries.length || !total) {
      stage.innerHTML = `<div class="empty-state" style="padding-top:110px">No spending logged in this range.</div>`;
    } else {
      const top = entries.slice(0, 6);
      const maxAmt = top[0][1];
      const cx = 170, cy = 140;
      const nodes = top.map(([name, val], i) => {
        const ratio = Math.sqrt(val / maxAmt);
        const r = i === 0 ? 64 : Math.max(24, Math.min(48, 22 + ratio * 30));
        return { name, val, r, color: CAT_MAP[name]?.color || '#7a7a82' };
      });
      // Deterministic clean orbit packing around center hero bubble
      nodes[0].x = cx; nodes[0].y = cy;
      const angles = [-2.35, -0.35, 1.05, 2.45, -1.35];
      for (let i = 1; i < nodes.length; i++) {
        const a = angles[(i - 1) % angles.length];
        const dist = nodes[0].r + nodes[i].r + 9;
        nodes[i].x = cx + Math.cos(a) * dist;
        nodes[i].y = cy + Math.sin(a) * dist;
      }

      const svgNodes = nodes.map(n => {
        const dim = bubbleFilterCat && bubbleFilterCat !== n.name ? ' dimmed' : '';
        const iconSize = Math.max(18, Math.round(n.r * 0.62));
        return `<g class="bubble-node${dim}" data-bubble="${esc(n.name)}">
          <circle cx="${n.x.toFixed(1)}" cy="${n.y.toFixed(1)}" r="${n.r.toFixed(1)}" fill="${n.color}"/>
          <g transform="translate(${(n.x - iconSize / 2).toFixed(1)}, ${(n.y - iconSize / 2).toFixed(1)}) scale(${(iconSize / 24).toFixed(3)})"
             fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            ${ICONS[CAT_MAP[n.name]?.icon || 'other']}
          </g>
          <title>${esc(n.name)}: ${fmtPlain(n.val)}</title>
        </g>`;
      }).join('');
      stage.innerHTML = `<svg viewBox="0 0 340 280">${svgNodes}</svg>`;
      stage.querySelectorAll('[data-bubble]').forEach(el => {
        el.addEventListener('click', () => {
          bubbleFilterCat = bubbleFilterCat === el.dataset.bubble ? null : el.dataset.bubble;
          renderStats();
        });
      });
    }

    const shown = bubbleFilterCat ? entries.filter(([n]) => n === bubbleFilterCat) : entries;
    document.getElementById('statsCostList').innerHTML = shown.length ? shown.map(([name, val]) => `
      <div class="cost-row" data-cost="${esc(name)}">
        <div class="cat-circle" style="background:${CAT_MAP[name]?.color || '#7a7a82'}">${catSvg(name)}</div>
        <div>
          <div class="tx-title">${esc(name)}</div>
          <div class="tx-time">${total ? Math.round((val / total) * 100) : 0}% of total</div>
        </div>
        <div class="tx-amt tabular">${fmtPartsHTML(val)}</div>
      </div>`).join('') : `<div class="empty-state">No expenses here yet.</div>`;
    document.querySelectorAll('[data-cost]').forEach(el => {
      el.addEventListener('click', () => { bubbleFilterCat = el.dataset.cost; renderStats(); });
    });
  }

  function txRowHTML(tx) {
    const c = CAT_MAP[tx.category] || CAT_MAP.Other;
    const isIn = tx.type === 'Income';
    return `
      <div class="tx-row" data-id="${esc(tx.id)}">
        <div class="cat-circle" style="background:${c.color}">${catSvg(tx.category)}</div>
        <div style="min-width:0">
          <div class="tx-title">${esc(tx.item)}</div>
          <div class="tx-time">${fmtDateLabel(tx.date)}${tx.time ? ' ' + fmtTime12(tx.time) : ''}</div>
        </div>
        <div class="tx-amt tabular ${isIn ? 'is-in' : ''}">${isIn ? fmtPartsHTML(tx.amount, { sign: true }) : fmtPartsHTML(-tx.amount)}</div>
      </div>`;
  }

  function bindTxClicks(container) {
    container.querySelectorAll('.tx-row').forEach(el => el.addEventListener('click', () => openDetail(el.dataset.id)));
  }

  function renderHistory(filteredByMonth) {
    let list = filteredByMonth;
    if (historyFilter === 'Food') list = list.filter(t => t.category === 'Food');
    else if (historyFilter === 'DISCORD') list = list.filter(t => t.source === 'Discord Server');
    else if (historyFilter !== 'ALL') list = list.filter(t => t.type === historyFilter);
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      list = list.filter(t => [t.item, t.category, t.source, t.note, t.date].some(v => String(v || '').toLowerCase().includes(q)));
    }
    list = sortedTx(list);
    const wrap = document.getElementById('historyTimeline');
    if (!list.length) { wrap.innerHTML = `<div class="card empty-state">No entries found.</div>`; return; }
    const groups = {};
    for (const tx of list) (groups[tx.date] ||= []).push(tx);
    wrap.innerHTML = Object.keys(groups).sort((a, b) => b.localeCompare(a)).map(d => {
      const items = groups[d];
      const dm = calcMetrics(items);
      return `<div class="card day-group">
        <div class="day-head"><span>${fmtDateFull(d)}</span><span class="tabular">${fmtPlain(dm.cashLeft)}</span></div>
        <div class="tx-list">${items.map(txRowHTML).join('')}</div>
      </div>`;
    }).join('');
    bindTxClicks(wrap);
  }

  function renderPlan() {
    const cfg = ledger.settings;
    let ti = 0, tf = 0, to = 0, ta = 0, tk = 0, tc = 0, tn = 0;
    document.getElementById('planBody').innerHTML = MONTHS_RANGE.map(ym => {
      const items = ledger.transactions.filter(t => t.date.startsWith(ym));
      const m = calcMetrics(items);
      const other = m.expense - m.food;
      const logged = items.length > 0;
      const hasSal = items.some(t => t.category === 'Salary');
      const free = cfg.salary - cfg.home - cfg.college - cfg.kametti;
      const cash = logged ? m.cashLeft : free;
      const saved = logged ? m.netWorth : free + cfg.kametti;
      ti += m.income; tf += m.food; to += other; ta += m.assets; tk += m.kametti; tc += cash; tn += saved;
      return `<tr>
        <td><strong>${fmtMonthLabel(ym)}</strong></td>
        <td><span class="status-chip ${logged ? 'status-logged' : 'status-planned'}">${logged ? 'Logged' : 'Planned'}</span></td>
        <td class="num">${logged ? fmtPlain(m.income) : fmtPlain(cfg.salary) + '*'}</td>
        <td class="num">${fmtPlain(m.food)}</td>
        <td class="num">${fmtPlain(other)}</td>
        <td class="num">${fmtPlain(m.assets)}</td>
        <td class="num">${fmtPlain(m.kametti)}</td>
        <td class="num">${fmtPlain(cash)}${logged ? '' : '*'}</td>
        <td class="num"><strong>${fmtPlain(saved)}${logged ? '' : '*'}</strong></td>
        <td><button class="btn btn-surface btn-xs" data-log-month="${ym}" ${hasSal ? 'disabled style="opacity:.4"' : ''}>${hasSal ? 'Done' : 'Log'}</button></td>
      </tr>`;
    }).join('');
    document.getElementById('planFoot').innerHTML = `<tr>
      <td colspan="2">Total</td>
      <td class="num">${fmtPlain(ti)}</td><td class="num">${fmtPlain(tf)}</td><td class="num">${fmtPlain(to)}</td>
      <td class="num">${fmtPlain(ta)}</td><td class="num">${fmtPlain(tk)}</td>
      <td class="num">${fmtPlain(tc)}</td><td class="num">${fmtPlain(tn)}</td><td></td>
    </tr>`;
    document.getElementById('planTotalBadge').textContent = fmtPlain(tn);
    document.querySelectorAll('[data-log-month]').forEach(b => b.addEventListener('click', () => logMonthBundle(b.dataset.logMonth)));
  }

  function renderSettings() {
    document.getElementById('cfgSalary').value = ledger.settings.salary;
    document.getElementById('cfgHome').value = ledger.settings.home;
    document.getElementById('cfgCollege').value = ledger.settings.college;
    document.getElementById('cfgKametti').value = ledger.settings.kametti;
  }

  // ---- Navigation ----
  function switchView(v) {
    currentView = v;
    document.querySelectorAll('.view').forEach(el => el.classList.toggle('active', el.id === `view-${v}`));
    document.querySelectorAll('[data-view]').forEach(b => b.classList.toggle('active', b.dataset.view === v));
    updateHeader();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  // ---- Detail Timeline Sheet ----
  function openDetail(id) {
    const tx = ledger.transactions.find(t => t.id === id);
    if (!tx) return;
    activeDetailId = id;
    const c = CAT_MAP[tx.category] || CAT_MAP.Other;
    const isIn = tx.type === 'Income';
    document.getElementById('detailIcon').innerHTML = `<div class="cat-circle" style="width:44px;height:44px;background:${c.color}">${catSvg(tx.category)}</div>`;
    document.getElementById('detailTitle').textContent = tx.item;
    document.getElementById('detailSource').textContent = tx.source || 'In-Hand Salary';
    document.getElementById('detailAmount').innerHTML = isIn ? fmtPartsHTML(tx.amount, { sign: true }) : fmtPartsHTML(-tx.amount);
    document.getElementById('detailAmount').style.color = isIn ? 'var(--green)' : 'var(--text)';
    document.getElementById('detailCat').textContent = tx.category;
    document.getElementById('detailType').textContent = tx.type;
    document.getElementById('detailNote').textContent = tx.note || 'None';

    const when = fmtDateLabel(tx.date);
    const tm = tx.time ? fmtTime12(tx.time) : '';
    document.getElementById('detailTimeline').innerHTML = `
      <div class="dt-step">
        <div class="dt-dot-col"><span class="dt-dot" style="background:var(--blue)"></span><span class="dt-line"></span></div>
        <div class="dt-when">${when}</div>
        <div><div class="dt-title">${isIn ? 'Received' : 'Spent'} at ${tm || '—'}</div><div class="dt-sub">${fmtDateFull(tx.date)}</div></div>
      </div>
      <div class="dt-step">
        <div class="dt-dot-col"><span class="dt-dot" style="background:var(--c-kametti)"></span><span class="dt-line"></span></div>
        <div class="dt-when">${esc(tx.category.split(' ')[0])}</div>
        <div><div class="dt-title">Tagged to ${esc(tx.category)}</div><div class="dt-sub">Source: ${esc(tx.source || 'In-Hand Salary')}</div></div>
      </div>
      <div class="dt-step">
        <div class="dt-dot-col"><span class="dt-dot" style="background:var(--green)"></span></div>
        <div class="dt-when">Cloud</div>
        <div><div class="dt-title">Saved to Google Drive</div><div class="dt-sub">Savings/money-track-ledger.json</div></div>
      </div>`;
    document.getElementById('detailModal').hidden = false;
  }

  // ---- Add / Edit Sheet ----
  function setModalType(t) {
    document.querySelectorAll('#typeSeg .seg-btn').forEach(b => b.classList.toggle('active', b.dataset.type === t));
  }
  const getModalType = () => document.querySelector('#typeSeg .seg-btn.active')?.dataset.type || 'Expense';

  function openModal(preset = {}) {
    const n = nowParts();
    document.getElementById('txId').value = '';
    document.getElementById('modalTitle').textContent = 'New Entry';
    document.getElementById('btnSaveModal').textContent = 'Save';
    setModalType(preset.type || 'Expense');
    document.getElementById('txAmount').value = preset.amount || '';
    document.getElementById('txItem').value = preset.item || '';
    document.getElementById('txCategory').value = preset.category || 'Food';
    document.getElementById('txSource').value = preset.source || 'In-Hand Salary';
    document.getElementById('txDate').value = preset.date || n.date;
    document.getElementById('txTime').value = preset.time || n.time;
    document.getElementById('txNote').value = preset.note || '';
    document.getElementById('txModal').hidden = false;
    setTimeout(() => document.getElementById(preset.amount ? 'txItem' : 'txAmount').focus(), 40);
  }

  function openPreset(p) {
    const c = ledger.settings;
    const map = {
      food:    { type: 'Expense',           category: 'Food',          item: '', source: 'UPI / Bank' },
      salary:  { type: 'Income',            category: 'Salary',        item: 'Monthly Salary (In-Hand)', amount: c.salary || '', source: 'In-Hand Salary' },
      discord: { type: 'Income',            category: 'Side Income',   item: 'Discord Server Income', source: 'Discord Server' },
      home:    { type: 'Expense',           category: 'Family / Home', item: 'Sent Home', amount: c.home || '', source: 'In-Hand Salary' },
      college: { type: 'Expense',           category: 'Education',     item: 'College Fee', amount: c.college || '', source: 'In-Hand Salary' },
      kametti: { type: 'Savings / Kametti', category: 'Kametti',       item: 'Kametti Contribution', amount: c.kametti || '', source: 'In-Hand Salary' },
      gold:    { type: 'Asset',             category: 'Gold / Assets', item: 'Gold Coin', source: 'UPI / Bank' },
    };
    openModal(map[p] || {});
  }

  function openEdit(id) {
    const tx = ledger.transactions.find(t => t.id === id);
    if (!tx) return;
    document.getElementById('detailModal').hidden = true;
    document.getElementById('txId').value = tx.id;
    document.getElementById('modalTitle').textContent = 'Edit Entry';
    document.getElementById('btnSaveModal').textContent = 'Update';
    setModalType(tx.type);
    document.getElementById('txAmount').value = tx.amount;
    document.getElementById('txItem').value = tx.item;
    document.getElementById('txCategory').value = tx.category;
    document.getElementById('txSource').value = tx.source || 'In-Hand Salary';
    document.getElementById('txDate').value = tx.date;
    document.getElementById('txTime').value = tx.time || '12:00';
    document.getElementById('txNote').value = tx.note || '';
    document.getElementById('txModal').hidden = false;
  }

  function showToast(msg, undo = false) {
    clearTimeout(toastTimer);
    document.getElementById('toastMsg').textContent = msg;
    document.getElementById('toastUndo').hidden = !undo;
    document.getElementById('toast').hidden = false;
    toastTimer = setTimeout(() => { document.getElementById('toast').hidden = true; }, undo ? 5000 : 2500);
  }

  function logMonthBundle(ym) {
    const { time } = nowParts();
    const c = ledger.settings;
    if (ledger.transactions.some(t => t.date.startsWith(ym) && t.category === 'Salary')) return;
    ledger.transactions.push(
      { id: uid(), date: `${ym}-01`, time, item: 'Monthly Salary (In-Hand)', type: 'Income', category: 'Salary', amount: c.salary, source: 'In-Hand Salary', note: 'Monthly plan' },
      { id: uid(), date: `${ym}-05`, time, item: 'Sent Home', type: 'Expense', category: 'Family / Home', amount: c.home, source: 'In-Hand Salary', note: 'Monthly plan' },
      { id: uid(), date: `${ym}-05`, time, item: 'College Fee', type: 'Expense', category: 'Education', amount: c.college, source: 'In-Hand Salary', note: 'Monthly plan' },
      { id: uid(), date: `${ym}-05`, time, item: 'Kametti Contribution', type: 'Savings / Kametti', category: 'Kametti', amount: c.kametti, source: 'In-Hand Salary', note: 'Monthly plan' },
    );
    commit();
    showToast(`Logged ${fmtMonthLabel(ym)}`);
  }

  function downloadFile(name, content, mime) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([content], { type: mime }));
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  function handleInstall() {
    if (deferredInstall) { deferredInstall.prompt(); deferredInstall.userChoice.finally(() => { deferredInstall = null; }); }
    else document.getElementById('installModal').hidden = false;
  }

  // ---- Events ----
  function bind() {
    document.getElementById('setupClientForm').addEventListener('submit', e => {
      e.preventDefault();
      const cid = document.getElementById('setupClientIdInput').value.trim();
      if (!cid.includes('.apps.googleusercontent.com')) return showAuthAlert('Client ID should end with .apps.googleusercontent.com');
      localStorage.setItem(CLIENT_ID_KEY, cid);
      showAuthAlert('');
      updateAuthMode(false);
    });
    document.getElementById('btnCopyOrigin').addEventListener('click', () => {
      navigator.clipboard?.writeText(location.origin);
      document.getElementById('btnCopyOrigin').textContent = 'Copied';
      setTimeout(() => { document.getElementById('btnCopyOrigin').textContent = 'Copy'; }, 1400);
    });
    document.getElementById('btnEditClientId').addEventListener('click', () => updateAuthMode(true));
    document.getElementById('btnGoogleSignIn').addEventListener('click', triggerSignIn);
    document.getElementById('btnSignOut').addEventListener('click', () => revokeAndLock(''));

    window.addEventListener('beforeinstallprompt', e => {
      e.preventDefault(); deferredInstall = e;
      document.getElementById('btnInstallFromAuth').hidden = false;
      document.getElementById('btnInstallSidebar').hidden = false;
    });
    ['btnInstallFromAuth', 'btnInstallSidebar', 'btnInstallSettings'].forEach(id => document.getElementById(id).addEventListener('click', handleInstall));
    document.getElementById('btnCloseInstall').addEventListener('click', () => { document.getElementById('installModal').hidden = true; });
    document.getElementById('installModal').addEventListener('click', e => { if (e.target.id === 'installModal') document.getElementById('installModal').hidden = true; });

    document.querySelectorAll('[data-view]').forEach(b => b.addEventListener('click', () => switchView(b.dataset.view)));
    document.querySelectorAll('[data-goto]').forEach(b => b.addEventListener('click', () => switchView(b.dataset.goto)));
    document.getElementById('btnSettingsMobileTop').addEventListener('click', () => switchView('settings'));
    document.getElementById('ratioBlock').addEventListener('click', () => switchView('stats'));
    document.getElementById('tileFood').addEventListener('click', () => { bubbleFilterCat = 'Food'; switchView('stats'); renderStats(); });
    document.getElementById('tileAssets').addEventListener('click', () => { bubbleFilterCat = 'Gold / Assets'; switchView('stats'); renderStats(); });
    document.getElementById('tileKametti').addEventListener('click', () => { bubbleFilterCat = 'Kametti'; switchView('stats'); renderStats(); });

    ['btnSyncSidebar', 'btnSyncTop', 'btnPullDrive'].forEach(id => document.getElementById(id).addEventListener('click', pullFromDrive));
    document.getElementById('btnPushDrive').addEventListener('click', pushToDrive);
    document.getElementById('btnThemeSidebar').addEventListener('click', toggleTheme);
    document.getElementById('btnThemeSettings').addEventListener('click', toggleTheme);

    document.getElementById('globalMonthSelect').addEventListener('change', e => { globalMonth = e.target.value; render(); });
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && accessToken && Date.now() < tokenExpiresAt) pullFromDrive(); });

    ['btnAddSidebar', 'btnAddMobile'].forEach(id => document.getElementById(id).addEventListener('click', () => openModal()));
    document.getElementById('quickChips').addEventListener('click', e => { const b = e.target.closest('[data-preset]'); if (b) openPreset(b.dataset.preset); });
    document.getElementById('btnCancelModal').addEventListener('click', () => { document.getElementById('txModal').hidden = true; });
    document.getElementById('txModal').addEventListener('click', e => { if (e.target.id === 'txModal') document.getElementById('txModal').hidden = true; });
    document.getElementById('detailModal').addEventListener('click', e => { if (e.target.id === 'detailModal') document.getElementById('detailModal').hidden = true; });

    document.getElementById('btnDetailEdit').addEventListener('click', () => openEdit(activeDetailId));
    document.getElementById('btnDetailDelete').addEventListener('click', () => {
      const i = ledger.transactions.findIndex(t => t.id === activeDetailId);
      if (i === -1) return;
      lastDeleted = { item: ledger.transactions[i], idx: i };
      ledger.transactions.splice(i, 1);
      document.getElementById('detailModal').hidden = true;
      commit();
      showToast('Deleted', true);
    });
    document.getElementById('toastUndo').addEventListener('click', () => {
      if (!lastDeleted) return;
      ledger.transactions.splice(lastDeleted.idx, 0, lastDeleted.item);
      lastDeleted = null;
      commit();
      document.getElementById('toast').hidden = true;
    });

    document.querySelectorAll('#typeSeg .seg-btn').forEach(b => b.addEventListener('click', () => {
      setModalType(b.dataset.type);
      if (b.dataset.type === 'Income') document.getElementById('txCategory').value = 'Salary';
      if (b.dataset.type === 'Asset') document.getElementById('txCategory').value = 'Gold / Assets';
      if (b.dataset.type === 'Savings / Kametti') document.getElementById('txCategory').value = 'Kametti';
    }));
    document.getElementById('btnSetNow').addEventListener('click', () => {
      const n = nowParts();
      document.getElementById('txDate').value = n.date;
      document.getElementById('txTime').value = n.time;
    });

    document.getElementById('txForm').addEventListener('submit', e => {
      e.preventDefault();
      const id = document.getElementById('txId').value;
      const p = {
        id: id || uid(),
        type: getModalType(),
        amount: Number(document.getElementById('txAmount').value),
        item: document.getElementById('txItem').value.trim(),
        category: document.getElementById('txCategory').value,
        source: document.getElementById('txSource').value,
        date: document.getElementById('txDate').value,
        time: document.getElementById('txTime').value,
        note: document.getElementById('txNote').value.trim(),
      };
      if (!p.item || !(p.amount > 0)) return;
      if (id) { const i = ledger.transactions.findIndex(t => t.id === id); if (i !== -1) ledger.transactions[i] = p; showToast('Updated'); }
      else { ledger.transactions.push(p); showToast(`Saved ${fmtPlain(p.amount)}`); }
      document.getElementById('txModal').hidden = true;
      commit();
    });

    // Stats range & filter
    document.querySelectorAll('#statsRangeSeg .seg-btn').forEach(b => b.addEventListener('click', () => {
      statsRange = b.dataset.range;
      document.querySelectorAll('#statsRangeSeg .seg-btn').forEach(x => x.classList.toggle('active', x === b));
      renderStats();
    }));
    document.getElementById('btnClearBubbleFilter').addEventListener('click', () => { bubbleFilterCat = null; renderStats(); });

    // History filters & search
    document.getElementById('historyFilters').addEventListener('click', e => {
      const p = e.target.closest('[data-filter]'); if (!p) return;
      historyFilter = p.dataset.filter;
      document.querySelectorAll('#historyFilters .f-pill').forEach(x => x.classList.toggle('active', x === p));
      render();
    });
    document.getElementById('searchInput').addEventListener('input', e => { searchQuery = e.target.value; render(); });

    // Settings
    document.getElementById('settingsForm').addEventListener('submit', e => {
      e.preventDefault();
      ledger.settings = {
        salary: Number(document.getElementById('cfgSalary').value) || 0,
        home: Number(document.getElementById('cfgHome').value) || 0,
        college: Number(document.getElementById('cfgCollege').value) || 0,
        kametti: Number(document.getElementById('cfgKametti').value) || 0,
      };
      commit();
      showToast('Baseline saved');
    });
    document.getElementById('btnExportCsv').addEventListener('click', () => {
      const q = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
      const rows = sortedTx(ledger.transactions).map(t => [t.date, t.time, t.item, t.type, t.category, t.amount, t.source, t.note].map(q).join(','));
      downloadFile('money-track-export.csv', ['Date,Time,Item,Type,Category,Amount,Source,Notes', ...rows].join('\n'), 'text/csv');
      showToast('Exported CSV');
    });
    document.getElementById('btnExportJson').addEventListener('click', () => {
      downloadFile('money-track-ledger.json', JSON.stringify(ledger, null, 2), 'application/json');
      showToast('Backup downloaded');
    });
    document.getElementById('importJsonInput').addEventListener('change', async e => {
      const f = e.target.files?.[0]; if (!f) return;
      try { ledger = normalizeLedger(JSON.parse(await f.text())); commit(); showToast('Imported & synced'); }
      catch (err) { showToast('Invalid JSON: ' + err.message); }
      e.target.value = '';
    });

    document.addEventListener('keydown', e => {
      if (e.key === 'Escape') {
        document.getElementById('txModal').hidden = true;
        document.getElementById('detailModal').hidden = true;
        document.getElementById('installModal').hidden = true;
      }
    });
  }

  applyTheme(getTheme());
  bind();
  updateAuthMode(false);
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }
})();
