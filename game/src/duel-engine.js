// BotArena duel engine: sealed-bid delivery orders, fully deterministic.
// Rules (exactly as briefed): a duel is 30 delivery orders, each needing 1-5 capacity
// units and paying at most 8-28 points. Each bot starts each leg with 24 capacity.
// On every order both bots see the size, the price ceiling and their own remaining
// capacity, and submit one hidden integer bid or pass. A bid is valid only if it is
// above the bot's cost (3 points per capacity unit), not above the ceiling, and the
// bot has enough capacity left. The lowest valid bid wins; on equal bids the fixed
// seat priority decides: Seat 1 (left) wins ties. The winner spends the capacity and
// earns its own bid minus its cost. The same 30 orders are played twice with the
// seats swapped, so each bot holds the tie priority for one leg. Higher total wins.

export const ORDERS_PER_DUEL = 30;
export const START_CAPACITY = 24;
export const COST_PER_UNIT = 3;
export const TIE_PRIORITY = 'Seat 1 (left) wins ties; seats swap for leg 2';

/** Hash any seed (number or string) to a uint32. */
export function hashSeed(seed) {
  const text = String(seed);
  let h = 2166136261 >>> 0;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** mulberry32: small deterministic PRNG, same seed -> same stream, everywhere. */
export function makeRng(seed) {
  let a = hashSeed(seed);
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The 30 orders of a duel, drawn from the seed alone. */
export function generateOrders(seed) {
  const rng = makeRng(`orders:${seed}`);
  const orders = [];
  for (let i = 0; i < ORDERS_PER_DUEL; i++) {
    orders.push({
      index: i + 1,
      size: 1 + Math.floor(rng() * 5), // 1..5 capacity units
      ceiling: 8 + Math.floor(rng() * 21), // 8..28 points
    });
  }
  return orders;
}

function judgeBids(order, seat1, seat2) {
  // seat: { bot, bid, capacity } -> verdict with a human-readable reason.
  const cost = COST_PER_UNIT * order.size;
  for (const seat of [seat1, seat2]) {
    seat.valid = false;
    seat.why = '';
    if (seat.bid === null || seat.bid === undefined) seat.why = 'passed';
    else if (!Number.isInteger(seat.bid)) seat.why = `bid ${seat.bid} is not an integer`;
    else if (seat.capacity < order.size) seat.why = `only ${seat.capacity} capacity left, order needs ${order.size}`;
    else if (seat.bid <= cost) seat.why = `bid ${seat.bid} is not above cost ${cost}`;
    else if (seat.bid > order.ceiling) seat.why = `bid ${seat.bid} is above ceiling ${order.ceiling}`;
    else seat.valid = true;
  }
  if (!seat1.valid && !seat2.valid) {
    return { winner: null, reason: `No valid bid (${seat1.bot.name}: ${seat1.why}; ${seat2.bot.name}: ${seat2.why}), so the order goes to nobody.` };
  }
  if (seat1.valid && !seat2.valid) {
    return { winner: seat1, reason: `${seat1.bot.name} wins: the only valid bid (${seat2.bot.name} ${seat2.why}).` };
  }
  if (seat2.valid && !seat1.valid) {
    return { winner: seat2, reason: `${seat2.bot.name} wins: the only valid bid (${seat1.bot.name} ${seat1.why}).` };
  }
  if (seat1.bid < seat2.bid) return { winner: seat1, reason: `${seat1.bot.name} wins with the lower bid, ${seat1.bid} vs ${seat2.bid}.` };
  if (seat2.bid < seat1.bid) return { winner: seat2, reason: `${seat2.bot.name} wins with the lower bid, ${seat2.bid} vs ${seat1.bid}.` };
  return { winner: seat1, reason: `Equal bids at ${seat1.bid}: fixed seat priority gives the order to Seat 1, ${seat1.bot.name}.` };
}

/**
 * Run one full duel (two legs, seats swapped) and return the complete log.
 * A bot is { id, name, createBidder(seed) -> bid(view) } where view is
 * { order: {index, size, ceiling}, ordersLeft, capacity, score } and bid
 * returns an integer bid or null to pass. See bots.js for the interface.
 */
export function runDuel(botA, botB, seed) {
  const orders = generateOrders(seed);
  const legs = [];
  const totals = { [botA.id]: 0, [botB.id]: 0 };
  for (let leg = 0; leg < 2; leg++) {
    const seatBots = leg === 0 ? [botA, botB] : [botB, botA];
    const state = seatBots.map((bot) => ({
      bot,
      capacity: START_CAPACITY,
      score: 0,
      bidFn: bot.createBidder(`${seed}:leg${leg + 1}`),
    }));
    const entries = [];
    for (const order of orders) {
      const seats = state.map((s) => ({
        bot: s.bot,
        capacity: s.capacity,
        bid: s.bidFn({
          order: { index: order.index, size: order.size, ceiling: order.ceiling },
          ordersLeft: ORDERS_PER_DUEL - order.index,
          capacity: s.capacity,
          score: s.score,
        }),
      }));
      const { winner, reason } = judgeBids(order, seats[0], seats[1]);
      let profit = 0;
      if (winner) {
        profit = winner.bid - COST_PER_UNIT * order.size;
        const s = state.find((x) => x.bot.id === winner.bot.id);
        s.capacity -= order.size;
        s.score += profit;
      }
      entries.push({
        leg: leg + 1,
        index: order.index,
        size: order.size,
        ceiling: order.ceiling,
        cost: COST_PER_UNIT * order.size,
        bids: { [seats[0].bot.id]: seats[0].bid ?? null, [seats[1].bot.id]: seats[1].bid ?? null },
        seat1: seats[0].bot.id,
        winner: winner ? winner.bot.id : null,
        profit,
        reason,
        capacityAfter: { [state[0].bot.id]: state[0].capacity, [state[1].bot.id]: state[1].capacity },
        scoreAfter: { [state[0].bot.id]: state[0].score, [state[1].bot.id]: state[1].score },
      });
    }
    for (const s of state) totals[s.bot.id] += s.score;
    legs.push({
      leg: leg + 1,
      seat1: seatBots[0].id,
      seat2: seatBots[1].id,
      entries,
      legScore: { [state[0].bot.id]: state[0].score, [state[1].bot.id]: state[1].score },
    });
  }
  const winner = totals[botA.id] === totals[botB.id] ? null : totals[botA.id] > totals[botB.id] ? botA.id : botB.id;
  const log = {
    format: 'botarena/duel-log/v1',
    seed: String(seed),
    bots: [
      { id: botA.id, name: botA.name },
      { id: botB.id, name: botB.name },
    ],
    tiePriority: TIE_PRIORITY,
    orders,
    legs,
    totals,
    winner,
  };
  log.hash = hashDuelLog(log);
  return log;
}

/** Short stable hash of a duel log (seed + every bid, winner and score). */
export function hashDuelLog(log) {
  const core = JSON.stringify([log.seed, log.bots.map((b) => b.id), log.legs.map((l) => l.entries.map((e) => [e.bids, e.winner, e.profit]))]);
  let h1 = 2166136261 >>> 0;
  let h2 = 42424242 >>> 0;
  for (let i = 0; i < core.length; i++) {
    h1 = Math.imul(h1 ^ core.charCodeAt(i), 16777619);
    h2 = Math.imul(h2 ^ core.charCodeAt(i), 2654435761);
  }
  return (h1 >>> 0).toString(16).padStart(8, '0') + (h2 >>> 0).toString(16).padStart(8, '0');
}

/** Serialize a duel log for export (Developer page download / copy). */
export function exportDuelLog(log) {
  return JSON.stringify(log, null, 2);
}

/** Parse and validate an exported duel log; throws with a readable message. */
export function importDuelLog(text) {
  let log;
  try {
    log = JSON.parse(text);
  } catch {
    throw new Error('That is not JSON.');
  }
  if (!log || log.format !== 'botarena/duel-log/v1') throw new Error('Missing format "botarena/duel-log/v1".');
  if (!Array.isArray(log.legs) || log.legs.length !== 2) throw new Error('A duel log has exactly two legs.');
  for (const leg of log.legs) {
    if (!Array.isArray(leg.entries) || leg.entries.length !== ORDERS_PER_DUEL) {
      throw new Error(`Each leg has exactly ${ORDERS_PER_DUEL} orders.`);
    }
  }
  if (hashDuelLog(log) !== log.hash) throw new Error('Log hash does not match its contents; the log was edited.');
  return log;
}

/** Round-robin: every pair duels on each seed (a duel already swaps seats). */
export function runRoundRobin(bots, seeds) {
  const table = new Map(bots.map((b) => [b.id, { bot: b, played: 0, wins: 0, draws: 0, losses: 0, points: 0, scoreFor: 0 }]));
  const duels = [];
  for (let i = 0; i < bots.length; i++) {
    for (let j = i + 1; j < bots.length; j++) {
      for (const seed of seeds) {
        const log = runDuel(bots[i], bots[j], seed);
        duels.push(log);
        for (const bot of [bots[i], bots[j]]) {
          const row = table.get(bot.id);
          row.played += 1;
          row.scoreFor += log.totals[bot.id];
          if (log.winner === null) { row.draws += 1; row.points += 1; }
          else if (log.winner === bot.id) { row.wins += 1; row.points += 3; }
          else row.losses += 1;
        }
      }
    }
  }
  const rows = [...table.values()].sort((a, b) => b.points - a.points || b.scoreFor - a.scoreFor || a.bot.name.localeCompare(b.bot.name));
  return { rows, duels };
}

/**
 * Version comparison: versions X and Y each duel the same opponents on the same
 * seeds; returns per-opponent totals and the orders whose winner changed.
 */
export function compareVersions(botX, botY, opponents, seeds) {
  const matches = [];
  const changedOrders = [];
  for (const opponent of opponents) {
    for (const seed of seeds) {
      const logX = runDuel(botX, opponent, seed);
      const logY = runDuel(botY, opponent, seed);
      matches.push({
        opponent,
        seed: String(seed),
        xTotal: logX.totals[botX.id],
        yTotal: logY.totals[botY.id],
        oppVsX: logX.totals[opponent.id],
        oppVsY: logY.totals[opponent.id],
      });
      for (let leg = 0; leg < 2; leg++) {
        for (let k = 0; k < ORDERS_PER_DUEL; k++) {
          const ex = logX.legs[leg].entries[k];
          const ey = logY.legs[leg].entries[k];
          const wx = ex.winner === botX.id ? 'version' : ex.winner;
          const wy = ey.winner === botY.id ? 'version' : ey.winner;
          if (wx !== wy) {
            changedOrders.push({
              opponent: opponent.name,
              seed: String(seed),
              leg: leg + 1,
              index: ex.index,
              size: ex.size,
              ceiling: ex.ceiling,
              xBid: ex.bids[botX.id],
              yBid: ey.bids[botY.id],
              xOutcome: ex.winner === botX.id ? `won +${ex.profit}` : ex.winner ? 'lost' : 'nobody',
              yOutcome: ey.winner === botY.id ? `won +${ey.profit}` : ey.winner ? 'lost' : 'nobody',
            });
          }
        }
      }
    }
  }
  return { matches, changedOrders };
}
