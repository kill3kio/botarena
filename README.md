[![make.fun · u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![rank](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/kill3kio/botarena/rank.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![reward](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/kill3kio/botarena/reward.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)

# BotArena

A replayable duel arena for autonomous bots: sealed-bid delivery orders,
deterministic from a seed. Static files, no network requests, no build step.

## Open the app

Serve `game/` with any static HTTP server and open it in desktop Chrome:

```sh
node serve.ts          # http://localhost:8080
# or: python3 -m http.server -d game 8080
```

Screens: **Arena** (live duel — choose both bots and a seed, play / pause /
step forward and back), **Replay** (open a finished duel from its seed and
step through every order, with the reason each order was won or lost),
**Leaderboard** (round-robin of all built-in bots, each pair in both seat
orders, 3 league points per win and 1 per draw), **Version comparison**
(version X vs Y against the same three opponents on the same seeds, listing
the orders whose result changed), and **Developer** (the bot interface plus
JSON export/import of a full duel log).

## Rules implemented

- A duel has exactly 30 delivery orders; each needs 1–5 capacity units and
  pays at most 8–28 points (its ceiling).
- Each bot starts each leg with 24 capacity units.
- Both bots see the order size, the ceiling and their own remaining capacity,
  then submit one hidden integer bid, or pass.
- A bid is valid only above cost (3 points per capacity unit), at or below
  the ceiling, with enough capacity left. The lowest valid bid wins; equal
  bids go to the fixed seat priority, **Seat 1 (left)**. The winner spends
  the capacity and earns its bid minus cost. No valid bid: nobody gets it.
- The same 30 orders are played twice with the seats swapped, so each bot
  holds tie priority for one leg. Higher total score wins; equal is a draw.
- Determinism: orders and bot randomness derive from the seed alone
  (mulberry32). The seed and a short hash of the duel log are shown in the
  Arena and Replay; importing an edited log fails its hash check.

Built-in bots: Sprint (volume), Marge (margin), Taktik v1 and v2
(capacity-aware, two versions for comparison), Sniper (big rich orders) and
Zufall-fix (seeded pseudo-random).

## Add a bot

A bot is a JavaScript object (see `game/src/bots.js` for the full contract):

```js
export const myBot = {
  id: 'my-bot',
  name: 'My Bot',
  blurb: 'How it bids.',
  createBidder(seed) {          // once per leg
    return (view) => {          // view: { order:{index,size,ceiling},
      const cost = 3 * view.order.size;   // ordersLeft, capacity, score }
      if (view.capacity < view.order.size) return null; // pass
      return Math.min(view.order.ceiling, cost + 2);
    };
  },
};
```

Add it to `BOTS` in `game/src/bots.js` and it appears in every screen.
Bidders must be deterministic: derive randomness from the seed with
`makeRng()` from `game/src/duel-engine.js`, never `Math.random()`.

## Layout

- `game/index.html`, `game/src/app.js` — the five screens
- `game/src/duel-engine.js` — rules, seeded orders, duel log + hash,
  export/import, round-robin, version comparison
- `game/src/bots.js` — bot interface and the built-in bots
- `main.ts`, `vendor/makefun-game.ts` — entry hand-in (copies `game/` and
  `screenshots/` to `/output`, writes `dossier.json`)
- `screenshots/` — real captures of the running app

MIT licensed; see `LICENSE`. No third-party libraries.
