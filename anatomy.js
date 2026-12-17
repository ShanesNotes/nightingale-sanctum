import * as T from 'three';

// Reference landmarks (ICRP 89 stature, eight-head layout). Anatomical position, facing +Z, patient's left +X. One unit = 176 mm.
// body_anatomy() supplies the topology. This engraving is a spatial key to
// grouped recording channels, with illustrative chamber and breathing phases.
const anchors = {
  head: [0, 4.52, -0.03],
  lungs: [-0.58, 2.47, -0.02],
  heart: [0.277, 2.214, 0.276],
  ra: [-0.121, 2.392, 0.278],
  liver: [-0.38, 1.56, 0.13],
  renal: [0.47, 1.2, -0.265],
  legs: [0.53, -3.47, -0.11],
  vein: [-0.418, -1.59, 0.033],
  sym: [-0.16, 3.72, 0.12],
  gut: [0.13, 0.79, 0.23],
  bladder: [0, 0.065, 0.22],
  muscle: [-1.39, 2.07, 0.01],
};
// The LV leader is named "heart" in views.js. Share these centres between
// the wall brushes, leader positions and the four deformation pivots.
const pivots = [anchors.ra, [0.149, 2.424, 0.083], [0.077, 2.244, 0.397], anchors.heart];
const { sqrt, min, max, abs, sin, cos, PI } = Math;

// Each brush is an ellipsoidal distance field with optional shear in x
// and z along the y axis. Negative blend radii cut away material. We
// evaluate the analytic gradient (including the blend) at net vertices.
function field(brushes, step, x0, x1, y0, y1, z0, z1, mirror) {
  // Keep one lattice across the wrist, halving its pitch across the
  // fingers. No T-junction or second mesh at the change of density.
  const wrist = mirror ? Math.ceil((1.61 - x0) / step) : Infinity;
  const column = (x) => x + max(0, x - wrist);
  const nx = Math.ceil(column((x1 - x0) / step)) + 1,
    ny = Math.ceil((y1 - y0) / step) + 1;
  const nz = Math.ceil((z1 - z0) / step) + 1,
    plane = nx * nz;
  const lateral = Float64Array.from({ length: nx }, (_, i) => step * (i - 0.5 * max(0, i - wrist)));
  const distance = new Float32Array(plane * ny).fill(1);
  const bands = Array.from({ length: ny }, () => []);
  for (const brush of brushes) stamp(brush);
  function stamp([x, y, z, a, b, c, k, sx = 0, sz = 0, region = 0]) {
    const r = min(a, b, c),
      blend = abs(k),
      sign = k < 0 ? -1 : 1;
    const ax = 1 / (a * a),
      by = 1 / (b * b),
      cz = 1 / (c * c);
    const brush = { x, y, z, ax, by, cz, r, blend, sign, sx, sz, region };
    // Rows outside the support of this individual brush need no samples.
    const limit = 1 + (blend + step) / r;
    const bottom = max(0, Math.floor((y - limit * b - y0) / step)),
      top = min(ny - 1, Math.ceil((y + limit * b - y0) / step));
    for (let j = bottom; j <= top; j++) {
      bands[j].push(brush);
      const dy = y0 + j * step - y,
        base = dy * dy * by;
      const cx = x + sx * dy - x0,
        center = z + sz * dy - z0;
      const extent = sqrt(max(0, limit * limit - base));
      const near = max(0, Math.floor((center - c * extent) / step)),
        far = min(nz - 1, Math.ceil((center + c * extent) / step));
      for (let l = near; l <= far; l++) {
        const dz = l * step - center,
          yz = base + dz * dz * cz;
        const span = a * sqrt(max(0, limit * limit - yz));
        const left = max(0, Math.floor(column((cx - span) / step))),
          right = min(nx - 1, Math.ceil(column((cx + span) / step)));
        let index = plane * j + nx * l + left;
        for (let i = left; i <= right; i++, index++) {
          const dx = lateral[i] - cx;
          const d = r * (sqrt(ax * dx * dx + yz) - 1);
          const old = distance[index] * sign;
          if (d > old + blend) continue;
          const h = max(0, 1 - abs(d - old) / blend);
          // C² compact polynomial minimum, or maximum with the negated cutter.
          distance[index] = sign * (min(d, old) - (blend * h * h * h) / 6);
        }
      }
    }
  }

  if (mirror) for (let t = 0; t < distance.length; t += nx) distance[t] = distance[t + 1];
  return extract(distance, bands, lateral, nx, ny, nz, step, x0, y0, z0, mirror);
}

function extract(distance, bands, lateral, nx, ny, nz, step, x0, y0, z0, mirror) {
  const plane = nx * nz;
  const points = [],
    normals = [],
    triangles = [],
    weights = [];
  const net = new Int32Array(plane * ny);
  const stride = [1, nx, plane];
  const corners = new Float64Array(8);
  // Tabulate the twelve edges' bit indices once per lattice.
  const edges = [];
  for (let axis = 0; axis < 3; axis++)
    for (let m = 0; m < 8; m++) {
      if (!(m & (1 << axis))) edges.push(m, axis);
    }
  // Surface nets. A crossing owns one quad joining its four incident cells.
  for (let j = 0; j < ny - 1; j++)
    for (let l = 0; l < nz - 1; l++) {
      let id = j * plane + l * nx;
      for (let i = 0; i < nx - 1; i++, id++) {
        const a = distance[id],
          b = distance[id + 1],
          c = distance[id + nx],
          d = distance[id + nx + 1];
        const m = id + plane,
          e = distance[m],
          f = distance[m + 1],
          g = distance[m + nx],
          h = distance[m + nx + 1];
        if (a >= 0 && b >= 0 && c >= 0 && d >= 0 && e >= 0 && f >= 0 && g >= 0 && h >= 0) continue;
        if (a < 0 && b < 0 && c < 0 && d < 0 && e < 0 && f < 0 && g < 0 && h < 0) continue;
        corners[0] = a;
        corners[1] = b;
        corners[2] = c;
        corners[3] = d;
        corners[4] = e;
        corners[5] = f;
        corners[6] = g;
        corners[7] = h;
        cell(id, i, j, l);
      }
    }
  if (mirror) return reflect(points, normals, triangles);
  return geometry(points, normals, triangles, weights);

  function cell(id, i, j, l) {
    let px = 0,
      py = 0,
      pz = 0,
      n = 0;
    const v = points.length / 3;
    net[id] = v;
    for (let edge = 0; edge < edges.length; edge += 2) {
      const m = edges[edge],
        axis = edges[edge + 1],
        bit = 1 << axis;
      if (corners[m] < 0 === corners[m + bit] < 0) continue;
      const t = corners[m] / (corners[m] - corners[m + bit]);
      px += bit === 1 ? t : m & 1;
      pz += bit === 2 ? t : (m >> 1) & 1;
      py += bit === 4 ? t : m >> 2;
      n++;
      if (m === 0 && (i || !mirror)) {
        const u = stride[(axis + 1) % 3],
          w = stride[(axis + 2) % 3];
        // The grid strides are ordered x,z,y (left handed).
        const a = net[id - u],
          b = net[id - u - w],
          c = net[id - w];
        if (corners[0] < 0) triangles.push(v, c, b, v, b, a);
        else triangles.push(v, a, b, v, b, c);
      }
    }
    const X = x0 + lateral[i] + (px / n) * (lateral[i + 1] - lateral[i]),
      Y = y0 + (j + py / n) * step,
      Z = z0 + (l + pz / n) * step;
    gradient(X, Y, Z, i, j, v);
  }

  function gradient(X, Y, Z, i, j, v) {
    let D = 1,
      gx = 0,
      gy = 0,
      gz = 0;
    const band = bands[j];
    for (let k = 0; k < band.length; k++) {
      const q = band[k],
        dy = Y - q.y,
        dx = X - q.x - dy * q.sx,
        dz = Z - q.z - dy * q.sz;
      const radius = sqrt(dx * dx * q.ax + dy * dy * q.by + dz * dz * q.cz);
      const d = (radius - 1) * q.r,
        old = D * q.sign;
      if (d > old + q.blend) continue;
      const h = max(0, 1 - abs(d - old) / q.blend);
      const mix = d < old ? 1 - 0.5 * h * h : 0.5 * h * h;
      const scale = (mix * q.r * q.sign) / max(radius, 1e-6);
      gx = gx * (1 - mix) + scale * q.ax * dx;
      gy = gy * (1 - mix) + scale * (q.by * dy - q.sx * q.ax * dx - q.sz * q.cz * dz);
      gz = gz * (1 - mix) + scale * q.cz * dz;
      D = q.sign * (min(d, old) - (q.blend * h * h * h) / 6);
      if (!mirror)
        for (let c = 0; c < 4; c++)
          weights[v * 4 + c] = (weights[v * 4 + c] || 0) * (1 - mix) + (q.region === c ? mix : 0);
    }
    if (mirror && !i) gx = 0;
    const inv = 1 / sqrt(gx * gx + gy * gy + gz * gz);
    points.push(mirror && !i ? 0 : X, Y, Z);
    normals.push(gx * inv, gy * inv, gz * inv);
  }
}

function reflect(points, normals, triangles) {
  // The sagittal plane runs through cell centres. Reuse the midline
  // vertices so shoulders, perineum and individual digits form one skin.
  const count = points.length / 3;
  const map = new Uint32Array(count);
  let total = count;
  for (let i = 0; i < count; i++) map[i] = points[3 * i] === 0 ? i : total++;
  // Write directly into the final GPU buffers, without growing the source arrays.
  const p = new Float32Array(total * 3),
    n = new Float32Array(total * 3);
  p.set(points);
  n.set(normals);
  for (let i = 0; i < count; i++) {
    const a = i * 3,
      b = map[i] * 3;
    if (a === b) continue;
    p[b] = -p[a];
    p[b + 1] = p[a + 1];
    p[b + 2] = p[a + 2];
    n[b] = -n[a];
    n[b + 1] = n[a + 1];
    n[b + 2] = n[a + 2];
  }
  const end = triangles.length,
    faces = total < 65535 ? new Uint16Array(end * 2) : new Uint32Array(end * 2);
  faces.set(triangles);
  for (let i = 0; i < end; i += 3) {
    faces[end + i] = map[faces[i]];
    faces[end + i + 1] = map[faces[i + 2]];
    faces[end + i + 2] = map[faces[i + 1]];
  }
  return geometry(p, n, faces);
}

function geometry(points, normals, indices, weights, ink) {
  const geo = new T.BufferGeometry();
  const set = (name, values, size) =>
    geo.setAttribute(
      name,
      new T.BufferAttribute(values instanceof Float32Array ? values : new Float32Array(values), size),
    );
  set('position', points, 3);
  set('normal', normals, 3);
  if (weights) set('chamber', weights, 4);
  if (ink) set('ink', ink, 4);
  geo.setIndex(Array.isArray(indices) ? indices : new T.BufferAttribute(indices, 1));
  return geo;
}

function skin() {
  const brushes = [
    // Vault, cheek, gnathion, orbit and the bridge, alae and tip of the nose.
    [0, 4.5, -0.025, 0.476, 0.5, 0.58, 0.09, 0, -0.045],
    [0, 4.235, 0.237, 0.411, 0.415, 0.334, 0.105, 0, -0.12],
    [0, 3.995, 0.282, 0.316, 0.236, 0.271, 0.09, 0, -0.17],
    [0, 3.824, 0.405, 0.199, 0.105, 0.145, 0.072],
    [0.27, 4.207, 0.395, 0.124, 0.125, 0.124, 0.065],
    [0.171, 4.358, 0.55, 0.13, 0.086, 0.077, -0.057],
    [0.18, 4.45, 0.444, 0.191, 0.068, 0.101, 0.038],
    [0, 4.237, 0.585, 0.067, 0.18, 0.064, 0.052, 0, -0.37],
    [0.045, 4.117, 0.632, 0.065, 0.043, 0.052, 0.038],
    [0, 4.134, 0.647, 0.066, 0.059, 0.067, 0.05],
    [0, 3.986, 0.535, 0.17, 0.068, 0.065, 0.034],
    [0, 3.989, 0.594, 0.18, 0.021, 0.042, -0.023],
    [0.45, 4.228, -0.007, 0.061, 0.162, 0.099, 0.046, 0.065, -0.14],
    [0.51, 4.24, 0.014, 0.043, 0.108, 0.061, -0.028],
    // Cervical column and trapezius down to the acromion at 1.14.
    [0, 3.588, -0.091, 0.302, 0.623, 0.354, 0.216, 0, 0.13],
    [0.167, 3.527, 0.108, 0.098, 0.39, 0.111, 0.067, 0.18, -0.18],
    [0.322, 3.118, -0.115, 0.66, 0.286, 0.372, 0.236, -0.51, -0.14],
    [0.64, 2.974, -0.014, 0.556, 0.224, 0.374, 0.12],
    // Rib cage, abdominal wall, lumbar curve and paired gluteals.
    [0, 2.39, -0.018, 1.012, 0.946, 0.666, 0.19, 0, -0.092],
    [0.436, 2.542, 0.363, 0.477, 0.376, 0.291, 0.164],
    [0, 1.692, 0.008, 0.835, 1.052, 0.575, 0.235, 0, -0.02],
    [0, 0.927, 0.085, 0.741, 0.992, 0.529, 0.212, 0, 0.01],
    [0, 0.245, 0.003, 0.864, 0.713, 0.583, 0.246, 0, 0.095],
    [0.412, -0.066, -0.284, 0.49, 0.59, 0.449, 0.194, -0.04, 0.09],
    [0.02, -0.227, -0.683, 0.043, 0.32, 0.139, -0.077],
    // Deltoid, biceps/triceps, olecranon, radial flare and wrist.
    [1.045, 2.744, 0.002, 0.261, 0.45, 0.364, 0.161, -0.252, 0.026],
    [1.275, 2.055, -0.016, 0.234, 0.777, 0.258, 0.127, -0.281, 0.056],
    [1.252, 2.04, 0.128, 0.195, 0.507, 0.169, 0.075, -0.236, 0.022],
    [1.433, 1.504, -0.078, 0.179, 0.309, 0.205, 0.094, -0.224, -0.045],
    [1.567, 1.112, 0.008, 0.206, 0.601, 0.222, 0.108, -0.312, -0.209],
    [1.744, 0.51, 0.134, 0.143, 0.54, 0.128, 0.084, -0.27, -0.154],
    [1.823, 0.216, 0.183, 0.153, 0.223, 0.109, 0.069, -0.29, -0.136],
    // Metacarpals, thenar eminence, thumb and tapered digits.
    [1.918, -0.048, 0.216, 0.234, 0.349, 0.113, 0.081, -0.284, -0.104],
    [1.781, -0.015, 0.278, 0.11, 0.201, 0.097, 0.059, 0.192, -0.167],
    [1.695, -0.156, 0.316, 0.067, 0.213, 0.071, 0.049, 0.364, -0.1],
    // Trochanter, adductors, vasti, patella at -2.68, then the calf.
    [0.496, -0.63, -0.003, 0.44, 1.158, 0.498, 0.208, 0.021, -0.018],
    [0.497, -1.508, 0.056, 0.375, 1.278, 0.391, 0.164, 0.028, -0.046],
    [0.533, -1.455, 0.246, 0.264, 1.004, 0.235, 0.114, 0.07, -0.038],
    [0.361, -2.24, 0.205, 0.176, 0.402, 0.204, 0.091, -0.02, -0.041],
    [0.462, -2.663, 0.065, 0.268, 0.424, 0.303, 0.111, -0.043, 0.044],
    [0.461, -2.666, 0.298, 0.177, 0.224, 0.118, 0.064],
    [0.523, -3.283, -0.075, 0.315, 0.731, 0.353, 0.134, -0.091, 0.078],
    [0.537, -3.825, -0.046, 0.239, 0.833, 0.255, 0.125, 0.003, -0.047],
    [0.523, -4.278, -0.06, 0.161, 0.613, 0.17, 0.08, 0.035, 0.043],
    [0.536, -4.59, -0.089, 0.185, 0.17, 0.169, 0.087],
    // Achilles, calcaneus, instep, first ray and forefoot.
    [0.524, -4.764, -0.069, 0.189, 0.236, 0.32, 0.129, 0, -0.36],
    [0.556, -4.786, 0.264, 0.215, 0.183, 0.523, 0.089, 0, -1.22],
    [0.599, -4.863, 0.659, 0.299, 0.131, 0.391, 0.102, 0, -0.87],
    // The five rays share the metatarsal pad. Their bases blend into
    // that pad, with the second toe slightly longer than the hallux.
    [0.391, -4.891, 0.991, 0.082, 0.093, 0.181, 0.062],
    [0.521, -4.9, 1.012, 0.061, 0.08, 0.173, 0.048],
    [0.639, -4.908, 0.994, 0.058, 0.075, 0.154, 0.044],
    [0.748, -4.908, 0.959, 0.057, 0.07, 0.139, 0.043],
    [0.849, -4.911, 0.9, 0.052, 0.067, 0.118, 0.044],
  ];
  for (const [x, y, len, slope] of [
    [1.81, -0.448, 0.314, 0.012],
    [1.961, -0.466, 0.353, -0.129],
    [2.103, -0.442, 0.313, -0.286],
    [2.237, -0.379, 0.251, -0.395],
  ]) {
    brushes.push(
      [x, y, 0.243, 0.054, len, 0.063, 0.045, slope, -0.06],
      [x - slope * (len - 0.071), y - len + 0.071, 0.254, 0.046, 0.079, 0.056, 0.024, slope, -0.06],
    );
  }
  // 9.5 mm in the trunk, 4.75 mm across fingers. Keep the half-cell
  // midline offset. Changing the pitch requires rerunning the edge checks.
  const h = 0.054;
  return field(brushes, h, -h / 2, 2.48, -5.132, 5.11, -0.96, 1.32, true);
}

function myocardium() {
  // Each brush carries a one-hot recording channel. The derivative of
  // the union transports that influence into a continuous wall.
  return field(
    [
      [...pivots[0], 0.158, 0.207, 0.175, 0.062, 0.04, 0.14, 0],
      [-0.071, 2.49, 0.414, 0.1, 0.073, 0.079, 0.038, -0.35, -0.18, 0],
      [-0.137, 2.587, 0.203, 0.068, 0.148, 0.076, 0.035, 0.042, -0.41, 0],
      [-0.138, 2.206, 0.194, 0.074, 0.161, 0.076, 0.032, 0.057, 0.52, 0],
      [...pivots[1], 0.193, 0.152, 0.155, 0.063, -0.19, -0.03, 1],
      [...pivots[2], 0.203, 0.217, 0.129, 0.052, -0.451, -0.13, 2],
      [0.048, 2.445, 0.404, 0.09, 0.169, 0.097, 0.045, 0.293, -0.122, 2],
      [...pivots[3], 0.182, 0.251, 0.196, 0.054, -0.605, -0.482, 3],
      // The tapered LV tip reaches the fifth space at (+.46,1.96,+.42).
      [0.436, 2.037, 0.404, 0.074, 0.075, 0.076, 0.051, -0.33, -0.22, 3],
      [0.124, 2.464, 0.238, 0.079, 0.147, 0.087, 0.036, -0.06, -0.16, 3],
    ],
    0.025,
    -0.36,
    0.623,
    1.881,
    2.81,
    -0.15,
    0.636,
    false,
  );
}

// Three transports: enclosed tissues use horizontal sections, the vascular,
// airway and neural trees share parallel-transported six/eight-sided tubes.
// Ink stores the optical family, local opacity and arc length and local radius.
const tissue = 0,
  bone = 1,
  airway = 2,
  nerve = 3,
  artery = 4,
  vein = 5,
  dependent = 6,
  water = 7,
  valve = 8,
  urinary = 9;
function atlas() {
  const points = [],
    normals = [],
    triangles = [],
    ink = [];
  function stitch(start, n) {
    for (let j = 0; j < n; j++) {
      const a = start + j,
        b = start + ((j + 1) % n);
      triangles.push(a, a - n, b, b, a - n, b - n);
    }
  }
  // Sections ascend from base to crown. Each row gives x,y,z, two radii and optional tilt.
  function section(type, opacity, path) {
    const rows = sample(path, 3, true);
    const n = 24;
    for (let i = 0; i < rows.length; i++) {
      const [x, y, z, a, b, skew = 0] = rows[i],
        start = points.length / 3;
      const prev = rows[max(0, i - 1)],
        next = rows[min(rows.length - 1, i + 1)];
      for (let j = 0; j < n; j++) {
        const c = cos((2 * PI * j) / n),
          s = -sin((2 * PI * j) / n);
        points.push(x + a * c, y + skew * c, z + b * s);
        const nx = c / a,
          nz = s / b;
        const ny =
          -(
            (next[0] - prev[0] + c * (next[3] - prev[3])) * nx +
            (next[2] - prev[2] + s * (next[4] - prev[4])) * nz
          ) /
          (next[1] - prev[1]);
        const scale = 1 / sqrt(nx * nx + ny * ny + nz * nz);
        normals.push(nx * scale, ny * scale, nz * scale);
        ink.push(type, opacity, y, 0);
      }
      if (i) stitch(start, n);
    }
  }

  // Cubic Hermite samples, including every control point so smaller
  // branches can reuse a parent's centreline exactly.
  const u = new T.Vector3(),
    v = new T.Vector3(),
    tangent = new T.Vector3(),
    last = new T.Vector3();
  const q = new T.Quaternion();
  const circle = (n) => Array.from({ length: n }, (_, j) => [cos((2 * PI * j) / n), sin((2 * PI * j) / n)]);
  const rings = { 6: circle(6), 8: circle(8) };
  function sample(path, steps, sectional = false) {
    const samples = [];
    for (let i = 0; i < path.length - 1; i++) {
      const a = path[max(0, i - 1)],
        b = path[i],
        c = path[i + 1],
        d = path[min(i + 2, path.length - 1)];
      for (let j = 0; j < steps; j++) {
        const t = j / steps,
          blend = t * t * (3 - 2 * t),
          w = t * (1 - t);
        const point = [];
        for (let k = 0; k < (sectional ? 5 : 3); k++) {
          const value =
            b[k] + (c[k] - b[k]) * blend + 0.5 * w * ((c[k] - a[k]) * (1 - t) - (d[k] - b[k]) * t);
          point.push(sectional && k === 1 ? b[k] + t * (c[k] - b[k]) : value);
        }
        const slot = sectional ? 5 : 3,
          fallback = sectional ? 0 : 1;
        point.push((b[slot] ?? fallback) * (1 - t) + (c[slot] ?? fallback) * t);
        samples.push(point);
      }
    }
    samples.push(path[path.length - 1]);
    return samples;
  }
  // Bishop frame. Transport the previous director by the shortest rotation
  // between consecutive tangents. The optional fourth coordinate tapers the lumen.
  function pipe(type, r, path, opacity = 1, steps = r > 0.021 ? 5 : 3) {
    const n = r < 0.021 ? 6 : 8;
    const samples = sample(path, steps);
    let arc = 0;
    for (let i = 0; i < samples.length; i++) {
      const a = samples[max(i - 1, 0)],
        b = samples[i],
        c = samples[min(i + 1, samples.length - 1)];
      const [x, y, z, width = 1] = b;
      arc += sqrt((x - a[0]) ** 2 + (y - a[1]) ** 2 + (z - a[2]) ** 2);
      tangent.set(c[0] - a[0], c[1] - a[1], c[2] - a[2]).normalize();
      if (!i) {
        if (abs(tangent.x) < 0.8) u.set(1, 0, 0);
        else u.set(0, 1, 0);
        u.addScaledVector(tangent, -u.dot(tangent)).normalize();
      } else u.applyQuaternion(q.setFromUnitVectors(last, tangent));
      last.copy(tangent);
      v.crossVectors(tangent, u);
      const start = points.length / 3;
      for (let j = 0; j < n; j++) {
        const co = rings[n][j][0],
          si = rings[n][j][1];
        const dx = u.x * co + v.x * si,
          dy = u.y * co + v.y * si,
          dz = u.z * co + v.z * si;
        points.push(x + dx * r * width, y + dy * r * width, z + dz * r * width);
        normals.push(dx, dy, dz);
        ink.push(type, opacity, arc, r * width);
      }
      if (i) stitch(start, n);
    }
  }
  return { section, pipe, finish: () => geometry(points, normals, triangles, null, ink) };
}

function viscera({ section, pipe }) {
  // Thoracic spine, lumbar lordosis, clavicles and pelvic brim.
  pipe(
    bone,
    0.059,
    [
      [0, -0.21, -0.28],
      [0, 0.13, -0.43],
      [0, 0.7, -0.34],
      [0, 1.21, -0.28],
      [0, 1.85, -0.36],
      [0, 2.7, -0.49],
      [0, 3.26, -0.32],
      [0, 3.82, -0.19],
      [0, 4.13, -0.2],
    ],
    0.28,
  );
  for (const s of [-1, 1]) {
    pipe(
      bone,
      0.027,
      [
        [s * 0.04, 3.13, 0.3],
        [s * 0.37, 3.1, 0.36],
        [s * 0.73, 3.07, 0.23],
        [s * 1.12, 3.02, 0.012],
      ],
      0.84,
    );
    pipe(
      bone,
      0.022,
      [
        [s * 0.04, -0.15, 0.43],
        [s * 0.44, 0.069, 0.36],
        [s * 0.74, 0.28, 0.18],
        [s * 0.7, 0.433, -0.12],
        [s * 0.42, 0.35, -0.33],
        [s * 0.1, 0.19, -0.31],
      ],
      0.66,
    );
    for (let j = 0; j < 9; j++) {
      const y = 3.016 - j * 0.124,
        span = 0.66 + 0.24 * sin(0.46 * j);
      pipe(
        bone,
        0.011,
        [
          [s * 0.04, y, -0.419],
          [s * span * 0.55, y + 0.02, -0.46],
          [s * span, y - 0.075, -0.09],
          [s * span * 0.89, y - 0.209, 0.25],
          [s * span * 0.53, y - 0.242, 0.46],
          [s * (0.05 + 0.033 * j), y - 0.206, 0.54, 0.4],
        ],
        0.28,
      );
    }
    // Cranial hemispheres; NTS and carotid afferents lie underneath.
    section(tissue, 0.58, [
      [s * 0.168, 4.162, -0.13, 0.013, 0.013],
      [s * 0.188, 4.254, -0.091, 0.147, 0.313],
      [s * 0.203, 4.49, -0.018, 0.184, 0.47],
      [s * 0.183, 4.676, -0.048, 0.158, 0.363],
      [s * 0.124, 4.828, -0.044, 0.111, 0.174],
      [s * 0.117, 4.866, -0.053, 0.009, 0.009],
    ]);

    // Fissures partition the pleural envelope. The anterior left base
    // yields to the apex, and the oblique fissure pitches caudally.
    const right = s < 0;
    const oblique = [s * 0.554, 2.239, -0.14, 0.339, 0.327, s * 0.034];
    const middle = [s * 0.535, 2.554, -0.042, 0.372, 0.416, s * 0.029];
    const upper = [
      [s * 0.515, 2.799, -0.048, 0.344, 0.362],
      [s * 0.474, 3.012, -0.092, 0.246, 0.244],
      [s * 0.446, 3.132, -0.083, 0.117, 0.121],
      [s * 0.436, 3.166, -0.089, 0.01, 0.01],
    ];
    section(tissue, 1, [
      [s * 0.622, 1.783, -0.158, 0.048, 0.047],
      [s * 0.603, 1.898, -0.134, 0.219, 0.284],
      [s * 0.567, 2.082, -0.13, 0.311, 0.366],
      oblique,
    ]);
    if (right) {
      section(tissue, 0.91, [oblique, [s * 0.54, 2.399, -0.041, 0.369, 0.392], middle]);
      section(tissue, 1, [middle, ...upper]);
    } else section(tissue, 1, [oblique, [s * 0.589, 2.364, -0.097, 0.306, 0.369], middle, ...upper]);
    pipe(
      bone,
      0.009,
      [
        [s * 0.211, 2.125, -0.218],
        [s * 0.492, 2.167, 0.22],
        [s * 0.838, 2.261, 0.011],
        [s * 0.709, 2.492, -0.381],
        [s * 0.427, 2.61, -0.423],
      ],
      0.63,
    );
    if (right)
      pipe(
        bone,
        0.009,
        [
          [-0.196, 2.54, 0.15],
          [-0.472, 2.516, 0.366],
          [-0.824, 2.53, 0.265],
          [-0.889, 2.57, 0.002],
        ],
        0.57,
      );

    // Retroperitoneal kidneys retain the medial indent at the hilum.
    const h = right ? 1.075 : 1.2;
    section(tissue, 1.8, [
      [s * 0.456, h - 0.321, -0.195, 0.008, 0.008],
      [s * 0.441, h - 0.289, -0.221, 0.094, 0.093],
      [s * 0.421, h - 0.192, -0.253, 0.155, 0.148],
      [s * 0.453, h - 0.074, -0.263, 0.13, 0.149],
      [s * 0.47, h, -0.265, 0.109, 0.148],
      [s * 0.423, h + 0.12, -0.263, 0.154, 0.145],
      [s * 0.393, h + 0.231, -0.254, 0.152, 0.122],
      [s * 0.377, h + 0.298, -0.235, 0.085, 0.073],
      [s * 0.371, h + 0.322, -0.223, 0.008, 0.008],
    ]);
    // The crural interstitium runs along the muscle belly into the ankle,
    // behind the tibial crest. A second lobe follows the anterior fascia.
    section(water, 0.95, [
      [s * 0.519, -4.79, 0.012, 0.025, 0.039],
      [s * 0.533, -4.603, -0.051, 0.14, 0.129],
      [s * 0.519, -4.31, -0.085, 0.124, 0.133],
      [s * 0.529, -3.93, -0.131, 0.159, 0.173],
      [s * 0.533, -3.49, -0.166, 0.253, 0.236],
      [s * 0.51, -3.262, -0.163, 0.254, 0.251],
      [s * 0.479, -3.078, -0.124, 0.215, 0.23],
      [s * 0.466, -2.848, -0.082, 0.08, 0.121],
      [s * 0.471, -2.768, -0.055, 0.013, 0.011],
    ]);
    section(water, 0.76, [
      [s * 0.542, -4.65, 0.077, 0.014, 0.023],
      [s * 0.584, -4.241, 0.051, 0.064, 0.047],
      [s * 0.618, -3.812, 0.043, 0.125, 0.101],
      [s * 0.638, -3.391, 0.083, 0.163, 0.115],
      [s * 0.587, -3.057, 0.102, 0.138, 0.126],
      [s * 0.549, -2.874, 0.076, 0.012, 0.019],
    ]);
  }
  section(tissue, 0.79, [
    [0, 1.697, -0.06, 0.822, 0.461],
    [0, 1.809, -0.03, 0.778, 0.403],
    [0, 1.923, 0.016, 0.469, 0.294],
    [0, 1.96, 0.038, 0.012, 0.01],
  ]);
  section(tissue, 1.36, [
    [-0.544, 1.19, 0.094, 0.025, 0.029],
    [-0.538, 1.312, 0.136, 0.228, 0.241, 0.11],
    [-0.324, 1.494, 0.158, 0.485, 0.313, 0.122],
    [-0.247, 1.655, 0.162, 0.565, 0.32, 0.05],
    [-0.282, 1.795, 0.159, 0.432, 0.243, -0.016],
    [-0.344, 1.86, 0.124, 0.209, 0.13],
    [-0.341, 1.882, 0.119, 0.015, 0.01],
  ]);
  // Broader fundus and a narrow pylorus. The intestinal coils alternate
  // in depth so a lateral view can separate the returns.
  section(tissue, 1.42, [
    [0.303, 1.172, 0.254, 0.023, 0.014],
    [0.311, 1.21, 0.242, 0.137, 0.089],
    [0.386, 1.294, 0.218, 0.213, 0.141],
    [0.462, 1.449, 0.207, 0.194, 0.168],
    [0.451, 1.642, 0.182, 0.184, 0.158],
    [0.404, 1.756, 0.138, 0.115, 0.112],
    [0.357, 1.8, 0.114, 0.021, 0.018],
  ]);
  pipe(
    tissue,
    0.041,
    [
      [0.28, 1.249, 0.256, 1.26],
      [0.08, 1.263, 0.242],
      [-0.116, 1.224, 0.207],
      [-0.191, 1.104, 0.133],
      [-0.104, 0.989, 0.084],
      [0.114, 0.965, 0.075],
      [0.294, 0.998, 0.121],
      [0.422, 0.973, 0.195],
      [0.462, 0.892, 0.293],
      [0.349, 0.828, 0.344],
      [0.091, 0.833, 0.374],
      [-0.196, 0.892, 0.264],
      [-0.371, 0.851, 0.192],
      [-0.439, 0.754, 0.224],
      [-0.339, 0.683, 0.318],
      [-0.094, 0.678, 0.378],
      [0.196, 0.722, 0.277],
      [0.356, 0.674, 0.19],
      [0.423, 0.578, 0.211],
      [0.309, 0.508, 0.299],
      [0.094, 0.483, 0.341],
      [-0.16, 0.53, 0.271],
      [-0.351, 0.498, 0.202],
      [-0.387, 0.401, 0.2],
      [-0.272, 0.332, 0.256],
      [-0.095, 0.344, 0.289, 0.52],
    ],
    1.08,
    4,
  );
  section(tissue, 1.35, [
    [0, -0.102, 0.209, 0.017, 0.024],
    [0, -0.032, 0.225, 0.142, 0.132],
    [0, 0.097, 0.221, 0.199, 0.171],
    [0, 0.193, 0.205, 0.151, 0.141],
    [0, 0.237, 0.174, 0.014, 0.01],
  ]);
}

function circulation({ pipe }) {
  function annulus(point, r, tilt = 0) {
    const path = [];
    for (let i = 0; i <= 14; i++) {
      const a = (i * PI) / 7;
      path.push([point[0] + r * cos(a), point[1] + tilt * r * cos(a), point[2] + r * sin(a)]);
    }
    pipe(valve, 0.009, path, 0.95, 1);
  }
  // Tricuspid, pulmonic, mitral, aortic and venous valves.
  annulus([-0.046, 2.311, 0.369], 0.086, 0.57);
  annulus([0.091, 2.534, 0.409], 0.068, -0.24);
  annulus([0.217, 2.337, 0.182], 0.083, -0.54);
  annulus([0.131, 2.526, 0.206], 0.065, 0.32);
  annulus([-0.068, 0.578, -0.035], 0.051, 0.07);

  const arch = [0.11, 2.79, 0.077],
    nts = [0, 4.156, -0.174];
  pipe(artery, 0.071, [
    [0.191, 2.24, 0.251],
    [0.131, 2.526, 0.206],
    [0.061, 2.687, 0.181],
    arch,
    [0.212, 2.726, -0.091],
    [0.174, 2.391, -0.253],
    [0.129, 1.916, -0.251, 0.92],
    [0.094, 1.221, -0.159, 0.85],
    [0.052, 0.74, -0.117, 0.73],
  ]);
  pipe(vein, 0.071, [
    [-0.068, 0.58, -0.035, 0.934],
    [-0.109, 1.172, -0.092],
    [-0.149, 1.654, -0.054],
    [-0.154, 1.957, 0.128],
    [-0.122, 2.39, 0.28],
    [-0.137, 2.659, 0.181],
    [-0.15, 2.921, 0.137, 0.859],
  ]);
  pipe(artery, 0.066, [
    [0.052, 2.302, 0.4],
    [0.091, 2.534, 0.409],
    [0.113, 2.633, 0.323],
    [0.121, 2.613, 0.111],
  ]);
  pipe(airway, 0.064, [
    [0, 3.948, 0.146, 0.8],
    [0, 3.62, 0.122, 1.16],
    [0, 3.26, 0.11],
    [0, 2.922, 0.035],
    [0, 2.695, 0.021],
  ]);
  for (let i = 0; i < 12; i++) {
    const y = 2.763 + 0.078 * i,
      z = 0.016 + 0.114 * (y - 2.692);
    pipe(
      bone,
      0.008,
      [
        [-0.061, y, z],
        [-0.037, y, z + 0.053],
        [0.036, y, z + 0.053],
        [0.062, y, z],
      ],
      0.68,
    );
  }
  // Arch's three great branches, carotid stretch afferents and bilateral
  // paravertebral sympathetic trunks down to the corresponding junctions.
  pipe(artery, 0.043, [
    [0.061, 2.687, 0.181],
    [-0.053, 2.934, 0.155],
    [-0.19, 3.047, 0.114],
  ]);
  pipe(nerve, 0.011, [arch, [0.134, 2.968, -0.16], [0.15, 3.29, -0.172], [0.099, 3.812, -0.19], nts]);
  // The coronary tree follows the atrioventricular and interventricular
  // grooves around the anterior face of the shared myocardium.
  pipe(artery, 0.018, [
    [0.131, 2.526, 0.206],
    [0.18, 2.463, 0.412],
    [0.173, 2.327, 0.518],
    [0.254, 2.173, 0.477],
    [0.436, 2.037, 0.404, 0.44],
  ]);
  pipe(vein, 0.014, [
    [0.436, 2.037, 0.404, 0.46],
    [0.285, 2.187, 0.453],
    [0.197, 2.372, 0.48],
    [0.266, 2.412, 0.369],
    [0.285, 2.35, 0.138],
    [0.109, 2.302, 0.065],
    [-0.138, 2.27, 0.192], // coronary sinus to right atrium
  ]);
  pipe(artery, 0.015, [
    [0.131, 2.526, 0.206],
    [-0.045, 2.485, 0.421],
    [-0.097, 2.344, 0.434],
    [-0.037, 2.211, 0.466],
    [0.087, 2.116, 0.425, 0.4],
  ]);
  for (const s of [-1, 1]) {
    const right = s < 0,
      h = right ? 1.075 : 1.2;
    const carotid = [s * 0.16, 3.72, 0.12, 1.33],
      head = [s * 0.16, 4.278, 0.094];
    const subclavian = [0.212, 2.726, -0.091];
    const arm = [s * 1.167, 2.884, 0.015];
    pipe(artery, 0.034, [
      right ? [-0.19, 3.047, 0.114] : arch,
      [s * 0.144, 3.126, 0.136],
      [s * 0.141, 3.569, 0.111],
      carotid,
      [s * 0.156, 3.949, 0.046],
      head,
      [s * 0.276, 4.476, 0.034, 0.68],
      [s * 0.182, 4.681, 0.034, 0.29],
      [s * 0.09, 4.723, 0.053, 0.07],
    ]);
    pipe(artery, 0.021, [
      carotid,
      [s * 0.279, 3.986, 0.146],
      [s * 0.38, 4.209, 0.168, 0.72],
      [s * 0.357, 4.46, 0.076, 0.31],
      [s * 0.306, 4.592, 0.068, 0.06],
    ]);
    pipe(vein, 0.036, [
      [-0.15, 2.921, 0.137],
      [s * 0.217, 3.109, 0.061],
      [s * 0.212, 3.616, 0.073],
      [s * 0.251, 4.105, 0.031],
      [s * 0.279, 4.427, -0.247, 0.6],
      [s * 0.074, 4.69, -0.176, 0.22],
      [s * 0.036, 4.736, -0.084, 0.06],
    ]);
    pipe(artery, 0.033, [
      right ? [-0.19, 3.047, 0.114] : subclavian,
      [s * 0.31, 3.015, 0.002],
      [s * 0.816, 3.035, 0.085],
      arm,
      [s * 1.296, 2.088, 0.061, 0.72],
      [s * 1.427, 1.488, 0.021, 0.671],
      [s * 1.63, 0.93, 0.124, 0.56],
      [s * 1.828, 0.154, 0.217, 0.35],
    ]);
    pipe(
      vein,
      0.023,
      [
        [s * 1.838, 0.173, 0.213, 0.54],
        [s * 1.551, 1.021, 0.049],
        [s * 1.401, 1.562, -0.028],
        [s * 1.231, 2.516, -0.044],
        [s * 1.086, 2.844, 0.041],
        [s * 0.463, 2.95, 0.138],
        [-0.15, 2.921, 0.137],
      ],
      0.77,
    );
    // Cerebral bed. Taper the cortical branches into the venous arcade.
    const watershed = [s * 0.276, 4.476, 0.034];
    for (let i = 0; i < 5; i++) {
      const z = 0.284 - 0.131 * i;
      pipe(
        artery,
        0.011,
        [
          watershed,
          [s * (0.25 + 0.016 * i), 4.554, z * 0.58, 0.79],
          [s * 0.226, 4.667, z, 0.51],
          [s * 0.13, 4.762, z * 0.68, 0.11],
        ],
        0.85,
      );
      pipe(
        vein,
        0.009,
        [
          [s * 0.074, 4.69, -0.176],
          [s * 0.11, 4.726, z * 0.53, 0.76],
          [s * 0.13, 4.762, z * 0.68, 0.14],
        ],
        0.88,
      );
    }
    // Distal filaments are anatomical context, without additional signals.
    for (let j = 0; j < 4; j++) {
      pipe(
        artery,
        0.011,
        [
          head,
          [s * (0.204 + j * 0.027), 4.335 + 0.043 * j, 0.23 - 0.117 * j, 0.77],
          [s * (0.267 + j * 0.012), 4.449 + 0.059 * j, 0.221 - 0.146 * j, 0.49],
          [s * 0.217, 4.565 + 0.041 * j, 0.162 - 0.116 * j, 0.19],
        ],
        0.74,
      );
      pipe(
        artery,
        0.01,
        [
          [s * 1.828, 0.154, 0.217],
          [s * (1.823 + j * 0.098), -0.091, 0.21, 0.82],
          [s * (1.8 + j * 0.143), -0.373, 0.25, 0.47],
          [s * (1.8 + j * 0.16), -0.591 + 0.03 * j, 0.248, 0.24],
        ],
        0.92,
      );
      pipe(
        vein,
        0.012,
        [
          [s * 0.563, -4.805, 0.32],
          [s * (0.431 + j * 0.104), -4.835, 0.634, 0.81],
          [s * (0.454 + j * 0.099), -4.874, 0.97 - j * 0.059, 0.27],
        ],
        0.82,
      );
    }
    pipe(nerve, 0.011, [carotid, [s * 0.133, 3.864, -0.027], nts]);
    const chain = [s * 0.117, 2.338, -0.369];
    pipe(nerve, 0.012, [
      nts,
      [s * 0.094, 3.927, -0.131],
      [s * 0.138, 3.22, -0.222],
      chain,
      [s * 0.134, 1.789, -0.247],
      [s * 0.127, 1.194, -0.224],
      [s * 0.149, 0.699, -0.23],
      [s * 0.268, 0.217, -0.131, 0.6],
    ]);
    pipe(nerve, 0.009, [
      chain,
      [s * 0.187, 2.249, -0.054],
      right ? [-0.138, 2.516, 0.21] : [0.298, 2.141, 0.389],
    ]);
    pipe(nerve, 0.009, [
      [s * 0.127, 1.194, -0.224],
      [s * 0.288, h, -0.193],
      [s * 0.448, h, -0.24],
    ]);
    pipe(nerve, 0.008, [
      [s * 0.149, 0.699, -0.23],
      [s * 0.28, 0.448, -0.114],
      [s * 0.431, 0.073, -0.008],
      [s * 0.474, -0.95, 0.093],
    ]);
    // Pulmonary bed around branching bronchi, two venous ostia per lung.
    const hilum = [s * 0.377, 2.554, -0.032];
    pipe(airway, 0.049, [
      [0, 2.695, 0.021],
      [s * 0.214, 2.554, -0.053],
      hilum,
      [s * 0.522, 2.377, -0.093, 0.69],
      [s * 0.526, 2.104, -0.167, 0.48],
    ]);
    pipe(artery, 0.051, [
      [0.121, 2.613, 0.111],
      [s * 0.246, 2.618, 0.048],
      [s * 0.469, 2.555, 0.059, 0.76],
    ]);
    for (const direction of [-1, 1]) {
      const bed = [s * 0.611, 2.48 + 0.373 * direction, 0.018, 0.47];
      pipe(airway, 0.025, [hilum, [s * 0.56, 2.518 + 0.208 * direction, -0.111], bed], 0.77);
      pipe(artery, 0.031, [
        [s * 0.469, 2.555, 0.059],
        [s * 0.589, 2.473 + 0.185 * direction, 0.127, 0.66],
        bed,
      ]);
      pipe(vein, 0.032, [
        bed,
        [s * 0.476, 2.403 + 0.186 * direction, -0.056, 0.83],
        [s * 0.294, 2.384 + 0.071 * direction, -0.019],
        [0.149, 2.424, 0.083],
      ]);
      for (let branch = 0; branch < 3; branch++)
        pipe(
          artery,
          0.009,
          [
            [s * 0.589, 2.473 + 0.185 * direction, 0.127],
            [s * (0.407 + 0.148 * branch), 2.492 + 0.31 * direction, 0.168],
            [s * (0.396 + 0.132 * branch), 2.483 + 0.41 * direction, 0.105, 0.36],
          ],
          0.7,
        );
    }
    // Systemic -> glomerular -> peritubular -> cava. The tubule and
    // collecting duct leave the glomerulus separately for the bladder.
    const glomerulus = [s * 0.491, h + 0.102, -0.263],
      peritubular = [s * 0.504, h - 0.122, -0.266];
    pipe(artery, 0.029, [[0.094, 1.221, -0.159], [s * 0.306, h + 0.058, -0.207], glomerulus]);
    pipe(artery, 0.016, [glomerulus, [s * 0.537, h + 0.021, -0.286], peritubular]);
    pipe(vein, 0.034, [peritubular, [s * 0.327, h - 0.013, -0.168], [-0.109, 1.172, -0.092]]);
    // Cortical tributaries converge on the serial renal beds. The fine
    // filtrate paths return to the same collecting duct, never to the cava.
    const tubule = [s * 0.367, h + 0.146, -0.246];
    for (const pole of [-1, 1]) {
      for (const k of [-1, 1]) {
        const cortex = [s * (0.433 + 0.073 * k - 0.035 * pole), h + 0.21 * pole, -0.233, 0.56];
        pipe(artery, 0.011, [glomerulus, [s * (0.477 + 0.052 * k), h + 0.147 * pole, -0.304], cortex]);
        pipe(vein, 0.012, [cortex, [s * (0.46 + 0.041 * k), h + 0.126 * pole, -0.204], peritubular]);
        pipe(urinary, 0.008, [cortex, [s * (0.417 + 0.05 * k), h + 0.148 * pole, -0.229], tubule]);
      }
    }
    pipe(urinary, 0.019, [
      glomerulus,
      tubule,
      [s * 0.385, h + 0.045, -0.183],
      [s * 0.361, h - 0.082, -0.205],
      [s * 0.31, h - 0.171, -0.219],
      [s * 0.314, 0.563, -0.128],
      [s * 0.311, 0.27, 0.041],
      [s * 0.097, 0.116, 0.189],
    ]);
    // A direct connection runs alongside the pulmonary bed in the engine.
    pipe(
      vein,
      0.012,
      [
        [s * 0.469, 2.555, 0.059],
        [s * 0.421, 2.484, 0.017],
        [s * 0.294, 2.455, -0.019],
      ],
      0.73,
    );
    // Iliac bifurcation, femoral triangle, popliteal fossa, deep anterior
    // and posterior tibial returns and superficial great saphenous arc.
    const groin = [s * 0.444, -0.237, 0.158],
      knee = [s * 0.474, -2.678, -0.119];
    pipe(
      artery,
      0.041,
      [
        [0.052, 0.74, -0.117],
        [s * 0.246, 0.386, -0.014],
        [s * 0.475, 0.128, 0.109],
        [s * 0.537, -0.354, 0.187],
        [s * 0.513, -1.34, 0.131, 0.81],
        [s * 0.481, -2.062, -0.012, 0.72],
        [s * 0.531, -2.701, -0.113, 0.67],
        [s * 0.58, -3.384, 0.077, 0.58],
        [s * 0.556, -4.522, 0.036, 0.41],
        [s * 0.638, -4.895, 0.792, 0.29],
      ],
      0.87,
    );
    pipe(dependent, 0.056, [
      [-0.068, 0.58, -0.035],
      [s * 0.237, 0.293, 0.009],
      [s * 0.37, 0.137, 0.115],
      groin,
      [s * 0.399, -0.884, 0.158, 0.91],
      [s * 0.418, -1.59, 0.033, 0.85],
      [s * 0.433, -2.033, -0.07, 0.77],
      [...knee, 0.57],
    ]);
    pipe(
      dependent,
      0.031,
      [
        groin,
        [s * 0.554, -0.469, 0.044],
        [s * 0.661, -0.778, -0.09, 0.78],
        [s * 0.615, -1.43, -0.111, 0.6],
        [s * 0.57, -1.931, -0.061, 0.26],
        [s * 0.588, -2.13, -0.048, 0.07],
      ],
      0.91,
    );
    for (const a of [-1, 1])
      pipe(dependent, 0.031, [
        [s * 0.469, -2.54, -0.113, 0.54],
        knee,
        [s * (0.514 + a * 0.064), -3.046, 0.098 * a],
        [s * (0.512 + a * 0.066), -3.537, 0.121 * a - 0.04],
        [s * (0.519 + a * 0.054), -4.195, 0.089 * a - 0.039, 0.77],
        [s * (0.531 + a * 0.033), -4.648, 0.065 * a - 0.027, 0.69],
        [s * 0.563, -4.805, 0.32, 0.57],
        [s * (0.592 + a * 0.131), -4.873, 0.812, 0.29],
      ]);
    pipe(dependent, 0.024, [
      groin,
      [s * 0.268, -0.512, 0.284],
      [s * 0.167, -1.057, 0.157],
      [s * 0.183, -1.853, 0.071],
      [s * 0.225, -2.713, 0.037],
      [s * 0.248, -3.293, -0.079],
      [s * 0.316, -3.691, -0.093],
      [s * 0.39, -4.346, -0.039, 0.83],
      [s * 0.383, -4.595, 0.001, 0.75],
      [s * 0.398, -4.79, 0.39, 0.58],
      [s * 0.49, -4.874, 0.798, 0.38],
    ]);
    for (let j = 0; j < 5; j++) {
      const y = -0.75 - 0.264 * j,
        x = 0.659 - 0.018 * j;
      pipe(
        dependent,
        0.009,
        [
          [s * x, y, -0.098],
          [s * (x + 0.081), y - 0.11, -0.031, 0.76],
          [s * (x + 0.105), y - 0.249, 0.083, 0.16],
        ],
        0.84,
      );
    }
    // Perforators share exact waypoints with both source vessels.
    for (const [x, y, z, X, Y, Z] of [
      [0.167, -1.057, 0.157, 0.399, -0.884, 0.158],
      [0.183, -1.853, 0.071, 0.418, -1.59, 0.033],
      [0.248, -3.293, -0.079, 0.45, -3.046, -0.098],
      [0.316, -3.691, -0.093, 0.446, -3.537, -0.161],
      [0.39, -4.346, -0.039, 0.465, -4.195, -0.128],
    ]) {
      pipe(
        dependent,
        0.013,
        [
          [s * x, y, z],
          [s * (x + 0.52 * (X - x)), y + 0.27 * (Y - y), 0.5 * (z + Z) + 0.021],
          [s * X, Y, Z],
        ],
        0.96,
      );
    }
  }
  // Splanchnic arterial fork. Gut drainage first enters the portal vein,
  // then joins direct hepatic inflow before returning to the cava.
  pipe(artery, 0.033, [
    [0.129, 1.916, -0.251],
    [0.087, 1.593, -0.045],
    [-0.179, 1.551, 0.124],
    [-0.416, 1.611, 0.182, 0.57],
  ]);
  pipe(artery, 0.028, [
    [0.094, 1.221, -0.159],
    [0.138, 1.012, 0.051],
    [0.214, 0.713, 0.241, 0.76],
    [0.298, 0.612, 0.297, 0.41],
  ]);
  pipe(vein, 0.043, [
    [0.298, 0.612, 0.297, 0.49],
    [0.023, 0.768, 0.293],
    [-0.104, 1.122, 0.21],
    [-0.179, 1.551, 0.124],
    [-0.416, 1.611, 0.182, 0.72],
  ]);
  pipe(vein, 0.042, [
    [-0.416, 1.611, 0.182],
    [-0.344, 1.696, 0.115],
    [-0.149, 1.654, -0.054],
  ]);
  for (const side of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      const bed = [side * (0.34 + 0.037 * i), 0.488 + 0.159 * i, 0.278, 0.29];
      pipe(vein, 0.013, [[0.023, 0.768, 0.293], [side * 0.213, 0.66 + 0.073 * i, 0.28, 0.73], bed]);
      pipe(vein, 0.016, [
        [-0.416, 1.611, 0.182],
        [-0.416 + side * 0.112, 1.612, 0.18, 0.78],
        [-0.416 + side * 0.237, 1.446 + 0.121 * i, 0.21, 0.27],
      ]);
    }
  }
  pipe(nerve, 0.008, [
    [-0.134, 1.789, -0.247],
    [-0.218, 1.457, 0.061],
    [-0.104, 1.122, 0.21],
    [0.188, 0.778, 0.207],
  ]);
}

const uniforms = `
uniform float masked, lent, reserve, fault, leg, vein, sym;
uniform float diffLeg, diffVein, diffSym, breath;
uniform vec4 chambers, diffChambers;
uniform vec2 beat;
varying vec3 N, P;
varying vec4 route;
varying vec4 weight;
`;
const vertex =
  uniforms +
  `
#ifdef HEART
  attribute vec4 chamber;
#endif
#ifdef ATLAS
  attribute vec4 ink;
#endif
void main() {
  vec3 p=position;
  N=normalize(normalMatrix*normal);
  weight=vec4(0.);
  route=vec4(0.);
  #ifdef HEART
    weight=chamber;
    vec3 ra=vec3(${pivots[0]});
    vec3 center=ra*weight.x+vec3(${pivots[1]})*weight.y+
      vec3(${pivots[2]})*weight.z+vec3(${pivots[3]})*weight.w;
    float load=dot(weight,chambers)-.5;
    float pulse=dot(weight,beat.xxyy);
    p+=(p-center)*(.18*load-.089*pulse);
    p+=(ra-p)*vec3(.58,.41,.47)*weight.x*fault;
  #endif
  #ifdef ATLAS
    route=ink;
    if (ink.x == 6.) p+=normal*ink.w*(vein-.5)*.52;
  #endif
  float thorax=smoothstep(1.43,2.25,p.y)*(1.-smoothstep(2.57,3.17,p.y))*(1.-smoothstep(.91,1.165,abs(p.x)));
  p.xz*=1.+.012*breath*thorax;
  p.y-=.023*breath*smoothstep(1.39,1.9,p.y)*(1.-smoothstep(1.97,2.54,p.y));
  P=p;
  gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
}`;
const fragment =
  uniforms +
  `
const vec3 ice=vec3(184.,216.,235.)/255.;
const vec3 teal=vec3(121.,225.,201.)/255.;
const vec3 bone=vec3(239.,232.,212.)/255.;
const vec3 alarm=vec3(255.,120.,86.)/255.;
const vec3 delta=vec3(239.,185.,86.)/255.;
void main() {
  vec3 n=normalize(N);
  float v=clamp(abs(n.z),0.,1.);
  float rim=pow(1.-v,2.3);
  float key=clamp(dot(n,vec3(-.49,.66,.56)),0.,1.);
  float reveal=smoothstep(0.,1.,(1.-masked)*1.73-.73*(.5-.1*P.y));
  vec3 neutral=mix(ice,bone,reveal*(1.-.31*lent));
  vec3 color=neutral;
  float alpha=0.;
  #ifdef SKIN
    // Schlick grazing transmittance with a thin transverse cut every 23 mm.
    float ring=P.y*7.64;
    float pixel=max(fwidth(ring),.001);
    float line=1.-smoothstep(.013,.013+pixel*.8,abs(fract(ring+.5)-.5));
    line*=1.-smoothstep(.36,.7,pixel);
    alpha=.031+.075*key+.49*rim+.38*pow(1.-v,5.);
    alpha+=smoothstep(3.69,3.86,P.y)*smoothstep(.32,.52,P.z)*(.09*sqrt(rim)+.038*key);
    float ankle=exp(-9.*(P.y+4.41)*(P.y+4.41));
    float calf=exp(-4.*(P.y+3.46)*(P.y+3.46));
    float glow=reveal*(calf+.65*ankle)*(.028+.11*leg+.14*diffLeg);
    color=mix(neutral,mix(teal,delta,diffLeg),glow/(alpha+glow));
    alpha+=glow;
    alpha+=line*(.004+.145*sqrt(rim));
    float hand=smoothstep(1.65,1.93,abs(P.x))*(1.-smoothstep(-.14,.22,P.y));
    alpha+=hand*(.06+.24*sqrt(rim));
  #endif
  #ifdef ATLAS
    // Same optical families as atlas(). Keep integer tags exact across
    // barycentric interpolation, including the urinary and airway lumens.
    float k=floor(route.x+.5);
    float period=5.8*route.z;
    float aa=max(.001,fwidth(period));
    float dash=1.-smoothstep(.145,.145+min(.25,aa),abs(fract(period+.5)-.5));
    float hair=mix(.58,1.,smoothstep(.006,.026,route.w));
    float footprint=max(fwidth(route.z),.0001);
    hair*=mix(smoothstep(.0,.55,route.w/footprint),1.,smoothstep(.004,.016,route.w));
    float glint=pow(key,9.);
    if(k<.5) {
      alpha=(.014+.088*key+.44*rim)*(.47+.53*reveal);
    } else if(k<1.5) {
      alpha=(.16+.24*rim+.099*key);
    } else if(k<2.5 || k>8.5) {
      alpha=(.15+.32*rim+.064*key)*(.27+.73*reveal);
    } else if(k<3.5) {
      color=mix(ice,mix(teal,delta,diffSym),reveal);
      alpha=reveal*(.16+.60*sym)*(.67+.33*dash)*hair;
    } else if(k<6.5) {
      float lower=step(5.5,k);
      float flow=lower>.5 ? .54+.47*vein : (k<4.5?.71:.8);
      vec3 pigment=k<4.5?mix(ice,teal,.4):mix(teal,ice,.12);
      if(lower>.5) pigment=mix(teal,delta,diffVein);
      color=mix(ice,pigment,reveal);
      // A thin grazing edge, a longitudinal glint and a darker wall.
      float wall=.46+.61*rim+.39*glint+.1*pow(v,6.);
      color*=.43+.44*smoothstep(.12,.83,v)+.1*v+.26*glint;
      color+=ice*.087*smoothstep(.58,.975,key);
      alpha=mix(lower*dash*(.045+.34*reserve)*(.5+.5*v),wall*flow,reveal)*hair;
    } else if(k<7.5) {
      float head=smoothstep(2.82,4.65,-P.y-.21*P.z);
      float tissue=(.19+.26*rim+.201*key)*(.34+head*.66);
      color=mix(ice,mix(teal,delta,diffLeg),reveal);
      alpha=reveal*tissue*(.19+leg+.6*diffLeg);
    } else {
      color=mix(ice,bone,reveal);
      alpha=.17+.6*reveal;
    }
    alpha*=route.y;
  #endif
  #ifdef HEART
    float amount=dot(chambers,weight);
    float collapse=fault*smoothstep(.24,.69,weight.x);
    color=mix(ice,mix(teal,delta,dot(diffChambers,weight)),reveal);
    float seam=1.-smoothstep(.39,.985,dot(weight,weight));
    float wall=.5+.28*amount+.12*key+.16*rim-.25*seam;
    color*=mix(vec3(1.),vec3(.52+key*.43+rim*.37+amount*.19)*(1.-.49*seam),reveal);
    color=mix(color,alarm*(.85+.15*key+.055*rim),collapse);
    alpha=mix(.041+.084*key+.358*rim,wall,reveal);
    alpha=mix(alpha,1.,collapse);
  #endif
  // Bounded source-over transmission. No additive passes at crossings.
  // Give the brightest endothelial highlights a soft shoulder.
  #ifdef ATLAS
    vec3 hot=max(color-.9,vec3(0.));
    color=min(color,vec3(.9))+.1*hot/(hot+.1);
  #endif
  gl_FragColor=vec4(color,clamp(alpha,0.,1.));
}`;

function buildModel() {
  const hull = skin(),
    heart = myocardium(),
    layers = atlas();
  viscera(layers);
  circulation(layers);
  return [hull, layers.finish(), heart];
}
let model;
export function anatomy() {
  const group = new T.Group();
  group.name = 'Sectional anatomy';
  const u = {};
  for (const key of [
    'masked',
    'lent',
    'reserve',
    'fault',
    'leg',
    'vein',
    'sym',
    'diffLeg',
    'diffVein',
    'diffSym',
    'breath',
  ])
    u[key] = { value: 0 };
  u.chambers = { value: new T.Vector4() };
  u.diffChambers = { value: new T.Vector4() };
  u.beat = { value: new T.Vector2() };
  const batches = (model ??= buildModel());
  for (const [i, name] of ['Skin', 'Atlas', 'Heart'].entries()) {
    const material = new T.ShaderMaterial({
      vertexShader: vertex,
      fragmentShader: fragment,
      uniforms: u,
      defines: { [name.toUpperCase()]: 1 },
      transparent: true,
      depthWrite: false,
    });
    const mesh = new T.Mesh(batches[i], material);
    mesh.name = name;
    mesh.renderOrder = i + 2;
    group.add(mesh);
  }
  const bounded = (v, fallback = 0) => (Number.isFinite(v) ? max(0, min(1, v)) : fallback);
  function update(frame, aspect) {
    const hidden = !!frame.masked;
    // Drop State before reading any channels, even in a masked Bench twin.
    const f = hidden ? {} : frame;
    const d = (f.diffMode && f.diff) || {};
    u.masked.value = hidden ? 1 : bounded(f.maskMix);
    u.lent.value = frame.lent ? 1 : 0;
    u.reserve.value = bounded(frame.reserve);
    u.fault.value = f.fault ? 1 : 0;
    u.chambers.value.set(
      bounded(f.ra ?? f.chambers?.[0], 0.5),
      bounded(f.la ?? f.chambers?.[1], 0.5),
      bounded(f.rv ?? f.chambers?.[2], 0.5),
      bounded(f.lv ?? f.chambers?.[3], 0.5),
    );
    u.diffChambers.value.set(bounded(d.ra), bounded(d.la), bounded(d.rv), bounded(d.lv));
    // On the recording wire leg is blood and inter is water. An explicit
    // vein channel also permits the compartment pair vein / leg.
    u.leg.value = bounded(f.inter ?? (f.vein != null ? f.leg : null));
    u.vein.value = bounded(f.vein ?? f.leg, 0.5);
    u.sym.value = bounded(f.sym);
    u.diffLeg.value = bounded(d.inter);
    u.diffVein.value = bounded(d.vein ?? d.leg);
    u.diffSym.value = bounded(d.sym);
    const live = Number.isFinite(frame.t) && Number.isFinite(frame.hr) && frame.hr > 0;
    const phase = live ? 2 * PI * (((frame.t * frame.hr) / 60) % 1) : 0;
    u.beat.value.set(live ? max(0, cos(phase)) ** 6 : 0, live ? max(0, cos(phase - 1.31)) ** 3 : 0);
    u.breath.value = live ? sin((frame.t * 2 * PI) / 4.8) : 0;
  }
  return { group, anchors, update };
}
