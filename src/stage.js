/**
 * The stage: one camera, one torch, one clock. Scenes are written as plain async
 * functions against it. Time only passes while the page is visible and not paused,
 * and abandoned scenes simply never wake up.
 */

import { TAU, aim, angleLerp, clamp, direction, dist, ease, lerp, normalize } from './world/math.js';

const WARM = [1, 0.86, 0.66];

export function createStage({ renderer, figures, audio, hud, options }) {
  let tasks = [];
  let clock = 0;
  let last = 0;
  let room = null;
  let vp = null;
  let paused = false;
  let quality = 1;
  let slowFrames = 0;
  let frames = 0;

  const cam = { pos: [0, 1.58, 0], yaw: 0, pitch: 0, roll: 0, fov: 1 };
  const pointer = { x: 0.5, y: 0.5, sx: 0.5, sy: 0.5, moved: 0, track: [], down: false };
  const torch = { power: 0, want: 4, flicker: 0, dir: [0, 0, -1], pos: [0, 0, 0], held: null, dirHistory: [] };
  const film = { fade: 1, strain: 0, shake: 0, grain: 1, lid: 0, veil: [0, 0, 0] };
  const people = [figures.create(), figures.create()];
  const other = { power: 0, want: 0, pos: [0, 0, 0], dir: [0, 0, 1], color: WARM, aim: null, owner: people[0], copy: false };
  const stage = {
    cam, pointer, torch, film, people, other, eyes: 1, look: 1, bob: 0, marks: [], gaze: null,
    lag: 0, pull: null, hands: false, speed: options.speed ?? 1,
    get room() { return room; },
    get clock() { return clock; },
  };

  // ── Time ─────────────────────────────────────────────────────────────────

  stage.wait = (sec, { skip = false } = {}) => new Promise((done) => {
    tasks.push({ until: clock + sec, done, skip });
  });
  stage.tween = (sec, fn, shape = ease) => new Promise((done) => {
    tasks.push({ from: clock, until: clock + Math.max(0.001, sec), fn, shape, done });
  });
  stage.when = (test) => new Promise((done) => { tasks.push({ test, done }); });
  stage.each = (fn) => {
    const task = { every: fn };
    tasks.push(task);
    return () => { tasks = tasks.filter((t) => t !== task); };
  };
  stage.skip = () => { for (const t of tasks) if (t.skip) t.until = 0; };
  stage.reset = () => {
    tasks = [];
    stage.marks = [];
    stage.gaze = null;
    stage.pull = null;
    torch.held = null;
    torch.flicker = 0;
    other.power = 0;
    other.want = 0;
    other.aim = null;
    other.copy = false;
    film.shake = 0;
    film.strain = 0;
    film.lid = 0;
    stage.eyes = 1;
    stage.look = 1;
    stage.bob = 0;
    for (const p of people) p.visible = false;
  };
  stage.pause = (v) => { paused = v; };

  function runTasks(dt) {
    for (const t of [...tasks]) {
      if (!tasks.includes(t)) continue;
      if (t.every) { t.every(dt, clock); continue; }
      if (t.test) {
        if (t.test()) { tasks = tasks.filter((x) => x !== t); t.done(); }
        continue;
      }
      if (t.fn) t.fn(t.shape(clamp((clock - t.from) / (t.until - t.from), 0, 1)));
      if (clock >= t.until) { tasks = tasks.filter((x) => x !== t); t.done(); }
    }
  }

  // ── Rooms and movement ───────────────────────────────────────────────────

  stage.setRoom = (next) => {
    if (room) room.dispose();
    room = next;
    for (const p of people) { p.visible = false; p.headYaw = 0; p.headPitch = 0; p.headRoll = 0; p.sway = 0; }
    other.power = 0;
    other.want = 0;
    other.aim = null;
    other.copy = false;
    Object.assign(cam, { pos: [...next.start.pos], yaw: next.start.yaw, pitch: next.start.pitch, roll: 0 });
    stage.eyes = 1;
    stage.look = 1;
    torch.held = null;
    torch.want = 4;
  };
  stage.fade = (to, sec = 0.6) => { const from = film.fade; return stage.tween(sec, (t) => { film.fade = lerp(from, to, t); }); };
  stage.black = (sec = 0.05) => stage.fade(1, sec);

  /** Walks, crouches, turns. `steps` adds your own footfall. */
  stage.move = async (to, sec, { steps = 0, shape = ease } = {}) => {
    const from = { pos: [...cam.pos], yaw: cam.yaw, pitch: cam.pitch, roll: cam.roll };
    let fall = 0;
    await stage.tween(sec, (t) => {
      if (to.pos) for (let i = 0; i < 3; i += 1) cam.pos[i] = lerp(from.pos[i], to.pos[i], t);
      if (to.yaw !== undefined) cam.yaw = angleLerp(from.yaw, to.yaw, t);
      if (to.pitch !== undefined) cam.pitch = lerp(from.pitch, to.pitch, t);
      if (to.roll !== undefined) cam.roll = lerp(from.roll, to.roll, t);
      if (steps) {
        const phase = t * steps;
        if (!options.calm()) stage.bob = Math.sin(phase * TAU) * 0.018;
        if (Math.floor(phase) > fall) { fall = Math.floor(phase); audio.step({ far: 0.05, weight: 0.5, pan: fall % 2 ? 0.12 : -0.12 }); }
      }
    }, shape);
    stage.bob = 0;
  };
  stage.lookAt = (point, sec = 0.5) => stage.move(aim(cam.pos, point), sec);

  /** Where a sound at a place would be heard from. */
  stage.hear = (p) => {
    const a = Math.atan2(p[0] - cam.pos[0], -(p[2] - cam.pos[2])) - cam.yaw;
    const d = dist([p[0], 0, p[2]], [cam.pos[0], 0, cam.pos[2]]);
    return { pan: Math.sin(a) * clamp(d / 1.5, 0.3, 1), far: clamp(d / 9, 0.02, 0.85) };
  };

  stage.face = (p, target) => { p.yaw = Math.atan2(target[0] - p.pos[0], target[2] - p.pos[2]); };

  /** It walks like something that has only watched walking. */
  stage.walk = async (p, to, { stride = 0.6, pace = 0.58, quiet = false } = {}) => {
    const total = dist([p.pos[0], 0, p.pos[2]], [to[0], 0, to[2]]);
    if (total < 0.05) return;
    stage.face(p, to);
    const n = Math.max(1, Math.round(total / stride));
    const from = [...p.pos];
    for (let i = 1; i <= n; i += 1) {
      p.pose = i % 2 ? 'stepL' : 'stepR';
      const a = (i - 1) / n;
      const b = i / n;
      await stage.tween(pace * 0.55, (t) => {
        p.pos = [lerp(from[0], to[0], lerp(a, b, t)), from[1], lerp(from[2], to[2], lerp(a, b, t))];
        p.sway = Math.sin(t * Math.PI) * (i % 2 ? 0.025 : -0.025);
      });
      if (!quiet) audio.step({ ...stage.hear(p.pos), bare: true, weight: 1.1 });
      await stage.wait(pace * 0.45);
    }
    p.pose = 'stand';
    p.sway = 0;
  };

  stage.flicker = async (sec = 0.6, end = true) => {
    const was = torch.want;
    const stop = clock + sec;
    if (options.calm()) { torch.want = 0; await stage.wait(sec * 0.5); } else {
      while (clock < stop) {
        torch.power = Math.random() < 0.5 ? 0 : was * Math.random();
        torch.want = torch.power;
        audio.click({ far: 0.1 });
        await stage.wait(0.05 + Math.random() * 0.11);
      }
    }
    torch.want = end ? was : 0;
    torch.power = torch.want;
  };

  // ── Input ────────────────────────────────────────────────────────────────

  stage.point = (x, y) => {
    pointer.moved = clock;
    pointer.x = clamp(x, 0, 1);
    pointer.y = clamp(y, 0, 1);
  };
  /** Starts recording which of these the light rests on. */
  stage.watch = (marks) => { stage.gaze = { first: null, dwell: Object.fromEntries(marks.map((m) => [m.id, 0])) }; };

  function readGaze(dt) {
    if (!stage.gaze || !vp) return;
    const { width, height } = renderer.size;
    let best = null;
    let near = 0.2;
    for (const m of stage.marks) {
      if (!m.at || !(m.id in stage.gaze.dwell)) continue;
      const s = renderer.project(vp, m.at);
      const d = Math.hypot((pointer.sx - clamp(s.x, 0.04, 0.96)) * (width / height), (pointer.sy - s.y) * 0.6);
      if (!s.behind && d < near) { best = m.id; near = d; }
    }
    // Focusing a choice with the keyboard is looking at it, too.
    const focused = hud.focusedChoice();
    if (focused && focused in stage.gaze.dwell) best = focused;
    if (best) {
      stage.gaze.dwell[best] += dt * 1000;
      if (!stage.gaze.first && stage.gaze.dwell[best] > 160) stage.gaze.first = best;
    }
  }

  // ── Frame ────────────────────────────────────────────────────────────────

  function fit() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const k = Math.min(window.devicePixelRatio || 1, 1.6) * quality * (options.scale ?? 1);
    renderer.resize(Math.max(2, Math.round(w * k)), Math.max(2, Math.round(h * k)));
    cam.fov = w > h ? 1.0 : 1.24;
  }

  function frame(now) {
    requestAnimationFrame(frame);
    const real = Math.min(0.1, (now - last) / 1000 || 0);
    last = now;
    frames += 1;
    // If the machine is struggling, draw fewer pixels rather than fewer frames.
    if (frames > 30 && options.adapt !== false) {
      slowFrames = real > 0.042 ? slowFrames + 1 : Math.max(0, slowFrames - 0.5);
      if (slowFrames > 40 && quality > 0.45) { quality *= 0.82; slowFrames = 0; }
    }
    fit();
    const dt = paused ? 0 : Math.min(0.05, real) * stage.speed;
    clock += dt;
    if (!paused) runTasks(dt);
    if (!room) return;

    // Its hands on yours: the light lags, and then it wanders.
    let tx = pointer.x;
    let ty = pointer.y;
    if (stage.pull && vp) {
      const s = renderer.project(vp, stage.pull.at);
      if (!s.behind) {
        const k = stage.pull.k * (0.6 + 0.4 * Math.sin(clock * 1.3));
        tx = lerp(tx, clamp(s.x, 0.05, 0.95), k);
        ty = lerp(ty, clamp(s.y, 0.05, 0.95), k);
      }
    }
    if (dt > 0) {
      const follow = 1 - Math.exp(-dt * (stage.hands ? 4.2 : 11));
      pointer.sx += (tx - pointer.sx) * follow;
      pointer.sy += (ty - pointer.sy) * follow;
      pointer.track.push([clock, pointer.x, pointer.y, pointer.sx, pointer.sy]);
      if (pointer.track.length > 1600) pointer.track.splice(0, 400);
    }

    const { width, height } = renderer.size;
    const aspect = width / Math.max(1, height);
    const hfov = 2 * Math.atan(Math.tan(cam.fov / 2) * aspect);
    const panX = clamp(1.12 - hfov / 2, 0.3, 0.86) * stage.look;
    const panY = 0.24 * stage.look;
    const calm = options.calm() ? 0 : 1;
    const drift = calm * 0.004;
    const view = {
      pos: [cam.pos[0], cam.pos[1] + stage.bob + Math.sin(clock * 1.7) * drift, cam.pos[2]],
      yaw: cam.yaw + (pointer.sx - 0.5) * 2 * panX + Math.sin(clock * 0.61) * drift,
      pitch: clamp(cam.pitch + (0.5 - pointer.sy) * 2 * panY + Math.sin(clock * 0.83) * drift, -1.45, 1.45),
      roll: cam.roll + Math.sin(clock * 0.47) * drift * 0.8,
      fov: cam.fov,
    };

    // The torch points where you point, not where you face.
    const ray = (sx, sy) => {
      const ax = Math.atan((sx - 0.5) * 2 * Math.tan(hfov / 2));
      const ay = Math.atan((0.5 - sy) * 2 * Math.tan(cam.fov / 2) * Math.cos(ax));
      return { yaw: view.yaw + ax, pitch: clamp(view.pitch + ay, -1.5, 1.5) };
    };
    let beam = ray(pointer.sx, pointer.sy);
    if (torch.held) beam = aim(view.pos, torch.held);
    torch.dir = direction(beam.yaw, beam.pitch);
    // Held a little below the eyes, but never through the floor when you are lying on it.
    const drop = Math.max(0, Math.min(0.2, (view.pos[1] - room.bounds.min[1]) * 0.28));
    torch.pos = [view.pos[0] + Math.cos(view.yaw) * 0.17, view.pos[1] - drop, view.pos[2] + Math.sin(view.yaw) * 0.17];
    if (dt > 0) torch.power += (torch.want - torch.power) * (1 - Math.exp(-dt * 9));
    const waver = 1 + calm * (Math.sin(clock * 13) * 0.012 + Math.sin(clock * 31) * 0.01);

    // The other torch.
    if (dt > 0) other.power += (other.want - other.power) * (1 - Math.exp(-dt * 9));
    if (other.want > 0 || other.power > 0.02) {
      const holder = other.owner;
      if (holder.visible) other.pos = holder.hand();
      if (other.copy) {
        // It does what you did, `lag` seconds ago. Once it knows you, it does it first.
        let sx = pointer.x;
        let sy = pointer.y;
        if (stage.lag > 0) {
          const when = clock - stage.lag;
          let k = pointer.track.length - 1;
          while (k > 0 && pointer.track[k][0] > when) k -= 1;
          const past = pointer.track[Math.max(0, k)];
          if (past) { sx = past[3]; sy = past[4]; }
        }
        const you = ray(sx, sy);
        const target = direction(Math.PI - you.yaw, you.pitch * 0.8 + 0.02);
        other.dir = normalize(other.dir.map((v, i) => lerp(v, target[i], stage.lag > 0 ? 0.6 : 0.35)));
      } else if (other.aim) {
        const target = normalize(other.aim.map((v, i) => v - other.pos[i]));
        other.dir = normalize(other.dir.map((v, i) => lerp(v, target[i], dt > 0 ? 0.12 : 0)));
      }
    }
    for (const p of people) {
      p.update();
      // Your eyes adjust: up close, in the beam, it does not burn out to white.
      if (p.visible) {
        const k = lerp(0.42, 0.9, clamp((dist(p.pos, cam.pos) - 1.6) / 3.4, 0, 1));
        for (const n of p.nodes) n.tint = [k, k * 0.985, k * 0.95];
      }
    }
    for (const l of room.lights) l.now = (l.power ?? 1) * (l.flicker && calm ? 1 - l.flicker * (0.5 + 0.5 * Math.sin(clock * 9 + l.pos[0] * 7) * Math.sin(clock * 23 + l.pos[2])) : 1);

    vp = renderer.render({
      camera: view,
      torch: { pos: torch.pos, dir: torch.dir, color: WARM, power: torch.power * waver, cone: [0.79, 0.972] },
      other: other.power > 0.02 ? other : null,
      lights: room.lights.map((l) => ({ ...l, power: l.now })),
      nodes: [...room.nodes, ...people[0].nodes, ...people[1].nodes],
      room: room.bounds,
      fog: room.fog,
      ambient: room.ambient.map((v) => v * stage.eyes),
      time: clock,
      film,
    });
    if (!paused) readGaze(real);
    hud.place(stage.marks, (at) => renderer.project(vp, at));
    hud.tick(clock);
  }

  stage.run = () => { last = performance.now(); requestAnimationFrame(frame); };
  return stage;
}
