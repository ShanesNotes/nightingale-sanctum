import { count, instrument, url, viewport } from './word-count.mjs';
import { chromium } from 'playwright';
import { writeFileSync, readFileSync, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { strict as assert } from 'node:assert';
const args = ['--enable-gpu', '--use-gl=angle', '--use-angle=gl', '--ignore-gpu-blocklist'];
const b = await chromium.launch({ executablePath: '/usr/bin/chromium', args });
const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
p.setDefaultTimeout(12000);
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
      unveiled: s.unveil,
      bedside: !!s.bedside,
      t: s.t,
      gl: sanctum.gl(),
      calls: sanctum.drawCalls(),
      tapeFits: s.bedside || r('tape').bottom < r('ledger').top,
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
  const ready = () => p.waitForFunction(() => !!window.sanctum, null, { timeout: 30000 });
  const both = async (name, matrix = false) => {
    for (const bone of [false, true]) {
      if ((await run(() => sanctum.state.bone)) !== bone) await click('#chassis');
      await shot(name + '-' + (bone ? 'bone' : 'vigil'), matrix);
    }
    await click('#chassis');
  };
  const advance = async (to) => {
    let time = await run(() => sanctum.state.t);
    while (time < to) {
      await key('ArrowRight');
      await p.waitForFunction((t) => sanctum.state.t === t, ++time);
    }
    assert.equal(time, to);
  };
  const rewind = async (value) => {
    await p.locator('#cursor').evaluate((el, v) => {
      el.value = v;
      el.dispatchEvent(new Event('input'));
    }, value);
    await p.waitForFunction((t) => sanctum.state.t === t, value);
  };
  const tree = (time) =>
    p.evaluate(
      (t) =>
        fetch('/api/bedside/novel_03/tree?as_of=' + t, {
          headers: { 'X-Reader': sessionStorage.reader },
        }).then((r) => r.json()),
      time,
    );
  const api = [],
    wire = [];
  p.on('request', (r) => {
    const path = new URL(r.url()).pathname;
    if (path.startsWith('/api/')) api.push(path);
  });
  p.on('response', (r) => {
    if (r.url().includes('/api/bedside/') && !r.url().includes('/tree') && r.request().method() === 'GET') {
      wire.push(
        r
          .json()
          .then((data) => {
            assert.deepEqual(
              Object.keys(data).sort().join(),
              'belief' in data
                ? 'as_of,belief,chart,ended,observations,wave'
                : 'as_of,chart,ended,observations,wave',
            );
            assert.doesNotMatch(
              JSON.stringify(data),
              /"(pools|leg|lv|ra|inter|thermal|traffic|sym|flow|history|truth|state|source|events|rev|routes|filtration|stroke|closure|phase|end_ns)"\s*:/,
            );
            for (const stream of [data.observations, data.wave])
              for (const channel of ['t', 'available', 'arrived'])
                assert(stream[channel].every((t) => t <= data.as_of));
            for (const row of data.chart.entries) assert(row.charted <= data.chart.now);
            if (data.belief) assert.equal(data.belief.forecast.paths.length, 64);
          })
          .catch((e) => errors.push(e.message.slice(0, 240))),
      );
    }
  });
  const assertVeiled = async () => {
    await Promise.all(wire);
    assert(
      api.every(
        (path) => path.startsWith('/api/bedside/') || ['/api/session', '/api/session/veil'].includes(path),
      ),
      api.join(),
    );
    assert.equal(await run(() => !!sanctum.state.clip.pools), false);
    assert.doesNotMatch(await t('body'), /\bmL\b|GP 19|NC 112|novel_03|Right atrium|leg interstitium/i);
    api.length = 0;
  };
  await instrument(p);
  await p.goto(url);
  await ready();
  report.renderer = await run(() => sanctum.renderer);
  report.budget = [];
  for (const finish of ['vigil', 'bone']) {
    if (finish === 'bone') await click('#chassis');
    for (const digit of ['1', '2', '3']) await key(digit);
    await wait();
    report.budget.push(await count(p));
    await shot('bedside-' + finish);
  }
  await key('b');
  await key('ArrowLeft');
  assert.equal(await run(() => sanctum.state.t), 300);
  await p.setViewportSize({ width: 1280, height: 720 });
  await shot('laptop');
  await p.setViewportSize({ width: 390, height: 844 });
  await shot('mobile');
  await p.setViewportSize(viewport);
  for (const name of ['tilt', 'sit', 'wait', 'stand']) {
    await click('#course');
    await click('[data-plan=' + name + ']');
    await p.waitForFunction((a) => document.querySelector('#course').dataset.current === a, name);
    assert.equal(await run(() => sanctum.state.data.belief.forecast.paths.length), 64);
  }
  await click('#chart');
  assert.equal(await run(() => document.querySelector('dialog').open), false);
  await p.fill('#noteText', 'At rest before standing.');
  await p.fill('#care', '04:55');
  await click('#write');
  await p.waitForSelector('[data-amend]');
  assert.match(await t('#notes'), /04:55.000 · Charted 05:00.000/);
  await click('[data-kind=vital]');
  await p.fill('#vitalValue', '61');
  await click('#write');
  await p.waitForFunction(() => document.querySelectorAll('.entry').length === 2);
  await click('#monitor summary');
  await both('chart');
  let files = await tree(300);
  const note = Object.keys(files).find((k) => k.startsWith('entries/note/'));
  assert(Object.keys(files).some((k) => k.startsWith('entries/vital/')));
  assert.match(files[note], /At rest before standing/);
  assert.doesNotMatch(files['index.txt'], /Run spec|through 00:10|Anchor:/);
  assert.match(files['monitor/statements.txt'], /sourced/);
  await click('#chart');
  await advance(312);
  assert.equal(await run(() => sanctum.state.departure), true);
  assert.equal(await t('#map'), '94');
  await both('departure');
  await advance(320);
  await click('#chart');
  await p.locator('.entry').filter({ hasText: 'At rest before' }).locator('[data-amend]').click();
  await p.selectOption('#author', 'synthetic-physician');
  await p.fill('#noteText', 'Amended after standing.');
  await click('#write');
  await p.waitForFunction(() => document.querySelector('#notes').innerText.includes('Amended after'));
  assert.match(await t('#notes'), /Version 2 \(current\)/);
  await click('#notes summary');
  await shot('amended');
  const early = await tree(305);
  assert.equal(early[note], files[note]);
  assert.match((await tree(320))[note], /Version 2 \(current\)[\s\S]*Version 1/);
  await assertVeiled();
  checks.push(
    'Rest budget including canvas, wire allowlist, action selector, causal files, pressure departure at 312s',
  );
  let release;
  const hold = new Promise((resolve) => {
    release = resolve;
  });
  const intercepted = p.waitForRequest('**/api/unveil/novel_03');
  await p.route(
    '**/api/unveil/novel_03',
    async (route) => {
      await hold;
      await route.continue();
    },
    { times: 1 },
  );
  await click('#reveal');
  await intercepted;
  await key('ArrowRight');
  release();
  await p.waitForSelector('#review');
  assert.equal(await run(() => sanctum.state.t), 320);
  await p.waitForTimeout(730);
  assert(api.includes('/api/session/unveil') && api.includes('/api/unveil/novel_03'));
  assert.equal(await run(() => Object.keys(sanctum.state.clip.pools).length), 30);
  assert.equal(await p.locator('.track').count(), 3);
  assert.match(await t('#review'), /Truth[\s\S]*Knowable[\s\S]*Charted & acted/i);
  assert.match(await t('#review'), /Gap to best available gain/i);
  await both('debrief');
  await click('#chart');
  assert.equal(await p.locator('#entryForm,[data-amend]').count(), 0);
  await rewind(305);
  assert.doesNotMatch(await t('#notes'), /Amended after|Version 2|Earlier/);
  assert.match(await t('#notes'), /At rest before/);
  await shot('rewound');
  await rewind(299);
  assert.equal(await p.locator('.entry').count(), 0);
  assert.equal(await run(() => sanctum.state.data.belief), null);
  await rewind(300);
  await click('#chart');
  await click('#course');
  await click('[data-plan=wait]');
  await p.waitForFunction(() => sanctum.state.clip.key === 'novel_03_wait');
  assert.match(await t('#ghost'), /Stand/);
  await rewind(309);
  await shot('ghost');
  await click('#reveal');
  assert.match(await t('#review'), /Alternate replay · unscored/);
  assert.doesNotMatch(await t('#review'), /Chart minus monitor|Gap to best available gain/);
  await click('#reveal');
  checks.push('Unveil, three tracks, chart rewind 320→305→299, earlier ghost on alternate replay');
  await rewind(300);
  await click('#course');
  await click('[data-plan=stand]');
  await p.waitForFunction(() => sanctum.state.clip.key === 'novel_03');
  await rewind(320);
  await click('[data-mode=bench]');
  await ready();
  await click('#files');
  await p.getByText(note, { exact: true }).click();
  assert.equal(await p.locator('.file-browser pre').textContent(), (await tree(320))[note]);
  await shot('agent-note');
  checks.push('Identical tree with agent read key and browser chart after Bench navigation');
  await run(() => sessionStorage.clear());
  await p.goto(url + '?sight=twin');
  await ready();
  api.splice(0, api.lastIndexOf('/api/session'));
  await p.waitForSelector('.twin');
  assert(
    (await p.locator('.twin').allInnerTexts()).every((row) => /61 bpm/i.test(row) && /100 mmHg/i.test(row)),
  );
  await both('twin');
  await advance(312);
  await assertVeiled();
  await click('#reveal');
  await p.waitForSelector('.twin-shutter');
  await p.waitForTimeout(800);
  await both('comparison');
  checks.push('Twin veil, paired response, optical reveal and withheld history');
  await click('[data-mode=bench]');
  await ready();
  await p.waitForSelector('#forgeMetric');
  await p.waitForFunction(() => sanctum.state.live.host?.data);
  assert.match(await t('.logo'), /OIKONOMIA/);
  await click('#files');
  await p.waitForSelector('.file-browser pre');
  assert.match(await t('.file-browser pre'), /Chart index/);
  await shot('files');
  await close();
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
  for (const mode of ['forge', 'study', 'twin']) {
    await click('[data-bench=' + mode + ']');
    if (mode === 'twin') {
      await click('#apply');
      await click('#play');
      await click('#unveil');
      for (let i = 0; i < 7; i++) await key('ArrowRight');
      await p.waitForTimeout(400);
    }
    for (const view of [1, 2, 3]) {
      await key(String(view));
      await both('bench-' + mode + '-' + view, true);
    }
  }
  checks.push('18 Bench configurations, no GL errors, no control bay overflow');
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
  await click('[data-bench=study]');
  await key('2');
  await click('[data-opt=drift]');
  await key('End');
  await shot('salt');
  await click('[data-bench=twin]');
  await click('[data-bench=study]');
  await key('3');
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
  await click('[data-bench=forge]');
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
  await ready();
  api.splice(0, api.lastIndexOf('/api/session'));
  await wait();
  await assertVeiled();
  await click('#chart');
  assert.equal(await p.locator('#entryForm,[data-amend]').count(), 0);
  assert.match(await t('#slate'), /read only/i);
  const opening = p.waitForEvent('popup');
  await p.click('#slate a');
  const fresh = await opening;
  await fresh.waitForFunction(() => !!window.sanctum);
  await fresh.click('#chart');
  assert.equal(await fresh.locator('#entryForm').count(), 1);
  assert.equal(await fresh.locator('.entry').count(), 0);
  assert.notEqual(
    await fresh.evaluate(() => sessionStorage.encounter),
    await run(() => sessionStorage.encounter),
  );
  await fresh.close();
  checks.push('Post-reveal chart frozen across sight changes. A new tab starts an independent session');
  report.wireResponses = wire.length;
  checks.push('Bench to Bedside clears privileged recordings, laptop, mobile');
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
  writeFileSync('evidence/verify.json', JSON.stringify(report, null, 2));
  await b.close();
}
