// Mountain Calls — an original single-file ASCII roguelike.
// Run: node main.ts   (or open index.html in a browser)
// A climber crosses a 3x3 grid of nine mountain zones, collecting gear
// strictly in order (rope -> lantern -> pick -> charm -> key), then
// reaches the summit gate. A deterministic bot sweeps many seeds and
// reports won / dead / stuck for each, so balance is easy to inspect.

type Vec = { x: number; y: number };
type ItemDef = { glyph: string; name: string; power: number; at: Vec };
type Enemy = { at: Vec; hp: number; atk: number; glyph: string };
type World = { walls: Set<string>; enemies: Enemy[]; items: ItemDef[] };
type Outcome = "won" | "dead" | "stuck";
type Result = { outcome: Outcome; steps: number; hp: number; gear: number };

const W = 27;
const H = 15;
const ZONE_W = 9; // 27 / 3 columns
const ZONE_H = 5; // 15 / 3 rows
const START: Vec = { x: 1, y: 1 };
const GATE: Vec = { x: 25, y: 13 };
const MAX_STEPS = 400;
const ENEMY_COUNT = 44;
const MAX_HP = 24;

// Equipment order is a hard rule: later gear cannot be taken early,
// because each piece is what makes the next stretch survivable.
const GEAR: ItemDef[] = [
  { glyph: "r", name: "rope", power: 1, at: { x: 7, y: 3 } },
  { glyph: "L", name: "lantern", power: 1, at: { x: 13, y: 1 } },
  { glyph: "p", name: "ice-pick", power: 2, at: { x: 24, y: 3 } },
  { glyph: "c", name: "wind-charm", power: 2, at: { x: 24, y: 8 } },
  { glyph: "k", name: "summit-key", power: 3, at: { x: 13, y: 12 } },
];

const ZONE_NAMES = [
  "Pinefoot", "Mist Shelf", "Scree Teeth",
  "Goat Hollow", "Cloud Stairs", "Raven Roost",
  "Frozen Tarn", "Bell Shrine", "Summit Gate",
];

// Deterministic PRNG (mulberry32): same seed, same mountain, every run.
function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const key = (p: Vec): string => `${p.x},${p.y}`;
const same = (a: Vec, b: Vec): boolean => a.x === b.x && a.y === b.y;
const inside = (p: Vec): boolean => p.x > 0 && p.y > 0 && p.x < W - 1 && p.y < H - 1;

// Which of the nine zones a tile belongs to (0..8, reading order).
function zoneOf(p: Vec): number {
  return Math.floor(p.y / ZONE_H) * 3 + Math.floor(p.x / ZONE_W);
}

function carve(walls: Set<string>, from: Vec, to: Vec): void {
  // L-shaped corridor: horizontal leg first, then vertical.
  let { x, y } = from;
  while (x !== to.x) { walls.delete(`${x},${y}`); x += Math.sign(to.x - x); }
  while (y !== to.y) { walls.delete(`${x},${y}`); y += Math.sign(to.y - y); }
  walls.delete(key(to));
}

function generate(seed: number): World {
  const rand = rng(seed);
  const walls = new Set<string>();
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const border = x === 0 || y === 0 || x === W - 1 || y === H - 1;
      if (border || rand() < 0.16) walls.add(`${x},${y}`);
    }
  }
  // Guarantee a route through every objective, in equipment order.
  const route = [START, ...GEAR.map((g) => g.at), GATE];
  for (let i = 0; i + 1 < route.length; i++) carve(walls, route[i], route[i + 1]);

  const reserved = new Set(route.map(key));
  const enemies: Enemy[] = [];
  let guard = 0;
  while (enemies.length < ENEMY_COUNT && guard++ < 500) {
    const at: Vec = { x: 1 + Math.floor(rand() * (W - 2)), y: 1 + Math.floor(rand() * (H - 2)) };
    if (walls.has(key(at)) || reserved.has(key(at))) continue;
    if (enemies.some((e) => same(e.at, at))) continue;
    const tier = zoneOf(at); // deeper zones bite harder
    enemies.push({
      at,
      hp: 6 + tier + Math.floor(rand() * 5),
      atk: 1 + Math.floor(tier / 3) + Math.floor(rand() * 2),
      glyph: tier >= 6 ? "W" : tier >= 3 ? "w" : "s",
    });
  }
  return { walls, enemies, items: GEAR.map((g) => ({ ...g, at: { ...g.at } })) };
}

function render(world: World, player: Vec, nextGear: number): string {
  const rows: string[] = [];
  for (let y = 0; y < H; y++) {
    let row = "";
    for (let x = 0; x < W; x++) {
      const p = { x, y };
      const item = world.items.find((g) => same(g.at, p));
      const foe = world.enemies.find((e) => e.hp > 0 && same(e.at, p));
      if (same(p, player)) row += "@";
      else if (same(p, GATE)) row += ">";
      else if (item) row += item.glyph;
      else if (foe) row += foe.glyph;
      else if (world.walls.has(key(p))) row += "#";
      else row += x % ZONE_W === 0 || y % ZONE_H === 0 ? ":" : ".";
    }
    rows.push(row);
  }
  const next = nextGear < GEAR.length ? GEAR[nextGear].name : "the gate";
  rows.push(`zone: ${ZONE_NAMES[zoneOf(player)]}  next: ${next}  (@ you, > gate)`);
  return rows.join("\n");
}

// Dijkstra path: stepping onto a live enemy costs extra threat, so the
// bot detours around strong foes when the detour is cheaper than a fight.
function findPath(world: World, from: Vec, to: Vec): Vec[] | null {
  const prev = new Map<string, string>();
  const dist = new Map<string, number>([[key(from), 0]]);
  const open: Vec[] = [from];
  prev.set(key(from), "");
  const dirs: Vec[] = [{ x: 1, y: 0 }, { x: -1, y: 0 }, { x: 0, y: 1 }, { x: 0, y: -1 }];
  const threat = (p: Vec): number => {
    const foe = world.enemies.find((e) => e.hp > 0 && same(e.at, p));
    return foe ? foe.atk * 2 : 0;
  };
  while (open.length > 0) {
    open.sort((a, b) => (dist.get(key(a)) ?? 0) - (dist.get(key(b)) ?? 0));
    const cur = open.shift() as Vec;
    if (same(cur, to)) break;
    for (const d of dirs) {
      const nxt = { x: cur.x + d.x, y: cur.y + d.y };
      if (!inside(nxt) && !same(nxt, to)) continue;
      if (world.walls.has(key(nxt))) continue;
      const cost = (dist.get(key(cur)) ?? 0) + 1 + threat(nxt);
      if (cost >= (dist.get(key(nxt)) ?? Infinity)) continue;
      dist.set(key(nxt), cost);
      prev.set(key(nxt), key(cur));
      open.push(nxt);
    }
  }
  if (!prev.has(key(to))) return null;
  const path: Vec[] = [];
  let cursor = key(to);
  while (cursor !== key(from)) {
    const [x, y] = cursor.split(",").map(Number);
    path.unshift({ x, y });
    cursor = prev.get(cursor) as string;
  }
  return path;
}

// One full bot run: always head for the next gear in order, then the gate.
function simulate(seed: number): Result {
  const world = generate(seed);
  let pos: Vec = { ...START };
  let hp = MAX_HP;
  let atk = 4;
  let gear = 0; // index of next required item; also count collected
  let steps = 0;

  while (steps < MAX_STEPS) {
    const target = gear < GEAR.length ? world.items[gear].at : GATE;
    if (same(pos, target)) {
      if (gear >= GEAR.length) return { outcome: "won", steps, hp, gear };
      atk += world.items[gear].power;
      hp = Math.min(MAX_HP, hp + 5); // each find is a small breather
      gear++;
      continue;
    }
    const path = findPath(world, pos, target);
    if (!path || path.length === 0) return { outcome: "stuck", steps, hp, gear };
    pos = path[0];
    steps++;

    const foe = world.enemies.find((e) => e.hp > 0 && same(e.at, pos));
    while (foe && foe.hp > 0) {
      foe.hp -= atk;
      if (foe.hp > 0) hp -= foe.atk;
      if (hp <= 0) return { outcome: "dead", steps, hp: 0, gear };
    }
    // Stepping on later gear early does nothing: order is enforced by
    // only ever targeting items[gear], and pickup only at that target.
  }
  return { outcome: "stuck", steps, hp, gear };
}

function main(): void {
  console.log("=== Mountain Calls (seed 42) ===");
  console.log(render(generate(42), START, 0));
  console.log(`gear order: ${GEAR.map((g) => g.name).join(" -> ")} -> gate`);
  console.log(`zones: ${ZONE_NAMES.join(" | ")}`);

  // Determinism check: identical seed must replay identically.
  const a = simulate(7);
  const b = simulate(7);
  console.log(`determinism seed7: ${JSON.stringify(a)} == ${JSON.stringify(b)} -> ${JSON.stringify(a) === JSON.stringify(b)}`);

  console.log("=== bot sweep ===");
  const tally: Record<Outcome, number> = { won: 0, dead: 0, stuck: 0 };
  for (let seed = 1; seed <= 30; seed++) {
    const r = simulate(seed);
    tally[r.outcome]++;
    console.log(`seed ${String(seed).padStart(2)}: ${r.outcome.padEnd(5)} steps=${r.steps} hp=${r.hp} gear=${r.gear}/${GEAR.length}`);
  }
  console.log(`summary: won=${tally.won} dead=${tally.dead} stuck=${tally.stuck} total=30`);
}

main();
