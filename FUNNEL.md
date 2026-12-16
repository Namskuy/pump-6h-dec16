# FUNNEL — Pump.fun 6H Paper Sprint (Dec 16)

Campaign: `u-bryanphan-pump-fun-6h-paper-sprint-dec-16-46375911`
(Trading, pumpfun-replay/v2, ranked by net_pnl; capital 10 SOL;
max 5 open positions; buy cap 100 bps of real reserve per reply;
latency 2 slots; guardrails: round trip ≥ 0.01 SOL on ≥ 20
distinct mints AND max drawdown ≤ 50%; $2 pot, top 10 paid, free
entry; Force_Last; deadline 2026-12-18T06:50Z, final is a FRESH
6h window after the deadline — dev score does not carry). Dev
dataset sha256 `b661ceee…` is identical to the Dec 15 and Dec 17
campaigns, so dev numbers are directly comparable. Dev board at
build time (286 entries): #1 +11.05, #2 +7.53, #3 +6.53, #10
+0.825 SOL. No @namskuy entry yet at build time.

**No Antigravity verdict:** Antigravity quota exhausted until
~22 Dec (429 RESOURCE_EXHAUSTED, LESSONS.md §14) — no Antigravity
verdict, judged vs leaderboard + LESSONS + Dec 15/17 funnels.
`agy` was not called. No Gemini/GLM/Dahl used. Bismillah at the
start of the work.

## Control and shipped strategy

Control = the shipped code with the twist off and Dec 17 stop
(acceleration gate disabled, stop 25%), graded in THIS kit:
**+3.058 SOL**, DD 21.1%, 758 fills, 97 mints, interval
−3.70..+11.59, net@2x fees +1.061, ex-top-3 −4.009. (Our Dec 17
entry as shipped scored +3.635 on its kit with the same dev
dataset; the honest same-code control here is +3.058.)

Shipped = control machinery (crowd gate 4 SOL/20% over 120 slots,
≥10 buyers, ≥58% buy share, reserve 8–65, mult 1.3–6x; cap
ladder at 95% of cap; 18% base budget, gain² pyramid to 150%;
early bank 1.8x/50%; harvest 2.2x/15%; derisk 82%/flatten 64%;
breadth sleeve to 26) with two changes:

- **ONE original twist — the accelerating-crowd gate:** at least
  50% of the buy flow counted over the 120-slot gate window must
  have arrived in the last 40 slots. A flat 120-slot total
  cannot distinguish a crowd that peaked a minute ago from one
  forming now; because the ladder adds every batch while demand
  persists, entering behind a decaying crowd feeds adds into
  fading demand, while an accelerating crowd means the adds ride
  flow that is still building. Alone (stop still 25%): +3.344.
- **Tighter stop:** 25% → 20% vs average entry. Alone (no accel
  gate): +3.257. Combined with the twist: **+3.558**.

**Dimension beating Dec 17:** not raw dev net (+3.558 vs +3.635,
recorded honestly) but robustness on the identical window:
net@2x fees +1.560 vs +1.433, interval low −3.15 vs −3.64,
win rate 12.5% vs 11.9%, fewer fills (720 vs 818) for nearly
the same net, DD 20.8% vs 20.6% (a wash), ex-top-3 −3.53 vs
−3.46 (slightly worse). The final is a fresh 6h draw, so the
variant whose edge survives doubled fees and whose interval low
is higher was preferred over chasing the last 0.08 SOL of dev
net. Against the same-code control the shipped bot improves
every headline metric: net +0.50, net@2x +0.50, interval low
+0.55, ex-top-3 +0.48, DD −0.3pt.

## Shipped dev result (official grade-local, --driver process)

Run twice on shipped code: exit 0 both, byte-identical action log
`a02ed5cbf9e0c3ee863e85963dfd9044ea8b590335ad91eea936929374196bc1`.

- Net PnL **+3.5584 SOL** (+35.6%), max DD 20.8%
- 720 fills, 88 coins/mints, 88 round trips, win rate 12.5%,
  0 rejected
- Guardrails compliant: 88 counted mints (≥20), DD ≤ 50%
- 90% interval −3.15 .. +12.13 SOL; ex-top-3 −3.525 SOL
- Fees 1.901 curve + 0.077 tx SOL; net at 2x fees +1.560 SOL
- Top coins +3.01 / +2.81 / +1.26 SOL; worst −0.63 SOL

## Sweep (every variant graded with grade-local; net SOL)

Stage A — rival twists vs control (+3.058, DD 21.1%):

| Variant | Net | DD | Lesson |
|---------|-----|----|--------|
| two-stage bank 1.8/50% + 2.6/50% | +3.058 | 21.1% | no-op: gain rarely re-arms after adds raise avg entry |
| two-stage bank 1.5/35% + 2.4/40% | +2.719 | 22.3% | earlier first bank caps runners |
| two-stage bank 1.6/40% + 2.8/50% | +2.901 | 21.5% | same, milder |
| accel gate 0.30 | −0.201 | 18.5% | too lax: admits decaying crowds, path collapse |
| **accel gate 0.45** | **+3.259** | 21.0% | **twist works** |
| reserve-velocity sizing 0.5 / 1.0 | −0.125 / −0.142 | 17.7% | size aggression starves cash (46 mints) again |
| creator-buy cap 6 → 3 SOL | −0.260 | 17.9% | bundled creators are not the leak; gate starves |
| harvest every 3, chunk 10% | +3.058 | 21.1% | no-op: harvest rarely binds after bank |
| rank by flow intensity (scoreVel) | +3.058 | 21.1% | no-op: usually one candidate at a time |
| decaying breaker peak 2% / 5% per 10k | +0.017 / −0.782 | 40.6/48.8% | re-arming the breaker re-opens the left tail |
| dead-seat recycle 400–900 slots | +3.058 | 21.1% | no-op: stop/stall already recycle seats |
| loss cap 4% → 3% | −0.252 | 17.8% | tighter loss cap benches winners' adds (56 mints) |
| stop 25% → 20% alone | +3.257 | 20.9% | second lever |

Stage B — acceleration plateau (stop still 25%):

| Variant | Net | DD | Lesson |
|---------|-----|----|--------|
| accel 0.38 / 0.40 | +3.072 / +3.147 | ~21% | plateau rises from control |
| accel 0.50 | +3.344 | 21.0% | best region |
| accel 0.55 | +3.336 | 20.8% | plateau, not a spike |
| accel 0.60 | +2.848 | 22.5% | shoulder |
| accel 0.65 | −0.560 | 17.8% | cliff: crowd too thin, 35 mints |

Stage C — around accel 0.50 + stop 20% (+3.558):

| Variant | Net | DD | Lesson |
|---------|-----|----|--------|
| stop 15% / 18% / 22% | +3.251 / +3.235 / +3.517 | ~21% | 20–22% plateau |
| accel 0.45 / 0.55 (+stop20) | +3.480 / +3.542 | 20.8% | neighbours ≥ +3.48 |
| bank 1.6x / 2.0x | +3.404 / +3.184 | 20.8% | 1.8x bank confirmed |
| bank chunk 35% / 65% | +3.188 / +3.450 | ~21% | 50% chunk confirmed |
| flow gate 5 SOL/25% | +3.104 | 20.9% | earlier crowd still right |
| derisk 80% | +2.817 | 24.8% | tighter breaker confirmed |
| +two-stage bank / harvest 2.0x | +3.558 | 20.8% | no-ops, not shipped |
| base budget 16% / pyrExp 1.5 | +3.298 / +3.192 | ~20% | 18%/gain² confirmed |
| buyers ≥8 | +3.428 | 20.8% | buyer gate confirmed |
| addShare 50% | +3.518 | 20.8% | plateau |
| multMax 5 / 7, ageMax 1800, realMax 50 | +3.558 | 20.8% | no-ops: gate shape not binding there |

## Honest risks

- **Tail dependence:** top-3 coins are +7.08 of the +3.56 net;
  ex-top-3 is −3.53 and the 90% interval low is −3.15. A fresh
  6h window with no gated coin running can finish negative.
  This is the price of competing for top-10 in a tail pot.
- **Cliffs near shipped params:** accel 0.30 (−0.20) and 0.65
  (−0.56) collapse on dev, and derisk 83%+ / flow <4 SOL were
  cliffs in the Dec 17 sweep. Shipped accel 0.50 sits between
  neighbours ≥ +3.48 in both directions (with stop 20%), but
  path dependence is real and the final is a different draw.
- **Dev is 24h, final is 6h:** fewer crowds, fewer runners.
  Breadth pacing targets 26 counted mints and main entries
  alone counted 88 on dev, so the 20-mint guardrail has wide
  margin even in 6h; the PnL tail is the risk, not compliance.
- **Fees:** 720 fills cost 1.98 SOL all-in; net at 2x fees is
  still +1.56, so the edge is not a fee artefact.
- No stress run was performed for this build; interval and
  ex-top-3 above are the disclosed tail evidence.

## Verifier fix (phantom sell order)

Verifier found `sellSliced` could queue a 17th order when the
reply already held 16: the reply was truncated to 16 but the
phantom sell still registered in `inFlight`, inflating
`pendingSellTokens` forever and potentially trapping a position
(e.g. during flatten). Fixed minimally: `sellSliced` early-returns
when `orders.length >= caps.orders`, and only orders actually
returned are registered in `inFlight`. No logic or parameter
changes. Regraded twice with official grade-local (process driver,
worktree): both exit 0, valid, action log identical to shipped
`a02ed5cbf9e0c3ee863e85963dfd9044ea8b590335ad91eea936929374196bc1`,
net +3.5584 SOL, DD 20.8%, 720 fills, 88 mints — dev behaviour
unchanged, as expected since dev never triggered the bug.
