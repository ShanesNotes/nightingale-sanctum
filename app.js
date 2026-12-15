import { optics } from './views.js';
import { inspect } from './forge.js';
import {
  $,
  fixed,
  clock,
  at,
  clamp,
  clipKey,
  context,
  wave,
  tape,
  tapeLayout,
  cone,
  cadence,
} from './instruments.js';

const s = {
  mode: 'bed',
  view: 3,
  phase: 'loop',
  graph: '',
  lang: false,
  bone: false,
  t: 300,
  playing: false,
  speed: 1,
  action: 'stand',
  plan: 'stand',
  fault: false,
  applied: false,
  unveil: false,
  ratio: 10,
  mark: null,
  clips: {},
  live: {},
  maxima: {},
};
let scope,
  dirty = true,
  prevTime = 0,
  last2d = -1,
  lastClock = -1,
  toastTimer,
  metrics = [],
  lastChange = 0,
  flightState = '',
  flightProgress = 0;
const $all = (sel) => Array.from(document.querySelectorAll(sel));
const reg = (plain, poetic) => (s.lang ? poetic : plain);
const current = (i = 0) => s.belief.cases[s.belief.twins[i]];
const actionName = (a) => (a === 'passive_observation' ? 'wait' : a);
const pretty = (a) => a[0].toUpperCase() + a.slice(1);
const ehtml = (t) => String(t).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
const get = async (url) => {
  const r = await fetch('/api/' + url);
  if (!r.ok) throw Error(url + ' unavailable · ' + r.status);
  return r.json();
};
const workers = {};
function load(key) {
  if (!workers[key])
    workers[key] = get('replay/' + key).then((c) => {
      s.clips[key] = c;
      if (c.pools) for (let name in c.pools) s.maxima[name] = Math.max(s.maxima[name] || 0, ...c[name]);
      dirty = true;
      return c;
    });
  return workers[key];
}
function notify(message) {
  $('toast').textContent = message;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => ($('toast').textContent = ''), 2800);
}
function grain() {
  const a = document.createElement('canvas');
  a.width = 224;
  a.height = 224;
  const c = a.getContext('2d'),
    p = c.createImageData(224, 224);
  for (let i = 0; i < p.data.length; i += 4) {
    const v = Math.random() * 255;
    p.data[i] = p.data[i + 1] = p.data[i + 2] = v;
    p.data[i + 3] = 255;
  }
  c.putImageData(p, 0, 0);
  $('shell').style.setProperty('--grain', 'url(' + a.toDataURL() + ')');
}
function setPlay(on) {
  if (s.mode === 'arena' && !s.applied && on) {
    applyPlan();
    return;
  }
  s.playing = on;
  lastChange = performance.now();
  if (on && s.t >= s.clip.end) s.t = s.fault ? 507 : s.mode === 'arena' ? 300 : 0;
  const halted = !on && s.fault && s.t >= s.clip.end;
  $('motion').textContent = on ? 'Running' : halted ? 'Fault' : 'Paused';
  $('status').classList.toggle('playing', on);
  $('status').classList.toggle('fault', halted);
  $('play').setAttribute('aria-label', on ? 'Pause' : 'Play');
  $('play').innerHTML =
    '<svg viewBox="0 0 24 24"><path fill="currentColor" stroke="none" d="' +
    (on ? 'M5 4h5v16H5zM14 4h5v16h-5z' : 'M5 3v18l16-9z') +
    '"/></svg>';
  dirty = true;
}
function revisionLabel() {
  if (s.graph)
    return (
      'Whole body <em>/</em> ' +
      (s.graph === 'systems'
        ? s.structure.systems.length + ' systems · ' + s.structure.arrows.length + ' arrows'
        : s.structure.sites.length + ' sites · ' + s.structure.networks.length + ' links')
    );
  if (s.view === 2 && s.phase !== 'volume')
    return s.phase === 'loop' ? 'NC 42 <em>/</em> Cardiac loop' : 'NC 110 <em>/</em> Breath + salt';
  if (s.fault) return 'GP 04 <em>/</em> B1 · Head-down → stand';
  if (s.mode === 'arena')
    return (
      'GP 19 <em>/</em> ' + (s.unveil ? 'Debrief' : 'Twin mask') + ' · ' + (s.applied ? s.action : 'Baseline')
    );
  return (
    'GP 19 <em>/</em> Novel 03 <em>/</em> ' +
    (s.view === 2
      ? '64 · Approximate'
      : s.t < 305
        ? s.clip.events.findLast((e) => e.t <= s.t)?.legs.replace('horizontal', 'flat') || 'flat'
        : s.action === 'wait'
          ? 'Flat · Wait'
          : s.action)
  );
}
function setView(n) {
  s.view = n;
  s.graph = '';
  if (n === 2) s.phase = s.mode === 'arena' ? 'volume' : 'loop';
  if (s.fault && n === 2) {
    s.phase = 'loop';
    notify('Independent NC 42 probe · B1 remains on the tape');
  }
  reflect();
}
function setMode(m) {
  if (s.mode === m) return;
  if (s.fault || s.mode === 'arena' || m === 'arena') {
    s.action = s.plan = 'stand';
    s.t = 300;
    s.applied = false;
    s.fault = false;
    s.unveil = false;
    setPlay(false);
  }
  s.mode = m;
  s.graph = '';
  if (s.view === 2) s.phase = m === 'arena' ? 'volume' : 'loop';
  reflect();
}
function testButtons() {
  const ranks = current().rank;
  return `<div class="tests">
 <div class="bayHead" title="Action ranking by Expected Information Gain (EIG)">${reg('Test selection', 'Praxis')}</div>
 <div class="choice"><div class="bank">${ranks.map((r, i) => `<button data-plan="${actionName(r.action)}" class="key" title="${r.kind} · utility ${fixed(r.utility, 4)}">${pretty(actionName(r.action))}</button>`).join('')}</div></div>
 <div class="readSlot"><span id="testType"></span><button id="rank" title="View action ranking · Expected Information Gain (EIG)"></button></div>
 </div><button id="apply" class="apply key">Apply</button>`;
}
const bayFasteners = () =>
  '<i class="fastener fastener-bay f-tl" aria-hidden="true"></i>' +
  '<i class="fastener fastener-bay f-tr" aria-hidden="true"></i>' +
  '<i class="fastener fastener-bay f-bl" aria-hidden="true"></i>' +
  '<i class="fastener fastener-bay f-br" aria-hidden="true"></i>';
function rig() {
  const arena = s.mode === 'arena';
  const faultLabel = reg(
    '<span class="fault-mark">●</span> Drain fault',
    '<span class="fault-mark">B1</span> Fault',
  );
  const faultTitle = 'B1 Fault (NC 112) · right atrium drains to solver stop';
  $('bay').innerHTML = `${bayFasteners()}
 <div class="bayHead">${reg('Belief model', 'Theoria')}${s.lang ? '<span class="cap" title="Schema ng.belief/1">ng.belief/1</span>' : ''}</div>
 <div class="monitor coneBox">
  <div class="controlRow"><span class="caps" id="coneCaption"></span><span class="approx">Approximate</span></div>
  <span id="coneInfo"></span><canvas id="cone" title="Inspect particle paths · Δ leg interstitial water (mL)"></canvas>
  <button class="controlRow measure" id="horizon" title="Standing challenge Cₜ · 0–30 s median blood pressure drop (mmHg) · approximate"><span><span id="coneMetric"></span><span class="faint" id="coneUnits"></span></span><strong class="model-val" id="estimate"></strong><svg viewBox="0 0 24 24"><path d="M9 4l8 8-8 8"/></svg></button>
 </div>
 ${arena ? `<button class="phys" id="unveil" aria-pressed="${s.unveil}"><i class="rocker"></i>${s.unveil ? 'Mask State' : 'Unveil State'}</button>` : `<div class="lensRow"><button class="key" id="lens" title="2 × 2 Memory lens · compare retrieval and belief-flow memory ablation">${reg('Model memory', '2 × 2 &nbsp; Memory lens')}</button><button id="fault" class="key" title="${faultTitle}">${faultLabel}</button></div>`}
 <div class="divider"></div>
 ${testButtons()}
 ${arena ? `<div class="lensRow"><span class="cap">Near match · synthetic</span><button class="key" id="fault" title="${faultTitle}">${faultLabel}</button></div>` : ''}`;
  if (arena)
    $('unveil').onclick = () => {
      s.unveil = !s.unveil;
      reflect();
    };
  else $('lens').onclick = () => matrix();
  $('fault').onclick = enterFault;
  $('apply').onclick = applyPlan;
  $('rank').onclick = ranking;
  $('cone').onclick = $('horizon').onclick = () => beliefPanel();
  for (const b of $all('[data-plan]'))
    b.onclick = () => {
      s.plan = b.dataset.plan;
      planDisplay();
      dirty = true;
    };
  planDisplay();
}
function planDisplay() {
  for (const b of $all('[data-plan]')) b.setAttribute('aria-pressed', b.dataset.plan === s.plan);
  $('testType').textContent = reg(
    s.plan === 'wait' ? 'Waiting Test' : 'Question Test',
    s.plan === 'wait' ? 'Diakrisis · wait' : 'Diakrisis · ask',
  );
  const row = current().rank.find((r) => actionName(r.action) === s.plan);
  $('rank').innerHTML = reg('Info gain', 'EIG') + ' <b>' + fixed(row.eig, 3) + '</b> ↗';
  $('apply').textContent = 'Apply ' + s.plan;
  updateModel();
}
function updateModel() {
  if (!$('cone')) return;
  $('rank').hidden = s.t < 300;
  $('lens')?.toggleAttribute('disabled', s.t < 300);
  const gate = s.t < 300,
    dual = s.mode === 'arena',
    pre = dual && !s.applied && !s.unveil;
  const q = current().quantiles.pressure_fall;
  $('coneInfo').textContent = gate || pre ? '' : reg('Leg tissue water change · mL', 'Δ Leg interstitium · mL');
  $('coneCaption').textContent = gate
    ? reg('Opens at 300 s', 'Await t₀ · 300 s')
    : pre
      ? 'Baseline masked'
      : (dual ? 'A + B' : '64 paths') + ' · ' + s.plan;
  $('coneMetric').textContent = gate
    ? 'No evidence yet'
    : pre
      ? 'Two histories'
      : dual
        ? reg('Stand drop A/B', 'Cₜ · stand')
        : reg('Stand pressure drop', 'Cₜ · pressure fall');
  $('estimate').style.whiteSpace = 'nowrap';
  $('estimate').classList.toggle('twin-est', Boolean(dual && !gate && !pre));
  $('coneUnits').textContent = gate
    ? reg('At ', 'As of ') + clock(s.t, false)
    : pre
      ? 'Apply to compare'
      : dual
        ? '0–30 s median'
        : reg('0–30 s median', '0–30 s · median');
  if (gate || pre) $('estimate').textContent = '—';
  else
    $('estimate').innerHTML =
      (dual
        ? [current(), current(1)].map((c) => fixed(c.quantiles.pressure_fall.median, 1)).join(' / ')
        : fixed(q.median, 2)) + ' <small>mmHg</small>';
  if (gate || pre) {
    const [c, w, h] = context($('cone'));
    c.fillStyle = '#a3bfb5';
    c.font = '12px Plex';
    c.textAlign = 'center';
    c.fillText(pre ? '61 bpm   /   100 mmHg' : 'Prediction held', w / 2, h / 2);
  } else cone($('cone'), current(), s.plan, dual ? current(1) : null, 1);
}
function enterFault() {
  if (s.mode === 'arena') s.mode = 'bed';
  s.fault = true;
  s.unveil = true;
  s.graph = '';
  s.view = 1;
  s.t = 509.727;
  s.speed = 1;
  s.playing = false;
  reflect();
}
function faultControls() {
  const c = s.clip;
  $('bay').innerHTML = `${bayFasteners()}<div class="bayHead" title="B1 Fault · NC 112">${reg('Atrium drain fault', 'Fault replay')}<span class="cap">NC 112</span></div>
 <div class="monitor coneBox"><div class="controlRow"><b class="alarm">B1 · RIGHT ATRIUM</b><span>mL</span></div>
 <canvas id="faultPlot" style="width:100%;height:172px;flex:none"></canvas>
 <div class="controlRow"><strong id="raValue" class="alarm"></strong><span id="stopState"></span></div></div>
 <div class="cap">Jump to accepted edge</div>
 <div class="bank choice">${c.t
   .slice(-4)
   .map((t, i) => `<button class="key" data-step="${t}">${fixed(t, 2)}</button>`)
   .join('')}</div>
 <div class="medium">Head-down → stand at 510 s. The right atrium drains from 50.2427 to 0.000887 mL. The solver stops at revision 108379.</div>
 <button class="key" id="reason">Inspect fault</button>
 <button class="apply key" id="jump">Replay jump</button>
 <button class="phys" id="exitFault">Return to GP 19</button>`;
  for (let b of $all('[data-step]')) b.onclick = () => seek(+b.dataset.step);
  $('reason').onclick = () => focus('ra');
  $('jump').onclick = () => {
    s.t = 509.727;
    s.speed = 1;
    reflect();
    setPlay(true);
  };
  $('exitFault').onclick = () => {
    s.fault = false;
    s.unveil = false;
    s.t = 300;
    s.action = s.plan = 'stand';
    s.applied = false;
    s.playing = false;
    reflect();
  };
}
function drawFault() {
  if (!$('faultPlot')) return;
  const [c, w, h] = context($('faultPlot')),
    clip = s.clip,
    i = at(clip.t, s.t),
    start = clip.t.length - 4;
  $('raValue').textContent = fixed(clip.ra[i], clip.ra[i] < 1 ? 6 : 3);
  $('stopState').textContent = i === clip.t.length - 1 ? 'NoAdmissibleStep' : 'rev ' + clip.rev[i];
  for (let j = start; j <= i; j++) {
    const x = ((j - start + 0.5) * w) / 4,
      v = clip.ra[j],
      top = h - 5 - (v * (h - 24)) / 60;
    c.fillStyle = j === i ? '#ff7856' : '#5d8f8a';
    c.fillRect(x - w * 0.079, top, w * 0.158, h - 2 - top);
    c.fillStyle = j === i ? '#ff7856' : '#b4d2ce';
    c.textAlign = 'center';
    c.font = '11px Plex';
    c.fillText(fixed(v, v < 1 ? 4 : 2), x, top - 9);
  }
}
function forgeControls() {
  $('bay').innerHTML =
    `${bayFasteners()}<div class="bayHead">Builder’s Forge<span class="cap">Freeze · G</span></div>
 <div class="monitor" id="forgeMetric"></div>
 <div id="forgeChoices">${[
   ['systems', 'Systems', s.structure.systems.length],
   ['holds', 'Holds', s.structure.holds.length],
   ['arrows', 'Arrows', s.structure.arrows.length],
   ['tickets', 'Tickets', s.tickets.length],
 ]
   .map(([k, l, n]) => `<button class="key" data-open="${k}">${n} ${l}</button>`)
   .join('')}</div>
 <div class="divider"></div><div class="bayHead">Split-core cadence<span class="cap">Study</span></div>
 <div class="dialRow">
 <button class="knob" role="slider" aria-label="Cadence ratio" aria-valuemin="1" aria-valuemax="100" title="Drag, scroll or use arrow keys"><i></i></button>
 <div><div class="controlRow cap"><b id="ratio"></b> Cardiac / Lung</div><canvas class="ticks" id="ticks"></canvas><div class="cap">Renal / Metabolic</div></div>
 </div><button id="cadence" class="phys">Inspect schedule</button>`;
  for (let b of $all('[data-open]')) b.onclick = () => inspector(b.dataset.open);
  const knob = document.querySelector('.knob');
  function adjust(v) {
    s.ratio = clamp(Math.round(v), 1, 100);
    knob.style.setProperty('--angle', -135 + (270 * (s.ratio - 1)) / 99 + 'deg');
    knob.setAttribute('aria-valuenow', s.ratio);
    $('ratio').textContent = s.ratio + '×';
    cadence($('ticks'), s.ratio, s.t);
  }
  let drag = null;
  knob.onpointerdown = (e) => {
    knob.setPointerCapture(e.pointerId);
    drag = [e.clientX, e.clientY, s.ratio];
  };
  knob.onpointermove = (e) => {
    if (drag) adjust(drag[2] + e.clientX - drag[0] - e.clientY + drag[1]);
  };
  knob.onpointerup = (e) => {
    if (drag && e.clientX === drag[0] && e.clientY === drag[1]) adjust(s.ratio === 100 ? 1 : s.ratio + 1);
    drag = null;
  };
  knob.onwheel = (e) => {
    e.preventDefault();
    adjust(s.ratio - Math.sign(e.deltaY));
  };
  knob.onkeydown = (e) => {
    if (['ArrowRight', 'ArrowUp', 'ArrowLeft', 'ArrowDown', 'Home', 'End'].includes(e.key)) {
      e.preventDefault();
      e.stopPropagation();
      adjust(
        e.key === 'End'
          ? 100
          : e.key === 'Home'
            ? 1
            : s.ratio + (['ArrowRight', 'ArrowUp'].includes(e.key) ? 1 : -1),
      );
    }
  };
  adjust(s.ratio);
  hardware();
  $('cadence').onclick = () =>
    paper(
      'Split-core cadence',
      `<h3>${s.ratio} fast evaluations per slow evaluation</h3><p>Schedule study only. The upper strip counts cardiac and pulmonary evaluations. The lower strip samples renal and metabolic work once every ${s.ratio} fast ticks. The first slow tick aligns with the first fast tick.</p><p>A 100-tick window would issue ${Math.ceil(100 / s.ratio)} slow evaluations instead of 100. This control changes the diagram only. It cannot establish speedup, accuracy or conservation. The recording and Rust solver are untouched.</p>`,
    );
}
function hardware() {
  if (!$('forgeMetric')) return;
  const host = s.live.host?.data,
    gpu = s.live.gpu?.data,
    git = s.live.git?.data;
  const meter = (title, v, max, text) =>
    `<div class="meter-row"><div class="controlRow"><span>${title}</span><b class="mint">${text || 'No link'}</b></div><div class="barslot"><div style="width:${Number.isFinite(v) ? (100 * v) / max : 0}%"></div></div></div>`;
  $('forgeMetric').innerHTML =
    `<button class="controlRow" id="hardware"><b class="forge-head">MAIN · ${git?.head?.slice(0, 8) || '…'}</b> Live log ↗</button>
 ${meter('BEELINK · CPU', host?.cpu, 100, host ? fixed(host.cpu, 1) + '%' : '')}
 ${meter('RAM', host?.used, host?.total, host ? fixed(host.used, 1) + ' / ' + fixed(host.total, 1) + ' GiB' : '')}
 ${meter('RYZEN · GPU', gpu?.util, 100, gpu ? fixed(gpu.util, 0) + '% · ' + fixed(gpu.temp, 0) + '°C' : '')}
 <button class="controlRow" id="worktrees"><span>${git?.worktrees.length ?? '—'} worktrees</span><span class="mint">PRs / Frontier ↗</span></button>`;
  $('hardware').onclick = () => inspector('live', 'host');
  $('worktrees').onclick = () => inspector('live', 'frontier');
}
async function poll() {
  try {
    const d = await get('live');
    for (let [k, v] of Object.entries(d)) if (!v.pending || !s.live[k]) s.live[k] = v;
    hardware();
    if (Object.values(d).some((r) => r.pending)) return setTimeout(poll, 1000);
  } catch {
    if (s.mode === 'forge') notify('Telemetry unavailable');
  }
  setTimeout(poll, s.mode === 'forge' ? 3900 : 20000);
}
function applyPlan() {
  if (s.phase === 'volume' && s.view === 2) scope.reset();
  s.action = s.plan;
  s.applied = true;
  s.t = 304.5;
  s.playing = true;
  if (s.view === 2) s.phase = 'volume';
  reflect();
  notify((s.action === 'wait' ? 'Waiting test' : 'Question test') + ' · ' + pretty(s.action) + ' at 305 s');
}
function dismissFlight() {
  flightState = 'dismissed';
  try {
    localStorage.setItem('sanctum-flight', 'dismissed');
  } catch {}
  updateFlight();
}
function updateFlight() {
  for (const el of $all('.flight-target')) {
    el.classList.remove('flight-target');
    if ('baseTitle' in el.dataset) {
      if (el.dataset.baseTitle) el.setAttribute('title', el.dataset.baseTitle);
      else el.removeAttribute('title');
      delete el.dataset.baseTitle;
    }
  }
  if (flightState === 'dismissed' || flightState === 'done') return;
  if (s.fault) {
    flightState = 'done';
    try {
      localStorage.setItem('sanctum-flight', 'done');
    } catch {}
    return;
  }
  if (s.mode === 'arena') {
    flightProgress = Math.max(flightProgress, 1);
    if (s.applied) flightProgress = Math.max(flightProgress, 2);
    if (s.applied && s.unveil) flightProgress = Math.max(flightProgress, 3);
  }
  let target = null,
    text = '';
  if (s.mode !== 'arena') {
    if (flightProgress >= 3 && $('fault')) {
      target = $('fault');
      text = '4/4 · ' + reg('Drain fault', 'B1 Fault');
    } else {
      target = document.querySelector('[data-mode="arena"]');
      text = '1/4 · Twin Mask';
    }
  } else if (!s.applied) {
    target = $('apply');
    text = '2/4 · Apply Stand';
  } else if (!s.unveil) {
    target = $('unveil');
    text = '3/4 · Unveil State';
  } else {
    target = $('fault');
    text = '4/4 · ' + reg('Drain fault', 'B1 Fault');
  }
  if (target) {
    target.dataset.baseTitle = target.getAttribute('title') || '';
    target.classList.add('flight-target');
    target.title = target.dataset.baseTitle
      ? `First flight ${text} · ${target.dataset.baseTitle} · Esc to dismiss`
      : `First flight ${text} · Esc to dismiss`;
  }
}
function reflect() {
  s.clip = s.fault ? s.clips.B1 : s.clips[clipKey('novel_03', s.action)];
  s.t = clamp(s.t, s.fault ? 507 : s.mode === 'arena' ? 300 : 0, s.clip.end);
  for (let key of ['view', 'mode', 'speed'])
    for (let b of $all('[data-' + key + ']'))
      b.setAttribute('aria-pressed', String(s[key]) === b.dataset[key]);
  $('lang').setAttribute('aria-pressed', s.lang);
  $('register').textContent = reg('RN', 'Φ');
  $('ledgerName').textContent = reg('Limits', 'Nēpsis');
  $('chassis').setAttribute('aria-pressed', s.bone);
  $('shell').classList.toggle('bone', s.bone);
  $('finish').textContent = s.bone ? 'Bone' : 'Vigil';
  $('source').innerHTML = revisionLabel();
  const options = $('viewOptions');
  let items = [];
  if (s.view === 2) {
    items =
      s.mode === 'arena'
        ? [['volume', '64 · Δ water', 'Cₜ · 64 approximate water rollout paths']]
        : [
            ['loop', 'Cardiac'],
            ['drift', 'Salt + breath'],
            ...(s.fault
              ? []
              : [['volume', reg('64 paths', 'Cₜ · 64'), 'Cₜ · 64 approximate water rollout paths']]),
          ];
  } else if (s.mode === 'forge')
    items = [
      ['', 'Slice'],
      ['systems', 'Systems'],
      ['sites', 'Sites'],
    ];
  else
    items = s.fault
      ? [['ra', 'RA detail']]
      : s.mode === 'arena'
        ? [['debrief', 'Compare']]
        : s.view === 1
          ? [
              ['holds', s.structure.holds.length + ' seals'],
              ['balance', 'Closure'],
            ]
          : [['vitals', reg('Observation', 'Kept light')]];
  if (s.mode === 'arena') items.push(['gym', 'Agent gym']);
  options.innerHTML = items
    .map(
      ([k, v, tip]) =>
        `<button class="opt ${(s.view === 2 ? s.phase : s.graph) === k ? 'active' : ''}" data-opt="${k}"${tip ? ` title="${tip}"` : ''}>${v}</button>`,
    )
    .join('');
  for (const b of options.children)
    b.onclick = () => {
      let k = b.dataset.opt;
      if (k === 'gym') gym();
      else if (s.view === 2) {
        s.phase = k;
        reflect();
      } else if (s.mode === 'forge') {
        s.graph = k;
        reflect();
      } else if (k === 'debrief') comparison();
      else if (k === 'vitals') chart(s.clip.observations, 'GP 19 · Novel 03');
      else focus(k);
    };
  if (s.mode === 'forge') forgeControls();
  else if (s.fault) faultControls();
  else rig();
  $('tapeKey').textContent = s.fault
    ? 'B1 · 510 s jump'
    : s.mode === 'arena'
      ? 'GP 19 · paired histories'
      : reg('Known at cursor', 'as_of(t)') + ' · 305 s fork';
  $('tapeKey').title = 'as_of(t) · observations available at the replay cursor; maneuver fork at 305 s';
  $('restore').disabled = !s.mark;
  scope.sync();
  setPlay(s.playing);
  updateFlight();
  dirty = true;
}

function openDrawer(title) {
  setPlay(false);
  const drawer = $('drawer');
  drawer.querySelector('h2').textContent = title;
  $('content').replaceChildren();
  $('content').scrollTop = 0;
  if (!drawer.open) drawer.showModal();
  return $('content');
}
function paper(title, html) {
  openDrawer(title).innerHTML = '<div class="paper">' + html + '</div>';
}
function inspector(start, id) {
  inspect(openDrawer('Builder’s Forge · Engine inspector'), s, start, id);
}
function table(head, rows) {
  return (
    '<div style="overflow:auto"><table><thead><tr>' +
    head.map((a) => '<th>' + a + '</th>').join('') +
    '</tr></thead><tbody>' +
    rows.map((r) => '<tr>' + r.map((a) => '<td>' + a + '</td>').join('') + '</tr>').join('') +
    '</tbody></table></div>'
  );
}
function focus(key, id) {
  if (['systems', 'network', 'tickets', 'holds', 'arrows', 'live'].includes(key)) return inspector(key, id);
  if (key === 'belief') return beliefPanel();
  if (key === 'balance') {
    paper(
      'I10 · Closure',
      `<p>Maximum recorded residual divided by the permitted bound across the entire replay. A ratio above one exceeds the bound. This checks the synthetic recording, without establishing physiological accuracy.</p>${table(
        ['Quantity', 'Residual / bound'],
        Object.entries(s.clip.closure).map(([k, v]) => [k, v.toExponential(4)]),
      )}`,
    );
    return;
  }
  if (key === 'probe') return sources();
  if (key === 'sym' && s.clip.traffic) {
    const f = s.clip.traffic,
      i = at(f.t, s.t);
    return paper(
      'Sympathetic traffic',
      '<p>Arbitrary units, sampled at accepted steps in samples.npy. Last sample in each 50 ms bin, limited to the replay instant.</p>' +
        table(
          ['Sample (s)', 'Activity · au'],
          Array.from({ length: Math.min(i + 1, 24) }, (_, j) => [
            fixed(f.t[i - j], 6),
            fixed(f.value[i - j], 6),
          ]),
        ),
    );
  }
  const c = s.clip,
    i = at(c.t, s.t);
  const rows = Object.entries(c.flow)
    .filter(([k]) => k.split('>').includes(key))
    .map(([k, arr]) => [k.replace('>', ' → '), fixed(arr[i], 5)]);
  const title = c.pools[key] || 'Sympathetic traffic';
  paper(
    key === 'ra' && s.fault ? 'NC 112 · Right atrium' : pretty(key),
    `<h3>${ehtml(title)}</h3><p>Accepted State at t = ${fixed(c.t[i], 9)} s · revision ${c.rev[i]}</p>
 <p><b>${fixed(c[key][i], 6)} ${c.units[key]}</b> · ${ehtml(c.title)}</p>
 ${s.fault ? `<p>The right atrium drains after an instantaneous head-down to stand command. The run stops with <code>${c.fault.kind} · ${c.fault.detail}</code> at ${c.fault.t} s. The final observation precedes this step.</p><button id="nc112">Open native-contract 112</button>` : ''}
 ${rows.length ? table(['Transfer · last interval', 'Net mL/s'], rows) : ''}
 <h3>Recent accepted edges</h3>${table(
   ['Time (s)', 'Revision', 'Value · ' + c.units[key]],
   Array.from({ length: Math.min(i + 1, 12) }, (_, j) => [
     fixed(c.t[i - j], 6),
     c.rev[i - j],
     fixed(c[key][i - j], 6),
   ]),
 )}
 <p>Every vessel uses its own linear scale from zero to the largest captured amount in the loaded cases with 13% headroom. Flow direction and relative ribbon speed use the last completed interval.</p>`,
  );
  if ($('nc112')) $('nc112').onclick = () => inspector('tickets', 'native-contract 112');
}
function matrix(selected = 3) {
  const b = s.belief,
    m = b.matrix[selected];
  paper(
    '2 × 2 · Memory ablation',
    `<p>12 held-out histories · 64 particles each. Lower mean absolute error is better. Select a row to inspect its pressure error.</p>
 ${table(
   ['Inference', 'Reference', 'Pool-only RK4 · m₃₀₀ = 0'],
   [0, 1].map((i) => [
     i ? 'Belief flow' : 'Retrieval',
     ...[i, i + 2].map(
       (j) =>
         `<button data-matrix="${j}" class="${j === selected ? 'chosen' : ''}">${b.matrix[j].name} · ${fixed(b.matrix[j].mae, 4)}</button>`,
     ),
   ]),
 )}
 <h3>${m.name}</h3>
 <p>${m.ablated ? 'Controller memory is zeroed before the five-second control pre-step. Only the physical water pools and rest-of-body balance carry through.' : 'The reference uses ' + (selected === 0 ? 'retrieved engine branches.' : 'a direct response estimate.')}</p>
 ${table(['All MAE', 'All RMSE', 'Pressure fall MAE', 'Mean floor', 'Error / floor'], [[fixed(m.mae, 4), fixed(m.rmse, 4), fixed(m.pressure, 4) + ' mmHg', fixed(b.floor, 4) + ' mmHg', fixed(m.ratio, 2) + '×']])}
 <p>The ablation also changes the prediction method. This comparison cannot isolate the effect of memory alone.</p><p><code>gp19-pilot/pilot_report.json</code> · approximate · direction only</p>`,
  );
  for (const b of $all('[data-matrix]')) b.onclick = () => matrix(+b.dataset.matrix);
}
function ranking() {
  const p = s.belief.policies;
  if (s.t < 300) return paper('Test selection', '<p>Evidence becomes available at 300 s.</p>');
  paper(
    reg('Expected information gain', 'Praxis · Diakrisis'),
    `<p>GP 19 · synthetic pilot. Checks are ranked by utility. The recorded choices are fixed at 300 s. Select a row to arm its replay.</p>
 ${[0, ...(s.mode === 'arena' && s.applied ? [1] : [])]
   .map(
     (i) =>
       `<h3>${i ? 'Mask B' : s.mode === 'arena' ? 'Mask A' : 'Novel 03'}</h3>${table(
         ['Check', 'Action kind', 'EIG', 'Utility'],
         current(i).rank.map((r) => [
           `<button data-stage="${actionName(r.action)}">${pretty(actionName(r.action))}</button>`,
           r.kind,
           fixed(r.eig, 5),
           fixed(r.utility, 5),
         ]),
       )}`,
   )
   .join('')}
 <p>Waiting receives more evidence. A posture question changes the boundary. In this pilot, EIG scores normalized variance reduction. The ranked rule’s held-out MAE was ${fixed(p.eig, 5)}, versus ${fixed(p.random, 5)} for random and ${fixed(p.wait, 5)} for waiting.</p>`,
  );
  for (let b of $all('[data-stage]'))
    b.onclick = () => {
      s.plan = b.dataset.stage;
      $('drawer').close();
      planDisplay();
    };
}
function beliefPanel(channel = 1) {
  if (s.mode === 'arena' && !s.applied && !s.unveil) return comparison();
  if (s.t < 300) return paper('Belief', '<p>The 300 s evidence window is still open.</p>');
  const p = current(),
    fields = ['pressure_fall', 'rate_rise', 'late_pressure', 'late_rate'];
  paper(
    reg('Belief · ng.belief/1', 'Theoria · Lent Light'),
    `<h3>${pretty(s.plan)} · 64 particle paths · approximate</h3>
 <p>Change in water since the 305 s branch, in mL. Every filament is one pool-only RK4 rollout. Dashed lines bound the central sample range. ${s.mode === 'arena' ? 'Silver is mask A. Pale blue is mask B.' : ''}</p>
 <div>${['Leg vein', 'Leg interstitium', 'Central vein'].map((n, i) => `<button data-channel="${i}" class="${channel === i ? 'chosen' : ''}">${n}</button>`).join('')}</div>
 <canvas id="paths"></canvas><div class="controlRow"><code id="pathRange"></code><code>Time from maneuver · seconds</code></div>
 <h3>Standing challenge · Cₜ</h3>
 <p>Independent of the selected action, the scored challenge compares a stand with waiting. Early features cover 0–30 s and late features cover 240–300 s. Each case has its own numerical floor. Here it is ${fixed(p.floor, 3)} mmHg.</p>
 ${table(
   ['Feature', '5th pct', 'Median', '95th pct'],
   fields.map((k) => [
     k.replaceAll('_', ' ') + ' · ' + (k.includes('rate') ? 'Hz' : 'mmHg'),
     ...[p.quantiles[k].q05, p.quantiles[k].median, p.quantiles[k].q95].map((v) => fixed(v, 4)),
   ]),
 )}
 <p>These projections are conditioned once, at 300 s. No new model runs during playback. Recorded sit and tilt comparisons end 33 s after the maneuver. Model paths beyond that point have no paired recording here.</p><button id="goLens">Open memory ablation</button>`,
  );
  const other = s.mode === 'arena' ? current(1) : null;
  cone($('paths'), p, s.plan, other, channel);
  const vals = [p, ...(other ? [other] : [])].flatMap((q) =>
    q.cones[s.plan].flatMap((a) => a.map((x) => x[channel])),
  );
  $('pathRange').textContent =
    'Δ ' + fixed(Math.min(...vals), 2) + ' to ' + fixed(Math.max(...vals), 2) + ' mL';
  for (let b of $all('[data-channel]')) b.onclick = () => beliefPanel(+b.dataset.channel);
  $('goLens').onclick = () => matrix();
}
function comparison() {
  if (!s.unveil) {
    paper(
      'Twin mask',
      `<p>These histories match when the clock reads 300 s at 1 bpm and 2 mmHg display resolution. Their exact observations differ. This is a synthetic near-match study, not a validated metamer pair.</p><p>Apply one check to both histories and inspect the response. Unveil State to see the withheld start histories and pool amounts.</p><button id="openState">Unveil State</button>`,
    );
    $('openState').onclick = () => {
      s.unveil = true;
      reflect();
      comparison();
    };
    return;
  }
  paper(
    'State debrief · Near match',
    `<h3>What the mask concealed</h3>
 <p>At the 300 s checkpoint the instrument shows 61 bpm and 100 mmHg on both masks. Underlying observations differ. This pair is exploratory.</p>
 ${table(['At 300 s', 'A · novel_03', 'B · novel_01'], [['Exact rate · bpm', ...s.belief.twins.map((x) => fixed(s.belief.cases[x].observed.bpm, 4))], ['Exact pressure · mmHg', ...s.belief.twins.map((x) => fixed(s.belief.cases[x].observed.pressure, 4))], ...Object.keys(current().state).map((k) => [k.replaceAll('_', ' '), fixed(current().state[k], 4), fixed(current(1).state[k], 4)])])}
 <h3>Withheld posture history</h3>
 ${[0, 1]
   .map(
     (i) =>
       '<p><b>Mask ' +
       (i ? 'B' : 'A') +
       '</b> · ' +
       current(i)
         .history.map(([t, p]) => t + ' s ' + p)
         .join(' → ') +
       '</p>',
   )
   .join('')}
 <h3>Stand versus wait · full-run teacher debrief</h3>
 ${table(
   ['Pressure fall', 'Mask A', 'Mask B'],
   [
     ['True early fall', ...[0, 1].map((i) => fixed(current(i).truth.pressure_fall, 3) + ' mmHg')],
     ['Two-step-cap floor', ...[0, 1].map((i) => fixed(current(i).floor, 3) + ' mmHg')],
   ],
 )}
 <p>The difference in the early falls is small relative to the individual numerical floors. The replay cannot prove these histories are clinically distinguishable.</p>`,
  );
}
const entries = new WeakMap();
function chart(c, title) {
  if (!entries.has(c)) entries.set(c, []);
  const log = entries.get(c);
  let active = null;
  function draw() {
    const i = at(c.available, s.t);
    const known = log
      .map((versions, id) => ({ id, item: versions.findLast((v) => v.charted <= s.t) }))
      .filter((x) => x.item);
    $('notes').innerHTML = known.length
      ? table(
          ['Care', 'Charted', 'Session note', 'Version'],
          known.map(({ id, item }) => [
            clock(item.care),
            clock(item.charted),
            ehtml(item.text),
            `<button data-amend="${id}">v${item.version} · Amend</button>`,
          ]),
        )
      : '';
    for (let b of $all('[data-amend]'))
      b.onclick = () => {
        active = log[+b.dataset.amend];
        $('noteText').value = active.findLast((v) => v.charted <= s.t).text;
        $('noteSubmit').textContent = 'Apply amendment';
        $('noteText').focus();
      };
    $('chartRows').innerHTML = table(
      ['Available', 'Pulse · bpm', 'MAP · mmHg*', 'Filtration · mL/s'],
      Array.from({ length: Math.max(0, Math.min(30, i + 1)) }, (_, k) => [
        clock(c.available[i - k]),
        fixed(c.hr[i - k], 2),
        fixed(c.map[i - k], 2),
        fixed(c.filtration[i - k], 4),
      ]),
    );
    $('asof').textContent = clock(s.t);
    active = null;
    $('noteText').value = '';
    $('noteSubmit').textContent = 'Chart note';
  }
  paper(
    reg('Chart at cursor · ', 'Chart as_of(t) · ') + title,
    `<h3>Arrived observations · <span id="asof"></span></h3>
 <input type="range" id="chartRange" min="${s.fault ? 507 : s.mode === 'arena' ? 300 : 0}" max="${s.clip.end}" step=".01" value="${s.t}" aria-label="Chart as of time">
 <p>1 Hz · synchronous replay. Readings appear at recorded availability. There is no separate network arrival log. *Pressure units follow the capture convention.</p>
 <form id="newNote"><input type="text" maxlength="240" id="noteText" required aria-label="Simulation note" placeholder="Simulation note · this session only" style="width:min(100%,460px);padding:8px;background:#112525;border:1px solid #447467;border-radius:4px"> <button id="noteSubmit">Chart note</button></form>
 <div id="notes"></div>
 <div id="chartRows"></div>`,
  );
  draw();
  $('chartRange').oninput = (e) => {
    seek(+e.target.value);
    draw();
  };
  $('newNote').onsubmit = (e) => {
    e.preventDefault();
    const text = $('noteText').value.trim();
    if (!text) return;
    if (!active) {
      active = [];
      log.push(active);
    }
    active.push({ version: active.length + 1, care: active[0]?.care ?? s.t, charted: s.t, text });
    draw();
  };
}
function sources() {
  const c = s.clip;
  paper(
    'Source log · Synthetic recordings',
    `<h3>One instrument, separate captures</h3>
 <p>The main clock scrubs the recorded patient. The independent 100 Hz strip and chart use elapsed seconds from their own admissions and stop at 600 s. No channels are spliced into State. The body drawing is a spatial guide to grouped pools. Leg interstitium has a 631 s memory in the GP 04 audit. The sympathetic trace uses accepted step samples at up to 20 Hz.</p>
 <p><b>Current replay</b> · ${ehtml(c.title)} · ${c.t.length} accepted edges. ${c.shared?.steps ? 'The first ' + c.shared.steps + ' accepted steps match the paired control.' : ''} Every quantity holds its last arrived or accepted value. Motion in the pipes encodes signed interval flow.</p>
 <p><b>Phase space</b> · NC 42 uses recorded heartbeat phase around the axle, chamber water for radius, ventricular pressure for height and leg vein change for lateral offset. Teal shows the left ventricle and ivory the right. Its independent 50 s strip wraps at the end and opens at 10 s on the initial clock. NC 110 plots respiratory phase with sodium and chloride changes from admission in engine units. The paired water view plots square-root elapsed time against the leg vein change relative to the particle median, with an asinh scale. Depth combines interstitial and central water changes. Pale broken paths are approximate. The solid line is the recording.</p>
 <p><b>Controls</b> · 1, 2, 3 change projection. Space runs or stops. Arrow keys move one second. L switches register, B changes chassis and R resets the camera. Escape dismisses the first-flight lamp permanently. Drag to turn, use the wheel to zoom. Mark and Recall store a replay location locally. The tape expands 300–338 s to reveal the branch. MAX runs at 32×.</p>
 <p>Repository · ${s.live.git?.data?.head || 'reading…'} · GP 19 artifact version ${s.belief.sourceCommit.slice(0, 8)} predates the name ng.belief/1. Its original bytes and random domain are preserved.</p>
 ${[
   [c.title, c.source],
   ['GP 19 · Model and cone provenance', s.belief.source],
   ['100 Hz · c273a94e', s.clips.wave?.source],
   ['1 Hz · 307caf19', s.clips.chart?.source],
   ['NC 42 · Chamber phase', s.clips.loop.source],
   ['NC 110 · Salt drift', s.clips.drift.source],
   ['Topology', s.structure.sources],
 ]
   .map(
     ([k, v]) =>
       `<details><summary>${ehtml(k)}</summary><pre>${ehtml(JSON.stringify(v, null, 2))}</pre></details>`,
   )
   .join('')}`,
  );
}
function ledger(focusKey = '') {
  const focus = typeof focusKey === 'string' ? focusKey : '';
  const rows = [
    ['na', 'NC 100', 'Post-admission salt drift is unresolved. NC 110 did not explain the sodium change.'],
    [
      'cl',
      'Whole body',
      'body_day.rs records a chloride drift stop at 518.767 s. The NC 110 probe is a separate run.',
    ],
    ['ra', 'NC 112', 'B1 reaches the right-atrium drain fault 2.125 s after the instant posture change.'],
    [
      'floor',
      'GP 19',
      'The held-out mean pressure-fall floor is ' +
        fixed(s.belief.floor, 5) +
        ' mmHg. Cases have different floors.',
    ],
    ['unmodeled', 'Unmodeled here', 'ECG, whole-body SpO₂ and temperature are absent from this lens.'],
    ['texts', 'Research 05', 'Cardiovascular full texts remain outstanding, including Chemla and Halliwill.'],
    [
      'texts',
      'Research 26',
      'Full texts for breathing rate and depth remain outstanding, including Tobin, Gothe and Hey.',
    ],
  ];
  const limitsTable =
    '<div style="overflow:auto"><table><thead><tr><th>Evidence</th><th>Limit</th></tr></thead><tbody>' +
    rows
      .map(
        ([k, ev, desc]) =>
          `<tr data-limit-row="${k}"${focus === k ? ' class="limit-focus"' : ''}><td>${ev}</td><td>${desc}</td></tr>`,
      )
      .join('') +
    '</tbody></table></div>';
  paper(
    reg('Limits & unmodeled channels', 'Nēpsis · Resistance ledger'),
    `<h3>What the instrument cannot claim</h3>
 <p>These are research recordings of synthetic fixtures. The engine’s water balance can close while concentrations drift. A bright trace gives no assurance of clinical validity.</p>
 ${limitsTable}
 <button id="b1">Replay B1</button><button id="salt">View NC 110 probe</button><button id="research">Inspect research 26</button>`,
  );
  if (focus) $('content').querySelector('.limit-focus')?.scrollIntoView({ block: 'nearest' });
  $('b1').onclick = () => {
    $('drawer').close();
    enterFault();
  };
  $('salt').onclick = () => {
    $('drawer').close();
    setMode('bed');
    s.view = 2;
    s.phase = 'drift';
    s.graph = '';
    reflect();
  };
  $('research').onclick = () => inspector('tickets', 'research 26');
}

function seek(t) {
  s.t = clamp(t, s.fault ? 507 : s.mode === 'arena' ? 300 : 0, s.clip.end);
  setPlay(false);
  if (s.mode === 'arena' && s.t > 300 && !s.applied) {
    s.applied = true;
    reflect();
  }
  if (s.mode === 'arena' && s.t <= 300 && s.applied) {
    s.applied = false;
    reflect();
  }
  dirty = true;
}
function controls() {
  for (let b of $all('[data-view]')) b.onclick = () => setView(+b.dataset.view);
  for (let b of $all('[data-mode]')) b.onclick = () => setMode(b.dataset.mode);
  for (let b of $all('[data-speed]'))
    b.onclick = () => {
      s.speed = +b.dataset.speed;
      for (const k of $all('[data-speed]')) k.setAttribute('aria-pressed', k === b);
    };
  $('play').onclick = () => setPlay(!s.playing);
  $('lang').onclick = () => {
    s.lang = !s.lang;
    reflect();
  };
  $('chassis').onclick = () => {
    s.bone = !s.bone;
    reflect();
  };
  $('info').onclick = sources;
  $('ledger').onclick = (e) => {
    const chip = e.target.closest('[data-limit]');
    ledger(chip?.dataset.limit || '');
  };
  $('close').onclick = () => $('drawer').close();
  $('drawer').addEventListener('close', () => {
    $('content').replaceChildren();
    dirty = true;
  });
  $('chart').onclick = () => chart(s.clips.chart, '307caf19');
  $('waveInfo').onclick = () => {
    const c = s.clips.wave,
      i = at(c.available, s.t);
    paper(
      'Arterial pressure · c273a94e',
      `<p>Independent 100 Hz capture · ${c.t.length.toLocaleString()} samples. At ${clock(c.t[i])}, arterial pressure was ${fixed(c.abp[i], 3)} mmHg. The waveform is a different recorded run from the GP 19 patient.</p><canvas id="waveLarge"></canvas><h3>Last 8 seconds · mmHg</h3><code>${c.source.dir}</code>`,
    );
    wave($('waveLarge'), c, s.t, 8);
  };
  $('save').onclick = () => {
    s.mark = Object.fromEntries(
      ['t', 'view', 'mode', 'action', 'plan', 'phase', 'graph', 'fault', 'unveil', 'applied', 'speed'].map(
        (k) => [k, s[k]],
      ),
    );
    try {
      localStorage.setItem('sanctum-1', JSON.stringify(s.mark));
    } catch {}
    $('restore').disabled = false;
    dirty = true;
    notify('Marked ' + clock(s.t) + ' · ' + s.clip.key);
  };
  $('restore').onclick = () => {
    if (s.mark) {
      Object.assign(s, s.mark, { playing: false });
      reflect();
      notify('Recalled ' + clock(s.t));
    }
  };
  const scrub = (e) => {
    const c = $('tape'),
      rect = c.getBoundingClientRect(),
      { time, rows, fork, y } = tapeLayout(s);
    const t = time(e.clientX - rect.left);
    if (e.type === 'pointerdown' && t > fork && !s.fault) {
      const lane = rows
        .map((r, i) => [r, Math.abs(y(i) - e.clientY + rect.top)])
        .sort((a, b) => a[1] - b[1])[0];
      const act = lane[0].toLowerCase();
      if (lane[1] < 13) {
        if (s.mode !== 'arena') {
          s.action = s.plan = act;
        } else s.action = act === 'wait' ? 'wait' : s.plan === 'wait' ? 'stand' : s.plan;
        s.applied = true;
        reflect();
      }
    }
    seek(t);
  };
  $('tape').onpointerdown = (e) => {
    $('tape').setPointerCapture(e.pointerId);
    scrub(e);
  };
  $('tape').onpointermove = (e) => {
    if ($('tape').hasPointerCapture(e.pointerId)) scrub(e);
  };
  document.addEventListener('keydown', (e) => {
    if ($('drawer').open || e.ctrlKey || e.altKey || e.metaKey) return;
    const key = e.key.toLowerCase();
    if (['1', '2', '3'].includes(key)) setView(+key);
    else if (key === 'l' || (key === 'tab' && !e.shiftKey && document.activeElement === document.body)) {
      e.preventDefault();
      $('lang').click();
    } else if (key === 'b') $('chassis').click();
    else if (key === 'r') scope.reset();
    else if (key === ' ' && (!e.target.matches('button') || s.playing)) {
      e.preventDefault();
      $('play').click();
    } else if (['arrowright', 'arrowleft'].includes(key)) {
      e.preventDefault();
      seek(s.t + (key === 'arrowright' ? 1 : -1) * (e.shiftKey ? 0.1 : 1));
    } else if (key === 'home') seek(tapeLayout(s).min);
    else if (key === 'end') seek(s.clip.end);
    else if (key === 'escape' && flightState !== 'dismissed' && flightState !== 'done') dismissFlight();
  });
  window.addEventListener('resize', () => (dirty = true));
  document.addEventListener('visibilitychange', () => {
    prevTime = 0;
    dirty = true;
  });
}
function tick(time) {
  const dt = prevTime ? time - prevTime : 16.667;
  prevTime = time;
  const start = performance.now(),
    gateBefore = s.t >= 300;
  if (s.playing) {
    s.t = Math.min(s.clip.end, s.t + (clamp(dt, 0, 100) * s.speed) / 1000);
    if (s.t >= s.clip.end) setPlay(false);
  }
  if (dirty || s.playing) {
    const elapsed = Math.min(s.t, 600);
    if (dirty || time - last2d > 23) {
      wave($('wave'), s.clips.wave, elapsed);
      tape(s);
      last2d = time;
      $('chartTime').textContent = clock(Math.floor(elapsed), false);
      if (s.fault) drawFault();
      if ($('ticks')) cadence($('ticks'), s.ratio, s.t);
    }
    const stamp = revisionLabel();
    if (dirty || lastClock !== stamp) {
      $('source').innerHTML = stamp;
      lastClock = stamp;
    }
    if (dirty || gateBefore !== s.t >= 300) updateModel();
    $('clock').textContent = clock(s.t);
  }
  const drew = scope.draw(dt, s.playing || dirty);
  if (drew && s.playing && time - lastChange > 250 && metrics.length < 2000)
    metrics.push([dt, performance.now() - start]);
  dirty = false;
  requestAnimationFrame(tick);
}
async function main() {
  grain();
  const [body, tickets, b] = await Promise.all([get('structure'), get('tickets'), get('belief')]);
  s.structure = body;
  s.tickets = tickets;
  s.belief = b;
  await Promise.all(
    [
      'novel_03',
      'novel_01',
      'wave',
      'chart',
      'B1',
      'loop',
      'drift',
      ...b.twins.flatMap((id) => ['_sit', '_tilt', '_wait'].map((a) => id + a)),
    ].map(load),
  );
  try {
    const mark = JSON.parse(localStorage.getItem('sanctum-1'));
    if (mark && s.clips[clipKey('novel_03', mark.action)]) s.mark = mark;
  } catch {}
  try {
    flightState = localStorage.getItem('sanctum-flight') || '';
  } catch {}
  scope = optics(s, focus);
  controls();
  reflect();
  $('error').hidden = true;
  const gl = scope.renderer.getContext(),
    ext = gl.getExtension('WEBGL_debug_renderer_info');
  window.sanctum = {
    state: s,
    metrics: () => metrics,
    clear: () => (metrics = []),
    gl: () => gl.getError(),
    renderer: ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER),
    drawCalls: () => scope.renderer.info.render.calls,
  };
  document.fonts.ready.then(() => {
    dirty = true;
    scope.sync();
  });
  requestAnimationFrame(tick);
}
poll();
main().catch((e) => {
  console.error(e);
  $('error').textContent = 'Instrument stopped · ' + e.message + ' · Check WebGL2 and local recordings.';
});

function download(name, record) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([JSON.stringify(record, null, 2)], { type: 'application/json' }));
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}
const submissions = new Map();
function gym() {
  const ids = Object.keys(s.belief.cases),
    getCase = (id) => s.belief.cases[id];
  const blind = ids.map((id) => {
    const c = getCase(id);
    return {
      id,
      as_of_s: 300,
      from: c.posture,
      action: c.challenge,
      at_s: c.at,
      pressure_mmHg: c.observed.pressure,
      bpm: c.observed.bpm,
    };
  });
  const i = ids.findIndex((id) => !submissions.has(id));
  const id = ids[i],
    q = blind[i],
    result = ids
      .filter((k) => submissions.has(k))
      .map((k) => {
        const c = getCase(k),
          teacher = c.truth.pressure_fall,
          estimate = submissions.get(k),
          model = c.mean.pressure_fall;
        return {
          id: k,
          estimate,
          teacher,
          model,
          absolute_error: Math.abs(estimate - teacher),
          model_error: Math.abs(model - teacher),
          floor: c.floor,
        };
      });
  const mae = (k) => result.reduce((t, r) => t + r[k], 0) / result.length;
  const summary = result.length
    ? `<h3>${result.length} / ${ids.length} scored · pressure fall in mmHg</h3>
 <p>Mean absolute error across the submitted cases is <b>${fixed(mae('absolute_error'), 3)} mmHg</b>. The archived model’s mean prediction has ${fixed(mae('model_error'), 3)} mmHg error on those same cases. It received a richer observation history.</p>
 ${table(
   ['Case', 'Estimate', 'Teacher', 'Error', 'Model mean', 'Floor'],
   result
     .slice()
     .reverse()
     .map((r) => [
       r.id,
       ...['estimate', 'teacher', 'absolute_error', 'model', 'floor'].map((k) => fixed(r[k], 3)),
     ]),
 )}
 <button id="exportScore">Save results</button><button id="clearGym">New round</button>`
    : '';
  paper(
    'Agent gym · Held-out replay',
    `
 ${
   q
     ? `<h3>Trial ${i + 1} / ${ids.length} · ${q.from} → ${q.action} at ${q.at_s} s</h3>
 <p>At 300 s the recorded monitor reads <b>${fixed(q.bpm, 2)} bpm</b> and <b>${fixed(q.pressure_mmHg, 2)} mmHg</b>. Estimate the largest three-beat mean pressure fall relative to the waiting branch in the first 30 seconds after the maneuver.</p>
 <form id="guess"><label>Pressure fall <input id="prediction" type="number" step="any" required placeholder="mmHg" style="width:120px;padding:7px;background:#102b2c;border:1px solid #548982;border-radius:4px"></label> <button>Score estimate</button></form>`
     : '<h3>Round complete</h3>'
 }
 <p>Local synthetic exercise. Only the trial inputs appear before scoring. Each teacher floor is the difference between two step caps. Differences below it cannot resolve a winner.</p>
 <details><summary>Evaluate your own agent</summary><p>Use the twelve debrief-free inputs. Supply a JSON object with one finite pressure fall in mmHg for each case ID. The model and teacher never appear in the input file. Scoring replaces this round and stays in this browser.</p>
 <button id="blind">Save inputs</button><input type="file" id="agentIn" accept=".json,application/json" aria-label="Load agent predictions"><p role="alert" id="agentError"></p></details>
 ${summary}`,
  );
  if (q)
    $('guess').onsubmit = (e) => {
      e.preventDefault();
      const v = $('prediction').valueAsNumber;
      if (Number.isFinite(v)) {
        submissions.set(id, v);
        gym();
      }
    };
  $('blind').onclick = () =>
    download('gp19-questions.json', {
      source: s.belief.source.sha256['dataset.json'],
      target: 'pressure_fall_mmHg',
      cases: blind,
    });
  $('agentIn').onchange = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      if (file.size > 65536) throw Error();
      const rows = JSON.parse(await file.text());
      if (
        !rows ||
        Array.isArray(rows) ||
        Object.keys(rows).length !== ids.length ||
        ids.some((k) => !Number.isFinite(rows[k]))
      )
        throw Error();
      for (let k of ids) submissions.set(k, rows[k]);
      gym();
    } catch {
      $('agentError').textContent =
        'Expected 12 numeric predictions keyed by case ID in a JSON file up to 64 KiB.';
    }
  };
  if (result.length) {
    $('clearGym').onclick = () => {
      submissions.clear();
      gym();
    };
    $('exportScore').onclick = () =>
      download('gp19-scores.json', {
        source: s.belief.source.sha256,
        unit: 'mmHg',
        mae: mae('absolute_error'),
        model_mae: mae('model_error'),
        results: result,
      });
  }
}
