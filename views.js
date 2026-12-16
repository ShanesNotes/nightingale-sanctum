import * as T from 'three';
import { anatomy } from './anatomy.js';
import { apparatus, network } from './apparatus.js';
import { phase } from './phase.js';
import { $, at, fixed, clamp, clipKey } from './instruments.js';

// Hue table (DESIGN.md): 0 recorded teal, 1 attention/diff/held amber, 2 fault vermilion, 3 approx. model ice-cyan
const colors = ['#79e1c9', '#efb956', '#ff7856', '#b8d8eb'];
const V = new T.Vector3();
const E = new T.Euler();
const Q = new T.Quaternion();
const M = new T.Matrix4();
const ID_MAT = new T.Matrix4();

const HULL_DIRS = (() => {
  const dirs = [];
  const n = 64;
  const phi = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < n; i++) {
    const y = 1 - (i / (n - 1)) * 2;
    const r = Math.sqrt(Math.max(0, 1 - y * y));
    const theta = phi * i;
    dirs.push([Math.cos(theta) * r, y, Math.sin(theta) * r]);
  }
  dirs.push([1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]);
  const dx = new Float64Array(dirs.length);
  const dy = new Float64Array(dirs.length);
  const dz = new Float64Array(dirs.length);
  for (let i = 0; i < dirs.length; i++) {
    dx[i] = dirs[i][0];
    dy[i] = dirs[i][1];
    dz[i] = dirs[i][2];
  }
  return { n: dirs.length, dx, dy, dz };
})();

// Cache a compact convex-hull sample of each model's true visible geometry so rotated framing stays O(1) without phantom Box3 corners.
function computeVisualBounds(group) {
  const { n, dx, dy, dz } = HULL_DIRS;
  const bestDot = new Float64Array(n).fill(-Infinity);
  const bx = new Float64Array(n);
  const by = new Float64Array(n);
  const bz = new Float64Array(n);
  const consider = (px, py, pz) => {
    for (let k = 0; k < n; k++) {
      const dot = px * dx[k] + py * dy[k] + pz * dz[k];
      if (dot > bestDot[k]) {
        bestDot[k] = dot;
        bx[k] = px;
        by[k] = py;
        bz[k] = pz;
      }
    }
  };
  for (const child of group.children) {
    if (!child.visible) continue;
    const pos = child.geometry?.attributes?.position;
    if (!pos) continue;
    child.updateMatrix();
    const hasChildMat = !child.matrix.equals(ID_MAT);
    if (child.isInstancedMesh) {
      if (!child.geometry.boundingBox) child.geometry.computeBoundingBox();
      const gb = child.geometry.boundingBox;
      const gCorners = [
        [gb.min.x, gb.min.y, gb.min.z],
        [gb.max.x, gb.min.y, gb.min.z],
        [gb.min.x, gb.max.y, gb.min.z],
        [gb.max.x, gb.max.y, gb.min.z],
        [gb.min.x, gb.min.y, gb.max.z],
        [gb.max.x, gb.min.y, gb.max.z],
        [gb.min.x, gb.max.y, gb.max.z],
        [gb.max.x, gb.max.y, gb.max.z],
      ];
      for (let inst = 0; inst < child.count; inst++) {
        child.getMatrixAt(inst, M);
        if (hasChildMat) M.premultiply(child.matrix);
        for (let c = 0; c < 8; c++) {
          const corner = gCorners[c];
          V.set(corner[0], corner[1], corner[2]).applyMatrix4(M);
          consider(V.x, V.y, V.z);
        }
      }
    } else {
      const arr = pos.array;
      const stride = pos.itemSize;
      for (let i = 0; i < arr.length; i += stride) {
        if (hasChildMat) {
          V.set(arr[i], arr[i + 1], arr[i + 2]).applyMatrix4(child.matrix);
          consider(V.x, V.y, V.z);
        } else {
          consider(arr[i], arr[i + 1], arr[i + 2]);
        }
      }
    }
  }
  const unique = [];
  for (let k = 0; k < n; k++) {
    if (bestDot[k] === -Infinity) continue;
    const px = bx[k],
      py = by[k],
      pz = bz[k];
    let dup = false;
    for (let u = 0; u < unique.length; u++) {
      const p = unique[u];
      const ddx = p.x - px,
        ddy = p.y - py,
        ddz = p.z - pz;
      if (ddx * ddx + ddy * ddy + ddz * ddz < 1e-4) {
        dup = true;
        break;
      }
    }
    if (!dup) unique.push(new T.Vector3(px, py, pz));
  }
  if (!unique.length) {
    for (const x of [-1, 1])
      for (const y of [-1, 1])
        for (const z of [-1, 1]) unique.push(new T.Vector3(x, y, z));
  }
  return unique;
}

function rotatedExtents(points, tilt, angle) {
  Q.setFromEuler(E.set(tilt, angle, 0, 'XYZ'));
  let rxMin = Infinity,
    rxMax = -Infinity,
    ryMin = Infinity,
    ryMax = -Infinity;
  for (let i = 0; i < points.length; i++) {
    V.copy(points[i]).applyQuaternion(Q);
    if (V.x < rxMin) rxMin = V.x;
    if (V.x > rxMax) rxMax = V.x;
    if (V.y < ryMin) ryMin = V.y;
    if (V.y > ryMax) ryMax = V.y;
  }
  return {
    rxMin,
    rxMax,
    ryMin,
    ryMax,
    rcx: (rxMin + rxMax) / 2,
    rcy: (ryMin + ryMax) / 2,
    rw: Math.max(1e-3, rxMax - rxMin),
    rh: Math.max(1e-3, ryMax - ryMin),
  };
}

function makeCorridor(left, right, top, bottom) {
  const l = Math.min(left, right - 1);
  const r = Math.max(right, l + 1);
  const t = Math.min(top, bottom - 1);
  const b = Math.max(bottom, t + 1);
  return {
    left: l,
    right: r,
    top: t,
    bottom: b,
    cx: (l + r) / 2,
    cy: (t + b) / 2,
    width: r - l,
    height: b - t,
  };
}

function corridorsClose(a, b) {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (
      Math.abs(a[i].left - b[i].left) > 0.5 ||
      Math.abs(a[i].right - b[i].right) > 0.5 ||
      Math.abs(a[i].top - b[i].top) > 0.5 ||
      Math.abs(a[i].bottom - b[i].bottom) > 0.5
    )
      return false;
  }
  return true;
}

function relRect(el, base, w, h) {
  if (!el || el.hidden) return null;
  const r = el.getBoundingClientRect();
  if (r.width <= 0 || r.height <= 0) return null;
  const rel = {
    left: r.left - base.left,
    right: r.right - base.left,
    top: r.top - base.top,
    bottom: r.bottom - base.top,
    width: r.width,
    height: r.height,
  };
  return rel.right > 0 && rel.left < w && rel.bottom > 0 && rel.top < h ? rel : null;
}
const cap = (v) => (Number.isFinite(v) ? clamp(v) : null);
const q1 = (v) => (Number.isFinite(v) ? Math.round(v) : NaN);
const q2 = (v) => (Number.isFinite(v) ? Math.round(v / 2) * 2 : NaN);
const SHUTTER_MS = 320;
const spans = {
  ra: [0, 62],
  rv: [44, 176],
  lv: [40, 154],
  la: [39, 83],
  leg: [375, 610],
  inter: [2630, 2680],
  sym: [0, 1],
};
const STATE_KEYS = {
  ra: 'right_atrium_water',
  lv: 'left_ventricle_water',
  inter: 'leg_interstitium_water',
  leg: 'leg_veins_water',
  central: 'central_veins_water',
  arteries: 'systemic_arteries_water',
  abp: 'arterial_pressure',
  sym: 'sympathetic_traffic',
};
const DIFF_SPECS = [
  { key: 'sym', label: 'Sympathetic', unit: 'au', decimals: 3, prec: 0.001, span: 1 },
  { key: 'inter', label: 'Leg interstitium', unit: 'mL', decimals: 1, prec: 0.1, span: 50 },
  { key: 'map', label: 'Mean pressure', unit: 'mmHg', decimals: 1, prec: 0.1, basePrec: 2, span: 60 },
  { key: 'hr', label: 'Heart rate', unit: 'bpm', decimals: 0, prec: 1, span: 80 },
  { key: 'leg', label: 'Leg veins', unit: 'mL', decimals: 1, prec: 0.1, span: 235 },
  { key: 'lv', label: 'Left ventricle', unit: 'mL', decimals: 1, prec: 0.1, span: 114 },
  { key: 'central', label: 'Central veins', unit: 'mL', decimals: 1, prec: 0.1, span: 120 },
  { key: 'ra', label: 'Right atrium', unit: 'mL', decimals: 1, prec: 0.1, span: 62 },
  { key: 'arteries', label: 'Systemic arteries', unit: 'mL', decimals: 1, prec: 0.1, span: 150 },
  { key: 'abp', label: 'Arterial press.', unit: 'mmHg', decimals: 1, prec: 0.1, span: 80 },
];
const RETICLES = [
  ['sym', 'sym'],
  ['ra', 'ra'],
  ['heart', 'lv'],
  ['vein', 'leg'],
  ['legs', 'inter'],
];
const POOL_RETICLES = ['inter', 'lv', 'arteries', 'central', 'leg', 'ra'];
const ANATOMY_DIFF_KEYS = new Set(['ra', 'lv', 'inter', 'leg', 'sym']);
const travelCache = new WeakMap();

function signed(v, decimals = 1) {
  if (!Number.isFinite(v)) return '—';
  const abs = Math.abs(v).toFixed(decimals);
  if (Number(abs) === 0) return '0' + (decimals > 0 ? '.' + '0'.repeat(decimals) : '');
  return (v > 0 ? '+' : '-') + abs;
}

function rawSym(f) {
  if (f.clip.traffic) {
    const i = at(f.clip.traffic.t, f.t);
    if (i >= 0 && Number.isFinite(f.clip.traffic.value[i])) return f.clip.traffic.value[i];
  }
  const v = f.clip.sym?.[f.index];
  return Number.isFinite(v) ? v : f.sym;
}

function frame(clip, s) {
  const t = s.t,
    index = at(clip.t, t),
    i = at(clip.observations.available, t);
  const masked = (s.bedside || s.mode === 'twin') && !s.unveil;
  const f = {
    clip,
    t,
    index,
    hr: clip.observations.hr[i],
    map: clip.observations.map[i],
    masked,
    lent: !!s.bedside,
    reserve: s.reserves?.[clip === s.clip ? 0 : 1] || 0,
    departure: !!s.departure,
    maskMix: masked ? 1 : 0,
    diffMode: false,
    diff: null,
    fault: s.fault,
    travel: {},
    maxima: s.maxima,
  };
  if (s.bedside && masked) return f;
  for (const [key, [min, max]] of Object.entries(spans)) f[key] = cap((clip[key][index] - min) / (max - min));
  if (clip.traffic) {
    const ti = at(clip.traffic.t, t);
    if (ti >= 0) f.sym = clip.traffic.value[ti] ?? f.sym;
  }
  f.withhold = t < 300 || (s.mode === 'twin' && !s.applied && !s.unveil);
  if (s.view === 1 && !s.graph && !f.masked) {
    if (!travelCache.has(clip)) {
      const rows = {};
      for (const [k, arr] of Object.entries(clip.flow)) {
        let sum = 0;
        rows[k] = arr.map((v, j) => (j ? (sum += Math.asinh(v / 6) * (clip.t[j] - clip.t[j - 1])) : 0));
      }
      travelCache.set(clip, rows);
    }
    for (const [k, arr] of Object.entries(clip.flow))
      f.travel[k] = travelCache.get(clip)[k][index] + Math.asinh((arr[index] || 0) / 6) * (t - clip.t[index]);
  }
  return f;
}

function readout(f, key, unit = 'mL', decimals = 1) {
  return fixed(f.clip[key]?.[f.index], decimals) + ' <small>' + unit + '</small>';
}

function twinValue(f, c, key, atBaseline) {
  if (key === 'hr') return atBaseline && Number.isFinite(c?.observed?.bpm) ? c.observed.bpm : f.hr;
  if (key === 'map')
    return atBaseline && Number.isFinite(c?.observed?.pressure) ? c.observed.pressure : f.map;
  if (key === 'sym')
    return atBaseline && Number.isFinite(c?.state?.sympathetic_traffic)
      ? c.state.sympathetic_traffic
      : rawSym(f);
  const sk = STATE_KEYS[key];
  if (atBaseline && sk && Number.isFinite(c?.state?.[sk])) return c.state[sk];
  return f.clip[key]?.[f.index];
}

function twinDiff(f0, f1, s) {
  const atBaseline = Math.abs(s.t - 300) < 0.001;
  const ids = s.belief.twins;
  const cA = s.belief.cases[ids[0]],
    cB = s.belief.cases[ids[1]];
  const rows = [];
  for (const spec of DIFF_SPECS) {
    const a = twinValue(f0, cA, spec.key, atBaseline),
      b = twinValue(f1, cB, spec.key, atBaseline);
    if (!Number.isFinite(a) || !Number.isFinite(b)) continue;
    const prec = atBaseline && spec.basePrec ? spec.basePrec : spec.prec;
    const delta = b - a;
    const beyond = Math.abs(delta) >= prec;
    const score = Math.abs(delta) / spec.span;
    const dispDec = beyond
      ? spec.decimals
      : spec.decimals === 0
        ? 1
        : spec.key === 'map' && atBaseline
          ? 1
          : spec.decimals + 1;
    rows.push({
      ...spec,
      a,
      b,
      delta,
      prec,
      beyond,
      score,
      strength: 0,
      deltaStr: `${signed(delta, dispDec)} ${spec.unit}`,
      aStr: `${fixed(a, spec.decimals)} ${spec.unit}`,
      bStr: `${fixed(b, spec.decimals)} ${spec.unit}`,
    });
  }
  rows.sort((x, y) => (y.beyond !== x.beyond ? (y.beyond ? 1 : -1) : y.score - x.score));
  const maxBeyondScore = Math.max(0, ...rows.filter((r) => r.beyond).map((r) => r.score));
  const diff = {
    ra: 0,
    la: 0,
    rv: 0,
    lv: 0,
    inter: 0,
    leg: 0,
    sym: 0,
    pools: new Map(),
  };
  for (const row of rows) {
    if (!row.beyond || maxBeyondScore <= 0) {
      row.strength = 0;
      continue;
    }
    const rankFrac = row.score / maxBeyondScore;
    const scaleFrac = clamp(row.score / 0.08, 0, 1);
    row.strength = clamp(0.65 * rankFrac + 0.35 * scaleFrac, 0, 1);
    if (row.strength <= 0) continue;
    if (ANATOMY_DIFF_KEYS.has(row.key)) diff[row.key] = row.strength;
    if (f0.clip.pools && row.key in f0.clip.pools) diff.pools.set(row.key, row.strength);
  }
  return { diff, rows };
}

function shutterHtml(rows, s, enter) {
  const maxScore = Math.max(0.0001, ...rows.map((r) => r.score));
  const list = rows
    .map((r) => {
      const half = r.score > 0 ? clamp((r.score / maxScore) * 50, r.beyond ? 3 : 1.5, 50) : 0;
      const barStyle =
        r.delta >= 0
          ? `left:50%;width:${half.toFixed(1)}%`
          : `left:${(50 - half).toFixed(1)}%;width:${half.toFixed(1)}%`;
      const cls = r.beyond ? 'diff-row diff-beyond' : 'diff-row diff-within';
      const title = `A: ${r.aStr} · B: ${r.bStr} · ${r.beyond ? 'exceeds' : 'within ≤'} ${r.prec} ${r.unit}`;
      const val = r.beyond ? r.deltaStr : `${r.deltaStr} ≤${r.prec}`;
      return `<div class="${cls}" title="${title}"><span class="diff-name">${r.label}</span><span class="diff-bar"><i style="${barStyle}"></i></span><span class="diff-val">${val}</span></div>`;
    })
    .join('');

  const ids = s.belief.twins;
  const histA = s.belief.cases[ids[0]].history.filter(([t]) => t <= s.t);
  const histB = s.belief.cases[ids[1]].history.filter(([t]) => t <= s.t);
  const differsAt = (k) =>
    !histA[k] || !histB[k] || histA[k][0] !== histB[k][0] || histA[k][1] !== histB[k][1];
  const fmtHist = (hist) =>
    hist
      .map(([t, p], k) => {
        const step = `${t} s ${p}`;
        return differsAt(k) ? `<em class="diff-step-diff">${step}</em>` : `<span>${step}</span>`;
      })
      .join(' → ');
  const history =
    histA.length || histB.length
      ? `<div class="diff-history"><h4 class="diff-hist-head">Withheld posture history</h4><p class="diff-hist-row"><b class="diff-hist-id">A</b> ${fmtHist(histA)}</p><p class="diff-hist-row"><b class="diff-hist-id">B</b> ${fmtHist(histB)}</p></div>`
      : '';

  return `<div class="twin-shutter${enter ? ' shutter-enter' : ''}"><div class="diff-head">B − A · Difference<span>Largest first</span></div><div class="diff-list">${list}</div>${history}</div>`;
}

function tags(s, f, w) {
  const mobile = w < 620;
  const m = (k) => readout(f, k, 'mL', k === 'ra' && s.fault ? 4 : 1);
  if (s.graph) {
    if (s.graph === 'systems')
      return s.structure.systems.map((a, i) => [
        a.id,
        i < 7 ? 0.025 : 0.76,
        0.14 + (i % 7) * 0.11,
        a.id + ' · ' + (mobile ? '' : a.name),
        a.holds ? a.holds + ' held' : '',
        a.holds ? 1 : 0,
        'systems',
        a.id,
      ]);
    return [
      ['brain', 0.025, 0.26, 'Brain', '', 0, 'network', 'brain'],
      ['left_ventricle', 0.78, 0.38, 'Left ventricle', '', 0, 'network', 'left_ventricle'],
      ['lung', 0.025, 0.7, 'Lung', '', 0, 'network', 'lung'],
      ['leg_veins', 0.78, 0.73, 'Leg veins', '', 0, 'network', 'leg_veins'],
    ];
  }
  if (s.view === 3)
    return [
      ['sym', 0.78, 0.21, 'Sympathetic', fixed(rawSym(f), 3) + ' <small>au</small>', 0, 'sym'],
      ['heart', 0.78, 0.39, 'Left ventricle', m('lv'), 0, 'lv'],
      ['renal', 0.78, 0.57, 'Glomerular', m('kidney'), 0, 'kidney'],
      ['legs', 0.78, 0.75, 'Leg interstitium', m('inter'), 0, 'inter'],
      ['ra', 0.025, mobile ? 0.57 : 0.5, 'Right atrium', m('ra'), s.fault ? 2 : 0, 'ra'],
      ['vein', 0.025, mobile ? 0.75 : 0.72, 'Leg veins', m('leg'), 0, 'leg'],
    ].filter((_, i) => !(mobile && i === 2));
  if (s.view === 1)
    return [
      ['pv', 0.79, 0.21, 'Pulm. vein', m('pv'), 0, 'pv'],
      ['arteries', 0.79, 0.39, 'Arteries', m('arteries'), 0, 'arteries'],
      ['kidney', 0.79, 0.57, 'Glomerular', m('kidney'), 0, 'kidney'],
      ['inter', 0.79, 0.75, 'Interstitial', m('inter'), 0, 'inter'],
      ['ra', 0.025, mobile ? 0.57 : 0.5, 'Right atrium', m('ra'), s.fault ? 2 : 0, 'ra'],
      ['leg', 0.025, mobile ? 0.75 : 0.72, 'Leg veins', m('leg'), 0, 'leg'],
    ];
  const p = s.phase,
    clip = s.clips[p],
    time = p === 'loop' ? (s.t + 10) % 50 : Math.min(600, s.t),
    j = clip ? at(clip.t, time) : 0;
  if (p === 'volume' && f.withhold) return [];
  if (p === 'volume')
    return [
      ['end', 0.78, 0.25, 'Approx. model', '64 <small>paths</small>', 3, 'belief'],
      ['axis', 0.78, 0.72, 'Window', '300 <small>s</small>', 0, 'belief'],
    ];
  if (p === 'drift')
    return [
      ['head', 0.78, 0.25, 'Δ Sodium', fixed(clip.sodium[j] - clip.sodium[0], 4), 2, 'probe'],
      ['head', 0.78, 0.72, 'Δ Chloride', fixed(clip.chloride[j] - clip.chloride[0], 4), 0, 'probe'],
    ];
  return [
    ['head', 0.78, 0.25, 'LV water', fixed(clip.lv[j]) + ' <small>mL</small>', 0, 'probe'],
    ['head', 0.78, 0.72, 'LV pressure', fixed(clip.lvp[j]) + ' <small>mmHg</small>', 0, 'probe'],
  ];
}

function vitals(f, s) {
  if (s.graph) return '';
  const loop = s.view === 2 && s.phase !== 'volume';
  const metrics = loop
    ? []
    : [
        ['Heart rate', fixed(f.hr, 0), 'bpm'],
        ['Mean pressure', fixed(f.map, 0), 'mmHg'],
      ];
  if (loop) {
    const t = s.phase === 'loop' ? (s.t + 10) % 50 : Math.min(600, s.t),
      clip = s.clips[s.phase],
      j = at(clip.t, t);
    metrics.push(
      ['Probe', fixed(t, 1), 's'],
      [s.phase === 'loop' ? 'Cardiac phase' : 'Breath phase', fixed(clip.phase[j], 2), 'cycle'],
    );
  }
  return (
    '<div class="vitals">' +
    metrics
      .map(
        ([l, v, u], i) =>
          `<div class="vital ${i ? 'rec-secondary' : 'rec-primary'}">${l}<br><strong>${v}</strong> <small>${u}</small></div>`,
      )
      .join('') +
    '</div>'
  );
}

function twin(f, i, s) {
  const id = s.belief?.twins[i];
  const c = s.belief?.cases[id];
  const atBaseline = Math.abs(s.t - 300) < 0.001;
  const rawBpm = atBaseline && Number.isFinite(c?.observed?.bpm) ? c.observed.bpm : f.hr;
  const rawMap = atBaseline && Number.isFinite(c?.observed?.pressure) ? c.observed.pressure : f.map;
  const bpm = s.unveil ? rawBpm : q1(rawBpm);
  const map = s.unveil ? rawMap : q2(rawMap);
  const sideCls = i === 0 ? 'twin-a' : 'twin-b';
  const head = s.unveil && !s.bedside ? `${i ? 'B' : 'A'} · ${id.toUpperCase()}` : `MASK ${i ? 'B' : 'A'}`;
  return `<div class="twin ${sideCls}">${head}<strong class="rec-primary">${fixed(bpm, 0)} <small>bpm</small></strong><strong class="rec-alt">${fixed(map, s.unveil ? 1 : 0)} <small>mmHg</small></strong></div>`;
}

export function optics(s, click) {
  const div = $('optics'),
    scene = new T.Scene(),
    camera = new T.OrthographicCamera(-12, 12, 6, -6, 0.1, 100);
  const renderer = new T.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  div.appendChild(renderer.domElement);
  camera.position.set(0, 0, 26);
  camera.lookAt(0, 0, 0);
  const key = new T.DirectionalLight(0xffedd3, 2.1),
    rim = new T.DirectionalLight(0x9edfed, 2.3);
  key.position.set(-5, 10, 6);
  rim.position.set(7, 2, -6);
  scene.add(new T.HemisphereLight(0xe2f6ff, 0x94aba3, 1.6), key, rim);
  const models = new Map(),
    ray = new T.Raycaster();
  let figures = [],
    w,
    h,
    zoom = 1,
    angle = 0,
    tilt = 0,
    ox = 0,
    oy = 0,
    drag = null,
    prev = '',
    prior = null,
    prevPath = '',
    pose = '',
    aspect;
  let changed = true,
    target = 1,
    scale = 1;
  let maskMix = (s.bedside || s.mode === 'twin') && !s.unveil ? 1 : 0,
    shutterStart = null,
    shutterFrom = maskMix,
    shutterTo = maskMix,
    lastMode = s.mode,
    lastUnveil = s.unveil,
    justUnveiled = false;
  let hoveredLeader = null,
    focusedLeader = null,
    activeLeader = null;
  let lastCorridors = [],
    chrome = null,
    chromeDirty = true,
    pendingChromeRecheck = true,
    lastChromeSig = -1,
    inDraw = false;

  function attachFraming() {
    if (window.sanctum && window.sanctum.framing !== framing) {
      window.sanctum.framing = framing;
    }
  }

  document.fonts?.ready?.then(() => {
    chromeDirty = true;
    pendingChromeRecheck = true;
    changed = true;
  });

  function setActiveLeader(id) {
    const next = id || null;
    if (activeLeader === next) return;
    activeLeader = next;
    for (const g of $('leaders').querySelectorAll('g[data-leader]')) {
      g.classList.toggle('is-active', Boolean(next) && g.dataset.leader === next);
    }
  }

  function syncShutter(now = performance.now()) {
    const paired = s.bedside || s.mode === 'twin';
    const want = paired && !s.unveil ? 1 : 0;
    if (s.mode !== lastMode) {
      maskMix = want;
      shutterFrom = want;
      shutterTo = want;
      shutterStart = null;
      justUnveiled = false;
      lastMode = s.mode;
      lastUnveil = s.unveil;
      chromeDirty = true;
      pendingChromeRecheck = true;
      changed = true;
      return;
    }
    if (s.unveil !== lastUnveil) {
      const reduced = Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
      if (!paired || reduced) {
        maskMix = want;
        shutterFrom = want;
        shutterTo = want;
        shutterStart = null;
        justUnveiled = false;
      } else {
        shutterFrom = maskMix;
        shutterTo = want;
        shutterStart = now;
        justUnveiled = !lastUnveil && s.unveil;
      }
      lastUnveil = s.unveil;
      chromeDirty = true;
      pendingChromeRecheck = true;
      changed = true;
    }
  }

  function resize() {
    if (w === div.clientWidth && h === div.clientHeight) return;
    w = div.clientWidth;
    h = div.clientHeight;
    aspect = h > 0 ? w / h : 1;
    renderer.setSize(w, h, false);
    chromeDirty = true;
    pendingChromeRecheck = true;
    changed = true;
  }
  const defaults = () => {
    angle = s.view === 3 ? -0.18 : s.view === 1 ? -0.19 : -0.44;
    tilt = s.view === 2 ? 0.53 : s.view === 1 ? 0.15 : 0.016;
    zoom = 1;
    changed = true;
  };
  function reset() {
    defaults();
    sync();
  }
  function model(i) {
    const subject = s.belief?.twins[i],
      clip = subject && s.clips[clipKey(subject, s.action)];
    let k =
      s.graph || s.view + '-' + i + (s.view === 2 ? s.phase + (s.phase === 'volume' ? s.action : '') : '');
    if (!models.has(k)) {
      let obj;
      if (s.graph) obj = network(s.structure, s.graph === 'systems');
      else if (s.view === 1) obj = apparatus(s.clip, s.structure);
      else if (s.view === 3) obj = anatomy();
      else
        obj = phase(
          s.phase,
          s.phase === 'volume' ? clip : s.clips[s.phase],
          s.belief.cases[subject],
          s.action,
        );
      if (s.view === 3 && !s.graph) {
        const peerKey = '3-' + (i ? 0 : 1);
        obj.bounds = models.get(peerKey)?.bounds || computeVisualBounds(obj.group);
      } else {
        obj.bounds = computeVisualBounds(obj.group);
      }
      models.set(k, obj);
    }
    return models.get(k);
  }
  function sync() {
    resize();
    syncShutter();
    attachFraming();
    queueMicrotask(attachFraming);
    const dual = s.mode === 'twin';
    const key = s.view + '-' + s.mode + '-' + s.phase + '-' + s.graph + '-' + s.action;
    if (key !== pose) {
      for (let item of figures) scene.remove(item.group);
      figures = Array.from({ length: dual ? 2 : 1 }, (_, i) => model(i));
      for (let item of figures) scene.add(item.group);
      defaults();
      pose = key;
      target = 1;
      scale = 1;
      hoveredLeader = null;
      focusedLeader = null;
      setActiveLeader(null);
      changed = true;
    }
    prev = '';
    prior = null;
    prevPath = '';
    chromeDirty = true;
    pendingChromeRecheck = true;
    changed = true;
  }
  function measureChrome() {
    const base = div.getBoundingClientRect();
    const hud = $('hud');
    const labelsEl = $('labels');
    let leftLabelRight = 0,
      rightLabelLeft = w,
      hasLeftLabel = false,
      hasRightLabel = false;
    if (labelsEl && labelsEl.children.length) {
      for (const child of labelsEl.children) {
        const lr = relRect(child, base, w, h);
        if (!lr) continue;
        if (lr.left + lr.width / 2 < w / 2) {
          hasLeftLabel = true;
          if (lr.right > leftLabelRight) leftLabelRight = lr.right;
        } else {
          hasRightLabel = true;
          if (lr.left < rightLabelLeft) rightLabelLeft = lr.left;
        }
      }
    }
    return {
      upper: relRect($('upper'), base, w, h),
      selector: relRect(document.querySelector('.selector'), base, w, h),
      viewOpts: relRect($('viewOptions'), base, w, h),
      stageRight: relRect($('stageRight'), base, w, h),
      shutter: relRect(hud?.querySelector('.twin-shutter'), base, w, h),
      stamp: relRect(hud?.querySelector('.twin-stamp'), base, w, h),
      twinA: relRect(hud?.querySelector('.twin-a'), base, w, h),
      twinB: relRect(hud?.querySelector('.twin-b'), base, w, h),
      vitals: relRect(hud?.querySelector('.vitals'), base, w, h),
      leftLabelRight,
      rightLabelLeft,
      hasLeftLabel,
      hasRightLabel,
    };
  }
  function chromeSignature() {
    const hud = $('hud');
    const labelsEl = $('labels');
    return (
      (hud?.querySelector('.twin-shutter') ? 1 : 0) |
      (hud?.querySelector('.twin-a') ? 2 : 0) |
      (hud?.querySelector('.twin-stamp') ? 4 : 0) |
      (hud?.querySelector('.vitals') ? 8 : 0) |
      (labelsEl?.children.length ? 16 : 0)
    );
  }
  function computeCorridors(dual, ch, extents) {
    if (s.bedside && !dual) {
      const padX = Math.round(w * 0.06);
      const padY = Math.round(h * 0.055);
      return [makeCorridor(padX, w - padX, padY, h - padY)];
    }
    const edgePad = Math.max(18, Math.round(w * 0.02));
    if (dual) {
      let bottomY = s.bedside ? Math.round(h * 0.94) : w <= 720 ? h - 14 : h - 56;
      const bottomShutter = Boolean(s.unveil && ch.shutter && ch.shutter.width > w * 0.6);
      if (bottomShutter) {
        bottomY = Math.min(bottomY, Math.floor(ch.shutter.top) - 8);
      }
      if (!s.bedside) {
        if (ch.selector) bottomY = Math.min(bottomY, Math.floor(ch.selector.top) - 12);
        if (ch.viewOpts && ch.viewOpts.top > h - 60) {
          bottomY = Math.min(bottomY, Math.floor(ch.viewOpts.top) - 8);
        }
        if (ch.stageRight && ch.stageRight.top > h - 60) {
          bottomY = Math.min(bottomY, Math.floor(ch.stageRight.top) - 8);
        }
      }

      let left0, right0;
      if (s.unveil && w > 720 && !bottomShutter) {
        const shutterHalfW = ch.shutter
          ? Math.max(w / 2 - ch.shutter.left, ch.shutter.right - w / 2, ch.shutter.width / 2)
          : Math.min(310, w * 0.34) / 2;
        const centerClear = Math.ceil(shutterHalfW) + 16;
        left0 = edgePad;
        right0 = Math.floor(w / 2 - centerClear);
      } else if (!s.unveil && w > 720) {
        const centerPad = Math.max(18, Math.round(w * 0.025));
        right0 = Math.floor(w / 2 - centerPad);
        left0 = Math.max(edgePad, Math.round(w * (s.bedside ? 0.11 : 0.075)));
      } else {
        left0 = Math.max(10, Math.round(w * 0.03));
        right0 = Math.floor(w / 2 - 10);
      }

      let topY;
      if (s.bedside) {
        topY = Math.round(h * (s.unveil ? 0.075 : 0.06));
        if (!s.unveil && w > 720) {
          const stampBottom = ch.stamp ? Math.ceil(ch.stamp.bottom) : Math.round(h * 0.05) + 28;
          topY = Math.max(topY, stampBottom + 12);
        }
      } else {
        const upperBottom = ch.upper ? Math.ceil(ch.upper.bottom) : 40;
        topY = Math.max(44, upperBottom + 12);
        if (!s.unveil && ch.stamp) {
          topY = Math.max(topY, Math.ceil(ch.stamp.bottom) + 10);
        }
      }

      const twinBottom =
        ch.twinA || ch.twinB
          ? Math.ceil(Math.max(ch.twinA?.bottom || 0, ch.twinB?.bottom || 0))
          : s.bedside
            ? Math.round(h * 0.05) + 78
            : h < 440
              ? 124
              : 132;
      const twinRight = ch.twinA
        ? Math.ceil(ch.twinA.right)
        : Math.round(w * 0.022) + (s.bedside ? 108 : 132);

      if (s.view !== 3 || s.graph) {
        if (left0 < twinRight + 8) {
          topY = Math.max(topY, twinBottom + 12);
        }
      } else {
        const availW = Math.max(1, right0 - left0);
        const availH = Math.max(1, bottomY - topY);
        const cx0 = (left0 + right0) / 2;
        const e0 = extents[0];
        const fit = e0 ? Math.min(availW / e0.rw, availH / e0.rh) : 0;
        const estW = e0 ? e0.rw * fit : 0;
        const estH = e0 ? e0.rh * fit : 0;
        const headLeft = cx0 - 0.14 * estW;
        const shoulderLeft = cx0 - 0.28 * estW;
        const shoulderTop = topY + 0.165 * estH;
        if (headLeft < twinRight + 14) {
          topY = Math.max(topY, twinBottom + 10);
        } else if (shoulderLeft < twinRight + 8 && shoulderTop < twinBottom + 10) {
          topY = Math.max(topY, Math.ceil(twinBottom + 10 - 0.165 * estH));
        }
      }

      if (bottomY - topY < 80) {
        topY = Math.max(s.bedside ? 16 : 44, bottomY - 80);
      }
      const left1 = w - right0;
      const right1 = w - left0;
      return [makeCorridor(left0, right0, topY, bottomY), makeCorridor(left1, right1, topY, bottomY)];
    }

    const mobile = w < 620;
    const upperBottom = ch.upper ? Math.ceil(ch.upper.bottom) : 40;
    const topY = Math.max(44, upperBottom + 12);
    let bottomY = w <= 720 ? h - 14 : h - 56;
    if (ch.selector) {
      bottomY = Math.min(bottomY, Math.floor(ch.selector.top) - 12);
    }

    const vitalsRight = ch.vitals
      ? Math.ceil(ch.vitals.right)
      : !s.graph
        ? Math.round(w * 0.022) + (mobile ? 112 : 136)
        : 0;
    const hasLeftCols = Boolean(s.graph) || s.view === 1 || s.view === 3;
    const fallbackLeftLabel = hasLeftCols
      ? Math.max(12, Math.round(w * 0.025)) +
        (s.graph === 'systems' && w > 740 ? 196 : Math.min(142, Math.round(w * 0.165)))
      : 0;
    const leftChromeRight = Math.max(
      vitalsRight,
      fallbackLeftLabel,
      ch.hasLeftLabel ? Math.ceil(ch.leftLabelRight) : 0,
    );
    let leftX = Math.max(edgePad, leftChromeRight + 12);

    const rightFx = s.graph === 'systems' ? 0.76 : s.view === 1 && !s.graph ? 0.79 : 0.78;
    const fallbackRightLabel = Math.min(Math.round(w * rightFx), w - (mobile ? 116 : 168));
    const rightChromeLeft = ch.hasRightLabel
      ? Math.min(Math.floor(ch.rightLabelLeft), fallbackRightLabel)
      : fallbackRightLabel;
    let rightX = Math.min(w - edgePad, rightChromeLeft - 22);

    if (rightX - leftX < Math.min(180, w * 0.42)) {
      leftX = edgePad;
      rightX = w - edgePad;
    }
    return [makeCorridor(leftX, rightX, topY, bottomY)];
  }
  function applyFraming(corridors, extents, frames) {
    let fitPpu = Infinity;
    for (let i = 0; i < figures.length; i++) {
      const c = corridors[i],
        e = extents[i];
      fitPpu = Math.min(fitPpu, c.width / e.rw, c.height / e.rh);
    }
    if (!Number.isFinite(fitPpu) || fitPpu <= 0) fitPpu = 1;
    const worldH = h / fitPpu / (zoom * scale);
    camera.top = worldH / 2;
    camera.bottom = -worldH / 2;
    camera.left = (-worldH * aspect) / 2;
    camera.right = -camera.left;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();

    figures.forEach((item, i) => {
      const c = corridors[i],
        e = extents[i];
      item.group.rotation.set(tilt, angle, 0, 'XYZ');
      const posX = (c.cx / w - 0.5) * worldH * aspect - e.rcx;
      const posY = (0.5 - c.cy / h) * worldH - e.rcy;
      item.group.position.set(posX, posY, 0);
      item.update(frames[i], aspect);
      item.group.updateMatrixWorld(true);
    });
    lastCorridors = corridors;
  }
  function projectBox(item) {
    let left = Infinity,
      right = -Infinity,
      top = Infinity,
      bottom = -Infinity;
    const pts = item.bounds || [];
    for (let i = 0; i < pts.length; i++) {
      V.copy(pts[i]).applyMatrix4(item.group.matrixWorld).project(camera);
      const sx = ((V.x + 1) * w) / 2;
      const sy = ((1 - V.y) * h) / 2;
      if (sx < left) left = sx;
      if (sx > right) right = sx;
      if (sy < top) top = sy;
      if (sy > bottom) bottom = sy;
    }
    if (!Number.isFinite(left)) {
      return { left: 0, right: 0, top: 0, bottom: 0, cx: 0, cy: 0, width: 0, height: 0 };
    }
    return {
      left,
      right,
      top,
      bottom,
      cx: (left + right) / 2,
      cy: (top + bottom) / 2,
      width: right - left,
      height: bottom - top,
    };
  }
  function framing() {
    if (
      !inDraw &&
      figures.length &&
      (div.clientWidth !== w ||
        div.clientHeight !== h ||
        lastCorridors.length !== figures.length ||
        changed)
    ) {
      draw(0, true);
    }
    const r = div.getBoundingClientRect();
    const opticsRect = {
      left: r.left,
      top: r.top,
      right: r.right,
      bottom: r.bottom,
      width: r.width,
      height: r.height,
    };
    if (!w || !h || !figures.length) {
      return { width: w || 0, height: h || 0, opticsRect, corridors: [], projectedBoxes: [] };
    }
    return {
      width: w,
      height: h,
      opticsRect,
      corridors: lastCorridors.map((c) => ({ ...c })),
      projectedBoxes: figures.map((item) => projectBox(item)),
    };
  }
  function project(obj, point) {
    V.set(...point)
      .applyMatrix4(obj.group.matrixWorld)
      .project(camera);
    return [Math.round(((V.x + 1) * w) / 2), Math.round(((1 - V.y) * h) / 2)];
  }
  function overlay(frames, dirty, diffData) {
    if (s.bedside && frames.length === 1) {
      if ($('hud').childNodes.length) {
        $('hud').replaceChildren();
        $('leaders').replaceChildren();
        $('labels').replaceChildren();
      }
      return;
    }
    const f = frames[0],
      dual = frames.length > 1,
      probe = s.view === 2 && s.phase !== 'volume';
    let key =
      frames.map((z) => z.index + ':' + at(z.clip.observations.available, z.t)).join('/') +
      '|' +
      s.mode +
      '|' +
      s.view +
      '|' +
      s.phase +
      '|' +
      s.graph +
      '|' +
      s.unveil +
      '|' +
      s.applied +
      '|' +
      s.fault +
      '|' +
      (s.fault && s.t >= s.clip.end ? 1 : 0) +
      '|' +
      s.bedside;
    if (probe || s.view === 3 || (dual && s.unveil)) key += ':' + Math.floor(s.t * 20);
    if (!dirty && key === prev) return;
    prev = key;

    let hudCore = dual ? frames.map((a, i) => twin(a, i, s)).join('') : vitals(f, s);
    let rendered = hudCore;
    const statusEl = $('stageStatus');
    if (dual) {
      if (statusEl) {
        statusEl.textContent = '';
        statusEl.hidden = true;
        statusEl.classList.remove('alarm');
      }
      if (!s.unveil) {
        const stamp = '<div class="twin-stamp">Masked · 1 bpm · 2 mmHg precision</div>';
        hudCore += stamp;
        rendered = hudCore;
      } else if (diffData) {
        hudCore += shutterHtml(diffData.rows, s, false);
        rendered = justUnveiled
          ? frames.map((a, i) => twin(a, i, s)).join('') + shutterHtml(diffData.rows, s, true)
          : hudCore;
      }
    } else if (statusEl) {
      let status = '';
      if (s.fault) status = s.t >= s.clip.end ? 'No admissible step' : 'NC 112 · Right atrium drain';
      else if (s.view === 2 && s.phase === 'volume' && f.withhold) status = 'Awaiting 300 s evidence';
      else if (s.view === 1 && !s.graph) status = '30 pools · 138 holds';
      statusEl.textContent = status;
      statusEl.hidden = !status;
      statusEl.classList.toggle('alarm', Boolean(s.fault && status));
    }
    if (hudCore !== prior || justUnveiled) {
      $('hud').innerHTML = rendered;
      prior = hudCore;
      justUnveiled = false;
    }

    let path = '';
    let labels = '';
    let renderedLeaders = null;
    if (dual) {
      hoveredLeader = null;
      focusedLeader = null;
      activeLeader = null;
      if (!s.unveil) {
        path = `<path d="M${Math.round(w / 2)} 78 V${Math.max(78, h - 52)}" stroke="#7798916b" stroke-dasharray="3 6"/>`;
      } else if ((s.view === 3 || s.view === 1) && !s.graph && diffData) {
        const alpha = clamp(1 - maskMix, 0, 1);
        if (alpha > 0.02) {
          const entries =
            s.view === 3
              ? RETICLES.map(([anchorKey, diffKey]) => [anchorKey, Number(diffData.diff[diffKey]) || 0])
              : POOL_RETICLES.map((k) => [k, diffData.diff.pools?.get(k) || 0]);
          for (const fig of figures) {
            let topStrength = 0;
            for (const [anchorKey, strength] of entries) {
              if (fig.anchors[anchorKey] && strength > topStrength) topStrength = strength;
            }
            for (const [anchorKey, strength] of entries) {
              if (strength < 0.15) continue;
              const anchor = fig.anchors[anchorKey];
              if (!anchor) continue;
              const [x, y] = project(fig, anchor);
              if (x < 0 || y < 0 || x > w || y > h) continue;
              if (strength >= 0.5 && strength >= topStrength - 0.01) {
                const outerOp = (0.96 * alpha).toFixed(2);
                const innerOp = (0.58 * alpha).toFixed(2);
                const dotOp = (0.98 * alpha).toFixed(2);
                path +=
                  `<rect x="${x - 9}" y="${y - 9}" width="18" height="18" fill="none" stroke="${colors[1]}" stroke-width="1.6" opacity="${outerOp}"/>` +
                  `<rect x="${x - 5}" y="${y - 5}" width="10" height="10" fill="none" stroke="${colors[1]}" stroke-width="1" opacity="${innerOp}"/>` +
                  `<circle cx="${x}" cy="${y}" r="2.2" fill="${colors[1]}" opacity="${dotOp}"/>`;
              } else {
                const op = ((0.3 + 0.5 * strength) * alpha).toFixed(2);
                path +=
                  `<rect x="${x - 5}" y="${y - 5}" width="10" height="10" fill="none" stroke="${colors[1]}" stroke-width="1.1" opacity="${op}"/>` +
                  `<circle cx="${x}" cy="${y}" r="1.3" fill="${colors[1]}" opacity="${op}"/>`;
              }
            }
          }
        }
      }
    } else {
      const mobile = w < 620;
      const rows = tags(s, f, w);
      renderedLeaders = new Set();
      let leftIdx = 0,
        rightIdx = 0;
      for (let tagIdx = 0; tagIdx < rows.length; tagIdx++) {
        const [name, fx, fy, title, val, highlight, detail, id] = rows[tagIdx];
        const anchor = figures[0].anchors[name];
        if (!anchor) continue;
        const [x, y] = project(figures[0], anchor);
        if (x < 0 || y < 0 || x > w || y > h) continue;
        const right = fx > 0.5;
        const bx = right
          ? Math.min(Math.round(w * fx), w - (mobile ? 116 : 168))
          : Math.max(12, Math.round(w * fx));
        const by = Math.round(h * fy);
        const end = right
          ? bx - 10
          : bx + (s.graph === 'systems' && w > 740 ? 196 : Math.min(142, Math.round(w * 0.165)));
        const rowIdx = right ? rightIdx++ : leftIdx++;
        const offset = 16 + (rowIdx % 4) * 7;
        const elbow = right
          ? x < end - 12
            ? clamp(end - offset, x + 6, end - 6)
            : Math.round((x + end) / 2)
          : x > end + 12
            ? clamp(end + offset, end + 6, x - 6)
            : Math.round((x + end) / 2);
        const d = Math.abs(y - by) <= 2 ? `M${x} ${y} H${end}` : `M${x} ${y} H${elbow} V${by} H${end}`;
        const color = colors[highlight || 0];
        const dash = highlight === 3 ? ' stroke-dasharray="4 3"' : '';
        const cls = highlight === 1 ? 'hot' : highlight === 2 ? 'alarm' : highlight === 3 ? 'model' : '';
        const leaderId = `${name}:${detail}:${id || tagIdx}`;
        const isActive = Boolean(activeLeader) && activeLeader === leaderId;
        renderedLeaders.add(leaderId);
        path += `<g class="leader${cls ? ' ' + cls : ''}${isActive ? ' is-active' : ''}" data-leader="${leaderId}"><path class="leader-line" d="${d}" stroke="${color}"${dash} fill="none"/><circle class="leader-dot" cx="${x}" cy="${y}" r="1.8" fill="${color}"/></g>`;
        const valHtml = val
          ? highlight === 3
            ? `<strong class="model-val">${val}</strong>`
            : `<strong>${val}</strong>`
          : '';
        labels += `<button class="label${cls ? ' ' + cls : ''}" data-leader="${leaderId}" data-focus="${detail}" data-code="${id || ''}" style="left:${bx}px;top:${by}px">${title}${valHtml}</button>`;
      }
    }
    if (path !== prevPath) {
      $('leaders').innerHTML = path;
      prevPath = path;
    }
    if (renderedLeaders) {
      if (hoveredLeader && !renderedLeaders.has(hoveredLeader)) hoveredLeader = null;
      if (focusedLeader && !renderedLeaders.has(focusedLeader)) focusedLeader = null;
      if (activeLeader && !renderedLeaders.has(activeLeader)) {
        setActiveLeader(hoveredLeader || focusedLeader);
      }
    }
    const labelsEl = $('labels');
    if (labelsEl.innerHTML !== labels) {
      const prevFocused = labelsEl.contains(document.activeElement)
        ? document.activeElement.closest('button.label')?.dataset.leader || null
        : null;
      labelsEl.innerHTML = labels;
      if (prevFocused) {
        const match = Array.from(labelsEl.children).find((el) => el.dataset.leader === prevFocused);
        if (match) match.focus({ preventScroll: true });
        else if (focusedLeader === prevFocused) {
          focusedLeader = null;
          setActiveLeader(hoveredLeader);
        }
      }
    }
  }
  function draw(dt, force = false) {
    resize();
    attachFraming();
    if (!w || !h || !figures.length) return false;
    const now = performance.now();
    syncShutter(now);
    let shutterActive = false;
    if (shutterStart !== null) {
      const p = clamp((now - shutterStart) / (s.bedside ? 680 : SHUTTER_MS), 0, 1);
      const eased = 1 - Math.pow(1 - p, 3);
      maskMix = shutterFrom + (shutterTo - shutterFrom) * eased;
      shutterActive = true;
      if (p >= 1) {
        maskMix = shutterTo;
        shutterFrom = shutterTo;
        shutterStart = null;
      }
    }
    const dirty = changed || shutterActive || Math.abs(target - scale) > 0.0002;
    if (!dirty && !force) return false;
    inDraw = true;
    try {
      scale += (target - scale) * Math.min(1, dt * 0.012);
      if (Math.abs(scale - target) < 0.0002) scale = target;
      const dual = figures.length === 2;
      const extents = figures.map((item) => rotatedExtents(item.bounds, tilt, angle));
      if (chromeDirty || !chrome) {
        chrome = measureChrome();
        chromeDirty = false;
      }
      let corridors = computeCorridors(dual, chrome, extents);

      const frames = figures.map((_, i) =>
        frame(i === 0 ? s.clip : s.bedside ? s.peer : s.clips[clipKey('novel_01', s.action)], s),
      );
      const diffData = dual && s.unveil ? twinDiff(frames[0], frames[1], s) : null;
      for (const f of frames) {
        f.maskMix = dual || s.bedside ? maskMix : 0;
        if (dual && s.unveil && diffData) {
          f.masked = false;
          f.diffMode = true;
          f.diff = diffData.diff;
        } else {
          f.masked = (s.bedside || dual) && !s.unveil;
          f.diffMode = false;
          f.diff = null;
        }
      }

      applyFraming(corridors, extents, frames);
      renderer.render(scene, camera);
      overlay(frames, dirty, diffData);

      const sig = chromeSignature();
      if (pendingChromeRecheck || sig !== lastChromeSig) {
        pendingChromeRecheck = false;
        lastChromeSig = sig;
        const nextChrome = measureChrome();
        const nextCorridors = computeCorridors(dual, nextChrome, extents);
        chrome = nextChrome;
        if (!corridorsClose(corridors, nextCorridors)) {
          applyFraming(nextCorridors, extents, frames);
          renderer.render(scene, camera);
          overlay(frames, true, diffData);
        }
      }
      changed = false;
      return true;
    } finally {
      inDraw = false;
    }
  }
  div.addEventListener('pointerdown', (e) => {
    drag = [e.clientX, e.clientY];
    ox = angle;
    oy = tilt;
    div.setPointerCapture(e.pointerId);
  });
  div.addEventListener('pointermove', (e) => {
    if (drag) {
      angle = ox + (e.clientX - drag[0]) * 0.009;
      tilt = clamp(oy + (e.clientY - drag[1]) * 0.009, -1.45, 1.45);
      changed = true;
    }
  });
  div.addEventListener('pointerup', (e) => {
    if (drag && Math.hypot(e.clientX - drag[0], e.clientY - drag[1]) < 4 && figures.length === 1) {
      const box = div.getBoundingClientRect();
      ray.setFromCamera(
        { x: (2 * (e.clientX - box.left)) / w - 1, y: 1 - (2 * (e.clientY - box.top)) / h },
        camera,
      );
      for (let type of ['pick', 'nodes', 'vessels']) {
        const rec = figures[0][type];
        if (!rec) continue;
        const hit = ray.intersectObject(rec.mesh, false)[0];
        if (!hit) continue;
        let obj = rec.list[hit.instanceId];
        if (type === 'vessels') click(obj);
        else click(type === 'pick' ? 'holds' : s.graph === 'systems' ? 'systems' : 'network', obj.id);
        break;
      }
    }
    drag = null;
  });
  div.addEventListener('pointercancel', () => (drag = null));
  div.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      zoom = clamp(zoom * Math.exp(-e.deltaY * 0.001), 0.58, 2.8);
      changed = true;
    },
    { passive: false },
  );
  div.ondblclick = reset;
  $('reset').onclick = reset;
  const labelsEl = $('labels');
  const onLabelEnter = (e) => {
    const b = e.target?.closest?.('button.label');
    if (!b) return;
    hoveredLeader = b.dataset.leader || null;
    setActiveLeader(hoveredLeader);
  };
  const onLabelLeave = (e) => {
    const b = e.target?.closest?.('button.label');
    if (!b) return;
    if (e.relatedTarget instanceof Node && b.contains(e.relatedTarget)) return;
    if (hoveredLeader === (b.dataset.leader || null)) {
      hoveredLeader = null;
      setActiveLeader(focusedLeader);
    }
  };
  labelsEl.addEventListener('pointerover', onLabelEnter);
  labelsEl.addEventListener('mouseover', onLabelEnter);
  labelsEl.addEventListener('pointerout', onLabelLeave);
  labelsEl.addEventListener('mouseout', onLabelLeave);
  labelsEl.addEventListener('focusin', (e) => {
    const b = e.target?.closest?.('button.label');
    if (!b) return;
    focusedLeader = b.dataset.leader || null;
    setActiveLeader(focusedLeader);
  });
  labelsEl.addEventListener('focusout', (e) => {
    const b = e.target?.closest?.('button.label');
    if (!b) return;
    if (e.relatedTarget instanceof Node && b.contains(e.relatedTarget)) return;
    if (focusedLeader === (b.dataset.leader || null)) {
      focusedLeader = null;
      setActiveLeader(hoveredLeader);
    }
  });
  labelsEl.onclick = (e) => {
    const b = e.target.closest('button');
    if (b) click(b.dataset.focus, b.dataset.code);
  };
  return { sync, draw, reset, renderer, framing };
}
