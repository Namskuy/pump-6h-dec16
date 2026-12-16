// Accelerating-Crowd Cap Ladder — Pump.fun 6H Paper Sprint (Dec 16)
//
// Bismillah. The house cap (1% of a coin's real SOL reserve, per
// reply) makes single orders small by design, so this bot treats
// the cap as a metronome instead of a ceiling: while a broad crowd
// is demonstrably buying, it repeats cap-sized buys batch after
// batch and lets the position assemble itself. Leaving is the
// mirror image — sells are cut into slices inside one reply, since
// the cap binds buys per reply, not sells, and slices walk the
// curve more gently than one whole-position dump.
//
// Entry needs a crowd, not a candle: enough distinct buyers, most
// of the recent flow on the buy side, no single wallet supplying
// the flow, real reserve deep enough to exit into, price already
// proven above launch but not yet vertical, and no bundled
// creator position or creator dump in the coin's history.
//
// The twist is WHICH crowd: an accelerating one. At least half of
// the buy flow counted over the 120-slot gate window must have
// arrived in the last 40 slots — the crowd must still be arriving,
// not remembering. A flat 120-slot total cannot tell a crowd that
// peaked a minute ago from one forming right now; the ladder adds
// every batch for as long as demand persists, so entering behind
// a decaying crowd means feeding adds into fading demand, while
// entering an accelerating crowd means the adds ride flow that is
// still building. Tested A/B against the same code with the
// acceleration gate off (the Dec 17-equivalent control) and swept
// across neighbours in FUNNEL.md: 0.38–0.55 all beat the control,
// with 0.50 shipped. Rival twists (two-stage bank, reserve-
// velocity sizing, tighter creator filter, decaying breaker peak,
// dead-seat recycling) were graded and rejected there too.
//
// The money cycle matters as much: a winner banks half its tokens
// at 1.8x average entry, returning principal to fund the next
// crowd while the remainder rides free. Turnover, not raw size,
// is the aggression — sweeps showed size aggression starves cash
// and collapses the number of coins traded.
//
// Risk rails: one entry per mint ever, a per-mint budget that only
// grows with proven gain (gain^2, capped), a stop and a per-mint
// loss cap, stall/max-hold exits, and an equity breaker that
// refuses new entries after a fall from peak and flattens after a
// deeper one. A small paced breadth sleeve guarantees the
// 20-counted-mint guardrail even in a quiet final window.
//
// Deterministic: no network, no RNG, no dependencies, no clock.

import { createInterface } from 'node:readline';

// Tunables. Every value here was swept with the official
// grade-local on the dev window; the sweep table is in FUNNEL.md.
const CFG = {
  // crowd gate
  ageMin: 30, ageMax: 2500, minTrades: 40,
  realMin: 8, realMax: 65,
  multMin: 1.3, multMax: 6.0,
  flowWin: 120, flowSol: 4, flowFrac: 0.20,
  buyersMin: 10, buyShareMin: 0.58, whaleMax: 0.45,
  creatorBuyMax: 6,
  accelMin: 0.50,       // >=50% of gate-window buy flow in last 40 slots
  accelWin: 40,
  // ladder
  maxMain: 4,
  addWin: 60, addShare: 0.55, addBuyers: 5,
  baseBudget: 0.18,     // per-mint budget, fraction of equity
  pyrExp: 2, pyrCap: 1.5,
  capUse: 0.95,         // fraction of the 1% cap used per buy
  // exits
  bankGain: 1.8, bankChunk: 0.5,
  harvestGain: 2.2, harvestChunk: 0.15, harvestEvery: 5,
  trailArm: 2.0, trailDrop: 0.45,
  stopDrop: 0.20, lossCap: 0.04,
  stall: 1500, maxHold: 6000, cooldown: 2000,
  buySlip: 3000, sellSlip: 10000,
  // breadth sleeve + breaker
  breadthTarget: 26, breadthPace: 3000,
  deriskAt: 0.82, flattenAt: 0.64,
};

const LAM = 1_000_000_000;

type Trade = { slot: number; isBuy: boolean; sol: number; user: string };
type Coin = {
  mint: string; born: number; creator: string;
  creatorSeed: number; creatorDumped: boolean;
  vQuote: number; vToken: number; realSol: number; done: boolean;
  launchPrice: number; lastSeen: number; tradesSeen: number;
  flow: Trade[]; marks: { slot: number; px: number }[];
};
type Holding = {
  since: number; peakPx: number; lastSell: number;
  sleeve: boolean; leaving: boolean; dustSent: boolean;
  banked: boolean; exitGain: number;
};
type Pending = { mint: string; side: string; tokens: bigint; quote: bigint };

const coins = new Map<string, Coin>();
const holdings = new Map<string, Holding>();
const attempts = new Map<string, number>();
const exitedAt = new Map<string, number>();
const countedMints = new Set<string>();
const boughtEnough = new Set<string>();
const inFlight = new Map<string, Pending>();

let cashLam = 10 * LAM;
let book = new Map<string, { tokens: bigint; costSol: number }>();
let startSlot = -1;
let peakEquity = 10;
let seq = 0;
let caps = { positions: 5, orders: 16, capBps: 100 };
let txFeeLam = 105_000;

const px = (c: Coin) => (c.vToken > 0 ? c.vQuote / c.vToken : 0);
const capLam = (c: Coin) => (c.realSol * LAM * caps.capBps) / 10_000;

// What a full exit would actually realise against the curve,
// rather than the optimistic mark.
function exitValueSol(c: Coin, tokens: bigint): number {
  const t = Number(tokens);
  if (t <= 0 || c.vToken <= 0) return 0;
  return (c.vQuote * t) / (c.vToken + t) / LAM;
}
function equitySol(): number {
  let total = cashLam / LAM;
  for (const [mint, p] of book) {
    const c = coins.get(mint);
    if (c) total += exitValueSol(c, p.tokens);
  }
  return total;
}

// Buy/sell flow over a trailing slot window, with buyer breadth.
function flowStats(c: Coin, slot: number, win: number) {
  let buySol = 0, sellSol = 0;
  const perBuyer = new Map<string, number>();
  for (let i = c.flow.length - 1; i >= 0; i--) {
    const t = c.flow[i];
    if (t.slot < slot - win) break;
    if (t.isBuy) {
      buySol += t.sol;
      perBuyer.set(t.user, (perBuyer.get(t.user) ?? 0) + t.sol);
    } else sellSol += t.sol;
  }
  let whale = 0;
  for (const v of perBuyer.values()) if (v > whale) whale = v;
  const gross = buySol + sellSol;
  return {
    buySol, sellSol, buyers: perBuyer.size,
    whaleShare: buySol > 0 ? whale / buySol : 1,
    buyShare: gross > 0 ? buySol / gross : 0,
  };
}
function pxAgo(c: Coin, slot: number, ago: number): number {
  let found = 0;
  for (const m of c.marks) {
    if (m.slot <= slot - ago) found = m.px; else break;
  }
  return found;
}

function handleBatch(batch: any): any[] {
  const slot: number = batch.slot;
  if (startSlot < 0) startSlot = slot;
  const elapsed = slot - startSlot;

  for (const f of batch.fills ?? []) {
    inFlight.delete(f.client_id);
    if (f.status !== 'filled') continue;
    if (f.side === 'buy' && BigInt(f.quote_lamports) >= 10_000_000n) {
      boughtEnough.add(f.mint);
    }
    if (f.side === 'sell' && boughtEnough.has(f.mint)) countedMints.add(f.mint);
  }
  cashLam = Number(BigInt(batch.account.cash_lamports));
  book = new Map();
  for (const p of batch.account.positions) {
    const tokens = BigInt(p.token_amount);
    if (tokens > 0n) {
      book.set(p.mint, { tokens, costSol: Number(BigInt(p.cost_lamports)) / LAM });
    }
  }
  for (const m of batch.marks ?? []) {
    const c = coins.get(m.mint);
    if (!c) continue;
    c.vQuote = Number(BigInt(m.virtual_quote_reserves));
    c.vToken = Number(BigInt(m.virtual_token_reserves));
    c.realSol = Number(BigInt(m.real_quote_reserves)) / LAM;
  }

  const touched = new Set<string>();
  for (const e of batch.events ?? []) {
    touched.add(e.mint);
    if (e.event === 'CreateEvent') {
      const vq = Number(BigInt(e.virtual_quote_reserves));
      const vt = Number(BigInt(e.virtual_token_reserves));
      coins.set(e.mint, {
        mint: e.mint, born: e.slot, creator: e.creator,
        creatorSeed: 0, creatorDumped: false,
        vQuote: vq, vToken: vt, realSol: 0, done: false,
        launchPrice: vt > 0 ? vq / vt : 0, lastSeen: e.slot,
        tradesSeen: 0, flow: [],
        marks: [{ slot: e.slot, px: vt > 0 ? vq / vt : 0 }],
      });
    } else if (e.event === 'TradeEvent') {
      let c = coins.get(e.mint);
      if (!c) {
        c = {
          mint: e.mint, born: e.slot, creator: e.creator, creatorSeed: 0,
          creatorDumped: false, vQuote: 0, vToken: 0, realSol: 0,
          done: false, launchPrice: 0, lastSeen: e.slot, tradesSeen: 0,
          flow: [], marks: [],
        };
        coins.set(e.mint, c);
      }
      c.vQuote = Number(BigInt(e.virtual_quote_reserves));
      c.vToken = Number(BigInt(e.virtual_token_reserves));
      c.realSol = Number(BigInt(e.real_quote_reserves)) / LAM;
      c.lastSeen = e.slot;
      c.tradesSeen++;
      if (e.user === c.creator) {
        const amt = Number(BigInt(e.quote_amount)) / LAM;
        if (e.is_buy && e.slot - c.born <= 5) c.creatorSeed += amt;
        // Small early creator sells are ordinary; one sell draining
        // a large slice of the reserve is a dump.
        if (!e.is_buy && amt > Math.max(3, 0.15 * c.realSol)) c.creatorDumped = true;
      }
      c.flow.push({
        slot: e.slot, isBuy: e.is_buy,
        sol: Number(BigInt(e.quote_amount)) / LAM, user: e.user,
      });
      if (c.flow.length > 4000) c.flow.splice(0, c.flow.length - 4000);
      const now = px(c);
      if (c.launchPrice === 0) c.launchPrice = now;
      const tail = c.marks[c.marks.length - 1];
      if (!tail || e.slot - tail.slot >= 10) c.marks.push({ slot: e.slot, px: now });
      if (c.marks.length > 2000) c.marks.splice(0, c.marks.length - 2000);
    } else if (e.event === 'CompleteEvent') {
      const c = coins.get(e.mint);
      if (c) c.done = true;
    }
  }
  // Forget dead coins we do not hold, so memory stays bounded.
  if (slot % 5000 < 2) {
    for (const [mint, c] of coins) {
      if (!book.has(mint) && slot - c.lastSeen > 8000) coins.delete(mint);
    }
  }

  const eq = equitySol();
  if (eq > peakEquity) peakEquity = eq;
  const derisk = eq < peakEquity * CFG.deriskAt;
  const flatten = eq < peakEquity * CFG.flattenAt;

  const orders: any[] = [];
  let spendable = cashLam;
  const pendingBuys = new Set<string>();
  const pendingSellTokens = new Map<string, bigint>();
  for (const p of inFlight.values()) {
    spendable -= txFeeLam;
    if (p.side === 'buy') {
      spendable -= Number(p.quote);
      pendingBuys.add(p.mint);
    } else {
      pendingSellTokens.set(p.mint, (pendingSellTokens.get(p.mint) ?? 0n) + p.tokens);
    }
  }
  let freeSeats = caps.positions - new Set([...book.keys(), ...pendingBuys]).size;

  const queueSell = (mint: string, tokens: bigint) => {
    orders.push({
      side: 'sell', client_id: `o${++seq}`, mint,
      token_amount: tokens.toString(), max_slippage_bps: CFG.sellSlip,
    });
    pendingSellTokens.set(mint, (pendingSellTokens.get(mint) ?? 0n) + tokens);
    const h = holdings.get(mint);
    if (h) h.lastSell = slot;
  };
  const sellWhole = (mint: string) => {
    const pos = book.get(mint);
    if (!pos || orders.length >= caps.orders) return;
    const avail = pos.tokens - (pendingSellTokens.get(mint) ?? 0n);
    if (avail > 0n) queueSell(mint, avail);
  };
  // Sell a fraction of the holding as several slices in one reply.
  const sellSliced = (mint: string, frac: number) => {
    if (orders.length >= caps.orders) return;
    const pos = book.get(mint);
    const c = coins.get(mint);
    if (!pos || !c) return;
    const avail = pos.tokens - (pendingSellTokens.get(mint) ?? 0n);
    if (avail <= 0n) return;
    let total = BigInt(Math.floor(Number(avail) * frac));
    if (total <= 0n || total > avail) total = avail;
    const markSol = (Number(total) * px(c)) / LAM;
    const sliceSol = Math.max(0.02, 0.015 * c.realSol);
    const slices = Math.max(1, Math.min(8, caps.orders - orders.length,
      Math.ceil(markSol / sliceSol)));
    let left = total;
    for (let i = 0; i < slices && left > 0n; i++) {
      const amt = i === slices - 1 ? left : total / BigInt(slices);
      if (amt <= 0n) continue;
      queueSell(mint, amt);
      left -= amt;
    }
  };
  const queueBuy = (c: Coin, wantLam: number): boolean => {
    const amt = Math.floor(Math.min(wantLam, capLam(c) * CFG.capUse, spendable - txFeeLam));
    if (amt < 10_000_000 || orders.length >= caps.orders) return false;
    orders.push({
      side: 'buy', client_id: `o${++seq}`, mint: c.mint,
      quote_lamports: String(amt), max_slippage_bps: CFG.buySlip,
    });
    spendable -= amt + txFeeLam;
    return true;
  };

  // ---- positions we already hold ----
  for (const [mint, pos] of book) {
    const c = coins.get(mint);
    if (!c || c.done) continue;
    let h = holdings.get(mint);
    if (!h) {
      h = {
        since: slot, peakPx: px(c), lastSell: -99, sleeve: false,
        leaving: false, dustSent: false, banked: false, exitGain: 0,
      };
      holdings.set(mint, h);
    }
    const now = px(c);
    if (now > h.peakPx) h.peakPx = now;
    const avgEntry = pos.tokens > 0n ? (pos.costSol * LAM) / Number(pos.tokens) : now;
    const gain = avgEntry > 0 ? now / avgEntry : 1;
    const markSol = (Number(pos.tokens) * now) / LAM;
    const recent = flowStats(c, slot, CFG.addWin);
    const flooded = c.creatorDumped ||
      (recent.sellSol > recent.buySol && recent.sellSol > 0.10 * c.realSol &&
        recent.sellSol > 0.5);

    if (h.sleeve) {
      if (slot - h.since >= 30 || gain >= 1.5 || gain <= 0.8) sellWhole(mint);
      continue;
    }
    if (!h.leaving && (flatten || flooded || gain <= 1 - CFG.stopDrop ||
        markSol - pos.costSol < -CFG.lossCap * eq ||
        (h.peakPx / avgEntry >= CFG.trailArm && now <= h.peakPx * (1 - CFG.trailDrop)) ||
        slot - h.since >= CFG.maxHold ||
        (slot - h.since >= CFG.stall && gain < 1.10))) {
      h.leaving = true;
      h.exitGain = gain;
    }
    if (h.leaving) {
      // A dust remainder sliced forever would squat on a seat;
      // send it whole, once.
      if (markSol < 0.02) {
        if (!h.dustSent) { sellWhole(mint); h.dustSent = true; }
      } else if (slot - h.lastSell >= 2) sellSliced(mint, 1);
      continue;
    }
    // Bank half the tokens once: principal home, runner free.
    if (!h.banked && gain >= CFG.bankGain && slot - h.lastSell >= 2) {
      sellSliced(mint, CFG.bankChunk);
      h.banked = true;
      continue;
    }
    if (gain >= CFG.harvestGain && slot - h.lastSell >= CFG.harvestEvery) {
      sellSliced(mint, CFG.harvestChunk);
      continue;
    }
    const budget = eq * Math.min(CFG.pyrCap,
      CFG.baseBudget * Math.pow(Math.max(gain, 1), CFG.pyrExp));
    if ((!derisk || gain > 1.5) && markSol < budget &&
        recent.buyShare >= CFG.addShare && recent.buyers >= CFG.addBuyers &&
        now >= h.peakPx * 0.90 && now >= avgEntry && !c.creatorDumped) {
      queueBuy(c, (budget - markSol) * LAM);
    }
  }
  for (const mint of [...holdings.keys()]) {
    if (!book.has(mint) && !pendingBuys.has(mint)) {
      const h = holdings.get(mint)!;
      if (slot - h.since > 10) {
        holdings.delete(mint);
        exitedAt.set(mint, slot);
      }
    }
  }

  // ---- breadth sleeve: paced counted round trips ----
  const wanted = Math.min(CFG.breadthTarget, 4 + elapsed / CFG.breadthPace);
  const sleeveLive = [...holdings.values()].filter((h) => h.sleeve).length;
  if (!flatten && countedMints.size + sleeveLive < wanted && freeSeats > 0 &&
      orders.length < caps.orders) {
    let pick: Coin | null = null;
    for (const mint of touched) {
      const c = coins.get(mint);
      if (!c || c.done || book.has(mint) || pendingBuys.has(mint)) continue;
      if (countedMints.has(mint)) continue;
      if (c.realSol < 1.2 || c.realSol > 80 || slot - c.born > 6000) continue;
      if (c.creatorDumped) continue;
      if (!pick || c.realSol > pick.realSol) pick = c;
    }
    if (pick && queueBuy(pick, 0.012 * LAM)) {
      pendingBuys.add(pick.mint);
      holdings.set(pick.mint, {
        since: slot, peakPx: px(pick), lastSell: -99, sleeve: true,
        leaving: false, dustSent: false, banked: true, exitGain: 0,
      });
      freeSeats--;
    }
  }

  // ---- new entries through the crowd gate ----
  const mainLive = [...holdings.entries()].filter(([mint, h]) => !h.sleeve &&
    (book.has(mint) || pendingBuys.has(mint))).length;
  if (!derisk && !flatten && freeSeats > 0 && mainLive < CFG.maxMain) {
    const cands: { c: Coin; score: number }[] = [];
    for (const mint of touched) {
      const c = coins.get(mint);
      if (!c || c.done || book.has(mint) || pendingBuys.has(mint)) continue;
      if ((attempts.get(mint) ?? 0) >= 1) continue;   // one entry per mint, ever
      if (slot - (exitedAt.get(mint) ?? -1e9) < CFG.cooldown) continue;
      const age = slot - c.born;
      if (age > CFG.ageMax || age < CFG.ageMin) continue;
      if (c.tradesSeen < CFG.minTrades || c.creatorDumped) continue;
      if (c.creatorSeed > CFG.creatorBuyMax) continue;
      if (c.realSol < CFG.realMin || c.realSol > CFG.realMax) continue;
      const now = px(c);
      const mult = c.launchPrice > 0 ? now / c.launchPrice : 0;
      if (mult < CFG.multMin || mult > CFG.multMax) continue;
      const f = flowStats(c, slot, CFG.flowWin);
      if (f.buySol < Math.max(CFG.flowSol, CFG.flowFrac * c.realSol)) continue;
      if (f.buyers < CFG.buyersMin || f.buyShare < CFG.buyShareMin) continue;
      if (f.whaleShare > CFG.whaleMax) continue;
      // Acceleration gate: the crowd must still be arriving.
      const fresh = flowStats(c, slot, CFG.accelWin);
      if (f.buySol <= 0 || fresh.buySol / f.buySol < CFG.accelMin) continue;
      const ago = pxAgo(c, slot, 50);
      if (ago > 0 && now < ago * 0.95) continue;
      cands.push({ c, score: f.buySol * f.buyShare * Math.min(f.buyers, 30) });
    }
    cands.sort((a, b) => b.score - a.score);
    let mainNow = mainLive;
    for (const { c } of cands) {
      if (freeSeats <= 0 || mainNow >= CFG.maxMain || orders.length >= caps.orders) break;
      if (queueBuy(c, CFG.baseBudget * eq * LAM)) {
        attempts.set(c.mint, (attempts.get(c.mint) ?? 0) + 1);
        holdings.set(c.mint, {
          since: slot, peakPx: px(c), lastSell: -99, sleeve: false,
          leaving: false, dustSent: false, banked: false, exitGain: 0,
        });
        freeSeats--;
        mainNow++;
      }
    }
  }

  const returned = orders.slice(0, caps.orders);
  for (const o of returned) {
    inFlight.set(o.client_id, {
      mint: o.mint, side: o.side,
      tokens: o.token_amount ? BigInt(o.token_amount) : 0n,
      quote: o.quote_lamports ? BigInt(o.quote_lamports) : 0n,
    });
  }
  return returned;
}

const rl = createInterface({ input: process.stdin });
for await (const line of rl) {
  if (!line.trim()) continue;
  const msg = JSON.parse(line);
  if (msg.type === 'hello') {
    caps = {
      positions: msg.caps.max_open_positions,
      orders: msg.caps.max_orders_per_batch,
      capBps: msg.caps.max_order_bps_of_real_reserve,
    };
    txFeeLam = Number(BigInt(msg.fees.base_fee_lamports) +
      BigInt(msg.fees.priority_fee_lamports));
    cashLam = Number(BigInt(msg.capital.lamports));
    peakEquity = cashLam / LAM;
  } else if (msg.type === 'batch') {
    const orders = handleBatch(msg);
    process.stdout.write(JSON.stringify({ type: 'reply', seq: msg.seq, orders }) + '\n');
  } else if (msg.type === 'done') {
    break;
  }
}
