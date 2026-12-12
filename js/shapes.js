// Point-cloud targets the particle system morphs between, one per section.
const TAU = Math.PI * 2;
const rnd = Math.random;
const gauss = () => (rnd() + rnd() + rnd() + rnd() - 2) / 2; // ~N(0, 0.29)

function make(N, fn) {
  const a = new Float32Array(N * 3);
  const v = [0, 0, 0];
  for (let i = 0; i < N; i++) {
    fn(i, v);
    a[i * 3] = v[0];
    a[i * 3 + 1] = v[1];
    a[i * 3 + 2] = v[2];
  }
  return a;
}

function rotX(v, a) {
  const c = Math.cos(a), s = Math.sin(a);
  const y = v[1] * c - v[2] * s, z = v[1] * s + v[2] * c;
  v[1] = y; v[2] = z;
}
function rotY(v, a) {
  const c = Math.cos(a), s = Math.sin(a);
  const x = v[0] * c + v[2] * s, z = -v[0] * s + v[2] * c;
  v[0] = x; v[2] = z;
}
function rotZ(v, a) {
  const c = Math.cos(a), s = Math.sin(a);
  const x = v[0] * c - v[1] * s, y = v[0] * s + v[1] * c;
  v[0] = x; v[1] = y;
}

// 0 — core: fibonacci sphere shell + glowing interior
function core(N) {
  const golden = Math.PI * (3 - Math.sqrt(5));
  return make(N, (i, v) => {
    if (i % 7 === 0) {
      const r = Math.cbrt(rnd()) * 1.25;
      const u = rnd() * 2 - 1, t = rnd() * TAU, s = Math.sqrt(1 - u * u);
      v[0] = s * Math.cos(t) * r; v[1] = u * r; v[2] = s * Math.sin(t) * r;
      return;
    }
    const y = 1 - 2 * ((i + 0.5) / N);
    const rad = Math.sqrt(1 - y * y);
    const th = i * golden;
    const R = 2.0 + gauss() * 0.03;
    v[0] = Math.cos(th) * rad * R; v[1] = y * R; v[2] = Math.sin(th) * rad * R;
  });
}

// 1 — neural network: layered nodes + weighted edges
function network(N) {
  const layers = [4, 7, 9, 7, 4];
  const nodes = [];
  layers.forEach((n, li) => {
    const x = (li / (layers.length - 1) - 0.5) * 5.2;
    for (let k = 0; k < n; k++) {
      const y = (n === 1 ? 0 : (k / (n - 1) - 0.5)) * (n * 0.42);
      nodes.push({ x, y, z: (rnd() - 0.5) * 1.4, l: li });
    }
  });
  const edges = [];
  for (const a of nodes) for (const b of nodes) if (b.l === a.l + 1) edges.push([a, b]);
  return make(N, (i, v) => {
    if (rnd() < 0.32) {
      const n = nodes[(rnd() * nodes.length) | 0];
      v[0] = n.x + gauss() * 0.16; v[1] = n.y + gauss() * 0.16; v[2] = n.z + gauss() * 0.16;
    } else {
      const [a, b] = edges[(rnd() * edges.length) | 0];
      const t = rnd();
      v[0] = a.x + (b.x - a.x) * t + gauss() * 0.02;
      v[1] = a.y + (b.y - a.y) * t + gauss() * 0.02;
      v[2] = a.z + (b.z - a.z) * t + gauss() * 0.02;
    }
    rotY(v, -0.35);
  });
}

// 2 — double helix: the timeline
function helix(N) {
  const R = 1.05, H = 6.2, turns = 2.6, rungs = 34;
  return make(N, (i, v) => {
    if (rnd() < 0.78) {
      const t = rnd(), strand = i & 1;
      const ang = t * TAU * turns + strand * Math.PI;
      v[0] = Math.cos(ang) * R + gauss() * 0.07;
      v[1] = (t - 0.5) * H + gauss() * 0.04;
      v[2] = Math.sin(ang) * R + gauss() * 0.07;
    } else {
      const t = (((rnd() * rungs) | 0) + 0.5) / rungs;
      const ang = t * TAU * turns;
      const s = rnd() * 2 - 1;
      v[0] = Math.cos(ang) * R * s + gauss() * 0.02;
      v[1] = (t - 0.5) * H + gauss() * 0.02;
      v[2] = Math.sin(ang) * R * s + gauss() * 0.02;
    }
    rotZ(v, 0.38);
  });
}

// 3 — torus knot: federated loop
function knot(N) {
  const p = 2, q = 3;
  return make(N, (i, v) => {
    const t = rnd() * TAU;
    const r = Math.cos(q * t) + 2;
    const o = Math.sqrt(rnd()) * 0.26;
    const u = rnd() * 2 - 1, a = rnd() * TAU, s = Math.sqrt(1 - u * u);
    v[0] = r * Math.cos(p * t) * 0.72 + s * Math.cos(a) * o;
    v[1] = r * Math.sin(p * t) * 0.72 + u * o;
    v[2] = -Math.sin(q * t) * 0.72 + s * Math.sin(a) * o;
    rotX(v, 0.5);
  });
}

// 4 — data terrain: grid waves
function terrain(N) {
  const G = Math.ceil(Math.sqrt(N));
  return make(N, (i, v) => {
    const gx = i % G, gz = Math.floor(i / G) % G;
    const x = (gx / (G - 1) - 0.5) * 7.5;
    const z = (gz / (G - 1) - 0.5) * 7.5;
    const y = 0.45 * Math.sin(x * 1.1) * Math.cos(z * 0.9) + 0.18 * Math.sin((x + z) * 2.2);
    v[0] = x; v[1] = y; v[2] = z;
    rotX(v, 0.95);
  });
}

// 5 — galaxy: publications & recognition
function galaxy(N) {
  const arms = 4;
  return make(N, (i, v) => {
    if (rnd() < 0.14) {
      const r = Math.pow(rnd(), 2) * 0.7;
      const u = rnd() * 2 - 1, t = rnd() * TAU, s = Math.sqrt(1 - u * u);
      v[0] = s * Math.cos(t) * r; v[1] = u * r * 0.6; v[2] = s * Math.sin(t) * r;
    } else {
      const r = 0.3 + Math.pow(rnd(), 1.3) * 3.1;
      const ang = ((i % arms) / arms) * TAU + r * 1.15;
      const spread = Math.pow(rnd(), 2.5) * 0.55 * (0.4 + r * 0.35);
      const sa = rnd() * TAU;
      v[0] = Math.cos(ang) * r + Math.cos(sa) * spread;
      v[1] = gauss() * 0.12;
      v[2] = Math.sin(ang) * r + Math.sin(sa) * spread;
    }
    rotX(v, 1.05);
    rotZ(v, 0.25);
  });
}

// 6 — lattice cube: the toolkit
function lattice(N) {
  const g = 6, S = 2.7;
  const snap = () => ((((rnd() * g) | 0) / (g - 1)) - 0.5) * S;
  return make(N, (i, v) => {
    const axis = i % 3;
    const c = (rnd() - 0.5) * S;
    const a = snap(), b = snap();
    if (axis === 0) { v[0] = c; v[1] = a; v[2] = b; }
    else if (axis === 1) { v[0] = a; v[1] = c; v[2] = b; }
    else { v[0] = a; v[1] = b; v[2] = c; }
    v[0] += gauss() * 0.012; v[1] += gauss() * 0.012; v[2] += gauss() * 0.012;
    rotY(v, 0.65);
    rotX(v, 0.55);
  });
}

// 7 — portal ring: contact
function portal(N) {
  return make(N, (i, v) => {
    if (rnd() < 0.62) {
      const a = rnd() * TAU;
      const R = 2.35 + gauss() * 0.1;
      v[0] = Math.cos(a) * R; v[1] = Math.sin(a) * R; v[2] = gauss() * 0.12;
    } else {
      const r = Math.sqrt(rnd()) * 2.1;
      const a = rnd() * TAU;
      v[0] = Math.cos(a) * r; v[1] = Math.sin(a) * r; v[2] = -0.6 - Math.pow(1 - r / 2.1, 2) * 2.2;
    }
  });
}

export function buildShapes(N) {
  return [core(N), network(N), galaxy(N), terrain(N), helix(N), knot(N), lattice(N), portal(N)];
}
