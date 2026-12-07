// Turns text read off a bet slip (by Apple's "Extract Text from Image" or
// Live Text) into a draft bet. It is a best guess: the app always shows the
// result in the bet form so you can fix anything before saving.

const BOOKMAKERS = [
  ['TAB', /\bTAB\b/],
  ['Sportsbet', /sportsbet/i],
  ['Ladbrokes', /ladbrokes/i],
  ['Neds', /\bneds\b/i],
  ['bet365', /bet\s?365/i],
  ['PointsBet', /pointsbet/i],
  ['Betfair', /betfair/i],
  ['Unibet', /unibet/i],
  ['BlueBet', /bluebet/i],
  ['Betr', /\bbetr\b/i],
  ['Palmerbet', /palmerbet/i],
  ['TopSport', /topsport/i],
  ['Dabble', /dabble/i],
];

const MONTHS = { JAN: 0, FEB: 1, MAR: 2, APR: 3, MAY: 4, JUN: 5, JUL: 6, AUG: 7, SEP: 8, OCT: 9, NOV: 10, DEC: 11 };

// Lines that are never a selection or market.
const NOISE = /^(\*+.*|.*\*{3,}|tab|tab limited|value|bet|cost|value\s+bet\s+cost|live on .*|for the best time.*|tab has the best.*|gamble responsibly|accrued total.*|[\d\s\-:]+|singles?|multi|same game multi|sgm|bet builder|bet slip|bet receipt|my bets|open bets|bonus bet|free bet|sportsbet|ladbrokes|neds|bet365|pointsbet|betfair|unibet|bluebet|betr|palmerbet|topsport|dabble)$/i;
const KEYWORD = /\b(stake|value|return|payout|to win|price|odds|accrued|cost|total|bonus|cash ?out)\b/i;
// Lines about the bet as a whole, never a leg.
const SUMMARY = /\b(stake|return|payout|price|odds|accrued|cost|total|cash ?out|wager)\b/i;

// Apple's text reader sometimes reads a slashed zero (Ø) as a letter.
function cleanLine(s) {
  return s
    .replace(/[ØøΘθ]/g, '0')
    .replace(/(?<=[\d$.])[Oo](?=[\d.]|\b)/g, '0')
    .replace(/(?<=\$)[Oo]/g, '0')
    .replace(/\s+/g, ' ')
    .trim();
}

const MONEY = /\$\s?(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,2}))?/g;
function moneyIn(line) {
  const out = [];
  for (const m of line.matchAll(MONEY)) {
    out.push(Number(m[1].replace(/,/g, '') + (m[2] ? '.' + m[2] : '')));
  }
  return out;
}
const num = (s) => Number(String(s).replace(/,/g, ''));

export function parseSlip(rawText) {
  const text = String(rawText || '');
  const lines = text.split(/\r?\n/).map(cleanLine).filter(Boolean);
  const joined = lines.join('\n');
  const draft = {
    bookmaker: '',
    type: 'single',
    stake: null,
    odds: null,
    potentialReturn: null,
    bonus: false,
    placedAt: null,
    legs: [],
  };

  for (const [name, re] of BOOKMAKERS) if (re.test(joined)) { draft.bookmaker = name; break; }
  if (/same game|\bsgm\b|bet builder|\bsrm\b/i.test(joined)) draft.type = 'sgm';
  else if (/\bmulti\b|\bparlay\b|\bacca/i.test(joined)) draft.type = 'multi';
  if (/bonus bet|free bet/i.test(joined)) draft.bonus = true;

  // Date: TAB prints "FRI 31JUL26 19:35:12"; also accept 31/07/2026.
  let m = joined.match(/\b(\d{1,2})\s?(JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC)\s?(\d{2,4})\b(?:\s+(\d{1,2}):(\d{2}))?/i);
  if (m) {
    const y = m[3].length === 2 ? 2000 + num(m[3]) : num(m[3]);
    draft.placedAt = new Date(y, MONTHS[m[2].toUpperCase()], num(m[1]), num(m[4] || 12), num(m[5] || 0)).toISOString();
  } else if ((m = joined.match(/\b(\d{1,2})\/(\d{1,2})\/(\d{2,4})\b/))) {
    const y = m[3].length === 2 ? 2000 + num(m[3]) : num(m[3]);
    draft.placedAt = new Date(y, num(m[2]) - 1, num(m[1]), 12).toISOString();
  }

  const used = new Set();
  lines.forEach((line, i) => {
    // Odds: "PRICE $3.50", "Odds 3.50", "Total odds @ 12.40".
    if (/\b(price|odds)\b/i.test(line) && draft.odds == null) {
      const o = line.match(/\b(?:price|odds)\b[^\d$]*\$?\s?(\d{1,4}\.\d{1,2})/i)
        || (lines[i + 1] || '').match(/^\$?\s?(\d{1,4}\.\d{1,2})\b/);
      if (o) draft.odds = num(o[1]);
      used.add(i);
    }

    // Return: "RETURN $175.00", "Potential return $48.00", "To win $28".
    if (/^(potential |est\.? |estimated |total |to )?(return|returns|payout)\b|^to win\b/i.test(line)) {
      const amounts = moneyIn(line).length ? moneyIn(line) : moneyIn(lines[i + 1] || '');
      if (amounts.length && draft.potentialReturn == null) draft.potentialReturn = amounts[0];
      used.add(i);
    }

    // Stake: "Stake $20.00", "Total stake", or TAB's "Value" column.
    if (/\b(stake|wager|bet amount)\b/i.test(line) && draft.stake == null) {
      const amounts = moneyIn(line).length ? moneyIn(line) : moneyIn(lines[i + 1] || '');
      if (amounts.length) draft.stake = amounts[0];
      used.add(i);
    }
  });

  // TAB tickets: the stake is the first dollar figure after the "Value" heading,
  // often on the same line as "SBW PRICE $3.50".
  if (draft.stake == null) {
    const vi = lines.findIndex((l) => /^value\b/i.test(l));
    if (vi >= 0) {
      for (let j = vi; j < Math.min(lines.length, vi + 4); j++) {
        const a = moneyIn(lines[j]);
        if (a.length) { draft.stake = a[0]; break; }
      }
    }
  }

  // Legs, TAB style: "SB 60025 Melbourne" with the market on the line above,
  // e.g. "NRL Melb-Bdgs Hd to Hd".
  lines.forEach((line, i) => {
    const sb = line.match(/^SB\s?\d{3,6}\s+(.+)$/i);
    if (!sb) return;
    // Take the unbroken run of text lines straight above (at most two).
    const above = [];
    for (let j = i - 1; j >= 0 && above.length < 2; j--) {
      if (used.has(j) || NOISE.test(lines[j]) || /^SB\s?\d/i.test(lines[j])) break;
      used.add(j);
      if (!/^refund\b/i.test(lines[j])) above.unshift(lines[j]);
    }
    const market = above.join(' ');
    used.add(i);
    draft.legs.push({ selection: sb[1].trim(), market, odds: null });
  });

  // Legs, app-screenshot style: a line ending in odds ("Collingwood @ 1.85",
  // "Collingwood 1.85") or a line holding only odds under the selection.
  if (!draft.legs.length) {
    lines.forEach((line, i) => {
      if (used.has(i) || SUMMARY.test(line)) return;
      const end = line.match(/^(.*?)(?:^|@\s*|\$\s?|\s)(\d{1,3}\.\d{2})$/);
      if (!end) return;
      const val = num(end[2]);
      if (val < 1.01 || val > 1000) return;
      const selection = end[1].replace(/[@$]\s*$/, '').trim();
      used.add(i);
      if (selection) { draft.legs.push({ selection, market: '', odds: val }); return; }
      // Odds on their own line: the selection and market sit just above it,
      // selection first.
      const above = [];
      for (let j = i - 1; j >= 0 && above.length < 2; j--) {
        if (used.has(j) || NOISE.test(lines[j]) || SUMMARY.test(lines[j])) break;
        used.add(j);
        above.unshift(lines[j]);
      }
      if (above.length) draft.legs.push({ selection: above[0], market: above[1] || '', odds: val });
    });
  }

  if (draft.legs.length > 1 && draft.type === 'single') draft.type = 'multi';

  // Fill gaps from what we do know.
  const legsPriced = draft.legs.length > 1 && draft.legs.every((l) => l.odds);
  if (draft.odds == null && legsPriced && draft.type !== 'sgm') {
    draft.odds = Math.round(draft.legs.reduce((p, l) => p * l.odds, 1) * 100) / 100;
  }
  if (draft.odds == null && draft.stake && draft.potentialReturn) {
    const o = draft.bonus ? draft.potentialReturn / draft.stake + 1 : draft.potentialReturn / draft.stake;
    draft.odds = Math.round(o * 100) / 100;
  }
  if (draft.odds == null && legsPriced) {
    draft.odds = Math.round(draft.legs.reduce((p, l) => p * l.odds, 1) * 100) / 100;
  }
  if (draft.legs.length === 1 && draft.legs[0].odds == null) draft.legs[0].odds = draft.odds;
  if (!draft.legs.length) {
    const first = lines.find((l, i) => !used.has(i) && !NOISE.test(l) && !KEYWORD.test(l) && /[a-z]{3}/i.test(l) && !BOOKMAKERS.some(([n]) => n.toLowerCase() === l.toLowerCase()));
    draft.legs.push({ selection: first || '', market: '', odds: draft.odds });
  }
  return draft;
}
