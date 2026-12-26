/**
 * Concept Ladder: four stepped rounded notebook slabs rising in order.
 * Moving the pointer over a slab lifts it and fans its neighbours outward
 * with a distance stagger on the 700ms lift curve. Each slab carries its
 * tier index as a four-dot mark on its top face. The slider is the stagger, in ms.
 */
const {
  Cam, clamp, facing, fit, poly, proj, rings, ringAt, prism, put, solid,
  tween, tset, tval, tdone, unproj, disposer, mk, place, pointer, reflect, register,
} = HL;

const N = 4;
const W = 70, D = 50, H = 8, R = 5, B = 1.5;
const STEP_X = 20, STEP_Y = -6, STEP_Z = 16;
const LIFT = 14, PUSH = 4;
const REST_ACTIVE = 2;
const LABELS = ["tier 1-5", "tier 6-8", "tier 9-10", "tier 11-12"];

function mount({ stage, svg, read }, value) {
  const bag = disposer();
  let stag = value;

  const slabsMeta = [];
  const extremePts = [];
  for (let i = 0; i < N; i++) {
    const x0 = i * STEP_X;
    const y0 = i * STEP_Y;
    const z0 = i * STEP_Z;
    slabsMeta.push({ x0, y0, x1: x0 + W, y1: y0 + D, z0 });
    extremePts.push(
      [x0, y0, z0],
      [x0 + W, y0 + D, z0 + H + LIFT],
      [x0 + W, y0, z0 + H + LIFT],
      [x0, y0 + D, z0 + H + LIFT],
    );
  }

  const C = Cam(45, 0.5, 1.46);
  fit(C, extremePts, 200, 166);
  const P = proj(C);
  const front = facing(C);

  const g = mk("g", {}, svg);
  const [baseRing] = rings(0, 0, W, D, R, B);
  reflect(svg, g, P, front, baseRing, 0, 14);

  const slabs = [];
  for (let i = 0; i < N; i++) {
    const m = slabsMeta[i];
    const [ring, inner] = rings(m.x0, m.y0, m.x1, m.y1, R, B);
    const guidePts = ringAt(P, ring, m.z0);
    const guide = mk("path", { d: poly(guidePts), class: "nf dash" }, g);
    const grp = mk("g", {}, g);
    const box = solid(grp);
    const dots = [];
    for (let k = 0; k < N; k++) {
      dots.push(mk("circle", { r: 1.35, class: "dot " + (k <= i ? "m" : "off") }, grp));
    }
    slabs.push({ ...m, ring, inner, guide, box, dots, z: tween(m.z0), lastZ: NaN });
  }

  let active = -1;

  function drawSlab(i, z) {
    const s = slabs[i];
    if (Math.abs(z - s.lastZ) < 0.01) return;
    s.lastZ = z;
    put(s.box, prism(P, front, s.ring, s.inner, z, z + H));
    for (let k = 0; k < N; k++) {
      const dx = s.x0 + 13 + k * 6.5;
      const dy = s.y1 - 11;
      place(s.dots[k], P(dx, dy, z + H));
    }
  }

  function applyHighlight(idx) {
    const hiIdx = idx >= 0 ? idx : REST_ACTIVE;
    for (let i = 0; i < N; i++) {
      const isHi = i === hiIdx;
      slabs[i].box.sil.classList.toggle("hi", isHi);
      for (let k = 0; k < N; k++) {
        const lit = k <= i;
        slabs[i].dots[k].setAttribute("class", "dot " + (isHi && lit ? "" : lit ? "m" : "off"));
      }
    }
    read.textContent = idx >= 0 ? LABELS[idx] : "rest";
  }

  function hit([sx, sy]) {
    let best = -1;
    let bestDist = Infinity;
    for (let i = N - 1; i >= 0; i--) {
      const m = slabsMeta[i];
      const [wx, wy] = unproj(C, sx, sy, m.z0 + H);
      if (wx >= m.x0 - 4 && wx <= m.x1 + 4 && wy >= m.y0 - 4 && wy <= m.y1 + 4) {
        const cx = (m.x0 + m.x1) / 2;
        const cy = (m.y0 + m.y1) / 2;
        const d = Math.hypot(wx - cx, wy - cy);
        if (d < bestDist) {
          bestDist = d;
          best = i;
        }
      }
    }
    return best;
  }

  function targetZ(i, idx) {
    const base = slabsMeta[i].z0;
    if (idx < 0) return base;
    if (i === idx) return base + LIFT;
    if (i > idx) return base + PUSH;
    return Math.max(0, base - PUSH * 0.5);
  }

  const loop = register(stage, (_dt, now) => {
    let moving = false;
    for (let i = 0; i < N; i++) {
      const z = tval(slabs[i].z, now);
      drawSlab(i, z);
      if (!tdone(slabs[i].z, now)) moving = true;
    }
    return moving;
  });

  function choose(idx) {
    if (idx === active) return;
    active = idx;
    const now = performance.now();
    const anchor = idx >= 0 ? idx : REST_ACTIVE;
    for (let i = 0; i < N; i++) {
      tset(slabs[i].z, targetZ(i, idx), now, Math.abs(i - anchor) * stag);
    }
    applyHighlight(idx);
    loop.wake();
  }

  for (let i = 0; i < N; i++) drawSlab(i, slabsMeta[i].z0);
  applyHighlight(-1);

  bag.add(pointer(stage, {
    move: (pt) => choose(hit(pt)),
    down: (pt) => choose(hit(pt)),
    leave: () => choose(-1),
  }));

  return {
    set(next) {
      stag = clamp(next, 0, 120);
    },
    destroy() {
      loop.unregister();
      bag.dispose();
    },
  };
}

hairline({
  name: "concept-ladder",
  means: "Four stepped concept tiers that separate and highlight on hover.",
  rules: [1, 2, 4, 5, 8, 9, 10],
  range: [20, 45, 80],
  tour: [
    [145, 198],
    [175, 178],
    [206, 158],
    [238, 138],
    null,
  ],
  mount,
});
