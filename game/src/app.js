// BotArena screens, all driven by the real duel engine (duel-engine.js):
// Arena (live duel, play/pause/step), Replay (step a finished duel and see why
// each order was won or lost), Leaderboard (round-robin), Version comparison
// (X vs Y against the same opponents on the same seeds), Developer (the bot
// interface plus duel-log export/import). ?shot=arena|replay|leaderboard|compare
// stages a deterministic frame for screenshots.
import { BOTS, botById } from './bots.js';
import {
  START_CAPACITY, compareVersions, exportDuelLog, importDuelLog, runDuel, runRoundRobin,
} from './duel-engine.js';

const app = document.getElementById('app');
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const botOptions = (selected) => BOTS.map((b) => `<option value="${b.id}"${b.id === selected ? ' selected' : ''}>${esc(b.name)}</option>`).join('');

const state = {
  screen: 'arena',
  arena: { a: 'taktik-v2', b: 'zufall-fix', seed: 'arena-7', log: null, step: 0, timer: null },
  replay: { a: 'taktik-v2', b: 'marge', seed: 'arena-7', log: null, step: 0 },
  compare: { x: 'taktik-v1', y: 'taktik-v2', seed: 'arena-7' },
};

function flatEntries(log) {
  return log.legs.flatMap((leg) => leg.entries);
}

function seedHashHtml(log, big = false) {
  return `<div class="seedhash${big ? ' big' : ''}">
    <span><small>Seed</small> <span class="seed">${esc(log.seed)}</span></span>
    <span><small>Log hash</small> <span class="hash">${log.hash}</span></span>
    <span class="muted">${esc(log.tiePriority)}</span></div>`;
}

function botCard(log, botId, entry, seatLabel) {
  const bot = botById(botId);
  const score = entry ? entry.scoreAfter[botId] : 0;
  const capacity = entry ? entry.capacityAfter[botId] : START_CAPACITY;
  const bid = entry ? entry.bids[botId] : null;
  const won = entry && entry.winner === botId;
  return `<div class="botcard${won ? ' winner' : ''}">
    <div class="seat">${seatLabel}</div>
    <div class="name">${esc(bot.name)}${won ? ' 🏆' : ''}</div>
    <div class="score">${score}<span class="muted" style="font-size:20px"> pts</span></div>
    <div class="bid">${entry ? (bid === null ? 'bid: pass' : `bid: ${bid}`) : 'ready'}${won ? ` · +${entry.profit} profit` : ''}</div>
    <div class="capbar"><i style="width:${(capacity / START_CAPACITY) * 100}%"></i></div>
    <div class="muted">capacity left: <b>${capacity}</b> / ${START_CAPACITY}</div>
  </div>`;
}

function duelStage(log, step, showSeed = true) {
  const entries = flatEntries(log);
  const entry = entries[Math.min(step, entries.length - 1)];
  const leg = log.legs[entry.leg - 1];
  const done = step >= entries.length - 1;
  const winnerName = log.winner ? botById(log.winner).name : null;
  return `
    ${showSeed ? seedHashHtml(log) : ''}
    <div class="versus">
      ${botCard(log, leg.seat1, entry, `Seat 1 · tie priority · leg ${entry.leg} of 2`)}
      <div class="ordercard">
        <div class="sub">ORDER ${entry.index} / 30 · LEG ${entry.leg}</div>
        <div class="big">${entry.size} units</div>
        <div class="sub">ceiling <b>${entry.ceiling}</b> pts · cost ${entry.cost} pts</div>
        <div class="sub" style="margin-top:8px">${done ? (winnerName ? `Duel won by <b>${esc(winnerName)}</b> ${log.totals[log.bots[0].id]}–${log.totals[log.bots[1].id]}` : 'Duel drawn') : `step ${step + 1} of ${entries.length}`}</div>
      </div>
      ${botCard(log, leg.seat2, entry, `Seat 2 · leg ${entry.leg} of 2`)}
    </div>
    <p class="reason"><b>Why:</b> ${esc(entry.reason)}</p>`;
}

function logTable(log, step) {
  const rows = flatEntries(log).map((e, i) => `<tr class="${i === step ? 'current' : i > step ? 'future' : ''}">
    <td>L${e.leg} #${e.index}</td><td>${e.size}u</td><td>≤${e.ceiling}</td>
    <td>${e.bids[log.bots[0].id] ?? 'pass'}</td><td>${e.bids[log.bots[1].id] ?? 'pass'}</td>
    <td class="win">${e.winner ? esc(botById(e.winner).name) : '—'}</td>
    <td>${e.winner ? `+${e.profit}` : ''}</td>
    <td>${e.scoreAfter[log.bots[0].id]}–${e.scoreAfter[log.bots[1].id]}</td></tr>`).join('');
  return `<div class="scroll"><table><thead><tr><th>Order</th><th>Size</th><th>Ceiling</th>
    <th>${esc(log.bots[0].name)} bid</th><th>${esc(log.bots[1].name)} bid</th><th>Winner</th><th>Profit</th><th>Score</th>
    </tr></thead><tbody>${rows}</tbody></table></div>`;
}

function renderArena() {
  const s = state.arena;
  if (!s.log) { s.log = runDuel(botById(s.a), botById(s.b), s.seed); s.step = 10; }
  app.innerHTML = `<section class="panel">
    <h2>Arena · live duel</h2>
    <div class="controls">
      <label>Bot A<select id="a">${botOptions(s.a)}</select></label>
      <label>Bot B<select id="b">${botOptions(s.b)}</select></label>
      <label>Seed<input id="seed" value="${esc(s.seed)}" size="12"></label>
      <button class="act" id="new">New duel</button>
      <button class="ghost" id="back">◀ Step back</button>
      <button class="ghost" id="play">${s.timer ? '⏸ Pause' : '▶ Play'}</button>
      <button class="ghost" id="fwd">Step forward ▶</button>
      <button class="ghost" id="reset">↺ Reset</button>
    </div>
    ${duelStage(s.log, s.step)}
    ${logTable(s.log, s.step)}
  </section>`;
  const restart = () => {
    s.a = document.getElementById('a').value;
    s.b = document.getElementById('b').value;
    s.seed = document.getElementById('seed').value || 'arena-7';
    s.log = runDuel(botById(s.a), botById(s.b), s.seed);
    s.step = 0;
    renderArena();
  };
  document.getElementById('new').onclick = restart;
  document.getElementById('reset').onclick = () => { s.step = 0; renderArena(); };
  document.getElementById('back').onclick = () => { s.step = Math.max(0, s.step - 1); renderArena(); };
  document.getElementById('fwd').onclick = () => { s.step = Math.min(59, s.step + 1); renderArena(); };
  document.getElementById('play').onclick = () => {
    if (s.timer) { clearInterval(s.timer); s.timer = null; renderArena(); return; }
    s.timer = setInterval(() => {
      if (s.step >= 59 || state.screen !== 'arena') { clearInterval(s.timer); s.timer = null; }
      else s.step += 1;
      if (state.screen === 'arena') renderArena();
    }, 650);
    renderArena();
  };
}

function renderReplay() {
  const s = state.replay;
  if (!s.log) { s.log = runDuel(botById(s.a), botById(s.b), s.seed); s.step = 14; }
  const entries = flatEntries(s.log);
  const entry = entries[s.step];
  app.innerHTML = `<section class="panel">
    <h2>Replay · step through a finished duel</h2>
    <div class="controls">
      <label>Bot A<select id="a">${botOptions(s.a)}</select></label>
      <label>Bot B<select id="b">${botOptions(s.b)}</select></label>
      <label>Seed<input id="seed" value="${esc(s.seed)}" size="12"></label>
      <button class="act" id="load">Load replay</button>
      <button class="ghost" id="back">◀ Prev order</button>
      <button class="ghost" id="fwd">Next order ▶</button>
    </div>
    <div class="seedhash big"><span><small>Seed</small> <span class="seed">${esc(s.log.seed)}</span></span>
    <span><small>Hash</small> <span class="hash">${s.log.hash}</span></span></div>
    <input type="range" id="scrub" min="0" max="59" value="${s.step}">
    ${duelStage(s.log, s.step, false)}
    <p class="muted">Order ${entry.index} of leg ${entry.leg}: capacity after —
      ${s.log.bots.map((b) => `${esc(b.name)} ${entry.capacityAfter[b.id]}`).join(' · ')}.
      Same seed and bots always reproduce this exact log and hash.</p>
    ${logTable(s.log, s.step)}
  </section>`;
  document.getElementById('load').onclick = () => {
    s.a = document.getElementById('a').value;
    s.b = document.getElementById('b').value;
    s.seed = document.getElementById('seed').value || 'arena-7';
    s.log = runDuel(botById(s.a), botById(s.b), s.seed);
    s.step = 0;
    renderReplay();
  };
  document.getElementById('back').onclick = () => { s.step = Math.max(0, s.step - 1); renderReplay(); };
  document.getElementById('fwd').onclick = () => { s.step = Math.min(59, s.step + 1); renderReplay(); };
  document.getElementById('scrub').oninput = (e) => { s.step = Number(e.target.value); renderReplay(); };
}

function renderLeaderboard() {
  const seeds = ['league-1', 'league-2', 'league-3'];
  const { rows, duels } = runRoundRobin(BOTS, seeds);
  app.innerHTML = `<section class="panel">
    <h2>Leaderboard · round-robin of all built-in bots</h2>
    <p class="muted">Every pair duels on seeds ${seeds.join(', ')}; each duel plays both seat orders
    (leg 1 + swapped leg 2). League points: 3 per win, 1 per draw. ${duels.length} duels, computed live by the engine.</p>
    <table><thead><tr><th>#</th><th>Bot</th><th>Played</th><th>W</th><th>D</th><th>L</th>
    <th>League pts</th><th>Avg score / duel</th><th>Style</th></tr></thead><tbody>
    ${rows.map((r, i) => `<tr><td>${i + 1}</td><td><b>${esc(r.bot.name)}</b></td><td>${r.played}</td>
      <td>${r.wins}</td><td>${r.draws}</td><td>${r.losses}</td><td class="win">${r.points}</td>
      <td>${(r.scoreFor / r.played).toFixed(1)}</td><td class="muted">${esc(r.bot.blurb)}</td></tr>`).join('')}
    </tbody></table>
    <h3>Every duel</h3>
    <div class="scroll"><table><thead><tr><th>Seed</th><th>Match</th><th>Score</th><th>Winner</th><th>Log hash</th></tr></thead><tbody>
    ${duels.map((d) => `<tr><td>${esc(d.seed)}</td><td>${esc(d.bots[0].name)} vs ${esc(d.bots[1].name)}</td>
      <td>${d.totals[d.bots[0].id]}–${d.totals[d.bots[1].id]}</td>
      <td class="win">${d.winner ? esc(botById(d.winner).name) : 'draw'}</td><td><code>${d.hash}</code></td></tr>`).join('')}
    </tbody></table></div>
  </section>`;
}

function renderCompare() {
  const s = state.compare;
  const botX = botById(s.x);
  const botY = botById(s.y);
  const opponents = BOTS.filter((b) => b.id !== s.x && b.id !== s.y).slice(0, 3);
  const seeds = [s.seed, `${s.seed}-b`];
  const { matches, changedOrders } = compareVersions(botX, botY, opponents, seeds);
  const xTotal = matches.reduce((n, m) => n + m.xTotal, 0);
  const yTotal = matches.reduce((n, m) => n + m.yTotal, 0);
  app.innerHTML = `<section class="panel">
    <h2>Version comparison · same opponents, same seeds</h2>
    <div class="controls">
      <label>Version X<select id="x">${botOptions(s.x)}</select></label>
      <label>Version Y<select id="y">${botOptions(s.y)}</select></label>
      <label>Seed base<input id="seed" value="${esc(s.seed)}" size="12"></label>
      <button class="act" id="run">Compare</button>
    </div>
    <p style="font-size:21px"><b>${esc(botX.name)}</b> scored <b>${xTotal}</b> ·
       <b>${esc(botY.name)}</b> scored <b>${yTotal}</b> ·
       difference <span class="${yTotal >= xTotal ? 'pos' : 'neg'}">${yTotal - xTotal >= 0 ? '+' : ''}${yTotal - xTotal}</span>
       across ${matches.length} duels vs ${opponents.map((o) => esc(o.name)).join(', ')}.</p>
    <table><thead><tr><th>Opponent</th><th>Seed</th><th>${esc(botX.name)}</th><th>Opponent</th>
    <th>${esc(botY.name)}</th><th>Opponent</th><th>Δ (Y−X)</th></tr></thead><tbody>
    ${matches.map((m) => `<tr><td>${esc(m.opponent.name)}</td><td>${esc(m.seed)}</td><td>${m.xTotal}</td>
      <td>${m.oppVsX}</td><td>${m.yTotal}</td><td>${m.oppVsY}</td>
      <td class="${m.yTotal >= m.xTotal ? 'pos' : 'neg'}">${m.yTotal - m.xTotal >= 0 ? '+' : ''}${m.yTotal - m.xTotal}</td></tr>`).join('')}
    </tbody></table>
    <h3>Orders where the result changed (${changedOrders.length})</h3>
    <div class="scroll"><table><thead><tr><th>Vs</th><th>Seed</th><th>Order</th><th>Size</th><th>Ceiling</th>
    <th>${esc(botX.name)} bid → outcome</th><th>${esc(botY.name)} bid → outcome</th></tr></thead><tbody>
    ${changedOrders.slice(0, 40).map((c) => `<tr><td>${esc(c.opponent)}</td><td>${esc(c.seed)}</td>
      <td>L${c.leg} #${c.index}</td><td>${c.size}u</td><td>≤${c.ceiling}</td>
      <td>${c.xBid ?? 'pass'} → ${c.xOutcome}</td><td>${c.yBid ?? 'pass'} → ${c.yOutcome}</td></tr>`).join('')}
    </tbody></table></div>
  </section>`;
  document.getElementById('run').onclick = () => {
    s.x = document.getElementById('x').value;
    s.y = document.getElementById('y').value;
    s.seed = document.getElementById('seed').value || 'arena-7';
    renderCompare();
  };
}

function renderDeveloper() {
  const sample = runDuel(botById('taktik-v2'), botById('sprint'), 'arena-7');
  app.innerHTML = `<section class="panel">
    <h2>Developer · write a bot, export &amp; import duel logs</h2>
    <div class="grid2">
      <div>
        <h3>The bot interface</h3>
        <pre>// A bot is a JavaScript object. createBidder(seed)
// is called once per leg; the returned function
// receives the visible state and returns an
// integer bid, or null to pass.
export const myBot = {
  id: 'my-bot',
  name: 'My Bot',
  blurb: 'How it bids.',
  createBidder(seed) {
    return (view) =&gt; {
      // view.order: { index, size, ceiling }
      // view.ordersLeft, view.capacity, view.score
      const cost = 3 * view.order.size;
      if (view.capacity &lt; view.order.size) return null;
      return Math.min(view.order.ceiling, cost + 2);
    };
  },
};
// Deterministic only: seed any randomness with
// makeRng(seed) from duel-engine.js, never
// Math.random(), or replays will not reproduce.</pre>
        <h3>Built-in bots</h3>
        <table><tbody>${BOTS.map((b) => `<tr><td><b>${esc(b.name)}</b></td><td class="muted">${esc(b.blurb)}</td></tr>`).join('')}</tbody></table>
      </div>
      <div>
        <h3>Export a duel log (JSON)</h3>
        <p class="muted">Seed <b>${esc(sample.seed)}</b> · hash <code>${sample.hash}</code> ·
        ${esc(sample.bots[0].name)} ${sample.totals[sample.bots[0].id]}–${sample.totals[sample.bots[1].id]} ${esc(sample.bots[1].name)}</p>
        <textarea id="logbox">${esc(exportDuelLog(sample))}</textarea>
        <p><button class="act" id="download">Download duel log</button>
        <button class="ghost" id="import">Import log into Replay</button></p>
        <p id="importmsg" class="muted">Import validates the format and recomputes the log hash;
        an edited log is refused.</p>
      </div>
    </div>
  </section>`;
  document.getElementById('download').onclick = () => {
    const blob = new Blob([document.getElementById('logbox').value], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `botarena-duel-${sample.seed}-${sample.hash}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  };
  document.getElementById('import').onclick = () => {
    try {
      const log = importDuelLog(document.getElementById('logbox').value);
      state.replay.log = log;
      state.replay.step = 0;
      show('replay');
    } catch (err) {
      document.getElementById('importmsg').textContent = `Import refused: ${err.message}`;
    }
  };
}

const RENDER = {
  arena: renderArena, replay: renderReplay, leaderboard: renderLeaderboard,
  compare: renderCompare, developer: renderDeveloper,
};

function show(screen) {
  state.screen = screen;
  document.querySelectorAll('#tabs button').forEach((b) => b.classList.toggle('active', b.dataset.screen === screen));
  RENDER[screen]();
}

document.querySelectorAll('#tabs button').forEach((b) => { b.onclick = () => show(b.dataset.screen); });

const shot = new URLSearchParams(location.search).get('shot');
show(RENDER[shot] ? shot : 'arena');
