/** Делікатний новорічний настрій: сніг на Canvas 2D і тонка гірлянда SVG. */

const SVG_NS = 'http://www.w3.org/2000/svg';
const TWO_PI = Math.PI * 2;
const RESIZE_DEBOUNCE_MS = 150;
const MAX_DT_SEC = 0.05;
const WIRE_PATH = 'M0 12 Q400 32 800 12';
const SNOW_COLOR = '#fffaf0';
const BRASS_COLOR = '#d9b066';
const STRING_COLOR = 'rgba(240, 207, 115, 0.72)';

const FAIRY_LIGHTS = [
  { x: 64, y: 14.9, r: 2.1, halo: 7.5, mod: '1' },
  { x: 152, y: 18.2, r: 2.2, halo: 8, mod: '2' },
  { x: 248, y: 20.6, r: 2.0, halo: 7.5, mod: '3' },
  { x: 400, y: 22.0, r: 2.3, halo: 8.5, mod: '4' },
  { x: 552, y: 20.6, r: 2.0, halo: 7.5, mod: '5' },
  { x: 648, y: 18.2, r: 2.2, halo: 8, mod: '6' },
  { x: 736, y: 14.9, r: 2.1, halo: 7.5, mod: '7' },
];

const BAUBLES = [
  { x: 184, wireY: 19.1, drop: 9.9, r: 7.2, color: '#f2b84b', mod: '1' },
  { x: 312, wireY: 21.5, drop: 10.5, r: 6.6, color: '#f1e8d6', mod: '2' },
  { x: 488, wireY: 21.5, drop: 9.0, r: 7.1, color: '#7c8b62', mod: '3' },
  { x: 616, wireY: 19.1, drop: 8.5, r: 6.3, color: '#d9924c', mod: '4' },
];

export function createSnowflakes(count, width, height, rng = Math.random) {
  const n = Math.max(0, Math.floor(count));
  const w = Math.max(0, width);
  const h = Math.max(0, height);
  const flakes = [];
  for (let i = 0; i < n; i++) {
    flakes.push({
      x: rng() * w,
      y: rng() * h,
      r: 1.2 + rng() * 2.0,
      vy: 14 + rng() * 24,
      vx: -6 + rng() * 12,
      phase: rng() * TWO_PI,
      alpha: 0.25 + rng() * 0.47,
    });
  }
  return flakes;
}

export function stepSnowflakes(flakes, dtSec, width, height) {
  if (!Number.isFinite(dtSec) || dtSec <= 0) return flakes;
  for (let i = 0; i < flakes.length; i++) {
    const f = flakes[i];
    f.phase += dtSec * 0.9;
    f.x += (f.vx + Math.sin(f.phase) * 8) * dtSec;
    f.y += f.vy * dtSec;
    if (f.y > height + f.r) f.y = -f.r;
    if (f.x < -f.r) f.x = width + f.r;
    else if (f.x > width + f.r) f.x = -f.r;
  }
  return flakes;
}

function svgEl(tag, attrs = {}) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [key, value] of Object.entries(attrs)) {
    el.setAttribute(key, String(value));
  }
  return el;
}

function buildGarland() {
  const svg = svgEl('svg', {
    class: 'festive-garland',
    viewBox: '0 0 800 96',
    preserveAspectRatio: 'xMidYMin slice',
    'aria-hidden': 'true',
  });

  const defs = svgEl('defs');
  const glow = svgEl('radialGradient', { id: 'festive-light-glow' });
  glow.append(
    svgEl('stop', { offset: '0%', 'stop-color': '#fff1bd', 'stop-opacity': '0.9' }),
    svgEl('stop', { offset: '45%', 'stop-color': '#f2b84b', 'stop-opacity': '0.32' }),
    svgEl('stop', { offset: '100%', 'stop-color': '#f2b84b', 'stop-opacity': '0' }),
  );
  defs.append(glow);
  svg.append(defs);

  // Тонкий теплий золотий шнур
  svg.append(
    svgEl('path', {
      d: WIRE_PATH,
      fill: 'none',
      stroke: 'rgba(240, 207, 115, 0.55)',
      'stroke-width': '1.2',
      'stroke-linecap': 'round',
    }),
  );

  // М'які вогники вздовж гірлянди
  for (const light of FAIRY_LIGHTS) {
    const group = svgEl('g', { class: `festive-light festive-light--${light.mod}` });
    group.append(
      svgEl('circle', {
        cx: light.x,
        cy: light.y,
        r: light.halo,
        fill: 'url(#festive-light-glow)',
      }),
      svgEl('circle', {
        cx: light.x,
        cy: light.y,
        r: light.r,
        fill: '#fff6d6',
      }),
    );
    svg.append(group);
  }

  // Чотири маленькі ялинкові кульки у теплій кавовій палітрі
  for (const b of BAUBLES) {
    const stringBottom = b.wireY + b.drop;
    const capWidth = Math.max(4.4, b.r * 0.68);
    const capHeight = 2.5;
    const capY = stringBottom;
    const cy = capY + capHeight + b.r - 1.1;

    const group = svgEl('g', { class: `festive-bauble festive-bauble--${b.mod}` });
    group.append(
      svgEl('line', {
        x1: b.x,
        y1: b.wireY,
        x2: b.x,
        y2: stringBottom,
        stroke: STRING_COLOR,
        'stroke-width': '0.9',
      }),
      svgEl('circle', {
        cx: b.x,
        cy: stringBottom - 0.8,
        r: 1.4,
        fill: 'none',
        stroke: BRASS_COLOR,
        'stroke-width': '0.8',
      }),
      svgEl('rect', {
        x: (b.x - capWidth / 2).toFixed(1),
        y: capY.toFixed(1),
        width: capWidth.toFixed(1),
        height: capHeight,
        rx: '0.8',
        fill: BRASS_COLOR,
      }),
      svgEl('circle', {
        cx: b.x,
        cy: cy.toFixed(1),
        r: b.r,
        fill: b.color,
      }),
      svgEl('ellipse', {
        cx: (b.x - b.r * 0.32).toFixed(1),
        cy: (cy - b.r * 0.3).toFixed(1),
        rx: (b.r * 0.28).toFixed(1),
        ry: (b.r * 0.4).toFixed(1),
        fill: '#fffaf0',
        opacity: '0.38',
      }),
    );
    svg.append(group);
  }

  return svg;
}

export function initFestive({ container = document.body } = {}) {
  const controller = new AbortController();
  const { signal } = controller;

  const canvas = document.createElement('canvas');
  canvas.className = 'festive-snow';
  canvas.setAttribute('aria-hidden', 'true');

  const garland = buildGarland();

  container.insertBefore(garland, container.firstChild);
  container.insertBefore(canvas, container.firstChild);

  const ctx = canvas.getContext('2d');
  const motionQuery =
    typeof window.matchMedia === 'function' ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  let reducedMotion = Boolean(motionQuery?.matches);

  let width = 0;
  let height = 0;
  let flakes = [];
  let rafId = 0;
  let lastTime = 0;
  let resizeTimer = 0;

  function drawFrame() {
    if (!ctx) return;
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = SNOW_COLOR;
    for (let i = 0; i < flakes.length; i++) {
      const f = flakes[i];
      ctx.globalAlpha = f.alpha;
      ctx.beginPath();
      ctx.arc(f.x, f.y, f.r, 0, TWO_PI);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function resize() {
    width = Math.max(1, window.innerWidth || document.documentElement.clientWidth || 1);
    height = Math.max(1, window.innerHeight || document.documentElement.clientHeight || 1);
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    canvas.width = Math.max(1, Math.round(width * dpr));
    canvas.height = Math.max(1, Math.round(height * dpr));
    if (ctx) ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const count = width < 600 ? 32 : 48;
    flakes = createSnowflakes(count, width, height);
    drawFrame();
  }

  function stopLoop() {
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
    lastTime = 0;
  }

  function tick(now) {
    rafId = 0;
    if (reducedMotion || document.hidden) return;
    const dtSec = lastTime ? Math.min((now - lastTime) / 1000, MAX_DT_SEC) : 0;
    lastTime = now;
    if (dtSec > 0) stepSnowflakes(flakes, dtSec, width, height);
    drawFrame();
    rafId = requestAnimationFrame(tick);
  }

  function syncLoop() {
    if (!reducedMotion && !document.hidden) {
      if (!rafId) {
        lastTime = 0;
        rafId = requestAnimationFrame(tick);
      }
    } else {
      stopLoop();
      drawFrame();
    }
  }

  window.addEventListener(
    'resize',
    () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        resize();
        syncLoop();
      }, RESIZE_DEBOUNCE_MS);
    },
    { signal },
  );

  document.addEventListener('visibilitychange', syncLoop, { signal });

  if (motionQuery && typeof motionQuery.addEventListener === 'function') {
    motionQuery.addEventListener(
      'change',
      (e) => {
        reducedMotion = Boolean(e.matches);
        syncLoop();
      },
      { signal },
    );
  }

  resize();
  syncLoop();

  return {
    destroy() {
      controller.abort();
      stopLoop();
      clearTimeout(resizeTimer);
      canvas.remove();
      garland.remove();
    },
  };
}
