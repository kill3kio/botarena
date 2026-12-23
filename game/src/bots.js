// The bot interface and the built-in reference bots.
//
// A bot is an object:
//   {
//     id: 'my-bot',                 // stable slug, used in duel logs
//     name: 'My Bot',               // shown in the arena
//     blurb: 'How it bids.',        // one line for the developer page
//     createBidder(seed) {          // called once per leg with the duel seed
//       return (view) => bidOrNull; // view: { order:{index,size,ceiling},
//     }                             //         ordersLeft, capacity, score }
//   }
// Return an integer bid, or null to pass. A bid counts only if it is above
// cost (3 per capacity unit), at most the ceiling, and capacity covers the
// order; anything else is treated as a pass and the replay says why.
// Bidders must be deterministic: derive any randomness from the seed with
// makeRng() from duel-engine.js, never Math.random(), so a duel replays
// move for move from its seed.
import { COST_PER_UNIT, makeRng } from './duel-engine.js';

function clampBid(wanted, view) {
  const cost = COST_PER_UNIT * view.order.size;
  if (view.capacity < view.order.size) return null;
  const bid = Math.min(view.order.ceiling, Math.max(cost + 1, Math.round(wanted)));
  return bid > cost ? bid : null;
}

export const BOTS = [
  {
    id: 'sprint',
    name: 'Sprint',
    blurb: 'Bids just above cost to win volume; burns capacity early.',
    createBidder() {
      return (view) => clampBid(COST_PER_UNIT * view.order.size + 1, view);
    },
  },
  {
    id: 'marge',
    name: 'Marge',
    blurb: 'Bids for margin near the ceiling and passes thin orders.',
    createBidder() {
      return (view) => {
        const cost = COST_PER_UNIT * view.order.size;
        if (view.order.ceiling - cost < 6) return null;
        return clampBid(view.order.ceiling - 1, view);
      };
    },
  },
  {
    id: 'taktik-v1',
    name: 'Taktik v1',
    blurb: 'Adapts margin to remaining capacity and orders left (first version).',
    createBidder() {
      return (view) => {
        const cost = COST_PER_UNIT * view.order.size;
        const room = view.order.ceiling - cost;
        if (room <= 0) return null;
        const scarcity = view.capacity / Math.max(1, view.ordersLeft + 1);
        if (room < 4 && view.ordersLeft > 4) return null;
        const share = scarcity > 1.2 ? 0.45 : scarcity > 0.7 ? 0.6 : 0.75;
        return clampBid(cost + Math.max(1, Math.floor(room * share)), view);
      };
    },
  },
  {
    id: 'taktik-v2',
    name: 'Taktik v2',
    blurb: 'Taktik retuned: bids high, skips thin orders, reserves capacity.',
    createBidder() {
      return (view) => {
        const cost = COST_PER_UNIT * view.order.size;
        const room = view.order.ceiling - cost;
        if (room <= 0) return null;
        const late = view.ordersLeft < 6;
        if (!late && room < 8) return null; // thin orders waste scarce capacity
        if (!late && view.capacity <= 10 && room < 12) return null; // keep powder dry
        const scarcity = view.capacity / Math.max(1, view.ordersLeft + 1);
        let share = scarcity > 1.4 ? 0.65 : scarcity > 0.8 ? 0.8 : 0.9;
        if (view.order.size >= 4 && room >= 10) share = Math.min(share, 0.5); // pounce
        if (late) share = Math.min(share, 0.5); // spend it or lose it
        return clampBid(cost + Math.max(1, Math.floor(room * share)), view);
      };
    },
  },
  {
    id: 'sniper',
    name: 'Sniper',
    blurb: 'Waits for big orders with fat ceilings, ignores the rest.',
    createBidder() {
      return (view) => {
        const cost = COST_PER_UNIT * view.order.size;
        if (view.order.size < 3 || view.order.ceiling - cost < 9) {
          return view.ordersLeft < 3 ? clampBid(cost + 2, view) : null;
        }
        return clampBid(cost + Math.ceil((view.order.ceiling - cost) * 0.45), view);
      };
    },
  },
  {
    id: 'zufall-fix',
    name: 'Zufall-fix',
    blurb: 'Seeded pseudo-random bids; same seed, same duel, every time.',
    createBidder(seed) {
      const rng = makeRng(`zufall-fix:${seed}`);
      return (view) => {
        const cost = COST_PER_UNIT * view.order.size;
        const room = view.order.ceiling - cost;
        if (room <= 0 || rng() < 0.18) return null;
        return clampBid(cost + 1 + Math.floor(rng() * room), view);
      };
    },
  },
];

export function botById(id) {
  return BOTS.find((b) => b.id === id) ?? BOTS[0];
}
