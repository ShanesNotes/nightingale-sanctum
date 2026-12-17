// From Sanctum: ~/lanes/heavy.sh node anatomy-loupe.mjs anatomy.js /tmp/anatomy-loupe/proof
// Intercept only this page's module request. Neither the running server nor the source is modified.
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { createHash } from 'node:crypto';

const { chromium } = createRequire(resolve('package.json'))('playwright');
const source = resolve(process.argv[2] || 'anatomy.js');
const out = resolve(process.argv[3] || '/tmp/anatomy-loupe/proof');
const code = readFileSync(source, 'utf8');
const origin = 'http://127.0.0.1:' + (process.env.PORT || 8765);
if (!(await fetch(origin)).ok) throw Error('Start the Sanctum server on ' + origin);
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({
  executablePath: '/usr/bin/chromium',
  args: ['--enable-gpu', '--use-gl=angle', '--use-angle=gl', '--ignore-gpu-blocklist'],
});
try {
  const page = await browser.newPage();
  const issues = [];
  page.on('console', (m) => {
    if (['error', 'warning'].includes(m.type())) issues.push(m.text());
  });
  page.on('pageerror', (e) => issues.push(e.message));
  await page.route(origin + '/loupe', (r) =>
    r.fulfill({
      contentType: 'text/html',
      body: '<script type="importmap">{"imports":{"three":"/three.module.js"}}</script>',
    }),
  );
  const probe = `
    if (typeof buildModel === 'function') {
      const build = buildModel;
      buildModel = (...args) => {
        const start = performance.now();
        const value = build(...args);
        window.buildMs = performance.now() - start;
        return value;
      };
    }`;
  await page.route(origin + '/anatomy.js', (r) =>
    r.fulfill({ contentType: 'text/javascript', body: code + probe }),
  );
  await page.goto(origin + '/loupe');
  await page.exposeFunction('savePlate', (name, data) =>
    writeFileSync(join(out, name + '.png'), Buffer.from(data.split(',')[1], 'base64')),
  );
  const report = await page.evaluate(async () => {
    const T = await import('three');
    const { anatomy } = await import('/anatomy.js');
    const renderer = new T.WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
    });
    renderer.setClearColor(0x081b1d, 1);
    const gl = renderer.getContext();
    const device = gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL);
    const start = performance.now();
    const { group, anchors, update } = anatomy();
    const createMs = performance.now() - start;
    const buildMs = window.buildMs ?? createMs;
    const scene = new T.Scene();
    scene.add(group);
    const camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.1, 40);
    camera.position.z = 15;
    const round = (n) => +n.toFixed(3);
    // Static world bounds and sagittal depth at skull, chest and calf, excluding arms and hands.
    const box = new T.Box3(),
      p = new T.Vector3();
    const sections = [
      [4.38, 0.65, 0.86, 1.65],
      [2.52, 0.85, 0.95, 1.85],
      [-3.38, 1.1, 0.4, 0.97],
    ];
    const depth = sections.map(() => new T.Box3());
    let invalidNormals = 0,
      missingNormals = 0,
      invalidPositions = 0,
      vertices = 0;
    const meshes = [];
    group.updateMatrixWorld();
    group.traverse((obj) => {
      const g = obj.geometry;
      if (!g) return;
      const { position, normal } = g.attributes;
      vertices += position.count;
      for (let i = 0; i < position.count; i++) {
        p.fromBufferAttribute(position, i).applyMatrix4(obj.matrixWorld);
        if (!Number.isFinite(p.x + p.y + p.z)) invalidPositions++;
        box.expandByPoint(p);
        sections.forEach(([y, x], j) => {
          if (Math.abs(p.y - y) < 0.12 && Math.abs(p.x) < x) depth[j].expandByPoint(p);
        });
        if (!normal) {
          if (obj.isMesh) missingNormals++;
        } else if (!(p.fromBufferAttribute(normal, i).lengthSq() > 1e-10 && Number.isFinite(p.lengthSq())))
          invalidNormals++;
      }
      const entry = { name: obj.name || g.name, vertices: position.count };
      if (g.index && normal) {
        const a = new T.Vector3(),
          b = a.clone(),
          c = a.clone(),
          average = a.clone();
        const index = g.index.array;
        entry.invertedOrFlat = 0;
        for (let i = 0; i < index.length; i += 3) {
          a.fromBufferAttribute(position, index[i]);
          b.fromBufferAttribute(position, index[i + 1]).sub(a);
          c.fromBufferAttribute(position, index[i + 2]).sub(a);
          average.set(0, 0, 0);
          for (let j = 0; j < 3; j++) average.add(p.fromBufferAttribute(normal, index[i + j]));
          if (b.cross(c).dot(average) <= 0) entry.invertedOrFlat++;
        }
      }
      // Closed layers need two oppositely wound triangles per edge, in a single component.
      // Swept routes deliberately have open lumens.
      if (g.index && /skin|hull|integument|heart|myocardium/i.test(entry.name)) {
        const edgeCount = new Map(),
          directed = new Set(),
          index = g.index.array;
        const parent = Int32Array.from({ length: position.count }, (_, i) => i);
        const find = (i) => {
          while (parent[i] !== i) i = parent[i] = parent[parent[i]];
          return i;
        };
        for (let i = 0; i < index.length; i += 3)
          for (let k = 0; k < 3; k++) {
            const a = index[i + k],
              b = index[i + ((k + 1) % 3)];
            parent[find(a)] = find(b);
            const id = Math.min(a, b) * position.count + Math.max(a, b);
            edgeCount.set(id, (edgeCount.get(id) || 0) + 1);
            directed.add(a * position.count + b);
          }
        entry.components = new Set(parent.map(find)).size;
        entry.openOrNonmanifold = [...edgeCount.values()].filter((n) => n !== 2).length;
        entry.duplicateDirected = index.length - directed.size;
      }
      meshes.push(entry);
    });
    const ap = depth.map((b) => round(b.max.z - b.min.z));
    const required = 'head lungs heart ra liver renal legs vein sym gut bladder muscle'.split(' ');
    const validAnchors = required.every((k) => anchors[k]?.length === 3 && anchors[k].every(Number.isFinite));
    const geometry = {
      vertices,
      meshes,
      invalidNormals,
      missingNormals,
      invalidPositions,
      bounds: [box.min.toArray().map(round), box.max.toArray().map(round)],
      ap,
      anchors: Object.keys(anchors).length,
      pass:
        meshes.every(
          (m) => !m.invertedOrFlat && !m.openOrNonmanifold && !m.duplicateDirected && !(m.components > 1),
        ) &&
        validAnchors &&
        !invalidNormals &&
        !missingNormals &&
        !invalidPositions &&
        Math.abs(box.max.x + box.min.x) < 0.04 &&
        Math.abs(box.min.y + 5) <= 0.05 &&
        Math.abs(box.max.y - 5) <= 0.05 &&
        ap.every((d, i) => d >= sections[i][2] && d <= sections[i][3]),
    };
    const frame = (v, extra = {}) => {
      const chambers = v ? Array(4).fill(v) : [0.6, 0.55, 0.62, 0.58];
      const [ra, la, rv, lv] = chambers;
      return {
        t: 300,
        hr: 72,
        masked: false,
        lent: true,
        vein: v || 0.72,
        inter: v || 0.68,
        leg: v || 0.68,
        sym: 0.64,
        chambers,
        ra,
        la,
        rv,
        lv,
        ...extra,
      };
    };
    const kept = frame(),
      lent = { t: 300, hr: 72, masked: true, lent: true, reserve: 0.65 },
      high = frame(0.85);
    function draw(w, h, scale, y, angle, f, x = 0) {
      if (gl.drawingBufferWidth !== w || gl.drawingBufferHeight !== h) renderer.setSize(w, h, false);
      Object.assign(camera, {
        left: x - w / (2 * scale),
        right: x + w / (2 * scale),
        bottom: y - h / (2 * scale),
        top: y + h / (2 * scale),
      });
      camera.updateProjectionMatrix();
      group.rotation.y = (angle * Math.PI) / 180;
      update(f, w / h);
      renderer.render(scene, camera);
      return renderer.domElement;
    }
    function read() {
      const w = gl.drawingBufferWidth,
        h = gl.drawingBufferHeight;
      const a = new Uint8Array(w * h * 4);
      gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, a);
      return a;
    }
    const canvas = (w, h) => {
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#081b1d';
      ctx.fillRect(0, 0, w, h);
      ctx.imageSmoothingQuality = 'high';
      return ctx;
    };
    const save = (name, ctx) => window.savePlate(name, ctx.canvas.toDataURL());
    const plate = canvas(2400, 1400);
    for (const [row, f] of [lent, kept].entries()) {
      const strip = canvas(2640, 1260);
      for (const [i, angle] of [0, -32, -90, 180].entries()) {
        const body = draw(660, 1260, 120, 0, angle, f);
        strip.drawImage(body, 660 * i, 0);
        const x = i * 600,
          y = row * 700;
        plate.drawImage(body, x + 124, y + 18, 352, 672);
        plate.fillStyle = '#96b9c0';
        plate.font = '15px monospace';
        plate.fillText(
          (row ? 'KEPT' : 'LENT') + '   ' + ['ANTERIOR', '−32°', 'LATERAL', 'POSTERIOR'][i],
          x + 22,
          y + 31,
        );
        plate.fillStyle = '#173538';
        plate.fillRect(x + 599, y, 1, 700);
        plate.fillRect(x, y + 699, 600, 1);
      }
      await save(row ? 'kept' : 'lent', strip);
    }
    await save('plate', plate);
    // 420 pixels per unit, exactly 3.5x the native turntable. All macro checks use raw framebuffer pixels.
    function stats(a, w, h, x0 = 0, y0 = 0, x1 = w, y1 = h) {
      let white = 0,
        teal = 0,
        sum = 0,
        peak = 0,
        chroma = 0,
        count = 0;
      const bins = new Uint32Array(256);
      for (let y = y0; y < y1; y++)
        for (let x = x0; x < x1; x++) {
          const i = 4 * (y * w + x),
            r = a[i],
            g = a[i + 1],
            b = a[i + 2];
          const l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
          if (Math.min(r, g, b) >= 250) white++;
          if (r === 121 && g === 225 && b === 201) teal++;
          if (Math.max(g, b) - r >= 22 && g > 80) chroma++;
          sum += l;
          count++;
          peak = Math.max(peak, l);
          bins[Math.floor(l)]++;
        }
      return {
        white,
        teal,
        chroma,
        mean: round(sum / count),
        peak: round(peak),
        levels: bins.filter((n) => n > 2).length,
      };
    }
    const macros = [
      ['head', 840, 940, 3.99, [0, -90]],
      ['thorax', 1060, 780, 2.46, [0, 0]],
      ['abdomen', 1030, 1070, 1, [0, -32]],
      ['legs', 1344, 2130, -2.59, [0, -68]],
    ];
    const whiteout = {};
    for (const [key, w, h, y, angles] of macros) {
      const ctx = canvas(2 * w, h);
      for (const [i, angle] of angles.entries()) {
        const f = i && key === 'thorax' ? frame(0, { fault: 1 }) : kept;
        ctx.drawImage(draw(w, h, 420, y, angle, f), i * w, 0);
        draw(w, h, 420, y, angle, i && key === 'thorax' ? { ...high, fault: 1 } : high);
        whiteout[key + i] = stats(read(), w, h);
      }
      await save(key, ctx);
    }
    const crossings = {};
    for (const [key, x, y] of [
      ['arch', 0.09, 2.78],
      ['cavae', -0.15, 2.18],
      ['iliocaval', -0.04, 0.58],
      ['femoral', 0.48, -0.23],
    ]) {
      draw(160, 160, 420, y, 0, high, x);
      crossings[key] = stats(read(), 160, 160);
    }
    draw(440, 330, 420, 2.34, 0, lent, 0.12);
    const veiled = stats(read(), 440, 330);
    draw(660, 1260, 120, 0, 0, lent);
    const calm = read();
    veiled.body = stats(calm, 660, 1260);
    const reads = new Set();
    const injected = frame(0.99, { ...lent, fault: 1, diffMode: true, diff: { ra: 1, inter: 1, vein: 1 } });
    draw(
      660,
      1260,
      120,
      0,
      0,
      new Proxy(injected, {
        get(target, key) {
          if (
            ['chambers', 'la', 'ra', 'lv', 'rv', 'vein', 'leg', 'inter', 'sym', 'diff', 'fault'].includes(key)
          )
            reads.add(key);
          return target[key];
        },
      }),
    );
    veiled.hiddenReads = [...reads];
    veiled.changedBytes = read().reduce((n, v, i) => n + (v !== calm[i]), 0);

    // Exercise the actual scalar keys from views.js, where 'leg' means venous volume.
    const observed = {
      t: 300,
      hr: 72,
      lent: true,
      masked: false,
      ra: 0.6,
      la: 0.55,
      rv: 0.62,
      lv: 0.58,
      leg: 0.72,
      inter: 0.68,
      sym: 0.64,
    };
    const sample = (f) => {
      draw(660, 1260, 120, 0, 0, f);
      return read();
    };
    const reference = sample(observed);
    const response = {};
    for (const [name, change] of Object.entries({
      ra: { ra: 0.1 },
      la: { la: 0.1 },
      rv: { rv: 0.1 },
      lv: { lv: 0.1 },
      sym: { sym: 0.1 },
      veins: { leg: 0.1 },
      interstitial: { inter: 0.1 },
      beat: { t: 300.22 },
      fault: { fault: 1 },
      difference: { diffMode: true, diff: { lv: 0.9, ra: 0.8, leg: 0.7, inter: 0.6, sym: 0.5 } },
      replay: {},
    })) {
      const raster = sample({ ...observed, ...change });
      let changed = 0,
        vermilion = 0;
      for (let i = 0; i < raster.length; i += 4) {
        if (
          raster[i] !== reference[i] ||
          raster[i + 1] !== reference[i + 1] ||
          raster[i + 2] !== reference[i + 2]
        )
          changed++;
        if (raster[i] > 140 && raster[i] > raster[i + 1] * 1.4 && raster[i] > raster[i + 2] * 1.5)
          vermilion++;
      }
      response[name] = changed;
      if (name === 'fault') response.faultRed = vermilion;
    }
    veiled.reserveBytes = sample({ ...lent, reserve: 0 }).reduce((n, v, i) => n + (v !== calm[i]), 0);
    veiled.pass =
      !veiled.body.teal &&
      !veiled.teal &&
      veiled.mean < 90 &&
      !veiled.changedBytes &&
      !reads.size &&
      veiled.reserveBytes > 0;
    const optical = {
      whiteout,
      crossings,
      response,
      pass:
        Object.entries(response).every(([k, n]) => (k === 'replay' ? n === 0 : n > 0)) &&
        Object.values(whiteout).every((s) => !s.white) &&
        Object.values(crossings).every((s) => s.chroma > 100 && s.levels >= 20 && !s.white),
    };
    const bench = () => draw(520, 720, 66, 0, -10, kept);
    bench();
    const prior = read();
    const times = [],
      sync = [];
    for (let i = 0; i < 24; i++) {
      const t = performance.now();
      bench();
      times.push(performance.now() - t);
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
      sync.push(performance.now() - t);
    }
    const stable = read().every((v, i) => v === prior[i]);
    const median = (a) => round(a.sort((a, b) => a - b)[12]);
    const { calls, triangles } = renderer.info.render;
    const error = gl.getError();
    const speed = {
      buildMs: round(buildMs),
      createMs: round(createMs),
      drawMs: median(times),
      withReadbackMs: median(sync),
      calls,
      triangles,
      error,
      stable,
      pass: buildMs < 60 && calls <= 6 && calls > 0 && !error && stable,
    };
    return { device, geometry, optical, veiled, speed };
  });
  Object.assign(report, { sha256: createHash('sha256').update(code).digest('hex'), issues });
  writeFileSync(join(out, 'metrics.json'), JSON.stringify(report, null, 2) + '\n');
  console.log(
    report.device,
    report.geometry,
    report.optical.crossings,
    report.optical.response,
    report.veiled,
    report.speed,
    issues,
  );
  if (issues.length || ![report.geometry, report.optical, report.veiled, report.speed].every((o) => o.pass))
    process.exitCode = 1;
} finally {
  await browser.close();
}
