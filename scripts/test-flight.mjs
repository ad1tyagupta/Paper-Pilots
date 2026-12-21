// Run after npm run offline with Chrome installed. The browser never uses a real save.
import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';

const browser = await chromium.launch({ channel: 'chrome' });
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  await page.context().setOffline(true);
  await page.goto(new URL('../Paper-Pilots-Offline.html?pptest', import.meta.url).href);
  await page.locator('#boot').waitFor({ state: 'detached' });
  // Existing owners get signature prints without changing their current paint.
  await page.evaluate(() => {
    const {save} = window.__pp;
    save.data.unlocked = ['dart','glider','stealth','heavy'];
    save.data.scrap = 15000;
    save.write();
  });
  await page.reload();
  await page.locator('#boot').waitFor({state:'detached'});
  await page.evaluate(() => {
    const {save} = window.__pp;
    const data = save.data;
    for (const id of data.unlocked) {
      if (!data.ownedSkins.includes(id) || data.equipped[id] !== 'plain') throw Error('skin migration');
    }
    for (const id of ['swift','manta','comet','falcon']) {
      if (!save.buyPlane(id)) throw Error('unlock '+id);
      save.equipSkin('stealth');
      if (data.equipped[id] !== id) throw Error('exclusive skin '+id);
    }
    data.selected = 'dart';
    save.write();
  });
  await page.locator('.hangar .go').click();
  await page.evaluate(() => {
    const { game, debug } = window.__pp;
    game.paused = true;
    window.step = (frames = 1) => {
      for (let i = 0; i < frames; i++) game.update(1 / 60);
    };
    game.input.centerSteering();
    debug.skipToWave(4);
    window.step(160);
    game.enemies.clear();
    game.waves.spawnTimer = 200;
    const p = game.player;
    p.invuln = 0;
    p.takeDamage(20);
    for (let i = 0; i < 12; i++) {
      debug.teleport(0, 10, 0);
      window.step(60);
    }
  });
  await page.keyboard.press('a');
  await page.keyboard.press('a');
  assert.deepEqual(await page.evaluate(() => {
    window.step();
    const g = window.__pp.game;
    return [g.charge, g.player.dodgeLeft];
  }), [12, 0]);
  await page.keyboard.press('e');
  assert.deepEqual(await page.evaluate(() => {
    const g = window.__pp.game, p = g.player;
    const before = g.score;
    for (const kind of ['rocket', 'enemy']) g.weapons.fire(kind, p.pos, p.fwd, 18, 50);
    window.step();
    return [g.charge, p.integrity, g.score - before];
  }), [0, 80, 150]);
  await page.evaluate(() => {
    const { game: g, debug } = window.__pp;
    const check = (ok, label) => { if (!ok) throw new Error(label); };
    window.step(122);
    check(g.player.dodgeLeft === 0, 'dodge ends');
    g.player.takeDamage(60);
    check(g.player.lastStand, 'Last Stand');
    const start = g.scrapKills;
    for (let n = 1; n <= 8; n++) {
      const rival = g.enemies.spawn('dart', g.player.pos.clone().addScaledVector(g.player.fwd, 8), 1, n === 1);
      g.killEnemy(rival, true);
      check(g.multiplier === (n >= 8 ? 5 : n >= 5 ? 3 : n >= 3 ? 2 : 1), 'combo ' + n);
    }
    check(g.scrapKills === start + 8 * 10 + 75, 'base scrap plus one golden bonus');
    // The triple pauses the simulation without consuming any other shots.
    const shot = g.weapons.fire('rocket', g.player.pos.clone().addScaledVector(g.player.fwd, 6), g.player.fwd, 3, 50);
    window.step();
    check(g.shot === 'triple', 'triple kill');
    const fixed = shot.pos.clone();
    window.step(86);
    check(g.shot === 'triple' && shot.active && shot.pos.equals(fixed), 'triple pauses missiles');
    window.step(8);
    check(!g.shot && g.player.integrity === 20, 'triple returns in under two seconds without healing '+g.shot+' hp '+g.player.integrity);
    g.weapons.clear();
    g.player.takeDamage(1);
    check(g.combo === 0 && g.charge === 0, 'damage resets charge and combo');
    g.waves.queue.length = 0;
    g.killEnemy(g.enemies.spawn('dart', g.player.pos), true);
    check(g.cinema.kind === 'finish', 'final hit');
    window.step(80);
    check(g.shot === 'wave', 'wave victory');
    window.step(101);
    check(!g.shot && g.player.integrity === 100, 'wave repair in under two seconds');
    debug.skipToWave(3);
    window.step(160);
    g.enemies.clear();
    g.waves.queue.length = 0;
    g.player.invuln = 0;
    g.player.takeDamage(22);
    for (let i=0;i<3;i++) g.enemies.spawn('dart',g.player.pos.clone().addScaledVector(g.player.fwd, 6));
    debug.killAll();
    window.step(2);
    check(g.shot === 'triple', 'one celebration for a triple on wave end');
    g.input.skipPressed = true;
    window.step(3);
    check(!g.shot && g.player.integrity === 100, 'skipping the combined shot still heals');

    debug.skipToWave(5);
    window.step(160);
    check(g.cinema.kind === 'arrival', 'boss entrance');
  });
  await page.keyboard.press('Enter');
  await page.evaluate(() => {
    const g = window.__pp.game, b = g.boss;
    window.step(2);
    if (g.cinema.kind) throw new Error('skip entrance');
    const p = g.player;
    if (Math.abs(b.vel.length() - 5.18) > 0.01) throw Error('carrier speed');
    const checkRockets = (count, speed) => {
      const rockets = g.weapons.shots.rocket.filter(s => s.active);
      if (rockets.length !== count || rockets.some(s => Math.abs(s.vel.length() - speed) > 0.01))
        throw Error('rocket speed ' + speed);
      g.weapons.clear();
    };
    b.fireBarrage(p, g.weapons, false);
    checkRockets(8, 70);
    b.fireBarrage(p, g.weapons, true);
    checkRockets(8, 75);
    b.volley = 1;
    b.volleyTimer = 0;
    window.step();
    checkRockets(4, 55);
    p.invuln = 0;
    const start = p.pos.clone();
    const rival = g.enemies.spawn('dart', start.clone(), 4);
    window.step();
    if (rival.alive || p.integrity !== p.maxIntegrity / 2) throw Error('plane collision');
    p.heal(p.maxIntegrity);
    for (let i = 0; i < 3; i++) {
      p.pos.copy(b.pos);
      window.step();
      if (p.integrity !== p.maxIntegrity / 2) throw Error('carrier contact ' + i);
    }
    p.pos.copy(start);
    p.heal(p.maxIntegrity);
    for (let i = 0; i < 3; i++) g.weapons.fire('rocket', p.pos, p.fwd, 55, 50);
    window.step();
    if (p.integrity !== 50) throw Error('one hit per missile cluster');
    p.heal(p.maxIntegrity);
    p.pos.set(0, 10, 0);
    const advanceBoss = frames => {
      for (let n = 0; n < frames; n++) {
        b.update(1/60, p, g.weapons, g.enemies, g.fx, { telegraph() {}, fired() {} });
        if (g.enemies.aliveCount > 1) throw Error('escort overlap');
      }
    };
    const pod = index => b.damage({ part: 'pod', index }, 50, g.fx, g.podDestroyed);
    b.attackTimer = 0;
    b.attackIdx = 1;
    advanceBoss(75);
    if (!b.warning.includes('MISSILE LOCK')) throw Error('missile warning');
    advanceBoss(25);
    checkRockets(4, 55);
    pod(0);
    advanceBoss(1);
    if (g.enemies.aliveCount !== 1) throw Error('first escort');
    pod(1);
    advanceBoss(1);
    if (b.vel.length() < 6 || b.hp !== 260) throw Error('rage');
    pod(2);
    const beforeChase = b.pos.distanceTo(p.pos);
    advanceBoss(610);
    if (b.pos.distanceTo(p.pos) >= beforeChase / 2) throw Error('carrier pursuit');
    // Move out of the escort spawn exclusion zone after the carrier closes in.
    p.pos.set(-40, 10, -18);
    g.enemies.clear();
    advanceBoss(1);
    if (g.enemies.aliveCount !== 1) throw Error('second escort');
    g.enemies.clear();
    advanceBoss(620);
    p.pos.set(10, 10, 0);
    if (g.enemies.aliveCount) throw Error('extra escort');
    pod(3);
    g.weapons.clear();
    advanceBoss(110);
    if (!b.warning.includes('RAM') || b.hp !== 130) throw Error('ram warning');
    p.pos.set(25, 10, 25);
    advanceBoss(110);
    if (b.vel.length() < 22) throw Error('charge');
    const heading = b.fwd.clone();
    advanceBoss(20);
    if (!heading.equals(b.fwd)) throw Error('steering during charge');
    advanceBoss(80);
    if (b.warning || g.enemies.aliveCount) throw Error('recovery');
    const engine = b.engines[0].pos;
    const hit = b.hitTest(engine, engine);
    if (hit?.part !== 'engine') throw Error('weak point');
    b.damage(hit, 5, g.fx, g.podDestroyed);
    if (b.hp !== 120) throw Error('engine bonus');
    b.damage({ part: 'body' }, 120, g.fx, g.podDestroyed);
    window.step(2);
    if (g.cinema.kind !== 'crash') throw new Error('boss destruction');
    window.step(335);
    if (!g.cinema.flyby.root.visible || !g.player.model.root.visible || g.office.group.visible) throw Error('victory formation');
  });
  await page.keyboard.press('Enter');
  assert.deepEqual(await page.evaluate(() => {
    window.step(5);
    const g = window.__pp.game;
    return [g.victory, g.bossKills, g.cinema.kind];
  }), [true, 1, null]);
  assert.deepEqual(errors, []);
  console.log('Offline flight, rewards, cutscenes and boss checks passed.');
} finally {
  await browser.close();
}
