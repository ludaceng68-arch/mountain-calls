/*
 * Mountain Calls engine — a small, dependency-free ASCII roguelike core.
 *
 * Pure game logic, no DOM: seeded RNG, nine-region pass generation,
 * gear-gated terrain, turn-based combat with telegraphed enemy behaviours,
 * field of view, and a return journey that mutates the pass behind you.
 * The browser shell (game.js) renders state; the Node self-test
 * (test.mjs) drives the same API headlessly. Reusable as a module:
 *   const { createGame } = require('./engine.js');   // Node
 *   window.MountainEngine.createGame(seed)           // browser
 *
 * Determinism contract: a given seed always produces the same pass and,
 * for the same sequence of actions, the same outcome. Every random draw
 * flows through the single RNG stored on the game object, in a fixed
 * order; validation guards below never consume a draw, so rejecting a
 * malformed action cannot desynchronise a replay.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.MountainEngine = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // ------------------------------------------------------------ seeded RNG
  // FNV-1a hash of the seed string, then mulberry32: tiny, fast, and good
  // enough for level generation (not cryptography, and never used as such).
  function hashSeed(str) {
    let h = 2166136261 >>> 0;
    const s = String(str);
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }
  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  class RNG {
    constructor(seed) { this.next = mulberry32(hashSeed(seed)); }
    float() { return this.next(); }
    /** Integer in [0, n). Rejects n < 1 instead of silently returning 0/NaN. */
    int(n) {
      if (!Number.isInteger(n) || n < 1) throw new RangeError(`RNG.int: n must be a positive integer, got ${n}`);
      return Math.floor(this.next() * n);
    }
    /** Integer in [lo, hi], both inclusive. */
    range(lo, hi) {
      if (!Number.isInteger(lo) || !Number.isInteger(hi) || hi < lo)
        throw new RangeError(`RNG.range: need integer lo <= hi, got ${lo}..${hi}`);
      return lo + this.int(hi - lo + 1);
    }
    pick(arr) {
      if (!Array.isArray(arr) || arr.length === 0) throw new RangeError('RNG.pick: empty array');
      return arr[this.int(arr.length)];
    }
    chance(p) { return this.next() < p; }
    shuffle(arr) {
      for (let i = arr.length - 1; i > 0; i--) {
        const j = this.int(i + 1);
        [arr[i], arr[j]] = [arr[j], arr[i]];
      }
      return arr;
    }
  }

  // ------------------------------------------------------------ constants
  const RW = 34, RH = 20;                 // region size in tiles
  const QUESTS = ['relic', 'curse', 'beast'];
  const REGION_NAMES = [
    'Trailhead Pines', 'Goat Meadow', 'Wind Shelf',
    'Frozen Tarn', 'The Narrows', 'Rookery Crags',
    'Lantern Hollow', 'Scree Slope', 'The Summit Shrine',
  ];
  // All balance numbers in one place, so tuning a run never means hunting
  // through the rules code. Values are part of the determinism contract:
  // changing one changes outcomes for existing seeds.
  const TUNING = Object.freeze({
    playerHp: 24, playerStamina: 6, startRations: 2, startStones: 3,
    rationHeal: 8, waitStamina: 2, shoveStamina: 2,
    shoveDamage: 2, shoveRockDamage: 3,
    bumpBaseDamage: 3, spearBonus: 2, bumpDamageSpread: 3,
    iceDamage: 1, curseDamage: 4, goatChargeBonus: 2, beastSwipe: 2,
    throwRange: 6, distractTurns: 4,
    sightOpen: 9, sightStorm: 6, sightDark: 3,
    enemyAwareness: 9, chillEvery: 14, chillDamage: 1,
    logLimit: 60,
  });
  const GEAR = {
    crampons: { glyph: 'c', name: 'crampons', desc: 'ice no longer bites or slides you' },
    rope:     { glyph: 'r', name: 'climbing rope', desc: 'cross chasms (v) safely' },
    lantern:  { glyph: 'l', name: 'storm lantern', desc: 'see far in dark regions; wraiths keep back' },
    ward:     { glyph: 'w', name: 'ward charm', desc: 'breaks a curse; wraiths cannot touch you' },
    spear:    { glyph: '/', name: 'ash spear', desc: '+2 damage, reach attacks hit harder' },
    cloak:    { glyph: 'k', name: 'wool cloak', desc: 'the returning storm cannot chill you' },
  };
  const ENEMIES = {
    wolf:   { glyph: 'w', hp: 5,  dmg: 2, speed: 1, name: 'wolf' },
    goat:   { glyph: 'g', hp: 7,  dmg: 3, speed: 1, name: 'crag goat' },
    wraith: { glyph: 'W', hp: 6,  dmg: 3, speed: 1, name: 'pass wraith' },
    beast:  { glyph: 'B', hp: 22, dmg: 4, speed: 1, name: 'the Beast of the Pass' },
  };
  const DIRS = {
    N: [0, -1], S: [0, 1], E: [1, 0], W: [-1, 0],
    NE: [1, -1], NW: [-1, -1], SE: [1, 1], SW: [-1, 1],
  };
  const DIR_LIST = Object.values(DIRS);   // fixed order: BFS tie-breaks depend on it
  const OPP = { N: 'S', S: 'N', E: 'W', W: 'E' };
  const ACTION_TYPES = new Set(['move', 'wait', 'throw', 'shove', 'ration']);
  // Static lookup tables are frozen so a shell (or a mod) cannot quietly
  // rewrite the rules mid-run by mutating the exported objects.
  for (const table of [GEAR, ENEMIES]) for (const v of Object.values(table)) Object.freeze(v);
  Object.freeze(GEAR); Object.freeze(ENEMIES); Object.freeze(DIRS);
  for (const v of Object.values(DIRS)) Object.freeze(v);

  // ------------------------------------------------------------ small helpers
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const inBounds = (x, y) => x >= 0 && y >= 0 && x < RW && y < RH;
  const tileKey = (x, y) => x + ',' + y;
  // Chebyshev distance: diagonal steps cost 1, so this is the true
  // "turns to reach" metric for adjacency and awareness checks.
  const chebyshev = (ax, ay, bx, by) => Math.max(Math.abs(ax - bx), Math.abs(ay - by));

  // ------------------------------------------------------------ generation
  function blankRegion(idx) {
    const tiles = [];
    for (let y = 0; y < RH; y++) tiles.push(new Array(RW).fill('#'));
    return {
      idx, name: REGION_NAMES[idx], tiles, items: [], enemies: [],
      exits: {}, explored: new Set(), dark: idx === 6,
      hazard: idx === 3 || idx === 7 ? 'ice' : idx === 4 ? 'chasm' : null,
    };
  }
  function carveRoom(r, x, y, w, h) {
    if (!r.roomTiles) r.roomTiles = new Set();
    for (let j = y; j < y + h; j++)
      for (let i = x; i < x + w; i++)
        if (i > 0 && j > 0 && i < RW - 1 && j < RH - 1) {
          r.tiles[j][i] = '.';
          r.roomTiles.add(tileKey(i, j));
        }
  }
  function carveCorridor(r, x0, y0, x1, y1, rng) {
    let x = x0, y = y0;
    const horizFirst = rng.chance(0.5);
    const stepX = () => { while (x !== x1) { r.tiles[y][x] = '.'; x += Math.sign(x1 - x); } };
    const stepY = () => { while (y !== y1) { r.tiles[y][x] = '.'; y += Math.sign(y1 - y); } };
    if (horizFirst) { stepX(); stepY(); } else { stepY(); stepX(); }
    r.tiles[y][x] = '.';
  }
  function generateRegion(idx, rng) {
    const r = blankRegion(idx);
    const rooms = [];
    const tries = 26;
    for (let t = 0; t < tries && rooms.length < 6; t++) {
      const w = rng.range(5, 10), h = rng.range(3, 6);
      const x = rng.range(1, RW - w - 1), y = rng.range(1, RH - h - 1);
      if (rooms.some((o) => x < o.x + o.w + 1 && x + w + 1 > o.x &&
                            y < o.y + o.h + 1 && y + h + 1 > o.y)) continue;
      rooms.push({ x, y, w, h, cx: x + (w >> 1), cy: y + (h >> 1) });
      carveRoom(r, x, y, w, h);
    }
    if (!rooms.length) { rooms.push({ x: 4, y: 4, w: 8, h: 5, cx: 8, cy: 6 }); carveRoom(r, 4, 4, 8, 5); }
    for (let i = 1; i < rooms.length; i++)
      carveCorridor(r, rooms[i - 1].cx, rooms[i - 1].cy, rooms[i].cx, rooms[i].cy, rng);
    r.rooms = rooms;
    r.center = { x: rooms[0].cx, y: rooms[0].cy };
    // exits on the 3x3 grid edges, carved to the centre so always reachable
    const col = idx % 3, row = (idx / 3) | 0;
    const exitDefs = [];
    if (row > 0) exitDefs.push(['N', rng.range(4, RW - 5), 0, idx - 3]);
    if (row < 2) exitDefs.push(['S', rng.range(4, RW - 5), RH - 1, idx + 3]);
    if (col > 0) exitDefs.push(['W', 0, rng.range(3, RH - 4), idx - 1]);
    if (col < 2) exitDefs.push(['E', RW - 1, rng.range(3, RH - 4), idx + 1]);
    for (const [dir, x, y, to] of exitDefs) {
      r.exits[dir] = { x, y, to };
      const ix = clamp(x, 1, RW - 2);
      const iy = clamp(y, 1, RH - 2);
      carveCorridor(r, ix, iy, r.center.x, r.center.y, rng);
      r.tiles[iy][ix] = '.';
      r.tiles[y][x] = '+';
    }
    // terrain flavour + hazards (never on exits/centre)
    for (let y = 1; y < RH - 1; y++) for (let x = 1; x < RW - 1; x++) {
      if (r.tiles[y][x] !== '.') continue;
      const dCenter = Math.abs(x - r.center.x) + Math.abs(y - r.center.y);
      if (r.hazard === 'ice' && rng.chance(0.30)) r.tiles[y][x] = '~';
      else if (r.hazard === 'chasm' && dCenter > 3 && r.roomTiles.has(tileKey(x, y)) && rng.chance(0.16)) r.tiles[y][x] = 'v';
      else if (rng.chance(0.05)) r.tiles[y][x] = ',';
      else if (rng.chance(0.02)) r.tiles[y][x] = '^';
    }
    return r;
  }

  function floorTiles(r) {
    const out = [];
    for (let y = 1; y < RH - 1; y++) for (let x = 1; x < RW - 1; x++)
      if (r.tiles[y][x] === '.' || r.tiles[y][x] === ',') out.push({ x, y });
    return out;
  }

  // ------------------------------------------------------------ game state
  /**
   * Create a fresh run. `seed` may be any string/number; it is stored
   * back on the game as a string so shells can display/share it.
   * Throws TypeError only for null/undefined, which would otherwise
   * silently hash to a surprising fixed pass.
   */
  function createGame(seed) {
    if (seed === null || seed === undefined)
      throw new TypeError('createGame: seed is required (pass any string, e.g. a date)');
    const rng = new RNG(seed);
    const quest = QUESTS[rng.int(QUESTS.length)];
    const regions = [];
    for (let i = 0; i < 9; i++) regions.push(generateRegion(i, rng));

    // Gear placement guarantees a solvable pass: the tool for a hazard is
    // always found in a region reachable before that hazard can block you.
    // crampons before the ice (region 1), rope before the chasm (region 2),
    // lantern before the dark hollow (region 4), ward + spear + cloak on
    // the way to the summit.
    const gearPlan = [
      [1, 'crampons'], [2, 'rope'], [4, 'lantern'],
      [5, 'ward'], [6, 'spear'], [7, 'cloak'],
    ];
    for (const [idx, gear] of gearPlan) {
      const spots = rng.shuffle(floorTiles(regions[idx]));
      if (spots.length) regions[idx].items.push({ x: spots[0].x, y: spots[0].y, gear });
    }
    // rations + stones scattered as tactical resources
    for (let i = 0; i < 9; i++) {
      const spots = rng.shuffle(floorTiles(regions[i]));
      if (spots[1]) regions[i].items.push({ x: spots[1].x, y: spots[1].y, ration: true });
      if (spots[2]) regions[i].items.push({ x: spots[2].x, y: spots[2].y, stones: rng.range(2, 4) });
    }
    // the true clue: a cairn in region 1 that always points at the summit
    {
      const spots = rng.shuffle(floorTiles(regions[1]));
      const s = spots[3] || regions[1].center;
      regions[1].items.push({ x: s.x, y: s.y, clue: true });
    }
    // quest objective in the summit shrine
    const summit = regions[8];
    const shrine = { x: summit.center.x, y: summit.center.y };
    summit.tiles[shrine.y][shrine.x] = quest === 'beast' ? '.' : '*';
    if (quest === 'beast') {
      summit.enemies.push(makeEnemy('beast', shrine.x, shrine.y, rng));
    }
    // ordinary encounters, scaling with altitude
    for (let i = 1; i < 9; i++) {
      const count = i === 8 ? 1 : rng.range(1, 2 + (i > 5 ? 1 : 0));
      const spots = rng.shuffle(floorTiles(regions[i]).filter(
        (s) => Math.abs(s.x - regions[i].center.x) + Math.abs(s.y - regions[i].center.y) > 4));
      for (let k = 0; k < count && k < spots.length; k++) {
        const kind = i === 6 ? 'wraith' : rng.pick(i > 4 ? ['wolf', 'goat', 'wraith'] : ['wolf', 'goat']);
        regions[i].enemies.push(makeEnemy(kind, spots[k].x, spots[k].y, rng));
      }
    }

    const start = regions[0].center;
    const game = {
      seed: String(seed), quest, regions, rng,
      region: 0, turn: 0, phase: 'out',       // out -> return -> won/dead
      log: [], clueSeen: false, kills: 0,
      player: {
        x: start.x, y: start.y,
        hp: TUNING.playerHp, maxHp: TUNING.playerHp,
        stamina: TUNING.playerStamina, maxStamina: TUNING.playerStamina,
        gear: new Set(), rations: TUNING.startRations,
        stones: TUNING.startStones, chill: 0,
      },
      shrine,
    };
    say(game, questIntro(quest));
    say(game, 'Cross the nine regions to the Summit Shrine (bottom-right of the pass).');
    return game;
  }
  function questIntro(quest) {
    return {
      relic: 'The mountain calls: recover the Sun Relic (*) from the Summit Shrine and bring it home.',
      curse: 'The mountain calls: a curse (*) festers in the Summit Shrine. Break it (a ward charm helps) and return.',
      beast: 'The mountain calls: drive out the Beast (B) from the Summit Shrine and return alive.',
    }[quest];
  }
  function makeEnemy(kind, x, y, rng) {
    const base = ENEMIES[kind];
    if (!base) throw new RangeError(`makeEnemy: unknown kind ${kind}`);
    return {
      kind, x, y, hp: base.hp, maxHp: base.hp, dmg: base.dmg,
      glyph: base.glyph, name: base.name, state: 'idle',
      telegraph: null, distract: null, id: Math.floor(rng.float() * 1e9),
    };
  }
  function say(game, msg) {
    game.log.push(msg);
    if (game.log.length > TUNING.logLimit) game.log.shift();
  }

  // ------------------------------------------------------------ queries
  function region(game) { return game.regions[game.region]; }
  /** True once a run has ended, however it ended. Shells should ask this
   *  instead of re-listing terminal phases, so a future ending (e.g.
   *  'escaped') cannot leave a shell accepting moves on a finished game. */
  function isOver(game) {
    return !!game && (game.phase === 'won' || game.phase === 'dead');
  }
  function tileAt(r, x, y) {
    if (!inBounds(x, y)) return '#';
    return r.tiles[y][x];
  }
  function enemyAt(r, x, y) { return r.enemies.find((e) => e.x === x && e.y === y && e.hp > 0); }
  function passable(game, r, x, y, forEnemy) {
    const t = tileAt(r, x, y);
    if (t === '#') return false;
    if (t === 'v') return forEnemy ? false : game.player.gear.has('rope');
    return true;
  }
  function sightRadius(game) {
    const r = region(game);
    if (r.dark && !game.player.gear.has('lantern')) return TUNING.sightDark;
    if (game.phase === 'return') return TUNING.sightStorm;   // storm closes in
    return TUNING.sightOpen;
  }
  function visible(game) {
    const r = region(game), p = game.player, rad = sightRadius(game);
    const set = new Set();
    for (let y = p.y - rad; y <= p.y + rad; y++)
      for (let x = p.x - rad; x <= p.x + rad; x++) {
        if (!inBounds(x, y)) continue;
        if (Math.hypot(x - p.x, y - p.y) > rad + 0.5) continue;
        if (lineOfSight(r, p.x, p.y, x, y)) { set.add(tileKey(x, y)); r.explored.add(tileKey(x, y)); }
      }
    return set;
  }
  function lineOfSight(r, x0, y0, x1, y1) {
    let x = x0, y = y0;
    const dx = Math.abs(x1 - x0), dy = Math.abs(y1 - y0);
    const sx = Math.sign(x1 - x0), sy = Math.sign(y1 - y0);
    let err = dx - dy, guard = 0;
    while ((x !== x1 || y !== y1) && guard++ < 64) {
      const e2 = 2 * err;
      if (e2 > -dy) { err -= dy; x += sx; }
      if (e2 < dx) { err += dx; y += sy; }
      if ((x !== x1 || y !== y1) && tileAt(r, x, y) === '#') return false;
    }
    return true;
  }
  // BFS next-step toward a target tile (used by enemies and the test bot).
  // The queue is consumed via a head index rather than shift(), which is
  // O(n) per pop and made long paths quadratic in the region size.
  function pathStep(game, r, sx, sy, tx, ty, forEnemy) {
    if (sx === tx && sy === ty) return null;
    const key = (x, y) => y * RW + x;
    const prev = new Map([[key(sx, sy), null]]);
    const queue = [[sx, sy]];
    for (let head = 0; head < queue.length; head++) {
      const [x, y] = queue[head];
      for (const [dx, dy] of DIR_LIST) {
        const nx = x + dx, ny = y + dy;
        if (prev.has(key(nx, ny))) continue;
        const isTarget = nx === tx && ny === ty;
        if (!isTarget && !passable(game, r, nx, ny, forEnemy)) continue;
        if (!isTarget && enemyAt(r, nx, ny)) continue;
        prev.set(key(nx, ny), [x, y]);
        if (isTarget) {
          let cur = [nx, ny], before = prev.get(key(nx, ny));
          while (before && !(before[0] === sx && before[1] === sy)) {
            cur = before; before = prev.get(key(cur[0], cur[1]));
          }
          return cur;
        }
        queue.push([nx, ny]);
      }
    }
    return null;
  }

  // ------------------------------------------------------------ actions
  // act(game, action) -> true if a turn was spent.
  // action: {type:'move',dir} {type:'wait'} {type:'throw',dir}
  //         {type:'shove',dir} {type:'ration'}
  // Malformed actions (unknown type, missing/invalid direction, finished
  // game) are rejected with `false` and spend no turn and no RNG draw,
  // so a shell bug can never crash or desynchronise a run.
  function act(game, action) {
    if (!game || !game.player || !Array.isArray(game.regions)) return false;
    if (isOver(game)) return false;
    if (!action || !ACTION_TYPES.has(action.type)) return false;
    if ((action.type === 'move' || action.type === 'throw' || action.type === 'shove') &&
        !Object.prototype.hasOwnProperty.call(DIRS, action.dir)) return false;
    const p = game.player, r = region(game);
    let spent = false;

    if (action.type === 'wait') {
      p.stamina = Math.min(p.maxStamina, p.stamina + TUNING.waitStamina);
      say(game, 'You catch your breath. (+2 stamina)');
      spent = true;
    } else if (action.type === 'ration') {
      if (p.rations <= 0) { say(game, 'No rations left.'); return false; }
      if (p.hp >= p.maxHp) { say(game, 'You are already full.'); return false; }
      p.rations--; p.hp = Math.min(p.maxHp, p.hp + TUNING.rationHeal);
      say(game, 'You eat a ration. (+8 HP)');
      spent = true;
    } else if (action.type === 'throw') {
      if (p.stones <= 0) { say(game, 'No stones left to throw.'); return false; }
      const [dx, dy] = DIRS[action.dir];
      let x = p.x, y = p.y;
      for (let i = 0; i < TUNING.throwRange; i++) {
        if (tileAt(r, x + dx, y + dy) === '#') break;
        x += dx; y += dy;
      }
      p.stones--;
      for (const e of r.enemies) if (e.hp > 0) e.distract = { x, y, turns: TUNING.distractTurns };
      say(game, 'Clatter! Every beast turns toward the stone.');
      spent = true;
    } else if (action.type === 'shove') {
      const [dx, dy] = DIRS[action.dir];
      const e = enemyAt(r, p.x + dx, p.y + dy);
      if (!e) { say(game, 'Nothing there to shove.'); return false; }
      if (p.stamina < TUNING.shoveStamina) { say(game, 'Too winded to shove (need 2 stamina).'); return false; }
      p.stamina -= TUNING.shoveStamina;
      const nx = e.x + dx * 2, ny = e.y + dy * 2;
      if (tileAt(r, nx, ny) === 'v') {
        e.hp = 0; game.kills++;
        say(game, `You shove the ${e.name} into the chasm!`);
      } else if (passable(game, r, nx, ny, true) && !enemyAt(r, nx, ny)) {
        e.x = nx; e.y = ny; e.telegraph = null;
        damage(game, e, TUNING.shoveDamage, 'shove');
        say(game, `You shove the ${e.name} back.`);
      } else {
        damage(game, e, TUNING.shoveRockDamage, 'shove into rock');
        say(game, `You slam the ${e.name} into the rock.`);
      }
      spent = true;
    } else if (action.type === 'move') {
      const [dx, dy] = DIRS[action.dir];
      const nx = p.x + dx, ny = p.y + dy;
      const e = enemyAt(r, nx, ny);
      if (e) {                       // bump attack
        const dmg = TUNING.bumpBaseDamage + (p.gear.has('spear') ? TUNING.spearBonus : 0) +
          game.rng.int(TUNING.bumpDamageSpread);
        damage(game, e, dmg, 'attack');
        say(game, `You strike the ${e.name} for ${dmg}.` +
          (e.hp <= 0 ? ` It falls.` : ` (${e.hp} HP left)`));
        spent = true;
      } else if (tileAt(r, nx, ny) === '+') {
        spent = crossExit(game, nx, ny);
      } else if (passable(game, r, nx, ny, false)) {
        p.x = nx; p.y = ny;
        spent = true;
        onEnterTile(game);
      } else if (tileAt(r, nx, ny) === 'v') {
        say(game, 'A chasm. You need a climbing rope to cross.');
        return false;
      } else {
        return false;                // wall: no turn spent
      }
    }
    if (!spent) return false;
    game.turn++;
    if (game.phase !== 'won' && game.phase !== 'dead') enemyTurn(game);
    stormTick(game);
    return true;
  }

  function damage(game, e, dmg, how) {
    e.hp -= dmg;
    if (e.hp <= 0) {
      game.kills++;
      if (e.kind === 'beast' && game.quest === 'beast' && game.phase === 'out')
        completeQuest(game, 'The Beast crashes down the scree. The pass is yours — now get home.');
    }
  }
  function onEnterTile(game) {
    const p = game.player, r = region(game);
    const t = tileAt(r, p.x, p.y);
    if (t === '~' && !p.gear.has('crampons')) {
      hurt(game, TUNING.iceDamage, 'The ice bites through your boots. (crampons would help)');
    }
    if (t === '*') {
      if (game.quest === 'relic') {
        r.tiles[p.y][p.x] = '.';
        completeQuest(game, 'You lift the Sun Relic. It is warm. Behind you, the pass begins to change…');
      } else if (game.quest === 'curse') {
        if (p.gear.has('ward')) {
          r.tiles[p.y][p.x] = '.';
          completeQuest(game, 'Your ward charm flares — the curse breaks like ice. Now get home.');
        } else {
          hurt(game, TUNING.curseDamage, 'The curse lashes out! You need a ward charm to break it.');
          p.x = r.center.x; p.y = r.center.y;
        }
      }
    }
    // pickups
    for (let i = r.items.length - 1; i >= 0; i--) {
      const it = r.items[i];
      if (it.x !== p.x || it.y !== p.y) continue;
      if (it.gear) {
        p.gear.add(it.gear);
        say(game, `Picked up ${GEAR[it.gear].name} — ${GEAR[it.gear].desc}.`);
        r.items.splice(i, 1);
      } else if (it.ration) {
        p.rations++; say(game, 'Picked up a ration. (R to eat)');
        r.items.splice(i, 1);
      } else if (it.stones) {
        p.stones += it.stones; say(game, `Picked up ${it.stones} throwing stones. (T + direction)`);
        r.items.splice(i, 1);
      } else if (it.clue && !game.clueSeen) {
        game.clueSeen = true;
        say(game, 'A cairn of stacked stones. The top stone points true: ' +
          'the Summit Shrine lies south-east, through the Narrows. Trust it.');
      }
    }
    checkWin(game);
  }
  function crossExit(game, x, y) {
    const r = region(game);
    const dir = Object.keys(r.exits).find((d) => r.exits[d].x === x && r.exits[d].y === y);
    if (!dir) return false;
    const to = r.exits[dir].to;
    const dest = game.regions[to];
    const back = dest.exits[OPP[dir]];
    if (!back) return false;         // malformed pass: stay put, spend no turn
    game.region = to;
    // step just inside the destination, beside its matching exit
    const [dx, dy] = DIRS[OPP[dir]];
    game.player.x = back.x + dx;
    game.player.y = back.y + dy;
    if (!passable(game, dest, game.player.x, game.player.y, false) ||
        enemyAt(dest, game.player.x, game.player.y)) {
      game.player.x = dest.center.x; game.player.y = dest.center.y;
    }
    say(game, `— ${dest.name} —` + (dest.dark && !game.player.gear.has('lantern')
      ? ' Darkness. A lantern would help.' : ''));
    onEnterTile(game);
    return true;
  }
  function completeQuest(game, msg) {
    game.phase = 'return';
    say(game, msg);
    mutatePass(game);
  }
  // The pass changes behind you: storm, fresh ice, rockfalls, new wolves.
  function mutatePass(game) {
    const rng = game.rng;
    for (const r of game.regions) {
      for (let y = 1; y < RH - 1; y++) for (let x = 1; x < RW - 1; x++) {
        if (r.tiles[y][x] === '.' && rng.chance(0.10)) r.tiles[y][x] = '~';
        else if (r.tiles[y][x] === ',' && rng.chance(0.4)) r.tiles[y][x] = '^';
      }
      if (r.idx > 0 && r.idx < 8) {
        const spots = rng.shuffle(floorTiles(r));
        if (spots.length) r.enemies.push(makeEnemy(rng.pick(['wolf', 'wolf', 'goat']),
                                                   spots[0].x, spots[0].y, rng));
      }
    }
    say(game, 'A storm rolls over the pass. Ice spreads, rockfalls litter the trail, wolves move in.');
  }
  function stormTick(game) {
    if (game.phase !== 'return') return;
    const p = game.player;
    p.chill++;
    if (p.chill % TUNING.chillEvery === 0 && !p.gear.has('cloak'))
      hurt(game, TUNING.chillDamage, 'The storm chills you to the bone. (a wool cloak would help)');
  }
  function hurt(game, dmg, msg) {
    const p = game.player;
    p.hp -= dmg;
    if (msg) say(game, msg);
    if (p.hp <= 0 && game.phase !== 'dead') {
      game.phase = 'dead';
      say(game, 'Death ends the run. The mountain keeps you.');
    }
  }
  function checkWin(game) {
    if (game.phase === 'return' && game.region === 0) {
      game.phase = 'won';
      say(game, `Home. Quest complete in ${game.turn} turns, ${game.kills} beasts felled. The mountain lets you go.`);
    }
  }

  // ------------------------------------------------------------ enemies
  function enemyTurn(game) {
    const r = region(game), p = game.player;
    for (const e of r.enemies) {
      if (e.hp <= 0 || game.phase === 'dead') continue;
      const dist = chebyshev(e.x, e.y, p.x, p.y);
      // wraiths respect lantern light and ward charms
      if (e.kind === 'wraith' && (p.gear.has('ward') ||
          (p.gear.has('lantern') && dist <= 3))) {
        const away = pathStep(game, r, e.x, e.y,
          clamp(e.x + Math.sign(e.x - p.x) * 4, 1, RW - 2),
          clamp(e.y + Math.sign(e.y - p.y) * 4, 1, RH - 2), true);
        if (away && !enemyAt(r, away[0], away[1])) { e.x = away[0]; e.y = away[1]; }
        continue;
      }
      if (e.distract && e.distract.turns > 0) {
        e.distract.turns--;
        const step = pathStep(game, r, e.x, e.y, e.distract.x, e.distract.y, true);
        if (step && !(step[0] === p.x && step[1] === p.y)) { e.x = step[0]; e.y = step[1]; }
        continue;
      }
      if (dist > TUNING.enemyAwareness) continue;   // asleep / unaware
      // goat: telegraphs a charge in a straight line, then lunges
      if (e.kind === 'goat') {
        if (e.telegraph) {
          const [dx, dy] = e.telegraph;
          e.telegraph = null;
          for (let i = 0; i < 3; i++) {
            const nx = e.x + dx, ny = e.y + dy;
            if (nx === p.x && ny === p.y) {
              hurt(game, e.dmg + TUNING.goatChargeBonus,
                `The crag goat charges into you for ${e.dmg + TUNING.goatChargeBonus}!`);
              break;
            }
            if (!passable(game, r, nx, ny, true) || enemyAt(r, nx, ny)) break;
            e.x = nx; e.y = ny;
          }
          continue;
        }
        const aligned = (e.x === p.x || e.y === p.y) && dist >= 2 && dist <= 5;
        if (aligned) {
          e.telegraph = [Math.sign(p.x - e.x), Math.sign(p.y - e.y)];
          say(game, 'The crag goat paws the ground, lining up a charge — move!');
          continue;
        }
      }
      // wolf: circles to flank when a packmate is near, flees when hurt
      let tx = p.x, ty = p.y;
      if (e.kind === 'wolf' && e.hp <= 2 && dist <= 3) {
        tx = clamp(e.x + Math.sign(e.x - p.x) * 5, 1, RW - 2);
        ty = clamp(e.y + Math.sign(e.y - p.y) * 5, 1, RH - 2);
      } else if (e.kind === 'wolf' && dist === 2) {
        tx = p.x + Math.sign(e.y - p.y); ty = p.y + Math.sign(e.x - p.x);
      }
      if (dist === 1 && tx === p.x && ty === p.y) {
        hurt(game, e.dmg, `The ${e.name} hits you for ${e.dmg}.`);
        continue;
      }
      const step = pathStep(game, r, e.x, e.y, tx, ty, true);
      if (step && !(step[0] === p.x && step[1] === p.y) && !enemyAt(r, step[0], step[1])) {
        e.x = step[0]; e.y = step[1];
        if (chebyshev(e.x, e.y, p.x, p.y) === 1 && e.kind === 'beast')
          hurt(game, TUNING.beastSwipe, 'The Beast swipes you as it closes in for 2.');
      }
    }
    r.enemies = r.enemies.filter((e) => e.hp > 0 || e.kind === 'beast');
  }

  // ------------------------------------------------------------ rendering
  const TILE_CLASS = {
    '#': 'wall', '.': 'floor', ',': 'floor', '~': 'ice',
    'v': 'chasm', '+': 'exit', '^': 'rock', '*': 'quest',
  };
  // Returns rows of {ch, cls} for the current region (explored memory dimmed).
  // Items/enemies are indexed by tile first, so a frame costs one pass over
  // the grid instead of a linear find() per tile.
  function render(game) {
    const r = region(game), p = game.player;
    const vis = visible(game);
    const itemAt = new Map(r.items.map((i) => [tileKey(i.x, i.y), i]));
    const foeAt = new Map();
    for (const e of r.enemies) if (e.hp > 0) foeAt.set(tileKey(e.x, e.y), e);
    const rows = [];
    for (let y = 0; y < RH; y++) {
      const row = [];
      for (let x = 0; x < RW; x++) {
        const key = tileKey(x, y);
        const seen = vis.has(key), known = r.explored.has(key);
        let ch = ' ', cls = 'void';
        if (seen || known) {
          ch = tileAt(r, x, y);
          cls = TILE_CLASS[ch] || 'floor';
          if (!seen) cls += ' dim';
        }
        if (seen) {
          const it = itemAt.get(key);
          if (it) {
            ch = it.gear ? GEAR[it.gear].glyph : it.ration ? '%' : it.stones ? 'o' : '!';
            cls = it.clue ? 'clue' : 'item';
          }
          const e = foeAt.get(key);
          if (e) { ch = e.glyph; cls = e.telegraph ? 'telegraph' : 'enemy'; }
          if (x === p.x && y === p.y) { ch = '@'; cls = 'player'; }
        }
        row.push({ ch, cls });
      }
      rows.push(row);
    }
    return rows;
  }

  return {
    createGame, act, render, region, tileAt, pathStep, passable, isOver,
    GEAR, ENEMIES, REGION_NAMES, RW, RH, DIRS, TUNING,
  };
});
