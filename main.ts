// Mountain Calls: a deterministic ASCII roguelike in one file.
// Cross nine ridges, gather each tool before its hazard, reach the summit shrine.
const W = 90, H = 15, ZONES = 9, ZW = W / ZONES;
const TOOLS = ["rope", "lantern", "pick", "charm", "key", "boots", "lens", "bell"];
const GLYPH: Record<string, string> = { rope: "r", lantern: "l", pick: "p", charm: "c", key: "k", boots: "b", lens: "e", bell: "n" };
type Pt = { x: number; y: number }; type Foe = Pt & { hp: number; bite: number };
function rng(seedText: string) { let s = 2166136261;
  for (const ch of seedText) s = Math.imul(s ^ ch.charCodeAt(0), 16777619);
  return () => { s = Math.imul(s ^ (s >>> 15), 2246822519); s ^= s >>> 13; return ((s >>> 0) % 100000) / 100000; }; }
function build(seedText: string) {
  const rand = rng(seedText), walls = new Set<string>(), foes: Foe[] = [], tools = new Map<string, string>();
  for (let x = 0; x < W; x++) { walls.add(x + ",0"); walls.add(x + "," + (H - 1)); }
  for (let y = 0; y < H; y++) { walls.add("0," + y); walls.add((W - 1) + "," + y); }
  for (let z = 1; z < ZONES; z++) {
    const gx = z * ZW, gap = 7;
    for (let y = 1; y < H - 1; y++) if (y !== gap) walls.add(gx + "," + y);
    tools.set((gx - 3) + ",7", TOOLS[z - 1]);
  }
  for (let i = 0; i < 120; i++) { const x = 2 + Math.floor(rand() * (W - 4)), y = 1 + Math.floor(rand() * (H - 2));
    if (x % ZW > 1 && y !== 7 && !tools.has(x + "," + y)) walls.add(x + "," + y); }
  for (let i = 0; i < 34; i++) { const x = 6 + Math.floor(rand() * (W - 10)), y = 1 + Math.floor(rand() * (H - 2));
    if (!walls.has(x + "," + y) && !tools.has(x + "," + y)) foes.push({ x, y, hp: 3, bite: 1 + Math.floor(rand() * 2) }); }
  return { seedText, walls, foes, tools, hero: { x: 1, y: 7 }, hp: 24, pack: [] as string[], turn: 0, log: "The mountain calls." };
}
type Game = ReturnType<typeof build>;
const keyOf = (p: Pt) => p.x + "," + p.y;
function gateOpen(g: Game, x: number) { const z = x / ZW; return !Number.isInteger(z) || z < 1 || z >= ZONES || g.pack.includes(TOOLS[z - 1]); }
function walkable(g: Game, x: number, y: number) { return x > 0 && y > 0 && x < W - 1 && y < H - 1 && !g.walls.has(x + "," + y) && gateOpen(g, x); }
function foeAt(g: Game, x: number, y: number) { return g.foes.find(f => f.x === x && f.y === y && f.hp > 0); }
function step(g: Game, dx: number, dy: number) {
  const nx = g.hero.x + dx, ny = g.hero.y + dy, foe = foeAt(g, nx, ny);
  if (foe) { foe.hp -= 2; g.log = foe.hp > 0 ? "You strike the ridge-wraith." : "The wraith dissolves into mist."; }
  else if (walkable(g, nx, ny)) { g.hero = { x: nx, y: ny }; g.log = "Cold wind. Stone underfoot."; }
  else { g.log = gateOpen(g, nx) ? "Solid rock blocks you." : "A hazard bars the pass: find the tool first."; return g; }
  const found = g.tools.get(keyOf(g.hero));
  if (found && !g.pack.includes(found)) { g.pack.push(found); g.tools.delete(keyOf(g.hero)); g.hp = Math.min(24, g.hp + 3); g.log = "Picked up the " + found + " and caught your breath."; }
  g.turn++;
  for (const f of g.foes) {
    if (f.hp <= 0) continue;
    const dist = Math.abs(f.x - g.hero.x) + Math.abs(f.y - g.hero.y);
    if (dist === 1) g.hp -= f.bite;
    else if (dist < 6) {
      const mx = Math.sign(g.hero.x - f.x), my = Math.sign(g.hero.y - f.y);
      if (walkable(g, f.x + mx, f.y) && !foeAt(g, f.x + mx, f.y)) f.x += mx;
      else if (walkable(g, f.x, f.y + my) && !foeAt(g, f.x, f.y + my)) f.y += my;
    }
  }
  if (g.hero.x >= W - 3) g.log = "Summit shrine reached. The call is answered.";
  if (g.hp <= 0) g.log = "Snow takes another climber.";
  return g;
}
function render(g: Game) { const rows: string[] = [];
  for (let y = 0; y < H; y++) { let row = "";
    for (let x = 0; x < W; x++) { const tool = g.tools.get(x + "," + y);
      row += g.hero.x === x && g.hero.y === y ? "@" : foeAt(g, x, y) ? "W" : tool ? GLYPH[tool] : x >= W - 3 && y === 7 ? "*" : g.walls.has(x + "," + y) ? (x % ZW === 0 && x > 0 ? "|" : "#") : "."; }
    rows.push(row); }
  return rows.join("\n") + "\nHP " + g.hp + " turn " + g.turn + " pack [" + g.pack.join(", ") + "]\n" + g.log; }
function route(g: Game, tx: number, ty: number) {
  const prev = new Map<string, string>(), seen = new Set([keyOf(g.hero)]), open: Pt[] = [{ ...g.hero }];
  for (let head = 0; head < open.length; head++) {
    const cur = open[head];
    if (cur.x === tx && cur.y === ty) break;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const nx = cur.x + dx, ny = cur.y + dy, nk = nx + "," + ny;
      if (seen.has(nk) || (!walkable(g, nx, ny) && !(nx === tx && ny === ty))) continue;
      seen.add(nk); prev.set(nk, keyOf(cur)); open.push({ x: nx, y: ny });
    }
  }
  const path: Pt[] = []; let at = tx + "," + ty;
  if (!prev.has(at) && at !== keyOf(g.hero)) return path;
  while (at !== keyOf(g.hero)) { const [x, y] = at.split(",").map(Number); path.unshift({ x, y }); at = prev.get(at)!; }
  return path;
}
function bot(seedText: string) {
  const g = build(seedText);
  for (let guard = 0; guard < 900 && g.hp > 0 && g.hero.x < W - 3; guard++) {
    const nextTool = TOOLS.find(t => !g.pack.includes(t));
    const spot = nextTool ? [...g.tools.entries()].find(([, t]) => t === nextTool)?.[0] : undefined;
    const [tx, ty] = spot ? spot.split(",").map(Number) : [W - 3, 7];
    const path = route(g, tx, ty);
    if (!path.length) break;
    step(g, Math.sign(path[0].x - g.hero.x), Math.sign(path[0].y - g.hero.y));
  }
  return { won: g.hero.x >= W - 3 && g.hp > 0, hp: g.hp, turn: g.turn, pack: g.pack.length };
}
const arg = process.argv[2] ?? "evidence-seed";
if (arg === "sweep") { let won = 0; for (let i = 0; i < 30; i++) if (bot("seed-" + i).won) won++;
  console.log("bot sweep 30 seeds: won=" + won + " lost=" + (30 - won)); }
else { const g = build(arg);
  for (const move of (process.argv[3] ?? "")) step(g, move === "d" ? 1 : move === "a" ? -1 : 0, move === "s" ? 1 : move === "w" ? -1 : 0);
  console.log(render(g)); console.log("bot " + JSON.stringify(bot(arg))); }
export { build, step, render, bot };
