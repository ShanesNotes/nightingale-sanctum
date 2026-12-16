import { $, at, clock, fixed } from './instruments.js';

const ns = 1e9;
const when = (t) => clock(t / ns);
const esc = (value) => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
const cap = (word) => word[0].toUpperCase() + word.slice(1);
const delta = (v) => (Number.isFinite(v) ? (v > 0 ? '+' : '') + fixed(v) : '—');
const title = (v, chart) =>
  v.kind === 'note'
    ? esc(v.content.text)
    : v.content.vital +
      ' · ' +
      v.content.value +
      ' ' +
      chart.vitals.find((r) => r.vital === v.content.vital).unit;

function version(row, chart, current, editable) {
  return `<div class="entry"><div class="entryTop"><b>Version ${row.number}${current ? ' (current)' : ''}</b>
    ${current && editable ? `<button type="button" data-amend="${row.entry}">Amend</button>` : ''}</div>
    <p>${title(row, chart)}</p><div class="byline">${esc(row.author.name)}</div>
    <div class="when">Care ${when(row.care)} · Charted ${when(row.charted)}</div></div>`;
}

function entries(chart, editable) {
  return (
    chart.entries
      .slice()
      .reverse()
      .map(
        (row) =>
          version(row, chart, true, editable) +
          (row.earlier.length
            ? `<details><summary>Earlier versions</summary>${row.earlier.map((v) => version(v, chart, false)).join('')}</details>`
            : ''),
      )
      .join('') || '<p class="empty">No entries yet</p>'
  );
}

function form(chart) {
  return `<form id="entryForm">
    <div class="bank"><button type="button" class="key" data-kind="note" aria-pressed="true">Note</button>
      <button type="button" class="key" data-kind="vital" aria-pressed="false">Vital</button></div>
    <textarea id="noteText" rows="3" required aria-label="Note text" placeholder="Write a note"></textarea>
    <div id="vitalFields" hidden>
      <select id="vitalName" aria-label="Vital">${chart.vitals.map((v) => `<option value="${v.vital}">${v.label} (${v.unit})</option>`).join('')}</select>
      <input id="vitalValue" inputmode="decimal" aria-label="Vital value" placeholder="Value">
    </div>
    <div class="formRow">
      <label>Author<select id="author">${chart.roster.map((a) => `<option value="${a.id}">${esc(a.name)}</option>`).join('')}</select></label>
      <label>Care time<input id="care" placeholder="Now" aria-label="Care time in minutes and seconds" title="MM:SS.sss or elapsed seconds"></label>
    </div>
    <div class="formFoot"><button type="button" id="cancelEdit" hidden>Cancel</button><button class="key" id="write">Chart note</button></div>
    <output role="alert" id="refusal"></output>
  </form>`;
}

function careTime(value) {
  if (!value.trim()) return null;
  const parts = value.trim().match(/^(?:(\d+):([0-5]\d)|(\d+))(?:\.(\d{1,9}))?$/);
  if (!parts) throw Error('Use mm:ss or elapsed seconds for care time.');
  return (
    ((+parts[1] || 0) * 60 + Number(parts[2] ?? parts[3])) * ns + Number((parts[4] || '').padEnd(9, '0'))
  );
}

function review(s) {
  const { chart, observations: obs, belief } = s.data;
  const clip = s.clip,
    i = at(clip.t, s.t),
    time = obs.t.at(-1);
  const action = s.decision && s.decision.at <= s.t ? s.decision : null;
  const forecast = belief?.forecast;
  const j = forecast ? forecast.times.indexOf(time) : -1;
  const inside = clip.leg[i];
  const base = at(clip.t, 305);
  const k = belief && s.t >= 305 ? at(belief.reserve.times, s.t) : -1;
  const expected = k >= 0 ? belief.reserve.median[k] : null;
  const difference =
    k >= 0 ? clip.leg[at(clip.t, belief.reserve.times[k])] - clip.leg[base] - expected : null;
  const current = chart.entries.slice().sort((a, b) => b.charted - a.charted)[0];
  const history = clip.history
    .filter(([t]) => t <= s.t)
    .map(([t, p]) => clock(t, false) + ' ' + p)
    .join(' → ');
  const fresh =
    current && current.kind === 'vital' ? { 'ABP mean': 'map', HR: 'hr' }[current.content.vital] : null;
  const q = fresh ? at(clip.observations.available, current.care / ns) : -1;
  const reading = fresh && clip.observations[fresh][q];
  const compared =
    !s.alternate && !s.spectator && Number.isFinite(reading)
      ? `<p>Chart minus monitor at care time <b>${delta(current.content.value - reading)} ${fresh === 'hr' ? 'bpm' : 'mmHg'}</b></p>`
      : '';
  const gap =
    action && !s.alternate && !s.spectator && belief
      ? `<p>${cap(action.name)} chosen at ${clock(action.at, false)} · gain ${fixed(action.gain, 3)}<br>Gap to best available gain <b>${fixed(action.gap, 3)}</b></p>`
      : `<p>${s.alternate ? 'Alternate replay · unscored' : s.spectator ? 'Spectator · unscored' : 'No choice recorded by this time'}</p>`;
  return `<section class="track truth"><h3>Truth <small>State</small></h3>
    <div class="pair"><div>Leg veins<b>${fixed(inside)} mL</b></div><div>Right atrium<b>${fixed(clip.ra[i])} mL</b></div></div>
    <p>${esc(history || 'At admission')}</p></section>
    <section class="track known"><h3>Knowable <small>Estimate at 05:00</small></h3>
    ${j < 0 ? '<p>No forecast at this instant</p>' : `<div class="pair"><div>Expected MAP<b>${fixed(forecast.q05[j])}–${fixed(forecast.q95[j])}</b></div><div>Actual − median<b>${delta(obs.map.at(-1) - forecast.median[j])} mmHg</b></div></div>`}
    ${k < 0 ? '' : `<p>Leg filling at ${clock(belief.reserve.times[k], false)} · estimated ${delta(expected)} mL<br>State − estimate <b>${delta(difference)} mL</b></p>`}
    </section>
    <section class="track acted"><h3>Charted &amp; acted <small>At the time</small></h3>${gap}
    ${current ? `<p class="review-note">${when(current.charted)} · ${title(current, chart)}</p>${compared}` : '<p>No chart entries yet</p>'}
    </section>
    <details class="method"><summary>How to read the comparison</summary>
     <p>Only information available at the cursor is shown. The leg comparison uses change since 05:05 at the latest forecast sample. Pressure uses the latest arrived reading and the middle 90% of 64 estimates.</p>
     <p>${esc(forecast?.method || 'Estimates start at 05:00.')}</p>
     <p>The action gap compares expected information at the decision, independent of the outcome. It does not judge care. The chart belongs to the original encounter.</p>
    </details>`;
}

export function slate(s, { write, pause, refresh, resize }) {
  let active = '',
    kind = 'note',
    amendment,
    prior = '',
    sending = false;
  const locked = () => s.unveil || s.spectator;
  const panel = $('slate');
  function mode(next, editing = null) {
    kind = next;
    amendment = editing;
    for (const b of panel.querySelectorAll('[data-kind]')) {
      b.disabled = !!editing && b.dataset.kind !== next;
      b.setAttribute('aria-pressed', b.dataset.kind === next);
    }
    $('cancelEdit').hidden = !editing;
    $('noteText').hidden = $('noteText').disabled = next !== 'note';
    $('vitalFields').hidden = next !== 'vital';
    $('vitalValue').required = next === 'vital';
    $('vitalName').disabled = !!editing;
    $('write').textContent = editing ? 'Save amendment' : 'Chart ' + next;
    $('refusal').textContent = '';
    if (editing) {
      $('care').value = when(editing.care);
      if (next === 'note') $('noteText').value = editing.content.text;
      else {
        $('vitalName').value = editing.content.vital;
        $('vitalValue').value = editing.content.value;
      }
      $(next === 'note' ? 'noteText' : 'vitalValue').focus();
    }
  }
  function clear() {
    if (!$('entryForm')) return;
    const author = $('author').value;
    $('entryForm').reset();
    $('author').value = author;
    mode(kind);
  }
  async function submit(e) {
    e.preventDefault();
    if (sending || locked()) return;
    pause();
    const ref = $('refusal');
    const submit = $('write');
    sending = submit.disabled = true;
    try {
      const payload = {
        author: $('author').value,
        kind,
        writeId: crypto.randomUUID(),
        content:
          kind === 'note'
            ? { text: $('noteText').value }
            : { vital: $('vitalName').value, value: $('vitalValue').value },
        care: careTime($('care').value),
      };
      if (amendment) Object.assign(payload, { entry: amendment.entry, replaces: amendment.number });
      await write(payload);
      if (ref.isConnected) clear();
      await refresh();
    } catch (err) {
      ref.textContent = err.message;
    } finally {
      sending = submit.disabled = false;
    }
  }
  function update(force = false) {
    if (!active) return;
    const { chart, observations } = s.data;
    $('asof').textContent = clock(s.t);
    const key = [
      Math.floor(s.t),
      s.action,
      chart.now < (amendment?.charted ?? 0),
      ...chart.entries.map((v) => v.entry + v.number),
    ].join('|');
    if (!force && prior === key) return;
    prior = key;
    if (active === 'review') {
      const expanded = panel.querySelector('details')?.open;
      $('review').innerHTML = review(s);
      if (expanded) panel.querySelector('details').open = true;
      return;
    }
    if (amendment && !chart.entries.some((v) => v.entry === amendment.entry && v.number === amendment.number))
      clear();
    $('notes').innerHTML = entries(chart, !locked());
    const statement = chart.statements.at(-1);
    $('statement').textContent = statement
      ? 'Monitor connected at ' + when(statement.at) + ' · HR / MAP'
      : 'Awaiting monitor';
    const n = observations.t.length;
    $('arrivals').innerHTML = Array.from({ length: Math.min(n, 10) }, (_, j) => {
      const i = n - 1 - j;
      return `<div class="arrival"><time>${clock(observations.t[i], false)}</time><span>${fixed(observations.hr[i], 0)} bpm</span><span>${fixed(observations.map[i], 1)} mmHg</span></div>`;
    }).join('');
  }
  function open(next) {
    active = next;
    $('shell').classList.toggle('expanded', !!next);
    $('chart').setAttribute('aria-expanded', next === 'chart');
    $('reveal').querySelector('span').textContent = s.unveil ? 'Debrief' : 'Unveil';
    $('reveal').setAttribute('aria-pressed', next === 'review');
    panel.hidden = !next;
    panel.replaceChildren();
    if (next) {
      const chart = next === 'chart';
      panel.innerHTML = `<header><h2>${chart ? 'Chart' : 'Debrief'}</h2><time id="asof"></time>
        <button class="key" id="stow" aria-label="Close slate"><svg viewBox="0 0 24 24"><path d="M5 5l14 14M5 19L19 5"/></svg></button></header>
        <div class="slateBody">${
          chart
            ? `${locked() ? '<p class="empty">Original encounter · read only<br><a href="/" target="_blank" rel="noopener">New encounter ↗</a></p>' : form(s.data.chart)}
        <div id="notes"></div><details id="monitor"><summary>Monitor readings</summary><p id="statement"></p><div id="arrivals"></div></details>`
            : '<div id="review"></div>'
        }</div>`;
      $('stow').onclick = () => open('');
      if ($('entryForm')) {
        mode('note');
        $('entryForm').onsubmit = submit;
        $('entryForm').onfocusin = () => pause();
        $('cancelEdit').onclick = clear;
        for (const b of panel.querySelectorAll('[data-kind]')) b.onclick = () => mode(b.dataset.kind);
      }
      update(true);
    }
    resize();
  }
  panel.onclick = (e) => {
    const id = e.target.closest('[data-amend]')?.dataset.amend;
    if (!id || locked()) return;
    pause();
    const row = s.data.chart.entries.find((r) => r.entry === id);
    if (row) mode(row.kind, row);
  };
  return { sending: () => sending, update, open, toggle: (name) => open(active === name ? '' : name), clear };
}
