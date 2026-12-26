(() => {
  'use strict';

  const CFG = window.MONEY_TRACK_CONFIG || {};
  const CLIENT_ID_KEY = 'mt_google_client_id';
  const CACHE_KEY_PREFIX = 'mt_ledger_cache_';
  const THEME_KEY = 'mt_theme';
  const SESSION_KEY = 'mt_session_meta';

  const MONTHS_RANGE = [
    '2026-11', '2026-12',
    '2027-01', '2027-02', '2027-03', '2027-04', '2027-05', '2027-06',
    '2027-07', '2027-08', '2027-09', '2027-10', '2027-11', '2027-12'
  ];

  const CATEGORIES = [
    { name: 'Food',                icon: '🍽️', color: '#ff9500', bg: 'rgba(255,149,0,0.16)' },
    { name: 'Salary',              icon: '💰', color: '#34c759', bg: 'rgba(52,199,89,0.16)' },
    { name: 'Side Income',         icon: '🎮', color: '#5856d6', bg: 'rgba(88,86,214,0.16)' },
    { name: 'Family / Home',       icon: '🏠', color: '#ff3b30', bg: 'rgba(255,59,48,0.15)' },
    { name: 'Education',           icon: '🎓', color: '#ff9f0a', bg: 'rgba(255,159,10,0.16)' },
    { name: 'Gold / Assets',       icon: '🪙', color: '#007aff', bg: 'rgba(0,122,255,0.15)' },
    { name: 'PC & Tech',           icon: '🖥️', color: '#32ade6', bg: 'rgba(50,173,230,0.16)' },
    { name: 'Tools & Plugins',     icon: '🔌', color: '#5e5ce6', bg: 'rgba(94,92,230,0.16)' },
    { name: 'Kametti',             icon: '🏦', color: '#af52de', bg: 'rgba(175,82,222,0.16)' },
    { name: 'Travel / Commute',    icon: '🚕', color: '#00c7be', bg: 'rgba(0,199,190,0.16)' },
    { name: 'Shopping / Personal', icon: '🛍️', color: '#ff2d55', bg: 'rgba(255,45,85,0.15)' },
    { name: 'Bills & Utilities',   icon: '⚡', color: '#ffcc00', bg: 'rgba(255,204,0,0.18)' },
    { name: 'Other',               icon: '📌', color: '#8e8e93', bg: 'rgba(142,142,147,0.16)' },
  ];
  const CAT_MAP = Object.fromEntries(CATEGORIES.map(c => [c.name, c]));

  // Neutral empty state (NO private financial data committed publicly!)
  const EMPTY_LEDGER = {
    schemaVersion: 1,
    updatedAt: null,
    settings: { salary: 0, home: 0, college: 0, kametti: 0 },
    transactions: [],
  };

  // Runtime state
  let tokenClient = null;
  let accessToken = null;
  let tokenExpiresAt = 0;
  let currentUser = null;
  let driveFileId = null;
  let ledger = structuredClone(EMPTY_LEDGER);
  let globalMonth = 'ALL';
  let activityFilter = 'ALL';
  let searchQuery = '';
  let lastDeleted = null;
  let toastTimer = null;
  let pushTimer = null;
  let deferredInstallPrompt = null;

  // Formatters
  const inrFmt = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 });
  const fmtINR = (n, showSign = false) => {
    const abs = Math.abs(Math.round(Number(n) || 0));
    const s = '₹' + inrFmt.format(abs);
    if (n < 0) return '−' + s;
    if (showSign && n > 0) return '+' + s;
    return s;
  };
  const esc = s => String(s ?? '').replace(/[&<>"']/g, ch => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[ch]));
  const uid = () => 'tx_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6);

  function nowParts() {
    const d = new Date();
    const pad = n => String(n).padStart(2, '0');
    return {
      date: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`,
      time: `${pad(d.getHours())}:${pad(d.getMinutes())}`,
    };
  }
  function formatTime12(hhmm) {
    if (!hhmm || !hhmm.includes(':')) return '';
    const [hStr, mStr] = hhmm.split(':');
    let h = parseInt(hStr, 10);
    const ap = h >= 12 ? 'PM' : 'AM';
    return `${h % 12 || 12}:${mStr} ${ap}`;
  }
  function formatMonthLabel(ym) {
    const [y, m] = ym.split('-').map(Number);
    return new Date(y, m - 1, 1).toLocaleDateString('en-IN', { month: 'short', year: 'numeric' });
  }
  function formatShortDate(iso) {
    return new Date(iso + 'T00:00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
  }
  function formatDateHeading(iso) {
    const { date: today } = nowParts();
    const diff = Math.round((new Date(today + 'T00:00:00') - new Date(iso + 'T00:00:00')) / 86400000);
    const label = new Date(iso + 'T00:00:00').toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });
    if (diff === 0) return `Today · ${label}`;
    if (diff === 1) return `Yesterday · ${label}`;
    return label;
  }

  async function sha256Hex(str) {
    const buf = new TextEncoder().encode(str.trim().toLowerCase());
    const digest = await crypto.subtle.digest('SHA-256', buf);
    return [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, '0')).join('');
  }

  // ---- Theme ----
  function getTheme() { return localStorage.getItem(THEME_KEY) || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'); }
  function applyTheme(t) {
    document.documentElement.setAttribute('data-theme', t);
    document.getElementById('themeLabel').textContent = t === 'dark' ? 'Light' : 'Dark';
    document.getElementById('metaThemeColor').content = t === 'dark' ? '#000000' : '#f2f2f7';
  }
  function toggleTheme() {
    const next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
    localStorage.setItem(THEME_KEY, next);
    applyTheme(next);
  }

  // ---- Sync status UI ----
  function setSyncUI(state, text) {
    const pill = document.getElementById('syncStatusPill');
    pill.className = 'sync-status' + (state === 'syncing' ? ' syncing' : state === 'error' ? ' error' : '');
    document.getElementById('syncStatusText').textContent = text;
    document.getElementById('syncBadgeSidebar').textContent = text;
    if (state === 'ok') {
      document.getElementById('settingsLastSync').textContent = new Date().toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true });
    }
  }

  function showAuthAlert(msg) {
    const el = document.getElementById('authAlert');
    if (!msg) { el.hidden = true; return; }
    el.textContent = msg;
    el.hidden = false;
  }

  // ---- Client ID management ----
  function getClientId() {
    return (CFG.GOOGLE_CLIENT_ID || localStorage.getItem(CLIENT_ID_KEY) || '').trim();
  }

  function updateAuthScreenMode(forceSetup = false) {
    const cid = getClientId();
    document.getElementById('originValue').textContent = window.location.origin;
    const showSetup = forceSetup || !cid;
    document.getElementById('authSetupBox').hidden = !showSetup;
    document.getElementById('authSignInBox').hidden = showSetup;
    if (cid) document.getElementById('setupClientIdInput').value = cid;
  }

  // ---- Google Identity Services & Drive API ----
  function waitForGIS(maxMs = 8000) {
    return new Promise((resolve, reject) => {
      const start = Date.now();
      const check = () => {
        if (window.google?.accounts?.oauth2) return resolve();
        if (Date.now() - start > maxMs) return reject(new Error('Google Sign-In failed to load. Check your internet connection.'));
        setTimeout(check, 120);
      };
      check();
    });
  }

  async function initGoogleTokenClient() {
    await waitForGIS();
    const clientId = getClientId();
    if (!clientId) throw new Error('Missing Google OAuth Client ID.');
    tokenClient = google.accounts.oauth2.initTokenClient({
      client_id: clientId,
      scope: CFG.GOOGLE_SCOPE || 'openid email profile https://www.googleapis.com/auth/drive',
      callback: async resp => {
        if (resp.error) {
          showAuthAlert('Sign-in cancelled or failed: ' + (resp.error_description || resp.error));
          return;
        }
        await handleAuthToken(resp.access_token, resp.expires_in);
      },
    });
  }

  async function triggerSignIn(prompt = '') {
    showAuthAlert('');
    try {
      await initGoogleTokenClient();
      tokenClient.requestAccessToken({ prompt });
    } catch (err) {
      showAuthAlert(err.message);
    }
  }

  async function handleAuthToken(token, expiresIn = 3500) {
    accessToken = token;
    tokenExpiresAt = Date.now() + (expiresIn - 60) * 1000;

    try {
      const uRes = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (!uRes.ok) throw new Error('Could not verify your Google account.');
      const user = await uRes.json();

      // Strict owner-only email lock (SHA-256 verified)
      if (!user.email_verified) {
        revokeAndLock('Your Google email is not verified.');
        return;
      }
      if (CFG.OWNER_EMAIL_HASH) {
        const hash = await sha256Hex(user.email);
        if (hash !== CFG.OWNER_EMAIL_HASH) {
          revokeAndLock('Access denied. This private ledger is locked exclusively to its owner.');
          return;
        }
      }

      currentUser = user;
      localStorage.setItem(SESSION_KEY, JSON.stringify({ email: user.email, name: user.name, picture: user.picture }));

      // Load local cache instantly while Drive sync runs
      const cached = localStorage.getItem(CACHE_KEY_PREFIX + user.email);
      if (cached) {
        try { ledger = normalizeLedger(JSON.parse(cached)); } catch {}
      }

      // Show app shell
      document.getElementById('userAvatar').src = user.picture || './icons/icon-192.png';
      document.getElementById('userName').textContent = user.name || 'Owner';
      document.getElementById('userEmail').textContent = user.email;
      document.getElementById('settingsAccountEmail').textContent = user.email;
      document.getElementById('authGate').hidden = true;
      document.getElementById('appShell').hidden = false;

      populateSelects();
      render();

      await pullFromDrive();

      // Handle PWA shortcut (?quick=food / ?quick=salary)
      const q = new URLSearchParams(window.location.search).get('quick');
      if (q) openPreset(q);
    } catch (err) {
      showAuthAlert(err.message);
      setSyncUI('error', 'Sync error');
    }
  }

  function revokeAndLock(message) {
    try {
      if (accessToken && window.google?.accounts?.oauth2) {
        google.accounts.oauth2.revoke(accessToken, () => {});
      }
    } catch {}
    accessToken = null;
    tokenExpiresAt = 0;
    currentUser = null;
    localStorage.removeItem(SESSION_KEY);
    document.getElementById('appShell').hidden = true;
    document.getElementById('authGate').hidden = false;
    updateAuthScreenMode(false);
    showAuthAlert(message || '');
  }

  async function ensureToken() {
    if (accessToken && Date.now() < tokenExpiresAt) return true;
    showToast('Session expired — please tap Sign In again');
    revokeAndLock('Your Google session expired. Tap Continue with Google to reconnect.');
    return false;
  }

  function normalizeLedger(data) {
    return {
      schemaVersion: 1,
      updatedAt: data?.updatedAt || new Date().toISOString(),
      settings: {
        salary: Number(data?.settings?.salary) || 0,
        home: Number(data?.settings?.home) || 0,
        college: Number(data?.settings?.college) || 0,
        kametti: Number(data?.settings?.kametti) || 0,
      },
      transactions: Array.isArray(data?.transactions) ? data.transactions : [],
    };
  }

  async function findOrCreateDriveFile() {
    const filename = CFG.LEDGER_FILENAME || 'money-track-ledger.json';
    const folderId = CFG.DRIVE_FOLDER_ID || '';

    // 1. Search inside Savings folder first
    let q = `name='${filename}' and trashed=false`;
    if (folderId) q += ` and '${folderId}' in parents`;
    let res = await fetch(
      `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(q)}&fields=files(id,name,modifiedTime)&pageSize=5`,
      { headers: { Authorization: `Bearer ${accessToken}` } }
    );
    if (!res.ok) throw new Error('Drive search failed (' + res.status + ')');
    let data = await res.json();
    if (data.files?.length) return data.files[0].id;

    // 2. Fallback: search anywhere in Drive
    if (folderId) {
      res = await fetch(
        `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(`name='${filename}' and trashed=false`)}&fields=files(id,name)&pageSize=5`,
        { headers: { Authorization: `Bearer ${accessToken}` } }
      );
      data = await res.json();
      if (data.files?.length) return data.files[0].id;
    }

    // 3. Create new ledger JSON inside Savings folder (or root if folder inaccessible)
    const meta = { name: filename, mimeType: 'application/json' };
    if (folderId) meta.parents = [folderId];
    const form = new FormData();
    form.append('metadata', new Blob([JSON.stringify(meta)], { type: 'application/json' }));
    form.append('file', new Blob([JSON.stringify(ledger, null, 2)], { type: 'application/json' }));

    const createRes = await fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id', {
      method: 'POST',
      headers: { Authorization: `Bearer ${accessToken}` },
      body: form,
    });
    if (!createRes.ok) throw new Error('Could not create ledger file in Drive.');
    const created = await createRes.json();
    return created.id;
  }

  async function pullFromDrive() {
    if (!await ensureToken()) return;
    setSyncUI('syncing', 'Syncing…');
    try {
      if (!driveFileId) driveFileId = await findOrCreateDriveFile();
      const res = await fetch(`https://www.googleapis.com/drive/v3/files/${driveFileId}?alt=media`, {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (!res.ok) throw new Error('Drive read failed (' + res.status + ')');
      const remote = await res.json();
      ledger = normalizeLedger(remote);
      saveLocalCache();
      populateSelects();
      render();
      setSyncUI('ok', 'Synced');
    } catch (err) {
      setSyncUI('error', 'Offline');
      showToast('Drive sync failed: ' + err.message);
    }
  }

  async function pushToDriveImmediate() {
    if (!await ensureToken()) return;
    setSyncUI('syncing', 'Saving…');
    try {
      ledger.updatedAt = new Date().toISOString();
      saveLocalCache();
      if (!driveFileId) driveFileId = await findOrCreateDriveFile();
      const res = await fetch(`https://www.googleapis.com/upload/drive/v3/files/${driveFileId}?uploadType=media`, {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(ledger, null, 2),
      });
      if (!res.ok) throw new Error('Drive save failed (' + res.status + ')');
      setSyncUI('ok', 'Synced');
    } catch (err) {
      setSyncUI('error', 'Retry needed');
      showToast('Saved locally — Drive sync failed: ' + err.message);
    }
  }

  function saveLocalCache() {
    if (currentUser?.email) {
      localStorage.setItem(CACHE_KEY_PREFIX + currentUser.email, JSON.stringify(ledger));
    }
  }

  function commitChange() {
    ledger.updatedAt = new Date().toISOString();
    saveLocalCache();
    populateSelects();
    render();
    setSyncUI('syncing', 'Saving…');
    clearTimeout(pushTimer);
    pushTimer = setTimeout(pushToDriveImmediate, 450);
  }

  // ---- Analytics Helpers ----
  function sortedTx(list) {
    return [...list].sort((a, b) => `${b.date}T${b.time || '00:00'}`.localeCompare(`${a.date}T${a.time || '00:00'}`));
  }

  function calcMetrics(list) {
    let income = 0, expense = 0, food = 0, foodCount = 0, assets = 0, kametti = 0;
    let discordIn = 0, discordOut = 0;
    const catTotals = {};
    for (const tx of list) {
      const amt = Number(tx.amount) || 0;
      if (tx.type === 'Income') {
        income += amt;
        if (tx.source === 'Discord Server') discordIn += amt;
      } else {
        if (tx.source === 'Discord Server') discordOut += amt;
        catTotals[tx.category] = (catTotals[tx.category] || 0) + amt;
        if (tx.type === 'Expense') {
          expense += amt;
          if (tx.category === 'Food') { food += amt; foodCount++; }
        } else if (tx.type === 'Asset') assets += amt;
        else if (tx.type === 'Savings / Kametti') kametti += amt;
      }
    }
    const totalOutflow = expense + assets + kametti;
    const cashLeft = income - totalOutflow;
    const netWorth = cashLeft + kametti + assets;
    const saveRate = income > 0 ? Math.round((netWorth / income) * 100) : 0;
    return { income, expense, food, foodCount, assets, kametti, totalOutflow, cashLeft, netWorth, saveRate, discordIn, discordOut, catTotals };
  }

  // ---- Render ----
  function populateSelects() {
    const catOpts = CATEGORIES.map(c => `<option value="${esc(c.name)}">${c.icon} ${esc(c.name)}</option>`).join('');
    document.getElementById('fastCategory').innerHTML = catOpts;
    document.getElementById('txCategory').innerHTML = catOpts;

    const months = new Set(MONTHS_RANGE);
    for (const tx of ledger.transactions) if (tx.date) months.add(tx.date.slice(0, 7));
    const ordered = [...months].sort();
    const sel = document.getElementById('globalMonthFilter');
    sel.innerHTML = `<option value="ALL">All Time</option>` + ordered.map(m => `<option value="${m}">${formatMonthLabel(m)}</option>`).join('');
    sel.value = globalMonth;
  }

  function render() {
    const filtered = globalMonth === 'ALL' ? ledger.transactions : ledger.transactions.filter(t => t.date.startsWith(globalMonth));
    const allM = calcMetrics(ledger.transactions);
    renderOverview(filtered, allM);
    renderActivity(filtered);
    renderPlan();
    renderSettings();
  }

  function renderOverview(filtered, allM) {
    const m = calcMetrics(filtered);
    document.getElementById('kpiNetWorth').textContent = fmtINR(m.netWorth);
    document.getElementById('kpiSaveRate').textContent = `${m.saveRate}% kept`;
    document.getElementById('walletCash').textContent = fmtINR(m.cashLeft);
    document.getElementById('walletKametti').textContent = fmtINR(m.kametti);
    document.getElementById('walletAssets').textContent = fmtINR(m.assets);

    document.getElementById('kpiIncome').textContent = fmtINR(m.income);
    document.getElementById('kpiExpenses').textContent = fmtINR(m.expense);
    document.getElementById('kpiFood').textContent = fmtINR(m.food);
    document.getElementById('kpiFoodCount').textContent = `${m.foodCount} ${m.foodCount === 1 ? 'entry' : 'entries'}`;
    document.getElementById('kpiAssets').textContent = fmtINR(m.assets);
    document.getElementById('totalOutflowStat').textContent = fmtINR(m.totalOutflow);

    renderDonut(m);
    renderBarChart();

    const dNet = allM.discordIn - allM.discordOut;
    document.getElementById('discordPool').innerHTML = `
      <div class="inset-row"><span>Income</span><strong class="tabular text-green">${fmtINR(allM.discordIn, true)}</strong></div>
      <div class="inset-row"><span>Spent / Assets</span><strong class="tabular text-red">−${fmtINR(allM.discordOut)}</strong></div>
      <div class="inset-row bold"><span>Net Balance</span><strong class="tabular ${dNet >= 0 ? 'text-green' : 'text-orange'}">${fmtINR(dNet, true)}</strong></div>
    `;

    const cfg = ledger.settings;
    const nMo = MONTHS_RANGE.length;
    const pSal = cfg.salary * nMo;
    const pFixed = (cfg.home + cfg.college) * nMo;
    const pKam = cfg.kametti * nMo;
    const sideInc = ledger.transactions.filter(t => t.type === 'Income' && t.category !== 'Salary').reduce((s, t) => s + Number(t.amount), 0);
    const nonFixed = ledger.transactions.filter(t => t.type !== 'Income' && !['Family / Home', 'Education', 'Kametti'].includes(t.category)).reduce((s, t) => s + Number(t.amount), 0);
    const projCash = pSal + sideInc - pFixed - pKam - nonFixed;
    const projWealth = projCash + pKam + allM.assets;

    document.getElementById('forecastSummary').innerHTML = `
      <div class="inset-row"><span>Salary (${nMo} mo)</span><strong class="tabular">${fmtINR(pSal)}</strong></div>
      <div class="inset-row"><span>Home + College</span><strong class="tabular">−${fmtINR(pFixed)}</strong></div>
      <div class="inset-row"><span>Kametti Pool</span><strong class="tabular text-purple">${fmtINR(pKam)}</strong></div>
      <div class="inset-row"><span>Projected Free Cash</span><strong class="tabular text-green">${fmtINR(projCash)}</strong></div>
      <div class="inset-row bold"><span>Projected Wealth</span><strong class="tabular text-green">${fmtINR(projWealth)}</strong></div>
    `;

    const recent = sortedTx(filtered).slice(0, 6);
    const recEl = document.getElementById('recentTxList');
    recEl.innerHTML = recent.length ? recent.map(txRowHTML).join('') : `<div class="empty-state">No entries yet. Tap <strong>+</strong> to log your first entry!</div>`;
    bindTxClicks(recEl);
  }

  function renderDonut(m) {
    const entries = Object.entries(m.catTotals).sort((a, b) => b[1] - a[1]);
    const total = m.totalOutflow;
    const donutEl = document.getElementById('donutChart');
    const legendEl = document.getElementById('categoryLegend');
    if (!total || !entries.length) {
      donutEl.innerHTML = `<svg viewBox="0 0 120 120"><circle cx="60" cy="60" r="46" fill="none" stroke="var(--separator)" stroke-width="13"/></svg>
        <div class="donut-center"><span class="donut-center-lbl">Outflow</span><span class="donut-center-val">₹0</span></div>`;
      legendEl.innerHTML = `<div class="inset-note">No outflows logged for this period.</div>`;
      return;
    }
    const r = 46, circ = 2 * Math.PI * r;
    let offset = 0;
    const arcs = entries.map(([name, val]) => {
      const len = (val / total) * circ;
      const color = CAT_MAP[name]?.color || '#8e8e93';
      const svg = `<circle cx="60" cy="60" r="${r}" fill="none" stroke="${color}" stroke-width="13" stroke-dasharray="${len} ${circ}" stroke-dashoffset="${-offset}" transform="rotate(-90 60 60)"><title>${esc(name)}: ${fmtINR(val)}</title></circle>`;
      offset += len;
      return svg;
    }).join('');
    donutEl.innerHTML = `<svg viewBox="0 0 120 120" width="164" height="164">${arcs}</svg>
      <div class="donut-center"><span class="donut-center-lbl">Total Out</span><span class="donut-center-val tabular">${fmtINR(total)}</span></div>`;
    legendEl.innerHTML = entries.slice(0, 6).map(([name, val]) => `
      <div class="legend-row">
        <span class="legend-swatch" style="background:${CAT_MAP[name]?.color || '#8e8e93'}"></span>
        <span class="legend-name">${esc(name)}</span>
        <span class="legend-pct tabular">${((val / total) * 100).toFixed(0)}%</span>
        <span class="legend-val tabular">${fmtINR(val)}</span>
      </div>`).join('');
  }

  function renderBarChart() {
    const byM = {};
    for (const tx of ledger.transactions) (byM[tx.date.slice(0, 7)] ||= []).push(tx);
    const months = [...new Set([...Object.keys(byM), ...MONTHS_RANGE.slice(0, 6)])].sort().slice(0, 7);
    const series = months.map(ym => {
      const m = calcMetrics(byM[ym] || []);
      return { ym, inc: m.income, out: m.expense, kept: Math.max(0, m.netWorth) };
    });
    const maxV = Math.max(10000, ...series.flatMap(s => [s.inc, s.out, s.kept]));
    const W = 500, H = 185, pL = 42, pB = 26, pT = 8, pR = 8;
    const pW = W - pL - pR, pH = H - pT - pB, gW = pW / series.length, bW = Math.min(13, (gW - 14) / 3);
    const ticks = [0, 0.5, 1].map(f => {
      const y = pT + pH * (1 - f);
      return `<line x1="${pL}" y1="${y}" x2="${W - pR}" y2="${y}" stroke="var(--separator)" stroke-dasharray="2 3"/>
        <text x="${pL - 6}" y="${y + 3}" font-size="10" fill="var(--text-tertiary)" text-anchor="end">${f ? '₹' + Math.round(maxV * f / 1000) + 'k' : '₹0'}</text>`;
    }).join('');
    const bars = series.map((s, i) => {
      const cx = pL + gW * i + gW / 2;
      const rect = (v, dx, c) => {
        const h = Math.max(v > 0 ? 3 : 0, (v / maxV) * pH);
        return `<rect x="${cx + dx}" y="${pT + pH - h}" width="${bW}" height="${h}" rx="3.5" fill="${c}"/>`;
      };
      return rect(s.inc, -bW * 1.5 - 1.5, 'var(--green)') + rect(s.out, -bW * 0.5, 'var(--red)') + rect(s.kept, bW * 0.5 + 1.5, 'var(--blue)')
        + `<text x="${cx}" y="${H - 8}" font-size="10.5" fill="var(--text-secondary)" text-anchor="middle">${esc(formatMonthLabel(s.ym).split(' ')[0])}</text>`;
    }).join('');
    document.getElementById('monthlyBarChart').innerHTML = `<svg viewBox="0 0 ${W} ${H}">${ticks}${bars}</svg>`;
  }

  function txRowHTML(tx) {
    const cat = CAT_MAP[tx.category] || CAT_MAP.Other;
    const isIn = tx.type === 'Income';
    const cls = isIn ? 'text-green' : tx.type === 'Asset' ? 'text-blue' : tx.type === 'Savings / Kametti' ? 'text-purple' : 'text-red';
    return `
      <div class="tx-row" data-id="${esc(tx.id)}">
        <div class="tx-icon" style="background:${cat.bg}">${cat.icon}</div>
        <div style="min-width:0">
          <div class="tx-title">${esc(tx.item)}</div>
          <div class="tx-meta">
            <span>${formatShortDate(tx.date)}</span>
            ${tx.time ? `<span class="tx-time tabular">${formatTime12(tx.time)}</span>` : ''}
            <span class="tx-badge">${esc(tx.category)}</span>
          </div>
        </div>
        <div class="tx-right">
          <div class="tx-amount tabular ${cls}">${isIn ? '+' : '−'}${fmtINR(tx.amount).replace('−', '')}</div>
          <div class="tx-sub">${esc(tx.source === 'Discord Server' ? 'Discord' : tx.type === 'Savings / Kametti' ? 'Kametti' : tx.type)}</div>
        </div>
      </div>`;
  }

  function bindTxClicks(container) {
    container.querySelectorAll('.tx-row').forEach(el => el.addEventListener('click', () => openEdit(el.dataset.id)));
  }

  function renderActivity(filteredByMonth) {
    let list = filteredByMonth;
    if (activityFilter === 'Food') list = list.filter(t => t.category === 'Food');
    else if (activityFilter === 'DISCORD') list = list.filter(t => t.source === 'Discord Server');
    else if (activityFilter !== 'ALL') list = list.filter(t => t.type === activityFilter);
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      list = list.filter(t => [t.item, t.category, t.source, t.note, t.type, t.date].some(v => String(v || '').toLowerCase().includes(q)));
    }
    list = sortedTx(list);
    const m = calcMetrics(list);
    document.getElementById('activitySummary').textContent = `${list.length} entries · In ${fmtINR(m.income)} · Out ${fmtINR(m.totalOutflow)} · Net ${fmtINR(m.cashLeft, true)}`;
    const wrap = document.getElementById('activityTimeline');
    if (!list.length) {
      wrap.innerHTML = `<div class="surface-card empty-state">No matching entries found.</div>`;
      return;
    }
    const groups = {};
    for (const tx of list) (groups[tx.date] ||= []).push(tx);
    wrap.innerHTML = Object.keys(groups).sort((a, b) => b.localeCompare(a)).map(d => {
      const items = groups[d];
      const dm = calcMetrics(items);
      return `<div class="surface-card day-card">
        <div class="day-header"><span>${formatDateHeading(d)}</span><span class="tabular ${dm.cashLeft >= 0 ? 'text-green' : 'text-red'}">${fmtINR(dm.cashLeft, true)}</span></div>
        <div class="tx-list">${items.map(txRowHTML).join('')}</div>
      </div>`;
    }).join('');
    bindTxClicks(wrap);
  }

  function renderPlan() {
    const cfg = ledger.settings;
    let ti = 0, tf = 0, to = 0, ta = 0, tk = 0, tc = 0, tn = 0;
    document.getElementById('monthlyPlanBody').innerHTML = MONTHS_RANGE.map(ym => {
      const items = ledger.transactions.filter(t => t.date.startsWith(ym));
      const m = calcMetrics(items);
      const other = m.expense - m.food;
      const logged = items.length > 0;
      const hasSal = items.some(t => t.category === 'Salary');
      const estFree = cfg.salary - cfg.home - cfg.college - cfg.kametti;
      const cash = logged ? m.cashLeft : estFree;
      const nw = logged ? m.netWorth : estFree + cfg.kametti;
      ti += m.income; tf += m.food; to += other; ta += m.assets; tk += m.kametti; tc += cash; tn += nw;
      return `<tr>
        <td><strong>${formatMonthLabel(ym)}</strong></td>
        <td><span class="status-badge ${logged ? 'status-logged' : 'status-planned'}">${logged ? 'Logged' : 'Planned'}</span></td>
        <td class="num">${logged ? fmtINR(m.income) : fmtINR(cfg.salary) + '*'}</td>
        <td class="num ${m.food ? 'text-orange' : ''}">${fmtINR(m.food)}</td>
        <td class="num">${fmtINR(other)}</td>
        <td class="num ${m.assets ? 'text-blue' : ''}">${fmtINR(m.assets)}</td>
        <td class="num ${m.kametti ? 'text-purple' : ''}">${fmtINR(m.kametti)}</td>
        <td class="num ${cash >= 0 ? 'text-green' : 'text-red'}">${fmtINR(cash)}${logged ? '' : '*'}</td>
        <td class="num"><strong>${fmtINR(nw)}${logged ? '' : '*'}</strong></td>
        <td><button class="btn btn-secondary btn-xs" data-log-month="${ym}" ${hasSal ? 'disabled style="opacity:.45"' : ''}>${hasSal ? 'Done' : 'Log Month'}</button></td>
      </tr>`;
    }).join('');
    document.getElementById('monthlyPlanFoot').innerHTML = `<tr>
      <td colspan="2">14-Month Totals</td>
      <td class="num">${fmtINR(ti)}</td><td class="num">${fmtINR(tf)}</td><td class="num">${fmtINR(to)}</td>
      <td class="num">${fmtINR(ta)}</td><td class="num">${fmtINR(tk)}</td>
      <td class="num text-green">${fmtINR(tc)}</td><td class="num text-green">${fmtINR(tn)}</td><td></td>
    </tr>`;
    document.getElementById('planTotalsBadge').textContent = fmtINR(tn);
    document.querySelectorAll('[data-log-month]').forEach(b => b.addEventListener('click', () => logMonthBundle(b.dataset.logMonth)));
  }

  function renderSettings() {
    document.getElementById('cfgSalary').value = ledger.settings.salary;
    document.getElementById('cfgHome').value = ledger.settings.home;
    document.getElementById('cfgCollege').value = ledger.settings.college;
    document.getElementById('cfgKametti').value = ledger.settings.kametti;
  }

  // ---- Navigation & Modals ----
  const TITLES = { overview: 'Summary', activity: 'Activity', plan: 'Monthly Plan', settings: 'Settings' };
  function switchView(v) {
    document.querySelectorAll('.view').forEach(el => el.classList.toggle('active', el.id === `view-${v}`));
    document.querySelectorAll('[data-view]').forEach(b => b.classList.toggle('active', b.dataset.view === v));
    document.getElementById('pageTitle').textContent = TITLES[v];
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function setType(t) {
    document.querySelectorAll('#typeSegmented .seg').forEach(b => b.classList.toggle('active', b.dataset.type === t));
  }
  const getType = () => document.querySelector('#typeSegmented .seg.active')?.dataset.type || 'Expense';

  function openModal(preset = {}) {
    const now = nowParts();
    document.getElementById('txId').value = '';
    document.getElementById('modalTitle').textContent = 'New Entry';
    document.getElementById('btnSaveModal').textContent = 'Save';
    document.getElementById('btnDeleteModal').hidden = true;
    setType(preset.type || 'Expense');
    document.getElementById('txAmount').value = preset.amount || '';
    document.getElementById('txItem').value = preset.item || '';
    document.getElementById('txCategory').value = preset.category || 'Food';
    document.getElementById('txSource').value = preset.source || 'In-Hand Salary';
    document.getElementById('txDate').value = preset.date || now.date;
    document.getElementById('txTime').value = preset.time || now.time;
    document.getElementById('txNote').value = preset.note || '';
    document.getElementById('txModal').hidden = false;
    setTimeout(() => document.getElementById(preset.amount ? 'txItem' : 'txAmount').focus(), 40);
  }

  function openPreset(p) {
    const cfg = ledger.settings;
    const map = {
      food:    { type: 'Expense',           category: 'Food',          item: '', source: 'UPI / Bank' },
      salary:  { type: 'Income',            category: 'Salary',        item: 'Monthly Salary (In-Hand)', amount: cfg.salary || '', source: 'In-Hand Salary' },
      discord: { type: 'Income',            category: 'Side Income',   item: 'Discord Server Income', source: 'Discord Server' },
      home:    { type: 'Expense',           category: 'Family / Home', item: 'Sent Home (Family Support)', amount: cfg.home || '', source: 'In-Hand Salary' },
      college: { type: 'Expense',           category: 'Education',     item: 'College Fee', amount: cfg.college || '', source: 'In-Hand Salary' },
      kametti: { type: 'Savings / Kametti', category: 'Kametti',       item: 'Kametti Contribution', amount: cfg.kametti || '', source: 'In-Hand Salary' },
      gold:    { type: 'Asset',             category: 'Gold / Assets', item: 'Gold Coin', source: 'UPI / Bank' },
    };
    openModal(map[p] || {});
  }

  function openEdit(id) {
    const tx = ledger.transactions.find(t => t.id === id);
    if (!tx) return;
    document.getElementById('txId').value = tx.id;
    document.getElementById('modalTitle').textContent = 'Edit Entry';
    document.getElementById('btnSaveModal').textContent = 'Update';
    document.getElementById('btnDeleteModal').hidden = false;
    setType(tx.type);
    document.getElementById('txAmount').value = tx.amount;
    document.getElementById('txItem').value = tx.item;
    document.getElementById('txCategory').value = tx.category;
    document.getElementById('txSource').value = tx.source || 'In-Hand Salary';
    document.getElementById('txDate').value = tx.date;
    document.getElementById('txTime').value = tx.time || '12:00';
    document.getElementById('txNote').value = tx.note || '';
    document.getElementById('txModal').hidden = false;
  }

  const closeModal = () => { document.getElementById('txModal').hidden = true; };

  function showToast(msg, undo = false) {
    clearTimeout(toastTimer);
    document.getElementById('toastMsg').textContent = msg;
    document.getElementById('toastUndo').hidden = !undo;
    document.getElementById('toast').hidden = false;
    toastTimer = setTimeout(() => { document.getElementById('toast').hidden = true; }, undo ? 5000 : 2600);
  }

  function logMonthBundle(ym) {
    const { time } = nowParts();
    const c = ledger.settings;
    if (ledger.transactions.some(t => t.date.startsWith(ym) && t.category === 'Salary')) return;
    ledger.transactions.push(
      { id: uid(), date: `${ym}-01`, time, item: 'Monthly Salary (In-Hand)',   type: 'Income',            category: 'Salary',        amount: c.salary,  source: 'In-Hand Salary', note: 'Monthly bundle' },
      { id: uid(), date: `${ym}-05`, time, item: 'Sent Home (Family Support)', type: 'Expense',           category: 'Family / Home', amount: c.home,    source: 'In-Hand Salary', note: 'Monthly bundle' },
      { id: uid(), date: `${ym}-05`, time, item: 'College Fee',                type: 'Expense',           category: 'Education',     amount: c.college, source: 'In-Hand Salary', note: 'Monthly bundle' },
      { id: uid(), date: `${ym}-05`, time, item: 'Kametti Contribution',       type: 'Savings / Kametti', category: 'Kametti',       amount: c.kametti, source: 'In-Hand Salary', note: 'Monthly bundle' },
    );
    commitChange();
    showToast(`Logged ${formatMonthLabel(ym)}`);
  }

  function downloadFile(name, content, mime) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([content], { type: mime }));
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  function handleInstallClick() {
    if (deferredInstallPrompt) {
      deferredInstallPrompt.prompt();
      deferredInstallPrompt.userChoice.finally(() => { deferredInstallPrompt = null; });
    } else {
      document.getElementById('installModal').hidden = false;
    }
  }

  // ---- Events ----
  function bindEvents() {
    // Auth setup
    document.getElementById('setupClientForm').addEventListener('submit', e => {
      e.preventDefault();
      const cid = document.getElementById('setupClientIdInput').value.trim();
      if (!cid.includes('.apps.googleusercontent.com')) {
        showAuthAlert('That does not look like a valid Google OAuth Client ID (should end with .apps.googleusercontent.com).');
        return;
      }
      localStorage.setItem(CLIENT_ID_KEY, cid);
      showAuthAlert('');
      updateAuthScreenMode(false);
    });
    document.getElementById('btnCopyOrigin').addEventListener('click', () => {
      navigator.clipboard?.writeText(window.location.origin);
      document.getElementById('btnCopyOrigin').textContent = 'Copied!';
      setTimeout(() => { document.getElementById('btnCopyOrigin').textContent = 'Copy'; }, 1500);
    });
    document.getElementById('btnEditClientId').addEventListener('click', () => updateAuthScreenMode(true));
    document.getElementById('btnGoogleSignIn').addEventListener('click', () => triggerSignIn(''));
    document.getElementById('btnSignOut').addEventListener('click', () => revokeAndLock(''));

    // Install PWA
    window.addEventListener('beforeinstallprompt', e => {
      e.preventDefault();
      deferredInstallPrompt = e;
      document.getElementById('btnInstallFromAuth').hidden = false;
      document.getElementById('btnInstallSidebar').hidden = false;
    });
    ['btnInstallFromAuth', 'btnInstallSidebar', 'btnInstallSettings'].forEach(id =>
      document.getElementById(id).addEventListener('click', handleInstallClick)
    );
    document.getElementById('btnCloseInstall').addEventListener('click', () => { document.getElementById('installModal').hidden = true; });
    document.getElementById('installModal').addEventListener('click', e => { if (e.target.id === 'installModal') document.getElementById('installModal').hidden = true; });

    // Nav & Theme & Sync
    document.querySelectorAll('[data-view]').forEach(b => b.addEventListener('click', () => switchView(b.dataset.view)));
    document.querySelectorAll('[data-goto]').forEach(b => b.addEventListener('click', () => switchView(b.dataset.goto)));
    document.getElementById('themeToggle').addEventListener('click', toggleTheme);
    document.getElementById('themeToggleMobile').addEventListener('click', toggleTheme);
    document.getElementById('btnSyncNow').addEventListener('click', pullFromDrive);
    document.getElementById('btnSyncMobile').addEventListener('click', pullFromDrive);
    document.getElementById('btnForcePull').addEventListener('click', pullFromDrive);
    document.getElementById('btnForcePush').addEventListener('click', pushToDriveImmediate);

    // Re-sync when switching back to the app on phone/PC
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && accessToken && Date.now() < tokenExpiresAt) pullFromDrive();
    });

    document.getElementById('globalMonthFilter').addEventListener('change', e => { globalMonth = e.target.value; render(); });
    ['btnOpenAddSidebar', 'btnOpenAddTop', 'btnOpenAddMobile'].forEach(id => document.getElementById(id).addEventListener('click', () => openModal()));
    document.getElementById('btnCancelModal').addEventListener('click', closeModal);
    document.getElementById('txModal').addEventListener('click', e => { if (e.target.id === 'txModal') closeModal(); });

    document.querySelectorAll('#typeSegmented .seg').forEach(b => b.addEventListener('click', () => {
      setType(b.dataset.type);
      if (b.dataset.type === 'Income') document.getElementById('txCategory').value = 'Salary';
      if (b.dataset.type === 'Asset') document.getElementById('txCategory').value = 'Gold / Assets';
      if (b.dataset.type === 'Savings / Kametti') document.getElementById('txCategory').value = 'Kametti';
    }));
    document.getElementById('btnSetNow').addEventListener('click', () => {
      const n = nowParts();
      document.getElementById('txDate').value = n.date;
      document.getElementById('txTime').value = n.time;
    });

    document.getElementById('quickChips').addEventListener('click', e => {
      const chip = e.target.closest('[data-preset]');
      if (chip) openPreset(chip.dataset.preset);
    });

    // Fast Form
    document.getElementById('fastType').addEventListener('change', e => {
      if (e.target.value === 'Income') document.getElementById('fastCategory').value = 'Salary';
      if (e.target.value === 'Asset') document.getElementById('fastCategory').value = 'Gold / Assets';
      if (e.target.value === 'Savings / Kametti') document.getElementById('fastCategory').value = 'Kametti';
    });
    document.getElementById('fastEntryForm').addEventListener('submit', e => {
      e.preventDefault();
      const now = nowParts();
      const amt = Number(document.getElementById('fastAmount').value);
      const item = document.getElementById('fastItem').value.trim();
      if (!item || !(amt > 0)) return;
      ledger.transactions.push({
        id: uid(), date: now.date, time: now.time, item, amount: amt,
        type: document.getElementById('fastType').value,
        category: document.getElementById('fastCategory').value,
        source: document.getElementById('fastType').value === 'Income' ? 'In-Hand Salary' : 'UPI / Bank',
        note: '',
      });
      commitChange();
      e.target.reset();
      showToast(`Saved ${fmtINR(amt)} · ${formatTime12(now.time)}`);
    });

    // Modal Submit & Delete
    document.getElementById('txForm').addEventListener('submit', e => {
      e.preventDefault();
      const id = document.getElementById('txId').value;
      const p = {
        id: id || uid(),
        type: getType(),
        amount: Number(document.getElementById('txAmount').value),
        item: document.getElementById('txItem').value.trim(),
        category: document.getElementById('txCategory').value,
        source: document.getElementById('txSource').value,
        date: document.getElementById('txDate').value,
        time: document.getElementById('txTime').value,
        note: document.getElementById('txNote').value.trim(),
      };
      if (!p.item || !(p.amount > 0)) return;
      if (id) {
        const i = ledger.transactions.findIndex(t => t.id === id);
        if (i !== -1) ledger.transactions[i] = p;
        showToast('Updated');
      } else {
        ledger.transactions.push(p);
        showToast(`Saved ${fmtINR(p.amount)} · ${formatTime12(p.time)}`);
      }
      commitChange();
      closeModal();
    });

    document.getElementById('btnDeleteModal').addEventListener('click', () => {
      const id = document.getElementById('txId').value;
      const i = ledger.transactions.findIndex(t => t.id === id);
      if (i === -1) return;
      lastDeleted = { item: ledger.transactions[i], idx: i };
      ledger.transactions.splice(i, 1);
      commitChange();
      closeModal();
      showToast('Deleted', true);
    });
    document.getElementById('toastUndo').addEventListener('click', () => {
      if (!lastDeleted) return;
      ledger.transactions.splice(lastDeleted.idx, 0, lastDeleted.item);
      lastDeleted = null;
      commitChange();
      document.getElementById('toast').hidden = true;
    });

    // Filters & Search
    document.getElementById('activityFilters').addEventListener('click', e => {
      const p = e.target.closest('[data-filter]');
      if (!p) return;
      activityFilter = p.dataset.filter;
      document.querySelectorAll('#activityFilters .pill').forEach(el => el.classList.toggle('active', el === p));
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
      commitChange();
      showToast('Baseline saved & synced');
    });

    document.getElementById('btnExportCsv').addEventListener('click', () => {
      const q = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
      const rows = sortedTx(ledger.transactions).map(t => [t.date, t.time, t.item, t.type, t.category, t.amount, t.source, t.note].map(q).join(','));
      downloadFile('money-track-export.csv', ['Date,Time,Item,Type,Category,Amount (INR),Source,Notes', ...rows].join('\n'), 'text/csv');
      showToast('CSV exported');
    });
    document.getElementById('btnExportJson').addEventListener('click', () => {
      downloadFile('money-track-ledger.json', JSON.stringify(ledger, null, 2), 'application/json');
      showToast('JSON backup downloaded');
    });
    document.getElementById('importJsonInput').addEventListener('change', async e => {
      const f = e.target.files?.[0];
      if (!f) return;
      try {
        ledger = normalizeLedger(JSON.parse(await f.text()));
        commitChange();
        showToast(`Imported ${ledger.transactions.length} entries & synced to Drive`);
      } catch (err) { showToast('Invalid JSON: ' + err.message); }
      e.target.value = '';
    });

    document.addEventListener('keydown', e => {
      if (e.key === 'Escape') { closeModal(); document.getElementById('installModal').hidden = true; }
    });
  }

  function tickClock() {
    const s = new Date().toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true });
    document.getElementById('liveClock').textContent = s;
  }

  // ---- Boot ----
  applyTheme(getTheme());
  bindEvents();
  updateAuthScreenMode(false);
  tickClock();
  setInterval(tickClock, 15000);

  // Register Service Worker for offline PWA installability
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }
})();
