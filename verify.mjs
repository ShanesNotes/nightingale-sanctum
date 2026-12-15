import { chromium } from 'playwright';
import { writeFileSync, readFileSync, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { strict as assert } from 'node:assert';
const args = ['--enable-gpu', '--use-gl=angle', '--use-angle=gl', '--ignore-gpu-blocklist'];
const b = await chromium.launch({ executablePath: '/usr/bin/chromium', args });
const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
p.setDefaultTimeout(6000);
const errors = [],
  warnings = [],
  screens = [],
  checks = [];
const report = { args, browser: b.version(), viewport: p.viewportSize(), errors, warnings, screens, checks };
p.on('console', (m) => {
  if (m.type() === 'error') errors.push(m.text());
  if (m.type() === 'warning') warnings.push(m.text());
});
p.on('pageerror', (e) => errors.push(e.message + ' ' + e.stack));
p.on('response', (r) => {
  if (!r.ok()) errors.push(r.url() + ' ' + r.status());
});
const run = (fn) => p.evaluate(fn),
  click = (s) => p.click(s),
  key = (k) => p.keyboard.press(k);
const close = async () => {
  await click('#close');
  await p.waitForSelector('#drawer', { state: 'hidden' });
};
const t = (s) => p.locator(s).innerText();
const wait = async () => {
  await run(() => document.fonts.ready);
  await p.waitForTimeout(165);
};
const shot = async (name, matrix = false) => {
  await p.mouse.move(2, 2);
  await p.evaluate(() => document.activeElement?.blur());
  await wait();
  const stats = await run(() => {
    const $ = (id) => document.getElementById(id),
      s = sanctum.state;
    const r = (id) => $(id).getBoundingClientRect();
    return {
      mode: s.mode,
      view: s.view,
      bone: s.bone,
      register: s.lang ? 'theoria' : 'rn',
      gl: sanctum.gl(),
      calls: sanctum.drawCalls(),
      tapeFits: r('tape').bottom < r('ledger').top,
      bayOverflow: $('bay').scrollHeight - $('bay').clientHeight,
      pageOverflow: document.documentElement.scrollWidth - window.innerWidth,
    };
  });
  assert.equal(stats.gl, 0);
  assert(stats.calls > 0);
  assert(stats.tapeFits, name + ' tape overflow');
  assert.equal(stats.pageOverflow, 0);
  if (matrix) assert(stats.bayOverflow <= 1, name + ' bay overflow ' + stats.bayOverflow);
  const path = 'screenshots/' + name + '.png';
  const buf = await p.screenshot({ path, fullPage: true });
  screens.push({ path, ...stats, sha256: createHash('sha256').update(buf).digest('hex') });
  console.log(name, stats.gl, stats.calls, stats.bayOverflow);
};
try {
  mkdirSync('screenshots', { recursive: true });
  mkdirSync('evidence', { recursive: true });
  await p.goto(`http://127.0.0.1:${process.env.PORT||8765}/`);
  await p.waitForFunction(() => !!window.sanctum, null, { timeout: 30000 });
  report.renderer = await run(() => sanctum.renderer);
  report.census = await run(() => {
    const { structure: d, tickets, clips, belief } = sanctum.state;
    return [
      d.systems.length,
      d.arrows.length,
      d.holds.length,
      d.kept.length,
      tickets.length,
      clips.wave.t.length,
      clips.chart.t.length,
      belief.cases.novel_03.cones.stand.length,
    ];
  });
  assert.deepEqual(report.census, [13, 38, 138, 1, 229, 60001, 601, 64]);
  checks.push('source census');
  const snapshot = async () =>
    run(() => {
      let { mode, action, plan, t, speed, clip, playing } = sanctum.state;
      return { mode, action, plan, t, speed, key: clip.key, playing };
    });
  for (const mode of process.argv.includes('--controls') ? ['arena'] : ['bed', 'forge', 'arena']) {
    await key('3');
    await click('[data-mode=' + mode + ']');
    if (mode === 'arena') {
      await p.waitForFunction(() => document.querySelectorAll('.twin').length === 2);
      let text = await p.locator('.twin').allInnerTexts();
      assert.equal(text.length, 2);
      assert(
        text.every((x) => /61 bpm/i.test(x) && /100 mmHg/i.test(x)),
        text.join(' | '),
      );
      await shot('baseline');
      await click('#apply');
      await click('#play');
      await click('#unveil');
      for (let i = 0; i < 7; i++) await key('ArrowRight');
      await p.waitForTimeout(2200);
    }
    if (process.argv.includes('--controls')) break;
    for (const view of [3, 1, 2]) {
      await key(String(view));
      for (const bone of [false, true])
        for (const lang of [false, true]) {
          if ((await run(() => sanctum.state.bone)) !== bone) await click('#chassis');
          if ((await run(() => sanctum.state.lang)) !== lang) await key('l');
          const name = [mode, view, bone ? 'bone' : 'vigil', lang ? 'theoria' : 'rn'].join('-');
          await shot(name, true);
          const screenshot = screens.at(-1);
          assert.deepEqual(
            [screenshot.mode, screenshot.view, screenshot.bone, screenshot.register],
            [mode, view, bone, lang ? 'theoria' : 'rn'],
          );
        }
      await key('b');
      await key('l');
    }
  }
  if (!process.argv.includes('--controls'))
    checks.push('36 combinations, zero WebGL errors, no housing overflow, near-twin display');
  await key('3');
  await click('[data-opt="debrief"]');
  assert.match(await t('#drawer'), /2653/);
  await shot('debrief');
  await close();
  await click('[data-opt="gym"]');
  assert.equal(await p.locator('#prediction').count(), 1);
  await p.fill('#prediction', '7.5');
  await click('#guess button');
  assert.match(await t('#drawer'), /1 \/ 12 scored/i);
  await click('summary');
  let pending = p.waitForEvent('download');
  await click('#blind');
  let dl = await pending;
  let blind = JSON.parse(readFileSync(await dl.path(), 'utf8'));
  assert.equal(blind.cases.length, 12);
  assert(
    blind.cases.every(
      (x) => Object.keys(x).sort().join('|') === 'action|as_of_s|at_s|bpm|from|id|pressure_mmHg',
    ),
  );
  const aid = await run(() =>
    Object.fromEntries(Object.entries(sanctum.state.belief.cases).map(([k, c]) => [k, c.mean.pressure_fall])),
  );
  await p.setInputFiles('#agentIn', {
    name: 'test.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(aid)),
  });
  await p.waitForFunction(() => document.querySelector('#content').textContent.includes('12 / 12 scored'));
  await shot('agent-gym');
  pending = p.waitForEvent('download');
  await click('#exportScore');
  dl = await pending;
  const result = JSON.parse(readFileSync(await dl.path(), 'utf8'));
  assert.equal(result.results.length, 12);
  assert.equal(result.mae, result.model_mae);
  await close();
  checks.push('blind input download, single trial, prediction upload and score round trip');
  await click('[data-mode=bed]');
  await key('2');
  await click('[data-opt=drift]');
  await key('End');
  await shot('salt');
  await key('3');
  await click('#chart');
  const dragTo = async (value) =>
    p.locator('#chartRange').evaluate((el, v) => {
      el.value = v;
      el.dispatchEvent(new Event('input'));
    }, value);
  await dragTo(55.75);
  assert.equal(await t('#chartRows tbody tr:first-child td:first-child'), '00:55.000');
  await p.fill('#noteText', 'Initial reading');
  await click('#noteSubmit');
  await dragTo(70);
  await click('[data-amend="0"]');
  await p.fill('#noteText', 'Amended reading');
  await click('#noteSubmit');
  assert.match(await t('#notes'), /Amended reading/);
  await dragTo(56);
  assert.match(await t('#notes'), /Initial reading/);
  assert.doesNotMatch(await t('#notes'), /Amended reading/);
  await dragTo(54);
  assert.equal(await t('#notes'), '');
  await shot('chart');
  await dragTo(300);
  await close();
  checks.push('chart causal rewind');
  await click('#save');
  const r = await p.locator('#tape').boundingBox();
  await p.mouse.click(r.x + r.width * 0.2, r.y + r.height * 0.38);
  assert((await snapshot()).t < 300);
  await p.waitForFunction(() => document.querySelector('#estimate').textContent === '—');
  assert.equal(await t('#estimate'), '—');
  await click('#restore');
  await click('[data-speed="4"]');
  await click('[data-plan=tilt]');
  await click('#apply');
  await p.waitForFunction(() => sanctum.state.t >= 306);
  await click('#play');
  assert.equal((await snapshot()).key, 'novel_03_tilt');
  await click('#restore');
  let a = await snapshot();
  assert.equal(a.t, 300);
  assert.equal(a.speed, 1);
  assert.equal(a.action, 'stand');
  await click('#waveInfo');
  assert.match(await t('#content'), /100 Hz/);
  await close();
  await click('#info');
  assert.match(await t('#content'), /GP 19/);
  await close();
  await click('#ledger');
  assert.match(await t('#content'), /518.767/);
  await close();
  await click('#rank');
  assert.match(await t('#drawer'), /passive_observation/);
  await click('button[data-stage="wait"]');
  await click('#apply');
  await click('#play');
  assert.equal((await snapshot()).key, 'novel_03_wait');
  await click('[data-plan="sit"]');
  await click('#apply');
  await click('#play');
  assert.equal((await snapshot()).key, 'novel_03_sit');
  await click('#restore');
  await click('#lens');
  await click('[data-matrix="2"]');
  assert.match(await t('#drawer'), /Controller memory/);
  await shot('memory');
  await close();
  await click('#cone');
  await click('[data-channel="2"]');
  await shot('paths');
  await close();
  await key('2');
  await click('[data-opt="volume"]');
  await shot('water-phase');
  checks.push('all four actions, transport, mark and recall, 2x2, pool channels');
  await click('#fault');
  await click('#jump');
  await p.waitForFunction(() => sanctum.state.t === sanctum.state.clip.end);
  assert.equal((await snapshot()).playing, false);
  assert.equal(await t('#raValue'), '0.000887');
  await shot('fault');
  await click('#reason');
  assert.match(await t('#drawer'), /NoAdmissibleStep/);
  await close();
  await click('#exitFault');
  await click('[data-mode=forge]');
  await click('.knob');
  await key('End');
  assert.equal(await t('#ratio'), '100×');
  await click('[data-opt=systems]');
  await shot('systems');
  await click('[data-opt=sites]');
  await shot('network');
  for (const page of ['holds', 'tickets', 'systems', 'live']) {
    await click(page === 'live' ? '#hardware' : '[data-open=' + page + ']');
    await shot('inspector-' + page);
    assert((await t('.fi-detail')).length > 50);
    await close();
  }
  checks.push('B1 final edge and automatic stop, 100x dial, system chart, site map, checkout inspector');
  await click('[data-mode=bed]');
  await key('3');
  await key('b');
  await key('l');
  await p.setViewportSize({ width: 1280, height: 720 });
  await shot('laptop');
  await p.setViewportSize({ width: 390, height: 844 });
  await shot('mobile');
  checks.push('laptop, mobile');
  assert.deepEqual(errors, []);
  assert.deepEqual(warnings, []);
  report.pass = true;
} catch (e) {
  console.error(e, errors);
  report.pass = false;
  report.problem = e.message;
  await p.screenshot({ path: 'evidence/check-failure.png', fullPage: true });
  process.exitCode = 1;
} finally {
  writeFileSync(
    process.argv.includes('--controls') ? 'evidence/controls.json' : 'evidence/verify.json',
    JSON.stringify(report, null, 2),
  );
  await b.close();
}
