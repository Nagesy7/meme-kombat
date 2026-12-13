// Phase 1 touch: one-tap special buttons play ordinary keyboard-format pads, so every fighter's special comes out from ONE tap,
// facing either way, from standing or walking, through the online wire format, with no sim / rules change.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { makeMatch, step, RULES } from '../src/logic.js';
import { SPECIALS, specialById, macroFrames, macroLength, TouchMacro, canUse, STEP_TICKS, SLOT_BUTTON, slotButton, BUTTON_TONE } from '../src/touchspecials.js';
import { moveList, drills, SPECIAL_ORDER } from '../src/moves.js';
import { encode, decode, BITS } from '../src/netcode.js';
import { ROSTER, BOSS } from '../src/roster.js';
const ALL = [...ROSTER, BOSS];
const SLOT = { shot: 'proj', rush: 'rush', rise: 'rise', slide: 'low', over: 'over', super: 'super' };
const fresh = (p1, flip = false) => { const m = makeMatch(p1, p1 === 'sealbert' ? 'boomer' : 'sealbert', { seed: 7, o2: { hp: 9999 } }); m.phase = 'fight'; m.banner = null;
  m.f[0].x = flip ? 400 : 200; m.f[1].x = flip ? 200 : 400; m.f[0].face = flip ? -1 : 1; m.f[1].face = flip ? 1 : -1; return m; };
const wire = (p) => decode(encode(p));
// play a macro on fighter 0 exactly like main.js: start with the current face, one frame per tick, then neutral
function play(m, id, { walkFirst = 0, held = {} } = {}) {
  const mac = new TouchMacro(); let seen = null, ticks = 0;
  for (let i = 0; i < walkFirst; i++) step(m, [wire(held), {}]);
  mac.start(id, m.f[0].face);
  for (let t = 0; t < 70; t++) { const pad = { ...held }; mac.apply(pad); step(m, [wire(pad), {}]); ticks++; m.events.length = 0; if (!seen && m.f[0].move && (m.f[0].move.special || m.f[0].st === 'attack') && m.f[0].move.name) seen = m.f[0].move.name; if (seen) break; }
  return seen;
}
test('every one-tap special comes out for every fighter, facing right or left', () => {
  assert.equal(RULES, 3, 'rules version untouched');
  for (const ch of ALL) for (const flip of [false, true]) for (const sp of SPECIALS) {
    const m = fresh(ch.id, flip); if (sp.needsMeter) m.f[0].meter = 100;
    assert.equal(play(m, sp.id), SLOT[sp.id], `${ch.id} ${flip ? 'facing left' : 'facing right'} ${sp.id}`); }
});
test('specials still come out when the stick was held forward / back before the tap (macro overrides the held stick)', () => {
  for (const ch of ALL) for (const held of [{ r: 1 }, { l: 1 }, { d: 1 }, { d: 1, r: 1 }, { d: 1, l: 1 }]) for (const sp of SPECIALS) {
    const m = fresh(ch.id); if (sp.needsMeter) m.f[0].meter = 100;
    assert.equal(play(m, sp.id, { walkFirst: 6, held }), SLOT[sp.id], `${ch.id} ${JSON.stringify(held)} ${sp.id}`); }
});
test('SUPER button without a full bag meter does nothing special; canUse reflects the meter', () => {
  assert.equal(canUse('super', 99), false); assert.equal(canUse('super', 100), true); assert.equal(canUse('shot', 0), true); assert.equal(canUse('nope', 100), false);
  const m = fresh('inu'); m.f[0].meter = 40; assert.notEqual(play(m, 'super'), 'super');
});
test('macro pads are ordinary: only the 8 netcode bits, one tap = a handful of ticks, light buttons only (never a throw)', () => {
  for (const sp of SPECIALS) for (const face of [1, -1]) { const fr = macroFrames(sp.id, face);
    assert.equal(fr.length, sp.steps.length * STEP_TICKS); assert.equal(macroLength(sp.id), fr.length); assert.ok(fr.length <= 12, 'a tap is at most 0.2 s');
    for (const p of fr) { assert.ok(Object.keys(p).every((k) => k in BITS && p[k] === 1)); assert.deepEqual(decode(encode(p)), p); assert.ok(!p.hp && !p.hk, 'light buttons only'); assert.ok(!(p.l && p.r) && !(p.u && p.d)); }
    const last = fr.at(-1); assert.ok(last.lp || last.lk, 'ends on the attack button'); }
  const a = macroFrames('shot', 1), b = macroFrames('shot', -1); assert.ok(a.some((p) => p.r) && !a.some((p) => p.l)); assert.ok(b.some((p) => p.l) && !b.some((p) => p.r), 'left-facing mirrors forward');
  assert.equal(specialById('rise').steps.length, 3, 'rise = down, release, down + P (the dd motion needs the release)');
});
test('TouchMacro: one frame per tick, replaces the stick while it runs, then hands the stick back', () => {
  const mac = new TouchMacro(); assert.equal(mac.active, false); assert.equal(mac.apply({ r: 1 }), false);
  assert.ok(mac.start('rise', 1)); const held = { r: 1, u: 1 }; const seen = [];
  while (mac.active) { const p = { ...held }; mac.apply(p); seen.push(p); }
  assert.equal(seen.length, macroLength('rise')); assert.ok(seen.every((p) => !p.u && !p.r), 'held stick replaced during the macro'); assert.equal(mac.active, false);
  const after = { r: 1 }; mac.apply(after); assert.deepEqual(after, { r: 1 }, 'stick is back after the macro');
  mac.start('shot', 1); mac.cancel(); assert.equal(mac.active, false);
});
test('identical results through online lockstep inputs: macro pads == the same keyboard motion, same state hash', async () => {
  const { stateHash } = await import('../src/netcode.js');
  const kb = [{ d: 1 }, { d: 1 }, { d: 1, r: 1 }, { d: 1, r: 1 }, { r: 1 }, { r: 1 }, { r: 1, lp: 1 }, { r: 1, lp: 1 }];
  const a = fresh('inu'), b = fresh('inu'); const mac = new TouchMacro(); mac.start('shot', 1);
  for (let t = 0; t < 40; t++) { const pa = {}; mac.apply(pa); step(a, [wire(pa), {}]); step(b, [wire(kb[t] || {}), {}]); a.events.length = 0; b.events.length = 0; assert.equal(stateHash(a), stateHash(b), 'tick ' + t); }
});
test('wiring: touch special buttons exist in the page and only the touch layer feeds them (no sim imports)', () => {
  const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  for (const sp of SPECIALS) assert.ok(html.includes(`data-sp="${sp.id}"`), sp.id);
  const src = fs.readFileSync(new URL('../src/touchspecials.js', import.meta.url), 'utf8'); assert.ok(!/from '\.\/logic/.test(src), 'pure module, no sim import');
});

test('Move List and Combo Trainer: every special row / drill step maps to its matching one-tap button (touch hint); keyboard rows stay as they are', () => {
  assert.deepEqual(Object.values(SLOT_BUTTON).sort(), SPECIALS.map((x) => x.id).sort(), 'six slots <-> six buttons');
  for (const sp of SPECIAL_ORDER) assert.ok(slotButton(sp.slot), 'button for slot ' + sp.slot);
  assert.deepEqual(SPECIAL_ORDER.map((sp) => slotButton(sp.slot).label).sort(), ['OVER', 'RISE', 'RUSH', 'SHOT', 'SLIDE', 'SUPER']);
  for (const id of SPECIALS.map((x) => x.id)) assert.ok(BUTTON_TONE[id], 'tone ' + id);
  for (const ch of ALL) {
    const rows = moveList(ch), sp = rows.filter((r) => r.group === 'SPECIALS' || r.group === 'SUPER');
    assert.equal(sp.length, 6, ch.id + ' lists 5 specials + super'); for (const r of sp) assert.ok(slotButton(r.slot), ch.id + ' ' + r.slot);
    for (const r of rows.filter((x) => x.group !== 'SPECIALS' && x.group !== 'SUPER')) assert.equal(slotButton(r.slot), null, 'strings / cancels / basics get no button chip');
    // the motion shown in the row is the motion the button plays: same slot, same P/K family
    for (const r of sp) { const s = slotButton(r.slot), last = macroFrames(s.id, 1).at(-1); assert.ok(r.input.at(-1) === 'P' || r.input.at(-1) === 'K', 'row ends on P or K'); assert.equal(r.input.at(-1) === 'P' ? !!last.lp : !!last.lk, true, ch.id + ' ' + r.slot + ' button press matches the row'); }
    for (const d of drills(ch)) for (const st of d.steps) { const b = slotButton(st.move); if (st.motion || st.move === 'super') assert.ok(b, ch.id + ' ' + d.id + ' special step has a button'); else assert.equal(b, null, 'plain normal step has none'); }
  }
  const src = fs.readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
  assert.ok(/TOUCH\(\) && G\.tsp \? slotButton\(r\.slot\)/.test(src), 'move list chip only on touch with the buttons on');
  assert.ok(/TOUCH\(\) && G\.tsp && cs[^;]*slotButton\(cs\.move\)/.test(src), 'trainer hint only on touch with the buttons on');
});
