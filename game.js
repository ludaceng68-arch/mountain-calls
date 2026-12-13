/* Browser shell for When the Mountain Calls. All rules live in engine.js.
 *
 * This file only translates key presses into engine actions and paints
 * the state the engine returns. Anything interpolated into innerHTML is
 * escaped first: log lines and region names are engine-controlled today,
 * but the seed box is user input and must never become markup.
 */
(function () {
  'use strict';
  const E = window.MountainEngine;
  const $ = (id) => document.getElementById(id);
  // Cache the paint targets once; draw() runs on every key press.
  const els = {
    map: $('map'), status: $('status'), mini: $('mini'),
    log: $('log'), banner: $('banner'), seed: $('seed'),
    newBtn: $('new'), randomBtn: $('random'),
  };
  if (!E || !els.map || !els.status) return;   // engine failed to load: stay inert

  let game = null;
  let pending = null; // 'throw' | 'shove' awaiting a direction

  const escapeHtml = (s) => String(s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

  function seedFromUrl() {
    const m = /[?&]seed=([^&]+)/.exec(location.search);
    if (m) {
      try { return decodeURIComponent(m[1]).slice(0, 64); }
      catch (_) { /* malformed %-escape in the URL: fall through to daily */ }
    }
    const d = new Date();
    return 'daily-' + d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate();
  }
  function randomSeed() {
    return 'pass-' + Math.floor(Math.random() * 1e9);
  }
  function start(seed) {
    // Trim and cap the seed so a pasted essay cannot bloat the share URL
    // or the status line; empty means "today's pass".
    const clean = String(seed == null ? '' : seed).trim().slice(0, 64);
    game = E.createGame(clean || seedFromUrl());
    pending = null;
    els.seed.value = game.seed;
    draw();
  }
  function bar(v, max, cls) {
    const width = 14;
    const filled = max > 0
      ? Math.max(0, Math.min(width, Math.round(width * v / max)))
      : 0;
    return '<span class="' + cls + '">' + '█'.repeat(filled) + '</span>' +
           '<span class="dim">' + '░'.repeat(width - filled) + '</span>';
  }
  function draw() {
    if (!game) return;
    const rows = E.render(game);
    els.map.innerHTML = rows.map((row) =>
      row.map((c) => '<span class="' + c.cls + '">' +
        (c.ch === ' ' ? '&nbsp;' : escapeHtml(c.ch)) + '</span>').join('')).join('\n');
    const p = game.player, r = E.region(game);
    const questName = { relic: 'Recover the Sun Relic', curse: 'Break the curse',
                        beast: 'Drive out the Beast' }[game.quest] || 'Cross the pass';
    const gear = [...p.gear]
      .map((g) => E.GEAR[g] ? E.GEAR[g].glyph + ' ' + E.GEAR[g].name : g)
      .join(', ') || 'none yet';
    els.status.innerHTML =
      '<b>' + escapeHtml(r.name) + '</b> · region ' + (game.region + 1) + '/9 · turn ' + game.turn + '<br>' +
      'HP ' + bar(p.hp, p.maxHp, 'hp') + ' ' + Math.max(0, p.hp) + '/' + p.maxHp + '<br>' +
      'ST ' + bar(p.stamina, p.maxStamina, 'st') + ' ' + p.stamina + '/' + p.maxStamina + '<br>' +
      'Quest: ' + escapeHtml(questName) +
        (game.phase === 'return' ? ' — <b>now get home</b> (region 1)' : '') + '<br>' +
      'Rations %: ' + p.rations + ' · Stones o: ' + p.stones + ' · Kills: ' + game.kills + '<br>' +
      'Gear: ' + escapeHtml(gear);
    // 3x3 pass minimap
    let mini = '';
    for (let i = 0; i < 9; i++) {
      mini += (i === game.region ? '[@]' : i === 8 ? '[*]' : i === 0 ? '[⌂]' : '[·]');
      if (i % 3 === 2) mini += '\n';
    }
    els.mini.textContent = mini;
    els.log.innerHTML = game.log.slice(-9).map((m) =>
      '<div>' + escapeHtml(m) + '</div>').join('');
    els.banner.textContent =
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
    if (!game || ev.metaKey || ev.ctrlKey || ev.altKey) return;
    if (ev.target && (ev.target.tagName === 'INPUT' || ev.target.tagName === 'TEXTAREA')) return;
    const key = ev.key.length === 1 ? ev.key.toLowerCase() : ev.key;
    // Shift+N starts a new pass; plain n is the south-east diagonal, and
    // after a win/death plain n also restarts (nothing left to move).
    if (ev.key === 'N' || (key === 'n' && E.isOver(game))) {
      start(randomSeed());
      return;
    }
    if (key === 'Escape') { pending = null; draw(); return; }
    const dir = KEYMAP[key] || KEYMAP[ev.key];
    if (pending && dir) {
      E.act(game, { type: pending, dir });
      pending = null;
    } else if (pending) {
      // A non-direction key cancels the pending throw/shove instead of
      // silently swallowing the player's next move.
      pending = null;
      return;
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
  els.newBtn.addEventListener('click', () => start(els.seed.value));
  els.randomBtn.addEventListener('click', () => start(randomSeed()));
  // Enter in the seed box starts that seed, like clicking New.
  els.seed.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter') start(els.seed.value);
  });
  start(seedFromUrl());
})();
