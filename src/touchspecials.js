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
