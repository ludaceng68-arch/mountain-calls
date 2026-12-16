// When the Mountain Calls — nine-region ASCII roguelike, one file, no deps.
// Plain-JS TypeScript entry: runs in the browser via index.html and in Node
// for the headless self-test (`node main.ts` on type-stripping Node, or copy
// to .cjs). Deterministic: one seeded RNG drives generation and combat.
'use strict';
const RW = 34, RH = 20, W = RW * 3, H = RH * 3;
const NAMES = ['Trailhead Pines','Goat Meadow','Wind Shelf','Frozen Tarn','The Narrows','Rookery Crags','Lantern Hollow','Scree Slope','Summit Shrine'];
const QUESTS = ['relic','curse','beast'];
const GEAR = { crampons:['c','crampons','ice no longer bites'], rope:['r','climbing rope','cross chasms v'], lantern:['l','storm lantern','see in the dark; wraiths keep back'], ward:['w','ward charm','breaks the curse'], spear:['/','ash spear','+2 damage'], cloak:['k','wool cloak','storm chill cannot hurt you'] };
const FOES = { wolf:['w',5,2,'wolf'], goat:['g',7,3,'crag goat'], wraith:['W',6,3,'pass wraith'], beast:['B',22,4,'the Beast'] };
const DIRS = { N:[0,-1], S:[0,1], E:[1,0], W:[-1,0], NE:[1,-1], NW:[-1,-1], SE:[1,1], SW:[-1,1] };
const clamp = (v,a,b) => Math.max(a, Math.min(b, v));
const key = (x,y) => y * W + x;
function hashSeed(s){ let h = 2166136261 >>> 0; s = String(s); for (let i=0;i<s.length;i++){ h ^= s.charCodeAt(i); h = Math.imul(h,16777619); } return h >>> 0; }
function makeRng(seed){ let a = hashSeed(seed); const next = () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a>>>15),1|a); t = (t + Math.imul(t ^ (t>>>7),61|t)) ^ t; return ((t ^ (t>>>14)) >>> 0) / 4294967296; };
  return { next, int:n => Math.floor(next()*n), range:(a,b) => a + Math.floor(next()*(b-a+1)), chance:p => next() < p,
    pick:arr => arr[Math.floor(next()*arr.length)], shuffle:arr => { for (let i=arr.length-1;i>0;i--){ const j = Math.floor(next()*(i+1)); [arr[i],arr[j]] = [arr[j],arr[i]]; } return arr; } }; }
function carve(g,x,y){ if (x>0 && y>0 && x<W-1 && y<H-1) g.tiles[y][x] = '.'; }
function corridor(g,x0,y0,x1,y1,rng){ let x=x0, y=y0; const horiz = rng.chance(.5);
  const sx = () => { while (x!==x1){ carve(g,x,y); x += Math.sign(x1-x); } };
  const sy = () => { while (y!==y1){ carve(g,x,y); y += Math.sign(y1-y); } };
  if (horiz){ sx(); sy(); } else { sy(); sx(); } carve(g,x,y); }
function generate(g,rng){
  g.tiles = Array.from({length:H}, () => new Array(W).fill('#')); g.centers = [];
  for (let s=0;s<9;s++){ const ox=(s%3)*RW, oy=((s/3)|0)*RH, rooms=[];
    for (let t=0;t<30 && rooms.length<6;t++){ const w=rng.range(5,10), h=rng.range(3,6), x=ox+rng.range(1,RW-w-1), y=oy+rng.range(1,RH-h-1);
      if (rooms.some(o => x<o.x+o.w+1 && x+w+1>o.x && y<o.y+o.h+1 && y+h+1>o.y)) continue;
      rooms.push({x,y,w,h,cx:x+(w>>1),cy:y+(h>>1)});
      for (let j=y;j<y+h;j++) for (let i=x;i<x+w;i++) carve(g,i,j); }
    if (!rooms.length){ rooms.push({cx:ox+8,cy:oy+6}); for (let j=oy+4;j<oy+9;j++) for (let i=ox+4;i<ox+12;i++) carve(g,i,j); }
    for (let i=1;i<rooms.length;i++) corridor(g,rooms[i-1].cx,rooms[i-1].cy,rooms[i].cx,rooms[i].cy,rng);
    g.centers.push({x:rooms[0].cx,y:rooms[0].cy});
    // sector borders stay rock except carved passes between neighbours
    for (let y=oy;y<oy+RH;y++) for (let x=ox;x<ox+RW;x++)
      if (x===ox||y===oy||x===ox+RW-1||y===oy+RH-1) g.tiles[y][x] = '#';
    for (let y=oy+1;y<oy+RH-1;y++) for (let x=ox+1;x<ox+RW-1;x++){ if (g.tiles[y][x]!=='.') continue;
      if ((s===3||s===7) && rng.chance(.3)) g.tiles[y][x]='~';
      else if (s===4 && rng.chance(.14)) g.tiles[y][x]='v';
      else if (rng.chance(.05)) g.tiles[y][x]=','; else if (rng.chance(.02)) g.tiles[y][x]='^'; } }
  // passes: one door per shared border, corridors to both centres (solvable)
  for (let s=0;s<9;s++){ const c=g.centers[s];
    if (s%3<2){ const bx=(s%3+1)*RW, by=((s/3)|0)*RH+rng.range(3,RH-4);
      corridor(g,c.x,c.y,bx-1,by,rng); corridor(g,g.centers[s+1].x,g.centers[s+1].y,bx+1,by,rng);
      g.tiles[by][bx-1]=g.tiles[by][bx]=g.tiles[by][bx+1]='+'; }
    if (s<6){ const by=(((s/3)|0)+1)*RH, bx=(s%3)*RW+rng.range(4,RW-5);
      corridor(g,c.x,c.y,bx,by-1,rng); corridor(g,g.centers[s+3].x,g.centers[s+3].y,bx,by+1,rng);
      g.tiles[by-1][bx]=g.tiles[by][bx]=g.tiles[by+1][bx]='+'; } }
}
function floors(g,s){ const ox=(s%3)*RW, oy=((s/3)|0)*RH, out=[];
  for (let y=oy+1;y<oy+RH-1;y++) for (let x=ox+1;x<ox+RW-1;x++)
    if (g.tiles[y][x]==='.'||g.tiles[y][x]===',') out.push({x,y}); return out; }
function foe(kind,x,y){ const f=FOES[kind]; return {kind,x,y,glyph:f[0],hp:f[1],maxHp:f[1],dmg:f[2],name:f[3],telegraph:null,distract:null}; }
function say(g,m){ g.log.push(m); if (g.log.length>60) g.log.shift(); }
function createGame(seed){ if (seed==null) throw new TypeError('seed required');
  const rng=makeRng(seed), g={seed:String(seed),quest:QUESTS[rng.int(3)],rng,turn:0,phase:'out',log:[],items:[],enemies:[],explored:new Set(),kills:0,clueSeen:false};
  generate(g,rng);
  // gear before the hazard it opens: crampons<ice, rope<chasm, lantern<dark
  [[1,'crampons'],[2,'rope'],[4,'lantern'],[5,'ward'],[6,'spear'],[7,'cloak']].forEach(([s,gear])=>{
    const spots=rng.shuffle(floors(g,s)); if (spots[0]) g.items.push({x:spots[0].x,y:spots[0].y,gear}); });
  for (let s=0;s<9;s++){ const spots=rng.shuffle(floors(g,s));
    if (spots[1]) g.items.push({x:spots[1].x,y:spots[1].y,ration:true});
    if (spots[2]) g.items.push({x:spots[2].x,y:spots[2].y,stones:rng.range(2,4)}); }
  const clue=rng.shuffle(floors(g,1))[3]||g.centers[1]; g.items.push({x:clue.x,y:clue.y,clue:true});
  g.shrine={...g.centers[8]};
  if (g.quest==='beast') g.enemies.push(foe('beast',g.shrine.x,g.shrine.y));
  else g.tiles[g.shrine.y][g.shrine.x]='*';
  for (let s=1;s<9;s++){ const spots=rng.shuffle(floors(g,s).filter(p=>Math.abs(p.x-g.centers[s].x)+Math.abs(p.y-g.centers[s].y)>4));
    const n=s===8?1:rng.range(1,s>5?3:2);
    for (let k=0;k<n&&k<spots.length;k++) g.enemies.push(foe(s===6?'wraith':rng.pick(s>4?['wolf','goat','wraith']:['wolf','goat']),spots[k].x,spots[k].y)); }
  g.player={x:g.centers[0].x,y:g.centers[0].y,hp:24,maxHp:24,stamina:6,maxStamina:6,gear:new Set(),rations:2,stones:3,chill:0};
  say(g,{relic:'Recover the Sun Relic (*) from the Summit Shrine and bring it home.',
    curse:'Break the curse (*) at the Summit Shrine (a ward charm helps) and return.',
    beast:'Drive out the Beast (B) from the Summit Shrine and return alive.'}[g.quest]);
  say(g,'Cross the nine regions south-east to the Summit Shrine.'); return g; }
const sectorOf = (x,y) => clamp((y/RH)|0,0,2)*3 + clamp((x/RW)|0,0,2);
const tileAt = (g,x,y) => (x<0||y<0||x>=W||y>=H) ? '#' : g.tiles[y][x];
const enemyAt = (g,x,y) => g.enemies.find(e=>e.hp>0&&e.x===x&&e.y===y);
const isOver = g => !!g && (g.phase==='won'||g.phase==='dead');
function passable(g,x,y,forEnemy){ const t=tileAt(g,x,y); if (t==='#') return false;
  if (t==='v') return forEnemy ? false : g.player.gear.has('rope'); return true; }
function pathStep(g,sx,sy,tx,ty,forEnemy){ if (sx===tx&&sy===ty) return null;
  const prev=new Map([[key(sx,sy),null]]), q=[[sx,sy]];
  for (let head=0;head<q.length;head++){ const [x,y]=q[head];
    for (const [dx,dy] of Object.values(DIRS)){ const nx=x+dx, ny=y+dy, k=key(nx,ny);
      if (prev.has(k)) continue; const target=nx===tx&&ny===ty;
      if (!target && (!passable(g,nx,ny,forEnemy)||enemyAt(g,nx,ny))) continue;
      prev.set(k,[x,y]);
      if (target){ let cur=[nx,ny], before=prev.get(k);
        while (before && !(before[0]===sx&&before[1]===sy)){ cur=before; before=prev.get(key(cur[0],cur[1])); }
        return cur; }
      q.push([nx,ny]); } }
  return null; }
function hurt(g,dmg,msg){ g.player.hp-=dmg; if (msg) say(g,msg);
  if (g.player.hp<=0 && g.phase!=='dead'){ g.phase='dead'; say(g,'Death ends the run. The mountain keeps you.'); } }
function completeQuest(g,msg){ g.phase='return'; say(g,msg);
  for (let y=1;y<H-1;y++) for (let x=1;x<W-1;x++){
    if (g.tiles[y][x]==='.'&&g.rng.chance(.1)) g.tiles[y][x]='~';
    else if (g.tiles[y][x]===','&&g.rng.chance(.4)) g.tiles[y][x]='^'; }
  for (let s=1;s<8;s++){ const spots=g.rng.shuffle(floors(g,s));
    if (spots[0]) g.enemies.push(foe(g.rng.pick(['wolf','wolf','goat']),spots[0].x,spots[0].y)); }
  say(g,'A storm rolls over the pass. Ice spreads, wolves move in — get home.'); }
function damage(g,e,dmg){ e.hp-=dmg; if (e.hp>0) return; g.kills++;
  if (e.kind==='beast'&&g.quest==='beast'&&g.phase==='out')
    completeQuest(g,'The Beast crashes down the scree. Now get home.'); }
function onEnter(g){ const p=g.player, t=tileAt(g,p.x,p.y);
  if (t==='~'&&!p.gear.has('crampons')) hurt(g,1,'The ice bites. (crampons would help)');
  if (t==='*'){ if (g.quest==='relic'){ g.tiles[p.y][p.x]='.';
      completeQuest(g,'You lift the Sun Relic. Behind you, the pass begins to change…'); }
    else if (g.quest==='curse'&&p.gear.has('ward')){ g.tiles[p.y][p.x]='.';
      completeQuest(g,'Your ward charm flares — the curse breaks like ice. Get home.'); }
    else if (g.quest==='curse'){ hurt(g,4,'The curse lashes out! You need a ward charm.');
      p.x=g.centers[8].x; p.y=g.centers[8].y; } }
  for (let i=g.items.length-1;i>=0;i--){ const it=g.items[i]; if (it.x!==p.x||it.y!==p.y) continue;
    if (it.gear){ p.gear.add(it.gear); say(g,'Picked up '+GEAR[it.gear][1]+' — '+GEAR[it.gear][2]+'.'); g.items.splice(i,1); }
    else if (it.ration){ p.rations++; say(g,'Picked up a ration. (R to eat)'); g.items.splice(i,1); }
    else if (it.stones){ p.stones+=it.stones; say(g,'Picked up '+it.stones+' stones. (T + direction)'); g.items.splice(i,1); }
    else if (it.clue&&!g.clueSeen){ g.clueSeen=true;
      say(g,'A cairn. The top stone points true: the Shrine lies south-east. Trust it.'); } }
  if (g.phase==='return'&&sectorOf(p.x,p.y)===0){ g.phase='won';
    say(g,'Home. Quest complete in '+g.turn+' turns, '+g.kills+' beasts felled.'); } }
function enemyTurn(g){ const p=g.player;
  for (const e of g.enemies){ if (e.hp<=0||g.phase==='dead') continue;
    const dist=Math.max(Math.abs(e.x-p.x),Math.abs(e.y-p.y));
    if (dist>12) continue; // only the player's neighbourhood is awake
    if (e.kind==='wraith'&&(p.gear.has('ward')||(p.gear.has('lantern')&&dist<=3))){
      const step=pathStep(g,e.x,e.y,clamp(e.x+Math.sign(e.x-p.x)*4,1,W-2),clamp(e.y+Math.sign(e.y-p.y)*4,1,H-2),true);
      if (step&&!enemyAt(g,step[0],step[1])){ e.x=step[0]; e.y=step[1]; } continue; }
    if (e.distract&&e.distract.turns>0){ e.distract.turns--;
      const step=pathStep(g,e.x,e.y,e.distract.x,e.distract.y,true);
      if (step&&!(step[0]===p.x&&step[1]===p.y)){ e.x=step[0]; e.y=step[1]; } continue; }
    if (dist>9) continue;
    if (e.kind==='goat'&&e.telegraph){ const [dx,dy]=e.telegraph; e.telegraph=null;
      for (let i=0;i<3;i++){ const nx=e.x+dx, ny=e.y+dy;
        if (nx===p.x&&ny===p.y){ hurt(g,e.dmg+2,'The crag goat charges into you for '+(e.dmg+2)+'!'); break; }
        if (!passable(g,nx,ny,true)||enemyAt(g,nx,ny)) break; e.x=nx; e.y=ny; } continue; }
    if (e.kind==='goat'&&(e.x===p.x||e.y===p.y)&&dist>=2&&dist<=5){
      e.telegraph=[Math.sign(p.x-e.x),Math.sign(p.y-e.y)];
      say(g,'The crag goat paws the ground, lining up a charge — move!'); continue; }
    let tx=p.x, ty=p.y;
    if (e.kind==='wolf'&&e.hp<=2&&dist<=3){ tx=clamp(e.x+Math.sign(e.x-p.x)*5,1,W-2); ty=clamp(e.y+Math.sign(e.y-p.y)*5,1,H-2); }
    else if (e.kind==='wolf'&&dist===2){ tx=p.x+Math.sign(e.y-p.y); ty=p.y+Math.sign(e.x-p.x); }
    if (dist===1&&tx===p.x&&ty===p.y){ hurt(g,e.dmg,'The '+e.name+' hits you for '+e.dmg+'.'); continue; }
    const step=pathStep(g,e.x,e.y,tx,ty,true);
    if (step&&!(step[0]===p.x&&step[1]===p.y)&&!enemyAt(g,step[0],step[1])){ e.x=step[0]; e.y=step[1];
      if (e.kind==='beast'&&Math.max(Math.abs(e.x-p.x),Math.abs(e.y-p.y))===1)
        hurt(g,2,'The Beast swipes you as it closes in for 2.'); } }
  g.enemies=g.enemies.filter(e=>e.hp>0); }
function act(g,a){ if (!g||!g.player||isOver(g)||!a) return false;
  if (!['move','wait','throw','shove','ration'].includes(a.type)) return false;
  if (['move','throw','shove'].includes(a.type)&&!DIRS[a.dir]) return false;
  const p=g.player; let spent=false;
  if (a.type==='wait'){ p.stamina=Math.min(p.maxStamina,p.stamina+2); say(g,'You catch your breath. (+2 stamina)'); spent=true; }
  else if (a.type==='ration'){ if (p.rations<=0){ say(g,'No rations left.'); return false; }
    if (p.hp>=p.maxHp){ say(g,'You are already full.'); return false; }
    p.rations--; p.hp=Math.min(p.maxHp,p.hp+8); say(g,'You eat a ration. (+8 HP)'); spent=true; }
  else if (a.type==='throw'){ if (p.stones<=0){ say(g,'No stones left.'); return false; }
    const [dx,dy]=DIRS[a.dir]; let x=p.x, y=p.y;
    for (let i=0;i<6;i++){ if (tileAt(g,x+dx,y+dy)==='#') break; x+=dx; y+=dy; }
    p.stones--; g.enemies.forEach(e=>{ if (e.hp>0) e.distract={x,y,turns:4}; });
    say(g,'Clatter! Every beast turns toward the stone.'); spent=true; }
  else if (a.type==='shove'){ const [dx,dy]=DIRS[a.dir], e=enemyAt(g,p.x+dx,p.y+dy);
    if (!e){ say(g,'Nothing there to shove.'); return false; }
    if (p.stamina<2){ say(g,'Too winded to shove (need 2 stamina).'); return false; }
    p.stamina-=2; const nx=e.x+dx*2, ny=e.y+dy*2;
    if (tileAt(g,nx,ny)==='v'){ e.hp=0; g.kills++; say(g,'You shove the '+e.name+' into the chasm!'); }
    else if (passable(g,nx,ny,true)&&!enemyAt(g,nx,ny)){ e.x=nx; e.y=ny; e.telegraph=null;
      damage(g,e,2); say(g,'You shove the '+e.name+' back.'); }
    else { damage(g,e,3); say(g,'You slam the '+e.name+' into the rock.'); } spent=true; }
  else { const [dx,dy]=DIRS[a.dir], nx=p.x+dx, ny=p.y+dy, e=enemyAt(g,nx,ny);
    if (e){ const dmg=3+(p.gear.has('spear')?2:0)+g.rng.int(3); damage(g,e,dmg);
      say(g,'You strike the '+e.name+' for '+dmg+'.'+(e.hp<=0?' It falls.':' ('+e.hp+' HP left)')); spent=true; }
    else if (passable(g,nx,ny,false)){ const before=sectorOf(p.x,p.y); p.x=nx; p.y=ny; spent=true;
      const now=sectorOf(p.x,p.y);
      if (now!==before) say(g,'— '+NAMES[now]+' —'+(now===6&&!p.gear.has('lantern')?' Darkness. A lantern would help.':''));
      onEnter(g); }
    else if (tileAt(g,nx,ny)==='v'){ say(g,'A chasm. You need a climbing rope.'); return false; }
    else return false; }
  if (!spent) return false; g.turn++;
  if (!isOver(g)) enemyTurn(g);
  if (g.phase==='return'){ p.chill++;
    if (p.chill%14===0&&!p.gear.has('cloak')) hurt(g,1,'The storm chills you. (a wool cloak would help)'); }
  return true; }
function sight(g){ const s=sectorOf(g.player.x,g.player.y);
  if (s===6&&!g.player.gear.has('lantern')) return 3;
  return g.phase==='return' ? 6 : 9; }
function los(g,x0,y0,x1,y1){ let x=x0,y=y0; const dx=Math.abs(x1-x0), dy=Math.abs(y1-y0);
  const sx=Math.sign(x1-x0), sy=Math.sign(y1-y0); let err=dx-dy, guard=0;
  while ((x!==x1||y!==y1)&&guard++<64){ const e2=2*err;
    if (e2>-dy){ err-=dy; x+=sx; } if (e2<dx){ err+=dx; y+=sy; }
    if ((x!==x1||y!==y1)&&tileAt(g,x,y)==='#') return false; } return true; }
// render: current region as rows of {ch,cls}; explored memory dimmed
function render(g){ const p=g.player, s=sectorOf(p.x,p.y), ox=(s%3)*RW, oy=((s/3)|0)*RH, rad=sight(g);
  const items=new Map(g.items.map(i=>[key(i.x,i.y),i])), foes=new Map();
  g.enemies.forEach(e=>{ if (e.hp>0) foes.set(key(e.x,e.y),e); });
  const cls={'#':'wall','.':'floor',',':'floor','~':'ice','v':'chasm','+':'exit','^':'rock','*':'quest'};
  const rows=[];
  for (let y=oy;y<oy+RH;y++){ const row=[];
    for (let x=ox;x<ox+RW;x++){ const seen=Math.hypot(x-p.x,y-p.y)<=rad+.5&&los(g,p.x,p.y,x,y);
      if (seen) g.explored.add(key(x,y));
      let ch=' ', c='void';
      if (seen||g.explored.has(key(x,y))){ ch=tileAt(g,x,y); c=(cls[ch]||'floor')+(seen?'':' dim'); }
      if (seen){ const it=items.get(key(x,y)), e=foes.get(key(x,y));
        if (it){ ch=it.gear?GEAR[it.gear][0]:it.ration?'%':it.stones?'o':'!'; c=it.clue?'clue':'item'; }
        if (e){ ch=e.glyph; c=e.telegraph?'telegraph':'enemy'; }
        if (x===p.x&&y===p.y){ ch='@'; c='player'; } }
      row.push({ch,cls:c}); }
    rows.push(row); }
  return rows; }
const api={createGame,act,render,pathStep,passable,isOver,sectorOf,tileAt,GEAR,FOES,NAMES,RW,RH,DIRS};
if (typeof module==='object'&&module.exports) module.exports=api;
if (typeof window!=='undefined'){ window.MountainEngine=api; boot(); }
function boot(){ const $=id=>document.getElementById(id);
  const els={map:$('map'),status:$('status'),mini:$('mini'),log:$('log'),banner:$('banner'),seed:$('seed'),newBtn:$('new'),randomBtn:$('random')};
  if (!els.map||!els.status) return;
  const esc=s=>String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
  let game=null, pending=null;
  const seedFromUrl=()=>{ const m=/[?&]seed=([^&]+)/.exec(location.search);
    if (m){ try { return decodeURIComponent(m[1]).slice(0,64); } catch(_){} }
    const d=new Date(); return 'daily-'+d.getFullYear()+'-'+(d.getMonth()+1)+'-'+d.getDate(); };
  function start(seed){ const clean=String(seed==null?'':seed).trim().slice(0,64);
    game=createGame(clean||seedFromUrl()); pending=null; els.seed.value=game.seed; draw(); }
  const bar=(v,max,c)=>'<span class="'+c+'">'+'█'.repeat(clamp(Math.round(14*v/max),0,14))+'</span><span class="dim">'+'░'.repeat(14-clamp(Math.round(14*v/max),0,14))+'</span>';
  function draw(){ if (!game) return; const p=game.player, s=sectorOf(p.x,p.y);
    els.map.innerHTML=render(game).map(row=>row.map(c=>'<span class="'+c.cls+'">'+(c.ch===' '?'&nbsp;':esc(c.ch))+'</span>').join('')).join('\n');
    const quest={relic:'Recover the Sun Relic',curse:'Break the curse',beast:'Drive out the Beast'}[game.quest];
    const gear=[...p.gear].map(k=>GEAR[k][0]+' '+GEAR[k][1]).join(', ')||'none yet';
    els.status.innerHTML='<b>'+esc(NAMES[s])+'</b> · region '+(s+1)+'/9 · turn '+game.turn+'<br>HP '+bar(p.hp,p.maxHp,'hp')+' '+Math.max(0,p.hp)+'/'+p.maxHp+
      '<br>ST '+bar(p.stamina,p.maxStamina,'st')+' '+p.stamina+'/'+p.maxStamina+'<br>Quest: '+quest+(game.phase==='return'?' — <b>now get home</b> (region 1)':'')+
      '<br>Rations %: '+p.rations+' · Stones o: '+p.stones+' · Kills: '+game.kills+'<br>Gear: '+esc(gear);
    let mini=''; for (let i=0;i<9;i++){ mini+=(i===s?'[@]':i===8?'[*]':i===0?'[⌂]':'[·]'); if (i%3===2) mini+='\n'; }
    els.mini.textContent=mini;
    els.log.innerHTML=game.log.slice(-9).map(m=>'<div>'+esc(m)+'</div>').join('');
    els.banner.textContent=game.phase==='won'?'🏔 You made it home. Press N for a new pass.':
      game.phase==='dead'?'💀 Death ends the run. Press N to try another seed.':
      pending?'Choose a direction to '+pending+' (Esc cancels)':''; }
  const KEYMAP={ArrowUp:'N',ArrowDown:'S',ArrowLeft:'W',ArrowRight:'E',w:'N',s:'S',a:'W',d:'E',k:'N',j:'S',h:'W',l:'E',y:'NW',u:'NE',b:'SW',n:'SE',q:'NW',e:'NE',z:'SW',c:'SE'};
  document.addEventListener('keydown',ev=>{ if (!game||ev.metaKey||ev.ctrlKey||ev.altKey) return;
    if (ev.target&&(ev.target.tagName==='INPUT'||ev.target.tagName==='TEXTAREA')) return;
    const k=ev.key.length===1?ev.key.toLowerCase():ev.key;
    if (ev.key==='N'||(k==='n'&&isOver(game))){ start('pass-'+Math.floor(Math.random()*1e9)); return; }
    if (k==='Escape'){ pending=null; draw(); return; }
    const dir=KEYMAP[k]||KEYMAP[ev.key];
    if (pending&&dir){ act(game,{type:pending,dir}); pending=null; }
    else if (pending){ pending=null; return; }
    else if (dir) act(game,{type:'move',dir});
    else if (k==='.'||k===' ') act(game,{type:'wait'});
    else if (k==='t') pending='throw'; else if (k==='f') pending='shove';
    else if (k==='r') act(game,{type:'ration'}); else return;
    ev.preventDefault(); draw(); });
  els.newBtn.addEventListener('click',()=>start(els.seed.value));
  els.randomBtn.addEventListener('click',()=>start('pass-'+Math.floor(Math.random()*1e9)));
  els.seed.addEventListener('keydown',ev=>{ if (ev.key==='Enter') start(els.seed.value); });
  start(seedFromUrl()); }
// headless self-test + greedy bot sweep (Node only, never in the browser)
if (typeof require!=='undefined'&&typeof module!=='undefined'&&require.main===module){
  const assert=(c,m)=>{ if (!c) throw new Error('FAIL: '+m); };
  const a=createGame('evidence-seed'), b=createGame('evidence-seed');
  assert(JSON.stringify(a.tiles)===JSON.stringify(b.tiles),'deterministic generation');
  assert(a.centers.length===9&&render(a).length===RH&&render(a)[0].length===RW,'nine regions, 20x34 render');
  assert(act(a,{type:'bogus'})===false&&act(a,{type:'move',dir:'XX'})===false&&a.turn===0,'malformed actions rejected free');
  const gearSectors=a.items.filter(i=>i.gear).map(i=>sectorOf(i.x,i.y));
  assert(JSON.stringify(gearSectors)==='[1,2,4,5,6,7]','gear placed before its hazard');
  console.log('unit checks passed; quest='+a.quest+' seed='+a.seed);
  console.log(render(a).map(r=>r.map(c=>c.ch).join('')).join('\n'));
  // bot: fetch gear in order, settle quest, walk home; bump/shove/eat as needed
  function bot(seed){ const g=createGame(seed), route=[1,2,4,5,6,7,8];
    const goTo=(tx,ty,budget)=>{ for (let i=0;i<budget&&!isOver(g);i++){
        if (g.player.x===tx&&g.player.y===ty) return true;
        if (g.player.hp<=12&&g.player.rations>0){ act(g,{type:'ration'}); continue; }
        const adj=g.enemies.find(e=>e.hp>0&&Math.max(Math.abs(e.x-g.player.x),Math.abs(e.y-g.player.y))===1);
        if (adj){ const dir=Object.keys(DIRS).find(d=>g.player.x+DIRS[d][0]===adj.x&&g.player.y+DIRS[d][1]===adj.y);
          if (dir){ act(g,{type:'move',dir}); continue; } }
        const step=pathStep(g,g.player.x,g.player.y,tx,ty,false);
        if (!step){ const foe=g.enemies.filter(e=>e.hp>0)
            .sort((a,b)=>Math.abs(a.x-g.player.x)+Math.abs(a.y-g.player.y)-Math.abs(b.x-g.player.x)-Math.abs(b.y-g.player.y))[0];
          if (foe&&Math.max(Math.abs(foe.x-g.player.x),Math.abs(foe.y-g.player.y))<=6&&goTo(foe.x,foe.y,30)) continue;
          if (!act(g,{type:'wait'})) return false; continue; }
        const dir=Object.keys(DIRS).find(d=>g.player.x+DIRS[d][0]===step[0]&&g.player.y+DIRS[d][1]===step[1]);
        if (!dir||!act(g,{type:'move',dir})) { if (!act(g,{type:'wait'})) return false; } }
      return g.player.x===tx&&g.player.y===ty; };
    for (const s of route){ const it=g.items.find(i=>i.gear&&sectorOf(i.x,i.y)===s);
      if (it) goTo(it.x,it.y,600); if (isOver(g)) break; }
    if (!isOver(g)&&g.phase==='out'){ if (g.quest==='beast'){ for (let i=0;i<80&&g.phase==='out'&&!isOver(g);i++){
          const beast=g.enemies.find(e=>e.kind==='beast'&&e.hp>0); if (!beast) break;
          if (!goTo(beast.x,beast.y,40)) break; } }
      else goTo(g.shrine.x,g.shrine.y,600); }
    if (g.phase==='return') goTo(g.centers[0].x,g.centers[0].y,900);
    return g.phase; }
  let won=0,dead=0,stuck=0; const byQuest={};
  for (let i=0;i<30;i++){ const g=createGame('sweep-'+i), q=g.quest, r=bot('sweep-'+i);
    byQuest[q]=byQuest[q]||[0,0]; byQuest[q][1]++;
    if (r==='won'){ won++; byQuest[q][0]++; } else if (r==='dead') dead++; else stuck++; }
  console.log('bot sweep 30 seeds: won='+won+' dead='+dead+' stuck='+stuck+
    ' byQuest='+Object.entries(byQuest).map(([q,v])=>q+' '+v[0]+'/'+v[1]).join(' '));
  assert(won>=10,'a solid share of seeds beatable by greedy bot'); }
