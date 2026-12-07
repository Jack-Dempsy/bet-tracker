// All the money maths, kept separate from the screens so it is easy to check.
//
// Terms used throughout:
//   bank       money in your betting bank, including stakes on bets still running
//   available  bank minus stakes on bets still running
//   safe harbour  money you have moved out of the bank to protect it
// Weekly growth only counts betting results. Deposits, withdrawals and safe
// harbour moves change the bank but never count as a win or a loss.

export const time = (d) => new Date(d).getTime();
const n = (v) => Number(v) || 0;

export function betStatus(bet) {
  if (bet.cashout != null && bet.cashout !== '') return 'cashout';
  const legs = bet.legs || [];
  if (!legs.length) return 'pending';
  if (legs.some((l) => l.result === 'lost')) return 'lost';
  if (legs.some((l) => !l.result || l.result === 'pending')) return 'pending';
  if (legs.every((l) => l.result === 'void')) return 'void';
  return 'won';
}

const product = (legs) => legs.reduce((p, l) => p * (n(l.odds) || 1), 1);

// Odds actually paid. A void leg drops out of a multi, so the odds become the
// product of the other legs (the same rule most bookmakers use).
export function paidOdds(bet) {
  const legs = bet.legs || [];
  if (legs.some((l) => l.result === 'void')) return product(legs.filter((l) => l.result !== 'void'));
  if (n(bet.odds) > 0) return n(bet.odds);
  return product(legs);
}

// Money that comes back once the bet is settled.
export function betReturn(bet) {
  const s = betStatus(bet);
  const stake = n(bet.stake);
  if (s === 'cashout') return n(bet.cashout);
  if (s === 'won') return bet.bonus ? stake * (paidOdds(bet) - 1) : stake * paidOdds(bet);
  if (s === 'void') return bet.bonus ? 0 : stake;
  return 0;
}

// Bonus bets cost the bank nothing, so their profit is whatever comes back.
export function betProfit(bet) {
  if (betStatus(bet) === 'pending') return 0;
  return bet.bonus ? betReturn(bet) : betReturn(bet) - n(bet.stake);
}

const FLOW = { deposit: 1, withdraw: -1, toSafe: -1, fromSafe: 1 };
const settledTime = (b) => time(b.settledAt || b.placedAt);

// Bank (including stakes in play) just before moment t.
export function bankAt(state, t) {
  let bank = 0;
  for (const x of state.transactions) if (time(x.date) < t) bank += FLOW[x.kind] * n(x.amount);
  for (const b of state.bets) if (betStatus(b) !== 'pending' && settledTime(b) < t) bank += betProfit(b);
  return bank;
}

export function startOfWeek(date, weekStart) {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - ((d.getDay() - weekStart + 7) % 7));
  return d;
}
const addDays = (d, k) => { const x = new Date(d); x.setDate(x.getDate() + k); return x; };

export function weekly(state, now = new Date()) {
  const ws = n(state.settings.weekStart);
  const stamps = [...state.transactions.map((x) => time(x.date)), ...state.bets.map((b) => time(b.placedAt))];
  if (!stamps.length) return [];
  const first = startOfWeek(new Date(Math.min(...stamps)), ws);
  const current = startOfWeek(now, ws);
  const weeks = [];
  for (let s = first; s <= current; s = addDays(s, 7)) {
    const e = addDays(s, 7);
    const t0 = s.getTime(), t1 = e.getTime();
    const startBank = bankAt(state, t0);
    let profit = 0, staked = 0, bets = 0;
    for (const b of state.bets) {
      if (betStatus(b) !== 'pending' && settledTime(b) >= t0 && settledTime(b) < t1) {
        profit += betProfit(b);
        if (!b.bonus) staked += n(b.stake);
        bets++;
      }
    }
    let inflow = 0;
    for (const x of state.transactions) {
      if (time(x.date) >= t0 && time(x.date) < t1 && FLOW[x.kind] > 0) inflow += n(x.amount);
    }
    // Growth is measured against the bank at the start of the week. In a week
    // that started from nothing (your first deposit), use what came in instead.
    const base = startBank > 0 ? startBank : inflow;
    weeks.push({
      start: s, startBank, endBank: bankAt(state, t1), profit, staked, bets,
      growth: base > 0 ? profit / base : null,
    });
  }
  return weeks;
}

export function totals(state, now = new Date()) {
  const unit = n(state.settings.unitSize) || 1;
  const bank = bankAt(state, Infinity);
  let inPlay = 0, staked = 0, profit = 0, units = 0, unitsProfit = 0, bonusStaked = 0;
  const legs = { won: 0, lost: 0, void: 0, pending: 0 };
  const bets = { won: 0, lost: 0, void: 0, pending: 0, cashout: 0 };
  for (const b of state.bets) {
    const s = betStatus(b);
    bets[s]++;
    for (const l of b.legs || []) legs[l.result && legs[l.result] != null ? l.result : 'pending']++;
    const betUnits = n(b.units) || n(b.stake) / unit;
    const unitValue = betUnits ? n(b.stake) / betUnits : unit;
    if (b.bonus) { bonusStaked += n(b.stake); } else { units += betUnits; }
    if (s === 'pending') { if (!b.bonus) inPlay += n(b.stake); continue; }
    if (!b.bonus) staked += n(b.stake);
    profit += betProfit(b);
    unitsProfit += betProfit(b) / unitValue;
  }
  let safe = 0, deposited = 0, withdrawn = 0;
  for (const x of state.transactions) {
    if (x.kind === 'toSafe') safe += n(x.amount);
    if (x.kind === 'fromSafe') safe -= n(x.amount);
    if (x.kind === 'deposit') deposited += n(x.amount);
    if (x.kind === 'withdraw') withdrawn += n(x.amount);
  }
  const weeks = weekly(state, now);
  const thisWeek = weeks.length && weeks[weeks.length - 1].start.getTime() === startOfWeek(now, n(state.settings.weekStart)).getTime()
    ? weeks[weeks.length - 1] : null;
  const legsDecided = legs.won + legs.lost;
  return {
    bank, available: bank - inPlay, inPlay, safe, deposited, withdrawn,
    staked, bonusStaked, profit, units, unitsProfit,
    roi: staked ? profit / staked : null,
    legs, legRate: legsDecided ? legs.won / legsDecided : null,
    bets, weeks, thisWeek,
    // What you have to show for it: bank + safe harbour + withdrawn - deposited.
    netResult: bank + safe + withdrawn - deposited,
  };
}
