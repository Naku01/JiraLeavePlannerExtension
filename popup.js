/**
 * Leave Calendar Updater – popup logic
 *
 * Uses the unofficial Confluence Team Calendars API via existing browser session.
 *
 *   GET  <confluence>/rest/calendar-services/1.0/calendar/subcalendars.json
 *   PUT  <confluence>/rest/calendar-services/1.0/calendar/events.json
 */

const CAL_API             = '/rest/calendar-services/1.0/calendar';
const MONTHS              = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
const DEFAULT_CONFLUENCE  = 'https://technia.jira.com/wiki';

// ── State ──────────────────────────────────────────────────────────────────

let confluenceBase   = '';
let calendars        = [];   // [{id, displayName, spaceName, timezone}]
let resolvedUserName = '';   // person's display name → used as the "what" field
let resolvedPersonId = '';   // accountId / userKey resolved at startup

// ── DOM refs ───────────────────────────────────────────────────────────────

const els = {
  startDate   : document.getElementById('startDate'),
  endDate     : document.getElementById('endDate'),
  leaveTitle  : document.getElementById('leaveTitle'),
  calList     : document.getElementById('calList'),
  calLoading  : document.getElementById('calLoading'),
  selectAllRow: document.getElementById('selectAllRow'),
  selectAll   : document.getElementById('selectAll'),
  refreshBtn  : document.getElementById('refreshBtn'),
  submitBtn   : document.getElementById('submitBtn'),
  clearBtn    : document.getElementById('clearBtn'),
  status      : document.getElementById('status'),
  sessionDot  : document.getElementById('sessionDot'),
  sessionText : document.getElementById('sessionText'),
};

// ── Init ───────────────────────────────────────────────────────────────────

async function init() {
  setDefaultDates();
  confluenceBase = await resolveConfluenceBase();
  // Parallel: session check + calendar pre-load
  checkSessionAndFillUser(confluenceBase);
  loadCalendars();
}

function setDefaultDates() {
  const fmt = d => d.toISOString().slice(0, 10);
  const today = new Date();
  els.startDate.value = fmt(today);
  els.endDate.value   = fmt(today);
}

// ── Host detection ─────────────────────────────────────────────────────────

async function resolveConfluenceBase() {
  // 1. Saved custom host
  const { customHost } = await chrome.storage.local.get('customHost');
  if (customHost) return normaliseHost(customHost);

  // 2. Active tab (if user is on an Atlassian page)
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab?.url) {
      const u = new URL(tab.url);
      if (u.hostname.endsWith('atlassian.net') || u.hostname.endsWith('jira.com')) {
        return `${u.protocol}//${u.hostname}/wiki`;
      }
    }
  } catch (_) {}

  // 3. Hardcoded default — persisted for future opens
  await chrome.storage.local.set({ customHost: DEFAULT_CONFLUENCE });
  return normaliseHost(DEFAULT_CONFLUENCE);
}

function normaliseHost(raw) {
  const s = raw.trim().replace(/\/$/, '');
  if (!isAllowedHost(s)) return '';
  if (s.endsWith('/wiki')) return s;
  return `${s}/wiki`;
}

/** Only accept URLs whose hostname ends with atlassian.net or jira.com. */
function isAllowedHost(url) {
  try {
    const { hostname, protocol } = new URL(url.startsWith('http') ? url : `https://${url}`);
    return protocol === 'https:' &&
      (hostname.endsWith('.atlassian.net') || hostname.endsWith('.jira.com') ||
       hostname === 'atlassian.net'        || hostname === 'jira.com');
  } catch (_) { return false; }
}

// ── Session indicator + user auto-fill ─────────────────────────────────────
//
// Confluence Team Calendar validates the person against Confluence's user store.
// We call Confluence's /rest/api/user/current to get the display name and correct
// identifier (userKey for Server/DC, accountId for Cloud).

async function checkSessionAndFillUser(base) {
  setSessionStatus('loading', 'Checking Confluence session…');

  try {
    const me   = await apiFetch(`${base}/rest/api/user/current`);
    const id   = me.userKey || me.accountId || me.key || me.username || '';
    const name = me.displayName || me.publicName || me.name || id;

    if (!id) throw new Error('No user ID in response');

    resolvedPersonId = id;
    resolvedUserName = name;
    setSessionStatus('ok', `Logged in as ${name}`);
    console.log('[LeaveCalendar] session OK — person id:', id, 'name:', name);
  } catch (_) {
    // Fallback: Jira /myself (Cloud accountId also works for Confluence)
    const jiraBase = base.replace(/\/wiki$/, '');
    try {
      const me   = await apiFetch(`${jiraBase}/rest/api/3/myself`);
      const id   = me.accountId || me.key || '';
      const name = me.displayName || me.emailAddress || id;

      if (!id) throw new Error('No user ID');

      resolvedPersonId = id;
      resolvedUserName = name;
      setSessionStatus('ok', `Logged in as ${name}`);
      console.log('[LeaveCalendar] session OK (Jira fallback) — person id:', id);
    } catch (__) {
      setSessionStatus('error', 'Not logged in — open Confluence first, then click ↻ Refresh');
    }
  }
}

function setSessionStatus(state, text) {
  els.sessionDot.className    = `session-dot ${state}`;
  els.sessionText.textContent = text;
}

// ── Calendar loading ───────────────────────────────────────────────────────

async function loadCalendars() {
  els.calList.innerHTML = '';
  els.calList.appendChild(els.calLoading);
  els.calLoading.textContent  = 'Loading calendars…';
  els.calLoading.style.display = 'block';
  els.selectAllRow.style.display = 'none';
  els.submitBtn.disabled = true;
  hideStatus();

  try {
    const data = await apiFetch(`${confluenceBase}${CAL_API}/subcalendars.json`);
    console.log('[LeaveCalendar] subcalendars raw:', JSON.stringify(data, null, 2));

    calendars = extractLeaveCalendars(data);
    console.log('[LeaveCalendar] leave calendars:', calendars.map(c => `${c.displayName} → ${c.id}`));

    if (!calendars.length) { showCalEmpty('No leave calendars found for your account.'); return; }
    renderCalendars(calendars);
  } catch (err) {
    console.error('[LeaveCalendar] loadCalendars error:', err);
    showCalEmpty(`Failed to load calendars: ${err.message}`);
  }
}

// ── Calendar extraction ────────────────────────────────────────────────────
//
// Strategy confirmed from live browser network traffic:
//   • The subCalendarId to POST is the PARENT calendar's id
//   • We only include parents that have at least one "leaves" child
//   • Each parent has a unique meaningful name → no duplicates possible

function extractLeaveCalendars(data) {
  const top  = Array.isArray(data) ? data : (data.payload || data.subCalendars || []);
  const seen = new Set();
  const results = [];

  for (const item of top) {
    const cal      = item.subCalendar || item;
    const children = item.childSubCalendars || [];

    if ((cal.subscriptionType || '') !== 'parent') continue;

    const hasLeaves = children.some(child => {
      const c = child.subCalendar || child;
      return (c.subscriptionType || '') === 'leaves';
    });
    if (!hasLeaves) continue;

    const id = cal.id || '';
    if (!id || seen.has(id)) continue;
    seen.add(id);

    results.push({
      id,
      displayName: cal.name || cal.title || id,
      spaceName  : cal.spaceName || cal.spaceKey || '',
      timezone   : cal.timeZoneId || 'UTC',
    });
  }

  return results;
}

// ── Rendering ──────────────────────────────────────────────────────────────

function renderCalendars(cals) {
  els.calList.innerHTML = '';
  cals.forEach(cal => {
    const row = document.createElement('div');
    row.className = 'cal-item';

    // Build DOM nodes directly — avoids any innerHTML injection risk on id/value
    const cb = document.createElement('input');
    cb.type    = 'checkbox';
    cb.value   = cal.id;
    cb.id      = `cal_${cal.id}`;
    cb.checked = true;

    const nameDiv = document.createElement('div');
    nameDiv.style.cssText = 'flex:1;min-width:0;';

    const calName = document.createElement('div');
    calName.className   = 'cal-name';
    calName.textContent = cal.displayName;
    nameDiv.appendChild(calName);

    if (cal.spaceName) {
      const calSpace = document.createElement('div');
      calSpace.className   = 'cal-space';
      calSpace.textContent = cal.spaceName;
      nameDiv.appendChild(calSpace);
    }

    row.appendChild(cb);
    row.appendChild(nameDiv);
    row.addEventListener('click', e => {
      if (e.target.tagName !== 'INPUT') cb.checked ^= true;
      updateSubmitState();
    });
    els.calList.appendChild(row);
  });

  els.selectAllRow.style.display = 'flex';
  els.selectAll.checked = true;
  updateSubmitState();
}

function showCalEmpty(msg) {
  els.calList.innerHTML = `<div class="cal-empty">${escHtml(msg)}</div>`;
  els.submitBtn.disabled = true;
}

function updateSubmitState() {
  const checked = getCheckedIds();
  els.submitBtn.disabled = !checked.length;
  const allCbs = els.calList.querySelectorAll('input[type="checkbox"]');
  if (allCbs.length) {
    els.selectAll.checked       = checked.length === allCbs.length;
    els.selectAll.indeterminate = checked.length > 0 && checked.length < allCbs.length;
  }
}

function getCheckedIds() {
  return [...els.calList.querySelectorAll('input[type="checkbox"]:checked')]
    .map(cb => cb.value).filter(Boolean);
}

// ── Submit ─────────────────────────────────────────────────────────────────

async function submitLeave() {
  const startDate = els.startDate.value;
  const endDate   = els.endDate.value;
  // Strip any HTML tags from user input before sending to the API
  const note      = stripTags(els.leaveTitle.value.trim());
  const ids       = getCheckedIds();

  if (!startDate || !endDate)                     { showStatus('error', 'Please set both start and end dates.'); return; }
  if (new Date(endDate) < new Date(startDate))    { showStatus('error', 'End date must be on or after start date.'); return; }
  if (!ids.length)                                { showStatus('error', 'Select at least one calendar.'); return; }
  if (!resolvedPersonId) {
    showStatus('error', 'User ID not detected — open Confluence in this browser, then click ↻ Refresh.');
    return;
  }

  els.submitBtn.disabled = true;
  showStatus('info', `Submitting leave to ${ids.length} calendar(s)…`);

  const results = await Promise.allSettled(
    ids.map(id => addLeaveEvent(confluenceBase, id, resolvedPersonId, startDate, endDate, note))
  );

  const successes = results.filter(r => r.status === 'fulfilled' && r.value?.success);
  const failures  = results.filter(r => r.status !== 'fulfilled' || !r.value?.success);
  const kind      = failures.length === 0 ? 'success' : (successes.length ? 'info' : 'error');
  const summary   = failures.length === 0
    ? `✓ Leave added to ${successes.length} calendar(s).`
    : `${successes.length} succeeded, ${failures.length} failed.`;

  showStatus(kind, summary + buildResultDetail(ids, results));
  els.submitBtn.disabled = !ids.length;
}

function buildResultDetail(ids, results) {
  const rows = ids.map((id, i) => {
    const r    = results[i];
    const cal  = calendars.find(c => c.id === id);
    const name = cal ? cal.displayName : id.slice(0, 8) + '…';
    const ok   = r.status === 'fulfilled' && r.value?.success;
    let msg    = ok ? 'Added' : (r.reason?.message || r.value?.message || 'Failed');

    if (!ok && msg.toLowerCase().includes('invalid user')) {
      msg += ' — open this calendar in Confluence and add yourself as a Person, then retry.';
    }

    return `<div class="result-row ${ok ? 'ok' : 'err'}">
      <span class="dot">●</span>
      <span>${escHtml(name)}: ${escHtml(msg)}</span>
    </div>`;
  }).join('');
  return `<div class="result-list">${rows}</div>`;
}

// ── Confluence Team Calendar API ───────────────────────────────────────────

/**
 * Date formatter: Confluence Cloud Team Calendars expects "Jun 25, 2026" format.
 * Confirmed via live network traffic.
 */
function fmtCalDate(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return `${MONTHS[m - 1]} ${d}, ${y}`;
}

/**
 * Atlassian Cloud Team Calendars require the person field as an ARI:
 *   ari:cloud:identity::user/<accountId>
 * Server/DC instances use the raw userKey without prefix.
 */
function formatPersonId(base, id) {
  if (!id || id.startsWith('ari:')) return id;
  const isCloud = /\.atlassian\.net|\.jira\.com|jira-dev\.com/.test(base);
  return isCloud ? `ari:cloud:identity::user/${id}` : id;
}

/** System IANA timezone (e.g. "Asia/Calcutta"). Used in every leave event PUT. */
const SYSTEM_TIMEZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;

async function addLeaveEvent(base, subCalendarId, personId, startDate, endDate, note) {
  const url    = `${base}${CAL_API}/events.json`;
  const what   = resolvedUserName || 'Leave';
  const person = formatPersonId(base, personId);

  console.log('[LeaveCalendar] submitting leave — what:', what, 'person:', person,
    'dates:', fmtCalDate(startDate), '→', fmtCalDate(endDate));

  const params = new URLSearchParams({
    subCalendarId,
    eventType                : 'leaves',
    allDayEvent              : 'true',
    startDate                : fmtCalDate(startDate),
    endDate                  : fmtCalDate(endDate),
    what,
    description              : note,
    person,
    editAllInRecurrenceSeries: 'true',
    userTimeZoneId           : SYSTEM_TIMEZONE,
    notifyWatchers           : 'false',
    mentionedUserNote        : note,
  });

  console.log('[LeaveCalendar] PUT event', subCalendarId, params.toString());

  const resp = await fetch(url, {
    method      : 'PUT',
    credentials : 'include',
    headers     : {
      'Content-Type'      : 'application/x-www-form-urlencoded',
      'X-Atlassian-Token' : 'no-check',
    },
    body: params.toString(),
  });

  const text = await resp.text().catch(() => '');
  console.log('[LeaveCalendar] PUT response', resp.status, text);

  if (resp.ok) {
    try {
      const json = JSON.parse(text);
      if (json.success === false) {
        const fe  = json.fieldErrors?.[0];
        const msg = fe?.errorMessages?.[0] || json.message || text.slice(0, 300);
        return { success: false, message: msg };
      }
    } catch (_) {}
    return { success: true };
  }

  let errMsg = `HTTP ${resp.status}`;
  try {
    const json = JSON.parse(text);
    const fe   = json.fieldErrors?.[0];
    errMsg    += ': ' + (fe?.errorMessages?.[0] || json.message || text.slice(0, 300));
  } catch (_) { errMsg += ': ' + text.slice(0, 300); }

  return { success: false, message: errMsg };
}

async function apiFetch(url) {
  const resp = await fetch(url, {
    credentials: 'include',
    headers    : { Accept: 'application/json', 'X-Atlassian-Token': 'no-check' },
  });
  if (!resp.ok) throw new Error(`HTTP ${resp.status} at ${url}`);
  return resp.json();
}

// ── UI helpers ─────────────────────────────────────────────────────────────

function showStatus(type, html) {
  els.status.className = `status ${type}`;
  els.status.innerHTML = html;
}

function hideStatus() {
  els.status.className = 'status';
  els.status.innerHTML = '';
}

function escHtml(s) {
  return String(s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;')
    .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/** Remove any HTML tags from a string before sending to external APIs. */
function stripTags(s) {
  return String(s).replace(/<[^>]*>/g, '');
}

// ── Event listeners ────────────────────────────────────────────────────────

els.refreshBtn.addEventListener('click', () => {
  checkSessionAndFillUser(confluenceBase);
  loadCalendars();
});

els.selectAll.addEventListener('change', () => {
  els.calList.querySelectorAll('input[type="checkbox"]')
    .forEach(cb => { cb.checked = els.selectAll.checked; });
  updateSubmitState();
});

els.submitBtn.addEventListener('click', submitLeave);

els.clearBtn.addEventListener('click', () => {
  setDefaultDates();
  els.leaveTitle.value = '';
  hideStatus();
});

// ── Boot ───────────────────────────────────────────────────────────────────
init();
