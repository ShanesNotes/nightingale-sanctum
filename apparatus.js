import * as T from 'three';

const vessels = {
  lung: [0, 3.82, -0.7, 0.57, 1.55],
  pa: [-1.91, 3.45, 0, 0.34, 1.45],
  pv: [1.91, 3.45, 0, 0.34, 1.45],
  ra: [-1.86, 1.3, 0.65, 0.54, 1.72],
  rv: [-0.63, 1.24, 0.65, 0.51, 1.93],
  lv: [0.63, 1.24, 0.65, 0.51, 1.93],
  la: [1.86, 1.3, 0.65, 0.54, 1.72],
  central: [-3.48, 0.85, 0.1, 0.51, 3.77],
  arteries: [3.48, 0.85, 0.1, 0.51, 3.77],
  leg: [-2.84, -3.1, 0.28, 0.58, 2.93],
  legBed: [0, -3.1, 0.65, 0.51, 1.46],
  inter: [2.84, -3.1, 0.28, 0.58, 2.93],
  gut: [1.75, -0.94, -0.32, 0.33, 1.21],
  splanchnic: [-0.8, -0.94, -0.32, 0.36, 1.21],
  kidney: [0.7, -0.89, 0.91, 0.35, 1.1],
  peritubular: [-1.89, -0.89, 0.91, 0.35, 1.1],
  tubule: [0.92, -2.02, 1, 0.2, 0.65],
  duct: [1.39, -2.91, 1, 0.2, 0.81],
  bladder: [1.44, -4.05, 1, 0.31, 0.88],
  lungInter: [-1.03, 4.23, -0.55, 0.19, 0.72],
  lungCells: [1.03, 4.23, -0.55, 0.19, 0.72],
  legBedCells: [-0.93, -3.99, 0.5, 0.2, 0.74],
  kidneyInter: [0.51, -1.99, -1.37, 0.22, 0.7],
  kidneyCells: [1.67, -1.96, -1.42, 0.19, 0.74],
  gutInter: [2.59, -1.29, -1.4, 0.16, 0.68],
  gutCells: [2.15, -2.07, -1.44, 0.19, 0.78],
  peritubularInter: [-1.65, -2.03, -0.65, 0.22, 0.7],
  peritubularCells: [-1.52, -2.93, -0.65, 0.2, 0.7],
  pleural: [0, 2.71, -1.8, 0.88, 2.38],
  abdominal: [0, -1.11, -2.12, 0.77, 2.85],
};
const ends = { intake: [-1.27, -0.23, -1.4], skin: [3.94, -3.25, 0.1], urine: [1.41, -4.95, 1] };
const pt = (a) => new T.Vector3(...a.slice(0, 3));
const glassVS = `varying vec3 N;varying vec2 U;
 void main(){
 N=normalize(normalMatrix*mat3(instanceMatrix)*normal);U=uv;
 gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);
 }`;
const glassFS = `varying vec3 N;varying vec2 U;
void main(){
 vec3 n=normalize(N);float f=pow(1.-abs(n.z),2.);
 float glint=pow(max(0.,dot(n,normalize(vec3(-.69,.05,.72)))),32.);
 float tick=1.-smoothstep(.06,.18,abs(fract(U.y*24.)-.5));
 tick*=step(abs(U.x-.094),.032+.03*step(.8,fract(U.y*6.)));
 gl_FragColor=vec4(vec3(.56,.76,.76)+glint*.3+tick*.23,.06+f*.78+glint*.3+tick*.85);
}`;
const metalFS = `varying vec3 N;varying vec2 U;
void main(){
 vec3 n=normalize(N);float x=n.x*.84+n.z*.22;
 float s=.5+.5*n.y;float highlight=exp(-pow((x+.42)*12.,2.))+.46*exp(-pow((x-.72)*7.,2.));
 vec3 c=mix(vec3(.25,.145,.061),vec3(.99,.77,.412),.4*s+.47*n.z*n.z+.35*n.y);
 c+=vec3(.59,.53,.41)*(highlight+.35*s*s);
 c*=.89+.11*smoothstep(.14,.19,abs(U.y-.47));
 gl_FragColor=vec4(c,1.);
}`;
const sealFS = `varying vec3 N;
void main(){
 vec3 n=normalize(N);
 vec3 c=mix(vec3(.13,.105,.075),vec3(.28,.225,.145),clamp(.45+.35*n.y+.20*n.z,0.,1.));
 gl_FragColor=vec4(c,1.);
}`;
function batch(group, geo, mat, n) {
  const obj = new T.InstancedMesh(geo, mat, n);
  obj.frustumCulled = false;
  group.add(obj);
  return obj;
}
const shader = (fs) => new T.ShaderMaterial({ vertexShader: glassVS, fragmentShader: fs });
const dummy = new T.Object3D();
function put(obj, i, x, y, z, r, h, tilt = 0) {
  dummy.position.set(x, y, z);
  dummy.scale.set(r, h, r);
  dummy.rotation.x = tilt;
  dummy.updateMatrix();
  obj.setMatrixAt(i, dummy.matrix);
}
function routeLines(clip) {
  const pos = [],
    uv = [],
    idx = [],
    keys = Object.keys(clip.flow);
  keys.forEach((key, i) => {
    const [s, d] = key.split('>'),
      a = vessels[s] || ends[s],
      b = vessels[d] || ends[d];
    const p = pt(a),
      q = pt(b),
      r = Math.abs(p.y - q.y) > 0.75 ? (p.y > q.y ? -1 : 1) : i % 2 ? 1 : -1;
    let v = p.clone(),
      w = q.clone();
    v.y += r * ((a[4] || 0) * 0.5 + 0.33);
    w.y -= r * ((b[4] || 0) * 0.5 + 0.33);
    if (Math.abs(p.y - q.y) < 0.75) w.y = q.y + r * ((b[4] || 0) * 0.5 + 0.33);
    const mid = v.clone().lerp(w, 0.5);
    mid.z += i % 3 === 0 ? -0.72 : 0.35;
    if (key === 'leg>central') {
      v.x = -3.1;
      w.x = -3.2;
    }
    const curve = new T.CatmullRomCurve3([p, v, mid, w, q]);
    const g = new T.TubeGeometry(curve, 42, i < 4 || i > 19 ? 0.034 : 0.067, 7, false),
      off = pos.length / 3;
    pos.push(...g.attributes.position.array);
    for (let j = 0; j < g.attributes.uv.count; j++)
      uv.push(g.attributes.uv.getX(j) * curve.getLength(), g.attributes.uv.getY(j), i);
    for (let j of g.index.array) idx.push(off + j);
  });
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  g.setAttribute('route', new T.Float32BufferAttribute(uv, 3));
  g.setIndex(idx);
  const speeds = new Float32Array(keys.length),
    offset = new Float32Array(keys.length);
  const mat = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { u: { value: offset }, s: { value: speeds } },
    vertexShader: `
 attribute vec3 route;varying vec3 p; void main(){p=route;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `varying vec3 p;uniform float u[${keys.length}],s[${keys.length}];
 void main(){int k=int(p.z+.5);float w=s[k];
 float band=smoothstep(.65,.97,fract(p.x*1.61-u[k]))*step(.0001,w);
 float rim=pow(abs(p.y*2.-1.),8.);
 vec3 c=mix(vec3(.19,.52,.48),vec3(.48,.99,.87),clamp(w,0.,1.));
 gl_FragColor=vec4(c+band*.44,.33+.36*w+.2*rim+.53*band);}`,
  });
  return {
    mesh: new T.Mesh(g, mat),
    update(f, maskMix = Number.isFinite(f.maskMix) ? f.maskMix : f.masked ? 1 : 0) {
      const blocked = Boolean(f.masked) || maskMix >= 0.99;
      const open = blocked ? 0 : Math.max(0, Math.min(1, 1 - maskMix));
      keys.forEach((key, i) => {
        const rate = blocked ? 0 : f.clip.flow[key]?.[f.index] || 0;
        speeds[i] = Math.min(1, Math.log1p(Math.abs(rate)) / 4) * open;
        offset[i] = blocked ? 0 : (f.travel?.[key] || 0) % 1;
      });
    },
  };
}

export function apparatus(clip, data) {
  const group = new T.Group(),
    names = Object.keys(clip.pools),
    n = names.length;
  const cylinder = new T.CylinderGeometry(1, 1, 1, 40, 1, true);
  const glass = batch(
    group,
    cylinder,
    new T.ShaderMaterial({
      vertexShader: glassVS,
      fragmentShader: glassFS,
      transparent: true,
      depthWrite: false,
    }),
    n,
  );
  glass.renderOrder = 4;
  const metal = shader(metalFS),
    rings = batch(group, new T.CylinderGeometry(1, 1, 1, 40), metal, 4 * n);
  const fluid = batch(
    group,
    new T.CylinderGeometry(1, 1, 1, 32),
    new T.MeshPhongMaterial({ shininess: 70, transparent: true, opacity: 0.84, specular: 0xdbeae6 }),
    n,
  );
  fluid.renderOrder = 2;
  const surface = batch(
    group,
    new T.CylinderGeometry(1, 1, 1, 32),
    new T.MeshBasicMaterial({ transparent: true, opacity: 1 }),
    n,
  );
  surface.renderOrder = 3;
  const pipes = routeLines(clip);
  group.add(pipes.mesh);
  const ivory = new T.Color('#d9d2b8'),
    teal = new T.Color('#38ccb4'),
    coral = new T.Color('#d89a78'),
    faultFluid = new T.Color('#ff6e4a'),
    faultSurface = new T.Color('#ff6e4a'),
    diffFluid = new T.Color('#efb956'),
    diffSurface = new T.Color('#fff0c4'),
    tmpFluid = new T.Color(),
    tmpSurface = new T.Color(),
    white = new T.Color(0xffffff);
  const baseFluid = new Array(n),
    baseSurface = new Array(n),
    colorState = new Int16Array(n).fill(-2);
  const anchors = {};
  names.forEach((k, i) => {
    const [x, y, z, r, h] = vessels[k];
    anchors[k] = [x, y, z + r];
    put(glass, i, x, y, z, r, h);
    for (const side of [-1, 1]) {
      put(rings, 4 * i + (side + 1), x, y + (side * h) / 2, z, 1.13 * r, 0.14 * r + 0.044);
      put(rings, 4 * i + (side + 2), x, y + side * (h / 2 - 0.19 * r - 0.055), z, 1.04 * r, 0.035);
    }
    const col = ['lv', 'la', 'arteries'].includes(k)
      ? coral
      : ['inter', 'gut', 'bladder'].includes(k)
        ? ivory
        : teal;
    baseFluid[i] = col;
    baseSurface[i] = col.clone().lerp(white, 0.6);
    fluid.setColorAt(i, baseFluid[i]);
    surface.setColorAt(i, baseSurface[i]);
  });
  if (fluid.instanceColor) fluid.instanceColor.needsUpdate = true;
  if (surface.instanceColor) surface.instanceColor.needsUpdate = true;
  const seals = batch(group, new T.CylinderGeometry(1, 1, 1, 12), shader(sealFS), data.holds.length);
  const caps = batch(
    group,
    new T.CylinderGeometry(1, 1, 1, 10),
    new T.MeshBasicMaterial({ color: 0x0e1d20 }),
    data.holds.length,
  );
  const order = [...new Set(data.holds.map((v) => v.card))];
  const coords = {};
  let cursor = 0;
  for (const card of order) {
    const list = data.holds.filter((h) => h.card === card);
    list.forEach((h, j) => {
      const side = cursor % 2 ? -1 : 1,
        row = Math.floor(cursor / 2),
        x = side * (4.36 + 0.195 * (row % 3)),
        y = 2.64 - 0.24 * Math.floor(row / 3),
        z = -0.75;
      coords[h.id] = [x, y, z];
      put(seals, cursor, x, y, z, 0.078, 0.16, Math.PI / 2);
      put(caps, cursor, x, y, z + 0.085, 0.042, 0.018, Math.PI / 2);
      cursor++;
    });
  }
  anchors.seals = coords[data.holds.at(-2).id];
  const pick = { mesh: seals, list: order.flatMap((c) => data.holds.filter((h) => h.card === c)) };
  return {
    group,
    anchors,
    pick,
    vessels: { mesh: glass, list: names },
    update(f) {
      const maskMix = Math.max(0, Math.min(1, Number.isFinite(f.maskMix) ? f.maskMix : f.masked ? 1 : 0));
      const hidden = Boolean(f.masked) || maskMix >= 0.99;
      pipes.update(f, maskMix);
      surface.visible = fluid.visible = !hidden;
      const reveal = hidden ? 0 : 1 - maskMix;
      fluid.material.opacity = 0.84 * reveal;
      surface.material.transparent = true;
      surface.material.opacity = reveal;
      const diffPools = f.diffMode ? f.diff?.pools : null;
      let colorsDirty = false;
      names.forEach((k, i) => {
        const [x, y, z, r, h] = vessels[k],
          amount = f.clip[k][f.index],
          level = (amount / f.maxima[k]) * 0.87;
        const base = y - h * 0.485;
        put(fluid, i, x, base + (h * level) / 2, z, r * 0.945, Math.max(0.00001, h * level));
        put(surface, i, x, base + h * level, z, r * 0.978, 0.023);
        let rawStrength = 0;
        if (diffPools) {
          if (typeof diffPools.get === 'function') rawStrength = Number(diffPools.get(k)) || 0;
          else if (typeof diffPools.has === 'function') rawStrength = diffPools.has(k) ? 1 : 0;
          else if (Array.isArray(diffPools)) rawStrength = diffPools.includes(k) ? 1 : 0;
          else if (Object.hasOwn(diffPools, k)) rawStrength = Number(diffPools[k]) || 0;
        }
        const isFault = Boolean(f.fault && k === 'ra');
        const w =
          f.diffMode && !isFault ? Math.pow(Math.max(0, Math.min(1, rawStrength)), 1.15) : 0;
        const code = isFault ? -1 : w > 0.005 ? Math.max(1, Math.round(w * 100)) : 0;
        if (colorState[i] !== code) {
          colorState[i] = code;
          if (code === -1) {
            fluid.setColorAt(i, faultFluid);
            surface.setColorAt(i, faultSurface);
          } else if (code > 0) {
            tmpFluid.copy(baseFluid[i]).lerp(diffFluid, w * 0.92);
            tmpSurface.copy(baseSurface[i]).lerp(diffSurface, w * 0.92);
            fluid.setColorAt(i, tmpFluid);
            surface.setColorAt(i, tmpSurface);
          } else {
            fluid.setColorAt(i, baseFluid[i]);
            surface.setColorAt(i, baseSurface[i]);
          }
          colorsDirty = true;
        }
      });
      fluid.instanceMatrix.needsUpdate = surface.instanceMatrix.needsUpdate = true;
      if (colorsDirty) {
        fluid.instanceColor.needsUpdate = surface.instanceColor.needsUpdate = true;
      }
    },
  };
}

// The source has two different graphs: anatomical sites and system couplings.
export function network(data, systems) {
  const group = new T.Group();
  const rows = systems ? data.systems : data.sites,
    edges = systems ? data.arrows : data.networks,
    anchors = {},
    pts = [],
    colors = [];
  const nodes = batch(
    group,
    new T.SphereGeometry(1, 18, 14),
    new T.MeshPhongMaterial({ shininess: 60 }),
    rows.length,
  );
  rows.forEach((a, i) => {
    const angle = (i % 2 ? 1 : -1) * (Math.ceil(i / 2) * 0.42),
      y = systems ? 4.1 - (i % 7) * 1.36 : 4.4 - (i % 8) * 1.22;
    const x = systems
        ? (i < 7 ? -1 : 1) * (2.3 + 1.1 * Math.sqrt(1 - (y * y) / 18))
        : (Math.floor(i / 8) - 2.3) * 1.65,
      z = systems ? ((i % 3) - 1) * 1.85 : Math.cos(angle) * 2;
    anchors[a.id] = [x, y, z];
    const size = systems
      ? 0.26 + Math.sqrt(a.holds) * 0.027
      : a.spaces && Object.keys(a.spaces).length
        ? 0.17
        : 0.09;
    put(nodes, i, x, y, z, size, size);
    nodes.setColorAt(i, new T.Color(a.holds ? '#efb956' : '#6bd6be'));
  });
  if (nodes.instanceColor) nodes.instanceColor.needsUpdate = true;
  edges.forEach((a, i) => {
    const s = pt(anchors[a.from]),
      e = pt(anchors[a.to]);
    const m = s.clone().lerp(e, 0.5);
    m.z += 2.1 * (i % 2 ? 1 : -1);
    m.x += 0.38 * ((i % 3) - 1);
    const curve = new T.QuadraticBezierCurve3(s, m, e);
    const col = new T.Color(a.status === 'held' ? '#efb956' : a.status === 'mixed' ? '#e09a72' : '#6bd6be');
    for (let j = 0; j < 26; j++) {
      pts.push(curve.getPoint(j / 26), curve.getPoint((j + 1) / 26));
      colors.push(...col.toArray(), ...col.toArray());
    }
    const tip = curve.getPoint(0.79),
      tail = curve.getPoint(0.73),
      dir = tip.clone().sub(tail).normalize();
    const side = new T.Vector3(-dir.y, dir.x, 0);
    for (let sign of [-1, 1]) {
      pts.push(
        tip,
        tip
          .clone()
          .addScaledVector(dir, -0.2)
          .addScaledVector(side, 0.095 * sign),
      );
      colors.push(...col.toArray(), ...col.toArray());
    }
  });
  const geom = new T.BufferGeometry().setFromPoints(pts);
  geom.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  group.add(
    new T.LineSegments(
      geom,
      new T.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.78 }),
    ),
  );
  return { group, anchors, nodes: { mesh: nodes, list: rows }, update() {} };
}
