// One-tap specials for touch (pure, no DOM). A button press plays the SAME stick motion + button a keyboard player would type,
// one short step at a time, through the normal pad ({u,d,l,r,lp,hp,lk,hk}), so the simulation, CPU, online lockstep (8-bit
// encode) and replays see ordinary inputs: no sim change, no new bits, no rules bump. Directions are written for a fighter
// facing right and mirrored by 'face' when the macro starts. The press is always a LIGHT button (LP / LK): if the special
// cannot come out (projectile already on screen, fighter busy), a stray light normal is the harmless fallback, never a throw.
export const STEP_TICKS = 2; // sim ticks per macro step; 2 survives an occasional dropped online input frame
// token -> pad dirs for a right-facing fighter: d down, f forward, b back, n neutral
const DIRS = { n: {}, d: { d: 1 }, df: { d: 1, r: 1 }, f: { r: 1 }, b: { l: 1 }, db: { d: 1, l: 1 } };
export const SPECIALS = [
  { id: 'shot', label: 'SHOT', say: 'Roll down, forward + punch', steps: [['d'], ['df'], ['f'], ['f', 'lp']] },
  { id: 'rush', label: 'RUSH', say: 'Back, forward + kick', steps: [['b'], ['f', 'lk']] },
  { id: 'rise', label: 'RISE', say: 'Down, down + punch', steps: [['d'], ['n'], ['d', 'lp']] },
  { id: 'slide', label: 'SLIDE', say: 'Down, down + kick', steps: [['d'], ['n'], ['d', 'lk']] },
  { id: 'over', label: 'OVER', say: 'Roll down to back + punch', steps: [['d'], ['db'], ['b'], ['b', 'lp']] },
  { id: 'super', label: 'SUPER', say: 'Roll down, forward + kick (full meter)', steps: [['d'], ['df'], ['f'], ['f', 'lk']], needsMeter: true },
];
export const specialById = (id) => SPECIALS.find((s) => s.id === id);
const mirror = (dirs, face) => { const o = {}; for (const k in dirs) o[face < 0 && k === 'l' ? 'r' : face < 0 && k === 'r' ? 'l' : k] = 1; return o; };
// compiled frames: one pad per sim tick (absolute left/right already resolved for 'face')
export function macroFrames(id, face = 1) {
  const sp = specialById(id); if (!sp) return [];
  const out = [];
  for (const step of sp.steps) { const pad = {}; for (const t of step) { if (DIRS[t]) Object.assign(pad, mirror(DIRS[t], face)); else pad[t] = 1; }
    for (let i = 0; i < STEP_TICKS; i++) out.push({ ...pad }); }
  return out;
}
export const macroLength = (id) => macroFrames(id, 1).length;
// plays one frame per tick. While it runs its directions REPLACE the stick (a held stick would break the motion); buttons are added.
export class TouchMacro {
  constructor() { this.id = null; this.frames = []; this.i = 0; }
  get active() { return this.i < this.frames.length; }
  start(id, face) { this.id = id; this.frames = macroFrames(id, face); this.i = 0; return this.frames.length > 0; }
  cancel() { this.id = null; this.frames = []; this.i = 0; }
  // merge into a pad object in place (the keyboard-format pad of this tick); returns true if a frame was applied
  apply(pad) {
    if (!this.active) return false; const f = this.frames[this.i++];
    for (const k of ['u', 'd', 'l', 'r']) delete pad[k];
    for (const k in f) pad[k] = 1; if (!this.active) this.id = null; return true;
  }
}
// is the button usable right now? (only SUPER depends on state: it needs a full bag meter)
export const canUse = (id, meter) => { const s = specialById(id); return !!s && (!s.needsMeter || meter >= 100); };

// ---- touch layout geometry (pure, so a unit test can check every phone size; main.js applies it, e2e-touch.mjs checks the real DOM) ----
// The six buttons sit in ONE row at the very bottom, left of the face buttons (LP/HP/LK/HK/JUMP): below the fighters' feet, clear of the
// face buttons and of the floating-stick zone. Each is a 44px square tap target. A 640x360 arena has only 42 units under the feet line
// (GY = 318), so on short phones the canvas is scaled down a few percent (scaleCap) to leave a 44px strip below the fighters.
export const SP_SIZE = 44, SP_GAP = 4, SP_BOTTOM = 1, SP_CLEAR = 8, SP_FEET_CLEAR = 1, ARENA_H = 360, ARENA_GY = 318;
export const spRowWidth = (n = SPECIALS.length) => n * SP_SIZE + (n - 1) * SP_GAP;
// face-button cluster size (JUMP + LP/HP/LK/HK arc): same maths as layoutPad() in main.js, from the short side of the screen
const clamp = (lo, v, hi) => Math.max(lo, Math.min(hi, v));
export function clusterWidth(vw, vh) { const m = Math.min(vw, vh), J = clamp(72, 0.21 * m, 88), B = clamp(46, 0.13 * m, 58), R = Math.max(J / 2 + B / 2 + 12, (B + 8) / (2 * Math.sin((33 * Math.PI) / 360))); return J / 2 + R + B / 2; }
// biggest canvas scale that still leaves SP_SIZE + SP_BOTTOM + SP_FEET_CLEAR px under the fighters' feet (canvas is centred vertically)
export const scaleCap = (vh) => (vh / 2 - (SP_SIZE + SP_BOTTOM + SP_FEET_CLEAR)) / (ARENA_H / 2 - (ARENA_H - ARENA_GY));
// rects in screen px (x, y, w, h) for a landscape viewport; edge = right inset (safe area) already in px
export function touchLayout(vw, vh, edge = 0) {
  const s = Math.min(vw / 640, vh / ARENA_H, scaleCap(vh)), cw = 640 * s, ch = ARENA_H * s, cx = (vw - cw) / 2, cy = (vh - ch) / 2, cl = clusterWidth(vw, vh);
  const faceLeft = vw - edge - 14 - cl, rowW = spRowWidth(), rowRight = faceLeft - SP_CLEAR, rowLeft = rowRight - rowW, y = vh - SP_BOTTOM - SP_SIZE;
  return { scale: s, canvas: { x: cx, y: cy, w: cw, h: ch }, faceLeft, row: { x: rowLeft, y, w: rowW, h: SP_SIZE },
    fight: { x: cx, y: cy + (ARENA_GY - 120) * s, w: cw, h: 120 * s }, // fighters' band: head to feet
    zoneW: Math.max(96, Math.min(0.44 * vw, rowLeft - 6)) };
}


// Move List / Combo Trainer hints for touch: which one-tap button plays each special (slot names come from moves.js SPECIAL_ORDER)
export const SLOT_BUTTON = { proj: 'shot', rush: 'rush', rise: 'rise', low: 'slide', over: 'over', super: 'super' };
export const slotButton = (slot) => specialById(SLOT_BUTTON[slot]) || null;
// colour family of each button: punch specials blue, kick specials green, super pink (matches the buttons on screen)
export const BUTTON_TONE = { shot: '#3a7ac8', over: '#3a7ac8', rise: '#3a7ac8', rush: '#3ec46a', slide: '#3ec46a', super: '#ff5aa8' };
