import * as THREE from '../vendor/three.module.min.js';
import { buildShapes } from './shapes.js?v=202612121908';
import { renderContent } from './content.js?v=202612121908';

const isTouch = matchMedia('(hover: none), (pointer: coarse)').matches;
const FAST = new URLSearchParams(location.search).has('fast'); // debug: skip loader/intro
const reduceMotion = FAST || matchMedia('(prefers-reduced-motion: reduce)').matches;
const N = innerWidth < 768 ? 16000 : 38000;
const SHAPES = 8;

/* ============================================================
   WebGL particle core
   ============================================================ */
const canvas = document.getElementById('gl');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.setClearColor(0x04050a, 1);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(45, innerWidth / innerHeight, 0.1, 100);
camera.position.set(0, 0, 8.5);

const shapes = buildShapes(N);
const geo = new THREE.BufferGeometry();
geo.setAttribute('position', new THREE.BufferAttribute(shapes[0], 3));
shapes.forEach((s, i) => geo.setAttribute('aS' + i, new THREE.BufferAttribute(s, 3)));
const rand = new Float32Array(N * 4);
for (let i = 0; i < rand.length; i++) rand[i] = Math.random();
geo.setAttribute('aRand', new THREE.BufferAttribute(rand, 4));

const NOISE = /* glsl */ `
vec3 mod289(vec3 x){return x-floor(x*(1.0/289.0))*289.0;}
vec4 mod289(vec4 x){return x-floor(x*(1.0/289.0))*289.0;}
vec4 permute(vec4 x){return mod289(((x*34.0)+1.0)*x);}
vec4 taylorInvSqrt(vec4 r){return 1.79284291400159-0.85373472095314*r;}
float snoise(vec3 v){
  const vec2 C=vec2(1.0/6.0,1.0/3.0);
  const vec4 D=vec4(0.0,0.5,1.0,2.0);
  vec3 i=floor(v+dot(v,C.yyy));
  vec3 x0=v-i+dot(i,C.xxx);
  vec3 g=step(x0.yzx,x0.xyz);
  vec3 l=1.0-g;
  vec3 i1=min(g.xyz,l.zxy);
  vec3 i2=max(g.xyz,l.zxy);
  vec3 x1=x0-i1+C.xxx;
  vec3 x2=x0-i2+C.yyy;
  vec3 x3=x0-D.yyy;
  i=mod289(i);
  vec4 p=permute(permute(permute(i.z+vec4(0.0,i1.z,i2.z,1.0))+i.y+vec4(0.0,i1.y,i2.y,1.0))+i.x+vec4(0.0,i1.x,i2.x,1.0));
  float n_=0.142857142857;
  vec3 ns=n_*D.wyz-D.xzx;
  vec4 j=p-49.0*floor(p*ns.z*ns.z);
  vec4 x_=floor(j*ns.z);
  vec4 y_=floor(j-7.0*x_);
  vec4 x=x_*ns.x+ns.yyyy;
  vec4 y=y_*ns.x+ns.yyyy;
  vec4 h=1.0-abs(x)-abs(y);
  vec4 b0=vec4(x.xy,y.xy);
  vec4 b1=vec4(x.zw,y.zw);
  vec4 s0=floor(b0)*2.0+1.0;
  vec4 s1=floor(b1)*2.0+1.0;
  vec4 sh=-step(h,vec4(0.0));
  vec4 a0=b0.xzyw+s0.xzyw*sh.xxyy;
  vec4 a1=b1.xzyw+s1.xzyw*sh.zzww;
  vec3 g0=vec3(a0.xy,h.x);
  vec3 g1=vec3(a0.zw,h.y);
  vec3 g2=vec3(a1.xy,h.z);
  vec3 g3=vec3(a1.zw,h.w);
  vec4 norm=taylorInvSqrt(vec4(dot(g0,g0),dot(g1,g1),dot(g2,g2),dot(g3,g3)));
  g0*=norm.x;g1*=norm.y;g2*=norm.z;g3*=norm.w;
  vec4 m=max(0.6-vec4(dot(x0,x0),dot(x1,x1),dot(x2,x2),dot(x3,x3)),0.0);
  m=m*m;
  return 42.0*dot(m*m,vec4(dot(g0,x0),dot(g1,x1),dot(g2,x2),dot(g3,x3)));
}`;

const uniforms = {
  uTime: { value: 0 },
  uMorph: { value: 0 },
  uIntro: { value: 0 },
  uSize: { value: innerWidth < 768 ? 4.2 : 3.6 },
  uPR: { value: renderer.getPixelRatio() },
  uMouse: { value: new THREE.Vector3(99, 99, 99) },
  uHover: { value: 0 },
  uColA: { value: new THREE.Color() },
  uColB: { value: new THREE.Color() },
  uColC: { value: new THREE.Color() },
};

const material = new THREE.ShaderMaterial({
  uniforms,
  transparent: true,
  depthWrite: false,
  blending: THREE.AdditiveBlending,
  vertexShader: /* glsl */ `
    uniform float uTime, uMorph, uIntro, uSize, uPR, uHover;
    uniform vec3 uMouse, uColA, uColB, uColC;
    attribute vec3 aS0, aS1, aS2, aS3, aS4, aS5, aS6, aS7;
    attribute vec4 aRand;
    varying vec3 vColor;
    varying float vAlpha;
    ${NOISE}
    vec3 shape(float i){
      if(i < 0.5) return aS0;
      if(i < 1.5) return aS1;
      if(i < 2.5) return aS2;
      if(i < 3.5) return aS3;
      if(i < 4.5) return aS4;
      if(i < 5.5) return aS5;
      if(i < 6.5) return aS6;
      return aS7;
    }
    void main(){
      float i0 = floor(uMorph);
      float f = uMorph - i0;
      float d = aRand.x * 0.45;
      float t = smoothstep(d, d + 0.55, f);
      vec3 pos = mix(shape(i0), shape(min(i0 + 1.0, 7.0)), t);

      // turbulent flow: always a little, a lot mid-transition
      float trans = sin(t * 3.14159265);
      float tt = uTime * 0.18;
      vec3 q = pos * 0.55;
      vec3 n = vec3(
        snoise(q + vec3(tt, 0.0, 0.0)),
        snoise(q + vec3(0.0, tt + 31.4, 0.0)),
        snoise(q + vec3(0.0, 0.0, tt + 57.2))
      );
      pos += n * (0.05 + trans * 1.1);

      // intro: assemble from a scattered cloud
      vec3 scatter = (aRand.xyz - 0.5) * vec3(26.0, 18.0, 16.0);
      float it = smoothstep(aRand.w * 0.55, aRand.w * 0.55 + 0.45, uIntro);
      pos = mix(scatter, pos, it);

      // cursor repulsion field
      vec3 dm = pos - uMouse;
      float dist = length(dm);
      float force = smoothstep(1.4, 0.0, dist) * uHover;
      pos += normalize(dm + 1e-4) * force * 0.9;

      vec4 mv = modelViewMatrix * vec4(pos, 1.0);
      gl_Position = projectionMatrix * mv;
      float s = uSize * (0.35 + aRand.z * 0.95) * (1.0 + force * 1.6);
      gl_PointSize = s * uPR * (8.0 / -mv.z);

      float k = clamp(pos.y * 0.22 + 0.5 + (aRand.y - 0.5) * 0.5, 0.0, 1.0);
      vColor = mix(uColA, uColB, k);
      vColor = mix(vColor, uColC, step(0.975, aRand.y));
      vColor += force * vec3(0.5, 0.8, 1.0);
      float twinkle = 0.75 + 0.25 * sin(uTime * 2.2 + aRand.x * 60.0);
      vAlpha = (0.28 + 0.72 * aRand.y) * twinkle * (0.25 + 0.75 * it);
    }`,
  fragmentShader: /* glsl */ `
    varying vec3 vColor;
    varying float vAlpha;
    void main(){
      vec2 c = gl_PointCoord - 0.5;
      float d = length(c);
      if (d > 0.5) discard;
      float a = pow(smoothstep(0.5, 0.0, d), 1.7);
      gl_FragColor = vec4(vColor, a * vAlpha);
    }`,
});

const points = new THREE.Points(geo, material);
points.frustumCulled = false;
const group = new THREE.Group();
group.add(points);
scene.add(group);

// distant dust
{
  const M = 1800;
  const p = new Float32Array(M * 3);
  for (let i = 0; i < M; i++) {
    p[i * 3] = (Math.random() - 0.5) * 60;
    p[i * 3 + 1] = (Math.random() - 0.5) * 40;
    p[i * 3 + 2] = -10 - Math.random() * 30;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(p, 3));
  const dust = new THREE.Points(
    g,
    new THREE.PointsMaterial({ color: 0x6f86b8, size: 0.06, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending })
  );
  dust.name = 'dust';
  scene.add(dust);
}

// per-shape palettes and layout
const PALETTES = [
  ['#5ef2ff', '#9b6bff', '#ffffff'], // intro: core
  ['#4f8cff', '#5ef2ff', '#ffffff'], // about: network
  ['#ffb36b', '#9b6bff', '#ffffff'], // publications: galaxy
  ['#5ef2ff', '#3a5bff', '#ff4fd8'], // projects: terrain
  ['#9b6bff', '#ff4fd8', '#5ef2ff'], // experience: helix
  ['#00ffc3', '#3a7bff', '#ffffff'], // education: knot
  ['#5ef2ff', '#9b6bff', '#00ffc3'],
  ['#5ef2ff', '#ff4fd8', '#ffffff'],
].map((p) => p.map((c) => new THREE.Color(c)));
// 0 = centered, 1 = particles on the right of the content, 2 = full-width content over a dimmed field
const SIDE = [0, 1, 2, 2, 1, 1, 1, 0];
const OFFSET = SIDE.map((v) => (v === 1 ? 1 : 0));
const SCALE = [1, 0.9, 1.35, 1.2, 0.82, 0.95, 1, 1];

function visibleWidth() {
  const h = 2 * camera.position.z * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  return h * camera.aspect;
}

/* ============================================================
   Scroll → morph mapping
   ============================================================ */
const sections = [...document.querySelectorAll('[data-section]')];
const navLinks = [...document.querySelectorAll('.nav-links a')];
const navEl = document.querySelector('.nav');
const progNum = document.querySelector('.progress-num');
const progLabel = document.querySelector('.progress-label');
const progBar = document.querySelector('.progress-bar i');
let targetMorph = 0;
let currentMorph = 0;
let activeIndex = -1;

function computeScroll() {
  const center = scrollY + innerHeight / 2;
  let idx = 0;
  for (let i = 0; i < sections.length; i++) if (sections[i].offsetTop <= center) idx = i;
  const s = sections[idx];
  const frac = Math.min(Math.max((center - s.offsetTop) / s.offsetHeight, 0), 1);
  // hold the shape for most of the section, morph to the next one in the last part
  const m = idx + (idx < SHAPES - 1 ? THREE.MathUtils.smoothstep(frac, 0.6, 1.0) : 0);
  targetMorph = Math.min(m, SHAPES - 1);

  navEl.classList.toggle('scrolled', scrollY > 40);
  const max = document.documentElement.scrollHeight - innerHeight;
  progBar.style.transform = `scaleY(${max > 0 ? scrollY / max : 0})`;

  if (idx !== activeIndex) {
    activeIndex = idx;
    progNum.textContent = String(idx + 1).padStart(2, '0');
    progLabel.textContent = s.dataset.label;
    const id = s.id;
    navLinks.forEach((a) => a.classList.toggle('active', a.getAttribute('href') === '#' + id));
    document.body.classList.toggle('side-mode', SIDE[idx] === 1);
    document.body.classList.toggle('wide-mode', SIDE[idx] === 2);
  }
}
addEventListener('scroll', computeScroll, { passive: true });

/* ============================================================
   Pointer
   ============================================================ */
const mouse = new THREE.Vector2(0, 0);
const mouseSmooth = new THREE.Vector2(0, 0);
let lastMove = -10;
const raycaster = new THREE.Raycaster();
const plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
const hit = new THREE.Vector3();

addEventListener('pointermove', (e) => {
  mouse.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
  lastMove = performance.now() / 1000;
});

/* ============================================================
   Loop
   ============================================================ */
const clock = new THREE.Clock();
let introStart = -1;
const colTmp = new THREE.Color();
let groupX = 0;

function lerpPalette(m, k) {
  const i = Math.floor(m), f = m - i;
  const a = PALETTES[Math.min(i, SHAPES - 1)][k];
  const b = PALETTES[Math.min(i + 1, SHAPES - 1)][k];
  return colTmp.copy(a).lerp(b, f);
}

function tick() {
  const dt = Math.min(clock.getDelta(), 0.05);
  const t = clock.elapsedTime;
  uniforms.uTime.value = t;

  if (introStart >= 0) {
    const p = Math.min((t - introStart) / (reduceMotion ? 0.01 : 3.2), 1);
    uniforms.uIntro.value = 1 - Math.pow(1 - p, 3);
  }

  currentMorph += (targetMorph - currentMorph) * (1 - Math.exp(-dt * 3.2));
  uniforms.uMorph.value = currentMorph;

  uniforms.uColA.value.copy(lerpPalette(currentMorph, 0));
  uniforms.uColB.value.copy(lerpPalette(currentMorph, 1));
  uniforms.uColC.value.copy(lerpPalette(currentMorph, 2));

  // layout: shift particles beside the content on wide screens
  const i = Math.floor(currentMorph), f = currentMorph - i;
  const j = Math.min(i + 1, SHAPES - 1);
  const side = OFFSET[i] + (OFFSET[j] - OFFSET[i]) * f;
  const scale = SCALE[i] + (SCALE[j] - SCALE[i]) * f;
  const wide = innerWidth > 900;
  const targetX = wide ? side * visibleWidth() * 0.22 : 0;
  groupX += (targetX - groupX) * (1 - Math.exp(-dt * 4));
  group.position.x = groupX;
  group.scale.setScalar(wide ? scale : scale * 0.8);

  mouseSmooth.lerp(mouse, 1 - Math.exp(-dt * 5));
  group.rotation.y = Math.sin(t * 0.13) * 0.45 + mouseSmooth.x * 0.35;
  group.rotation.x = -mouseSmooth.y * 0.2;
  camera.position.x = mouseSmooth.x * 0.25;
  camera.position.y = mouseSmooth.y * 0.15;
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld();

  // pointer → local space of the particle group
  if (!isTouch) {
    raycaster.setFromCamera(mouse, camera);
    if (raycaster.ray.intersectPlane(plane, hit)) {
      group.updateMatrixWorld();
      points.worldToLocal(uniforms.uMouse.value.copy(hit));
    }
    const active = t - lastMove < 1.5 ? 1 : 0;
    uniforms.uHover.value += (active - uniforms.uHover.value) * (1 - Math.exp(-dt * 3));
  }

  const dust = scene.getObjectByName('dust');
  dust.rotation.z = t * 0.005;
  dust.position.y = (scrollY / innerHeight) * 0.6;

  renderer.render(scene, camera);
  requestAnimationFrame(tick);
}

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
  uniforms.uPR.value = renderer.getPixelRatio();
  computeScroll();
});

/* ============================================================
   DOM: split text, reveals, counters
   ============================================================ */
document.querySelectorAll('.split').forEach((el) => {
  const words = el.textContent.trim().split(/\s+/);
  el.textContent = '';
  let n = 0;
  words.forEach((w, wi) => {
    const ws = document.createElement('span');
    ws.className = 'w';
    for (const ch of w) {
      const c = document.createElement('span');
      c.className = 'c';
      c.textContent = ch;
      c.style.setProperty('--i', n++);
      ws.appendChild(c);
    }
    el.appendChild(ws);
    if (wi < words.length - 1) el.appendChild(document.createTextNode(' '));
  });
  el.setAttribute('aria-label', words.join(' '));
});

function countUp(el) {
  const target = parseFloat(el.dataset.count);
  const decimals = (el.dataset.count.split('.')[1] || '').length;
  const start = performance.now();
  const dur = 1800;
  const step = (now) => {
    const p = Math.min((now - start) / dur, 1);
    el.textContent = (target * (1 - Math.pow(1 - p, 4))).toFixed(decimals);
    if (p < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

let io = null;
let revealsStarted = false;
const observed = new WeakSet();
function startReveals() {
  revealsStarted = true;
  io ??= new IntersectionObserver(
    (entries) => {
      entries.forEach((e) => {
        if (!e.isIntersecting) return;
        const el = e.target;
        el.classList.add('in');
        el.querySelectorAll('[data-count]').forEach(countUp);
        io.unobserve(el);
        // drop the stagger once revealed so hover/tilt stay snappy
        setTimeout(() => { el.style.transitionDelay = ''; }, 1700);
      });
    },
    { threshold: 0.12, rootMargin: '0px 0px -8% 0px' }
  );
  // stagger siblings that enter together
  document.querySelectorAll('[data-reveal]').forEach((el) => {
    if (observed.has(el)) return;
    observed.add(el);
    const sibs = [...el.parentElement.children].filter((c) => c.hasAttribute('data-reveal'));
    el.style.transitionDelay = `${Math.min(sibs.indexOf(el), 6) * 90}ms`;
    io.observe(el);
  });
}

/* ============================================================
   Micro-interactions: cursor, scramble, magnetic, tilt
   ============================================================ */
function initInteractions() {
  if (isTouch) return;
  const dot = document.querySelector('.cursor-dot');
  const ring = document.querySelector('.cursor-ring');
  let x = innerWidth / 2, y = innerHeight / 2, rx = x, ry = y;
  addEventListener('pointermove', (e) => { x = e.clientX; y = e.clientY; });
  const loop = () => {
    rx += (x - rx) * 0.16;
    ry += (y - ry) * 0.16;
    dot.style.transform = `translate(${x}px, ${y}px)`;
    ring.style.transform = `translate(${rx}px, ${ry}px)`;
    requestAnimationFrame(loop);
  };
  loop();
  const HOVER = 'a, button, summary, .pub-card, .proj-card, .area, .edu';
  document.addEventListener('pointerover', (e) => {
    document.body.classList.toggle('cursor-hover', !!e.target.closest(HOVER));
  });

  const GLYPHS = '!<>-_\\/[]{}—=+*^?#01';
  document.querySelectorAll('[data-scramble]').forEach((el) => {
    const original = el.textContent;
    let raf = 0;
    el.addEventListener('pointerenter', () => {
      cancelAnimationFrame(raf);
      const start = performance.now();
      const run = (now) => {
        const p = (now - start) / 450;
        el.textContent = [...original]
          .map((ch, i) => (ch === ' ' || i / original.length < p ? ch : GLYPHS[(Math.random() * GLYPHS.length) | 0]))
          .join('');
        if (p < 1) raf = requestAnimationFrame(run);
        else el.textContent = original;
      };
      raf = requestAnimationFrame(run);
    });
  });

  const ready = (el) => !el.hasAttribute('data-reveal') || el.classList.contains('in');

  document.querySelectorAll('[data-magnetic]').forEach((el) => {
    el.addEventListener('pointermove', (e) => {
      if (!ready(el)) return;
      const r = el.getBoundingClientRect();
      const dx = e.clientX - (r.left + r.width / 2);
      const dy = e.clientY - (r.top + r.height / 2);
      el.style.transform = `translate(${dx * 0.25}px, ${dy * 0.35}px)`;
    });
    el.addEventListener('pointerleave', () => { el.style.transform = ''; });
  });

  document.querySelectorAll('[data-tilt]').forEach((el) => {
    el.addEventListener('pointermove', (e) => {
      const r = el.getBoundingClientRect();
      const px = (e.clientX - r.left) / r.width;
      const py = (e.clientY - r.top) / r.height;
      el.style.setProperty('--mx', `${px * 100}%`);
      el.style.setProperty('--my', `${py * 100}%`);
      if (ready(el)) el.style.transform = `perspective(900px) rotateY(${(px - 0.5) * 7}deg) rotateX(${(0.5 - py) * 7}deg)`;
    });
    el.addEventListener('pointerleave', () => { el.style.transform = ''; });
  });
}

/* ============================================================
   Mobile menu
   ============================================================ */
{
  const btn = document.querySelector('.menu-btn');
  const setOpen = (open) => {
    document.body.classList.toggle('menu-open', open);
    btn.setAttribute('aria-expanded', String(open));
    btn.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
  };
  btn.addEventListener('click', () => setOpen(!document.body.classList.contains('menu-open')));
  document.querySelectorAll('.mobile-menu a').forEach((a) => a.addEventListener('click', () => setOpen(false)));
  addEventListener('keydown', (e) => { if (e.key === 'Escape') setOpen(false); });
}

/* ============================================================
   Loader → intro
   ============================================================ */
const countEl = document.querySelector('.loader-count');
const barEl = document.querySelector('.loader-bar i');
const loadStart = performance.now();
const LOAD_MIN = reduceMotion ? 200 : 1900;
let fontsReady = false;
let contentReady = false;
(document.fonts ? document.fonts.ready : Promise.resolve()).then(() => { fontsReady = true; });
renderContent()
  .catch((e) => console.warn('content', e))
  .finally(() => {
    contentReady = true;
    initInteractions();
    computeScroll();
    if (revealsStarted) startReveals(); // content arrived after the intro
  });
setTimeout(() => { fontsReady = true; contentReady = true; }, 3500); // never block on slow networks

function loaderStep(now) {
  const raw = Math.min((now - loadStart) / LOAD_MIN, fontsReady && contentReady ? 1 : 0.92);
  const p = 1 - Math.pow(1 - raw, 2.4);
  countEl.textContent = String(Math.round(p * 100)).padStart(3, '0');
  barEl.style.transform = `scaleX(${p})`;
  if (raw < 1) return requestAnimationFrame(loaderStep);
  setTimeout(() => {
    document.body.classList.add('loaded');
    document.body.classList.remove('is-loading');
    introStart = clock.elapsedTime;
    setTimeout(startReveals, 350);
    if (FAST && location.hash) {
      const el = document.querySelector(location.hash);
      if (el) { document.documentElement.style.scrollBehavior = 'auto'; scrollTo(0, el.offsetTop); computeScroll(); currentMorph = targetMorph; }
    }
  }, FAST ? 0 : 250);
}

if (history.scrollRestoration) history.scrollRestoration = 'manual';
scrollTo(0, 0);
computeScroll();
requestAnimationFrame(loaderStep);
tick();
