import * as T from 'three';
import { anatomy } from './anatomy.js';
import { apparatus, network } from './apparatus.js';
import { phase } from './phase.js';
import { $, at, fixed, clamp, clipKey } from './instruments.js';

// Hue table (DESIGN.md): 0 recorded teal, 1 attention/diff/held amber, 2 fault vermilion, 3 approx. model ice-cyan
const colors = ['#79e1c9', '#efb956', '#ff7856', '#b8d8eb'];
const V = new T.Vector3();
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
      changed = true;
    }
  }

  function resize() {
    if (w === div.clientWidth && h === div.clientHeight) return;
    w = div.clientWidth;
    h = div.clientHeight;
    aspect = w / h;
    renderer.setSize(w, h, false);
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
      models.set(k, obj);
    }
    return models.get(k);
  }
  function sync() {
    resize();
    syncShutter();
    const dual = s.mode === 'twin';
    const key = s.view + '-' + s.mode + '-' + s.phase + '-' + s.graph + '-' + s.action;
    if (key !== pose) {
      for (let item of figures) scene.remove(item.group);
      figures = Array.from({ length: dual ? 2 : 1 }, (_, i) => model(i));
      for (let item of figures) scene.add(item.group);
      defaults();
      pose = key;
      target = s.bedside
        ? 1
        : s.mode === 'forge'
          ? 0.89
          : dual
            ? s.view === 3
              ? 0.94
              : s.view === 1 && !s.graph
                ? 1
                : 0.86
            : 1;
      hoveredLeader = null;
      focusedLeader = null;
      setActiveLeader(null);
      changed = true;
    }
    prev = '';
    prior = null;
    prevPath = '';
    changed = true;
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
    scale += (target - scale) * Math.min(1, dt * 0.012);
    if (Math.abs(scale - target) < 0.0002) scale = target;
    const dual = figures.length === 2;
    const dualApp = dual && s.view === 1 && !s.graph;
    let worldH;
    let dualAppCx = 0;
    let dualAppCy = 0;
    if (dualApp) {
      const appHalfW = 5.0;
      const appHalfH = 5.05;
      if (w >= 720) {
        const edgePad = Math.max(18, Math.round(w * 0.02));
        const shutterHalfW = Math.min(310, w * 0.34) / 2;
        const midPad = 14;
        const leftMin = edgePad;
        const leftMax = w / 2 - shutterHalfW - midPad;
        const availW = Math.max(120, leftMax - leftMin);
        dualAppCx = (leftMin + leftMax) / 2;
        const topY = h < 440 ? 136 : 148;
        const bottomY = h - 52;
        const availH = Math.max(120, bottomY - topY);
        dualAppCy = (topY + bottomY) / 2;
        const fitPpu = Math.min(availW / (2 * appHalfW), availH / (2 * appHalfH));
        worldH = h / fitPpu / (zoom * scale);
      } else {
        const topY = 120;
        const bottomY = h - 52;
        const availH = Math.max(120, bottomY - topY);
        dualAppCx = w * 0.26;
        dualAppCy = (topY + bottomY) / 2;
        const fitPpu = Math.min((w * 0.44) / (2 * appHalfW), availH / (2 * appHalfH));
        worldH = h / fitPpu / (zoom * scale);
      }
    } else {
      worldH = Math.max(
        s.view === 3 ? 11.55 : s.view === 2 ? 11.3 : 12.25,
        ((s.view === 3 ? 11 : s.view === 2 ? 16 : 18) / aspect) * (dual ? 1.54 : 1),
      );
      if (w < 620 && s.view === 3 && !s.bedside) worldH = Math.max(12.8, (9.1 / aspect) * (dual ? 1.5 : 1));
      if (s.bedside) worldH = Math.max(11.85, (dual ? 12.4 : 6.75) / aspect);
      worldH /= zoom * scale;
    }
    camera.top = worldH / 2;
    camera.bottom = -worldH / 2;
    camera.left = (-worldH * aspect) / 2;
    camera.right = -camera.left;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();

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
    figures.forEach((item, i) => {
      const f = frames[i];
      item.group.rotation.set(tilt, angle, 0, 'XYZ');
      if (dualApp) {
        const screenX = i === 0 ? dualAppCx : w - dualAppCx;
        const posX = (screenX / w - 0.5) * worldH * aspect;
        const posY = (0.5 - dualAppCy / h) * worldH;
        item.group.position.set(posX, posY, 0);
      } else {
        const x = dual ? (s.view === 3 ? (i ? 0.755 : 0.245) : i ? 0.77 : 0.23) : 0.5;
        item.group.position.set((x - 0.5) * worldH * aspect, s.bedside ? (dual ? -0.62 : -0.12) : 0.26, 0);
      }
      item.update(f, aspect);
      item.group.updateMatrixWorld(true);
    });
    renderer.render(scene, camera);
    overlay(frames, dirty, diffData);
    changed = false;
    return true;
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
  return { sync, draw, reset, renderer };
}
