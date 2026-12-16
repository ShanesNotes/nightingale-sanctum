import { chromium } from 'playwright';
import { writeFileSync } from 'node:fs';
import { strict as assert } from 'node:assert';
import { pathToFileURL } from 'node:url';

export const viewport = { width: 1440, height: 900 };
export const args = ['--enable-gpu', '--use-gl=angle', '--use-angle=gl', '--ignore-gpu-blocklist'];
export const url = 'http://127.0.0.1:' + (process.env.PORT || 8765) + '/';

export async function instrument(p) {
  await p.addInitScript(() => {
    const api = CanvasRenderingContext2D.prototype;
    const { clearRect, fillText } = api;
    const captions = new WeakMap();
    api.clearRect = function (...a) {
      captions.set(this.canvas, []);
      return clearRect.apply(this, a);
    };
    api.fillText = function (...a) {
      captions.get(this.canvas)?.push(String(a[0]));
      return fillText.apply(this, a);
    };
    window.visibleCaptions = (canvas) => captions.get(canvas) || [];
  });
}
export async function count(p) {
  await p.evaluate(() => document.fonts.ready);
  await p.waitForFunction(() => document.getElementById('hr').textContent === '61');
  const row = await p.evaluate(() => {
    const visible = (el) => {
      const r = el.getBoundingClientRect();
      return (
        el.checkVisibility({ visibilityProperty: true, opacityProperty: true }) &&
        r.width > 0 &&
        r.height > 0 &&
        r.top < innerHeight &&
        r.bottom > 0 &&
        r.left < innerWidth &&
        r.right > 0
      );
    };
    const text = document.body.innerText.replace(/\s+/g, ' ').trim();
    const controls = [
      ...document.querySelectorAll(
        'button,input,textarea,select,summary,a[href],[role=button],[role=slider]',
      ),
    ].filter(visible).length;
    const scales = [...document.querySelectorAll('canvas')].filter(visible).flatMap(window.visibleCaptions);
    const words = (x) => x.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
    return {
      mode: sanctum.state.mode,
      finish: sanctum.state.bone ? 'Bone' : 'Vigil',
      words: words(text) + words(scales.join(' ')),
      domWords: words(text),
      scales,
      controls,
      text,
    };
  });
  assert.equal(row.mode, 'bed');
  assert.match(row.text, /THEORIA.*HR.*MAP.*CHART.*UNVEIL/i);
  assert.doesNotMatch(row.text, /mL|GP 19|NC 112|novel|seals|limits|theoria.*theoria/i);
  assert(row.scales.includes('NOW') && row.scales.includes('140'), 'both canvas scales counted');
  assert(row.words > 0 && row.words <= 40 && row.controls > 0 && row.controls <= 12, JSON.stringify(row));
  return row;
}
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const b = await chromium.launch({ executablePath: '/usr/bin/chromium', args });
  const rows = [];
  try {
    const p = await b.newPage({ viewport });
    await instrument(p);
    await p.goto(url);
    await p.waitForFunction(() => window.sanctum);
    for (const finish of ['Vigil', 'Bone']) {
      if (finish === 'Bone') await p.click('#chassis');
      for (const key of ['1', '2', '3']) await p.keyboard.press(key);
      await p.waitForTimeout(300);
      const r = await count(p);
      assert.equal(r.finish, finish);
      assert.equal(await p.evaluate(() => sanctum.state.view), 3);
      rows.push(r);
      console.log(finish, r.words, 'words incl.', r.scales.length, 'scale labels,', r.controls, 'controls');
    }
    writeFileSync(
      'evidence/word-count.json',
      JSON.stringify({ viewport, state: 'Bedside at rest, chart stowed', rows }, null, 2) + '\n',
    );
  } finally {
    await b.close();
  }
}
