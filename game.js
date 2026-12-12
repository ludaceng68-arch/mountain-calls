/* Browser shell for When the Mountain Calls. All rules live in engine.js. */
(function () {
  'use strict';
  const E = window.MountainEngine;
  const $ = (id) => document.getElementById(id);
  let game = null;
  let pending = null; // 'throw' | 'shove' awaiting a direction

  function seedFromUrl() {
    const m = /[?&]seed=([^&]+)/.exec(location.search);
    if (m) return decodeURIComponent(m[1]);
    const d = new Date();
    return 'daily-' + d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate();
  }
  function start(seed) {
    game = E.createGame(seed);
    pending = null;
    $('seed').value = game.seed;
    draw();
  }
  function bar(v, max, cls) {
    const n = Math.max(0, Math.round(14 * v / max));
    return '<span class="' + cls + '">' + '█'.repeat(n) + '</span>' +
           '<span class="dim">' + '░'.repeat(14 - n) + '</span>';
  }
  function draw() {
    const rows = E.render(game);
    $('map').innerHTML = rows.map((row) =>
      row.map((c) => '<span class="' + c.cls + '">' +
        (c.ch === ' ' ? '&nbsp;' : c.ch) + '</span>').join('')).join('\n');
    const p = game.player, r = E.region(game);
    const questName = { relic: 'Recover the Sun Relic', curse: 'Break the curse',
                        beast: 'Drive out the Beast' }[game.quest];
    $('status').innerHTML =
      '<b>' + r.name + '</b> · region ' + (game.region + 1) + '/9 · turn ' + game.turn + '<br>' +
      'HP ' + bar(p.hp, p.maxHp, 'hp') + ' ' + Math.max(0, p.hp) + '/' + p.maxHp + '<br>' +
      'ST ' + bar(p.stamina, p.maxStamina, 'st') + ' ' + p.stamina + '/' + p.maxStamina + '<br>' +
      'Quest: ' + questName + (game.phase === 'return' ? ' — <b>now get home</b> (region 1)' : '') + '<br>' +
      'Rations %: ' + p.rations + ' · Stones o: ' + p.stones + ' · Kills: ' + game.kills + '<br>' +
      'Gear: ' + ([...p.gear].map((g) => E.GEAR[g].glyph + ' ' + E.GEAR[g].name).join(', ') || 'none yet');
    // 3x3 pass minimap
    let mini = '';
    for (let i = 0; i < 9; i++) {
      mini += (i === game.region ? '[@]' : i === 8 ? '[*]' : i === 0 ? '[⌂]' : '[·]');
      if (i % 3 === 2) mini += '\n';
    }
    $('mini').textContent = mini;
    $('log').innerHTML = game.log.slice(-9).map((m) =>
      '<div>' + m.replace(/</g, '&lt;') + '</div>').join('');
    $('banner').textContent =
      game.phase === 'won' ? '🏔 You made it home. Press N for a new pass.' :
      game.phase === 'dead' ? '💀 Death ends the run. Press N to try another seed.' :
      pending ? 'Choose a direction to ' + pending + ' (Esc cancels)' : '';
  }
  const KEYMAP = {
    ArrowUp: 'N', ArrowDown: 'S', ArrowLeft: 'W', ArrowRight: 'E',
    w: 'N', s: 'S', a: 'W', d: 'E', k: 'N', j: 'S', h: 'W', l: 'E',
    y: 'NW', u: 'NE', b: 'SW', n: 'SE', q: 'NW', e: 'NE', z: 'SW', c: 'SE',
  };
  document.addEventListener('keydown', (ev) => {
    if (ev.target.tagName === 'INPUT') return;
    const key = ev.key.length === 1 ? ev.key.toLowerCase() : ev.key;
    if (ev.key === 'N' || (key === 'n' && (game.phase === 'won' || game.phase === 'dead'))) {
      start('pass-' + Math.floor(Math.random() * 1e9));
      return;
    }
    if (key === 'Escape') { pending = null; draw(); return; }
    const dir = KEYMAP[key] || KEYMAP[ev.key];
    if (pending && dir) {
      E.act(game, { type: pending, dir });
      pending = null;
    } else if (dir) {
      E.act(game, { type: 'move', dir });
    } else if (key === '.' || key === ' ') {
      E.act(game, { type: 'wait' });
    } else if (key === 't') { pending = 'throw'; }
    else if (key === 'f') { pending = 'shove'; }
    else if (key === 'r') { E.act(game, { type: 'ration' }); }
    else return;
    ev.preventDefault();
    draw();
  });
  $('new').addEventListener('click', () => start($('seed').value || seedFromUrl()));
  $('random').addEventListener('click', () =>
    start('pass-' + Math.floor(Math.random() * 1e9)));
  start(seedFromUrl());
})();
