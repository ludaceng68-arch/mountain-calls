// Headless self-test: drives engine.js with a greedy bot across many seeds.
//   node test.mjs [seedCount]
// The bot pathfinds region to region, grabs gear on the way, bump-fights,
// eats rations when hurt, settles the quest, and walks home through the
// mutated pass. A human plays smarter; the bot just proves the pass is
// solvable and the rules hold together.
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const E = require('./engine.js');

const DIR_OF = (dx, dy) =>
  Object.keys(E.DIRS).find((d) => E.DIRS[d][0] === dx && E.DIRS[d][1] === dy);

function regionRoute(from, to) {
  // BFS on the 3x3 region grid
  const prev = new Map([[from, null]]);
  const q = [from];
  while (q.length) {
    const cur = q.shift();
    if (cur === to) break;
    const col = cur % 3, row = (cur / 3) | 0;
    const next = [];
    if (row > 0) next.push(cur - 3);
    if (row < 2) next.push(cur + 3);
    if (col > 0) next.push(cur - 1);
    if (col < 2) next.push(cur + 1);
    for (const n of next) if (!prev.has(n)) { prev.set(n, cur); q.push(n); }
  }
  const route = [];
  let cur = to;
  while (cur !== null && cur !== from) { route.unshift(cur); cur = prev.get(cur); }
  return route;
}

function botPlay(seed, maxTurns = 4000) {
  const game = E.createGame(seed);
  let stuck = 0;
  while (game.phase !== 'won' && game.phase !== 'dead' && game.turn < maxTurns) {
    const p = game.player, r = E.region(game);
    if (p.hp <= 9 && p.rations > 0) { E.act(game, { type: 'ration' }); continue; }
    // fight anything adjacent (prefer shoving into chasms when possible)
    const adj = r.enemies.find((e) => e.hp > 0 &&
      Math.max(Math.abs(e.x - p.x), Math.abs(e.y - p.y)) === 1);
    if (adj) {
      const dir = DIR_OF(Math.sign(adj.x - p.x), Math.sign(adj.y - p.y));
      const bx = adj.x + Math.sign(adj.x - p.x) * 2;
      const by = adj.y + Math.sign(adj.y - p.y) * 2;
      if (E.tileAt(r, bx, by) === 'v' && p.stamina >= 2)
        E.act(game, { type: 'shove', dir });
      else E.act(game, { type: 'move', dir });
      continue;
    }
    // decide target tile
    let target = null;
    const gearHere = r.items.find((i) => i.gear);
    if (gearHere) target = gearHere;
    else if (game.phase === 'out' && game.region === 8) target = game.shrine;
    else {
      // outbound: detour through the gear regions (1,2,4,5,6,7) first,
      // the way a player following the cairn clue would explore
      let goalRegion = game.phase === 'out' ? 8 : 0;
      if (game.phase === 'out') {
        const gearRegions = [1, 2, 4, 5, 6, 7];
        const nextGear = gearRegions.find((idx) =>
          game.regions[idx].items.some((i) => i.gear));
        if (nextGear !== undefined) goalRegion = nextGear;
      }
      if (game.region === goalRegion && game.phase === 'return') break;
      const nextRegion = regionRoute(game.region, goalRegion)[0];
      const dir = Object.keys(r.exits).find((d) => r.exits[d].to === nextRegion);
      target = r.exits[dir];
    }
    let step = E.pathStep(game, r, p.x, p.y, target.x, target.y, false);
    if (!step) {
      const blocker = r.enemies.filter((e) => e.hp > 0)
        .sort((a, b) => (Math.abs(a.x - p.x) + Math.abs(a.y - p.y)) -
                        (Math.abs(b.x - p.x) + Math.abs(b.y - p.y)))[0];
      if (blocker) step = E.pathStep(game, r, p.x, p.y, blocker.x, blocker.y, false);
    }
    if (!step) {
      // maybe an enemy blocks the only way: throw a stone, else wait
      if (p.stones > 0) E.act(game, { type: 'throw', dir: 'E' });
      else E.act(game, { type: 'wait' });
      if (++stuck > 60) break;
      continue;
    }
    stuck = 0;
    const before = game.turn;
    E.act(game, { type: 'move', dir: DIR_OF(step[0] - p.x, step[1] - p.y) });
    if (game.turn === before) { // blocked (e.g. chasm without rope): detour by waiting
      E.act(game, { type: 'wait' });
      if (++stuck > 60) break;
    }
  }
  return game;
}

// ---- unit checks -------------------------------------------------------
let failures = 0;
const check = (name, cond) => {
  console.log((cond ? 'PASS' : 'FAIL') + ' ' + name);
  if (!cond) failures++;
};
{
  const a = E.createGame('unit-seed');
  const b = E.createGame('unit-seed');
  check('same seed -> same quest/regions',
    a.quest === b.quest &&
    JSON.stringify(a.regions[4].tiles) === JSON.stringify(b.regions[4].tiles));
  check('nine regions', a.regions.length === 9);
  check('gear for every hazard is placed',
    ['crampons', 'rope', 'lantern', 'ward', 'spear', 'cloak'].every((g) =>
      a.regions.some((r) => r.items.some((i) => i.gear === g))));
  check('render is 20 rows x 34 cols with @ visible',
    (() => { const rows = E.render(a);
      return rows.length === 20 && rows[0].length === 34 &&
        rows.flat().some((c) => c.ch === '@'); })());
  const hpBefore = a.player.hp;
  E.act(a, { type: 'wait' });
  check('wait spends a turn', a.turn === 1 && a.player.hp === hpBefore);
  const stones = a.player.stones;
  E.act(a, { type: 'throw', dir: 'E' });
  check('throw consumes a stone', a.player.stones === stones - 1);
}

// ---- bot sweep ---------------------------------------------------------
const N = Number(process.argv[2] || 60);
const tally = { won: 0, dead: 0, stuck: 0 };
const byQuest = {};
for (let i = 0; i < N; i++) {
  const g = botPlay('sweep-' + i);
  const outcome = g.phase === 'won' ? 'won' : g.phase === 'dead' ? 'dead' : 'stuck';
  tally[outcome]++;
  byQuest[g.quest] = byQuest[g.quest] || { won: 0, dead: 0, stuck: 0 };
  byQuest[g.quest][outcome]++;
}
console.log(`bot sweep over ${N} seeds:`, tally, 'by quest:', byQuest);
check('bot wins at least some passes (game is beatable)', tally.won > 0);
check('bot never gets permanently stuck on most seeds', tally.stuck < N / 3);
process.exit(failures ? 1 : 0);
