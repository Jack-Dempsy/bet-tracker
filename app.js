import { parseSlip } from './parser.js';
import { betStatus, betProfit, betReturn, paidOdds, totals, startOfWeek } from './calc.js';

// ---------- Saved data ----------
// Everything lives on this phone, in the web app's own storage. Settings has a
// backup button: use it now and then.
const KEY = 'bettracker.v1';
const defaults = () => ({
  settings: { unitSize: 10, currency: '$', weekStart: 1, lossLimit: 0 },
  bets: [],
  transactions: [],
});
function load() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY));
    if (s && Array.isArray(s.bets)) return { ...defaults(), ...s, settings: { ...defaults().settings, ...s.settings } };
  } catch {}
  return defaults();
}
let state = load();
function save(msg) {
  localStorage.setItem(KEY, JSON.stringify(state));
  render();
  if (msg) toast(msg);
}
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});

// ---------- Helpers ----------
const $ = (s, el = document) => el.querySelector(s);
const uid = () => Math.random().toString(36).slice(2, 9) + Date.now().toString(36);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const cur = () => state.settings.currency || '$';
const money = (v, sign = false) => {
  const x = Number(v) || 0;
  const s = Math.abs(x).toLocaleString('en-AU', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return (x < 0 ? '−' : sign && x > 0 ? '+' : '') + cur() + s;
};
const pct = (v, sign = true) => (v == null ? '—' : (v < 0 ? '−' : sign && v > 0 ? '+' : '') + Math.abs(v * 100).toFixed(1) + '%');
const unitsTxt = (v) => (Math.round(v * 100) / 100).toLocaleString('en-AU') + 'u';
const tone = (v) => (v > 0 ? 'pos' : v < 0 ? 'neg' : '');
const day = (d) => new Date(d).toLocaleDateString('en-AU', { weekday: 'short', day: 'numeric', month: 'short' });
const dayShort = (d) => new Date(d).toLocaleDateString('en-AU', { day: 'numeric', month: 'short' });
const isoLocal = (d) => { const x = new Date(d); x.setMinutes(x.getMinutes() - x.getTimezoneOffset()); return x.toISOString().slice(0, 16); };
const fromLocal = (s) => (s ? new Date(s).toISOString() : new Date().toISOString());
const TYPE_LABEL = { single: 'Single', multi: 'Multi', sgm: 'Same game multi', other: 'Other' };
const STATUS_LABEL = { pending: 'Pending', won: 'Won', lost: 'Lost', void: 'Void', cashout: 'Cashed out' };
const KIND_LABEL = { deposit: 'Deposit', withdraw: 'Withdrawal', toSafe: 'To safe harbour', fromSafe: 'From safe harbour' };

function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toast.t);
  toast.t = setTimeout(() => (t.hidden = true), 2200);
}

// ---------- Navigation ----------
let tab = 'home';
let betFilter = 'pending';
const TITLES = { home: 'Home', bets: 'Bets', bank: 'Bank', settings: 'Settings' };
document.querySelectorAll('.tabs button').forEach((b) =>
  b.addEventListener('click', () => { tab = b.dataset.tab; render(); window.scrollTo(0, 0); })
);

function render() {
  document.querySelectorAll('.tabs button').forEach((b) => b.classList.toggle('on', b.dataset.tab === tab));
  $('#title').textContent = TITLES[tab];
  $('#fab').hidden = tab === 'settings' || tab === 'bank';
  const t = totals(state);
  $('#view').innerHTML = { home: homeView, bets: betsView, bank: bankView, settings: settingsView }[tab](t);
  if (tab === 'home') wireChart(t);
}

// ---------- Home ----------
function homeView(t) {
  const w = t.thisWeek;
  const limit = Number(state.settings.lossLimit) || 0;
  let banner = '';
  if (limit && w && w.profit <= -limit) {
    banner = `<div class="banner stop">You've hit your weekly loss limit (${money(limit)}). This week: ${money(w.profit)}.</div>`;
  } else if (limit && w && w.profit <= -0.8 * limit) {
    banner = `<div class="banner warn">Close to your weekly loss limit: ${money(w.profit)} of −${money(limit)}.</div>`;
  }
  if (!state.bets.length && !state.transactions.length) {
    return `<div class="card"><p><b>Welcome.</b> Start by adding your starting bank on the <b>Bank</b> tab (a deposit), then add bets with <b>+ Bet</b>.</p>
      <p class="muted small">Your unit size is ${money(state.settings.unitSize)}. Change it in Settings.</p></div>`;
  }
  const legRate = t.legRate == null ? '—' : Math.round(t.legRate * 100) + '%';
  const weekWord = state.settings.weekStart == 0 ? 'Sun' : 'Mon';
  return `${banner}
  <div class="tiles">
    <div class="tile hero">
      <div class="label">This week's bank growth</div>
      <div class="value ${tone(w?.profit)}">${w ? pct(w.growth) : '—'}</div>
      <div class="sub">${w ? `${money(w.profit, true)} from ${w.bets} settled bet${w.bets === 1 ? '' : 's'} · week starts ${weekWord}` : 'No activity this week'}</div>
    </div>
    <div class="tile"><div class="label">Bank</div><div class="value num">${money(t.bank)}</div><div class="sub">${money(t.inPlay)} in play</div></div>
    <div class="tile"><div class="label">Safe harbour</div><div class="value num">${money(t.safe)}</div><div class="sub">Moved out of the bank</div></div>
    <div class="tile"><div class="label">Units wagered</div><div class="value num">${unitsTxt(t.units)}</div><div class="sub">Units profit <span class="${tone(t.unitsProfit)}">${t.unitsProfit > 0 ? '+' : ''}${unitsTxt(t.unitsProfit)}</span></div></div>
    <div class="tile"><div class="label">Legs won / lost</div><div class="value num">${t.legs.won} / ${t.legs.lost}</div><div class="sub">${legRate} of legs won${t.legs.void ? ` · ${t.legs.void} void` : ''}</div></div>
    <div class="tile"><div class="label">Profit</div><div class="value num ${tone(t.profit)}">${money(t.profit, true)}</div><div class="sub">Return on stakes ${pct(t.roi)}</div></div>
    <div class="tile"><div class="label">Bets won / lost</div><div class="value num">${t.bets.won + t.bets.cashout} / ${t.bets.lost}</div><div class="sub">${t.bets.pending} pending</div></div>
  </div>
  ${chartBlock(t)}`;
}

// Weekly growth chart: one bar per week, blue above zero, red below.
const CH = { w: 340, h: 170, l: 36, r: 6, t: 10, b: 22 };
function chartBlock(t) {
  const weeks = t.weeks.slice(-12);
  if (!weeks.length) return '';
  const vals = weeks.map((w) => w.growth ?? 0);
  let max = Math.max(0.05, ...vals), min = Math.min(-0.05, ...vals);
  const pad = (max - min) * 0.1; max += pad; min -= pad;
  const y = (v) => CH.t + ((max - v) / (max - min)) * (CH.h - CH.t - CH.b);
  const plotW = CH.w - CH.l - CH.r;
  const slot = plotW / weeks.length;
  const bw = Math.max(4, Math.min(28, slot - 2));
  const y0 = y(0);
  const r = 4;
  let bars = '';
  weeks.forEach((w, i) => {
    const v = w.growth ?? 0;
    const x = CH.l + i * slot + (slot - bw) / 2;
    const yv = y(v);
    const hgt = Math.abs(yv - y0);
    const rr = Math.min(r, hgt, bw / 2);
    // Round only the end away from zero.
    const d = v >= 0
      ? `M${x},${y0} V${yv + rr} Q${x},${yv} ${x + rr},${yv} H${x + bw - rr} Q${x + bw},${yv} ${x + bw},${yv + rr} V${y0} Z`
      : `M${x},${y0} V${yv - rr} Q${x},${yv} ${x + rr},${yv} H${x + bw - rr} Q${x + bw},${yv} ${x + bw},${yv - rr} V${y0} Z`;
    if (hgt > 0.5) bars += `<path class="bar ${v >= 0 ? 'gain' : 'loss'}" data-i="${i}" d="${d}"/>`;
    bars += `<rect class="hit" data-i="${i}" x="${CH.l + i * slot}" y="${CH.t}" width="${slot}" height="${CH.h - CH.t - CH.b}"/>`;
  });
  const ticks = [max, 0, min].map((v) => `<line class="${v === 0 ? 'zero' : 'grid'}" x1="${CH.l}" x2="${CH.w - CH.r}" y1="${y(v)}" y2="${y(v)}"/>
    <text class="tick" x="${CH.l - 6}" y="${y(v) + 4}" text-anchor="end">${v === 0 ? '0%' : pct(v).replace('.0%', '%')}</text>`).join('');
  const first = weeks[0].start, last = weeks[weeks.length - 1].start;
  const labels = `<text class="tick" x="${CH.l}" y="${CH.h - 4}">${dayShort(first)}</text>
    <text class="tick" x="${CH.w - CH.r}" y="${CH.h - 4}" text-anchor="end">${weeks.length > 1 ? dayShort(last) : ''}</text>`;
  const rows = t.weeks.slice().reverse().map((w) => `<tr><td>${dayShort(w.start)}</td><td>${money(w.startBank)}</td><td class="${tone(w.profit)}">${money(w.profit, true)}</td><td class="${tone(w.profit)}">${pct(w.growth)}</td></tr>`).join('');
  return `<h2>Bank growth by week</h2>
  <div class="card chart">
    <div class="legend"><span><i style="background:var(--gain)"></i>Grew</span><span><i style="background:var(--loss)"></i>Shrank</span></div>
    <svg viewBox="0 0 ${CH.w} ${CH.h}" role="img" aria-label="Weekly bank growth, last ${weeks.length} weeks">${ticks}${bars}${labels}</svg>
    <div class="tip muted" id="tip">Tap a bar for that week.</div>
    <details><summary>Show as table</summary>
      <table><thead><tr><th>Week of</th><th>Start bank</th><th>Profit</th><th>Growth</th></tr></thead><tbody>${rows}</tbody></table>
    </details>
  </div>`;
}
function wireChart(t) {
  const weeks = t.weeks.slice(-12);
  const svg = $('.chart svg');
  if (!svg) return;
  const show = (i) => {
    const w = weeks[i];
    svg.querySelectorAll('.bar').forEach((b) => b.classList.toggle('dim', b.dataset.i != i));
    $('#tip').innerHTML = `Week of ${esc(dayShort(w.start))}: <b class="${tone(w.profit)}">${pct(w.growth)}</b> (${money(w.profit, true)}, ${w.bets} bet${w.bets === 1 ? '' : 's'})`;
  };
  svg.querySelectorAll('.hit').forEach((h) => {
    h.addEventListener('click', () => show(h.dataset.i));
    h.addEventListener('mouseenter', () => show(h.dataset.i));
  });
}

// ---------- Bets ----------
function betsView() {
  const filters = [['pending', 'Pending'], ['settled', 'Settled'], ['all', 'All']];
  const list = state.bets
    .filter((b) => betFilter === 'all' || (betFilter === 'pending') === (betStatus(b) === 'pending'))
    .sort((a, b) => new Date(b.placedAt) - new Date(a.placedAt));
  const chips = `<div class="chips">${filters.map(([k, l]) => `<button class="chip ${betFilter === k ? 'on' : ''}" data-act="filter" data-k="${k}">${l}</button>`).join('')}</div>`;
  if (!list.length) return chips + `<div class="card muted">No ${betFilter === 'all' ? '' : betFilter + ' '}bets yet. Tap <b>+ Bet</b> to add one.</div>`;
  return chips + list.map(betCard).join('');
}
function betCard(b) {
  const s = betStatus(b);
  const p = betProfit(b);
  const units = Number(b.units) || 0;
  const legs = (b.legs || []).map((l, i) => `
    <div class="leg">
      <div class="row"><div class="sel">${esc(l.selection || 'Leg ' + (i + 1))}</div><div class="num muted">${l.odds ? '@ ' + Number(l.odds).toFixed(2) : ''}</div></div>
      ${l.market ? `<div class="mkt">${esc(l.market)}</div>` : ''}
      ${b.cashout == null ? `<div class="wlv">${['won', 'lost', 'void'].map((r) => `<button class="${r} ${l.result === r ? 'on' : ''}" data-act="leg" data-id="${b.id}" data-i="${i}" data-r="${r}">${r === 'won' ? 'Won' : r === 'lost' ? 'Lost' : 'Void'}</button>`).join('')}</div>` : ''}
    </div>`).join('');
  const resultLine = s === 'pending'
    ? `<span class="muted">Returns ${money(Number(b.stake) * (paidOdds(b) || 0) - (b.bonus ? Number(b.stake) : 0))} if it wins</span>`
    : `<span class="${tone(p)}">${money(p, true)}</span> <span class="muted small">(returned ${money(betReturn(b))})</span>`;
  return `<div class="card">
    <div class="row"><div class="bet-head">${esc(day(b.placedAt))} · ${esc(b.bookmaker || 'Bookmaker')} · ${TYPE_LABEL[b.type] || 'Bet'}${b.bonus ? ' · Bonus bet' : ''}</div><span class="badge ${s}">${STATUS_LABEL[s]}</span></div>
    <div class="bet-line num">${money(b.stake)} <span class="muted">(${unitsTxt(units)})</span> @ ${paidOdds(b) ? paidOdds(b).toFixed(2) : '—'}</div>
    <div>${resultLine}</div>
    ${legs}
    <div class="actions">
      <button class="btn small" data-act="edit" data-id="${b.id}">Edit</button>
      ${b.cashout == null ? `<button class="btn small" data-act="cashout" data-id="${b.id}">Cash out</button>` : `<button class="btn small" data-act="uncashout" data-id="${b.id}">Undo cash out</button>`}
      <button class="btn small danger" data-act="delete" data-id="${b.id}">Delete</button>
    </div>
  </div>`;
}
function setLeg(id, i, r) {
  const b = state.bets.find((x) => x.id === id);
  const before = betStatus(b);
  b.legs[i].result = b.legs[i].result === r ? 'pending' : r; // tap again to undo
  updateSettled(b, before);
  const after = betStatus(b);
  save(after !== before ? `Bet ${STATUS_LABEL[after].toLowerCase()}` : null);
}
// The week a bet counts towards is the week it settled.
function updateSettled(b, before) {
  const after = betStatus(b);
  if (after === 'pending') b.settledAt = null;
  else if (before === 'pending' || !b.settledAt) b.settledAt = new Date().toISOString();
}

// ---------- Add / edit a bet ----------
function openSheet(html, wire) {
  $('#sheet-body').innerHTML = html;
  $('#sheet').hidden = false;
  document.body.style.overflow = 'hidden';
  wire && wire($('#sheet-body'));
}
function closeSheet() { $('#sheet').hidden = true; document.body.style.overflow = ''; }
$('#sheet').addEventListener('click', (e) => { if (e.target.id === 'sheet') closeSheet(); });

function addMenu() {
  openSheet(`<h3>Add a bet</h3>
    <button class="btn primary block" id="paste">Paste scanned ticket</button>
    <p class="muted small">Run the <b>Scan Bet</b> shortcut first. It copies the ticket's text, then tap this.</p>
    <label class="field"><span>Or paste text here. On iPhone, tap the box and choose <b>Scan Text</b> to read a ticket with the camera.</span>
      <textarea id="raw" placeholder="Ticket text"></textarea></label>
    <button class="btn block" id="read">Read this text</button>
    <button class="btn block" id="manual">Enter manually</button>
    <button class="btn block" id="cancel">Cancel</button>`, (el) => {
    $('#paste', el).onclick = async () => {
      try {
        const text = await navigator.clipboard.readText();
        if (!text.trim()) return toast('Nothing copied yet. Run the Scan Bet shortcut first.');
        betForm(draftFromText(text));
      } catch {
        $('#raw', el).focus();
        toast("Couldn't read the clipboard. Paste into the box instead.");
      }
    };
    $('#read', el).onclick = () => {
      const text = $('#raw', el).value;
      if (!text.trim()) return toast('Paste or scan the ticket text first.');
      betForm(draftFromText(text));
    };
    $('#manual', el).onclick = () => betForm(null);
    $('#cancel', el).onclick = closeSheet;
  });
}
$('#fab').addEventListener('click', addMenu);

function draftFromText(text) {
  const d = parseSlip(text);
  return {
    id: null,
    placedAt: d.placedAt || new Date().toISOString(),
    bookmaker: d.bookmaker,
    type: d.type,
    stake: d.stake ?? '',
    odds: d.odds ?? '',
    bonus: d.bonus,
    notes: '',
    rawText: text,
    legs: d.legs.map((l) => ({ selection: l.selection, market: l.market, odds: l.odds ?? '', result: 'pending' })),
    scanned: true,
  };
}

function betForm(bet) {
  const editing = bet && bet.id;
  const b = bet || { placedAt: new Date().toISOString(), bookmaker: state.lastBookmaker || '', type: 'single', stake: '', odds: '', bonus: false, notes: '', legs: [{ selection: '', market: '', odds: '', result: 'pending' }] };
  const unit = Number(state.settings.unitSize) || 1;
  const legRow = (l, i) => `<div class="leg-edit" data-leg="${i}">
      <div class="row"><b class="small">Leg ${i + 1}</b>${i > 0 || b.legs.length > 1 ? `<button type="button" class="btn small" data-rm="${i}">Remove</button>` : ''}</div>
      <label class="field"><span>Selection</span><input name="sel" value="${esc(l.selection)}" placeholder="e.g. Melbourne"></label>
      <div class="grid2 wide-first">
        <label class="field"><span>Market</span><input name="mkt" value="${esc(l.market)}" placeholder="e.g. Head to head"></label>
        <label class="field"><span>Odds</span><input name="lodds" inputmode="decimal" value="${esc(l.odds)}" placeholder="1.90"></label>
      </div></div>`;
  openSheet(`<h3>${editing ? 'Edit bet' : 'New bet'}</h3>
    ${b.scanned ? '<p class="muted small">Filled in from the ticket. Check the stake, odds and legs before saving.</p>' : ''}
    <form id="bf">
      <label class="field"><span>Placed</span><input name="placedAt" type="datetime-local" value="${isoLocal(b.placedAt)}"></label>
      <label class="field"><span>Bookmaker</span><input name="bookmaker" value="${esc(b.bookmaker)}" placeholder="TAB" list="books"></label>
      <datalist id="books">${[...new Set(['TAB', 'Sportsbet', 'Ladbrokes', 'Neds', 'bet365', 'PointsBet', 'Betfair', ...state.bets.map((x) => x.bookmaker).filter(Boolean)])].map((x) => `<option value="${esc(x)}">`).join('')}</datalist>
      <label class="field"><span>Bet type</span><select name="type">${Object.entries(TYPE_LABEL).map(([k, v]) => `<option value="${k}" ${b.type === k ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
      <div class="grid2">
        <label class="field"><span>Stake (${cur()})</span><input name="stake" inputmode="decimal" required value="${esc(b.stake)}"></label>
        <label class="field"><span>Total odds</span><input name="odds" inputmode="decimal" value="${esc(b.odds)}" placeholder="Worked out from legs if blank"></label>
      </div>
      <p class="muted small" id="unitsNote"></p>
      <label class="check"><input type="checkbox" name="bonus" ${b.bonus ? 'checked' : ''}> Bonus bet (stake doesn't come out of the bank)</label>
      <div id="legs">${b.legs.map(legRow).join('')}</div>
      <button type="button" class="btn small" id="addLeg">+ Add leg</button>
      <label class="field" style="margin-top:12px"><span>Notes</span><input name="notes" value="${esc(b.notes)}"></label>
      ${b.rawText ? `<details><summary>Scanned text</summary><pre class="small muted" style="white-space:pre-wrap">${esc(b.rawText)}</pre></details>` : ''}
      <button class="btn primary block" type="submit">${editing ? 'Save changes' : 'Save bet'}</button>
      <button class="btn block" type="button" id="cancel">Cancel</button>
    </form>`, (el) => {
    const form = $('#bf', el);
    const syncUnits = () => {
      const s = Number(form.stake.value) || 0;
      $('#unitsNote', el).textContent = s ? `${unitsTxt(s / unit)} at ${money(unit)} a unit` : '';
    };
    form.stake.addEventListener('input', syncUnits);
    syncUnits();
    const readLegs = () => [...el.querySelectorAll('.leg-edit')].map((row, i) => ({
      selection: $('[name=sel]', row).value.trim(),
      market: $('[name=mkt]', row).value.trim(),
      odds: $('[name=lodds]', row).value.trim(),
      result: b.legs[i]?.result || 'pending',
    }));
    const redrawLegs = (legs) => { b.legs = legs; $('#legs', el).innerHTML = legs.map(legRow).join(''); };
    $('#addLeg', el).onclick = () => {
      const legs = readLegs();
      legs.push({ selection: '', market: '', odds: '', result: 'pending' });
      redrawLegs(legs);
      if (legs.length > 1 && form.type.value === 'single') form.type.value = 'multi';
    };
    $('#legs', el).addEventListener('click', (e) => {
      const i = e.target.dataset.rm;
      if (i == null) return;
      const legs = readLegs();
      legs.splice(Number(i), 1);
      redrawLegs(legs);
    });
    $('#cancel', el).onclick = closeSheet;
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const stake = Number(form.stake.value);
      if (!(stake > 0)) return toast('Enter the stake.');
      const legs = readLegs().filter((l) => l.selection || l.odds);
      if (!legs.length) legs.push({ selection: 'Bet', market: '', odds: form.odds.value, result: 'pending' });
      legs.forEach((l) => (l.odds = l.odds === '' ? '' : Number(l.odds)));
      let odds = Number(form.odds.value) || 0;
      if (!odds && legs.every((l) => Number(l.odds) > 0)) odds = Math.round(legs.reduce((p, l) => p * l.odds, 1) * 100) / 100;
      if (legs.length === 1 && !legs[0].odds && odds) legs[0].odds = odds;
      const existing = editing ? state.bets.find((x) => x.id === b.id) : null;
      const before = existing ? betStatus(existing) : 'pending';
      const record = {
        ...(existing || {}),
        id: existing ? existing.id : uid(),
        placedAt: fromLocal(form.placedAt.value),
        bookmaker: form.bookmaker.value.trim(),
        type: form.type.value,
        stake,
        // Units are fixed when the bet is saved, so changing your unit size
        // later doesn't rewrite old bets.
        units: existing && Number(existing.stake) === stake ? existing.units : stake / unit,
        odds,
        bonus: form.bonus.checked,
        notes: form.notes.value.trim(),
        legs,
        cashout: existing ? existing.cashout ?? null : null,
        rawText: b.rawText || existing?.rawText || '',
        settledAt: existing ? existing.settledAt : null,
      };
      updateSettled(record, before);
      if (existing) Object.assign(existing, record); else state.bets.push(record);
      state.lastBookmaker = record.bookmaker;
      closeSheet();
      if (!existing) { tab = 'bets'; betFilter = 'pending'; }
      save(existing ? 'Bet updated' : 'Bet saved');
    });
  });
}

// ---------- Bank ----------
function bankView(t) {
  const txs = state.transactions.slice().sort((a, b) => new Date(b.date) - new Date(a.date));
  return `<div class="tiles">
    <div class="tile"><div class="label">Bank</div><div class="value num">${money(t.bank)}</div><div class="sub">${money(t.available)} available · ${money(t.inPlay)} in play</div></div>
    <div class="tile"><div class="label">Safe harbour</div><div class="value num">${money(t.safe)}</div><div class="sub">Protected from betting</div></div>
  </div>
  <div class="actions">
    <button class="btn primary" data-act="money" data-k="toSafe">Move to safe harbour</button>
    <button class="btn" data-act="money" data-k="fromSafe">Move back to bank</button>
    <button class="btn" data-act="money" data-k="deposit">Deposit</button>
    <button class="btn" data-act="money" data-k="withdraw">Withdraw</button>
  </div>
  <div class="card" style="margin-top:12px">
    <div class="row"><span class="muted">Deposited</span><span class="num">${money(t.deposited)}</span></div>
    <div class="row"><span class="muted">Withdrawn</span><span class="num">${money(t.withdrawn)}</span></div>
    <div class="row"><span class="muted">Overall result (bank + safe harbour + withdrawn − deposited)</span><span class="num ${tone(t.netResult)}">${money(t.netResult, true)}</span></div>
  </div>
  <h2>History</h2>
  <div class="card list">${txs.length ? txs.map((x) => `<div class="item row">
      <div><div>${KIND_LABEL[x.kind]}</div><div class="muted small">${esc(day(x.date))}${x.note ? ' · ' + esc(x.note) : ''}</div></div>
      <div class="row"><span class="num ${x.kind === 'deposit' || x.kind === 'fromSafe' ? 'pos' : ''}">${x.kind === 'deposit' || x.kind === 'fromSafe' ? '+' : '−'}${money(x.amount)}</span>
      <button class="btn small" data-act="deltx" data-id="${x.id}" aria-label="Delete">✕</button></div></div>`).join('') : '<div class="muted">No money moved yet. Add your starting bank as a deposit.</div>'}</div>`;
}
function moneyForm(kind) {
  const t = totals(state);
  const hint = { toSafe: `Up to ${money(t.available)} available`, fromSafe: `${money(t.safe)} in safe harbour`, withdraw: `${money(t.available)} available`, deposit: 'Money added to the betting bank' }[kind];
  openSheet(`<h3>${KIND_LABEL[kind]}</h3>
    <form id="mf">
      <label class="field"><span>Amount (${cur()}) · ${esc(hint)}</span><input name="amount" inputmode="decimal" required autofocus></label>
      <label class="field"><span>Date</span><input name="date" type="datetime-local" value="${isoLocal(new Date())}"></label>
      <label class="field"><span>Note</span><input name="note" placeholder="Optional"></label>
      <button class="btn primary block" type="submit">Save</button>
      <button class="btn block" type="button" id="cancel">Cancel</button>
    </form>`, (el) => {
    $('#cancel', el).onclick = closeSheet;
    $('#mf', el).addEventListener('submit', (e) => {
      e.preventDefault();
      const f = e.target;
      const amount = Number(f.amount.value);
      if (!(amount > 0)) return toast('Enter an amount.');
      const limit = kind === 'fromSafe' ? t.safe : kind === 'deposit' ? Infinity : t.available;
      if (amount > limit + 0.001 && !confirm(`That's more than the ${money(limit)} there is. Save anyway?`)) return;
      state.transactions.push({ id: uid(), kind, amount, date: fromLocal(f.date.value), note: f.note.value.trim() });
      closeSheet();
      save(KIND_LABEL[kind] + ' saved');
    });
  });
}

// ---------- Settings ----------
function settingsView() {
  const s = state.settings;
  return `<form id="sf" class="card">
    <label class="field"><span>Unit size (${cur()} per unit)</span><input name="unitSize" inputmode="decimal" value="${esc(s.unitSize)}"></label>
    <label class="field"><span>Week starts on</span><select name="weekStart"><option value="1" ${s.weekStart == 1 ? 'selected' : ''}>Monday</option><option value="0" ${s.weekStart == 0 ? 'selected' : ''}>Sunday</option></select></label>
    <label class="field"><span>Weekly loss limit (${cur()}, 0 = off)</span><input name="lossLimit" inputmode="decimal" value="${esc(s.lossLimit)}"></label>
    <label class="field"><span>Currency symbol</span><input name="currency" value="${esc(s.currency)}" maxlength="3"></label>
    <button class="btn primary block" type="submit">Save settings</button>
  </form>
  <h2>Backup</h2>
  <div class="card">
    <p class="muted small" style="margin-top:0">Your bets are stored only on this phone. Save a backup to Files or iCloud Drive every so often.</p>
    <button class="btn block" data-act="export">Save backup</button>
    <label class="btn block" style="text-align:center">Restore from backup<input type="file" accept="application/json,.json" id="import" hidden></label>
    <button class="btn danger block" data-act="wipe">Erase everything</button>
  </div>
  <p class="muted small">Unit size changes apply to new bets only.</p>`;
}

// ---------- Actions ----------
document.addEventListener('click', async (e) => {
  const el = e.target.closest('[data-act]');
  if (!el) return;
  const { act, id } = el.dataset;
  const bet = id && state.bets.find((x) => x.id === id);
  if (act === 'filter') { betFilter = el.dataset.k; render(); }
  if (act === 'leg') setLeg(id, Number(el.dataset.i), el.dataset.r);
  if (act === 'edit') betForm(JSON.parse(JSON.stringify(bet)));
  if (act === 'delete' && confirm('Delete this bet? This cannot be undone.')) { state.bets = state.bets.filter((x) => x.id !== id); save('Bet deleted'); }
  if (act === 'cashout') {
    const v = prompt(`Cashed out for how much (${cur()})?`);
    if (v == null) return;
    const amt = Number(v);
    if (!(amt >= 0) || v.trim() === '') return toast('Enter the cash out amount.');
    const before = betStatus(bet);
    bet.cashout = amt;
    updateSettled(bet, before);
    save('Cash out saved');
  }
  if (act === 'uncashout') { const before = betStatus(bet); bet.cashout = null; updateSettled(bet, before); save(); }
  if (act === 'money') moneyForm(el.dataset.k);
  if (act === 'deltx' && confirm('Delete this entry?')) { state.transactions = state.transactions.filter((x) => x.id !== id); save('Deleted'); }
  if (act === 'export') exportBackup();
  if (act === 'wipe' && confirm('Erase all bets, bank history and settings from this phone? Save a backup first if unsure.')) { state = defaults(); save('Erased'); }
});
document.addEventListener('submit', (e) => {
  if (e.target.id !== 'sf') return;
  e.preventDefault();
  const f = e.target;
  state.settings = {
    unitSize: Number(f.unitSize.value) > 0 ? Number(f.unitSize.value) : state.settings.unitSize,
    weekStart: Number(f.weekStart.value),
    lossLimit: Math.max(0, Number(f.lossLimit.value) || 0),
    currency: f.currency.value.trim() || '$',
  };
  save('Settings saved');
});
document.addEventListener('change', async (e) => {
  if (e.target.id !== 'import') return;
  const file = e.target.files[0];
  if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    if (!Array.isArray(data.bets) || !Array.isArray(data.transactions)) throw new Error('not a backup');
    if (!confirm(`Replace what's on this phone with ${data.bets.length} bets and ${data.transactions.length} bank entries from the backup?`)) return;
    state = { ...defaults(), ...data, settings: { ...defaults().settings, ...data.settings } };
    save('Backup restored');
  } catch {
    toast("That file isn't a Bet Tracker backup.");
  }
});
async function exportBackup() {
  const name = `bet-tracker-backup-${new Date().toISOString().slice(0, 10)}.json`;
  const file = new File([JSON.stringify(state, null, 2)], name, { type: 'application/json' });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file], title: name }); return; } catch (err) { if (err.name === 'AbortError') return; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

// A ticket can also arrive in the address (…#scan=<text>), for use in Safari.
function scanFromAddress() {
  const m = location.hash.match(/^#scan=(.*)$/s);
  if (!m) return;
  history.replaceState(null, '', location.pathname);
  try { betForm(draftFromText(decodeURIComponent(m[1]))); } catch {}
}

if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
render();
scanFromAddress();
window.addEventListener('hashchange', scanFromAddress);
