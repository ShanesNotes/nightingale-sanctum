// Checkout inspector. Keep navigation local so following a ticket never changes the replay.
const style = `
.inspector {
  --fi-dim:#b2cac6; --fi-edge:#304546; --fi-panel:#101f21;
  display:grid; grid-template-rows:auto minmax(0,1fr); width:100%; height:100%; color:var(--ivory);
  background:#0b181a; text-transform:none; font:500 15px/1.4 var(--sans); letter-spacing:0;
  font-variant-numeric:tabular-nums; text-align:left; container:forge / inline-size;
}
.inspector * {box-sizing:border-box; scrollbar-width:thin; scrollbar-color:#4e716e #0b181a}
.inspector ::selection {color:#112020; background:var(--teal)}
.inspector button,.inspector input {
  min-height:0; height:auto; margin:0; border:0; border-radius:0; box-shadow:none; padding:0;
  background:none; text-align:left; letter-spacing:inherit; text-transform:none;
  font:inherit; color:inherit; cursor:pointer; white-space:normal;
}
.inspector button:focus-visible,.inspector input:focus {outline:2px solid var(--amber); outline-offset:-2px}
.inspector button:hover,.inspector a:hover {color:white; background:#213b3a}
.inspector .fi-nav {display:grid; grid-template-columns:repeat(6,1fr); border-block:1px solid var(--fi-edge); background:var(--fi-panel)}
.inspector .fi-nav button {display:flex; align-items:center; justify-content:center; gap:.65em; min-height:32px; padding:14px 3px; font:650 15px var(--cond); text-transform:uppercase; letter-spacing:.05em}
.inspector .fi-nav button[aria-current] {box-shadow:inset 0 -3px var(--amber); color:var(--amber); background:#292b24}
.inspector .fi-main {display:grid; grid-template-columns:minmax(255px,31%) minmax(0,1fr); min-height:0}
.inspector .fi-sidebar {border-right:1px solid var(--fi-edge); display:grid; grid-template-rows:auto minmax(0,1fr); min-height:0}
.inspector .fi-sidebar input {cursor:text; font:500 15px var(--sans); color:white; caret-color:var(--amber); padding:16px 20px; width:100%; border-bottom:1px solid var(--fi-edge); background:#091315}
.inspector .fi-sidebar input::placeholder {color:var(--fi-dim)}
.inspector .fi-list,.inspector .fi-detail {overflow:auto; min-height:0; overscroll-behavior:contain; scrollbar-gutter:stable}
.inspector .fi-list button {display:flex; align-items:baseline; gap:10px; width:100%; min-height:32px; padding:11px 17px; border-bottom:1px solid #243738; font:550 16px/1.23 var(--cond)}
.inspector .fi-list button[aria-current] {background:#292920; color:white; box-shadow:inset 3px 0 var(--amber)}
.inspector .fi-list button span {overflow-wrap:anywhere}
.inspector .fi-list button b {flex:none; font:500 12px var(--mono); color:var(--teal)}
.inspector .fi-list button small {color:var(--fi-dim); margin-left:auto; font:500 11px var(--mono); flex:none}
.inspector .fi-list p {padding:12px 18px;}
.inspector .fi-detail {padding:24px clamp(18px,3cqw,34px) 44px; overflow-wrap:anywhere}
.inspector .fi-detail h3 {font:650 clamp(22px,3cqw,31px)/1.1 var(--cond); color:var(--ivory); margin:0; letter-spacing:0; text-transform:none; text-wrap:balance}
.inspector .fi-detail h4 {font:650 15px var(--cond); letter-spacing:.08em; text-transform:uppercase; margin:23px 0 6px; color:var(--fi-dim)}
.inspector .fi-detail p {margin:6px 0 9px; line-height:1.42; max-width:70ch}
.inspector .fi-detail code,.inspector .fi-nav small,.inspector .fi-detail pre {background:none; color:var(--fi-dim); font:500 12px/1.5 var(--mono)}
.inspector .fi-detail pre {white-space:pre-wrap}
.inspector .fi-detail .fi-path {display:block; margin-top:28px; padding-top:10px; border-top:1px solid var(--fi-edge); font-size:11px}
.inspector .fi-detail .fi-note {color:var(--fi-dim); font-size:14px}
.inspector .fi-detail .fi-item {display:grid; grid-template-columns:auto minmax(0,1fr) auto; align-items:baseline; gap:12px; min-height:32px; padding:10px 0; border-top:1px solid #2c4141; width:100%; font:550 16px/1.25 var(--cond)}
.inspector .fi-detail .fi-item b {font:500 12px var(--mono); min-width:54px; color:var(--teal)}
.inspector .fi-detail .fi-item small {text-transform:uppercase; font:600 12px var(--cond); color:var(--fi-dim); letter-spacing:.06em}
.inspector .fi-detail .fi-item span code {display:block; margin-top:3px}
.inspector .fi-detail .fi-inline {color:var(--teal); padding:1px 3px; font:500 13px var(--mono); border-bottom:1px dotted #658884}
.inspector .fi-detail .fi-grid {display:grid; grid-template-columns:minmax(0,1fr) minmax(0,1fr); gap:20px}
.inspector .fi-grid>div {min-width:0}
.inspector .fi-grid .fi-item {gap:7px}
.inspector .fi-grid .fi-item b {min-width:32px}
.inspector .fi-warn,.inspector .fi-list button .fi-warn,.inspector .fi-detail code.fi-warn {color:var(--amber)}
.inspector .fi-bad {color:var(--red)}
.inspector .fi-good,.inspector .fi-detail .fi-good {color:var(--teal)}
.inspector .fi-detail .fi-scale {display:flex; align-items:center; gap:12px; margin:10px 0}
.inspector .fi-scale b {font:500 12px var(--mono); min-width:53px}
.inspector .fi-scale div {background:#223636; flex:1; height:11px; mask-image:repeating-linear-gradient(to right,black 0 5px,transparent 5px 7px)}
.inspector .fi-scale i {display:block; background:var(--teal); height:100%}
.inspector .fi-scale code {color:var(--ivory)}
.inspector .fi-detail svg {display:block; width:100%; height:auto; max-height:none; margin:12px 0; background:#091517; border-block:1px solid var(--fi-edge); overflow:visible}
.inspector svg a {cursor:pointer; outline:none}
.inspector svg a:hover circle,.inspector svg a:focus circle {stroke:white; stroke-width:2.5; r:6px}
.inspector svg text {font:500 11px var(--mono); fill:#b2cac6; user-select:none}
.inspector .fi-detail a {color:var(--teal); text-underline-offset:3px}
.inspector .fi-dag-wrap {overflow-x:auto}
.inspector .fi-dag-wrap svg {min-width:495px}
.inspector .fi-legend {display:flex; flex-wrap:wrap; gap:6px 16px; font:550 13px var(--cond); color:var(--fi-dim)}
.inspector .fi-legend span {display:flex; align-items:center; gap:5px}
.inspector .fi-legend i {height:7px; width:7px; border-radius:100%}
@container forge (max-width:740px) {
  .inspector .fi-nav {grid-template-columns:repeat(3,1fr)}
  .inspector .fi-nav button {font-size:13px; padding:10px 2px}
  .inspector .fi-main {grid-template-columns:minmax(150px,33%) minmax(0,1fr)}
  .inspector .fi-list button {font-size:14px; gap:6px; padding:9px}
  .inspector .fi-list button b {font-size:11px}
  .inspector .fi-list button small {display:none}
  .inspector .fi-detail .fi-grid {grid-template-columns:1fr; gap:0}
  .inspector .fi-detail .fi-item {gap:8px; grid-template-columns:auto minmax(0,1fr)}
  .inspector .fi-detail .fi-item small {display:none}
}
@container forge (max-width:500px) {
  .inspector .fi-main {grid-template-columns:minmax(0,1fr); grid-template-rows:minmax(90px,30%) minmax(0,1fr)}
  .inspector .fi-sidebar {border-bottom:1px solid #527776; border-right:0}
  .inspector .fi-sidebar input {padding:9px 14px; font-size:16px}
  .inspector .fi-list button {padding:8px 14px}
  .inspector .fi-detail {padding:16px 14px}
}`;

const esc = (value) =>
  String(value ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );
const pad = (n) => String(n).padStart(2, '0');
const tAbbr = (t) =>
  ({
    body: 'BD',
    research: 'RE',
    'generative-physiology': 'GP',
    'native-contract': 'NC',
    foundation: 'FD',
    'evidence-library': 'EL',
    'clinical-workspace': 'CW',
  })[t.effort] ?? t.effort;
const tCode = (t) => tAbbr(t) + ' ' + t.number;
const arrowCode = (a) => a.from + ' → ' + a.to;
const bodyId = (n) => 'body ' + pad(n);
const part = (tab, id) => `data-fi="${tab}" data-value="${esc(id)}"`;
const inline = (tab, id, name) =>
  `<button type="button" class="fi-inline" ${part(tab, id)}>${esc(name)}</button>`;
const item = (tab, id, code, name, extra = '', lower = '') =>
  `<button type="button" class="fi-item" ${part(tab, id)}><b>${esc(code)}</b><span>${esc(name)}${lower ? `<code>${esc(lower)}</code>` : ''}</span><small>${esc(extra)}</small></button>`;
const note = (t) => `<p class="fi-note">${esc(t)}</p>`;
const heading = (t) => `<h3>${esc(t)}</h3>`;
const section = (t) => `<h4>${esc(t)}</h4>`;
const source = (t) => `<code class="fi-path">${esc(t)}</code>`;
const poolCount = (site) => Object.values(site.spaces).reduce((n, arr) => n + arr.length, 0);
const groupColors = {
  closed: '#507370',
  frontier: '#7ce2cb',
  blocked: '#efbd61',
  human: '#f77d5e',
  claimed: '#ede6cd',
  other: '#92a7b8',
};
const byId = (data) => new Map(data.map((x) => [String(x.id), x]));

function graph(tickets, current) {
  const cols = 39;
  const positions = new Map();
  const sets = [...new Set(tickets.map((t) => t.effort))];
  const labels = [],
    nodes = [],
    edges = [],
    highlighted = [];
  let y = 17;
  for (const key of sets) {
    const list = tickets.filter((t) => t.effort === key);
    for (const [idx, t] of list.entries()) {
      if (idx && !(idx % cols)) y += 17;
      if (!(idx % cols)) labels.push(`<text x="10" y="${y + 3.7}">${esc(tCode(t))}</text>`);
      positions.set(t.id, [68 + (idx % cols) * 15.7, y]);
    }
    y += 24;
  }
  const related = new Set(current.deps);
  for (const t of tickets) {
    const [x, b] = positions.get(t.id);
    for (const dep of t.deps) {
      const [a, d] = positions.get(dep);
      const focus = t === current || dep === current.id;
      if (focus) related.add(t.id);
      const color = focus ? (t === current ? '#efbd61' : '#7ce2cb') : '#66928f';
      const bow = b === d ? Math.min(13, 4 + Math.abs(x - a) / 9) : 0;
      const curve = `M${a},${d} C${a + (x - a) * 0.32},${d - bow} ${x - (x - a) * 0.32},${b - bow} ${x},${b}`;
      (focus ? highlighted : edges).push(
        `<path d="${curve}" stroke="${color}" stroke-width="${focus ? 1.7 : 0.85}"/>`,
      );
    }
  }
  for (const t of tickets) {
    const [x, b] = positions.get(t.id);
    const text = esc(`${t.id} · ${t.title} / ${t.status}`);
    const dot = t === current ? '#fff7da' : groupColors[t.group];
    const ring =
      t === current
        ? '#fff7da'
        : current.deps.includes(t.id)
          ? '#efbd61'
          : related.has(t.id)
            ? '#7ce2cb'
            : null;
    nodes.push(`<a ${part('tickets', t.id)} tabindex="${t === current ? 0 : -1}" role="button" aria-label="${text}"><title>${text}</title>
      <rect x="${x - 8}" y="${b - 8}" width="16" height="16" fill="transparent"/>
      ${ring ? `<circle cx="${x}" cy="${b}" r="7.1" fill="none" stroke="${ring}" stroke-width="1.4"/>` : ''}
      <circle cx="${x}" cy="${b}" r="4.85" fill="${dot}" stroke="#091517"/></a>`);
  }
  const legend = Object.entries(groupColors)
    .map(([k, c]) => {
      const n = tickets.filter((t) => t.group === k).length;
      return n ? `<span><i style="background:${c}"></i>${n} ${k}</span>` : '';
    })
    .join('');
  return `<div class="fi-dag-wrap"><svg viewBox="0 0 682 ${y - 5}" aria-label="Ticket dependency graph by effort and number">
    ${labels.join('')}<g fill="none" opacity=".27">${edges.join('')}</g><g fill="none">${highlighted.join('')}</g>${nodes.join('')}
    </svg></div><div class="fi-legend">${legend}</div>`;
}

function telemetry(id, live) {
  const lapse = (key) =>
    live?.[key]?.error
      ? `<p class="fi-warn">${esc(key)} unavailable · ${esc(live[key].error)}</p>`
      : note('Reading ' + key + '…');
  const time = (key) => (live?.[key]?.at ? new Date(live[key].at * 1000).toLocaleTimeString() : '');
  const meter = (label, value, suffix) => `<div class="fi-scale"><b>${label}</b>
    <div><i style="width:${Math.max(0, Math.min(100, value))}%"></i></div><code>${suffix}</code></div>`;
  const memory = (key, v) =>
    meter(key, (100 * v.used) / v.total, `${v.used.toFixed(1)} / ${v.total.toFixed(1)} GiB`);
  const { host, gpu, git, github, frontier } = Object.fromEntries(
    Object.entries(live || {}).map(([k, v]) => [k, v?.data]),
  );
  switch (id) {
    case 'host':
      return (
        heading('Hardware telemetry') +
        section((host?.name || 'Beelink') + '   ·   ' + time('host')) +
        (host
          ? meter('CPU', host.cpu, host.cpu.toFixed(1) + '%') +
            memory('RAM', host) +
            note(
              `${host.cores} logical CPUs. Load averages over 1, 5 and 15 minutes   ${host.load.map((x) => x.toFixed(2)).join(' / ')}`,
            )
          : lapse('host')) +
        section('Ryzen   ·   ' + time('gpu')) +
        (gpu
          ? meter('GPU', gpu.util, gpu.util.toFixed(0) + '%') +
            memory('VRAM', { used: gpu.used / 1024, total: gpu.total / 1024 }) +
            note(gpu.name + ' · ' + gpu.temp + ' °C')
          : lapse('gpu')) +
        source('Host /proc/stat, /proc/meminfo, getloadavg   ·   Ryzen nvidia-smi')
      );
    case 'git':
      return (
        heading('Worktrees') +
        (git
          ? `<p><code>HEAD ${esc(git.head)}</code></p>` +
            git.worktrees
              .map(
                (w) =>
                  `<div class="fi-item"><b>${esc(w.sha)}</b><span>${esc(w.branch)}<code>${esc(w.path)}</code></span></div>`,
              )
              .join('') +
            source('git worktree list --porcelain   ·   ' + time('git'))
          : lapse('git'))
      );
    case 'github':
      return (
        heading('Recent pull requests') +
        (github
          ? section('ShanesNotes/nightingale   ·   ' + time('github')) +
            (github
              .map(
                (pr) => `<div class="fi-item"><b>#${Number(pr.number)}</b><span>
      <a target="_blank" rel="noopener noreferrer" href="https://github.com/ShanesNotes/nightingale/pull/${Number(pr.number)}">${esc(pr.title)}</a>
      <code>${esc(pr.updatedAt)}</code></span><small>${esc(pr.state)}</small></div>`,
              )
              .join('') || note('No results.'))
          : lapse('github'))
      );
    case 'frontier':
      return (
        heading('Frontier') +
        (frontier
          ? section('python3 -I tools/frontier --in-flight   ·   ' + time('frontier')) +
            (frontier.error ? `<p class="fi-warn">${esc(frontier.error)}</p>` : '') +
            `<pre>${esc(frontier.text)}</pre>`
          : lapse('frontier'))
      );
  }
}

export function inspect(container, { structure, tickets, live }, start = 'systems', selected = 'CV') {
  const { systems, sites, stores, arrows, holds, kept, networks, substrates, sources } = structure;
  const seals = [...holds, ...kept].sort((a, b) => a.id - b.id);
  const pages = {
    systems: {
      name: 'Systems',
      data: systems,
      initial: 'CV',
      label: (s) => [s.id, s.name, s.holds ? s.holds + ' held' : ''],
    },
    arrows: { name: 'Arrows', data: arrows, initial: 77, label: (a) => [a.id, a.name, arrowCode(a)] },
    holds: {
      name: 'Holds',
      data: seals,
      initial: 1,
      label: (h) => [h.card, h.name, h.ticket ? 'BD ' + pad(h.ticket) : 'Kept'],
    },
    network: {
      name: 'Anatomy',
      data: sites,
      initial: 'right_atrium',
      label: (s) => ['', s.name, poolCount(s) || ''],
    },
    tickets: {
      name: 'Tickets',
      data: tickets,
      initial: 'native-contract 112',
      label: (t) => [tCode(t), t.title, t.freeze ? 'G' : ''],
    },
    live: {
      name: 'Live',
      data: [
        { id: 'host', name: 'Hardware' },
        { id: 'github', name: 'Pull requests' },
        { id: 'git', name: 'Worktrees' },
        { id: 'frontier', name: 'Frontier' },
      ],
      initial: 'host',
      label: (x) => ['', x.name, ''],
    },
  };
  for (const page of Object.values(pages)) {
    page.map = byId(page.data);
    page.index = page.data.map((x) =>
      [
        page.label(x).join(' '),
        x.effort,
        x.status,
        x.group,
        x.kind,
        x.crate,
        x.title,
        x.rows,
        x.reason,
        x.id,
        x.species,
        x.owner,
        x.rust,
        x.number ? tCode(x).replace(' ', '') : '',
        x.ticket ? 'body ' + pad(x.ticket) : '',
        x.sites?.join(' '),
        x.spaces ? Object.values(x.spaces).flat().join(' ') : '',
        x.wired?.map((field) => field.name).join(' '),
        x.held?.map((field) => field.name).join(' '),
        x.freeze ? 'freeze' : '',
      ]
        .join(' ')
        .toLowerCase(),
    );
  }
  const linkCard = (id) => inline('systems', id, id);
  const linkSite = (id) => inline('network', id, pages.network.map.get(id).name);
  const linkTicket = (n) => inline('tickets', bodyId(n), bodyId(n));
  const showArrow = (a) => item('arrows', a.id, arrowCode(a), a.name, a.status);
  const showHold = (h) => item('holds', h.id, h.card, h.name, h.ticket ? 'body ' + pad(h.ticket) : 'Kept');
  const showTicket = (t) => item('tickets', t.id, tCode(t), t.title, t.freeze ? 'G · parked' : t.status);
  const links = (links) => links.join('   ');
  const rows = (label, list) => (list.length ? section(label + '   ·   ' + list.length) + list.join('') : '');
  const columns = (a, b) => `<div class="fi-grid"><div>${a}</div><div>${b}</div></div>`;
  const src = (file, n = '') => {
    const key = Object.keys(sources).find((x) => x.endsWith('/' + file));
    return source(`${key}${n ? ':' + n : ''}   ·   SHA-256 ${sources[key].slice(0, 12)}`);
  };
  function card(s) {
    const incoming = arrows.filter((a) => a.to === s.id);
    const outgoing = arrows.filter((a) => a.from === s.id);
    const owned = seals.filter((h) => h.card === s.id);
    const releases = seals.filter((h) => h.card !== s.id && h.owner === s.id);
    const posted = substrates.filter((x) => x.contributors.split(/[^A-Za-z]+/).includes(s.id));
    const heldCount = owned.filter((h) => h.ticket).length;
    return (
      heading(s.id + '   /   ' + s.title) +
      `<p>${esc(s.scope)}</p>
      <code class="fi-good">${esc(s.crate || 'No system crate')}   ·   ${s.slice ? 'slice + whole body' : 'whole body'}   ·   ${heldCount} ticketed holds${s.kept ? ' + ' + s.kept + ' kept' : ''}</code>` +
      columns(rows('Received', incoming.map(showArrow)), rows('Sent', outgoing.map(showArrow))) +
      rows('Stand-ins held here', owned.map(showHold)) +
      rows('Released here for another card', releases.map(showHold)) +
      rows(
        'Substrates naming ' + s.id,
        posted.map(
          (x) =>
            `<div class="fi-item"><b>${esc(x.id)}</b><span>${esc(x.name)}<code>${esc(x.contributors)}</code></span></div>`,
        ),
      ) +
      src('coupling-map.md')
    );
  }
  function coupling(a) {
    return (
      heading(a.id + '   /   ' + a.name) +
      `<p>${linkCard(a.from)} → ${linkCard(a.to)}</p>` +
      note('Whole body · ' + a.status + '     /     Slice · ' + a.slice) +
      (a.sliceReason ? note(a.sliceReason) : '') +
      (a.reason ? section('Anatomy relation') + `<p>${esc(a.reason)}</p>` : '') +
      rows(
        'Wired fields',
        a.wired.map(
          (f) =>
            `<p><code class="fi-good">${esc(f.name)}</code> · ${esc(f.unit)} ${f.projection ? ' at ' + esc(f.projection) : ''}   ${linkTicket(f.ticket)}</p>`,
        ),
      ) +
      rows(
        'Held fields',
        a.held.map(
          (f) =>
            `<p><code class="fi-warn">${esc(f.name)}</code> · ${esc(f.unit)}   ·   held by ${linkCard(f.holder)}</p>${note(f.reason)}`,
        ),
      ) +
      src('catalog.rs') +
      src('coupling-map.md', a.id)
    );
  }
  function seal(h) {
    const ticket = pages.tickets.map.get(bodyId(h.ticket));
    return (
      heading(h.name) +
      `<p>${linkCard(h.card)} holds this ${h.kind} on ${links(h.sites.map(linkSite))} in ${esc(h.space)}.</p>` +
      section('Stand-in') +
      `<p>${esc(h.reason)}</p>` +
      section('Release') +
      (h.ticket
        ? `<p>${linkCard(h.owner)} supplies the replacing law.</p>` +
          (ticket ? showTicket(ticket) : linkTicket(h.ticket))
        : note('Kept at rung 0. This row has no release ticket.')) +
      section('Body 01 references') +
      `<p>${linkTicket(1)}   <code>${esc(h.rows)}</code></p>` +
      note(
        `${holds.length} ticketed rows and ${kept.length} kept row in the hold table. A pool row may cover multiple sites.`,
      ) +
      src('table.rs', h.line)
    );
  }
  function site(s) {
    const connections = (end, other) =>
      networks
        .filter((x) => x[end] === s.id)
        .map((x) =>
          item('network', x[other], x.network, pages.network.map.get(x[other]).name, x.valve ? 'valve' : ''),
        );
    const children = sites.filter((x) => x.parent === s.id);
    const enclosure = structure.enclosures.find((x) => x.site === s.id);
    return (
      heading(s.name) +
      note(
        s.kind +
          '   ·   ' +
          s.height.toFixed(2) +
          ' m from hip, synthetic' +
          (s.tissue ? '   ·   ' + s.tissue : ''),
      ) +
      (s.parent
        ? `<p>Part of ${linkSite(s.parent)}${s.enclosure ? '   ·   enclosed by ' + linkSite(s.enclosure) : ''}</p>`
        : '') +
      (enclosure ? `<p>Fluid held by ${linkCard(enclosure.card)}</p>` : '') +
      (children.length ? `<p>Contains ${links(children.map((t) => linkSite(t.id)))}</p>` : '') +
      columns(rows('Flows in', connections('to', 'from')), rows('Flows out', connections('from', 'to'))) +
      section('Conserved pools   ·   ' + poolCount(s)) +
      Object.entries(s.spaces)
        .map(
          ([key, values]) =>
            `<p><code class="fi-good">${esc(key)}   ·   ${values.length}</code><br>${esc(values.join(', '))}</p>`,
        )
        .join('') +
      note(
        `${structure.pools.toLocaleString('en-US')} pools at ${stores.length} of ${sites.length} sites across the whole body.`,
      ) +
      rows('Hold table', seals.filter((h) => h.sites.includes(s.id)).map(showHold)) +
      src('anatomy.rs') +
      src('schema.rs')
    );
  }
  function issue(t) {
    const parents = t.deps.map((id) => pages.tickets.map.get(id));
    const children = tickets.filter((x) => x.deps.includes(t.id));
    const n = tickets.reduce((sum, x) => sum + x.deps.length, 0);
    return (
      heading(tCode(t) + '   /   ' + t.title) +
      note([t.id, t.kind, t.status, t.group, t.claimedBy].filter(Boolean).join('   ·   ')) +
      (t.freeze ? `<p class="fi-warn"><b>Seat Freeze G</b>   ${esc(t.freeze)}</p>` : '') +
      t.unparsed.map((x) => `<p class="fi-warn">${esc(x)}</p>`).join('') +
      graph(tickets, t) +
      note(`${n} dependency links. Select a point to trace prerequisites in amber and dependents in teal.`) +
      columns(rows('Prerequisites', parents.map(showTicket)), rows('Dependents', children.map(showTicket))) +
      rows('Release rows', seals.filter((h) => h.ticket && bodyId(h.ticket) === t.id).map(showHold)) +
      rows('Couplings', arrows.filter((a) => a.wired.some((f) => bodyId(f.ticket) === t.id)).map(showArrow)) +
      source(t.path)
    );
  }
  const renderers = {
    systems: card,
    arrows: coupling,
    network: site,
    tickets: issue,
    holds: seal,
    live: (x) => telemetry(x.id, live),
  };
  container.innerHTML = `<style>${style}</style><div class="inspector">
    <div class="fi-nav" role="navigation" aria-label="Inspection area"></div>
    <div class="fi-main"><div class="fi-sidebar"><input type="search" autocomplete="off" spellcheck="false">
      <div class="fi-list"></div></div><div class="fi-detail" tabindex="0" role="region" aria-label="Inspection details"></div></div></div>`;
  const root = container.querySelector('.inspector');
  const nav = root.querySelector('.fi-nav');
  const search = root.querySelector('input');
  const list = root.querySelector('.fi-list');
  const detail = root.querySelector('.fi-detail');
  nav.innerHTML = Object.entries(pages)
    .map(
      ([key, p]) =>
        `<button type="button" data-fi="${key}">${p.name}${key === 'live' ? '' : `<small>${key === 'holds' ? holds.length + '+' + kept.length : p.data.length}</small>`}</button>`,
    )
    .join('');
  let tab,
    active,
    timer,
    filtered,
    epoch = 0;
  function applyFilter(reveal = false) {
    const page = pages[tab];
    const terms = search.value.trim().toLowerCase().split(/\s+/);
    filtered = page.data.filter((x, i) => terms.every((w) => page.index[i].includes(w)));
    list.innerHTML =
      filtered
        .map((x) => {
          const [code, name, count] = page.label(x);
          return `<button type="button" ${part(tab, x.id)}${x === active ? ' aria-current="true"' : ''}>
        ${code ? `<b${x.freeze ? ' class="fi-warn"' : ''}>${esc(code)}</b>` : ''}<span>${esc(name)}</span>${count ? `<small>${esc(count)}</small>` : ''}</button>`;
        })
        .join('') || note('No matches. Clear the search to see all entries.');
    const current = list.querySelector('[aria-current]');
    if (reveal && current) {
      const top = current.getBoundingClientRect().top - list.getBoundingClientRect().top;
      if (top < 0 || top + current.offsetHeight > list.clientHeight)
        list.scrollTop += top - (list.clientHeight - current.offsetHeight) / 2;
    } else if (!reveal) list.scrollTop = 0;
  }
  const attached = () => root.isConnected && (!root.closest('dialog') || root.closest('dialog').open);
  async function poll() {
    const requested = epoch;
    let delay = 4000;
    if (!attached() || tab !== 'live') return;
    try {
      const response = await fetch('/api/live');
      if (!response.ok) throw new Error('Unavailable');
      const latest = await response.json();
      if (requested !== epoch) return;
      if (Object.values(latest).some((v) => v.pending)) delay = 650;
      live ||= {};
      for (const [key, v] of Object.entries(latest)) if (!v.pending || !live[key]?.data) live[key] = v;
      if (!attached() || tab !== 'live') return;
      if (!detail.contains(document.activeElement) || document.activeElement === detail) {
        const html = telemetry(active.id, live);
        if (detail.innerHTML !== html) detail.innerHTML = html;
      }
    } catch {
      if (tab === 'live' && requested === epoch) detail.innerHTML = note('Telemetry unavailable. Retrying…');
    }
    if (tab === 'live' && attached() && requested === epoch) timer = setTimeout(poll, delay);
  }
  function open(key, id, reset = false) {
    clearTimeout(timer);
    epoch++;
    const page = pages[key];
    const move = key !== tab;
    if (move || reset) search.value = '';
    tab = key;
    active = page.map.get(String(id)) || page.map.get(String(page.last ?? page.initial)) || page.data[0];
    page.last = active?.id;
    for (const button of nav.children) {
      if (button.dataset.fi === key) button.setAttribute('aria-current', 'page');
      else button.removeAttribute('aria-current');
    }
    search.hidden = key === 'live';
    search.placeholder = 'Search ' + page.name.toLowerCase();
    search.setAttribute('aria-label', search.placeholder);
    list.style.gridRow = search.hidden ? '1 / 3' : '2';
    applyFilter(true);
    detail.innerHTML = active ? renderers[key](active) : note('No entries in this checkout.');
    detail.scrollTop = 0;
    if (key === 'live') timer = setTimeout(poll, 250);
    const dag = detail.querySelector('.fi-dag-wrap');
    if (dag && dag.scrollWidth > dag.clientWidth) {
      const dot = dag.querySelector('a[tabindex="0"]');
      dag.scrollLeft =
        dot.getBoundingClientRect().left - dag.getBoundingClientRect().left - dag.clientWidth / 2;
    }
  }
  search.addEventListener('input', () => applyFilter());
  search.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && filtered.length) {
      e.preventDefault();
      open(tab, filtered[0].id);
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      list.querySelector('button')?.focus();
    }
  });
  root.addEventListener('keydown', (e) => {
    const el = e.target.closest('[data-fi]');
    if (!el) return;
    if (el.closest('svg') && e.key.startsWith('Arrow')) {
      const next = ['ArrowLeft', 'ArrowUp'].includes(e.key)
        ? el.previousElementSibling
        : el.nextElementSibling;
      if (next?.matches('a')) {
        e.preventDefault();
        next.focus();
      }
    }
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      const next = e.key === 'ArrowUp' ? el.previousElementSibling : el.nextElementSibling;
      if (el.parentNode === list && next) {
        e.preventDefault();
        next.focus();
      }
    }
    if (el.closest('svg') && ['Enter', ' '].includes(e.key)) {
      e.preventDefault();
      open(el.dataset.fi, el.dataset.value, true);
      detail.focus({ preventScroll: true });
    }
  });
  root.addEventListener('click', (e) => {
    const el = e.target.closest('[data-fi]');
    if (!el) return;
    const inList = list.contains(el),
      fromNav = nav.contains(el);
    open(el.dataset.fi, el.dataset.value, !inList);
    if (inList) list.querySelector('[aria-current]')?.focus({ preventScroll: true });
    else if (!fromNav) detail.focus({ preventScroll: true });
  });
  open(start, selected);
}
