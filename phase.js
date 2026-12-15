import * as T from 'three';

const vertex = `
attribute vec3 other;
attribute vec2 edge;
attribute vec3 tint;
attribute float stamp;
attribute float along;
varying float d;
varying vec3 c;
varying float when;
varying float vAlong;
uniform float width;
uniform float aspect;
void main(){
 vec4 p=projectionMatrix*modelViewMatrix*vec4(position,1.);
 vec4 q=projectionMatrix*modelViewMatrix*vec4(other,1.);
 vec2 dir=(q.xy/q.w-p.xy/p.w)*vec2(aspect,1.);
 vec2 n=vec2(-dir.y,dir.x)/max(length(dir),1.e-6);
 p.xy+=n*edge.x*edge.y*width*p.w/vec2(aspect,1.);
 gl_Position=p;d=edge.x;c=tint;when=stamp;vAlong=along;
}`;
const fragment = `
varying float d;
varying vec3 c;
varying float when;
varying float vAlong;
uniform float time;
uniform float strength;
uniform float future;
void main(){
 float a=abs(d);float pixel=fwidth(d);
 float line=1.-smoothstep(.19-pixel*.48,.19+pixel*.52,a);
 float light=.2*pow(1.-a,2.)+.8*line;
 if(future>.5){
  float ph=fract(vAlong*2.2);
  float dash=smoothstep(.32,.42,ph)*(1.-smoothstep(.92,.99,ph));
  gl_FragColor=vec4(c,strength*light*dash);
 }else{
  float dt=time-when;
  float fade=dt<0.?0.:.25+.75*exp(-dt*.33);
  gl_FragColor=vec4(min(c*1.18,vec3(1.)),strength*light*fade);
 }
}`;
function ribbon(children, width, strength, future = false) {
  const v = [],
    other = [],
    e = [],
    c = [],
    time = [],
    along = [],
    idx = [];
  for (const points of children) {
    let dist = 0;
    const u = points.map((pt, k) => {
      if (Number.isFinite(pt.u)) return pt.u;
      if (k > 0) {
        const prev = points[k - 1].p,
          curr = pt.p;
        dist += Math.hypot(curr[0] - prev[0], curr[1] - prev[1], curr[2] - prev[2]);
      }
      return dist;
    });
    for (let i = 1; i < points.length; i++) {
      const start = v.length / 3;
      for (let j of [0, 1])
        for (let sign of [-1, 1]) {
          const idxPt = i - 1 + j;
          const a = points[idxPt],
            b = points[i - j];
          v.push(...a.p);
          other.push(...b.p);
          e.push(sign, j ? -1 : 1);
          c.push(...a.color);
          time.push(a.t);
          along.push(u[idxPt]);
        }
      idx.push(start, start + 2, start + 1, start + 1, start + 2, start + 3);
    }
  }
  const geo = new T.BufferGeometry();
  for (let [name, arr, count] of [
    ['position', v, 3],
    ['other', other, 3],
    ['edge', e, 2],
    ['tint', c, 3],
    ['stamp', time, 1],
    ['along', along, 1],
  ])
    geo.setAttribute(name, new T.Float32BufferAttribute(arr, count));
  geo.setIndex(idx);
  const material = new T.ShaderMaterial({
    vertexShader: vertex,
    fragmentShader: fragment,
    side: T.DoubleSide,
    depthTest: false,
    depthWrite: false,
    blending: T.NormalBlending,
    transparent: true,
    uniforms: {
      time: { value: 0 },
      future: { value: Number(future) },
      aspect: { value: 1 },
      width: { value: width },
      strength: { value: strength },
    },
  });
  material.forceSinglePass = true;
  return new T.Mesh(geo, material);
}
const mint = [0.42, 0.9, 0.79],
  ivory = [0.92, 0.89, 0.8],
  red = [0.98, 0.45, 0.33],
  modelColor = [0.72, 0.85, 0.92];
function wheel(a, r, y, off = 0) {
  return [Math.cos(a) * r + off, y, Math.sin(a) * r];
}
function axle(group, radius) {
  const lines = [0, 5.4, 0, 0, -5.4, 0],
    tau = Math.PI * 2;
  for (let j = 0; j <= 40; j++) {
    const y = j * 0.25 - 5,
      l = j % 4 ? 0.08 : 0.22;
    lines.push(-l, y, 0, l, y, 0);
  }
  for (let i = 0; i < 120; i++) {
    const a = (i * tau) / 120;
    lines.push(...wheel(a, radius, -3.4), ...wheel(a, radius + (i % 10 ? 0.12 : 0.34), -3.4));
  }
  for (let r of [radius / 2, radius]) {
    for (let i = 0; i < 120; i++)
      lines.push(...wheel((i * tau) / 120, r, -3.4), ...wheel(((i + 1) * tau) / 120, r, -3.4));
  }
  let g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(lines, 3));
  group.add(
    new T.LineSegments(g, new T.LineBasicMaterial({ color: '#6b8f8b', transparent: true, opacity: 0.36 })),
  );
}
function fan(curves, action) {
  const middle = curves.times.map((_, i) => curves[action].map((row) => row[i][0]).sort((a, b) => a - b)[32]);
  const pts = curves[action].map((path) =>
    path.map(([leg, inter, vein], i) => ({
      p: [
        -4.1 + Math.sqrt(curves.times[i] / 300) * 8.2,
        Math.asinh((leg - middle[i]) * 0.75),
        inter * 0.075 + vein * 0.018,
      ],
      t: curves.times[i],
      color: modelColor,
    })),
  );
  const mesh = ribbon(pts, 0.011, 0.22, true);
  mesh.renderOrder = 1;
  return mesh;
}
export function phase(kind, clip, model, action) {
  const group = new T.Group(),
    points = [],
    aux = [],
    ribbons = [],
    anchors = { axis: [0, 4.55, 0] };
  const head = new T.Mesh(
    new T.SphereGeometry(0.14, 20, 12),
    new T.MeshBasicMaterial({ color: 0xefb956, transparent: true, opacity: 1, depthTest: false }),
  );
  head.renderOrder = 4;
  const n = clip.t.length,
    turn = Math.PI * 2;
  axle(group, 4.2);
  if (kind === 'volume') {
    const cone = fan(model.cones, action);
    ribbons.push(cone);
    anchors.end = [4.1, 0, 0];
    const times = model.cones.times,
      median = times.map((_, i) => model.cones[action].map((row) => row[i][0]).sort((a, b) => a - b)[32]);
    const baseline = clip.t.findLastIndex((t) => t <= 305);
    for (let i = baseline; i < n; i++) {
      const t = clip.t[i],
        dt = Math.max(0, t - 305);
      if (dt > 300) break;
      const j = Math.min(
        times.length - 2,
        times.findLastIndex((x) => x <= dt),
      );
      const ref = median[j] + ((median[j + 1] - median[j]) * (dt - times[j])) / (times[j + 1] - times[j]);
      // A bounded projection keeps large measured residuals in the field of view.
      const delta = clip.leg[i] - clip.leg[baseline] - ref;
      points.push({
        t,
        p: [
          -4.1 + Math.sqrt(dt / 300) * 8.2,
          Math.asinh(delta * 0.75),
          (clip.inter[i] - clip.inter[baseline]) * 0.075 + (clip.central[i] - clip.central[baseline]) * 0.018,
        ],
        color: mint,
      });
    }
  } else
    for (let i = 0; i < n; i++) {
      const a = clip.phase[i] * turn,
        t = clip.t[i];
      if (kind === 'drift') {
        const na = clip.sodium[i] - clip.sodium[0],
          cl = clip.chloride[i] - clip.chloride[0];
        points.push({
          p: wheel(a, 2.62 + na * 2.3, -1.7 + na * 15, na * 5.4),
          t,
          color: na > 0.04 ? red : mint,
        });
        aux.push({ p: wheel(a, 2.34 + cl * 2.1, -1.7 + cl * 15, cl * 5.4), t, color: ivory });
      } else {
        const displacement = (clip.leg[i] - clip.leg[0]) * 0.0185;
        const radius = 2.1 + (clip.lv[i] - 41) * 0.03;
        points.push({
          p: wheel(a, radius, -1.78 + clip.lvp[i] * 0.023 + displacement * 0.82, displacement - 0.98),
          t,
          color: mint,
        });
        aux.push({
          p: wheel(
            a,
            1.95 + (clip.rv[i] - 47) * 0.021,
            -1.86 + clip.rvp[i] * 0.059 + displacement * 0.82,
            displacement - 0.98,
          ),
          t,
          color: ivory,
        });
      }
    }
  const mainStrength = kind === 'drift' ? 0.68 : 0.95;
  const main = ribbon(
    [points],
    kind === 'volume' ? 0.022 : kind === 'drift' ? 0.008 : 0.014,
    mainStrength,
  );
  main.renderOrder = 3;
  ribbons.push(main);
  if (aux.length) {
    const secondary = ribbon([aux], 0.009, kind === 'drift' ? 0.44 : 0.62);
    secondary.renderOrder = 2;
    ribbons.push(secondary);
  }
  group.add(...ribbons, head);
  let tick = -1;
  return {
    group,
    anchors,
    update(f, aspect) {
      const time = kind === 'volume' ? f.t : kind === 'drift' ? Math.min(clip.end, f.t) : (f.t + 10) % 50;
      let i = points.findLastIndex((a) => a.t <= time);
      const maskMix = Math.max(0, Math.min(1, Number.isFinite(f.maskMix) ? f.maskMix : f.masked ? 1 : 0));
      if (kind === 'volume') ribbons[0].visible = !f.withhold;
      if (kind === 'volume' && (f.masked || f.withhold || maskMix >= 0.99)) {
        main.visible = false;
        head.visible = false;
      } else {
        main.visible = true;
        head.visible = i >= 0;
        const reveal = kind === 'volume' ? 1 - maskMix : 1;
        main.material.uniforms.strength.value = mainStrength * reveal;
        head.material.opacity = reveal;
      }
      if (i !== tick || !anchors.head) {
        tick = i;
        anchors.head = points[Math.max(0, i)].p;
        head.position.set(...anchors.head);
      }
      for (const strip of ribbons) {
        strip.material.uniforms.time.value = time;
        strip.material.uniforms.aspect.value = aspect;
      }
    },
  };
}
