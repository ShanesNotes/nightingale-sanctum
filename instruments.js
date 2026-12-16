export const $ = (id) => document.getElementById(id);
export const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
export const fixed = (v, n = 1) => (Number.isFinite(v) ? v.toFixed(n) : '—');
export function clock(t, ms = true) {
  const v = Math.round(t * 1000),
    p = (x) => String(x).padStart(2, '0');
  return (
    p(Math.floor(v / 60000)) +
    ':' +
    p(Math.floor(v / 1000) % 60) +
    (ms ? '.' + String(v % 1000).padStart(3, '0') : '')
  );
}
export function at(arr, t) {
  let l = -1,
    r = arr.length;
  while (l + 1 < r) {
    let m = (l + r) >> 1;
    if (arr[m] <= t) l = m;
    else r = m;
  }
  return l;
}
export const clipKey = (id, act) => id + (act === 'stand' ? '' : '_' + act);
export function context(canvas) {
  const w = canvas.clientWidth,
    h = canvas.clientHeight,
    d = window.devicePixelRatio || 1;
  if (canvas.width !== Math.round(w * d) || canvas.height !== Math.round(h * d)) {
    canvas.width = Math.round(w * d);
    canvas.height = Math.round(h * d);
  }
  const c = canvas.getContext('2d');
  c.setTransform(d, 0, 0, d, 0, 0);
  c.clearRect(0, 0, w, h);
  c.font = '11px Plex';
  c.textBaseline = 'middle';
  c.lineCap = 'round';
  c.lineJoin = 'round';
  return [c, w, h];
}
function line(c, x, y, u, v, color, l = 1) {
  c.beginPath();
  c.moveTo(x, y);
  c.lineTo(u, v);
  c.lineWidth = l;
  c.strokeStyle = color;
  c.stroke();
}
function dot(c, x, y, r, color) {
  c.fillStyle = color;
  c.beginPath();
  c.arc(x, y, r, 0, Math.PI * 2);
  c.fill();
}
export function wave(canvas, data, t, seconds = 10) {
  let [c, w, h] = context(canvas);
  if (!w || !h || !data) return;
  t = Math.min(t, data.end);
  const padLeft = 40,
    padRight = 8,
    padTop = 10,
    padBot = 12;
  const plotW = Math.max(1, w - padLeft - padRight),
    plotH = Math.max(1, h - padTop - padBot);
  const y = (val) => padTop + plotH * (1 - (val - 58) / 106);
  const levels = canvas.id === 'arterial' ? [60, 100, 140] : h >= 90 ? [60, 90, 120, 150] : [60, 110, 160];

  c.beginPath();
  for (const mmhg of levels) {
    const gy = Math.round(y(mmhg)) + 0.5;
    c.moveTo(padLeft, gy);
    c.lineTo(padLeft + plotW, gy);
  }
  c.strokeStyle = '#56827c3d';
  c.lineWidth = 1;
  c.stroke();

  c.beginPath();
  c.moveTo(padLeft + 0.5, padTop);
  c.lineTo(padLeft + 0.5, padTop + plotH);
  for (const mmhg of levels) {
    const gy = Math.round(y(mmhg)) + 0.5;
    c.moveTo(padLeft - 3.5, gy);
    c.lineTo(padLeft + 0.5, gy);
  }
  c.strokeStyle = '#6f9c9580';
  c.lineWidth = 1;
  c.stroke();

  c.font = '11px Plex';
  c.fillStyle = '#b4cdc7';
  c.textAlign = 'right';
  for (const mmhg of levels) c.fillText(String(mmhg), padLeft - 6, y(mmhg));
  c.textAlign = 'left';

  let j = at(data.available, t),
    i = Math.max(0, at(data.t, t - seconds));
  const x = (time) => padLeft + plotW * (1 + (time - t) / seconds);
  c.save();
  c.beginPath();
  c.rect(padLeft, 0, plotW, h);
  c.clip();
  c.beginPath();
  for (let k = i; k <= j; k++) {
    const px = x(data.t[k]),
      py = y(data.abp[k]);
    if (k === i) c.moveTo(px, py);
    else c.lineTo(px, py);
  }
  c.lineWidth = 1.75;
  c.strokeStyle = '#79e1c9';
  c.stroke();
  c.restore();

  if (j >= 0) dot(c, clamp(x(data.t[j]), padLeft, w - padRight), y(data.abp[j]), 2.8, '#c8fff0');
}
export function cone(canvas, model, action, other, channel = 0) {
  const [c, w, h] = context(canvas);
  if (!w || !h) return;
  const m = model.cones,
    sets = other ? [m[action], other.cones[action]] : [m[action]];
  const values = sets.flat(2).map((x) => x[channel]);
  const lo = Math.min(...values),
    hi = Math.max(...values);
  const left = 38,
    right = 9,
    plotW = Math.max(1, w - left - right);
  const x = (i) => left + (plotW * m.times[i]) / 300;
  const y = (p) => 8 + (h - 30) * (1 - (p - lo) / (hi - lo || 1));
  const padTop = 8,
    axisY = h - 17.5;
  c.beginPath();
  c.moveTo(left + 0.5, padTop);
  c.lineTo(left + 0.5, axisY);
  c.lineTo(left + plotW + 0.5, axisY);
  const yTicks = hi === lo ? [hi] : lo < 0 && hi > 0 ? [hi, 0, lo] : [hi, lo];
  for (const v of yTicks) {
    const ty = Math.round(y(v)) + 0.5;
    c.moveTo(left - 3, ty);
    c.lineTo(left + 0.5, ty);
  }
  const midIdx = m.times.indexOf(150);
  const xTicks = [x(0), midIdx >= 0 ? x(midIdx) : left + plotW * 0.5, left + plotW];
  for (const vx of xTicks) {
    const tx = Math.floor(vx) + 0.5;
    c.moveTo(tx, axisY);
    c.lineTo(tx, axisY + 3.5);
  }
  c.strokeStyle = '#6f9c9578';
  c.lineWidth = 1;
  c.stroke();
  c.fillStyle = '#b4cdc7';
  c.textAlign = 'right';
  c.font = '11px Plex';
  for (const a of [lo, hi]) c.fillText(a.toFixed(1), left - 4, y(a));
  c.textAlign = 'left';
  if (lo <= 0 && hi >= 0) {
    const y0 = Math.round(y(0)) + 0.5;
    line(c, left, y0, left + plotW, y0, '#b7d3d640');
  }
  sets.forEach((rows, n) => {
    let col = n ? '148, 198, 230' : '184, 216, 235';
    for (let row of rows) {
      c.beginPath();
      row.forEach((p, i) => (i ? c.lineTo(x(i), y(p[channel])) : c.moveTo(x(i), y(p[channel]))));
      c.strokeStyle = 'rgba(' + col + ', 0.11)';
      c.lineWidth = 0.85;
      c.stroke();
    }
    c.setLineDash([4, 4]);
    for (let q of [3, 60]) {
      c.beginPath();
      m.times.forEach((_, i) => {
        const px = x(i),
          py = y(rows.map((r) => r[i][channel]).sort((a, b) => a - b)[q]);
        if (i) c.lineTo(px, py);
        else c.moveTo(px, py);
      });
      c.strokeStyle = 'rgba(' + col + ', 0.85)';
      c.lineWidth = 1.25;
      c.stroke();
    }
    c.setLineDash([]);
  });
  c.font = '11px Plex';
  c.fillStyle = '#b4cdc7';
  c.fillText('0', left, h - 7);
  c.textAlign = 'center';
  c.fillText('150', x(m.times.indexOf(150)), h - 7);
  c.textAlign = 'right';
  c.fillText('+300 s', w - 2, h - 7);
  c.textAlign = 'left';
}
export function tapeLayout(s) {
  const w = $('tape').clientWidth,
    h = $('tape').clientHeight;
  const left = w < 520 ? 64 : 84,
    right = w - 15;
  const min = s.fault ? 507 : s.mode === 'twin' ? 300 : 0;
  const fork = s.fault ? 510 : 305,
    max = s.fault ? s.clip.end : 608;
  // Give the short diagnostic window enough physical travel to inspect individual beats.
  const knots = s.fault
    ? [
        [min, 0],
        [fork, 0.38],
        [max, 1],
      ]
    : s.mode === 'twin'
      ? [
          [min, 0],
          [fork, 0.15],
          [338, 0.55],
          [max, 1],
        ]
      : [
          [min, 0],
          [300, 0.31],
          [fork, 0.38],
          [338, 0.62],
          [max, 1],
        ];
  const interp = (value, a, b) => {
    const n = clamp(
      at(
        knots.map((x) => x[a]),
        value,
      ),
      0,
      knots.length - 2,
    );
    const p = knots[n],
      q = knots[n + 1];
    return p[b] + (q[b] - p[b]) * clamp((value - p[a]) / (q[a] - p[a]));
  };
  const x = (v) => left + interp(v, 0, 1) * (right - left),
    time = (v) => interp((v - left) / (right - left), 1, 0);
  const rows = s.fault
    ? ['B1']
    : s.mode === 'twin'
      ? ['Mask A', 'Mask B', 'Wait']
      : ['Wait', 'Stand', s.action === 'sit' ? 'Sit' : s.plan === 'sit' ? 'Sit' : 'Tilt'];
  const topPad = rows.length === 1 ? h * 0.39 : Math.max(8, Math.min(11, h * 0.14));
  const botReserve = 16;
  const span = Math.max(24, h - topPad - botReserve);
  const y = (i) => (rows.length === 1 ? h * 0.39 : topPad + i * (span / 2));
  return { x, time, y, left, right, rows, min, max, fork };
}
export function tape(s) {
  const canvas = $('tape'),
    [c, w, h] = context(canvas);
  if (!w || !h) return;
  const { x, y, left, right, rows, min, max, fork } = tapeLayout(s);
  const col = s.bone
    ? {
        label: '#2f3b38',
        grid: '#4c463855',
        teal: '#0e5750',
        amber: '#6e3f04',
        vermilion: '#8c2412',
        core: '#e8dfc8',
      }
    : {
        label: '#c4d1cd',
        grid: '#9bb5ae55',
        teal: '#79e1c9',
        amber: '#efb956',
        vermilion: '#ff7856',
        core: '#263537',
      };
  c.font = '600 11px Plex';
  c.textAlign = 'center';
  const labels = s.fault
    ? [507, 508, 509, 510, 511, 512]
    : s.mode === 'twin'
      ? [300, 305, 320, 338, 450, 600]
      : [0, 150, 300, 305, 320, 338, 450, 600];
  let last = -60;
  for (let t of labels) {
    const u = x(t);
    line(c, u, 1, u, h - 14, col.grid, 0.8);
    if (u - last > 34) {
      c.fillStyle = col.label;
      c.fillText(t + 's', u, h - 6);
      last = u;
    }
  }
  const twin = s.mode === 'twin',
    active = twin
      ? s.applied && s.action !== 'wait'
        ? [0, 1]
        : [2]
      : s.fault
        ? [0]
        : [rows.indexOf(s.action[0].toUpperCase() + s.action.slice(1))];
  const base = y(rows.length === 1 ? 0 : 1);
  line(c, left, base, x(fork), base, col.label, 2.1);
  const trackY = (i, t) => base + (y(i) - base) * clamp((x(t) - x(fork)) / 20);
  const lanes = rows.map((name, i) => {
    const selected = active.includes(i);
    const end = s.fault
      ? max
      : ['Tilt', 'Sit'].includes(name) || (twin && i < 2 && ['tilt', 'sit'].includes(s.action))
        ? 338
        : 608;
    let laneColor, alpha, width;
    if (s.fault) {
      laneColor = col.vermilion;
      alpha = 1;
      width = 2.6;
    } else if (twin) {
      if (s.applied && s.action !== 'wait') {
        laneColor = i === 0 ? col.teal : i === 1 ? col.amber : col.vermilion;
        alpha = selected ? 1 : 0.78;
        width = i === 0 ? 2.6 : i === 1 ? 2.5 : 1.6;
      } else {
        laneColor = i === 2 ? col.teal : i === 0 ? col.amber : col.vermilion;
        alpha = selected ? 1 : i === 0 ? 0.8 : 0.78;
        width = selected ? 2.6 : 1.6;
      }
    } else if (selected) {
      laneColor = col.teal;
      alpha = 1;
      width = 2.6;
    } else if (end === 338 || (active[0] === 2 && i === 1)) {
      laneColor = col.vermilion;
      alpha = 0.8;
      width = 1.6;
    } else {
      laneColor = col.amber;
      alpha = 0.82;
      width = 1.6;
    }
    const labelColor = laneColor;
    return { i, name, selected, laneColor, labelColor, alpha, width, end };
  });
  for (const lane of [...lanes.filter((l) => !l.selected), ...lanes.filter((l) => l.selected)]) {
    const { i, name, selected, laneColor, labelColor, alpha, width, end } = lane;
    c.globalAlpha = 1;
    c.textAlign = 'left';
    c.fillStyle = labelColor;
    c.fillText(name.toUpperCase(), 0, y(i));
    c.beginPath();
    c.moveTo(x(fork), base);
    c.bezierCurveTo(x(fork) + 10, base, x(fork) + 11, y(i), x(fork) + 20, y(i));
    c.lineTo(x(end), y(i));
    c.strokeStyle = laneColor;
    c.globalAlpha = alpha;
    c.lineWidth = width;
    c.stroke();
    const markers = s.fault
      ? s.clip.t.filter((t) => t >= min)
      : [end === 338 ? 320 : 338, end === 338 ? 338 : 450, end];
    for (let t of markers) {
      c.globalAlpha = alpha;
      dot(c, x(t), trackY(i, t), selected ? 3.9 : 3.2, laneColor);
      c.globalAlpha = 1;
      dot(c, x(t), trackY(i, t), selected ? 2 : 1.5, col.core);
    }
    c.globalAlpha = 1;
    if (selected && s.t > fork) dot(c, x(s.t), trackY(i, s.t), 4, laneColor);
  }
  if (!s.fault && !twin)
    for (const e of s.clip.events.filter((e) => e.t < fork)) dot(c, x(e.t), base, 2.8, col.label);
  dot(c, x(fork), base, 4.4, col.amber);
  dot(c, x(fork), base, 2.4, s.bone ? '#e8dfc8' : '#1b2828');
  if (s.mark && s.mark.fault === s.fault) {
    let u = x(s.mark.t);
    c.setLineDash([2, 4]);
    line(c, u, 2, u, h - 13, col.label);
    c.setLineDash([]);
    dot(c, u, 3, 3, col.label);
  }
  const u = x(s.t);
  line(c, u, 1, u, h - 13, col.amber, 1.8);
  dot(c, u, 4, 4, col.amber);
  canvas.setAttribute('aria-valuenow', s.t.toFixed(3));
  canvas.setAttribute('aria-valuemin', min);
  canvas.setAttribute('aria-valuemax', s.clip.end);
}
export function cadence(canvas, ratio, t) {
  const [c, w, h] = context(canvas);
  if (!w || !h) return;
  c.fillStyle = '#0b1c1f';
  c.fillRect(0, 0, w, h);
  c.strokeStyle = '#54857e66';
  c.lineWidth = 1;
  c.strokeRect(0.5, 0.5, w - 1, h - 1);
  const padX = 4,
    padY = 3,
    spanW = Math.max(1, w - padX * 2),
    halfH = (h - padY * 2) * 0.5;
  for (let i = 0; i < 100; i++) {
    for (let a of [0, 1]) {
      const active = a === 0 || i % ratio === 0,
        x = padX + (i * spanW) / 99,
        y = padY + a * halfH + 1;
      line(c, x, y, x, y + (active ? halfH - 3 : 2), active ? (a ? '#efe8d4' : '#79e1c9') : '#4f756f');
    }
  }
  const idx = ((Math.floor(t * 10) % 100) + 100) % 100,
    x = padX + (idx * spanW) / 99;
  line(c, x, 1, x, h - 1, '#efb956', 2);
}

export function outside(obs, forecast) {
  if (!forecast || !obs?.map || !Number.isFinite(obs.map.at(-1))) return false;
  const j = forecast.times.indexOf(obs.t.at(-1));
  const last = Math.round(obs.map.at(-1));
  return j >= 0 && (last < Math.round(forecast.q05[j]) || last > Math.round(forecast.q95[j]));
}

export function horizon(canvas, s, alt = null) {
  const [c, w, h] = context(canvas);
  if (!w || !h) return;
  const data = alt ? alt.data : s.data;
  const departure = alt ? alt.departure : s.departure;
  const ghost = alt ? alt.ghost : s.ghost;
  if (!data?.observations?.t || !data.observations.map) return;
  const { observations: obs, belief } = data;
  const f = belief?.forecast;
  const time = s.t;
  const margin = 38,
    right = w - 12,
    top = 12,
    bottom = h - 26;
  const past = 25,
    future = 35;
  const x = (t) => margin + ((right - margin) * (t - time + past)) / (past + future);
  const start = at(obs.t, time - past);
  const low = Math.min(90, ...obs.map.slice(Math.max(0, start)).filter(Number.isFinite));
  const high = Math.max(110, ...obs.map.slice(Math.max(0, start)).filter(Number.isFinite));
  const range = Math.ceil(Math.max(100 - low, high - 100) / 5) * 5;
  const y = (v) => top + (bottom - top) * (0.5 + (100 - v) / (2 * range));
  c.textAlign = 'right';
  for (const tick of [100 - range, 100, 100 + range]) {
    const gy = y(tick);
    c.fillStyle = '#9cb8b7';
    c.fillText(String(tick), margin - 9, gy);
    line(c, margin - 3, gy, right, gy, '#71aba938');
  }
  c.save();
  c.beginPath();
  c.rect(margin - 1, 0, right - margin + 2, bottom + 6);
  c.clip();
  function curve(times, values, from, until, color, width, pattern = []) {
    c.setLineDash(pattern);
    c.beginPath();
    let begun = false;
    for (let i = Math.max(0, at(times, from)); i < times.length && times[i] <= until; i++) {
      if (!Number.isFinite(values[i])) {
        begun = false;
        continue;
      }
      const u = x(times[i]),
        v = y(values[i]);
      if (begun) c.lineTo(u, v);
      else c.moveTo(u, v);
      begun = true;
    }
    c.strokeStyle = color;
    c.lineWidth = width;
    c.stroke();
    c.setLineDash([]);
  }
  if (f) {
    const end = time + future + 1;
    const from = Math.max(0, at(f.times, time - past));
    const to = Math.min(f.times.length - 1, at(f.times, end));
    c.beginPath();
    for (let i = from; i <= to; i++) c.lineTo(x(f.times[i]), y(f.q95[i]));
    for (let i = to; i >= from; i--) c.lineTo(x(f.times[i]), y(f.q05[i]));
    c.closePath();
    c.fillStyle = '#b8d8eb18';
    c.fill();
    c.save();
    c.beginPath();
    c.rect(x(time), 0, w, h);
    c.clip();
    for (const row of f.paths) curve(f.times, row, time, end, '#b8d8eb15', 0.85, [3, 4]);
    c.restore();
    for (const bound of [f.q05, f.q95]) curve(f.times, bound, time - past, end, '#b8d8eb99', 1, [4, 5]);
    curve(f.times, f.median, time, end, '#b8d8ebef', 1.65, [6, 5]);
  }
  if (s.unveil && ghost && (time < ghost.until || s.alternate)) {
    curve(ghost.t, ghost.map, time - past, Math.min(ghost.until, time + future), '#f0e8d4bb', 1.65, [1, 4]);
  }
  line(c, x(time), top - 6, x(time), bottom + 6, '#83b8bb88');
  curve(obs.t, obs.map, time - past, time, '#79e1c9', 2);
  const v = obs.map.at(-1);
  if (Number.isFinite(v)) {
    const u = x(obs.t.at(-1));
    if (departure) {
      c.beginPath();
      c.arc(u, y(v), 8, 0, Math.PI * 2);
      c.lineWidth = 2;
      c.strokeStyle = '#efb956';
      c.stroke();
    }
    dot(c, u, y(v), 4, '#79e1c9');
  }
  c.restore();
  c.fillStyle = '#b8d8eb';
  c.textAlign = 'center';
  c.fillText('NOW', x(time), h - 9);
  c.textAlign = 'right';
  c.fillText('+35s', right, h - 9);
}
