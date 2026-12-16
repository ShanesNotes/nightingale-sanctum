import * as T from 'three';

// This section drawing is a spatial key for grouped stores. Its contours and
// vascular landmarks are illustration, never a second model of the circulation.
const anchors = {
  head: [0, 4.61, 0],
  lungs: [-0.69, 2.57, 0.25],
  heart: [0.2, 2.17, 0.46],
  ra: [-0.12, 2.35, 0.43],
  liver: [-0.44, 1.49, 0.22],
  renal: [0.48, 1, -0.1],
  legs: [0.8, -3.32, 0.15],
  vein: [-0.63, -1.88, 0.12],
  sym: [-0.2, 3.66, 0.18],
  gut: [0.2, 0.62, 0.36],
  bladder: [0, 0.064, 0.27],
  muscle: [-1.42, 2, 0.1],
};

const light = `
uniform float masked;
uniform float lent;
uniform float reserve;
const vec3 ice = vec3(184.,216.,235.)/255.;
const vec3 kept = vec3(121.,225.,201.)/255.;
// Preserve additive brightness while letting the glass show through dim contours.
vec4 translucent(vec3 color) {
  float a = lent>.5 ? clamp(max(color.r,max(color.g,color.b)),.15,1.) : 1.;
  return vec4(color/a,a);
}
float unveil(float y) {
  float progress = 1.-masked;
  float front = clamp(.5-y*.1,0.,1.);
  return lent>.5 ? smoothstep(0.,1.,1.85*progress-.85*front) : progress;
}`;

const shellVS = `
${light}
attribute vec3 ink;
attribute float kind;
uniform vec4 chambers;
varying vec3 vNormal;
varying vec3 pigment;
varying vec2 grid;
varying float layer;
varying float height;
varying float amount;
void main(){
  vec3 p = position;
  layer = kind;
  pigment = ink;
  grid = uv;
  height = position.y;
  amount = -1.;
  if(kind > 2.5) {
    vec3 center;
    if(kind < 3.5) { center = vec3(-.12,2.35,.43); amount = chambers.x; }
    else if(kind < 4.5){ center = vec3(.20,2.37,.25); amount = chambers.y; }
    else if(kind < 5.5){ center = vec3(-.025,2.114,.45); amount = chambers.z; }
    else { center = vec3(.217,2.076,.41); amount = chambers.w; }
    if (amount>=0.) {
      float reveal = unveil(center.y);
      float s = mix(1., pow(.15+1.05*amount,.3333333), reveal);
      p = center + (p-center)*s;
    }
  }
  vNormal = normalMatrix * normal;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p,1.);
}`;

const shellFS = `
${light}
varying vec3 vNormal;
varying vec3 pigment;
varying vec2 grid;
varying float layer;
varying float height;
varying float amount;
uniform float leg;
uniform float fault;
uniform float diffMode;
uniform vec4 diffChambers;
uniform float diffLeg;
void main() {
  vec3 n = normalize(vNormal);
  float grazing = clamp(1.-abs(n.z), 0., 1.);
  float rim = grazing*grazing;
  float contour = pow(max(grazing,.0001), 1.85);
  float key = max(0.,dot(n,vec3(-.45,.66,.60)));
  vec2 width = max(fwidth(grid),vec2(.0001));
  vec2 d = abs(fract(grid+.5)-.5) / width;
  vec2 stroke = (1.-smoothstep(vec2(.02),vec2(.50),d)) *
      (1.-smoothstep(vec2(.22),vec2(.65),width));
  float hatch = max(stroke.x,stroke.y);
  float reveal = unveil(height);
  vec3 c = pigment;
  float value;
  if(layer < 1.5) {
    value = .038 + .075*key + .56*contour + .15*grazing + .085*hatch;
    vec3 outCol = c*value;
    if(lent>.5) {
      float etch = .033 + .059*key + .79*contour + .13*grazing + .118*hatch;
      float intensity = etch*mix(.85,.61,reveal);
      if(layer>.5) {
        float calf = smoothstep(-4.8,-3.8,height)*(1.-smoothstep(-3.35,-1.,height));
        intensity += reserve*calf*(.19+.20*stroke.y+.26*grazing)*(1.-.65*reveal);
      }
      outCol = ice*intensity*pigment.g/.78;
    }
    if(layer>.5 && leg>=0. && reveal>.001) {
      float edge = mix(-5.,-.16,leg);
      float under = 1.-smoothstep(edge-.085,edge+.025,height);
      float line = 1.-smoothstep(.003,.036,abs(edge-height));
      float seamFade = clamp(pigment.g/.73, 0., 1.);
      float w = pow(max(clamp(diffLeg, 0., 1.), .0001), 1.15) * step(.001, diffLeg) * diffMode;
      vec3 fillCol = mix(lent>.5 ? kept : vec3(.34,.95,.86), vec3(.96,.74,.34), .90*w);
      float fillGain = 1. + .28*w;
      float rimTint = .55 + .25*w;
      outCol = mix(outCol, fillCol*value, rimTint*under*reveal);
      float fillAmt = (.26*under + .16*contour*under + .06*under*hatch + .68*line) * reveal * seamFade * fillGain;
      outCol += fillCol*fillAmt;
    }
    gl_FragColor = translucent(outCol*mix(1.,.88+.12*reveal,lent));
    return;
  }
  if (layer>2.5) {
    float light = amount<0. ? .95 : .78+.42*amount;
    vec3 baseCol = mix(c,kept,lent);
    vec3 rimCol = mix(baseCol, vec3(.96,.98,.96), .58);
    float gain = 1.;
    float alpha = .95*reveal;
    if(layer<3.5 && fault>.5) {
      baseCol = vec3(1.,.32,.18);
      rimCol = vec3(1.,.68,.48);
      gain = 1.25;
    } else if(diffMode>.5) {
      float cDiff = layer<3.5 ? diffChambers.x
                  : layer<4.5 ? diffChambers.y
                  : layer<5.5 ? diffChambers.z
                              : diffChambers.w;
      float w = pow(max(clamp(cDiff, 0., 1.), .0001), 1.15) * step(.001, cDiff) * diffMode;
      baseCol = mix(baseCol, vec3(.96,.74,.34), .88*w);
      rimCol = mix(rimCol, vec3(1.,.90,.58), .88*w);
      gain = 1. + .25*w;
    }
    vec3 edge = rimCol*(.78*rim*grazing + .22*rim + .12*hatch);
    vec3 volume = baseCol*(.46+.48*key+.14*grazing)*light;
    vec3 color = (edge+volume)*gain;
    if(lent>.5) {
      color = mix(ice, color, reveal);
      alpha += (1.-reveal)*(.12+.57*contour+.09*hatch);
    }
    gl_FragColor = vec4(color, alpha);
    return;
  }
  value = (.05 + .07*key + .56*contour + .10*grazing + .06*hatch) * .40;
  value *= 1. - .72*masked;
  gl_FragColor = translucent(lent>.5
    ? ice*pigment.g*(.045+.24*contour+.044*hatch)*.75
    : c*value);
}`;

// Extrude center lines in the camera plane. Every stroke includes its own
// antialiased highlight and penumbra, even when the model is turned.
const traceVS = `
${light}
attribute vec3 direction;
attribute vec3 ink;
attribute vec3 pen;
varying vec3 pigment;
varying float side;
varying float group;
varying float height;
uniform float vein;
void main() {
  vec3 dv = mat3(modelViewMatrix) * direction;
  vec2 ortho = vec2(-dv.y,dv.x) / max(.00001,length(dv.xy));
  vec4 p = modelViewMatrix * vec4(position,1.);
  group = pen.z;
  float spread = 1.;
  if(group>.5 && group<1.5 && vein>=0.) {
    spread = mix(1., .78+vein*1.18, unveil(position.y));
  }
  p.xy += ortho*pen.x*pen.y*spread;
  pigment = ink;
  height = position.y;
  side = pen.x;
  gl_Position = projectionMatrix * p;
}`;
const traceFS = `
${light}
varying vec3 pigment;
varying float side;
varying float group;
varying float height;
uniform float sym;
uniform float vein;
uniform float diffMode;
uniform float diffVein;
uniform float diffSym;
void main() {
  float d = abs(side);
  float aa = clamp(fwidth(side)*.5,.01,.72);
  bool isVein = group>.5 && group<1.5;
  bool isSym = group>1.5 && group<2.5;
  bool isPlate = group>2.5;
  float core = isVein ? .44 : isSym ? .40 : isPlate ? .34 : .29;
  float shaft = (1.-smoothstep(core-aa,core+aa,d)) * min(1.,core/aa);
  float s = max(0.,1.-abs(side+.08));
  float s2 = s*s;
  float shine = s2*s2*s2;
  float glow = 1.-smoothstep(.0,1.,d);
  float value = (isVein || isSym)
    ? (.72*shaft + .24*shine + .14*glow)
    : isPlate
      ? (.64*shaft + .14*shine + .06*glow)
      : (.58*shaft + .14*shine + .06*glow);
  float reveal = unveil(height);
  vec3 c = pigment;
  if(lent>.5) {
    float intensity = max(c.r,max(c.g,c.b));
    c = (isVein || isSym ? kept : ice)*intensity;
  }
  if (isVein) {
    value *= (vein>=0. ? (.85+.85*vein) : .22) * reveal;
    float w = pow(max(clamp(diffVein, 0., 1.), .0001), 1.15) * step(.001, diffVein) * diffMode;
    c = mix(c, vec3(.96,.74,.34), .90*w);
    value *= 1. + .26*w;
  } else if (isSym) {
    float level = mix(-4.9,4.45,clamp(sym,0.,1.));
    float edge = 1.-smoothstep(.03,.30,abs(level-height));
    float below = 1.-smoothstep(level-.03,level+.03,height);
    value *= (sym<0. ? .15 : (.20+.95*below+1.05*edge)) * reveal;
    float w = pow(max(clamp(diffSym, 0., 1.), .0001), 1.15) * step(.001, diffSym) * diffMode;
    c = mix(c, vec3(.96,.74,.34), .92*w);
    value *= 1. + .30*w;
  } else if (isPlate) {
    value *= mix(1., .86, masked);
  } else {
    value *= 1. - .86*masked;
  }
  vec3 color = value*c;
  if(lent>.5 && isVein) {
    float gap = abs(fract(height*5.)-.5);
    float dash = 1.-smoothstep(.18,.33,gap);
    float pooling = (.15+.56*reserve)*(.20*glow+.80*shaft);
    color += ice*dash*pooling*(1.-reveal);
  }
  gl_FragColor = translucent(color);
}`;

function drawable(geometry, vs, fs, uniforms, order) {
  const material = new T.ShaderMaterial({
    vertexShader: vs,
    fragmentShader: fs,
    uniforms,
    transparent: true,
    blending: order === 4 ? T.NormalBlending : T.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
    side: order === 3 ? T.DoubleSide : T.FrontSide,
    forceSinglePass: true,
  });
  const o = new T.Mesh(geometry, material);
  o.renderOrder = order;
  return o;
}

const tau = 2 * Math.PI;
const exp = Math.exp;
const cat = (a, b, c, d, t) =>
  b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));
const gauss = (x, w) => exp(-(x * x) / (w * w));
const skin = [0.78, 0.78, 0.73],
  limb = [0.72, 0.73, 0.69],
  ivory = [0.64, 0.62, 0.54];
const veinInk = [0.34, 0.98, 0.88],
  veinContext = [0.32, 0.54, 0.54],
  arterial = [0.64, 0.34, 0.25],
  autonomic = [0.95, 0.92, 0.82];
const bone = [0.78, 0.77, 0.71],
  thread = [0.66, 0.68, 0.64],
  outline = [0.82, 0.81, 0.76];

// Feather the intersections of adjoining sections in the transparent shell.
function seam([x, y, z], color, layer) {
  const fade = T.MathUtils.smoothstep,
    ax = Math.abs(x);
  if (color === skin) {
    if (y < 0.35) return 0.06 + 0.94 * Math.max(fade(y, -0.18, 0.35), fade(ax, 0.69, 0.941));
    if (y > 2.51 && y < 3.39 && ax > 0.79)
      return 1 - 0.87 * fade(ax, 0.785, 1.15) * fade(y, 2.51, 2.87) * (1 - fade(y, 3.15, 3.39));
    if (y > 3.73 && y < 4.2 && ax < 0.34 && z < 0.23) return 1 - 0.88 * fade(y, 3.73, 4.05);
  }
  if (color === limb) {
    if (layer === 1 && y > -0.24) return 1 - 0.96 * fade(y, -0.24, 0.37) * (1 - fade(ax, 0.72, 0.954));
    if (y > 2.58 && ax > 0.65) return 1 - 0.92 * fade(y, 2.58, 2.95) * (1 - fade(ax, 0.96, 1.27));
    if (y < 0.14 && ax > 1.7) return 1.22;
    if (y < -4.69 && z < 0.17) return 0.77;
  }
  return 1;
}

function geometry(attrs, index) {
  const g = new T.BufferGeometry();
  for (const [k, [a, n]] of Object.entries(attrs)) g.setAttribute(k, new T.Float32BufferAttribute(a, n));
  g.setIndex(index);
  return g;
}

function sections() {
  const pos = [],
    ink = [],
    uv = [],
    kind = [],
    index = [];
  // Each transverse section is [level, lateral center, depth, radii x and z].
  function loft(rows, color, layer = 0, n = 32, cols = 8, rowsPerUnit = 4, shape) {
    let v = 0,
      base = pos.length / 3;
    for (let i = 0; i < rows.length - 1; i++) {
      const a = rows[Math.max(0, i - 1)],
        b = rows[i],
        c = rows[i + 1],
        d = rows[Math.min(rows.length - 1, i + 2)];
      const step = Math.max(2, Math.ceil(Math.abs(c[0] - b[0]) * 12));
      for (let q = i === 0 ? 0 : 1; q <= step; q++) {
        const [y, x, z, rx, rz] = b.map((e, j) => cat(a[j], e, c[j], d[j], q / step));
        for (let j = 0; j <= n; j++) {
          const u = j / n,
            angle = tau * (u - 0.5),
            s = Math.sin(angle),
            f = Math.cos(angle);
          let p = [x + s * Math.max(0.0001, rx), y, z + f * Math.max(0.0001, rz)];
          if (shape) p = shape(p, s, f);
          const tint = seam(p, color, layer);
          pos.push(...p);
          ink.push(color[0] * tint, color[1] * tint, color[2] * tint);
          kind.push(layer);
          uv.push(u * cols, (rows[0][0] - p[1]) * rowsPerUnit);
          if (v && j) {
            const k = base + v * (n + 1) + j;
            index.push(k - n - 2, k - 1, k, k - n - 2, k, k - n - 1);
          }
        }
        v++;
      }
    }
  }
  function ellipsoid(center, r, color, layer = 2, warp, cols = 6, rows = 5) {
    const corners = Array.from({ length: 11 }, (_, i) => {
      const a = (Math.PI * i) / 10;
      return [center[1] + r[1] * Math.cos(a), center[0], center[2], r[0] * Math.sin(a), r[2] * Math.sin(a)];
    });
    loft(corners, color, layer, 24, cols, rows, warp);
  }
  function build() {
    const g = geometry({ position: [pos, 3], ink: [ink, 3], kind: [kind, 1], uv: [uv, 2] }, index);
    g.computeVertexNormals();
    return g;
  }
  return { loft, ellipsoid, build };
}

function traces() {
  const pos = [],
    ink = [],
    pen = [],
    direction = [],
    index = [];
  function draw(nodes, color, r = 0.025, layer = 0, strength = 1, end = 0.66) {
    const points = nodes.map((p) => new T.Vector3(...p));
    const curve = new T.CatmullRomCurve3(points);
    const steps = Math.max(
      nodes.length * 2,
      Math.ceil(points.reduce((a, p, i) => (i ? a + p.distanceTo(points[i - 1]) : a), 0) * 12),
    );
    const pts = curve.getPoints(steps);
    for (let i = 0; i <= steps; i++) {
      const tangent = pts[Math.min(steps, i + 1)]
        .clone()
        .sub(pts[Math.max(0, i - 1)])
        .normalize();
      const k = pos.length / 3;
      for (const side of [-1, 1]) {
        pos.push(...pts[i].toArray());
        direction.push(...tangent.toArray());
        ink.push(color[0] * strength, color[1] * strength, color[2] * strength);
        pen.push(side, r * (1 + ((end - 1) * i) / steps), layer);
      }
      if (i) index.push(k - 2, k - 1, k, k, k - 1, k + 1);
    }
  }
  return {
    draw,
    build: () =>
      geometry({ position: [pos, 3], ink: [ink, 3], direction: [direction, 3], pen: [pen, 3] }, index),
  };
}

function hull({ loft, ellipsoid }, draw) {
  loft(
    [
      [5, 0, -0.085, 0.015, 0.02],
      [4.971, 0, -0.086, 0.19, 0.253],
      [4.887, 0, -0.087, 0.345, 0.431],
      [4.72, 0, -0.067, 0.438, 0.539],
      [4.53, 0, -0.06, 0.465, 0.573],
      [4.38, 0, -0.06, 0.456, 0.606],
      [4.27, 0, -0.032, 0.435, 0.564],
      [4.12, 0, -0.006, 0.419, 0.482],
      [3.95, 0, 0.042, 0.345, 0.406],
      [3.85, 0, 0.1, 0.285, 0.36],
      [3.78, 0, 0.182, 0.18, 0.292],
      [3.744, 0, 0.316, 0.12, 0.145],
      [3.73, 0, 0.383, 0.01, 0.024],
    ],
    skin,
    0,
    60,
    10,
    6,
    ([x, y, z], s, f) => {
      const u = Math.abs(x);
      if (f > 0) {
        z +=
          0.137 * gauss(x, 0.074) * gauss(y - 4.145, 0.12) -
          0.089 * gauss(u - 0.176, 0.106) * gauss(y - 4.297, 0.061) +
          0.043 * gauss(u - 0.26, 0.106) * gauss(y - 4.162, 0.073) +
          0.067 * gauss(x, 0.145) * gauss(y - 3.99, 0.052) -
          0.045 * gauss(x, 0.139) * gauss(y - 3.925, 0.035);
      }
      return [x, y, z];
    },
  );
  loft(
    [
      [4.13, 0, -0.104, 0.235, 0.24],
      [3.94, 0, -0.093, 0.318, 0.325],
      [3.72, 0, -0.062, 0.335, 0.349],
      [3.56, 0, -0.064, 0.371, 0.399],
      [3.455, 0, -0.053, 0.608, 0.472],
      [3.337, 0, -0.018, 1.02, 0.504],
      [3.236, 0, -0.016, 1.217, 0.51],
      [3.08, 0, -0.014, 1.216, 0.565],
      [2.75, 0, 0.01, 1.056, 0.637],
      [2.37, 0, 0.018, 0.968, 0.692],
      [2.05, 0, 0, 0.906, 0.621],
      [1.702, 0, -0.01, 0.843, 0.561],
      [1.354, 0, 0.015, 0.774, 0.537],
      [1.012, 0, 0.034, 0.79, 0.571],
      [0.747, 0, 0.007, 0.889, 0.604],
      [0.34, 0, -0.056, 0.953, 0.661],
      [0.071, 0, -0.069, 0.931, 0.62],
      [-0.123, 0, -0.041, 0.697, 0.492],
      [-0.245, 0, 0.016, 0.266, 0.316],
      [-0.27, 0, 0.052, 0.05, 0.18],
    ],
    skin,
    0,
    64,
    14,
    4,
    ([x, y, z], s, f) => {
      const u = Math.abs(x);
      const p = gauss(u - 0.53, 0.42) * gauss(y - 2.56, 0.29);
      z +=
        f > 0
          ? 0.11 * p - 0.056 * gauss(x, 0.095) * gauss(y - 2.51, 0.6)
          : -0.092 * gauss(u - 0.41, 0.4) * gauss(y, 0.3);
      return [x, y, z];
    },
  );

  draw(
    [
      [-0.43, 4.27, 0.05],
      [-0.453, 4.38, 0.01],
      [-0.463, 4.53, -0.005],
      [-0.436, 4.72, -0.015],
      [-0.342, 4.887, -0.03],
      [-0.188, 4.971, -0.05],
      [0, 5.0, -0.065],
      [0.188, 4.971, -0.05],
      [0.342, 4.887, -0.03],
      [0.436, 4.72, -0.015],
      [0.463, 4.53, -0.005],
      [0.453, 4.38, 0.01],
      [0.43, 4.27, 0.05],
    ],
    outline,
    0.024,
    3,
    0.52,
    1,
  );
  draw(
    [
      [-0.405, 4.11, 0.09],
      [-0.325, 3.95, 0.18],
      [-0.252, 3.85, 0.27],
      [-0.135, 3.78, 0.375],
      [0, 3.752, 0.442],
      [0.135, 3.78, 0.375],
      [0.252, 3.85, 0.27],
      [0.325, 3.95, 0.18],
      [0.405, 4.11, 0.09],
    ],
    outline,
    0.02,
    3,
    0.48,
    1,
  );

  for (const h of [-1, 1]) {
    const mirror = (points) => points.map(([x, y, z]) => [h * x, y, z]);
    const etch = (p, r = 0.022, str = 0.5) => draw(mirror(p), outline, r, 3, str);
    ellipsoid([h * 0.444, 4.204, -0.026], [0.078, 0.147, 0.103], limb, 0, undefined, 5, 4);
    etch([
      [0.465, 4.101, 0.011],
      [0.496, 4.21, 0.033],
      [0.477, 4.314, 0.013],
      [0.451, 4.238, -0.098],
    ]);
    etch([
      [0.069, 4.289, 0.456],
      [0.161, 4.312, 0.412],
      [0.283, 4.296, 0.354],
      [0.173, 4.268, 0.401],
      [0.069, 4.289, 0.456],
    ]);
    etch(
      [
        [0.099, 4.342, 0.535],
        [0.185, 4.363, 0.497],
        [0.315, 4.343, 0.415],
      ],
      0.022,
      0.52,
    );
    etch(
      [
        [0, 3.989, 0.514],
        [0.054, 3.992, 0.515],
        [0.147, 3.982, 0.485],
      ],
      0.022,
      0.48,
    );
    etch(
      [
        [0, 4.086, 0.569],
        [0.087, 4.106, 0.541],
        [0.062, 4.16, 0.545],
      ],
      0.017,
      0.5,
    );
    etch(
      [
        [0.03, 3.25, 0.468],
        [0.38, 3.266, 0.46],
        [0.82, 3.23, 0.307],
        [1.18, 3.198, 0.171],
      ],
      0.028,
      0.56,
    );
    etch(
      [
        [0.104, 3.274, 0.434],
        [0.233, 3.499, 0.31],
        [0.318, 3.73, 0.146],
        [0.367, 4.06, -0.024],
      ],
      0.022,
      0.48,
    );
    const sideLoft = (p, layer = 0, cols = 6, n = 32, shape, rowsPerUnit = 4) =>
      loft(
        p.map(([y, x, z, a, b]) => [y, h * x, z, a, b]),
        limb,
        layer,
        n,
        cols,
        rowsPerUnit,
        shape,
      );
    sideLoft([
      [3.328, 1.037, -0.02, 0.053, 0.091],
      [3.274, 1.116, 0, 0.226, 0.263],
      [3.128, 1.205, 0.01, 0.317, 0.399],
      [2.913, 1.272, 0.013, 0.317, 0.421],
      [2.727, 1.304, 0.013, 0.268, 0.383],
      [2.428, 1.38, 0.024, 0.249, 0.355],
      [2.139, 1.467, 0.011, 0.269, 0.321],
      [1.747, 1.566, -0.013, 0.226, 0.227],
      [1.609, 1.622, -0.036, 0.219, 0.219],
      [1.369, 1.716, 0.015, 0.252, 0.264],
      [1.113, 1.811, 0.083, 0.229, 0.227],
      [0.665, 1.967, 0.14, 0.157, 0.166],
      [0.332, 2.061, 0.178, 0.138, 0.133],
      [0.14, 2.125, 0.212, 0.138, 0.12],
    ]);
    sideLoft([
      [0.313, 2.064, 0.179, 0.115, 0.086],
      [0.218, 2.093, 0.204, 0.154, 0.105],
      [0.072, 2.134, 0.231, 0.199, 0.119],
      [-0.105, 2.189, 0.248, 0.206, 0.105],
      [-0.188, 2.226, 0.276, 0.169, 0.077],
      [-0.21, 2.241, 0.278, 0.084, 0.049],
    ]);
    for (let j = 0; j < 4; j++) {
      const x = 2.345 - 0.098 * j,
        y = -0.583 - [0.052, 0.131, 0.107, 0.02][j],
        dx = 0.181 - 0.061 * j;
      sideLoft(
        [
          [-0.118, x, 0.258, 0.057, 0.068],
          [-0.346, x + dx * 0.54, 0.288, 0.047, 0.052],
          [y + 0.04, x + dx, 0.32, 0.039, 0.042],
          [y, x + dx, 0.326, 0.014, 0.018],
        ],
        0,
        3,
        12,
      );
    }
    sideLoft(
      [
        [0.119, 2.008, 0.231, 0.093, 0.102],
        [0.009, 1.948, 0.242, 0.081, 0.083],
        [-0.152, 1.873, 0.31, 0.063, 0.076],
        [-0.261, 1.829, 0.352, 0.054, 0.05],
        [-0.3, 1.824, 0.353, 0.008, 0.02],
      ],
      0,
      3,
      14,
    );
    sideLoft(
      [
        [0.417, 0.458, -0.073, 0.335, 0.542],
        [0.193, 0.49, -0.071, 0.464, 0.631],
        [-0.167, 0.514, -0.054, 0.489, 0.616],
        [-0.574, 0.553, -0.012, 0.488, 0.602],
        [-1.04, 0.596, 0.022, 0.458, 0.536],
        [-1.396, 0.636, 0.017, 0.405, 0.453],
        [-1.821, 0.663, -0.008, 0.336, 0.359],
        [-2.112, 0.675, 0.017, 0.304, 0.315],
        [-2.363, 0.688, 0.032, 0.303, 0.321],
        [-2.614, 0.696, 0.024, 0.281, 0.286],
        [-2.903, 0.715, -0.057, 0.317, 0.372],
        [-3.211, 0.757, -0.104, 0.35, 0.409],
        [-3.478, 0.77, -0.081, 0.334, 0.368],
        [-3.882, 0.793, -0.052, 0.237, 0.274],
        [-4.325, 0.827, -0.033, 0.163, 0.189],
        [-4.526, 0.84, -0.041, 0.17, 0.189],
        [-4.663, 0.853, -0.033, 0.166, 0.195],
        [-4.751, 0.869, -0.048, 0.167, 0.192],
      ],
      1,
      8,
      36,
      ([x, y, z], s, f) => [
        x + h * 0.035 * gauss(y + 2.32, 0.14) * s,
        y,
        z + 0.052 * gauss(y + 2.33, 0.19) * f,
      ],
    );
    sideLoft(
      [
        [-4.51, 0.851, -0.033, 0.155, 0.169],
        [-4.636, 0.866, 0.066, 0.178, 0.291],
        [-4.75, 0.933, 0.251, 0.229, 0.494],
        [-4.812, 0.968, 0.336, 0.252, 0.575],
        [-4.926, 0.988, 0.341, 0.26, 0.592],
        [-4.989, 0.975, 0.277, 0.201, 0.485],
      ],
      1,
      7,
      32,
      ([x, y, z]) => [x + h * (z - 0.3) * 0.32, y, z],
    );
    for (let j = 0; j < 5; j++) {
      const k = [0.924, 0.884, 0.86, 0.814, 0.732][j],
        r = 0.082 - j * 0.0123;
      ellipsoid([h * (0.991 + j * 0.079), -4.912, k], [r, r, 0.128], limb, 1, undefined, 4, 4);
    }
  }
}

function organs({ loft, ellipsoid }, draw, heart) {
  for (const h of [-1, 1]) {
    const mirror = (p) => p.map(([x, y, z]) => [h * x, y, z]);
    const arc = (p, r = 0.02, a = 0.24, c = ivory) => draw(mirror(p), c, r, 0, a);
    const plate = (p, r = 0.022, a = 0.4, c = bone) => draw(mirror(p), c, r, 3, a);
    const side = (rows, c, warp, n = 24) =>
      loft(
        rows.map(([y, x, z, a, b]) => [y, h * x, z, a, b]),
        c,
        2,
        n,
        6,
        5,
        warp,
      );
    side(
      [
        [4.913, 0.097, -0.044, 0.03, 0.088],
        [4.851, 0.156, -0.04, 0.148, 0.286],
        [4.711, 0.187, -0.06, 0.197, 0.411],
        [4.57, 0.203, -0.054, 0.213, 0.462],
        [4.455, 0.209, -0.062, 0.185, 0.453],
        [4.36, 0.222, -0.088, 0.143, 0.327],
        [4.326, 0.22, -0.157, 0.084, 0.162],
      ],
      [0.46, 0.62, 0.58],
      ([x, y, z]) => [x, y + 0.024 * gauss(z - 0.32, 0.16), z],
      30,
    );
    for (let j = 0; j < 4; j++) {
      const y = 4.38 + j * 0.117,
        z = 0.316 - 0.014 * j;
      arc(
        [
          [0.058, y + 0.041, z],
          [0.142, y + 0.002, z + 0.021],
          [0.223, y + 0.039, z + 0.024],
          [0.263, y + 0.021, z + 0.014],
          [0.335, y + 0.052, z - 0.042],
        ],
        0.015,
        0.22,
      );
    }
    arc(
      [
        [0.05, 4.36, 0.016],
        [0.085, 4.531, 0.029],
        [0.178, 4.672, 0.154],
        [0.223, 4.775, 0.094],
      ],
      0.024,
      0.24,
      ivory,
    );
    arc(
      [
        [0.082, 4.51, 0.021],
        [0.154, 4.568, 0.212],
        [0.274, 4.655, 0.287],
        [0.35, 4.714, 0.094],
      ],
      0.018,
      0.2,
      ivory,
    );
    arc(
      [
        [0.15, 4.623, 0.108],
        [0.231, 4.638, -0.146],
        [0.321, 4.547, -0.235],
      ],
      0.018,
      0.22,
      ivory,
    );

    side(
      [
        [3.209, 0.475, -0.098, 0.097, 0.099],
        [3.142, 0.476, -0.093, 0.216, 0.241],
        [2.985, 0.508, -0.061, 0.31, 0.362],
        [2.772, 0.532, -0.045, 0.354, 0.449],
        [2.517, 0.532, -0.061, 0.362, 0.5],
        [2.302, 0.561, -0.084, 0.344, 0.494],
        [2.061, 0.575, -0.084, 0.298, 0.467],
        [1.887, 0.561, -0.061, 0.278, 0.422],
        [1.831, 0.572, -0.062, 0.25, 0.322],
        [1.81, 0.575, -0.064, 0.157, 0.168],
      ],
      [0.34, 0.58, 0.56],
      ([x, y, z], s, f) => {
        const medial = (1 - h * s) / 2;
        const notch = gauss(y - 2.15, 0.35) * medial * (h === 1 ? 0.185 : 0.06);
        return [x + h * notch, y - 0.17 * gauss(y - 1.81, 0.25) * (h * s + 1) * 0.5, z - 0.063 * medial];
      },
      36,
    );

    const bronch = (p, r, a = 0.26) => arc(p, r, a, [0.42, 0.58, 0.56]);
    bronch(
      [
        [0, 2.969, 0.027],
        [0.129, 2.789, 0.041],
        [0.327, 2.61, 0.002],
        [0.482, 2.45, 0.004],
        [0.606, 2.15, 0.037],
        [0.636, 1.91, 0.057],
      ],
      0.051,
    );
    bronch(
      [
        [0.253, 2.681, 0.068],
        [0.388, 2.775, 0.054],
        [0.503, 2.921, 0.043],
        [0.501, 3.121, 0.085],
      ],
      0.034,
    );
    bronch(
      [
        [0.419, 2.81, 0.043],
        [0.575, 2.851, 0.082],
        [0.688, 2.979, 0.069],
      ],
      0.027,
    );
    bronch(
      [
        [0.329, 2.61, 0.063],
        [0.523, 2.604, 0.091],
        [0.659, 2.693, 0.12],
        [0.792, 2.713, 0.113],
      ],
      0.033,
    );
    bronch(
      [
        [0.448, 2.481, 0.026],
        [0.655, 2.451, 0.068],
        [0.803, 2.493, 0.05],
      ],
      0.031,
    );
    bronch(
      [
        [0.556, 2.263, 0.026],
        [0.656, 2.298, 0.07],
        [0.768, 2.26, 0.049],
      ],
      0.027,
    );
    bronch(
      [
        [0.575, 2.176, -0.047],
        [0.495, 2.084, -0.07],
        [0.466, 1.956, -0.036],
      ],
      0.027,
    );
    for (let j = 0; j < 6; j++) {
      const y = 2.98 - 0.188 * j;
      bronch(
        [
          [0.48 + 0.025 * j, y - 0.04, 0.1],
          [0.61 + 0.023 * j, y - 0.01, 0.126],
          [0.674 + 0.014 * j, y + 0.073, 0.18],
        ],
        0.015,
        0.18,
      );
    }
    for (let j = 0; j < 7; j++) {
      const a = 3.052 - 0.197 * j,
        f = 0.953 - 0.032 * Math.abs(j - 3);
      plate(
        [
          [0.064, a + 0.061, -0.427],
          [0.54 * f, a + 0.092, -0.486],
          [0.897 * f, a + 0.022, -0.288],
          [1.01 * f, a - 0.069, -0.032],
          [0.866 * f, a - 0.13, 0.303],
          [0.604 * f, a - 0.214, 0.474],
          [0.116 + 0.095 * Math.max(0, j - 3.7), a - 0.107, 0.532],
        ],
        0.022,
        0.4,
        bone,
      );
    }
    plate(
      [
        [0.036, 1.82, 0.169],
        [0.335, 1.826, 0.316],
        [0.62, 1.761, 0.336],
        [0.82, 1.632, 0.21],
      ],
      0.024,
      0.42,
      bone,
    );
    side(
      [
        [1.321, 0.435, -0.169, 0.036, 0.033],
        [1.281, 0.444, -0.185, 0.132, 0.107],
        [1.201, 0.427, -0.181, 0.173, 0.144],
        [1.063, 0.481, -0.161, 0.133, 0.161],
        [0.926, 0.47, -0.145, 0.164, 0.156],
        [0.836, 0.489, -0.131, 0.126, 0.104],
        [0.799, 0.493, -0.115, 0.043, 0.047],
      ],
      [0.58, 0.44, 0.34],
      ([x, y, z]) => [x + h * 0.048 * gauss(y - 1.024, 0.072), y - (h < 0 ? 0.076 : 0), z],
    );
    arc(
      [
        [0.46, 1.223, -0.086],
        [0.401, 1.071, -0.023],
        [0.326, 0.959, 0.008],
        [0.296, 0.691, 0.017],
        [0.281, 0.374, 0.071],
        [0.138, 0.132, 0.185],
      ],
      0.022,
      0.24,
      [0.58, 0.52, 0.42],
    );

    plate(
      [
        [0.09, 0.498, -0.222],
        [0.345, 0.639, -0.193],
        [0.758, 0.718, -0.186],
        [0.812, 0.516, -0.116],
        [0.589, 0.179, -0.175],
        [0.346, 0.06, -0.113],
        [0.086, -0.134, 0.275],
      ],
      0.044,
      0.44,
      bone,
    );
    plate(
      [
        [0.772, 0.562, -0.018],
        [0.715, 0.331, 0.184],
        [0.426, 0.076, 0.289],
        [0.052, -0.09, 0.34],
      ],
      0.032,
      0.42,
      bone,
    );
  }
  draw(
    [
      [0, 3.998, 0.12],
      [0, 3.622, 0.154],
      [0, 3.27, 0.103],
      [0, 2.968, 0.044],
    ],
    ivory,
    0.068,
    0,
    0.26,
  );
  for (let i = 0; i < 12; i++) {
    const y = 3.63 - i * 0.057;
    draw(
      [
        [-0.058, y, 0.175],
        [0.001, y - 0.013, 0.204],
        [0.058, y, 0.176],
      ],
      ivory,
      0.018,
      0,
      0.22,
    );
  }
  for (let i = 0; i < 24; i++) {
    const y = 3.83 - 0.153 * i;
    const z = -0.264 - 0.16 * gauss(y - 2.26, 0.89);
    const r = 0.071 + (0.052 * i) / 24;
    draw(
      [
        [-r, y + 0.02, z],
        [0, y, z + 0.025],
        [r, y + 0.02, z],
      ],
      bone,
      0.034,
      3,
      0.32,
      1,
    );
  }
  draw(
    [
      [0, 4.29, -0.22],
      [0, 3.67, -0.259],
      [0, 2.2, -0.409],
      [0, 1.111, -0.263],
      [0, 0.304, -0.326],
    ],
    bone,
    0.038,
    3,
    0.36,
    0.88,
  );

  loft(
    [
      [1.789, -0.393, 0.192, 0.152, 0.097],
      [1.712, -0.318, 0.183, 0.37, 0.233],
      [1.589, -0.219, 0.147, 0.534, 0.304],
      [1.498, -0.192, 0.164, 0.55, 0.292],
      [1.343, -0.423, 0.183, 0.289, 0.205],
      [1.226, -0.527, 0.129, 0.138, 0.113],
      [1.211, -0.553, 0.128, 0.042, 0.071],
    ],
    [0.56, 0.36, 0.28],
    2,
    28,
    8,
    6,
    ([x, y, z]) => [x, y + x * 0.112, z],
  );
  loft(
    [
      [1.678, 0.42, 0.106, 0.062, 0.119],
      [1.586, 0.465, 0.134, 0.187, 0.176],
      [1.449, 0.43, 0.149, 0.223, 0.185],
      [1.286, 0.287, 0.188, 0.221, 0.135],
      [1.198, 0.152, 0.216, 0.167, 0.128],
      [1.136, 0.086, 0.124, 0.114, 0.096],
    ],
    [0.56, 0.54, 0.46],
    2,
    24,
    6,
    5,
  );
  const gut = [0.54, 0.46, 0.36];
  draw(
    [
      [-0.428, 0.341, 0.362],
      [-0.491, 0.64, 0.242],
      [-0.454, 0.916, 0.252],
      [-0.208, 0.897, 0.313],
      [0.047, 0.867, 0.325],
      [0.4, 0.945, 0.34],
      [0.462, 0.672, 0.282],
      [0.428, 0.489, 0.313],
      [0.25, 0.341, 0.303],
      [0.011, 0.287, 0.206],
    ],
    gut,
    0.132,
    0,
    0.2,
    0.95,
  );
  draw(
    [
      [0.201, 1.139, 0.263],
      [0.05, 1.011, 0.324],
      [-0.287, 0.978, 0.281],
      [-0.301, 0.849, 0.294],
      [0.167, 0.85, 0.345],
      [0.302, 0.75, 0.347],
      [0.104, 0.711, 0.404],
      [-0.241, 0.729, 0.42],
      [-0.305, 0.602, 0.42],
      [-0.098, 0.577, 0.401],
      [0.236, 0.605, 0.414],
      [0.302, 0.514, 0.41],
      [0.138, 0.461, 0.383],
      [-0.214, 0.462, 0.378],
      [-0.288, 0.369, 0.354],
      [-0.427, 0.341, 0.343],
    ],
    gut,
    0.082,
    0,
    0.2,
    0.84,
  );
  ellipsoid(anchors.bladder, [0.208, 0.178, 0.181], [0.46, 0.56, 0.5]);

  heart.ellipsoid(anchors.ra, [0.166, 0.19, 0.153], [0.42, 0.94, 0.84], 3);
  heart.ellipsoid([0.2, 2.37, 0.25], [0.183, 0.156, 0.135], [0.94, 0.8, 0.68], 4);
  heart.ellipsoid([-0.025, 2.114, 0.45], [0.177, 0.188, 0.181], [0.42, 0.94, 0.84], 5, ([x, y, z]) => [
    x - (y - 2.13) * 0.444,
    y,
    z,
  ]);
  heart.ellipsoid([0.217, 2.076, 0.41], [0.175, 0.278, 0.16], [0.94, 0.8, 0.68], 6, ([x, y, z]) => [
    x - (y - 2.111) * 0.374,
    y,
    z,
  ]);
  draw(
    [
      [0.155, 2.076, 0.286],
      [0.115, 2.431, 0.237],
      [0.06, 2.623, 0.175],
      [-0.041, 2.662, 0.093],
      [-0.149, 2.554, 0.069],
      [-0.135, 2.201, 0.006],
    ],
    arterial,
    0.12,
    0,
    0.54,
  );
  draw(
    [
      [-0.128, 2.067, 0.521],
      [-0.081, 2.294, 0.533],
      [0.074, 2.519, 0.432],
      [0.283, 2.534, 0.196],
      [0.53, 2.45, 0.08],
    ],
    arterial,
    0.064,
    0,
    0.48,
  );
  draw(
    [
      [0.079, 2.485, 0.357],
      [-0.154, 2.519, 0.264],
      [-0.491, 2.49, 0.16],
    ],
    arterial,
    0.055,
    0,
    0.46,
  );
}

function pathways(draw) {
  draw(
    [
      [-0.128, 2.365, 0.282],
      [-0.168, 2.031, 0.223],
      [-0.136, 1.558, -0.02],
      [-0.139, 1.009, -0.116],
      [-0.109, 0.548, -0.075],
    ],
    veinContext,
    0.082,
    0,
    0.42,
  );
  draw(
    [
      [-0.14, 2.201, 0.006],
      [0.054, 2.095, 0.013],
      [0.094, 1.612, 0.011],
      [0.086, 0.951, -0.097],
      [0.077, 0.611, -0.131],
    ],
    arterial,
    0.065,
    0,
    0.5,
  );
  draw(
    [
      [0.086, 1.321, -0.178],
      [-0.121, 1.421, 0.283],
      [-0.412, 1.525, 0.32],
      [-0.599, 1.597, 0.25],
    ],
    arterial,
    0.034,
    0,
    0.44,
  );
  draw(
    [
      [-0.139, 1.56, 0.099],
      [-0.28, 1.528, 0.198],
      [-0.423, 1.462, 0.235],
      [-0.585, 1.288, 0.203],
    ],
    veinContext,
    0.042,
    0,
    0.38,
  );
  for (const h of [-1, 1]) {
    const p = (points, color, r, layer = 0, str = 1, end = 0.64) =>
      draw(
        points.map(([x, y, z]) => [h * x, y, z]),
        color,
        r,
        layer,
        str,
        end,
      );
    const a = (nodes, r, str = 0.48) => p(nodes, arterial, r, 0, str);
    const v = (nodes, r, str = 0.42) => p(nodes, veinContext, r, 0, str);
    const l = (nodes, r, str = 1) => p(nodes, veinInk, r, 1, str);
    const nerve = (nodes, r, str = 1) => p(nodes, autonomic, r, 2, str);
    const fiber = (nodes, r = 0.022, str = 0.4) => p(nodes, thread, r, 3, str);

    a(
      [
        [0.03, 2.634, 0.142],
        [0.122, 2.89, 0.117],
        [0.153, 3.36, 0.054],
        [0.173, 3.786, 0.068],
        [0.193, 4.06, 0.01],
        [0.137, 4.404, 0.079],
      ],
      0.048,
    );
    v(
      [
        [-h * 0.126, 2.413, 0.229],
        [0.165, 2.99, 0.119],
        [0.263, 3.298, 0.046],
        [0.239, 3.72, 0.063],
        [0.307, 4.17, 0.031],
        [0.241, 4.452, -0.003],
      ],
      0.052,
    );
    a(
      [
        [0.123, 2.883, 0.114],
        [0.537, 3.057, 0.133],
        [1.003, 3.081, 0.107],
        [1.261, 2.762, 0.069],
        [1.36, 2.25, 0.043],
        [1.536, 1.712, 0.08],
        [1.819, 1.118, 0.133],
        [2.071, 0.249, 0.232],
        [2.164, -0.021, 0.281],
      ],
      0.06,
    );
    v(
      [
        [0.158, 2.982, 0.147],
        [0.516, 3.161, 0.119],
        [1.086, 3.115, 0.09],
        [1.331, 2.822, 0.087],
        [1.497, 2.299, 0.061],
        [1.623, 1.788, 0.021],
        [1.732, 1.398, 0.148],
        [1.913, 1.01, 0.144],
        [2.114, 0.278, 0.228],
        [2.19, -0.05, 0.325],
      ],
      0.065,
    );
    v(
      [
        [1.327, 2.782, 0.087],
        [1.553, 2.717, 0.132],
        [1.622, 2.311, 0.121],
        [1.633, 1.894, 0.124],
        [1.632, 1.612, 0.103],
      ],
      0.029,
      0.36,
    );
    a(
      [
        [1.546, 1.712, 0.08],
        [1.659, 1.519, 0.067],
        [1.699, 1.215, 0.125],
        [1.992, 0.329, 0.191],
        [2.078, 0.109, 0.167],
      ],
      0.032,
    );
    v(
      [
        [1.619, 1.799, 0.086],
        [1.629, 1.56, 0.081],
        [1.566, 1.425, 0.175],
        [1.838, 0.786, 0.169],
        [2.03, 0.308, 0.22],
      ],
      0.033,
    );
    for (let j = 0; j < 4; j++) {
      const x = 2.346 - 0.099 * j;
      v(
        [
          [2.123, 0.162, 0.236],
          [x, -0.115, 0.271],
          [x + 0.085 - 0.03 * j, -0.295, 0.291],
          [x + 0.139 - 0.052 * j, -0.45, 0.307],
        ],
        0.031,
        0.38,
      );
    }
    fiber([
      [1.224, 2.928, 0.271],
      [1.261, 2.411, 0.219],
      [1.366, 2.057, 0.261],
      [1.543, 1.733, 0.179],
    ]);
    fiber([
      [1.379, 2.945, 0.311],
      [1.559, 2.37, 0.274],
      [1.588, 1.931, 0.184],
    ]);
    fiber([
      [1.629, 1.568, 0.132],
      [1.756, 1.263, 0.235],
      [1.933, 0.661, 0.216],
      [2.052, 0.311, 0.213],
    ]);
    a(
      [
        [h * 0.086, 1.027, -0.079],
        [0.274, 1.085, -0.056],
        [0.435, 1.082, -0.103],
      ],
      0.048,
    );
    v(
      [
        [-h * 0.137, 0.941, -0.12],
        [0.282, 0.956, -0.126],
        [0.417, 1.04, -0.097],
      ],
      0.052,
    );
    a(
      [
        [0.078 * h, 0.611, -0.131],
        [0.225, 0.373, -0.083],
        [0.431, -0.056, 0.157],
        [0.511, -0.521, 0.241],
        [0.575, -1.129, 0.051],
        [0.64, -2.13, -0.054],
        [0.71, -2.517, -0.101],
        [0.732, -3.269, -0.033],
        [0.818, -4.497, 0.053],
        [0.88, -4.732, 0.233],
        [1.038, -4.849, 0.789],
      ],
      0.062,
      0.48,
    );
    l(
      [
        [-h * 0.109, 0.548, -0.075],
        [0.153, 0.361, -0.01],
        [0.351, -0.041, 0.124],
        [0.386, -0.408, 0.219],
        [0.427, -1.031, 0.228],
        [0.517, -1.73, 0.134],
        [0.582, -2.085, 0.064],
        [0.576, -2.576, 0.034],
        [0.596, -3.019, 0.016],
        [0.694, -3.762, 0.064],
        [0.752, -4.47, 0.052],
        [0.864, -4.792, 0.481],
        [0.934, -4.885, 0.863],
      ],
      0.085,
    );
    l(
      [
        [0.443, -1.187, 0.192],
        [0.623, -0.868, 0.317],
        [0.794, -0.529, 0.266],
        [0.775, -0.278, 0.289],
      ],
      0.04,
    );
    l(
      [
        [0.433, -0.758, 0.179],
        [0.327, -0.606, 0.121],
        [0.312, -0.283, 0.28],
        [0.358, -0.082, 0.177],
      ],
      0.035,
    );
    l(
      [
        [0.623, -0.868, 0.317],
        [0.799, -1.048, 0.231],
        [0.899, -1.497, 0.205],
        [0.788, -1.923, 0.168],
        [0.641, -2.24, 0.144],
        [0.573, -2.56, 0.038],
      ],
      0.044,
    );
    l(
      [
        [0.618, -2.167, 0.128],
        [0.895, -2.651, 0.045],
        [0.985, -3.211, -0.022],
        [0.889, -3.82, 0.042],
        [0.887, -4.439, 0.11],
        [0.966, -4.721, 0.313],
        [1.186, -4.856, 0.588],
      ],
      0.051,
    );
    l(
      [
        [0.756, -4.431, 0.078],
        [0.795, -3.781, 0.201],
        [0.855, -3.293, 0.216],
        [0.816, -2.966, 0.172],
        [0.598, -2.386, 0.178],
      ],
      0.036,
    );
    l(
      [
        [0.794, -3.814, 0.168],
        [0.586, -3.456, 0.162],
        [0.554, -3.257, 0.157],
        [0.616, -3.113, 0.224],
      ],
      0.033,
    );
    a(
      [
        [0.423, -0.052, 0.152],
        [0.682, -0.328, 0.062],
        [0.726, -0.903, 0.14],
        [0.786, -1.727, 0.046],
      ],
      0.042,
    );
    a(
      [
        [0.709, -2.43, -0.089],
        [0.892, -2.733, -0.149],
        [0.895, -3.338, -0.166],
        [0.823, -4.228, -0.087],
      ],
      0.033,
    );
    for (let j = 0; j < 2; j++) {
      const k = j * 0.22;
      fiber(
        [
          [0.67 + k * 0.586, 0.093, 0.25],
          [0.682 + k * 0.836, -0.632, 0.452 - k * 0.232],
          [0.627 + k * 0.705, -1.406, 0.409 - k * 0.219],
          [0.668 + k * 0.448, -2.133, 0.276],
        ],
        0.024,
        0.36,
      );
      fiber(
        [
          [0.383 - k * 0.29, -0.151, 0.44],
          [0.51 - k * 0.698, -0.731, 0.489],
          [0.596 - k * 0.731, -1.334, 0.379],
          [0.626 - k * 0.349, -2.19, 0.227],
        ],
        0.02,
        0.36,
      );
      fiber(
        [
          [0.754 + k * 0.484, -2.547, 0.215],
          [0.799 + k * 0.725, -3.067, 0.206],
          [0.781 + k * 0.654, -3.422, 0.241],
          [0.828 + k * 0.194, -4.37, 0.11],
        ],
        0.022,
        0.36,
      );
    }
    nerve(
      [
        [0.789, -4.483, -0.072],
        [0.699, -3.763, -0.069],
        [0.678, -2.812, -0.082],
        [0.72, -2.071, -0.126],
        [0.636, -0.852, -0.17],
        [0.408, -0.181, -0.214],
        [0.104, 0.473, -0.253],
        [0.071, 1.591, -0.333],
        [0.075, 2.647, -0.366],
        [0.095, 3.262, -0.291],
        [0.202, 3.646, -0.114],
        [0.092, 4.19, -0.107],
        [0.056, 4.44, -0.139],
      ],
      0.052,
    );
    nerve(
      [
        [1.994, 0.226, 0.032],
        [1.676, 1.238, 0.037],
        [1.574, 1.951, -0.016],
        [1.211, 2.869, -0.113],
        [0.703, 3.022, -0.216],
        [0.071, 3.015, -0.292],
      ],
      0.035,
      0.92,
    );
    nerve(
      [
        [0.11, 2.479, -0.015],
        [0.151, 2.81, -0.06],
        [0.223, 3.418, -0.098],
        [0.203, 3.657, -0.106],
      ],
      0.047,
      0.95,
    );
    nerve(
      [
        [0.457, 1.061, -0.054],
        [0.221, 1.186, -0.126],
        [0.077, 1.364, -0.179],
      ],
      0.041,
    );
  }
}

let model;
function buildModel() {
  const surfaces = sections(),
    lines = traces(),
    heart = sections();
  hull(surfaces, lines.draw);
  organs(surfaces, lines.draw, heart);
  pathways(lines.draw);
  return [surfaces.build(), lines.build(), heart.build()];
}

export function anatomy() {
  const group = new T.Group();
  const [shell, tracks, heart] = (model ??= buildModel());
  const u = {
    chambers: { value: new T.Vector4(-1, -1, -1, -1) },
    leg: { value: -1 },
    sym: { value: -1 },
    vein: { value: -1 },
    masked: { value: 0 },
    lent: { value: 0 },
    reserve: { value: 0 },
    fault: { value: 0 },
    diffMode: { value: 0 },
    diffChambers: { value: new T.Vector4(0, 0, 0, 0) },
    diffLeg: { value: 0 },
    diffVein: { value: 0 },
    diffSym: { value: 0 },
  };
  group.name = 'Sectional anatomy';
  group.add(
    drawable(shell, shellVS, shellFS, u, 2),
    drawable(tracks, traceVS, traceFS, u, 3),
    drawable(heart, shellVS, shellFS, u, 4),
  );
  return {
    group,
    anchors,
    update(frame) {
      const maskMix = Number.isFinite(frame.maskMix)
        ? T.MathUtils.clamp(frame.maskMix, 0, 1)
        : frame.masked
          ? 1
          : 0;
      const hardMask = Boolean(frame.masked);
      const sample = (key) =>
        hardMask || !Number.isFinite(frame[key]) ? -1 : T.MathUtils.clamp(frame[key], 0, 1);
      const flag = (v) =>
        typeof v === 'number' && Number.isFinite(v) ? T.MathUtils.clamp(v, 0, 1) : v ? 1 : 0;
      const d = hardMask ? {} : frame.diff || {};
      u.chambers.value.set(sample('ra'), sample('la'), sample('rv'), sample('lv'));
      u.leg.value = sample('vein' in frame && !('inter' in frame) ? 'leg' : 'inter');
      u.sym.value = sample('sym');
      u.vein.value = sample('vein' in frame ? 'vein' : 'leg');
      u.masked.value = hardMask ? 1 : maskMix;
      u.lent.value = frame.lent ? 1 : 0;
      u.reserve.value = flag(frame.reserve);
      u.fault.value = frame.fault && !hardMask ? 1 : 0;
      u.diffMode.value = frame.diffMode ? 1 : 0;
      u.diffChambers.value.set(flag(d.ra), flag(d.la), flag(d.rv), flag(d.lv));
      u.diffLeg.value = flag(d.inter);
      u.diffVein.value = flag('vein' in d ? d.vein : d.leg);
      u.diffSym.value = flag(d.sym);
    },
  };
}
