import { chromium } from 'playwright';
import { writeFileSync } from 'node:fs';
const args = ['--enable-gpu', '--use-gl=angle', '--use-angle=gl', '--ignore-gpu-blocklist'];
if (process.argv.includes('--uncapped')) args.push('--disable-frame-rate-limit', '--disable-gpu-vsync');
const b = await chromium.launch({ executablePath: '/usr/bin/chromium', args });
const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
let errors = [];
p.on('pageerror', (e) => errors.push(e.message));
p.on('console', (e) => {
  if (e.type() === 'error' || e.type() === 'warning') errors.push(e.text());
});
try {
  await p.goto(`http://127.0.0.1:${process.env.PORT || 8765}`);
  await p.waitForFunction(() => window.sanctum);
  const report = {
    args,
    browser: b.version(),
    renderer: await p.evaluate(() => sanctum.renderer),
    viewport: p.viewportSize(),
    errors,
    runs: [],
  };
  const stat = (vals) => {
    const a = vals.slice().sort((x, y) => x - y),
      pct = (x) => +a[Math.floor((a.length - 1) * x)].toFixed(3);
    let mean = vals.reduce((x, y) => x + y, 0) / a.length;
    return {
      count: vals.length,
      mean: +mean.toFixed(3),
      p50: pct(0.5),
      p95: pct(0.95),
      p99: pct(0.99),
      max: pct(1),
    };
  };
  for (const mode of ['bed', 'chart', 'debrief', 'twin', 'comparison', 'bench', 'paired']) {
    if (mode === 'chart') await p.click('#chart');
    if (mode === 'twin' || mode === 'bench') {
      await p.click('[data-mode=' + mode + ']');
      await p.waitForFunction(() => !!window.sanctum);
    }
    if (mode === 'debrief' || mode === 'comparison') {
      await p.click('#reveal');
      await p.waitForSelector('#review');
      await p.waitForTimeout(710);
    }
    if (mode === 'paired') {
      await p.click('[data-bench=twin]');
      await p.click('#unveil');
    }
    for (const projection of mode === 'bench' || mode === 'paired' ? [3, 1, 2] : [3]) {
      await p.keyboard.press(String(projection));
      if (!(await p.evaluate(() => sanctum.state.playing))) await p.click('#play');
      await p.waitForTimeout(550);
      await p.evaluate(() => sanctum.clear());
      await p.waitForTimeout(1900);
      const arr = await p.evaluate(() => sanctum.metrics());
      if (arr.length < 90 || (await p.evaluate(() => sanctum.gl())) !== 0)
        throw Error(mode + ' insufficient frame or GL evidence');
      const delivery = stat(arr.map((x) => x[0])),
        cpu = stat(arr.map((x) => x[1]));
      const data = { mode, projection, delivery, cpu, fps: +(1000 / delivery.mean).toFixed(2) };
      console.log(JSON.stringify(data));
      report.runs.push({ ...data, samples: arr });
    }
  }
  console.log(errors);
  report.assessment = {
    budgetMs: 16.6,
    frames: report.runs.reduce((n, r) => n + r.samples.length, 0),
    slowestFps: Math.min(...report.runs.map((r) => r.fps)),
    stalls: report.runs.flatMap((r) => r.samples).filter(([dt]) => dt > 20).length,
    slowestFrameP95: Math.max(...report.runs.map((r) => r.delivery.p95)),
    slowestCpuP95: Math.max(...report.runs.map((r) => r.cpu.p95)),
    overBudget: report.runs.flatMap((r) => r.samples).filter(([v]) => v >= 16.6).length,
  };
  if (
    errors.length ||
    Math.round(report.assessment.slowestFps) < 60 ||
    report.assessment.slowestCpuP95 >= 16.6 ||
    (args.length > 4 && report.assessment.slowestFrameP95 >= 16.6)
  )
    process.exitCode = 1;
  writeFileSync(
    'evidence/' + (args.length > 4 ? 'uncapped' : 'vsync') + '.json',
    JSON.stringify(report, null, 2),
  );
} finally {
  await b.close();
}
