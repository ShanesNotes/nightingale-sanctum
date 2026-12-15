import { chromium } from 'playwright';
import { writeFileSync } from 'node:fs';
import { strict as assert } from 'node:assert';
const args = ['--enable-gpu', '--use-gl=angle', '--use-angle=gl', '--ignore-gpu-blocklist'];
const viewport = { width: 1440, height: 900 };
const b = await chromium.launch({ executablePath: '/usr/bin/chromium', args });
const rows = [];
try {
  const p = await b.newPage({ viewport });
  p.setDefaultTimeout(6000);
  await p.goto(`http://127.0.0.1:${process.env.PORT || 8765}/`);
  await p.waitForFunction(() => window.sanctum);
  for (const mode of ['bed', 'arena', 'forge']) {
    await p.click(`[data-mode=${mode}]`);
    for (const projection of ['3', '1']) {
      await p.keyboard.press(projection);
      await p.waitForTimeout(900);
      const r = await p.evaluate(() => {
        const text = document.body.innerText.replace(/\s+/g, ' ').trim();
        const words = text.split(' ').filter((w) => /[A-Za-z0-9]/.test(w)).length;
        const controls = [...document.querySelectorAll('button, [role=button], input, select')].filter((el) => {
          const s = getComputedStyle(el),
            q = el.getBoundingClientRect();
          return s.visibility !== 'hidden' && s.display !== 'none' && q.width > 0 && q.height > 0 && q.top < innerHeight && q.bottom > 0;
        }).length;
        return { words, controls, text };
      });
      assert(r.words > 0 && r.controls > 0, `empty count in ${mode}/${projection}`);
      rows.push({ mode, projection, ...r });
    }
  }
} finally {
  await b.close();
}
assert.equal(rows.length, 6);
writeFileSync('evidence/word-count.json', JSON.stringify({ viewport, state: 'at rest, fresh profile, default register', rows }, null, 2) + '\n');
for (const r of rows) console.log(`${r.mode}/${r.projection}: ${r.words} words, ${r.controls} controls`);
