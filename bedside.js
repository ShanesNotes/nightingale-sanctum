import { optics } from './views.js';
import { $, clock, fixed, at, clipKey, wave, horizon, outside, clamp } from './instruments.js';
import { slate } from './slate.js';

const all = (sel) => Array.from(document.querySelectorAll(sel));
const params = new URLSearchParams(location.search);
const sight = params.get('sight') || 'bed';
const keyFor = (i = 0) => clipKey(i ? 'novel_01' : 'novel_03', s.action);
const action = (r) => (r.action === 'passive_observation' ? 'wait' : r.action);
const cap = (name) => name[0].toUpperCase() + name.slice(1);
const s = {
  bedside: true,
  mode: sight === 'twin' ? 'twin' : 'bed',
  view: 3,
  bone: sessionStorage.finish === 'bone',
  graph: '',
  phase: '',
  clips: {},
  playing: false,
  speed: 1,
  t: 300,
  action: 'stand',
  applied: false,
  unveil: false,
  spectator: false,
  decision: null,
  otherDeparture: false,
  ghost: null,
  otherGhost: null,
};
let opticsView,
  drawer,
  refBox,
  refTitle,
  refNote,
  dirty = true,
  metrics = [],
  previous = 0,
  lastChange = 0,
  ticket = 0,
  filesTicket = 0,
  loading = false,
  leaving = false,
  resetting = false,
  revealing = false,
  nextPoll = 0,
  target = 300,
  lastDraw = 0;
let session = sessionStorage.encounter;
async function request(path, method = 'GET', payload) {
  const res = await fetch('/api/' + path, {
    method,
    headers: {
      ...(session ? { 'X-Session': session } : {}),
      ...(payload ? { 'Content-Type': 'application/json' } : {}),
    },
    body: payload ? JSON.stringify(payload) : undefined,
  });
  if (!res.ok) {
    const message = res.headers.get('content-type')?.includes('json') && (await res.json()).error;
    const error = Error(message || 'Recording unavailable (' + res.status + ')');
    error.status = res.status;
    throw error;
  }
  return res.json();
}

function fail(e) {
  console.error(e);
  s.playing = false;
  $('error').hidden = false;
  $('error').textContent = e.message + ' · Reload to reconnect.';
}
function finish() {
  $('shell').classList.toggle('bone', s.bone);
  $('chassis').setAttribute('aria-pressed', s.bone);
  $('finish').textContent = s.bone ? 'Bone' : 'Vigil';
  sessionStorage.finish = s.bone ? 'bone' : 'vigil';
}
function play(on) {
  if (on && s.data?.ended) return;
  if (!on && s.playing) {
    ticket++;
    loading = false;
  }
  s.playing = on;
  target = s.t;
  lastChange = performance.now();
  $('motion').textContent = on ? 'Running' : s.data?.ended ? 'Ended' : 'Paused';
  $('status').classList.toggle('playing', on);
  $('play').setAttribute('aria-label', on ? 'Pause' : 'Play');
  $('play')
    .querySelector('path')
    .setAttribute('d', on ? 'M5 4h5v16H5zM14 4h5v16h-5z' : 'M5 3v18l16-9z');
  dirty = true;
}
function setDecision() {
  if (s.decision || !s.data.belief || s.unveil || s.spectator) return;
  const ranks = s.data.belief.rank,
    gain = ranks.find((r) => action(r) === s.action).eig;
  s.decision = { at: s.t, name: s.action, gain, gap: Math.max(...ranks.map((r) => r.eig)) - gain };
  s.applied = true;
}
function setGhosts() {
  const obs = s.clip?.observations;
  s.ghost = obs ? { t: obs.t, map: obs.map, until: s.t, name: s.action } : null;
  s.otherGhost = s.peer?.observations
    ? { t: s.peer.observations.t, map: s.peer.observations.map, until: s.t, name: s.action }
    : null;
}
function choice(open) {
  $('choices').hidden = !open;
  $('course').setAttribute('aria-expanded', open);
}
function commands() {
  const model = s.data.belief;
  const ask = model?.ambiguous && s.t <= 305 && (!s.decision || s.unveil);
  $('question').hidden = !ask;
  $('rewind').hidden = !s.unveil;
  $('courseState').hidden = s.unveil || !!ask;
  if (!$('courseState').hidden) {
    $('currentAction').textContent = cap(s.action);
    $('duration').textContent = s.t < 305 ? 'At 05:05' : clock(s.t - 305, false) + ' elapsed';
  }
  $('journey').classList.toggle('both', !!ask && s.unveil);
  if (!ask) choice(false);
  if (ask && $('course').dataset.current !== s.action) {
    const ranks = model.rank;
    $('course').dataset.current = s.action;
    $('course').innerHTML = cap(s.action) + '<svg viewBox="0 0 24 24"><path d="M6 15l6-6 6 6"/></svg>';
    $('choices').innerHTML = ranks
      .map(
        (r) =>
          `<button data-plan="${action(r)}" aria-pressed="${s.action === action(r)}">${cap(action(r))}<span>Gain ${fixed(r.eig, 3)}</span></button>`,
      )
      .join('');
    $('course').title = 'Compare ' + s.action + ' with waiting';
    $('gain').title = 'Expected information gain relative to waiting';
    $('gain').textContent = 'Gain ' + fixed(ranks.find((r) => action(r) === s.action).eig, 3);
  }
  $('perform').textContent = s.unveil || s.spectator ? 'Try' : 'Apply';
  $('reveal').querySelector('span').textContent = s.unveil ? 'Debrief' : 'Unveil';
  $('reveal').setAttribute('aria-label', s.unveil ? 'Debrief' : 'Unveil');
  $('cursor').value = s.t;
  $('ghost').textContent =
    s.ghost && (s.t < s.ghost.until || s.alternate) ? 'Ghost · ' + cap(s.ghost.name) : '';
  $('play').disabled = !!s.data.ended;
}
const getFacts = (t, thin, i) =>
  request('bedside/' + keyFor(i) + '?as_of=' + t.toFixed(3) + (thin ? '&tick=1' : ''));
const thinClip = (facts) => ({ observations: facts.observations, t: facts.observations.t });
async function read(t, thin = false, swap = false) {
  const token = ++ticket;
  loading = true;
  try {
    const twin = s.mode === 'twin';
    thin = thin && (t < 300 || !!s.data?.belief);
    const batch = [getFacts(t, thin, 0)];
    if (twin) batch.push(getFacts(t, thin, 1));
    if (swap) {
      batch.push(request('unveil/' + keyFor()));
      if (twin) batch.push(request('unveil/' + keyFor(1)));
    }
    const result = await Promise.all(batch);
    if (token !== ticket) return false;
    const facts = result[0],
      peer = twin ? result[1] : null;
    if (thin && facts.as_of >= 300) {
      facts.belief = s.data.belief;
      if (twin) peer.belief = s.other.belief;
    }
    s.data = facts;
    s.other = peer;
    s.t = facts.as_of;
    if (!s.playing) target = s.t;
    if (swap) {
      s.clip = result[twin ? 2 : 1];
      s.peer = twin ? result[3] : null;
      s.unveil = true;
      $('cursor').max = Math.floor(s.clip.end);
      $('shell').classList.add('revealed');
      if (twin)
        s.belief = {
          twins: ['A', 'B'],
          cases: { A: { history: s.clip.history }, B: { history: s.peer.history } },
        };
    } else if (!s.unveil) {
      s.clip = thinClip(facts);
      s.peer = peer ? thinClip(peer) : null;
    }
    s.reserves = [facts, peer].map((row) => {
      const r = row?.belief?.reserve;
      if (!r || s.t < 305) return 0;
      const j = at(r.times, s.t);
      const u = j === r.times.length - 1 ? 0 : (s.t - r.times[j]) / (r.times[j + 1] - r.times[j]);
      const rest = r.median[j] + u * ((r.median[j + 1] ?? r.median[j]) - r.median[j]);
      return clamp(rest / Math.max(1, ...r.q95));
    });
    s.departure = outside(facts.observations, facts.belief?.forecast);
    s.otherDeparture = peer ? outside(peer.observations, peer.belief?.forecast) : false;
    if (s.t >= 305 && !s.decision && !s.unveil && !s.spectator) setDecision();
    if (opticsView && swap) opticsView.sync();
    if (facts.ended) s.playing = false;
    if (!s.playing) play(false);
    commands();
    dirty = true;
    drawer?.update(!thin);
    return true;
  } catch (error) {
    if (leaving || token !== ticket) return false;
    throw error;
  } finally {
    if (token === ticket) loading = false;
  }
}
async function unveil() {
  if (revealing || leaving || drawer.sending()) return;
  if (s.unveil) {
    drawer.toggle('review');
    return;
  }
  play(false);
  revealing = $('shell').inert = true;
  $('reveal').disabled = true;
  $('play').disabled = true;
  let flipped = false;
  try {
    await request('session/unveil', 'POST');
    flipped = true;
    if (!(await read(s.t, false, true))) throw Error('Unveil interrupted');
    setGhosts();
    drawer.open('review');
    commands();
  } catch (error) {
    if (flipped) {
      s.spectator = true;
      drawer?.sync();
      commands();
    }
    throw error;
  } finally {
    revealing = $('shell').inert = false;
    $('play').disabled = !!s.data.ended;
    $('reveal').disabled = false;
  }
}
async function resetEncounter() {
  if (leaving || revealing || drawer?.sending()) return;
  play(false);
  leaving = resetting = true;
  try {
    const fresh = await request('session/reset', 'POST');
    sessionStorage.encounter = session = fresh.id;
    sessionStorage.reader = fresh.reader;
    sessionStorage.removeItem('resume');
    location.replace('/');
  } catch (error) {
    leaving = resetting = false;
    throw error;
  }
}
async function files() {
  if (leaving || revealing) return;
  play(false);
  const myTicket = ++filesTicket;
  const key = keyFor();
  const modal = $('drawer');
  modal.querySelector('h2').textContent = 'Encounter files · ' + clock(s.t);
  const panel = $('content');
  panel.replaceChildren();
  panel.scrollTop = 0;
  if (!modal.open) modal.showModal();
  try {
    const path = 'bedside/' + key + '/tree?as_of=' + s.t.toFixed(3);
    const tree = await request(path);
    if (!modal.open || myTicket !== filesTicket) return;
    panel.innerHTML = '<div class="file-browser"><nav></nav><pre></pre></div>';
    const nav = panel.querySelector('nav');
    function display(file) {
      panel.querySelector('pre').textContent = tree[file];
      for (const b of nav.children) b.setAttribute('aria-pressed', b.textContent === file);
    }
    const copy = document.createElement('button');
    copy.type = 'button';
    copy.textContent = 'Copy agent command';
    copy.onclick = async () => {
      const command = `curl -fsS -H 'X-Reader: ${sessionStorage.reader}' '${location.origin}/api/${path}'`;
      try {
        await navigator.clipboard.writeText(command);
        copy.textContent = 'Copied';
      } catch {
        panel.querySelector('pre').textContent = command;
      }
    };
    nav.append(copy);
    for (const file of Object.keys(tree)) {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = file;
      b.onclick = () => display(file);
      nav.append(b);
    }
    display('index.txt');
  } catch (error) {
    if (modal.open && myTicket === filesTicket) panel.textContent = error.message;
  }
}
function seek(t) {
  if (leaving || revealing || drawer.sending()) return;
  play(false);
  const min = s.unveil ? 0 : s.t;
  const dest = clamp(t, min, s.unveil ? Math.floor(s.clip.end) : Infinity);
  if (dest >= 305 && !s.unveil && !s.spectator && !s.decision) setDecision();
  return read(dest).catch(fail);
}
async function change(name) {
  if (leaving || revealing || drawer.sending()) return;
  choice(false);
  play(false);
  if (name === s.action) return;
  if (!s.unveil && (s.decision || s.t > 305)) return;
  s.action = name;
  if (s.unveil) s.alternate = !!s.ghost && name !== s.ghost.name;
  await read(Math.min(s.t, 305), false, s.unveil);
}
function run() {
  if (leaving || revealing || drawer.sending()) return;
  if (s.playing) {
    play(false);
    return;
  }
  if (loading || $('play').disabled) return;
  if (!s.unveil && !s.spectator && !s.decision) setDecision();
  choice(false);
  commands();
  play(true);
}
function controls() {
  $('play').onclick = run;
  $('perform').onclick = run;
  $('choices').onclick = (e) => {
    const row = e.target.closest('button');
    if (row) change(row.dataset.plan).catch(fail);
  };
  $('course').onclick = () => choice($('choices').hidden);
  document.addEventListener('pointerdown', (e) => {
    if (!e.target.closest('#choice')) choice(false);
  });
  $('chassis').onclick = () => {
    s.bone = !s.bone;
    finish();
    dirty = true;
  };
  $('chart').onclick = () => drawer.toggle('chart');
  $('reveal').onclick = () => unveil().catch(fail);
  $('cursor').oninput = (e) => seek(+e.target.value);
  $('back').onclick = () => seek(300);
  $('close').onclick = () => $('drawer').close();
  $('drawer').addEventListener('close', () => {
    $('content').replaceChildren();
    dirty = true;
  });
  $('drawer').addEventListener('click', (e) => {
    if (e.target === $('drawer')) $('drawer').close();
  });
  for (const b of all('[data-speed]'))
    b.onclick = () => {
      s.speed = +b.dataset.speed;
      for (const k of all('[data-speed]')) k.setAttribute('aria-pressed', b === k);
    };
  window.addEventListener('resize', () => (dirty = true));
  document.addEventListener('keydown', (e) => {
    if (leaving || revealing || drawer.sending() || e.metaKey || e.altKey || e.ctrlKey) return;
    if ($('drawer').open) {
      if (e.key === 'Escape') {
        e.preventDefault();
        $('drawer').close();
      }
      return;
    }
    if (e.key === 'Escape') {
      if (!$('choices').hidden) choice(false);
      else drawer.open('');
      return;
    }
    if (e.target.matches('input,textarea,select')) return;
    switch (e.key.toLowerCase()) {
      case 'b':
        $('chassis').click();
        break;
      case 'c':
        $('chart').click();
        break;
      case 'r':
        opticsView.reset();
        break;
      case ' ':
        if (e.target.matches('button')) return;
        e.preventDefault();
        run();
        break;
      case 'arrowright':
      case 'arrowleft':
        e.preventDefault();
        if (e.key === 'ArrowRight' || s.unveil)
          seek(s.t + (e.key === 'ArrowRight' ? 1 : -1) * (e.shiftKey ? 0.1 : 1));
        break;
      case 'home':
        if (s.unveil) seek(300);
        break;
      case 'end':
        if (s.unveil) seek(s.clip.end);
        break;
    }
  });
}
function paint() {
  const obs = s.data.observations;
  const hrText = fixed(obs.hr.at(-1), 0);
  const mapText = fixed(obs.map.at(-1), 0);
  if ($('hr').textContent !== hrText) $('hr').textContent = hrText;
  if ($('map').textContent !== mapText) $('map').textContent = mapText;
  $('clock').textContent = clock(s.t);
  $('strip').classList.toggle('departed', s.departure);
  $('attention').hidden = !s.departure;
  $('estimateLabel').hidden = !s.data.belief || s.t > s.data.belief.forecast.times.at(-1);
  const meanText = s.mode === 'twin' ? 'Mask A · MAP' : 'MAP';
  if ($('meanName').textContent !== meanText) $('meanName').textContent = meanText;
  horizon($('horizonTrace'), s);
  if (s.mode === 'twin') {
    if (refTitle.textContent !== 'Mask B · MAP') refTitle.textContent = 'Mask B · MAP';
    const hasOtherForecast = !!(s.other?.belief && s.t <= s.other.belief.forecast.times.at(-1));
    refBox.classList.toggle('departed', !!s.otherDeparture);
    const noteText = s.otherDeparture ? 'Outside forecast' : hasOtherForecast ? 'Approx. forecast' : '';
    refNote.hidden = !noteText;
    if (refNote.textContent !== noteText) refNote.textContent = noteText;
    horizon($('arterial'), s, { data: s.other, departure: s.otherDeparture, ghost: s.otherGhost });
  } else {
    wave($('arterial'), s.data.wave, s.data.wave.end, 8);
  }
}
function tick(now) {
  if (leaving) return;
  const dt = previous ? now - previous : 16.667;
  previous = now;
  const start = performance.now();
  if (s.playing) {
    target += (clamp(dt, 0, 100) * s.speed) / 1000;
    if (!loading && now >= nextPoll) {
      nextPoll = now + 32;
      read(target, true).catch(fail);
    }
  }
  if (dirty || (s.playing && now - lastDraw > 33)) {
    paint();
    lastDraw = now;
  }
  const drew = opticsView.draw(dt, dirty || s.playing);
  if (drew && s.playing && now - lastChange > 250 && metrics.length < 10000)
    metrics.push([dt, performance.now() - start]);
  dirty = false;
  requestAnimationFrame(tick);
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
async function start() {
  const fresh = await request('session', 'POST');
  if (fresh.id !== session) sessionStorage.removeItem('resume');
  s.spectator = fresh.spectator;
  sessionStorage.encounter = session = fresh.id;
  sessionStorage.reader = fresh.reader;
  grain();
  const bench = sight === 'bench';
  for (const b of all('[data-mode]')) {
    b.setAttribute('aria-pressed', b.dataset.mode === (bench ? 'bench' : s.mode));
    b.onclick = () => {
      if (leaving || revealing || drawer?.sending()) return;
      const dest = b.dataset.mode;
      if ((dest === 'bench' && bench) || (dest === s.mode && !bench)) return;
      leaving = true;
      if (!bench) play(false);
      location.replace(dest === 'bed' ? '/' : '/?sight=' + dest);
    };
  }
  if (bench) {
    await request('session/bench', 'POST');
    const { startBench } = await import('./app.js');
    return startBench(request);
  }
  const saved = JSON.parse(sessionStorage.resume || 'null');
  if (saved) {
    s.t = s.spectator ? Math.max(0, saved.t) : Math.max(300, saved.t);
    s.action = saved.action;
    s.applied = saved.applied;
    s.decision = saved.decision;
  }
  finish();
  $('shell').classList.toggle('paired', s.mode === 'twin');
  refBox = document.querySelector('.reference');
  [refTitle, refNote] = refBox.querySelectorAll('.plot-caption span');
  if (s.mode === 'twin') {
    refTitle.textContent = 'Mask B · MAP';
    $('arterial').setAttribute('aria-label', 'Mask B arrived mean pressure and approximate forecast in mmHg');
  }
  if (s.spectator) {
    await request('session/unveil', 'POST');
    await read(s.t, false, true);
    setGhosts();
    commands();
  } else {
    await read(s.t);
  }
  opticsView = optics(s, () => {});
  drawer = slate(s, {
    write: (payload) => request('bedside/' + keyFor() + '/chart?as_of=' + s.t.toFixed(3), 'POST', payload),
    pause: () => play(false),
    refresh: () => read(s.t),
    resize: () => {
      dirty = true;
      opticsView.sync();
    },
    files: () => files().catch(fail),
    reset: () => resetEncounter().catch(fail),
  });
  window.addEventListener('pagehide', () => {
    leaving = true;
    play(false);
    if (resetting) return;
    const { t, decision, action, applied } = s;
    sessionStorage.resume = JSON.stringify({ t, decision, action, applied });
  });
  window.addEventListener('pageshow', (e) => {
    if (e.persisted) location.reload();
  });
  controls();
  opticsView.sync();
  $('error').hidden = true;
  const gl = opticsView.renderer.getContext(),
    ext = gl.getExtension('WEBGL_debug_renderer_info');
  window.sanctum = {
    state: s,
    metrics: () => metrics,
    clear: () => (metrics = []),
    gl: () => gl.getError(),
    renderer: ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER),
    drawCalls: () => opticsView.renderer.info.render.calls,
    framing: () => opticsView.framing(),
  };
  document.fonts.ready.then(() => (dirty = true));
  requestAnimationFrame(tick);
}
start().catch(fail);
