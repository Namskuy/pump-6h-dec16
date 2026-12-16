# Accelerating-Crowd Cap Ladder

[![Make.fun competition](https://make.fun/badge/u-bryanphan-pump-fun-6h-paper-sprint-dec-16-46375911.svg)](https://make.fun/bounty/u-bryanphan-pump-fun-6h-paper-sprint-dec-16-46375911)
[![Rank](https://make.fun/badge/u-bryanphan-pump-fun-6h-paper-sprint-dec-16-46375911/Namskuy/pump-6h-dec16/rank.svg)](https://make.fun/bounty/u-bryanphan-pump-fun-6h-paper-sprint-dec-16-46375911)
[![Reward](https://make.fun/badge/u-bryanphan-pump-fun-6h-paper-sprint-dec-16-46375911/Namskuy/pump-6h-dec16/reward.svg)](https://make.fun/bounty/u-bryanphan-pump-fun-6h-paper-sprint-dec-16-46375911)

A deterministic paper-trading bot for the Make.fun campaign
[Pump.fun 6H Paper Sprint (Dec 16)](https://make.fun/bounty/u-bryanphan-pump-fun-6h-paper-sprint-dec-16-46375911)
(pumpfun-replay/v2, 10 SOL paper capital, ranked by net PnL,
guardrails: round trips of at least 0.01 SOL on at least 20 mints
and max drawdown at most 50%).

## Strategy

The per-reply order cap is 1% of a coin's real SOL reserve, so a
single order is tiny by design. This bot treats the cap as a
metronome: cap-sized buys repeated every batch while a broad
crowd is buying assemble a real position, and sells cut into
slices inside one reply leave without paying whole-position
curve impact.

1. **Accelerating-crowd gate.** Reserve 8–65 SOL real, buy inflow
   at least 4 SOL and 20% of reserve over 120 slots, at least 10
   distinct buyers, buy share at least 58%, no whale supplying
   the flow, price 1.3–6x launch, no bundled creator position or
   creator dump — and at least half of the 120-slot buy flow must
   have arrived in the last 40 slots. The crowd must still be
   arriving, not remembering: a flat flow total cannot tell a
   crowd that peaked a minute ago from one forming right now,
   and ladder adds behind a decaying crowd feed fading demand.
2. **Cap ladder adds.** Every batch, add ~95% of the cap while
   demand persists and price holds near its peak and at or above
   average entry. Per-mint budget starts at 18% of equity and
   pyramids with gain squared (cap 150% of equity). One entry
   per mint, ever.
3. **Early bank.** At 1.8x average entry, sell half the tokens
   once: principal comes home to fund the next crowd and the
   remainder rides free, still harvesting 15% slices above 2.2x.
   A 20% stop, per-mint loss cap, creator-dump/sell-flood cut,
   stall and max-hold exits all sell in slices in one reply.
4. **Equity circuit breaker.** Below 82% of peak equity, no new
   entries (adds only to proven winners); below 64%, flatten.
5. **Breadth sleeve.** A paced sleeve of 0.012 SOL round trips
   guarantees the 20-mint guardrail (target 26).

## Dev result

Official kit `grade-local --driver process` on the house dev
window (the identical dataset to the Dec 15/Dec 17 campaigns,
where our previous ladders scored +2.93 / +3.64 SOL):

- Net PnL **+3.558 SOL** (return +35.6%), max drawdown 20.8%
- 720 fills, 88 coins, 88 counted round-trip mints (guardrail met)
- 90% interval −3.15 .. +12.13 SOL; net at 2x fees +1.56 SOL;
  ex-top-3 coins −3.53 SOL (tail-dependent, disclosed in FUNNEL.md)
- Run twice: exit 0, byte-identical action log

The final is a fresh 6-hour window, so the dev figure does not
carry; what transfers is the mechanism. Full sweep record,
including the A/B against the same code with the acceleration
gate off (+3.06 SOL) and the rival twists that were rejected, is
in [FUNNEL.md](FUNNEL.md).

## Layout

- `main.ts` — the whole bot: a fresh, self-contained
  pumpfun-replay/v2 protocol implementation plus the strategy.
  No network, no RNG, no dependencies beyond Node 22.
- `FUNNEL.md` — every variant graded and what it taught.
- `LICENSE` — MIT.
