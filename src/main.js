import { ROSTER, BOSS, byId, STAGES } from './roster.js';
import { makeMatch, step, cpuInput, W, ROUND_FRAMES } from './logic.js';
import { sprite, poseFor, SKINS } from './sprites.js';
import { stageCanvas, stageFx } from './stages.js';
import { PadManager, PadPlayer, readGamepad, loadMap, saveMap, resetMap, remap, normMap, label as padLabel, ACTIONS as PAD_ACTIONS, ACTION_NAME, ACTION_SHORT, FAMILY_NAME, REMAPPABLE, btnWord } from './gamepad.js';
import { COPY as SHOP_COPY, SHOP_URL, DEVS_URL, trackPaid, shouldNudge, markNudge, openLink } from './shoplinks.js';
import { unlock, sfx, music, setMuted, isMuted, ambience, cheer, setHype, cycleVolume, setVolume, getVolume, VOLUME_STEPS, audioStarted } from './audio.js';
import { createAmbient, ambientEvent, ambientTick, drawAmbientBack, drawAmbientCrowd, drawAmbientFront, fxMonitor, fxLevel, FX_PREFS } from './ambient.js';
import { sydneyDate, dailyFor, forToday, dailyEvent, dailyMatchEnd, badgeTier, DAILY_KEY } from './daily.js';
import { feedRows, fetchClips, EMPTY_TEXT } from './feed.js';
import * as K from './kibble.js';
import { Lockstep, stateHash, resultReport, encode, decode } from './netcode.js';
import { InputRecorder, onlineSkins, clipMatch, clipPads, clipRules } from './replay.js';
import { moveList, drills, kitFor } from './moves.js';
import { DrillDriver, ComboTracker } from './trainer.js';
import { OnlineSession, DISCONNECT_MS } from './online.js';
import { stickDir, clampKnob, mergePad, PointerRoles, PAD_KEYS } from './touchinput.js';
import { TouchMacro, canUse, scaleCap, SP_CLEAR, slotButton, BUTTON_TONE } from './touchspecials.js';
const QS = new URLSearchParams(location.search), API = QS.get('kibble') || 'https://kibble-pay.vercel.app';

const cv = document.getElementById('game'), ctx = cv.getContext('2d'); ctx.imageSmoothingEnabled = false;
const TOUCH = () => document.body.classList.contains('touch') && innerWidth > innerHeight;
const H = 360, GY = 318, FONT = '"Press Start 2P", monospace', SMALL = 'Silkscreen, monospace';
const G = { scr: 'title', t: 0, mode: 'arcade', sel: [0, 1], skinIdx: [0, 0], ready: [false, false], match: null, ladder: [], li: 0, fx: [], shake: 0, menuI: 0, msg: '', owned: ['base'], holder: false, cpuLevel: 0.5, rankOpp: null, lastRank: null, shopI: 0, onI: 0, paused: false };
window.__mb = G;
// ---- ambient life / effects level / daily challenge / activity feed (all outside the sim) ----
const FXQ = QS.get('fx'), RMQ = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null, FXM = fxMonitor();
const lsGet = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } }, lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };
G.fxPref = FX_PREFS.includes(lsGet('mb.fx', 'auto')) ? lsGet('mb.fx', 'auto') : 'auto';
const FX = () => fxLevel(G.fxPref, { reducedMotion: !!RMQ?.matches, autoLow: FXM.autoLow, forced: FXQ });
G.menuAmb = null; G.amb = null; G.toast = null;
function toast(t, dur = 180, pad = null) { G.toast = { text: t, t: dur, pad }; }
function dailyNow() { const key = sydneyDate(); const ch = dailyFor(key); G.daily = forToday(G.daily || lsGet(DAILY_KEY, null), key); return ch; }
function dailySave() { lsSet(DAILY_KEY, G.daily); }
G.feed = { rows: [], state: 'idle', at: 0, err: '' };
function refreshFeed(force = false) { const F = G.feed; if (F.state === 'loading' || (!force && Date.now() - F.at < 60000 && F.state !== 'idle')) return; F.state = 'loading';
  fetchClips(API).then((clips) => { F.clips = clips; F.rows = feedRows(clips, Date.now()); F.state = 'ok'; F.err = ''; }).catch((e) => { F.state = 'error'; F.err = String(e.message || e); }).finally(() => { F.at = Date.now(); }); }

// ---------------- input ----------------
const pads = [{}, {}], prevPads = [{}, {}], touchPad = {}, tmacro = new TouchMacro();
const KEY1 = { KeyW: 'u', KeyS: 'd', KeyA: 'l', KeyD: 'r', KeyF: 'lp', KeyG: 'hp', KeyV: 'lk', KeyB: 'hk' };
const KEY2 = { ArrowUp: 'u', ArrowDown: 'd', ArrowLeft: 'l', ArrowRight: 'r', KeyK: 'lp', KeyL: 'hp', Comma: 'lk', Period: 'hk' };
const held = new Set(), tapped = new Set(), touchTap = {};
addEventListener('keydown', (e) => { unlock(); if (KEY1[e.code] || KEY2[e.code] || e.code === 'Space') e.preventDefault(); if (e.repeat) return; held.add(e.code); tapped.add(e.code);
  if (e.code === 'Enter' || e.code === 'Space') menuKey('ok'); if (e.code === 'Escape' || e.code === 'Backspace') menuKey('back'); if (e.code === 'KeyM') { setMuted(!isMuted()); syncMuteBtn(); } if (e.code === 'Minus' || e.code === 'Equal') { const i = VOLUME_STEPS.indexOf(getVolume()); setVolume(VOLUME_STEPS[Math.max(0, Math.min(VOLUME_STEPS.length - 1, (i < 0 ? 0 : i) + (e.code === 'Minus' ? 1 : -1)))]); toast(`VOLUME ${Math.round(getVolume() * 100)}%`, 60); } if (e.code === 'KeyP' && G.scr === 'fight' && G.mode !== 'online') G.paused = !G.paused; hotKey(e.code); });
function hotKey(c) { // move list / trainer shortcuts (letters no fighter uses)
  if (c === 'KeyI') { if (G.scr === 'select') openMoveList(ROSTER[G.sel[0]].id, 'select'); else if (G.scr === 'fight' && G.mode !== 'online' && G.mode !== 'replay') { G.paused = true; openMoveList(G.p1, 'pause'); } }
  if (G.scr === 'movelist' && c === 'KeyT' && mlCanTrain()) startTrainer(ROSTER[ML.i].id);
  if (G.scr === 'fight' && G.mode === 'trainer' && !G.paused) { if (c === 'KeyQ') trainerPick(-1); if (c === 'KeyE') trainerPick(1); if (c === 'KeyR') trainerReset(); if (c === 'KeyT') trainerReset(true); const n = +c.replace('Digit', ''); if (n >= 1 && n <= G.tr.list.length) trainerPick(n - 1 - G.tr.i); } }
addEventListener('keyup', (e) => held.delete(e.code));
addEventListener('blur', () => held.clear());
function readPads() {
  const two = G.scr === 'fight' ? G.mode === 'versus' : G.scr === 'select' && G.mode === 'versus';
  for (let i = 0; i < 2; i++) { prevPads[i] = pads[i]; pads[i] = {}; }
  for (const c of new Set([...held, ...tapped])) { if (KEY1[c]) pads[0][KEY1[c]] = 1; if (KEY2[c]) pads[two ? 1 : 0][KEY2[c]] = 1; }
  for (const k in touchPad) if (touchPad[k] || touchTap[k]) pads[0][k] = 1;
  if (G.scr !== 'fight' || G.paused || !G.match) tmacro.cancel(); else tmacro.apply(pads[0]); // one-tap specials: this tick's macro frame (touch only, keyboard-format bits)
  pollGamepads(two);
  tapped.clear(); for (const k in touchTap) touchTap[k] = 0;
  touch.classList.toggle('title', G.scr === 'title'); touch.classList.toggle('sp', G.tsp && G.mode !== 'replay'); touch.classList.toggle('fight', G.scr === 'fight'); touch.classList.toggle('hide', G.scr === 'movelist'); // move list: full-screen reading, canvas buttons only
  // the wide floating-stick zone only exists in fights (menus keep canvas taps)
}
const edge = (i, k) => pads[i][k] && !prevPads[i][k];

// ---------------- gamepads (Bluetooth / USB, W3C standard mapping) ----------------
// Polled once per sim frame inside readPads(): pads only add the same {u,d,l,r,lp,hp,lk,hk} bits keyboard and touch use,
// so local, CPU, online lockstep and replays see identical input (no sim state, no encoding change, no rules bump).
const PM = new PadManager(), PP = [new PadPlayer(), new PadPlayer()], padMaps = {};
G.padActive = false; G.vibe = lsGet('mb.vibe', true) !== false; G.tsp = lsGet('mb.tsp', true) !== false; G.padsI = 0; G.remap = null; G.padsFam = 'ps'; G.pauseI = 0;
const padMap = (fam) => (padMaps[fam] ||= loadMap(LS(), fam));
function LS() { try { return localStorage; } catch { return null; } }
function markPad(on) { if (G.padActive === on) return; G.padActive = on; document.body.classList.toggle('padactive', on); }
addEventListener('pointerdown', (e) => { if (e.pointerType === 'touch') markPad(false); }, { capture: true, passive: true });
addEventListener('keydown', () => markPad(false), { capture: true });
const LP_SCREENS = ['menu', 'online', 'shop', 'ladder', 'onlineres', 'gameover', 'ending', 'rankres', 'title', 'select', 'versus'];
function pollGamepads(two) {
  for (const e of PM.poll()) padEvent(e);
  if (!PM.count()) return;
  const inFight = G.scr === 'fight' && !G.paused && G.mode !== 'replay';
  for (let s = 0; s < 2; s++) {
    const gp = PM.pad(s); if (!gp) continue; const fam = PM.family(s), raw = readGamepad(gp, padMap(fam)), P = PP[s], pi = two ? s : 0;
    if (raw.any) { if (!G.padActive) markPad(true); G.lastPadSlot = s; }
    const prevBtn = P.prev.btn, pe = (i) => raw.btn[i] && !prevBtn[i];
    if (G.remap) { const e = P.uiEdges(raw); if (e[9]) { G.remap = null; toast('REMAP CANCELLED', 90); continue; } const b = REMAPPABLE.find((i) => e[i]); if (b != null && G.t > G.remap.t0 + 2) {
        const R = G.remap; G.remap = null; padMaps[R.fam] = saveMap(LS(), R.fam, remap(padMap(R.fam), R.a, b)); sfx('confirm'); toast(`${ACTION_SHORT[R.a]} = ${btnWord(R.fam, b)} (SAVED FOR ${R.fam === 'ps' ? 'PS' : R.fam === 'xbox' ? 'XBOX' : 'GENERIC'} PADS)`, 120); } continue; }
    if (inFight) {
      if (pe(9) && G.mode !== 'online') { P.uiEdges(raw); G.paused = true; G.pauseI = 0; continue; } // OPTIONS / MENU pauses
      if (pe(8) && G.mode === 'trainer') trainerReset();
      const side = G.mode === 'online' ? (G.net?.s?.side ?? 0) : pi, face = G.match?.f?.[side]?.face ?? (side ? -1 : 1);
      const bits = P.fightBits(raw, face); for (const k in bits) pads[pi][k] = 1; continue;
    }
    const e = P.uiEdges(raw); for (const k of ['u', 'd', 'l', 'r']) if (raw.dirs[k]) pads[pi][k] = 1;
    padUi(e, pi);
  }
}
function padUi(e, pi) {
  const scr = G.scr;
  if (scr === 'fight') { if (G.paused) { if (e[9] || e[1]) { G.paused = false; return; } if (e[0]) pauseAct(); } return; }
  if (scr === 'pads') { if (e[0]) menuKey('ok'); if (e[1]) menuKey('back'); return; }
  if (e[0]) { if (LP_SCREENS.includes(scr)) pads[pi].lp = 1; else menuKey('ok'); }
  if (e[1]) { if (scr === 'select' || scr === 'movelist') pads[pi].lk = 1; else if (pi === 0) menuKey('back'); }
  if (e[3]) { if (scr === 'movelist') hotKey('KeyT'); else pads[pi].hk = 1; }
  if (e[2] && pi === 0 && scr === 'select') hotKey('KeyI');
  if (scr === 'movelist') { if (e[4]) mlNav(-1); if (e[5]) mlNav(1); }
  if (e[9] && scr === 'title') menuKey('ok');
}
function padEvent(e) {
  const fam = e.family, who = e.slot >= 0 ? `P${e.slot + 1}` : 'EXTRA';
  if (e.type === 'connect') { if (e.slot >= 0) PP[e.slot].reset(); markPad(true); G.padsFam = fam;
    toast(`${FAMILY_NAME[fam].toUpperCase()} CONNECTED · ${who}${e.slot === 1 ? ' (VERSUS 2P)' : ''}`, 300, { fam, map: padMap(fam) }); sfx('select'); return; }
  if (e.slot >= 0) PP[e.slot].reset();
  const pause = G.scr === 'fight' && !G.paused && G.mode !== 'online' && G.mode !== 'replay' && e.slot >= 0;
  if (pause) { G.paused = true; G.pauseI = 0; }
  toast(`CONTROLLER ${who} DISCONNECTED${pause ? ' · PAUSED' : ''}`, 200); if (!PM.count()) markPad(false);
}
function padRumble(ev) {
  if (!G.vibe || G.mode === 'replay' || !PM.count()) return;
  const big = ev.type === 'ko' || ev.heavy, dur = ev.type === 'ko' ? 220 : ev.type === 'block' ? 40 : big ? 110 : 60;
  for (let s = 0; s < 2; s++) { const gp = PM.pad(s), va = gp?.vibrationActuator; if (!va?.playEffect) continue;
    try { va.playEffect(va.type || 'dual-rumble', { startDelay: 0, duration: dur, weakMagnitude: big ? 0.6 : 0.35, strongMagnitude: big ? 0.8 : ev.type === 'block' ? 0.1 : 0.3 })?.catch?.(() => {}); } catch {} }
}
// pause menu (keyboard W/S + Enter, pad D-pad + cross/A, or taps)
function pauseItems() { const L = [['RESUME', () => (G.paused = false)], ['MOVE LIST', () => openMoveList(G.p1, 'pause')]];
  if (G.mode === 'trainer') L.push(['NEXT DRILL', () => { trainerPick(1); G.paused = false; }], ['SHOW ME', () => { trainerReset(true); G.paused = false; }], ['RESET', () => { trainerReset(); G.paused = false; }]);
  L.push(['QUIT', () => { G.paused = false; go('menu'); }]); return L; }
function pauseAct() { const L = pauseItems(); sfx('confirm'); L[Math.min(G.pauseI, L.length - 1)][1](); }
function pauseNav() { const n = pauseItems().length; if (edge(0, 'u')) { G.pauseI = (G.pauseI + n - 1) % n; sfx('select'); } if (edge(0, 'd')) { G.pauseI = (G.pauseI + 1) % n; sfx('select'); } if (edge(0, 'lp')) pauseAct(); }
// glyphs: original drawings (plain shapes / letters), no logos
function drawGlyph(fam, b, x, y, r = 6) {
  const face = b <= 3, lab = padLabel(fam, b);
  ctx.save(); ctx.fillStyle = '#0c0a1c'; ctx.strokeStyle = '#fff6e0'; ctx.lineWidth = 1;
  if (face) { ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill(); ctx.stroke();
    if (fam === 'ps') { const q = r * 0.5; ctx.lineWidth = 1.5; ctx.beginPath();
      if (b === 0) { ctx.moveTo(x - q, y - q); ctx.lineTo(x + q, y + q); ctx.moveTo(x + q, y - q); ctx.lineTo(x - q, y + q); }
      else if (b === 1) ctx.arc(x, y, q, 0, 7); else if (b === 2) ctx.rect(x - q, y - q, 2 * q, 2 * q);
      else { ctx.moveTo(x, y - q * 1.1); ctx.lineTo(x + q, y + q * 0.8); ctx.lineTo(x - q, y + q * 0.8); ctx.closePath(); } ctx.stroke(); }
    else text(lab, x + 0.5, y + 0.5, Math.round(r * 1.3), '#fff6e0', 'center', SMALL, null); }
  else { ctx.font = `${Math.round(r * 1.1)}px ${SMALL}`; const w = Math.max(r * 2, ctx.measureText(lab).width + r); ctx.beginPath(); ctx.roundRect?.(x - w / 2, y - r * 0.85, w, r * 1.7, r * 0.6) ?? ctx.rect(x - w / 2, y - r * 0.85, w, r * 1.7); ctx.fill(); ctx.stroke();
    text(lab, x, y + 0.5, Math.round(r * 1.1), '#fff6e0', 'center', SMALL, null); }
  ctx.restore(); ctx.font = `8px ${SMALL}`; ctx.measureText(lab); return x;
}
// controller focus: pulsing outline + confirm glyph on the focused item (only while a pad is in use)
function padFocus(r) { const f = curFam() || 'generic'; ctx.strokeStyle = `rgba(122,211,240,${0.55 + 0.45 * Math.sin(G.t / 8)})`; ctx.lineWidth = 2; ctx.strokeRect(r.x - 2, r.y - 2, r.w + 4, r.h + 4); ctx.lineWidth = 1; drawGlyph(f, 0, r.x + r.w - 13, r.y + r.h / 2, 7); }
// row of [button, label] hints; returns end x
function glyphRow(fam, pairs, x, y, r = 6, size = 7, col = '#fff6e0') {
  for (const [b, t] of pairs) { ctx.font = `${Math.round(r * 1.1)}px ${SMALL}`; const gw = b <= 3 ? r * 2 : Math.max(r * 2, ctx.measureText(padLabel(fam, b)).width + r);
    drawGlyph(fam, b, x + gw / 2, y, r); x += gw + 3; ctx.font = `${size}px ${SMALL}`; text(t, x, y, size, col, 'left', SMALL, null); x += ctx.measureText(t).width + 9; }
  return x;
}
const mapPairs = (fam, keys = PAD_ACTIONS) => { const m = padMap(fam); return keys.map((a) => [m[a], ACTION_SHORT[a]]); };
const curFam = () => PM.family(G.lastPadSlot ?? 0) || PM.family(0) || PM.family(1) || null;

// touch controls
const touch = document.getElementById('touch');
if (matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window) document.body.classList.add('touch');
// Touch: compact floating stick (left thumb) + big JUMP with attacks around it (right thumb). Every pointer is tracked by
// its own pointerId (true multi-touch: stick + jump = diagonal jump; releasing one never cancels the other). The result
// is merged into the SAME pad keys/format as the keyboard (touchinput.mergePad), so CPU, local and online lockstep match.
// Guest pill (kibble-pay inu-profile.js) vs the bottom hint text: on phones its auto-placement could land on canvas hints
// (title / results / trainer lines are drawn in the canvas, invisible to it) or on top of the "KIBBLE live · Terms" footer.
// While the pill is the small guest icon, dock it in the bottom-left corner and start the footer just right of it, so
// neither covers the other or the bottom-centre hints. An expanded (wallet) pill keeps its own free-space placement,
// with the footer listed as something to avoid (index.html InuProfileConfig.avoid).
function fitPill() {
  const b = document.getElementById('inu-profile-badge'), l = document.getElementById('inu-legal'), C = window.InuProfileConfig || {};
  if (!b) return;
  const dock = b.dataset.min === '1' && innerWidth > innerHeight && innerHeight < 500;
  if (dock) { C.position = 'bottom-left'; const st = b.style; st.transform = ''; st.right = st.top = 'auto'; st.left = 'calc(env(safe-area-inset-left, 0px) + 4px)'; st.bottom = '2px';
    if (l) { const r = b.getBoundingClientRect(); l.style.left = Math.round(r.right + 4) + 'px'; l.style.bottom = Math.round(2 + Math.max(0, (r.height - l.getBoundingClientRect().height) / 2)) + 'px'; } }
  else { if (C.position) { delete C.position; b.style.left = b.style.bottom = ''; } if (l) { l.style.left = '4px'; l.style.bottom = '2px'; } }
}
setInterval(fitPill, 400);
// Fight HUD vs the wallet pill + home button (kibble-pay #inu-wallet, top right): on a landscape phone they covered the P2 portrait and name.
// Hide them while a fight is on screen; they come back on every other screen, so the wallet stays reachable from the menu.
setInterval(() => { const on = G.scr === 'fight'; if (document.body.classList.contains('fight-hud') !== on) document.body.classList.toggle('fight-hud', on);
  const l = document.getElementById('inu-legal'), sp = document.getElementById('sp'); if (l) { const hide = !!sp && on && TOUCH() && G.tsp && l.getBoundingClientRect().right > sp.getBoundingClientRect().left - 4; if (hide !== (l.style.visibility === 'hidden')) l.style.visibility = hide ? 'hidden' : ''; } }, 150); // legal footer steps aside only where it would sit under the special row addEventListener('resize', () => setTimeout(fitPill, 200));
const zone = document.getElementById('stickzone'), stick = document.getElementById('stick'), knob = document.getElementById('knob');
const roles = new PointerRoles(); let stk = null, stickDirs = { u: 0, d: 0, l: 0, r: 0 };
function syncTouch() {
  const p = mergePad(stickDirs, roles.held('jump'), { lp: roles.held('lp'), hp: roles.held('hp'), lk: roles.held('lk'), hk: roles.held('hk') });
  for (const k of PAD_KEYS) { const v = p[k] ? 1 : 0; if (v && !touchPad[k]) touchTap[k] = 1; touchPad[k] = v; }
  stick.dataset.dir = (stickDirs.u ? 'u' : '') + (stickDirs.d ? 'd' : '') + (stickDirs.l ? 'l' : '') + (stickDirs.r ? 'r' : '');
  for (const b of document.querySelectorAll('#btns button')) b.classList.toggle('on', roles.held(b.dataset.k));
}
function stickMove(e) { const c = clampKnob(stk.ox, stk.oy, e.clientX, e.clientY, stk.R * 0.62); stk.ox = c.ox; stk.oy = c.oy;
  knob.style.setProperty('--kx', c.kx + 'px'); knob.style.setProperty('--ky', c.ky + 'px'); stickDirs = stickDir(c.kx, c.ky, stk.R * 0.62); syncTouch(); }
function stickEnd() { stk = null; stickDirs = { u: 0, d: 0, l: 0, r: 0 }; stick.classList.remove('on'); stick.style.left = stick.style.top = stick.style.bottom = ''; knob.style.setProperty('--kx', '0px'); knob.style.setProperty('--ky', '0px'); syncTouch(); }
zone.addEventListener('pointerdown', (e) => { e.preventDefault(); if (stk) return; unlock();
  const r = stick.getBoundingClientRect(), R = r.width / 2; let ox = r.left + R, oy = r.top + R;
  if (Math.hypot(e.clientX - ox, e.clientY - oy) > R) { // floating: the base jumps under the thumb (kept inside the zone)
    const z = zone.getBoundingClientRect(); ox = Math.max(z.left + R, Math.min(z.right - R, e.clientX)); oy = Math.max(z.top + R, Math.min(z.bottom - R, e.clientY));
    stick.style.left = ox - R - z.left + 'px'; stick.style.top = oy - R - z.top + 'px'; stick.style.bottom = 'auto'; }
  stk = { id: e.pointerId, ox, oy, R }; roles.claim(e.pointerId, 'stick'); try { zone.setPointerCapture(e.pointerId); } catch {} stick.classList.add('on'); stickMove(e); });
for (const b of document.querySelectorAll('#btns button')) { const k = b.dataset.k;
  b.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); unlock(); roles.claim(e.pointerId, k); try { b.setPointerCapture(e.pointerId); } catch {} syncTouch(); if (k === 'lk' && G.scr !== 'fight' && G.scr !== 'select') menuKey('back'); }); }
// One-tap specials (touch): a tap plays the stick motion + light button through the normal pad (src/touchspecials.js). The facing is read
// when the tap lands, so the motion is mirrored correctly on either side; SUPER only fires with a full bag meter.
const spBtns = [...document.querySelectorAll('#sp button')], spSuper = document.getElementById('spSuper');
const mySide = () => (G.mode === 'online' ? (G.net?.s?.side ?? 0) : 0), myFighter = () => G.match?.f?.[mySide()];
for (const b of spBtns) b.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); unlock(); const f = myFighter(), id = b.dataset.sp;
  if (G.scr !== 'fight' || G.paused || !f || G.mode === 'replay') return;
  if (!canUse(id, f.meter)) { toast('SUPER NEEDS A FULL BAG METER', 60); return; }
  tmacro.start(id, f.face); if (G.vibe && navigator.vibrate) try { navigator.vibrate(8); } catch {} });
function syncSpUi() { const f = G.scr === 'fight' ? myFighter() : null, full = !!f && f.meter >= 100;
  if (spSuper.classList.contains('ready') !== full) { spSuper.classList.toggle('ready', full); spSuper.classList.toggle('wait', !full); }
  for (const b of spBtns) { const on = tmacro.active && tmacro.id === b.dataset.sp; if (b.classList.contains('on') !== on) b.classList.toggle('on', on); } }
// moves/ends are matched by pointerId on window, so a finger sliding off its control keeps (stick) or ends (button) only itself
addEventListener('pointermove', (e) => { if (stk && e.pointerId === stk.id) stickMove(e); });
for (const ev of ['pointerup', 'pointercancel']) addEventListener(ev, (e) => { const r = roles.release(e.pointerId); if (r === 'stick' && stk?.id === e.pointerId) stickEnd(); else if (r) syncTouch(); });
for (const ev of ['blur', 'visibilitychange']) addEventListener(ev, () => { if (ev === 'visibilitychange' && !document.hidden) return; roles.clear(); stickEnd(); });
window.__mbPad = () => ({ ...pads[0] });
// right thumb: attacks on an arc around JUMP (left of it -> above it), so each is one short roll of the thumb away
const ARC = { lp: 0, hp: 33, lk: 66, hk: 99 }, STEP = 33;
function layoutPad() { const box = document.getElementById('btns'), J = document.getElementById('jump').offsetWidth, B = box.querySelector('[data-k=lp]').offsetWidth, R = Math.max(J / 2 + B / 2 + 12, (B + 8) / (2 * Math.sin((STEP * Math.PI) / 360))); // never overlapping, >= 8px gaps
  for (const [k, deg] of Object.entries(ARC)) { const a = (deg * Math.PI) / 180, el = box.querySelector(`[data-k=${k}]`); el.style.right = J / 2 + R * Math.cos(a) - B / 2 + 'px'; el.style.bottom = J / 2 + R * Math.sin(a) - B / 2 + 'px'; }
  box.style.width = J / 2 + R + B / 2 + 'px'; box.style.height = J / 2 + R + B / 2 + 'px';
  const spEl = document.getElementById('sp'); spEl.style.setProperty('--spr', 'calc(env(safe-area-inset-right) + ' + (14 + (J / 2 + R + B / 2) + SP_CLEAR) + 'px)');
  const rr = spEl.getBoundingClientRect(); zone.style.width = rr.width ? Math.max(96, Math.min(innerWidth * 0.44, rr.left - 6)) + 'px' : ''; } // the floating-stick zone ends before the special row
layoutPad(); addEventListener('resize', layoutPad); document.fonts?.ready.then(layoutPad);
// Controls fade (28% opacity) while a fighter stands behind them (e.g. an opponent at the right wall), so they never hide
// the action. Visual only: hit areas, sizes and positions don't change, so every control stays where the thumb expects it.
const CTRLS = [stick, ...document.querySelectorAll('#btns button, #sp button')];
function dimControls() { const on = G.scr === 'fight' && TOUCH() && G.match, r = on ? cv.getBoundingClientRect() : null, s = on ? r.width / W : 0;
  const boxes = on ? G.match.f.map((f) => ({ x0: r.left + (f.x - 30) * s, x1: r.left + (f.x + 30) * s, y1: r.top + (GY - f.y) * s, y0: r.top + (GY - f.y - 116) * s })) : [];
  for (const el of CTRLS) { const b = el.getBoundingClientRect(), hit = boxes.some((f) => b.left < f.x1 && b.right > f.x0 && b.top < f.y1 && b.bottom > f.y0); if (el.classList.contains('under') !== hit) el.classList.toggle('under', hit); } }
document.getElementById('pauseBtn').addEventListener('click', () => { unlock(); if (G.scr === 'fight') G.paused = !G.paused; else menuKey('back'); });
const muteBtn = document.getElementById('muteBtn'), syncMuteBtn = () => { muteBtn.textContent = isMuted() ? '🔇' : '🔊'; muteBtn.setAttribute('aria-pressed', String(isMuted())); };
muteBtn.addEventListener('click', () => { unlock(); setMuted(!isMuted()); syncMuteBtn(); }); syncMuteBtn(); // saved setting (mb.audio)
for (const ev of ['gesturestart', 'dblclick', 'contextmenu', 'selectstart']) document.addEventListener(ev, (e) => e.preventDefault());
document.addEventListener('touchmove', (e) => e.preventDefault(), { passive: false });

// clickable regions on canvas
let regions = [];
const btn = (x, y, w, h, fn, hover) => regions.push({ x, y, w, h, fn, hover });
cv.addEventListener('pointerdown', (e) => { unlock(); const r = cv.getBoundingClientRect(), x = (e.clientX - r.left) * (W / r.width), y = (e.clientY - r.top) * (H / r.height);
  for (const g of [...regions].reverse()) if (x >= g.x && x <= g.x + g.w && y >= g.y && y <= g.y + g.h) { sfx('select'); g.fn(); return; } if (G.scr === 'title') go('menu'); });

// ---------------- screens ----------------
const MENU = [['ARCADE', () => { G.mode = 'arcade'; go('select'); }], ['VERSUS 2P', () => { G.mode = 'versus'; go('select'); }], ['ONLINE 1V1', () => go('online')], ['PRACTICE LADDER (CPU)', () => { G.mode = 'ranked'; go('select'); }], ['SKIN SHOP + WALLET', () => go('shop')], ['HOW TO PLAY', () => go('help')], ['COMBO TRAINER', () => { G.mode = 'trainer'; go('select'); }], ['CONTROLLER + SETTINGS', () => go('pads')]];
function go(s) { const from = G.scr; G.nudge = null; if (shouldNudge({ from, to: s, mode: G.mode, ss: SS() })) { G.nudge = { i: 1 }; markNudge(SS()); } /* focus starts on Not now, so mashing through results never opens the shop */
  G.scr = s; G.t = 0; regions = []; G.ready = [false, false]; if (s !== 'lobby' && s !== 'versus' && s !== 'fight' && s !== 'onlineres' && G.net?.s && !G.net.s.closed) { G.net.s.leave(); G.net = null; }
  if (s === 'menu' || s === 'online' || s === 'title' || s === 'select' || s === 'shop' || s === 'help' || s === 'pads') music('menu'); if (s === 'pads') { G.padsI = 0; G.remap = null; G.padsFam = curFam() || G.padsFam || 'ps'; } if (s === 'select') refreshOwned();
  if (s === 'fight') { G.amb = null; ambience(G.match?.stage); } else if (s !== 'versus') ambience(null); if (s === 'menu') { dailyNow(); refreshFeed(); } }
async function refreshOwned() { const inv = K.wallet.address ? await K.wallet.inventory() : []; G.holder = await K.isHolder(); G.owned = ['base', ...(G.holder ? ['alt'] : []), ...inv.filter((x) => SKINS[x])]; G.bal = K.wallet.address ? (await K.wallet.balance()).ui : null; }
function menuKey(k) {
  if (G.scr === 'title') { sfx('confirm'); return go('menu'); }
  if (G.nudge) { nudgeKey(k); return; }
  if (G.scr === 'menu') { const n = MENU.length + 2; if (k === 'up') G.menuI = (G.menuI + n - 1) % n; if (k === 'down') G.menuI = (G.menuI + 1) % n; if ((k === 'left' || k === 'right') && G.menuI >= MENU.length) G.menuI = G.menuI === MENU.length ? MENU.length + 1 : MENU.length;
    if (k === 'ok') { sfx('confirm'); if (G.menuI === MENU.length) shopLink('shop', 'menu'); else if (G.menuI === MENU.length + 1) shopLink('for-devs', 'menu'); else MENU[G.menuI][1](); } if (k === 'back') go('title'); if (k === 'up' || k === 'down' || k === 'left' || k === 'right') sfx('select'); return; }
  if (G.scr === 'online') { const n = ONLINE.length; if (k === 'up') G.onI = (G.onI + n - 1) % n; if (k === 'down') G.onI = (G.onI + 1) % n; if (k === 'ok') { sfx('confirm'); ONLINE[G.onI][1](); } if (k === 'back') go('menu'); return; }
  if (G.scr === 'lobby') { if (k === 'back') go('online'); return; }
  if (G.scr === 'onlineres') { if (k === 'ok' || k === 'back') { sfx('confirm'); go('online'); } return; }
  if (G.scr === 'movelist') { if (k === 'back' || k === 'ok') closeMoveList(); return; }
  if (G.scr === 'select') { if (k === 'back') { if (G.ready[0]) G.ready[0] = false; else go('menu'); } return; }
  if (G.scr === 'fight') { if (G.mode === 'online') return; if (k === 'ok' && G.paused) { pauseAct(); return; } if (k === 'back') { if (G.paused) { G.paused = false; go('menu'); } else G.paused = true; } return; }
  if (G.scr === 'gameover' || G.scr === 'rankres' || G.scr === 'ending') { if (k === 'ok') { sfx('confirm'); go(G.scr === 'rankres' ? 'select' : 'menu'); } return; }
  if (G.scr === 'ladder') { if (k === 'ok') startFight(); return; }
  if (G.scr === 'shop') { if (k === 'up') G.shopI = Math.max(0, G.shopI - 1); if (k === 'down') G.shopI = Math.min(K.SHOP.length + 1, G.shopI + 1); if (k === 'ok') shopAct(G.shopI); if (k === 'back') go('menu'); return; }
  if (G.scr === 'help' && (k === 'back' || k === 'ok')) go('menu');
  if (G.scr === 'pads') padsKey(k);
}

// selection
const COLS = 5;
function selectStep() {
  const n = ROSTER.length;
  for (let p = 0; p < (G.mode === 'versus' ? 2 : 1); p++) {
    if (G.ready[p]) { if (edge(p, 'lk')) G.ready[p] = false; continue; }
    if (p === 0 && edge(0, 'lk') && G.t > 10) { go('menu'); return; }
    let s = G.sel[p]; if (edge(p, 'l')) s = (s + n - 1) % n; if (edge(p, 'r')) s = (s + 1) % n; if (edge(p, 'u') || edge(p, 'd')) s = (s + COLS) % n;
    if (s !== G.sel[p]) { G.sel[p] = s; G.skinIdx[p] = 0; sfx('select'); }
    if (edge(p, 'hk')) { G.skinIdx[p] = (G.skinIdx[p] + 1) % G.owned.length; sfx('select'); }
    if (edge(p, 'lp') || edge(p, 'hp') || (p === 0 && held.has('Enter') && G.t > 10 && !G.enterLatch)) { G.ready[p] = true; sfx('confirm'); }
  }
  G.enterLatch = held.has('Enter');
  const need = G.mode === 'versus' ? G.ready[0] && G.ready[1] : G.ready[0];
  if (need) { G.p1 = ROSTER[G.sel[0]].id; G.skin = [G.owned[G.skinIdx[0]] || 'base', G.owned[G.skinIdx[1]] || 'base'];
    if (G.mode === 'versus') { G.p2 = ROSTER[G.sel[1]].id; G.vsT = 0; go('versus'); }
    else if (G.mode === 'online') startOnline();
    else if (G.mode === 'trainer') startTrainer(G.p1);
    else if (G.mode === 'arcade') { const others = ROSTER.filter((c) => c.id !== G.p1).map((c) => c.id); for (let i = others.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [others[i], others[j]] = [others[j], others[i]]; } G.ladder = [...others.slice(0, 6), BOSS.id]; G.li = 0; go('ladder'); }
    else { const lb = K.leaderboard(), me = lb.findIndex((e) => e.you), opp = lb[Math.max(0, me - 1)].you ? lb[me + 1] : lb[Math.max(0, me - 1)]; G.rankOpp = opp; G.p2 = ROSTER[opp.char % ROSTER.length].id; if (G.p2 === G.p1) G.p2 = ROSTER[(opp.char + 1) % ROSTER.length].id; G.cpuLevel = Math.max(0.3, Math.min(0.95, (opp.rating - 1000) / 900)); go('versus'); } }
}
function startFight() { if (G.mode === 'arcade') { G.p2 = G.ladder[G.li]; G.cpuLevel = 0.35 + G.li * 0.09; } go('versus'); }
function beginMatch() {
  const o2 = { skin: G.mode === 'versus' ? G.skin[1] : 'base' }; if (G.p1 === G.p2) o2.skin = o2.skin === 'base' ? 'alt' : 'base';
  if (G.mode === 'online') { const R = G.net.s.room; o2.skin = onlineSkins(G.p1, G.p2, G.skin[0], G.skin[1])[1];
    G.match = makeMatch(G.p1, G.p2, { o1: { skin: G.skin[0] }, o2, seed: R.seed }); G.net.ls = new Lockstep({ me: G.net.s.side, delay: G.net.s.delay }); G.net.stall = 0; G.net.rec = new InputRecorder(); }
  else G.match = makeMatch(G.p1, G.p2, { o1: { skin: G.skin[0] }, o2, seed: Date.now() & 0xffff }); G.matchStart = Date.now(); G.fx = []; go('fight'); music(G.match.stage);
}
function matchOver() {
  try { globalThis.InuProfile?.gameOver?.(); } catch {} // guests: Hall of Fame prompt (kibble-pay /inu-profile.js)
  const m = G.match, won = m.matchWinner === 0;
  if (G.mode === 'arcade' || G.mode === 'ranked') { const ch = dailyNow(); if (dailyMatchEnd(G.daily, ch, { won, p1: G.p1, mode: G.mode })) dailyDone(ch); else dailySave(); }
  if (G.mode === 'versus') return go('gameover');
  if (G.mode === 'ranked') { const before = K.profile().rating, p = K.recordRanked(G.rankOpp.rating, won); G.lastRank = { won, before, after: p.rating, opp: G.rankOpp };
    G.lastRank.posted = 'Practice vs CPU: never counts for prizes. Play ONLINE 1V1 ranked.'; return go('rankres'); }
  if (won) { G.li++; if (G.li >= G.ladder.length) return go('ending'); go('ladder'); } else go('gameover');
}

// ---------------- drawing helpers ----------------
function text(s, x, y, size = 16, col = '#fff6e0', align = 'center', font = FONT, shadow = '#1a1420') { ctx.font = `${size}px ${font}`; ctx.textAlign = align; ctx.textBaseline = 'middle'; if (shadow) { ctx.fillStyle = shadow; ctx.fillText(s, x + Math.max(1, size / 8), y + Math.max(1, size / 8)); } ctx.fillStyle = col; ctx.fillText(s, x, y); }
function panel(x, y, w, h, col = '#121a36', edge = '#d4a640') { ctx.fillStyle = edge; ctx.fillRect(x - 2, y - 2, w + 4, h + 4); ctx.fillStyle = col; ctx.fillRect(x, y, w, h); ctx.fillStyle = 'rgba(255,255,255,.06)'; ctx.fillRect(x, y, w, 3); }
function drawSprite(ch, pose, skin, x, y, s = 2, face = 1, opts = {}) {
  const sp = sprite(ch, pose, skin); ctx.save(); ctx.translate(Math.round(x), Math.round(y)); if (opts.rot) ctx.rotate(opts.rot); ctx.scale(s * face, s * (opts.sy || 1)); if (opts.alpha != null) ctx.globalAlpha = opts.alpha; if (opts.filter) ctx.filter = opts.filter; ctx.drawImage(sp, -27, -59); ctx.restore();
}
function portrait(ch, x, y, s, skin = 'base', face = 1) { // head-and-shoulders crop
  const sp = sprite(ch, 'idle', skin); ctx.save(); ctx.beginPath(); ctx.rect(x, y, 30 * s, 26 * s); ctx.clip(); ctx.translate(x + (face < 0 ? 30 * s : 0), y); ctx.scale(s * face, s); ctx.drawImage(sp, -8, ch.boss ? -0 : 1); ctx.restore();
}

// ---------------- fight render ----------------
function fighterDraw(f, m) {
  let rot = 0, sy = 1, dy = 0, dx = 0, alpha = 1, filter = null, s = 2;
  const pose = poseFor(f, m.tick);
  if (pose === 'down') { rot = -Math.PI / 2 * f.face; dy = -4; dx = -24 * f.face; }
  if (f.st === 'air') rot = -Math.min(1.3, f.t * 0.06) * f.face;
  if (f.st === 'getup') sy = 0.9;
  if (f.hitFlash > 0 && f.hitFlash % 2) filter = 'brightness(2.2)';
  if (f.inv > 0 && f.st !== 'getup' && m.tick % 4 < 2) alpha = 0.6;
  if (m.finisher && m.f[1 - m.finisher.who] === f) { const r = finisherLoser(m, f); if (r.hide) return; ({ rot = rot, sy = sy, dx = dx, dy = dy, alpha = alpha, filter = filter } = { rot, sy, dx, dy, alpha, filter, ...r }); s = 2 * (r.scale ?? 1); }
  ctx.fillStyle = 'rgba(10,8,20,.35)'; ctx.beginPath(); ctx.ellipse(f.x, GY + 1, 26 * Math.max(0.3, 1 - f.y / 200), 5, 0, 0, 7); ctx.fill();
  if (f.move?.special && f.st === 'attack') { ctx.fillStyle = f.ch.specials.proj.color; ctx.globalAlpha = 0.25 + 0.15 * Math.sin(m.tick / 2); ctx.beginPath(); ctx.arc(f.x, GY - f.y - 56, 50, 0, 7); ctx.fill(); ctx.globalAlpha = 1; }
  drawSprite(f.ch, pose, f.skin, f.x + dx, GY - f.y + dy, s, f.face, { rot, sy, alpha, filter });
  if (f.st === 'dizzy') for (let i = 0; i < 3; i++) { const a = m.tick / 10 + i * 2.1; text('*', f.x + Math.cos(a) * 22, GY - 118 + Math.sin(a) * 6, 10, '#ffd25a'); }
}
function drawProj(p, t) {
  const x = p.x, y = GY - p.y; ctx.save(); ctx.translate(x, y); ctx.scale(Math.sign(p.vx) || 1, 1); const c = p.color, R = (a, b, w, h, col = c) => { ctx.fillStyle = col; ctx.fillRect(a, b, w, h); };
  ctx.fillStyle = c; ctx.globalAlpha = 0.3; ctx.beginPath(); ctx.arc(0, 0, 18 + Math.sin(t / 3) * 3, 0, 7); ctx.fill(); ctx.globalAlpha = 1;
  switch (p.kind) {
    case 'scroll': R(-12, -8, 24, 16, '#f6e7b8'); R(-14, -10, 4, 20, c); R(10, -10, 4, 20, c); R(-6, -3, 12, 2, '#5a3a22'); R(-6, 2, 8, 2, '#5a3a22'); break;
    case 'bubble': ctx.strokeStyle = '#e8fbff'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(0, 0, 12, 0, 7); ctx.stroke(); R(-6, -7, 4, 4, '#fff'); break;
    case 'wow': ctx.rotate(t / 4); for (let i = 0; i < 8; i++) { ctx.rotate(Math.PI / 4); R(0, -2, 16, 4); } R(-6, -6, 12, 12, '#fff6c0'); break;
    case 'hat': ctx.rotate(t / 3); R(-12, -4, 24, 10, '#f2a0b8'); R(-10, -8, 20, 4, '#d0708e'); R(-2, -12, 4, 4, '#d0708e'); break;
    case 'bat': ctx.rotate(t / 2.5); R(-16, -3, 32, 6, '#8a5a34'); R(4, -4, 12, 8, '#a8743e'); break;
    case 'coin': { const w = Math.abs(Math.cos(t / 4)) * 11 + 2; ctx.fillStyle = '#a8801e'; ctx.fillRect(-w, -12, w * 2, 24); ctx.fillStyle = '#ffd25a'; ctx.fillRect(-w + 2, -10, w * 2 - 4, 20); if (w > 6) { ctx.fillStyle = '#a8801e'; ctx.fillRect(-2, -6, 4, 12); } break; }
    case 'gas': for (let i = 0; i < 5; i++) { ctx.fillStyle = i % 2 ? '#9cc46a' : '#b8dc8a'; ctx.beginPath(); ctx.arc(Math.cos(t / 6 + i) * 8, Math.sin(t / 5 + i * 2) * 8, 9, 0, 7); ctx.fill(); } break;
    case 'fish': R(-12, -5, 20, 10); R(8, -8, 6, 16); R(-8, -2, 3, 3, '#141418'); break;
    case 'snort': for (let i = 0; i < 4; i++) { ctx.fillStyle = 'rgba(240,240,240,.8)'; ctx.beginPath(); ctx.arc(-i * 7, Math.sin(t / 3 + i) * 3, 8 - i, 0, 7); ctx.fill(); } break;
    case 'paper': ctx.rotate(Math.sin(t / 4) * 0.3); R(-14, -9, 28, 18, '#f4f4f4'); for (let i = 0; i < 4; i++) R(-11, -6 + i * 4, i ? 22 : 10, 2, '#8a8a90'); break;
    case 'rug': ctx.rotate(t / 5); R(-16, -10, 32, 20, '#8e1a2a'); R(-12, -6, 24, 12, '#e3b341'); R(-8, -3, 16, 6, '#8e1a2a'); break;
  }
  ctx.restore();
}
function spawnFx(ev) {
  if (ev.type === 'hit' || ev.type === 'block') { const n = ev.type === 'hit' ? (ev.heavy ? 14 : 8) : 6, col = ev.type === 'hit' ? ['#fff6c0', '#ffd25a', '#ff7a4a'] : ['#bfe8ff', '#7ad3f0', '#fff'];
    for (let i = 0; i < n; i++) { const a = Math.random() * 6.3, v = 1 + Math.random() * 4; G.fx.push({ x: ev.x, y: GY - ev.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 1, life: 14 + Math.random() * 10, col: col[i % 3], s: 3 + (Math.random() * 3 | 0) }); }
    if (ev.type === 'hit') { G.fx.push({ ring: 1, x: ev.x, y: GY - ev.y, life: 10, r: 6 }); G.shake = ev.heavy ? 8 : 3; } }
  if (ev.type === 'land' && ev.heavy) { for (let i = 0; i < 10; i++) G.fx.push({ x: G.match.f[ev.who].x + (Math.random() - 0.5) * 50, y: GY, vx: (Math.random() - 0.5) * 3, vy: -Math.random() * 2, life: 20, col: '#c8b89a', s: 4 }); G.shake = 5; }
  if (ev.type === 'ko') G.shake = 14;
  if (ev.type === 'hit' || ev.type === 'block' || ev.type === 'ko') padRumble(ev);
  if (G.vibe && TOUCH() && navigator.vibrate && (ev.type === 'hit' || ev.type === 'block' || ev.type === 'ko')) try { navigator.vibrate(ev.type === 'ko' ? 60 : ev.type === 'block' ? 8 : ev.heavy ? 22 : 12); } catch {} // haptic hit feedback on phones
  sfx(ev.type === 'banner' ? 'banner' : ev.type, ev);
  if (G.amb) { ambientEvent(G.amb, ev); setHype(G.amb.hype); if (ev.type === 'ko' || ev.type === 'finisher') cheer(true); else if (ev.type === 'hit' && (ev.heavy || ev.combo >= 3)) cheer(false); }
  if (G.mode === 'arcade' || G.mode === 'ranked') { const ch = dailyNow(); if (dailyEvent(G.daily, ch, ev, G.mode)) dailyDone(ch); }
}
function dailyDone(ch) { dailySave(); sfx('coin'); toast(`DAILY DONE: ${ch.title} · DAILY PAW BADGE`, 240); }
function drawFx() { for (const p of G.fx) { if (p.ring) { ctx.strokeStyle = '#fff6c0'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(p.x, p.y, p.r += 3, 0, 7); ctx.stroke(); } else { p.x += p.vx; p.y += p.vy; p.vy += 0.2; ctx.fillStyle = p.col; ctx.fillRect(Math.round(p.x), Math.round(p.y), p.s, p.s); } p.life--; } G.fx = G.fx.filter((p) => p.life > 0); }
function bar(x, y, w, h, frac, col, back = '#3a1420', flip = false) { ctx.fillStyle = '#1a1420'; ctx.fillRect(x - 2, y - 2, w + 4, h + 4); ctx.fillStyle = back; ctx.fillRect(x, y, w, h); const fw = Math.round(w * Math.max(0, frac)); ctx.fillStyle = col; ctx.fillRect(flip ? x + w - fw : x, y, fw, h); ctx.fillStyle = 'rgba(255,255,255,.3)'; ctx.fillRect(flip ? x + w - fw : x, y, fw, 3); }
function hud(m) {
  const [a, b] = m.f;
  for (const [f, i] of [[a, 0], [b, 1]]) { const flip = i === 1, bx = flip ? 360 : 60;
    if (f.ghostHp == null || f.ghostHp < f.hp) f.ghostHp = f.hp; else f.ghostHp = Math.max(f.hp, f.ghostHp - 4);
    panel(flip ? 584 : 8, 8, 48, 42, '#121a36'); portrait(f.ch, flip ? 584 : 8, 9, 1.6, f.skin, flip ? -1 : 1);
    bar(bx, 14, 220, 16, f.ghostHp / f.maxHp, '#c8282e', '#3a1420', flip); ctx.fillStyle = f.hp / f.maxHp > 0.3 ? '#ffd25a' : '#ff7a4a'; const fw = Math.round(220 * f.hp / f.maxHp); ctx.fillRect(flip ? bx + 220 - fw : bx, 14, fw, 16); ctx.fillStyle = 'rgba(255,255,255,.35)'; ctx.fillRect(flip ? bx + 220 - fw : bx, 14, fw, 3);
    text(f.ch.name.toUpperCase(), flip ? 580 : 60, 40, 8, '#fff6e0', flip ? 'right' : 'left');
    for (let w = 0; w < 2; w++) { const wx = flip ? 368 + w * 14 : 270 - w * 14; ctx.fillStyle = '#1a1420'; ctx.fillRect(wx - 1, 35, 12, 12); ctx.fillStyle = m.wins[i] > w ? '#ffd25a' : '#3a3450'; ctx.fillRect(wx, 36, 10, 10); }
    const full = f.meter >= 100, my = TOUCH() ? 62 : 338; bar(TOUCH() ? (flip ? 420 : 60) : (flip ? 420 : 20), my, TOUCH() ? 160 : 200, TOUCH() ? 7 : 10, f.meter / 100, full ? (m.tick % 10 < 5 ? '#ff5aa8' : '#7ad3f0') : '#3fb6a8', '#142030', flip);
    text(full ? 'SUPER READY' : 'BAG METER', TOUCH() ? (flip ? 416 : 224) : (flip ? 620 : 20), TOUCH() ? 65 : 326, TOUCH() ? 6 : 7, full ? '#ff5aa8' : '#9ab0d4', TOUCH() ? (flip ? 'right' : 'left') : (flip ? 'right' : 'left'), FONT);
    if (f.combo >= 2) text(`${f.combo} HITS`, flip ? 560 : 80, 90, 12, '#ffd25a'); }
  panel(296, 8, 48, 34, '#121a36'); text(String(Math.max(0, Math.ceil(m.timer / 60))).padStart(2, '0'), 320, 26, 16, m.timer < 600 ? '#ff7a4a' : '#fff6e0');
  text(STAGES[m.stage] || '', 320, TOUCH() ? 76 : 52, 7, '#9ab0d4', 'center', SMALL);
  if (m.banner) { const k = m.banner.t / m.banner.max, sc = 1 + Math.max(0, (k - 0.85)) * 3; ctx.save(); ctx.translate(320, 150); ctx.scale(sc, sc); const len = m.banner.text.length, size = len > 16 ? 18 : len > 10 ? 24 : 34;
    ctx.fillStyle = 'rgba(18,10,30,.55)'; ctx.fillRect(-320, -size, 640, size * 2 + (m.banner.sub ? 22 : 0)); text(m.banner.text, 0, 0, size, m.banner.text.includes('RUG') || m.banner.text.includes('PUNCHLINE') ? '#ff5a5a' : '#ffd25a'); if (m.banner.sub) text(m.banner.sub, 0, size + 6, 9, '#fff6e0'); ctx.restore(); }
  if (m.phase === 'finish') { const w = m.f[m.matchWinner], left = Math.ceil((180 - m.pt) / 60); text(`${left}`, 320, 230, 20, '#ff5a5a'); if (G.mode !== 'versus' && m.matchWinner === 1) {} }
}
// ---- finishers (cartoony, not gory) ----
function finisherLoser(m, f) {
  const t = m.pt, k = m.finisher.kind;
  switch (k) {
    case 'rug': return t < 50 ? {} : { rot: (t - 50) * 0.25, dy: -Math.min(400, (t - 50) * (t - 50) * 0.08), dx: (t - 50) * 2 * -f.face };
    case 'shrink': return { scale: Math.max(0.15, 1 - t / 80), dy: t > 90 ? -Math.abs(Math.sin(t / 6)) * 20 : 0, dx: t > 90 ? (t - 90) * 4 * -f.face : 0, hide: t > 190 };
    case 'moon': return t < 40 ? {} : { dy: -Math.pow(t - 40, 1.8) * 0.4, rot: 0, scale: Math.max(0.2, 1 - (t - 40) / 160) };
    case 'hat': return { sy: t > 40 ? Math.max(0.15, 1 - (t - 40) / 40) : 1, hide: t > 130 };
    case 'bonk': return { dy: t > 46 ? Math.min(90, (t - 46) * 3) : 0, filter: t > 46 ? 'brightness(.8)' : null };
    case 'litter': return { dy: t > 50 ? Math.min(110, (t - 50) * 2.5) : 0, hide: t > 110 };
    case 'freeze': return { filter: t > 20 ? 'hue-rotate(180deg) saturate(.5) brightness(1.4)' : null, dx: t > 90 ? (t - 90) * (t - 90) * 0.06 * -f.face : 0 };
    case 'gas': return { filter: t > 30 ? 'hue-rotate(70deg) saturate(1.6)' : null, dy: t > 80 ? -(t - 80) * 2 : 0, rot: t > 80 ? Math.sin(t / 8) * 0.4 : 0 };
    case 'seal': return { hide: t > 70 };
    case 'stampede': return t < 60 ? {} : { sy: 0.12, dy: 0, rot: 0, alpha: t > 120 ? Math.max(0, 1 - (t - 120) / 60) : 1 };
    case 'golf': return t < 50 ? {} : { scale: Math.max(0.12, 1 - (t - 50) / 30), dy: -Math.sin(Math.min(Math.PI, (t - 50) / 50)) * 160, dx: (t - 50) * 5 * -f.face, rot: t * 0.4 };
  }
  return {};
}
function finisherOverlay(m) {
  const t = m.pt, wi = m.finisher.who, w = m.f[wi], l = m.f[1 - wi], k = m.finisher.kind, x = l.x;
  if (k === 'rug') { const pull = Math.min(1, t / 50); ctx.fillStyle = '#8e1a2a'; const rx = x - 70 - pull * 400 * l.face * 0; ctx.fillRect(x - 70 + (t > 40 ? (t - 40) * 18 * w.face : 0), GY - 4, 140, 8); ctx.fillStyle = '#e3b341'; ctx.fillRect(x - 60 + (t > 40 ? (t - 40) * 18 * w.face : 0), GY - 2, 120, 3); if (t > 60) for (let i = 0; i < 20; i++) { const cx = (i * 37 + t * 3) % 640, cy = ((t - 60) * 4 + i * 23) % 360; ctx.fillStyle = '#ffd25a'; ctx.fillRect(cx, cy, 6, 6); ctx.fillStyle = '#c09a2a'; ctx.fillRect(cx + 2, cy + 2, 2, 2); } }
  if (k === 'moon') { if (t > 30) { ctx.fillStyle = '#ff7a4a'; for (let i = 0; i < 6; i++) ctx.fillRect(x - 6 + Math.random() * 12, GY + Math.pow(Math.max(0, t - 40), 1.8) * -0.4 + i * 8, 6, 8); } ctx.fillStyle = '#f6e7b8'; ctx.beginPath(); ctx.arc(520, 50, 26, 0, 7); ctx.fill(); if (t > 150) text('WOW', 520, 50, 10, '#c8282e', 'center', FONT, null); }
  if (k === 'hat') { const hy = Math.min(GY - 60, -100 + t * 6); ctx.fillStyle = '#f2a0b8'; ctx.fillRect(x - 44, hy - 30, 88, 60); ctx.fillStyle = '#d0708e'; for (let i = 0; i < 6; i++) ctx.fillRect(x - 40 + i * 14, hy - 26, 6, 52); ctx.fillRect(x - 10, hy - 44, 20, 14); if (t > 120) { ctx.translate(0, 0); } }
  if (k === 'bonk') { const a = t < 46 ? -2 + t / 23 : 0; ctx.save(); ctx.translate(x, GY - 220); ctx.rotate(a); ctx.fillStyle = '#8a5a34'; ctx.fillRect(-14, 0, 28, 180); ctx.fillStyle = '#a8743e'; ctx.fillRect(-20, 100, 40, 90); ctx.restore(); if (t > 46 && t < 120) text('BONK!', x, GY - 150, 26, '#ffd25a'); }
  if (k === 'litter') { const s = Math.min(1, t / 30); ctx.fillStyle = '#3fb68a'; ctx.fillRect(x - 70 * s, GY - 30 * s, 140 * s, 34 * s); ctx.fillStyle = '#d8c89a'; ctx.fillRect(x - 64 * s, GY - 26 * s, 128 * s, 8 * s); ctx.fillStyle = '#2a8462'; ctx.fillRect(x - 70 * s, GY - 4, 140 * s, 6); if (t > 110) { for (let i = 0; i < 12; i++) { ctx.fillStyle = '#d8c89a'; ctx.fillRect(x - 50 + ((i * 29 + t) % 100), GY - 30 - Math.abs(Math.sin((t + i * 9) / 7)) * 30, 4, 4); } text('SCOOPED', x, GY - 70, 14, '#3fb68a'); } }
  if (k === 'freeze' && t > 20) { ctx.fillStyle = 'rgba(180,230,255,.5)'; const dx = t > 90 ? (t - 90) * (t - 90) * 0.06 * -l.face : 0; ctx.fillRect(x - 40 + dx, GY - 130, 80, 132); ctx.strokeStyle = '#e8fbff'; ctx.lineWidth = 3; ctx.strokeRect(x - 40 + dx, GY - 130, 80, 132); }
  if (k === 'gas') for (let i = 0; i < 14; i++) { const r = Math.min(70, t * 1.2); ctx.fillStyle = `rgba(156,196,106,${0.5})`; ctx.beginPath(); ctx.arc(x + Math.cos(i + t / 20) * r, GY - 60 + Math.sin(i * 2 + t / 15) * r * 0.6 - (t > 80 ? (t - 80) * 2 : 0), 20, 0, 7); ctx.fill(); }
  if (k === 'seal') { const s = Math.min(1, t / 40); ctx.fillStyle = '#f4ead0'; ctx.fillRect(x - 60 * s, GY - 110 * s, 120 * s, 110 * s); ctx.strokeStyle = '#c8b48a'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x - 60 * s, GY - 110 * s); ctx.lineTo(x, GY - 50 * s); ctx.lineTo(x + 60 * s, GY - 110 * s); ctx.stroke(); if (t > 70) { ctx.fillStyle = '#c8282e'; ctx.beginPath(); ctx.arc(x, GY - 50, 16, 0, 7); ctx.fill(); text('SEALED', x, GY - 140, 14, '#c8282e'); } if (t > 120) ctx.globalAlpha = 1; }
  if (k === 'stampede' && t > 20 && t < 120) for (let i = 0; i < 6; i++) { const bx = ((t - 20) * 12 - i * 70) * w.face + (w.face > 0 ? -100 : 740); drawSprite(w.ch, 'rush', w.skin, bx, GY - (i % 2) * 6, 1.6, w.face, { alpha: 0.85 }); }
  if (k === 'golf' && t > 40 && t < 100) text('FORE!', 320, 110, 24, '#fff6e0');
  if (t > 150) { text(m.finisher.name.toUpperCase(), 320, 250, 14, '#ffd25a'); }
}

// ---------------- screen renderers ----------------
function drawTitle() {
  ctx.drawImage(stageCanvas('mall'), 0, 0); ctx.fillStyle = 'rgba(6,4,20,.55)'; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = 'rgba(10,6,24,.92)'; ctx.fillRect(0, 26, W, 146); ctx.fillStyle = '#d4a640'; ctx.fillRect(0, 26, W, 2); ctx.fillRect(0, 170, W, 2);
  const b = Math.sin(G.t / 20) * 3; text('MEME', 320, 70 + b, 44, '#ffd25a'); text('BRAWL', 320, 120 + b, 44, '#ff5a5a'); text('BAG  BRAWLERS  OF  THE  KIBBLE  VERSE', 320, 158, 8, '#fff6e0');
  ROSTER.forEach((c, i) => drawSprite(c, Math.floor(G.t / 24 + i) % 2 ? 'idle' : 'idle2', 'base', 40 + i * 62, 306, 1.4, i < 5 ? 1 : -1));
  if (Math.floor(G.t / 30) % 2) text('PRESS START / TAP', 320, 330, 12, '#fff6e0');
  text('Parody homage. Not affiliated with any token or game.', 320, 352, TOUCH() ? 7 : 6, '#9ab0d4', 'center', SMALL, null);
}
// Menu layout keeps clear of the phone touch controls (stick bottom-left, buttons bottom-right), the wallet pill (bottom centre)
// and the DOM pause/sound buttons (top right): measured at 667x375, 750x342 and 844x390 in canvas units.
const MENU_RECT = (i) => ({ x: 14, y: 36 + i * 27, w: 290, h: 24 }); // 8 items: 36..249, clear of the chips at 256
const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
function drawMenu() {
  const lvl = FX(); ctx.drawImage(stageCanvas('moon'), 0, 0); if (!G.menuAmb) G.menuAmb = createAmbient('moon', 3); drawAmbientBack(ctx, G.menuAmb, lvl); drawAmbientCrowd(ctx, G.menuAmb, lvl);
  ctx.fillStyle = 'rgba(6,4,20,.62)'; ctx.fillRect(0, 0, W, H); text('MEME BRAWL', 159, 20, 16, '#ffd25a');
  MENU.forEach(([n, fn], i) => { const r = MENU_RECT(i), on = i === G.menuI; panel(r.x, r.y, r.w, r.h, on ? '#3a2060' : '#121a36', on ? '#ffd25a' : '#4a4f8c'); text(n, r.x + r.w / 2, r.y + 12, 10, on ? '#ffd25a' : '#fff6e0'); if (on && G.padActive) padFocus(r); btn(r.x - 2, r.y - 1, r.w + 4, r.h + 2, () => { G.menuI = i; fn(); }); });
  // sound + effects settings (also: M mutes, - and = change volume)
  const vol = isMuted() ? 'MUTED' : `${Math.round(getVolume() * 100)}%`, fxs = G.fxPref === 'auto' ? `AUTO·${FX() === 'full' ? 'FULL' : 'LOW'}` : G.fxPref.toUpperCase();
  panel(100, 256, 88, 20, '#121a36', '#4a4f8c'); text(`SOUND ${vol}`, 144, 266, 7, '#fff6e0', 'center', SMALL, null); btn(98, 254, 92, 24, () => { unlock(); cycleVolume(); syncMuteBtn(); });
  panel(194, 256, 110, 20, '#121a36', '#4a4f8c'); text(`EFFECTS ${fxs}`, 249, 266, 7, '#fff6e0', 'center', SMALL, null); btn(192, 254, 114, 24, () => { G.fxPref = FX_PREFS[(FX_PREFS.indexOf(G.fxPref) + 1) % FX_PREFS.length]; lsSet('mb.fx', G.fxPref); });
  drawShopLinks();
  const p = K.profile(); text(`RANK ${p.rating} ELO · ${K.wallet.address ? 'WALLET ' + K.wallet.address.slice(0, 4) + '..' + K.wallet.address.slice(-4) : 'NO WALLET'}${K.wallet.simulated ? ' (SIM)' : ''}`, 202, 304, 7, '#9ab0d4', 'center', SMALL, null);
  text('Feed: kibble-pay verified ranked results', 202, 315, 6, '#6a7aa4', 'center', SMALL, null);
  drawDaily(312, 36); drawFeed(312, 108); drawBadges(312, 190);
  if (G.menuI === MENU.length || overRect(SHOP_RECT)) shopTip();
}
function drawDaily(x, y) {
  const ch = dailyNow(), D = G.daily, w = 314, done = D.done, [, mm, dd] = ch.date.split('-'), prog = Math.min(ch.target, D.prog);
  panel(x, y, w, 66, '#121a36', done ? '#3ec46a' : '#ffd25a');
  text(`DAILY CHALLENGE · ${+dd} ${MONTHS[+mm - 1]} (SYDNEY)`, x + 8, y + 9, 7, '#9ab0d4', 'left', SMALL, null);
  text(ch.title, x + 8, y + 24, 10, done ? '#3ec46a' : '#ffd25a', 'left');
  text(ch.desc, x + 8, y + 39, 7, '#fff6e0', 'left', SMALL, null);
  bar(x + 8, y + 50, 150, 7, prog / ch.target, done ? '#3ec46a' : '#ffd25a', '#2a2040');
  text(done ? 'DONE! BADGE EARNED' : `${prog}/${ch.target} · ARCADE OR LADDER`, x + 166, y + 54, 7, done ? '#3ec46a' : '#fff6e0', 'left', SMALL, null);
}
const charName = (id) => (byId(id)?.name || id || '?').toUpperCase();
// wallet addresses use a monospace font: case matters and the pixel font is caps-only
function drawFeed(x, y) {
  const F = G.feed, w = 314; refreshFeed(); panel(x, y, w, 76, '#121a36', '#4a4f8c');
  text('RECENT VERIFIED RANKED WINS', x + 8, y + 9, 7, '#ffd25a', 'left', SMALL, null); text(F.state === 'ok' ? 'LIVE' : F.state === 'error' ? 'OFFLINE' : '...', x + w - 8, y + 9, 7, F.state === 'ok' ? '#3ec46a' : '#9ab0d4', 'right', SMALL, null);
  if (F.state === 'ok' && F.rows.length) F.rows.slice(0, 3).forEach((r, i) => { const ry = y + 26 + i * 16; ctx.fillStyle = i % 2 ? 'rgba(255,255,255,.03)' : 'rgba(255,255,255,.08)'; ctx.fillRect(x + 4, ry - 7, w - 8, 15);
    text(r.short, x + 10, ry, 9, '#7ad3f0', 'left', 'ui-monospace, Menlo, monospace', null); text(`won as ${charName(r.char)}`, x + 92, ry, 7, '#fff6e0', 'left', SMALL, null); text(r.ago, x + w - 10, ry, 7, '#9ab0d4', 'right', SMALL, null); });
  else { const msg = F.state === 'error' ? ['Feed offline: results server unreachable.', 'Showing nothing rather than guessing.'] : F.state === 'ok' ? [EMPTY_TEXT, 'ONLINE 1V1 > RANKED QUICK MATCH'] : ['Loading verified results...', '']; 
    msg.forEach((t, i) => text(t, x + w / 2, y + 34 + i * 16, 7, i ? '#9ab0d4' : '#fff6e0', 'center', SMALL, null)); }
}
function drawBadges(x, y) {
  const n = G.daily.badges.length, tier = badgeTier(n), col = tier ? (tier.startsWith('GOLD') ? '#ffd25a' : tier.startsWith('SILVER') ? '#d8dce8' : '#e39a5a') : '#4a4f8c';
  panel(x, y, 156, 58, '#121a36', '#4a4f8c');
  ctx.fillStyle = col; ctx.fillRect(x + 14, y + 24, 14, 12); [[x + 10, y + 16], [x + 16, y + 12], [x + 24, y + 12], [x + 30, y + 16]].forEach(([px, py]) => ctx.fillRect(px, py, 5, 6)); // pixel paw
  text('DAILY PAW BADGES', x + 42, y + 12, 7, '#ffd25a', 'left', SMALL, null);
  text(`x${n} ${tier || ''}`.trim(), x + 42, y + 28, 8, '#fff6e0', 'left');
  text('Cosmetic only. No $KIBBLE.', x + 8, y + 48, 6, '#9ab0d4', 'left', SMALL, null);
}
function drawSelect() {
  ctx.drawImage(stageCanvas('canyon'), 0, 0); ctx.fillStyle = 'rgba(6,4,20,.7)'; ctx.fillRect(0, 0, W, H);
  text(G.mode === 'versus' ? 'VERSUS: CHOOSE YOUR BAG' : G.mode === 'online' ? 'ONLINE: CHOOSE YOUR BAG' : G.mode === 'ranked' ? 'PRACTICE: CHOOSE YOUR BAG' : G.mode === 'trainer' ? 'TRAINER: CHOOSE YOUR BAG' : 'ARCADE: CHOOSE YOUR BAG', 320, 20, 12, '#ffd25a');
  const tw = 70, th = 62, x0 = 320 - (COLS * (tw + 6)) / 2 + 3, y0 = TOUCH() ? 50 : 38; // phones: grid starts below the wallet pill
  ROSTER.forEach((c, i) => { const x = x0 + (i % COLS) * (tw + 6), y = y0 + Math.floor(i / COLS) * (th + 6); const on0 = G.sel[0] === i, on1 = G.mode === 'versus' && G.sel[1] === i;
    panel(x, y, tw, th, '#1c2046', on0 && on1 ? '#ff5aa8' : on0 ? '#3ec46a' : on1 ? '#3a7ac8' : '#4a4f8c'); portrait(c, x + 2, y + 2, 2.2, 'base');
    ctx.fillStyle = 'rgba(18,10,30,.8)'; ctx.fillRect(x, y + th - 12, tw, 12); text(c.name.split(' ')[0].toUpperCase(), x + tw / 2, y + th - 6, 6, '#fff6e0', 'center', FONT, null);
    if (on0) text('1P', x + 10, y + 8, 7, '#3ec46a'); if (on1) text('2P', x + tw - 10, y + 8, 7, '#3a7ac8');
    btn(x, y, tw, th, () => { if (G.sel[0] === i && G.t > 5) { G.ready[0] = true; sfx('confirm'); } else { G.sel[0] = i; G.skinIdx[0] = 0; } }); });
  const show = (p, x, face) => { const c = ROSTER[G.sel[p]], skin = G.owned[G.skinIdx[p]] || 'base';
    drawSprite(c, G.ready[p] ? 'win' : Math.floor(G.t / 24) % 2 ? 'idle' : 'idle2', skin, x, 330, 2.4, face);
    const tx = face > 0 ? x + 60 : x - 60, al = face > 0 ? 'left' : 'right';
    text(c.name.toUpperCase(), tx, 196, 10, '#ffd25a', al); text(c.tag, tx, 212, 6, '#9ab0d4', al, SMALL, null);
    text(c.bio, tx, 226, 7, '#fff6e0', al, SMALL, null);
    moveList(c).filter((r) => r.group === 'SPECIALS' || r.group === 'SUPER').forEach((r, j) => text(`${r.group === 'SUPER' ? 'SUPER ' : ''}${inputStr(r.input)}  ${r.name}${r.isNew ? ' (new)' : ''}`, tx, 240 + j * 10, 6, r.group === 'SUPER' ? '#ff5aa8' : r.isNew ? '#7ad3f0' : '#fff6e0', al, SMALL, null)); // generated from the move data
    text(`SKIN: ${SKINS[skin]}  (HK to cycle; ${G.owned.length} owned)`, tx, 304, 6, '#3fb6a8', al, SMALL, null);
    if (G.ready[p]) text('READY!', x, 180, 12, '#3ec46a'); };
  const T = TOUCH(); show(0, T ? 124 : 60, 1); if (G.mode === 'versus') show(1, 580, -1);
  else if (T) { // phone landscape: the info card (canvas 514,56 122x120) sits right of the grid, below the wallet pill, clear of the face buttons (bottom-right) and the stick (bottom-left)
    const mode = G.mode === 'online' ? ['ONLINE 1V1', 'LOCK IN TO MATCH'] : G.mode === 'ranked' ? ['PRACTICE', 'ELO ' + K.profile().rating] : G.mode === 'trainer' ? ['COMBO TRAINER', 'NO KIBBLE'] : ['LADDER:', '6 RIVALS + BOSS'];
    panel(514, 56, 122, 120, '#121a36', '#4a4f8c'); text(mode[0], 575, 68, 7, '#ffd25a'); text(mode[1], 575, 79, 7, '#ffd25a');
    [['TAP A FIGHTER,', '#fff6e0'], ['TAP AGAIN OR LP', '#fff6e0'], ['TO LOCK IN', '#fff6e0'], ['HK = NEXT SKIN', '#fff6e0'], [G.holder ? 'HOLDER: ALT' : 'HOLD 1000 KIBBLE', '#3fb6a8'], [G.holder ? 'COSTUMES OPEN' : 'FOR ALT COSTUMES', '#3fb6a8'], ['COSMETIC ONLY', '#9ab0d4']].forEach(([t, c], j) => text(t, 575, 96 + j * 11 + (j > 3 ? 3 : 0), 6, c, 'center', SMALL, null)); }
  else { panel(400, 190, 220, 120, '#121a36', '#4a4f8c'); text(G.mode === 'online' ? 'ONLINE 1V1: LOCK IN TO MATCH' : G.mode === 'ranked' ? `PRACTICE ELO ${K.profile().rating}` : G.mode === 'trainer' ? 'COMBO TRAINER: NO KIBBLE' : 'LADDER: 6 RIVALS + BOSS', 510, 206, 8, '#ffd25a'); text('Keys: WASD move, F/G punch', 510, 228, 7, '#fff6e0', 'center', SMALL, null); text('V/B kick (or arrows + K L , .)', 510, 242, 7, '#fff6e0', 'center', SMALL, null); text('LP/Enter to lock in', 510, 262, 7, '#fff6e0', 'center', SMALL, null); text(G.holder ? 'HOLDER: alt costumes unlocked' : 'Hold 1000 KIBBLE: alt costumes', 510, 282, 7, '#3fb6a8', 'center', SMALL, null); text('cosmetic only, no stat boosts', 510, 296, 6, '#9ab0d4', 'center', SMALL, null); }
  backBtn(() => go('menu'), 120, 6);
  panel(8, 6, 96, 20, '#3a2060', '#ffd25a'); text('MOVE LIST', 56, 16.5, 7, '#ffd25a'); btn(4, 2, 104, 28, () => openMoveList(ROSTER[G.sel[0]].id, 'select')); text('I', 112, 16, 6, '#9ab0d4', 'left', SMALL, null);
}
const inputStr = (t) => t.map((x, i) => (x === '+' ? ' + ' : (i && t[i - 1] !== '+' ? ',' : '') + x)).join('');
function drawVersus() {
  const a = byId(G.p1), b = byId(G.p2), t = G.t, slide = Math.max(0, 1 - t / 30);
  ctx.fillStyle = '#120a1e'; ctx.fillRect(0, 0, W, H); for (let i = 0; i < 16; i++) { ctx.fillStyle = i % 2 ? '#2a1036' : '#1c0a28'; ctx.beginPath(); ctx.moveTo(320, 180); ctx.arc(320, 180, 600, i * Math.PI / 8 + t / 100, (i + 1) * Math.PI / 8 + t / 100); ctx.fill(); }
  ctx.fillStyle = '#c8282e'; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(300 - slide * 300, 0); ctx.lineTo(260 - slide * 300, 360); ctx.lineTo(0, 360); ctx.fill();
  ctx.fillStyle = '#26335e'; ctx.beginPath(); ctx.moveTo(640, 0); ctx.lineTo(380 + slide * 300, 0); ctx.lineTo(340 + slide * 300, 360); ctx.lineTo(640, 360); ctx.fill();
  drawSprite(a, 'idle', G.skin?.[0] || 'base', 150 - slide * 300, 330, 3.6, 1); drawSprite(b, 'idle', G.mode === 'versus' || G.mode === 'online' ? G.skin[1] : 'base', 490 + slide * 300, 330, 3.6, -1);
  text(a.name.toUpperCase(), 140, 40, 14, '#fff6e0'); text(b.name.toUpperCase(), 500, 40, 14, '#fff6e0');
  const s = 1 + Math.max(0, (40 - t) / 20); ctx.save(); ctx.translate(320, 170); ctx.scale(s, s); text('VS', 0, 0, 48, '#ffd25a'); ctx.restore();
  text(STAGES[b.stage], 320, 330, 10, '#fff6e0'); if (G.mode === 'arcade') text(G.ladder[G.li] === BOSS.id ? 'BOSS BATTLE' : `LADDER ${G.li + 1}/${G.ladder.length}`, 320, 230, 10, '#ff5aa8'); if (G.mode === 'online') text(`ONLINE ${G.net.s.room.ranked ? 'RANKED' : 'CASUAL'}  YOU = ${G.net.s.side ? 'RIGHT' : 'LEFT'}`, 320, 230, 9, '#3fb6a8'); if (G.mode === 'ranked') text(`PRACTICE vs ${G.rankOpp.name} (${G.rankOpp.rating})`, 320, 230, 9, '#3fb6a8');
  if (t > 150 || (G.mode !== 'online' && t > 40 && (edge(0, 'lp') || held.has('Enter')))) beginMatch();
}
function drawLadder() {
  ctx.drawImage(stageCanvas('rugden'), 0, 0); ctx.fillStyle = 'rgba(6,4,20,.7)'; ctx.fillRect(0, 0, W, H); text('THE LADDER', 320, 24, 16, '#ffd25a');
  G.ladder.forEach((id, i) => { const c = byId(id), y = 300 - i * 40, done = i < G.li, cur = i === G.li; panel(230, y - 16, 180, 32, cur ? '#3a2060' : '#121a36', cur ? '#ffd25a' : done ? '#3ec46a' : '#4a4f8c'); portrait(c, 232, y - 15, 1.15, 'base'); text(c.name.toUpperCase(), 330, y, 7, done ? '#3ec46a' : '#fff6e0'); if (done) text('REKT', 400, y, 6, '#3ec46a', 'right'); });
  drawSprite(byId(G.p1), 'idle', G.skin[0], 120, 320, 2.4, 1); if (Math.floor(G.t / 30) % 2) text('PRESS START / TAP', 520, 320, 9, '#fff6e0'); btn(0, 0, W, H, startFight);
}
// ---------------- Shop / For devs links + once-per-session results nudge (copy: src/shoplinks.js) ----------------
function SS() { try { return sessionStorage; } catch { return null; } }
const SHOP_RECT = { x: 100, y: 281, w: 88, h: 15 }, DEVS_RECT = { x: 194, y: 281, w: 110, h: 15 }, NUDGE_SCREENS_DRAW = ['gameover', 'ladder', 'ending', 'rankres'];
const NUDGE_BOX = { x: 100, y: 222, w: 370, h: 88 }, NUDGE_BTNS = [{ x: 116, y: 284, w: 170, h: 20 }, { x: 300, y: 284, w: 154, h: 20 }];
const overRect = (r) => G.hover && G.hover.x >= r.x && G.hover.x <= r.x + r.w && G.hover.y >= r.y && G.hover.y <= r.y + r.h;
function shopLink(product, where) { trackPaid(globalThis.va, product, where); openLink(window, product === 'shop' ? SHOP_URL : DEVS_URL); }
function linkBox(r, label, on) { ctx.fillStyle = on ? '#3a2060' : 'rgba(18,26,54,.85)'; ctx.fillRect(r.x, r.y, r.w, r.h); ctx.strokeStyle = on ? '#ffd25a' : '#4a4f8c'; ctx.lineWidth = 1; ctx.strokeRect(r.x + 0.5, r.y + 0.5, r.w - 1, r.h - 1);
  text(label, r.x + r.w / 2, r.y + r.h / 2 + 0.5, 7, on ? '#ffd25a' : '#7ad3f0', 'center', SMALL, null); ctx.font = `7px ${SMALL}`; const tw = ctx.measureText(label).width; ctx.fillStyle = on ? '#ffd25a' : '#7ad3f0'; ctx.fillRect(r.x + r.w / 2 - tw / 2, r.y + r.h - 3, tw, 1);
  if (on && G.padActive) { ctx.strokeStyle = `rgba(122,211,240,${0.55 + 0.45 * Math.sin(G.t / 8)})`; ctx.lineWidth = 2; ctx.strokeRect(r.x - 2, r.y - 2, r.w + 4, r.h + 4); ctx.lineWidth = 1; } }
function drawShopLinks() {
  linkBox(SHOP_RECT, SHOP_COPY.shop, G.menuI === MENU.length || overRect(SHOP_RECT)); btn(SHOP_RECT.x - 2, SHOP_RECT.y - 2, SHOP_RECT.w + 4, SHOP_RECT.h + 4, () => { G.menuI = MENU.length; shopLink('shop', 'menu'); });
  linkBox(DEVS_RECT, SHOP_COPY.devs, G.menuI === MENU.length + 1 || overRect(DEVS_RECT)); btn(DEVS_RECT.x - 2, DEVS_RECT.y - 2, DEVS_RECT.w + 4, DEVS_RECT.h + 4, () => { G.menuI = MENU.length + 1; shopLink('for-devs', 'menu'); });
}
// tooltip for the Shop link (focus by keyboard/controller, or mouse hover; the canvas title attribute carries it too)
function shopTip() { panel(98, 299, 208, 19, '#0c0a1c', '#7ad3f0'); const [a, b] = splitAt(SHOP_COPY.shopTitle, 'is '); text(a, 202, 304, 6, '#fff6e0', 'center', SMALL, null); text(b, 202, 313, 6, '#fff6e0', 'center', SMALL, null); }
const splitAt = (s, w) => { const i = s.indexOf(w); return i < 0 ? [s, ''] : [s.slice(0, i + w.length).trimEnd(), s.slice(i + w.length)]; };
function wrapText(s, maxW, size) { ctx.font = `${size}px ${SMALL}`; const out = []; let line = ''; for (const w of s.split(' ')) { const t = line ? line + ' ' + w : w; if (ctx.measureText(t).width > maxW && line) { out.push(line); line = w; } else line = t; } if (line) out.push(line); return out; }
function nudgeKey(k) { const N = G.nudge; if (!N) return;
  if (k === 'left' || k === 'right' || k === 'up' || k === 'down') { N.i = 1 - N.i; sfx('select'); return; }
  if (k === 'back') { G.nudge = null; sfx('select'); return; }
  if (k === 'ok') { G.nudge = null; sfx('confirm'); if (N.i === 0) shopLink('shop', 'results'); } }
function drawNudge() {
  const N = G.nudge, B = NUDGE_BOX; regions.length = 0; // modal: only its two buttons take taps
  panel(B.x, B.y, B.w, B.h, '#1c1440', '#7ad3f0'); wrapText(SHOP_COPY.nudge, B.w - 28, 8).forEach((l, j) => text(l, B.x + B.w / 2, B.y + 14 + j * 14, 8, '#fff6e0', 'center', SMALL, null));
  [SHOP_COPY.visit, SHOP_COPY.notNow].forEach((l, j) => { const r = NUDGE_BTNS[j], on = N.i === j; panel(r.x, r.y, r.w, r.h, on ? '#3a2060' : '#121a36', on ? '#ffd25a' : '#4a4f8c'); text(l, r.x + r.w / 2, r.y + r.h / 2 + 0.5, 8, on ? '#ffd25a' : '#fff6e0', 'center', SMALL, null);
    if (on && G.padActive) { ctx.strokeStyle = `rgba(122,211,240,${0.55 + 0.45 * Math.sin(G.t / 8)})`; ctx.lineWidth = 2; ctx.strokeRect(r.x - 3, r.y - 3, r.w + 6, r.h + 6); ctx.lineWidth = 1; }
    btn(r.x - 2, r.y - 2, r.w + 4, r.h + 4, () => { N.i = j; nudgeKey('ok'); }); });
}
cv.addEventListener('pointermove', (e) => { const r = cv.getBoundingClientRect(); G.hover = { x: (e.clientX - r.left) * (W / r.width), y: (e.clientY - r.top) * (H / r.height) };
  const t = G.scr === 'menu' && overRect(SHOP_RECT) ? SHOP_COPY.shopTitle : ''; if (cv.title !== t) cv.title = t; cv.style.cursor = G.scr === 'menu' && (overRect(SHOP_RECT) || overRect(DEVS_RECT)) ? 'pointer' : ''; });
cv.addEventListener('pointerleave', () => { G.hover = null; cv.title = ''; });
function drawEnd(title, sub, col) { ctx.fillStyle = '#120a1e'; ctx.fillRect(0, 0, W, H); text(title, 320, 120, 26, col); sub.forEach((s, i) => text(s, 320, 170 + i * 20, 9, '#fff6e0')); if (Math.floor(G.t / 30) % 2) text('PRESS START / TAP', 320, 320, 10, '#9ab0d4'); btn(0, 0, W, H, () => menuKey('ok')); }
// ---------------- CONTROLLER + SETTINGS ----------------
// Rows: settings (sound, effects, vibration), the 8 remappable actions for the shown glyph family, reset, back.
const FAMS = ['ps', 'xbox', 'generic'], FAM_TAB = { ps: 'PS', xbox: 'XBOX', generic: 'GENERIC' };
const padsRows = () => [{ id: 'sound' }, { id: 'fx' }, { id: 'vibe' }, { id: 'tsp' }, ...PAD_ACTIONS.map((a) => ({ id: 'map', a })), { id: 'reset' }, { id: 'back' }];
function padsKey(k) {
  const R = padsRows(), n = R.length, row = R[G.padsI];
  if (G.remap) { if (k === 'back') { G.remap = null; toast('REMAP CANCELLED', 90); } return; }
  if (k === 'up') { G.padsI = (G.padsI + n - 1) % n; sfx('select'); return; } if (k === 'down') { G.padsI = (G.padsI + 1) % n; sfx('select'); return; }
  if (k === 'back') { sfx('confirm'); go('menu'); return; }
  const dir = k === 'left' ? -1 : k === 'right' ? 1 : k === 'ok' ? 1 : 0; if (!dir) return;
  if (row.id === 'sound') { unlock(); cycleVolume(); syncMuteBtn(); }
  else if (row.id === 'fx') { G.fxPref = FX_PREFS[(FX_PREFS.indexOf(G.fxPref) + (dir > 0 ? 1 : FX_PREFS.length - 1)) % FX_PREFS.length]; lsSet('mb.fx', G.fxPref); }
  else if (row.id === 'vibe') { G.vibe = !G.vibe; lsSet('mb.vibe', G.vibe); if (G.vibe) padRumble({ type: 'hit' }); }
  else if (row.id === 'tsp') { G.tsp = !G.tsp; lsSet('mb.tsp', G.tsp); if (!G.tsp) tmacro.cancel(); fit(); layoutPad(); }
  else if (row.id === 'map') { if (k !== 'ok') { G.padsFam = FAMS[(FAMS.indexOf(G.padsFam) + FAMS.length + dir) % FAMS.length]; sfx('select'); return; }
    if (!PM.count()) { toast('CONNECT A CONTROLLER TO REMAP (PRESS ANY BUTTON ON IT)', 150); return; }
    G.remap = { a: row.a, fam: G.padsFam, t0: G.t }; sfx('confirm'); return; }
  else if (row.id === 'reset') { if (k !== 'ok') return; padMaps[G.padsFam] = resetMap(LS(), G.padsFam); sfx('confirm'); toast(`${FAM_TAB[G.padsFam]} BUTTONS RESET TO DEFAULT`, 120); }
  else if (row.id === 'back' && k === 'ok') { sfx('confirm'); go('menu'); return; }
  sfx('select');
}
function drawPads() {
  ctx.fillStyle = '#120a1e'; ctx.fillRect(0, 0, W, H); text('CONTROLLER + SETTINGS', 320, 18, 14, '#ffd25a');
  const R = padsRows(), fam = G.padsFam, m = padMap(fam), on = (i) => i === G.padsI, hot = G.padActive;
  const row = (i, x, y, w, l, v, vcol = '#ffd25a') => { panel(x, y, w, 22, on(i) ? '#3a2060' : '#121a36', on(i) ? '#ffd25a' : '#4a4f8c'); if (on(i) && hot) { ctx.strokeStyle = `rgba(122,211,240,${0.55 + 0.45 * Math.sin(G.t / 8)})`; ctx.lineWidth = 2; ctx.strokeRect(x - 2, y - 2, w + 4, 26); ctx.lineWidth = 1; }
    text(l, x + 8, y + 11, 7, '#fff6e0', 'left', SMALL, null); if (v != null) text(v, x + w - 8, y + 11, 7, vcol, 'right', SMALL, null); btn(x, y, w, 22, () => { G.padsI = i; padsKey('ok'); }); };
  // left column: connected pads + settings
  text('CONNECTED', 24, 44, 7, '#9ab0d4', 'left', SMALL, null);
  for (let s = 0; s < 2; s++) { const f = PM.family(s), gp = PM.pad(s); text(`P${s + 1}: ${f ? FAMILY_NAME[f] : 'none'}${gp?.mapping === 'standard' || !gp ? '' : ' (non-standard mapping)'}`, 24, 58 + s * 13, 7, f ? '#3ec46a' : '#6a7aa4', 'left', SMALL, null); }
  text('Pad 2 plays P2 in VERSUS 2P (local 1v1).', 24, 86, 6, '#9ab0d4', 'left', SMALL, null);
  row(0, 20, 98, 280, 'SOUND', isMuted() ? 'MUTED' : `${Math.round(getVolume() * 100)}%`);
  row(1, 20, 126, 280, 'EFFECTS', G.fxPref === 'auto' ? `AUTO (${FX() === 'full' ? 'FULL' : 'LOW'})` : G.fxPref.toUpperCase());
  row(2, 20, 154, 280, 'VIBRATION (PAD RUMBLE + PHONE)', G.vibe ? 'ON' : 'OFF', G.vibe ? '#3ec46a' : '#ff5a5a');
  row(3, 20, 182, 280, 'TOUCH SPECIAL BUTTONS (SHOT, RUSH...)', G.tsp ? 'ON' : 'OFF', G.tsp ? '#3ec46a' : '#ff5a5a');
  row(R.length - 2, 20, 210, 280, `RESET ${FAM_TAB[fam]} BUTTONS TO DEFAULT`, null);
  row(R.length - 1, 20, 238, 280, 'BACK', null);
  text('Move: D-pad or left stick (8-way).', 24, 270, 7, '#9ab0d4', 'left', SMALL, null);
  text('OPTIONS / MENU pauses a fight.', 24, 284, 7, '#9ab0d4', 'left', SMALL, null);
  // right column: mapping for the shown family
  const tabs = FAMS.map((f, i) => { const x = 330 + i * 96; panel(x, 34, 90, 18, f === fam ? '#3a2060' : '#121a36', f === fam ? '#ffd25a' : '#4a4f8c'); text(FAM_TAB[f], x + 45, 43, 7, f === fam ? '#ffd25a' : '#9ab0d4', 'center', SMALL, null); btn(x, 34, 90, 18, () => { G.padsFam = f; }); return f; }); void tabs;
  PAD_ACTIONS.forEach((a, j) => { const i = 4 + j, y = 60 + j * 27, x = 330, w = 286;
    row(i, x, y, w, ACTION_NAME[a], null); if (G.remap?.a === a) text('PRESS A BUTTON...', x + w - 8, y + 11, 7, '#ff5aa8', 'right', SMALL, null); else drawGlyph(fam, m[a], x + w - 22, y + 11, 7); });
  text(G.remap ? 'Press the new button on the controller. OPTIONS / MENU cancels.' : 'Select an action, then press the button you want. Left/right: glyph set.', 330 + 143, 284, 6, G.remap ? '#ff5aa8' : '#9ab0d4', 'center', SMALL, null);
  text('Saved on this device, separately for PS, Xbox and other pads.', 330 + 143, 296, 6, '#6a7aa4', 'center', SMALL, null);
}
function drawControllerTable(y0) {
  text('CONTROLLER (Bluetooth or USB, PS and Xbox style pads)', 30, y0, 8, '#ffd25a', 'left', SMALL, null);
  const ps = padMap('ps'), xb = padMap('xbox');
  PAD_ACTIONS.forEach((a, i) => { const x = 30 + (i % 4) * 150, y = y0 + 16 + Math.floor(i / 4) * 20; drawGlyph('ps', ps[a], x + 8, y, 7); drawGlyph('xbox', xb[a], x + 30, y, 7); text(ACTION_SHORT[a], x + 44, y, 7, '#fff6e0', 'left', SMALL, null); });
  ctx.font = `7px ${SMALL}`; let x = glyphRow('ps', [[0, '/']], 30, y0 + 56, 6, 7, '#9ab0d4'); x = glyphRow('xbox', [[0, 'confirm']], x - 6, y0 + 56, 6, 7, '#9ab0d4');
  x = glyphRow('ps', [[1, '/']], x, y0 + 56, 6, 7, '#9ab0d4'); x = glyphRow('xbox', [[1, 'back']], x - 6, y0 + 56, 6, 7, '#9ab0d4');
  x = glyphRow('ps', [[9, '/']], x, y0 + 56, 6, 7, '#9ab0d4'); x = glyphRow('xbox', [[9, 'pause']], x - 6, y0 + 56, 6, 7, '#9ab0d4');
  text('D-pad or left stick moves (diagonals work for rolls)  ·  remap buttons in CONTROLLER + SETTINGS', 30, y0 + 72, 7, '#9ab0d4', 'left', SMALL, null);
}
function drawHelp() {
  ctx.fillStyle = '#120a1e'; ctx.fillRect(0, 0, W, H); text('HOW TO PLAY', 320, 22, 14, '#ffd25a');
  const L = ['P1 KEYS: WASD move/jump/crouch   F light punch  G heavy punch   V light kick  B heavy kick', 'P2 KEYS: arrows   K LP   L HP   , LK   . HK     (1P can use either set)', 'HOLD BACK to block. Crouch-block lows; stand-block jump attacks.', 'THROW: forward + HP when close (unblockable)', 'SPECIALS (facing right): D,DF,F+P shot  B,F+K rush  D,D+P launcher  D,D+K low slide  D,DB,B+P overhead', 'SUPER: full BAG METER, then D,DF,F+K.   STRINGS: tap normals in rhythm (each fighter has 2)', 'CANCELS: light normals, crouch HP and string hits cancel into specials. MOVE LIST: I key / pause', 'COMBO TRAINER (menu): dummy, input display, step checkmarks. No KIBBLE.', 'Best of 3 rounds, 99 sec. Win the match, then PUNCHLINE TIME:', '   D, D + HK within 3 sec for a RUG PULL finisher (cartoon, no gore)', 'TOUCH: stick + JUMP, LP HP LK HK. Tap SHOT RUSH OVER RISE SLIDE SUPER for specials.', 'P = pause, M = mute, Esc = back'];
  L.forEach((s, i) => text(s, 30, 44 + i * 16, 8, '#fff6e0', 'left', SMALL, null)); drawControllerTable(44 + L.length * 16 + 4); btn(0, 0, W, H, () => go('menu'));
}
// ---------------- move list + combo trainer ----------------
// Everything shown here is generated from the real move data (moves.js moveList/drills), never typed by hand.
const TOK_COL = { LP: '#3a7ac8', HP: '#c8282e', LK: '#3ec46a', HK: '#c99a1e', P: '#7a5ad8', K: '#2a9d8f', SP: '#ff5aa8' };
const DIRV = { U: [0, -1], D: [0, 1], F: [1, 0], B: [-1, 0], UF: [1, -1], UB: [-1, -1], DF: [1, 1], DB: [-1, 1] };
const NUMTOK = { 1: 'DB', 2: 'D', 3: 'DF', 4: 'B', 5: 'N', 6: 'F', 7: 'UB', 8: 'U', 9: 'UF' };
function drawTokens(toks, x, y, s = 14, dry = false) { let cx = x;
  for (const t of toks) { const box = DIRV[t] || t === 'N' || TOK_COL[t], w = box ? s : t === 'xx' ? 14 : 8;
    if (!dry) {
      if (DIRV[t] || t === 'N') { ctx.fillStyle = '#4a4f8c'; ctx.fillRect(cx, y - s / 2, s, s); ctx.fillStyle = '#1c2046'; ctx.fillRect(cx + 1, y - s / 2 + 1, s - 2, s - 2); const c0 = cx + s / 2;
        if (t === 'N') { ctx.fillStyle = '#9ab0d4'; ctx.fillRect(Math.round(c0 - 2), Math.round(y - 2), 4, 4); }
        else { const [vx, vy] = DIRV[t], n = Math.hypot(vx, vy), ux = vx / n, uy = vy / n, L = s * 0.3, h = s * 0.2, hx = c0 + ux * L, hy = y + uy * L; ctx.strokeStyle = '#ffd25a'; ctx.lineWidth = 2; ctx.lineCap = 'square'; ctx.beginPath(); ctx.moveTo(c0 - ux * L, y - uy * L); ctx.lineTo(hx, hy); ctx.moveTo(hx + h * (-ux + uy), hy + h * (-uy - ux)); ctx.lineTo(hx, hy); ctx.lineTo(hx + h * (-ux - uy), hy + h * (-uy + ux)); ctx.stroke(); } }
      else if (TOK_COL[t]) { ctx.fillStyle = '#0c0a18'; ctx.beginPath(); ctx.arc(cx + s / 2, y, s / 2, 0, 7); ctx.fill(); ctx.fillStyle = TOK_COL[t]; ctx.beginPath(); ctx.arc(cx + s / 2, y, s / 2 - 1, 0, 7); ctx.fill(); text(t, cx + s / 2 + 0.5, y + 0.5, t.length > 1 ? Math.max(5, Math.round(s * 0.36)) : 7, '#fff', 'center', FONT, null); }
      else text(t, cx + w / 2, y, t === 'xx' ? 6 : 8, '#9ab0d4', 'center', FONT, null); }
    cx += w + 2; }
  return cx - x - 2; }
const ML = { i: 0, from: 'select' };
function openMoveList(id, from) { ML.i = Math.max(0, ROSTER.findIndex((c) => c.id === id)); ML.from = from; go('movelist'); }
function closeMoveList() { if (ML.from === 'pause') return go('fight'); G.sel[0] = ML.i; G.skinIdx[0] = 0; go('select'); }
const mlCanTrain = () => ML.from !== 'pause' || G.mode === 'trainer';
function mlNav(d) { ML.i = (ML.i + ROSTER.length + d) % ROSTER.length; sfx('select'); }
const GROUP_TAG = { SPECIALS: ['SPECIAL', '#3a7ac8'], SUPER: ['SUPER', '#ff5aa8'], STRINGS: ['STRING', '#3ec46a'], CANCELS: ['CANCEL', '#e3b341'], BASICS: ['BASIC', '#6a6f9c'] };
function drawMoveList() {
  const c = ROSTER[ML.i], rows = moveList(c), k = kitFor(c);
  ctx.drawImage(stageCanvas(c.stage), 0, 0); ctx.fillStyle = 'rgba(6,4,20,.88)'; ctx.fillRect(0, 0, W, H);
  panel(8, 6, 39, 34, '#1c2046', '#4a4f8c'); portrait(c, 8, 6, 1.3, 'base');
  text(c.name.toUpperCase(), 56, 16, 12, '#ffd25a', 'left'); text(`MOVE LIST  ·  ${k.style.toUpperCase()}  ·  ${ML.i + 1}/${ROSTER.length}  ·  inputs shown facing right`, 56, 33, 7, '#9ab0d4', 'left', SMALL, null);
  const y0 = 45, rh = 25; G.mlTap = [];
  rows.forEach((r, j) => { const y = y0 + j * rh, [tag, col] = GROUP_TAG[r.group];
    ctx.fillStyle = j % 2 ? 'rgba(255,255,255,.04)' : 'rgba(255,255,255,.09)'; ctx.fillRect(6, y, 628, rh - 2);
    ctx.fillStyle = col; ctx.fillRect(8, y + 4, 56, 14); text(tag, 36, y + 11.5, 6, '#fff', 'center', FONT, null);
    text(r.name.toUpperCase(), 72, y + 8, 8, r.group === 'SUPER' ? '#ff5aa8' : '#fff6e0', 'left'); ctx.font = `8px ${FONT}`; const nw = ctx.measureText(r.name.toUpperCase()).width;
    if (r.isNew) { ctx.fillStyle = '#c8282e'; ctx.fillRect(76 + nw, y + 2, 24, 11); text('NEW', 88 + nw, y + 8, 6, '#fff', 'center', FONT, null); }
    text(r.note, 72, y + 18, 7, '#9ab0d4', 'left', SMALL, null);
    if (r.group !== 'CANCELS') { const tw = drawTokens(r.input, 352, y + 11, 14), sb = TOUCH() && G.tsp ? slotButton(r.slot) : null;
      if (sb) { const cx = 352 + tw + 8, cw = 40; text('or tap', cx, y + 11, 6, '#9ab0d4', 'left', SMALL, null); ctx.fillStyle = BUTTON_TONE[sb.id]; ctx.fillRect(cx + 28, y + 4, cw, 14); ctx.fillStyle = 'rgba(255,255,255,.35)'; ctx.fillRect(cx + 28, y + 4, cw, 1); text(sb.label, cx + 28 + cw / 2, y + 11.5, 6, '#fff', 'center', FONT, null); (G.mlTap ||= []).push(sb.label); }
      text(r.dmg != null ? `${r.dmg} DMG` : '', 630, y + 8, 7, '#ffd25a', 'right', FONT, null);
      text(r.hits ? `${r.hits} hits` : r.startup != null ? `${r.startup}f startup` : '', 630, y + 18, 7, '#9ab0d4', 'right', SMALL, null); }
    else drawTokens(['LP', 'xx', ...r.input.filter((t) => t !== 'xx')], 352, y + 8, 12); });
  const bb = (x, w, label, fn, hot) => { panel(x, 320, w, 26, hot ? '#3a2060' : '#121a36', hot ? '#ffd25a' : '#4a4f8c'); text(label, x + w / 2, 333, 8, hot ? '#ffd25a' : '#fff6e0'); btn(x - 2, 316, w + 4, 34, fn); };
  bb(8, 70, '< PREV', () => mlNav(-1)); bb(86, 70, 'NEXT >', () => mlNav(1));
  const mf = curFam(); if (G.padActive && mf) { ctx.font = `6px ${SMALL}`; let x = glyphRow(mf, [[4, ''], [5, 'FIGHTER'], ...(mlCanTrain() ? [[3, 'TRAINER']] : []), [1, 'BACK']], 14, 307, 5, 6, '#9ab0d4'); text('|', x - 4, 307, 6, '#4a4f8c', 'left', SMALL, null); glyphRow(mf, mapPairs(mf), x + 4, 307, 5, 6, '#fff6e0'); }
  else text(`A/D or arrows: fighter  ·  ${mlCanTrain() ? 'T: combo trainer  ·  ' : ''}Esc: back`, 320, 307, 7, '#9ab0d4', 'center', SMALL, null); // bottom-centre stays clear for the Inu Verse guest pill
  if (mlCanTrain()) bb(432, 104, 'TRAINER', () => startTrainer(c.id), true);
  bb(548, 84, ML.from === 'pause' ? 'RESUME' : 'BACK', closeMoveList);
}
// Combo Trainer: a fight vs a dummy that never attacks. Frozen timer, 9999 HP dummy, no KO, no $KIBBLE, no rank.
function trainerDummy(id) { return id === 'sealbert' ? 'boomer' : 'sealbert'; }
function trainerMatch() { const id = G.p1, m = makeMatch(id, G.p2, { o1: { skin: G.skin?.[0] || 'base' }, o2: { skin: 'base', hp: 9999 }, seed: 7, stage: byId(id).stage });
  m.phase = 'fight'; m.pt = 0; m.banner = null; m.events.length = 0; m.f[0].x = 250; m.f[1].x = 310; return m; }
function startTrainer(id) { G.mode = 'trainer'; G.p1 = id; G.p2 = trainerDummy(id); G.skin = G.skin || ['base', 'base']; const keep = G.tr?.p1 === id ? G.tr.i : 0;
  G.tr = { p1: id, list: drills(byId(id)), i: keep, demo: null, hist: [], quiet: 0, doneT: 0 }; trainerReset(); G.paused = false; G.fx = []; go('fight'); music(G.match.stage); }
function trainerReset(demo = false) { const T = G.tr; G.match = trainerMatch(); const old = T.tracker; T.tracker = new ComboTracker(T.list[T.i]); if (old && old.drill === T.list[T.i]) { T.tracker.clears = old.clears; T.tracker.best = old.best; }
  T.demo = demo ? new DrillDriver(T.list[T.i], 0, 2) : null; T.quiet = 0; T.doneT = 0; G.fx = []; }
function trainerPick(d) { const T = G.tr; T.i = (T.i + T.list.length + d) % T.list.length; T.tracker = null; trainerReset(); sfx('select'); }
function updateTrainer() {
  const m = G.match, T = G.tr, d = T.list[T.i], tr = T.tracker;
  const i0 = T.demo ? T.demo.next(m) : pads[0];
  if (d.superMeter && m.f[0].combo === 0 && m.f[0].st !== 'attack') m.f[0].meter = 100;
  step(m, [i0, {}]); m.timer = ROUND_FRAMES; m.f[1].hp = Math.max(m.f[1].hp, 9000); m.f[0].hp = m.f[0].maxHp;
  tr.feed(m.events, m); for (const ev of m.events) spawnFx(ev); m.events.length = 0;
  if (tr.done && T.demo) T.demo.done = true;
  if (T.demo?.done && (tr.done || T.demo.failed)) T.demo = null;
  // input display: one row per change of stick direction / held buttons
  const dir = NUMTOK[relDir(i0, m.f[0].face)], btns = ['lp', 'hp', 'lk', 'hk'].filter((b) => i0[b]).map((b) => b.toUpperCase()), key = dir + btns.join(), h = T.hist[0];
  if (h && h.key === key) h.n++; else { T.hist.unshift({ key, dir, btns, n: 1 }); T.hist.length = Math.min(T.hist.length, 10); }
  const busy = m.f[0].st !== 'idle' && m.f[0].st !== 'crouch' && m.f[0].st !== 'walk' || m.f[1].st !== 'idle' || m.proj.length; T.quiet = busy ? 0 : T.quiet + 1;
  if (tr.done) { if (++T.doneT > 90 && T.quiet > 20) trainerReset(); }
  else if (T.quiet > 90 && (Math.abs(m.f[0].x - m.f[1].x) > 170 || m.f[1].x < 60 || m.f[1].x > 580)) trainerReset(); // walked away / cornered: back to start spacing
}
function relDir(inp, face) { const f = face > 0 ? inp.r : inp.l, b = face > 0 ? inp.l : inp.r; return inp.d ? (f ? 3 : b ? 1 : 2) : inp.u ? (f ? 9 : b ? 7 : 8) : f ? 6 : b ? 4 : 5; }
function trainerHud(m) {
  const T = G.tr, d = T.list[T.i], tr = T.tracker, n = d.steps.length;
  panel(8, 6, 540, 66, 'rgba(14,18,44,.9)', '#4a4f8c');
  const sb = (x, y, w, h, label, fn) => { panel(x, y, w, h, '#1c2046', '#4a4f8c'); text(label, x + w / 2, y + h / 2 + 0.5, 8, '#fff6e0'); btn(x - 3, y - 3, w + 6, h + 6, fn); };
  sb(12, 10, 24, 20, '<', () => trainerPick(-1)); sb(520, 10, 24, 20, '>', () => trainerPick(1));
  text(`DRILL ${T.i + 1}/${T.list.length}: ${d.name.toUpperCase()}`, 278, 20, 8, '#ffd25a');
  const s = 13, ws = d.steps.map((st) => drawTokens(st.tokens, 0, 0, s, true) + 10), tot = ws.reduce((a, b) => a + b, 0) + (n - 1) * 16; let x = 278 - tot / 2;
  d.steps.forEach((st, j) => { const done = j < tr.prog, cur = j === tr.prog && !tr.done, w = ws[j];
    panel(x, 34, w, 20, done ? '#1f5a3a' : '#1c2046', done ? '#3ec46a' : cur ? (m.tick % 30 < 15 ? '#ffd25a' : '#a07a1e') : '#4a4f8c'); drawTokens(st.tokens, x + 5, 44, s);
    if (done) { ctx.strokeStyle = '#3ec46a'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(x + w - 6, 31); ctx.lineTo(x + w - 2, 35); ctx.lineTo(x + w + 5, 26); ctx.stroke(); }
    if (j < n - 1) text(d.steps[j + 1].move === 'super' || d.steps[j + 1].motion ? 'xx' : '>', x + w + 8, 44, 6, '#9ab0d4', 'center', FONT, null); x += w + 16; });
  const msg = tr.done ? [`COMBO COMPLETE!  ${tr.hits} HITS  ${tr.dmg} DMG`, '#3ec46a'] : T.demo ? ['WATCH: SHOW ME demo', '#7ad3f0'] : tr.dropped ? ['DROPPED: TRY AGAIN', '#ff7a4a'] : tr.prog ? [`STEP ${tr.prog}/${n}  ${tr.hits} HITS  ${tr.dmg} DMG`, '#ffd25a'] : [d.superMeter ? 'BAG METER KEPT FULL FOR THIS DRILL' : 'DO THE INPUTS ON THE DUMMY', '#fff6e0'];
  const cs = d.steps[tr.prog], tb = TOUCH() && G.tsp && cs && !tr.done && !T.demo ? slotButton(cs.move) : null; G.trTap = tb ? tb.label : null;
  text(msg[0] + (tb ? '  ·  OR TAP ' + tb.label : ''), 278, 63, 7, msg[1]); text(`CLEARS ${tr.clears}`, 540, 63, 6, '#9ab0d4', 'right', FONT, null);
  sb(558, 40, 76, 20, 'SHOW ME', () => trainerReset(true)); sb(558, 66, 76, 20, 'RESET', () => trainerReset()); sb(558, 92, 76, 20, 'MOVES', () => { G.paused = true; openMoveList(G.p1, 'pause'); });
  panel(8, 82, 66, 10 * 13 + 14, 'rgba(14,18,44,.85)', '#4a4f8c'); text('INPUT', 41, 89, 6, '#9ab0d4', 'center', FONT, null);
  T.hist.forEach((h, j) => { const y = 102 + j * 13; text(String(Math.min(99, h.n)), 24, y, 6, j ? '#9ab0d4' : '#fff6e0', 'right', FONT, null); drawTokens([h.dir, ...h.btns], 27, y, 11); });
  if (m.f[0].combo >= 2) text(`${m.f[0].combo} HITS`, 320, 96, 12, '#ffd25a');
  text('COMBO TRAINER · the dummy never attacks · no $KIBBLE, no rank' + (TOUCH() ? '' : ' · Q/E drill  R reset  T show me'), TOUCH() ? 346 : 320, 352, 6, '#9ab0d4', 'center', SMALL, null);
}
async function shopAct(i) {
  if (i < K.SHOP.length) { const it = K.SHOP[i]; if (K.mode !== 'live' && K.mode !== 'demo') { G.msg = K.SOON_MSG; return; } if (!K.wallet.address) { G.msg = 'Connect a wallet first'; return; } const r = await K.wallet.buy({ itemId: it.id }); G.msg = r.ok ? `Bought ${it.name}! sig ${String(r.signature).slice(0, 14)}` : `${r.error === K.SOON_MSG ? '' : 'Failed: '}${r.error}`; if (r.ok) sfx('coin'); }
  else if (i === K.SHOP.length) { if (K.wallet.address) await K.wallet.disconnect(); else { try { await K.wallet.connect(); } catch (e) { G.msg = 'Wallet: ' + e.message; refreshOwned(); return; } } if (K.wallet.address && !K.wallet.simulated) K.loadShiba().catch(() => {}); G.msg = K.wallet.address ? (K.wallet.simulated ? 'DEMO wallet connected (fake 2,500 KIBBLE)' : 'Wallet signed in. Ranked wins now post to the prize board.') : 'Disconnected'; }
  else { const r = await K.wallet.burn(100000, 'respect'); G.msg = r.ok ? 'Burned 100,000 KIBBLE (destroyed, optional). Respect.' : `${r.error}`; }
  refreshOwned();
}
// President's Vault (treasury, K.TREASURY) shown as a real link on the shop screen: canvas text can't be clicked
const vaultLink = document.getElementById('vaultLink'); let vaultAt = null;
vaultLink.href = `https://solscan.io/account/${K.TREASURY}`; vaultLink.textContent = `President's Vault: ${K.TREASURY.slice(0, 4)}\u2026${K.TREASURY.slice(-4)}`;
function syncVaultLink() { const show = G.scr === 'shop' && !!vaultAt; if (vaultLink.hidden === show) vaultLink.hidden = !show; if (!show) { vaultAt = null; return; }
  const r = cv.getBoundingClientRect(), s = r.width / W; vaultLink.style.left = r.left + vaultAt.x * s + 'px'; vaultLink.style.top = r.top + vaultAt.y * s + 'px'; vaultLink.style.fontSize = Math.max(9, 7 * s) + 'px'; vaultAt = null; }
function drawShop() {
  ctx.drawImage(stageCanvas('mall'), 0, 0); ctx.fillStyle = 'rgba(6,4,20,.78)'; ctx.fillRect(0, 0, W, H); text('SKIN SHOP', 320, 20, 16, '#ffd25a');
  text(K.mode === 'demo' ? 'DEMO MODE (?demo=1): fake KIBBLE, nothing real' : K.mode === 'live' ? 'LIVE $KIBBLE via Phantom' : K.SOON_MSG, 320, 40, 7, '#ff5aa8');
  const items = [...K.SHOP.map((s) => [`${s.name}  ${s.price} KIBBLE${G.owned.includes(s.id) ? '  (OWNED)' : ''}`, s]), [K.wallet.address ? `DISCONNECT ${K.wallet.address.slice(0, 4)}..${K.wallet.address.slice(-4)}` : 'CONNECT WALLET'], ['OPTIONAL: BURN 100,000 KIBBLE (destroys it)']];
  items.forEach(([n], i) => { const y = 70 + i * 34, on = G.shopI === i; panel(30, y - 13, 290, 26, on ? '#3a2060' : '#121a36', on ? '#ffd25a' : '#4a4f8c'); text(n, 40, y, 7, '#fff6e0', 'left'); btn(30, y - 13, 290, 26, () => { G.shopI = i; shopAct(i); }); });
  const it = K.SHOP[Math.min(G.shopI, K.SHOP.length - 1)], f = K.computeFees(K.toBase(it.price));
  panel(340, 58, 270, 150, '#121a36'); text(`${it.price} KIBBLE, 2% fee included:`, 350, 72, 7, '#ffd25a', 'left');
  [["President's Vault 1%", f.treasury, 'BzLY…TNGJ'], ['Daily pool 0.25%', f.daily, ''], ['Weekly pool 0.5%', f.weekly, ''], ['Monthly pool 0.25%', f.monthly, '']].forEach(([n, v, a], j) => text(`${n}: ${K.fromBase(v)} ${a}`, 350, 92 + j * 16, 7, '#fff6e0', 'left', SMALL, null));
  vaultAt = { x: 350, y: 166 }; // President's Vault: BzLY…TNGJ, an HTML link (Solscan, new tab) laid over the canvas here; see syncVaultLink()
  const P = K.poolsUi(); text(`${K.mode === 'demo' ? 'Demo pools' : 'Live pools'}: D ${P.daily.toFixed(2)}  W ${P.weekly.toFixed(2)}  M ${P.monthly.toFixed(2)}`, 350, 194, 6, '#3fb6a8', 'left', SMALL, null);
  drawSprite(byId('inu'), 'idle', it.id, 400, 340, 1.6, 1); drawSprite(byId('croakley'), 'idle', it.id, 460, 340, 1.6, 1); drawSprite(byId('moneymew'), 'idle', it.id, 520, 340, 1.6, -1);
  text(`BALANCE: ${G.bal ?? '-'} KIBBLE   HOLDER: ${G.holder ? 'YES (alts unlocked)' : 'no (needs 1000)'}`, 30, 250, 7, '#fff6e0', 'left', SMALL, null);
  // ranked board
  panel(30, 266, 290, 84, '#121a36', '#4a4f8c');
  if (K.mode === 'demo') { const lb = K.leaderboard(), me = lb.find((e) => e.you), pool = P.weekly;
    text(`DEMO LADDER (fake prizes)`, 36, 276, 6, '#ffd25a', 'left', SMALL, null);
    lb.slice(0, 4).concat(me.rank > 4 ? [me] : []).forEach((e, j) => text(`#${e.rank} ${e.name.padEnd(13)} ${e.rating}  prize ${K.prizeFor(e.rank, pool)}`, 36, 290 + j * 12, 6, e.you ? '#3ec46a' : '#fff6e0', 'left', SMALL, null)); }
  else { const lb = K.serverBoard || [], me = K.wallet.address;
    text(`WEEKLY PRIZE BOARD (wallet-signed, free entry, skill only)`, 36, 276, 6, '#ffd25a', 'left', SMALL, null);
    if (!lb.length) text('No ranked wins posted yet this week. Sign in and win!', 36, 292, 6, '#fff6e0', 'left', SMALL, null);
    lb.slice(0, 5).forEach((e, j) => text(`#${e.rank} ${e.wallet.slice(0, 4)}..${e.wallet.slice(-4)}  ${e.score}`, 36, 290 + j * 12, 6, e.wallet === me ? '#3ec46a' : '#fff6e0', 'left', SMALL, null)); }
  if (K.shiba) { const c = K.shiba.canvas(1.2); ctx.drawImage(c, 606 - c.width / 2, 318 - c.height); text(K.shiba.profile.name, 606, 326, 6, '#ffd25a', 'center', SMALL, null); }
  if (G.msg) text(G.msg, 320, 230, 7, '#3ec46a', 'center', SMALL, null); backBtn(() => go('menu'), 8, 6, 332);
}

// ---------------- loop ----------------
function update() {
  readPads(); G.t++; const scr = G.scr; if (G.toast && --G.toast.t <= 0) G.toast = null;
  if (scr === 'fight' && G.amb && !G.paused) ambientTick(G.amb, FX()); else if (scr === 'menu' && G.menuAmb) ambientTick(G.menuAmb, FX());
  if (scr !== 'fight') { updateMenus(scr); return; }
  updateFight();
}
function updateMenus(scr) {
  const G2 = { scr }; if (G2.scr !== G.scr) return;
  if (G.nudge) { if (edge(0, 'l') || edge(0, 'u')) nudgeKey('left'); if (edge(0, 'r') || edge(0, 'd')) nudgeKey('right'); if (edge(0, 'lp') || edge(0, 'hp')) nudgeKey('ok'); if (edge(0, 'lk')) nudgeKey('back'); return; }
  if (G.scr === 'menu') { if (edge(0, 'u')) menuKey('up'); if (edge(0, 'd')) menuKey('down'); if (edge(0, 'l')) menuKey('left'); if (edge(0, 'r')) menuKey('right'); if (edge(0, 'lp') || edge(0, 'hp')) menuKey('ok'); }
  else if (G.scr === 'online') { if (edge(0, 'u')) menuKey('up'); if (edge(0, 'd')) menuKey('down'); if (edge(0, 'lp') || edge(0, 'hp')) menuKey('ok'); }
  else if (G.scr === 'shop') { if (edge(0, 'u')) menuKey('up'); if (edge(0, 'd')) menuKey('down'); if (edge(0, 'lp')) menuKey('ok'); }
  else if ((G.scr === 'ladder' || G.scr === 'onlineres' || G.scr === 'gameover' || G.scr === 'ending' || G.scr === 'rankres') && G.t > 20 && (edge(0, 'lp') || edge(0, 'hp'))) menuKey('ok');
  else if (G.scr === 'title' && G.t > 10 && (edge(0, 'lp') || edge(0, 'hp'))) menuKey('ok');
  else if (G.scr === 'select') selectStep();
  else if (G.scr === 'pads') { if (edge(0, 'u')) padsKey('up'); if (edge(0, 'd')) padsKey('down'); if (edge(0, 'l')) padsKey('left'); if (edge(0, 'r')) padsKey('right'); if (edge(0, 'lp')) padsKey('ok'); }
  else if (G.scr === 'movelist') { if (edge(0, 'l')) mlNav(-1); if (edge(0, 'r')) mlNav(1); if (G.t > 10 && edge(0, 'lk')) closeMoveList(); }
}
function updateFight() {
  if (G.paused && G.mode !== 'online' && G.mode !== 'replay') pauseNav();
  if (G.mode === 'online') return updateOnline();
  if (G.mode === 'replay') return updateReplay();
  if (G.mode === 'trainer') { if (!G.paused) updateTrainer(); return; }
  if (G.scr === 'fight' && !G.paused) {
    const m = G.match, i0 = pads[0], i1 = G.mode === 'versus' ? pads[1] : cpuInput(m, 1, G.cpuLevel); step(m, [i0, i1]);
    for (const ev of m.events) spawnFx(ev); m.events.length = 0;
    if (m.phase === 'matchEnd' && m.pt === 1) music('win');
    if (m.phase === 'matchEnd' && m.pt > 170) matchOver();
  }
}
// ---------------- online 1v1 ----------------
const ONLINE = [['QUICK MATCH (CASUAL)', () => onPick('quick', false)], ['RANKED QUICK MATCH', () => onPick('quick', true)], ['CREATE PRIVATE ROOM', () => onPick('create', false)], ['CREATE RANKED ROOM', () => onPick('create', true)], ['JOIN ROOM CODE', () => { const c = (prompt('Room code') || '').trim().toUpperCase(); if (c) { G.joinCode = c; onPick('join', false); } }], ['BACK', () => go('menu')]];
function onPick(kind, ranked) { G.onKind = kind; G.onRanked = ranked; G.mode = 'online'; G.msg = ''; go('select'); }
async function startOnline() {
  G.p1 = ROSTER[G.sel[0]].id; const skin = G.owned[G.skinIdx[0]] || 'base'; go('lobby'); G.lobbyMsg = 'Contacting matchmaking...';
  let ranked = G.onRanked;
  try {
    if (G.onKind === 'join') { const r = await fetch(`${API}/api/pvp?action=room&code=${encodeURIComponent(G.joinCode)}`).then((x) => x.json()); if (!r.ok) throw new Error(r.reason || 'room not found'); ranked = r.room.ranked; }
    let session = null;
    if (ranked) { if (K.mode === 'demo') throw new Error('Ranked needs a real wallet (not ?demo=1)');
      if (!K.wallet.k?.session) { G.lobbyMsg = 'Ranked: approve the wallet sign-in (free, no transaction)'; await K.wallet.connect(); }
      session = K.wallet.k?.session; if (!session) throw new Error('wallet sign-in required for ranked'); }
    const s = new OnlineSession({ api: API, session, kind: G.onKind, ranked, char: G.p1, skin, code: G.joinCode, onState: (x) => { G.lobbyMsg = x.msg; if (x.state === 'ready' && G.scr === 'lobby') onlineReady(x); } });
    G.net = { s }; s.start().catch((e) => { G.lobbyMsg = 'Error: ' + e.message; });
  } catch (e) { G.lobbyMsg = 'Error: ' + e.message; G.net = null; }
}
function onlineReady(s) { const P = s.room.players; G.p1 = P[0].char; G.p2 = P[1].char; G.skin = [P[0].skin, P[1].skin]; G.vsT = 0; go('versus'); }
// ?clip=CODE: watch a verified clip (public /api/clips). Simulate silently to the highlight, then play it in real time.
async function startClip(id) {
  try { const r = await fetch(`${API}/api/pvp?action=clip&id=${encodeURIComponent(id)}`).then((x) => x.json()); if (!r.ok) throw new Error(r.reason || 'clip not found');
    const c = r.clip, m = clipMatch(c, makeMatch, clipRules(c, { makeMatch, step }) ?? undefined), pads = clipPads(c); // old clips replay under the rules they were played with
    for (let t = 0; t < c.highlight.from; t++) { const v = pads.next(); if (v.done) break; step(m, [decode(v.value[0]), decode(v.value[1])]); m.events.length = 0; }
    G.clip = { c, pads }; G.mode = 'replay'; G.match = m; G.p1 = c.players[0].char; G.p2 = c.players[1].char; G.fx = []; go('fight'); music(m.stage);
  } catch (e) { G.msg = 'Clip: ' + e.message; }
}
function updateReplay() {
  const m = G.match, C = G.clip; if (!C || G.paused) return;
  if (m.phase !== 'matchEnd') { const v = C.pads.next(); step(m, v.done ? [{}, {}] : [decode(v.value[0]), decode(v.value[1])]); }
  else step(m, [{}, {}]);
  for (const ev of m.events) spawnFx(ev); m.events.length = 0;
  if (m.phase === 'matchEnd' && m.pt > 170) { G.clip = null; G.mode = 'arcade'; go('menu'); }
}
function updateOnline() {
  const N = G.net, m = G.match, ls = N?.ls; if (!ls) return;
  for (const msg of N.s.drain()) ls.receive(msg);
  if (m.phase === 'matchEnd') { step(m, [{}, {}]); for (const ev of m.events) spawnFx(ev); m.events.length = 0; if (m.pt > 170) onlineEnd('done'); return; }
  if (ls.desync) return onlineEnd('desync');
  const pkt = ls.pushLocal(pads[0]); if (pkt) N.s.send(pkt);
  let n = 0; while (ls.ready() && n < 3) { const t = ls.tick, inp = ls.take(); N.rec?.add(t, encode(inp[0]), encode(inp[1])); step(m, inp); n++; for (const ev of m.events) spawnFx(ev); m.events.length = 0; const ck = ls.checkpoint(stateHash(m)); if (ck) N.s.send(ck);
    if (m.phase === 'matchEnd') { music('win'); N.report = resultReport(m); N.post = 'Verifying result with the server...'; N.s.report({ ...N.report, replay: N.rec ? { inputs: N.rec.inputs } : undefined }).then((r) => onlinePosted(r)).catch((e) => { N.post = 'Result not verified: ' + e.message; }); break; } }
  N.stall = n ? 0 : N.stall + 1;
  if (!n && N.s.peerMismatch) onlineEnd('mismatch'); else if (!n && (N.s.peerGone || N.s.silentFor() > DISCONNECT_MS)) onlineEnd('forfeit');
}
async function onlinePosted(r) { const N = G.net; if (!N) return;
  const say = (x) => { N.post = x.status === 'verified' ? (x.bracket ? `Verified by both players. Bracket result sent${x.clip ? ' + clip saved' : ''}` : x.recorded ? `Verified by both players. Ranked win posted: ${x.score} pts on the prize board` : `Verified by both players. ${x.reason || ''}`) : x.status === 'disputed' ? 'Reports differ: result NOT recorded' : (x.reason || 'Result pending'); };
  say(r); if (r.status !== 'pending') return;
  for (let i = 0; i < 15 && G.net === N; i++) { await new Promise((z) => setTimeout(z, 1000)); const q = await fetch(`${API}/api/pvp?action=room&code=${N.s.code}`).then((x) => x.json()).catch(() => null);
    const st = q?.room?.status; if (st === 'verified') { N.post = `Verified by both players.${N.s.room.pair ? (N.report.winner === N.s.side ? ' Bracket win sent to the bracket.' : ' Bracket loss.') : N.s.room.ranked ? (N.report.winner === N.s.side ? ' Ranked win posted by the server.' : ' Ranked loss.') : ' Casual match: no prizes.'}`; return; } if (st === 'disputed') { N.post = 'Reports differ: result NOT recorded'; return; } }
}
function onlineEnd(why) { const N = G.net; if (!N || N.ended) return; N.ended = why; N.s.leave(); go('onlineres'); }
function drawOnline() {
  ctx.drawImage(stageCanvas('pond'), 0, 0); ctx.fillStyle = 'rgba(6,4,20,.68)'; ctx.fillRect(0, 0, W, H); text('ONLINE 1V1', 320, 30, 20, '#ffd25a');
  text('Free to play. No bets, stakes or entry fees. Ranked = both wallets signed in.', 320, 54, 6, '#9ab0d4', 'center', SMALL, null);
  ONLINE.forEach(([n, fn], i) => { const y = 84 + i * 40, on = i === (G.onI || 0); panel(170, y - 15, 300, 30, on ? '#3a2060' : '#121a36', on ? '#ffd25a' : '#4a4f8c'); text(n, 320, y, 10, on ? '#ffd25a' : '#fff6e0'); btn(170, y - 15, 300, 30, () => { G.onI = i; fn(); }); });
  if (G.msg) text(G.msg, 320, 340, 7, '#ff7a4a', 'center', SMALL, null);
}
// BACK on select / shop / lobby: bottom-right on desktop; with touch controls on screen that corner sits under the LP/JUMP
// buttons, so it moves to a small top-left button there (LK still backs out too).
function backBtn(fn, tx, ty, by = 330) {
  if (!TOUCH()) { btn(560, by, 72, 24, fn); text('BACK', 596, by + 12, 8, '#9ab0d4'); return; }
  panel(tx, ty, 52, 20, '#121a36', '#4a4f8c'); text('BACK', tx + 26, ty + 10.5, 7, '#9ab0d4'); btn(tx - 2, ty - 2, 56, 26, fn);
}
function drawLobby() {
  ctx.drawImage(stageCanvas('pond'), 0, 0); ctx.fillStyle = 'rgba(6,4,20,.72)'; ctx.fillRect(0, 0, W, H);
  const s = G.net?.s; text(s?.room?.pair ? 'BRACKET MATCH' : G.onKind === 'quick' ? (G.onRanked ? 'RANKED QUICK MATCH' : 'QUICK MATCH') : G.onKind === 'join' ? 'JOINING ROOM' : 'PRIVATE ROOM', 320, 34, 16, '#ffd25a');
  if (s?.room?.pair) text(`ROUND ${s.room.pair.ctx?.round ?? '?'}  ·  FREE ENTRY  ·  VERIFIED RANKED 1V1`, 320, 56, 7, '#3fb6a8', 'center', SMALL, null);
  drawSprite(byId(G.p1), Math.floor(G.t / 24) % 2 ? 'idle' : 'idle2', G.owned[G.skinIdx[0]] || 'base', 120, 320, 2.4, 1);
  if (s?.code && G.onKind !== 'quick') { panel(220, 90, 200, 60, '#121a36'); text('ROOM CODE', 320, 104, 8, '#9ab0d4'); text(s.code, 320, 130, 22, '#fff6e0');
    text(s.link, 320, 170, 6, '#3fb6a8', 'center', SMALL, null); panel(250, 186, 140, 24, '#3a2060', '#ffd25a'); text('COPY LINK', 320, 198, 8, '#ffd25a'); btn(250, 186, 140, 24, () => { navigator.clipboard?.writeText(s.link).then(() => (G.lobbyMsg = 'Link copied!')).catch(() => {}); }); }
  text(G.lobbyMsg || '', 320, 240, 8, '#fff6e0'); if (!s || s.state !== 'ready') text('.'.repeat(1 + (Math.floor(G.t / 20) % 3)), 320, 258, 10, '#ffd25a');
  backBtn(() => go('online'), 8, 6);
}
function drawOnlineRes() {
  const N = G.net || {}, m = G.match, me = N.s?.side ?? 0, why = N.ended;
  const won = why === 'forfeit' ? true : why === 'done' && m.matchWinner === me;
  const title = why === 'desync' || why === 'mismatch' ? 'NO CONTEST' : why === 'forfeit' ? 'OPPONENT LEFT' : won ? 'YOU WIN' : 'YOU LOSE';
  const lines = why === 'desync' ? ['Desync detected (checksums differ).', 'Match voided: nothing recorded.'] : why === 'mismatch' ? ['Version mismatch: your opponent has an older or newer Meme Brawl.', 'Both refresh the page and try again. Nothing recorded.'] : why === 'forfeit' ? ['Win by forfeit (opponent disconnected).', 'Forfeits are not ranked: both players must confirm a result.'] : [`${m.f[m.matchWinner].ch.name} wins ${m.wins[m.matchWinner]}-${m.wins[1 - m.matchWinner]}`, N.post || '', `Room ${N.s?.code || ''} via ${N.s?.via === 'p2p' ? 'WebRTC' : 'relay'}`];
  drawEnd(title, lines, won ? '#3ec46a' : why === 'desync' ? '#ffd25a' : '#ff5a5a');
}
function render() {
  regions = []; ctx.save(); if (G.shake > 0 && FX() !== 'full') G.shake = Math.min(G.shake, 3); if (G.shake > 0) ctx.translate(Math.round((Math.random() - 0.5) * G.shake), Math.round((Math.random() - 0.5) * G.shake)); /* integer offsets (no subpixel blur); decays per sim step, not per rendered frame (was 2x longer/shorter at 30/120Hz) */
  switch (G.scr) {
    case 'title': drawTitle(); break; case 'menu': drawMenu(); break; case 'select': drawSelect(); break; case 'versus': drawVersus(); break; case 'ladder': drawLadder(); break; case 'shop': drawShop(); break; case 'help': drawHelp(); break; case 'pads': drawPads(); break; case 'online': drawOnline(); break; case 'lobby': drawLobby(); break; case 'onlineres': drawOnlineRes(); break; case 'movelist': drawMoveList(); break;
    case 'gameover': drawEnd(G.mode === 'versus' ? `${G.match.f[G.match.matchWinner].ch.name.toUpperCase()} WINS` : 'GOT RUGGED', G.mode === 'versus' ? ['GG. Rematch from the menu.'] : ['The ladder humbled you.', 'Diamond paws. Try again.'], '#ff5a5a'); break;
    case 'ending': drawEnd('LADDER CLEARED', [`${byId(G.p1).name} rugged Lord Rugsworth.`, 'The Kibble Verse is safe. Wen sequel.'], '#ffd25a'); drawSprite(byId(G.p1), Math.floor(G.t / 20) % 2 ? 'win' : 'win2', G.skin[0], 320, 300, 2.4, 1); break;
    case 'rankres': { const r = G.lastRank; drawEnd(r.won ? 'RANKED WIN' : 'RANKED LOSS', [`vs ${r.opp.name}`, `ELO ${r.before} -> ${r.after} (${r.after - r.before >= 0 ? '+' : ''}${r.after - r.before})`, `Current rank #${K.leaderboard().find((e) => e.you).rank}`, ...(r.posted ? [r.posted] : [])], r.won ? '#3ec46a' : '#ff5a5a'); break; }
    case 'fight': {
      const m = G.match, lvl = FX(); ctx.drawImage(stageCanvas(m.stage), 0, 0); stageFx(ctx, m.stage, m.tick);
      if (!G.amb || G.amb.stage !== m.stage) G.amb = createAmbient(m.stage, m.seed || 1); drawAmbientBack(ctx, G.amb, lvl); drawAmbientCrowd(ctx, G.amb, lvl);
      if (m.phase === 'finisher' || m.phase === 'finish') { ctx.fillStyle = `rgba(20,0,10,${Math.min(0.5, m.pt / 60)})`; ctx.fillRect(0, 0, W, H); }
      const order = [...m.f].sort((a, b) => (a.st === 'attack' ? 1 : 0) - (b.st === 'attack' ? 1 : 0)); for (const f of order) fighterDraw(f, m);
      for (const p of m.proj) drawProj(p, m.tick); if (m.finisher) finisherOverlay(m); drawFx(); drawAmbientFront(ctx, G.amb, lvl); if (G.mode === 'trainer') trainerHud(m); else hud(m);
      for (const f of m.f) if (f.st === 'attack' && f.move?.special && f.move.name !== 'super' && f.t < 40) text(f.move.special.toUpperCase(), Math.max(70, Math.min(570, f.x)), GY - f.y - 128, 7, f.move.name === 'super' ? '#ff5aa8' : '#fff6e0'); // special name callout
      if (G.mode === 'replay' && G.clip) { const c = G.clip.c; text('CLIP REPLAY · VERIFIED' + (c.bracket ? ' BRACKET' : ' RANKED') + ' 1V1', 320, 342, 6, '#ffd25a', 'center', SMALL, null); text(c.players[0].short || '', 60, 58, 6, '#9ab0d4', 'left', SMALL, null); text(c.players[1].short || '', 580, 58, 6, '#9ab0d4', 'right', SMALL, null); }
      if (G.mode === 'online' && G.net) { const N = G.net; text(N.s.side ? 'YOU' : 'YOU', N.s.side ? 580 : 60, 58, 7, '#3ec46a', N.s.side ? 'right' : 'left'); text(`${N.s.via === 'p2p' ? 'P2P' : 'RELAY'} D${N.s.delay}`, 320, 46, 6, '#9ab0d4', 'center', SMALL, null);
        if (N.stall > 30) { ctx.fillStyle = 'rgba(0,0,0,.5)'; ctx.fillRect(0, 130, W, 60); text('WAITING FOR OPPONENT...', 320, 150, 12, '#ffd25a'); text(`forfeit in ${Math.max(0, Math.ceil((DISCONNECT_MS - N.s.silentFor()) / 1000))}s if they don't return`, 320, 172, 7, '#fff6e0', 'center', SMALL, null); } }
      if (G.paused) { ctx.fillStyle = 'rgba(0,0,0,.65)'; ctx.fillRect(0, 0, W, H); text('PAUSED', 320, pauseItems().length > 3 ? 66 : 104, 24, '#ffd25a'); btn(0, 0, W, H, () => {});
        pauseItems().forEach(([n, fn], i) => { const L = pauseItems().length, y = 150 - (L - 3) * 16 + i * (L > 3 ? 30 : 38), on = i === Math.min(G.pauseI, L - 1); panel(220, y - 14, 200, 26, on ? '#3a2060' : '#121a36', on ? '#ffd25a' : '#4a4f8c'); text(n, 320, y - 1, 10, on ? '#ffd25a' : '#fff6e0'); btn(216, y - 15, 208, 30, () => { G.pauseI = i; fn(); }); });
        if (G.padActive && curFam()) { ctx.font = `7px ${SMALL}`; glyphRow(curFam(), [[12, 'UP/DOWN'], [0, 'SELECT'], [1, 'RESUME'], [9, 'RESUME']], 196, 280, 6, 7, '#9ab0d4'); } else text('W/S + Enter  ·  P resume  ·  I move list  ·  Esc quit', 320, 280, 7, '#9ab0d4', 'center', SMALL, null); }
      break; }
  }
  ctx.restore();
  if (G.nudge && NUDGE_SCREENS_DRAW.includes(G.scr)) drawNudge();
  if (G.toast) { const a = Math.min(1, G.toast.t / 20), P = G.toast.pad; ctx.globalAlpha = a;
    if (P) { const fam = P.fam; panel(90, 112, 460, 64, '#1c1440', '#ffd25a'); text(G.toast.text, 320, 124, 8, '#ffd25a', 'center', SMALL, null);
      ctx.font = `7px ${SMALL}`; glyphRow(fam, mapPairs(fam, ['lp', 'hp', 'lk', 'hk']), 112, 143, 6); glyphRow(fam, mapPairs(fam, ['special', 'super', 'block']), 318, 143, 6);
      glyphRow(fam, [[0, 'CONFIRM'], [1, 'BACK'], [9, 'PAUSE']], 180, 163, 6, 7, '#9ab0d4'); }
    else { panel(120, 300, 400, 22, '#3a2060', '#ffd25a'); text(G.toast.text, 320, 311, 7, '#ffd25a', 'center', SMALL, null); }
    ctx.globalAlpha = 1; }
}
let acc = 0, last = performance.now();
// vsync snap: rAF timestamps wobble +-1-2ms; a raw 16.67ms accumulator ran 0 or 2 updates on many frames (stutter). Snap to whole 60Hz frames.
export function snapMs(ms) { const k = Math.round(ms / (1000 / 60)); return k >= 1 && Math.abs(ms - k * 1000 / 60) < 2 ? k * 1000 / 60 : ms; }
function frame(now) { if (FXM.frame(now - last, G.scr === 'fight' && !G.paused && G.fxPref === 'auto' && !document.hidden)) toast('REDUCED EFFECTS ON (LOW FRAME RATE)', 150);
  acc += snapMs(Math.min(100, now - last)); last = now; let n = 0; while (acc >= 1000 / 60 - 1e-3 && n < 5) { update(); acc = Math.max(0, acc - 1000 / 60); n++; if (G.shake > 0) { G.shake *= 0.85; if (G.shake < 0.5) G.shake = 0; } }
  (window.__stepHist ||= {})[n] = (window.__stepHist[n] || 0) + 1; /* jitter probe */ { const r0 = performance.now(); render(); const P = (window.__perf ||= { n: 0, ms: 0, max: 0 }); const d = performance.now() - r0; P.n++; P.ms += d; if (d > P.max) P.max = d; } dimControls(); syncSpUi(); syncVaultLink(); requestAnimationFrame(frame); }
document.fonts?.load(`16px ${FONT}`).finally(() => requestAnimationFrame(frame));
if (!document.fonts) requestAnimationFrame(frame);
const kp = new URLSearchParams(location.search).get('kibble'); if (QS.get('clip')) startClip(QS.get('clip')); else if (QS.get('room')) { G.joinCode = QS.get('room').toUpperCase(); G.onKind = 'join'; G.onRanked = false; G.mode = 'online'; G.scr = 'select'; }
addEventListener('mb:wallet', () => refreshOwned().catch(() => {}));
if (!K.DEMO) K.initKibble(kp || undefined).catch((e) => console.warn('kibble-pay unavailable', e));
// fit canvas
function fit() { const vw = innerWidth, vh = innerHeight, d = devicePixelRatio || 1, s0 = Math.min(vw / W, vh / H, document.body.classList.contains('touch') && vw > vh && G.tsp ? scaleCap(vh) : 9), si = Math.floor(s0 * d) / d, s = si >= s0 * 0.9 && !(document.body.classList.contains('touch') && vw - W * s0 >= 60) ? si : s0; /* integer device-pixel scale when it costs <10% size: even pixels, no shimmer. Phones with 30px+ side bars use the exact full-height fit instead */ cv.style.width = Math.floor(W * s) + 'px'; cv.style.height = Math.floor(H * s) + 'px'; }
addEventListener('resize', fit); fit();
// landscape-phone side-bar glow (layout only): a 48x27 copy of the live frame, blurred by CSS behind the arena. ~7 fps, off when the tab is hidden or reduced motion is on.
{ const bgEl = document.getElementById('bg'), bgCv = document.createElement('canvas'), bgc = bgCv.getContext('2d'); bgCv.width = 48; bgCv.height = 27;
  const calm = matchMedia?.('(prefers-reduced-motion: reduce)');
  setInterval(() => { const on = document.body.classList.contains('touch') && innerWidth > innerHeight && !document.hidden && !calm?.matches; document.body.classList.toggle('nofx', !!calm?.matches);
    if (!on) return; bgc.drawImage(cv, 0, 0, 48, 27); bgEl.style.backgroundImage = 'url(' + bgCv.toDataURL() + ')'; }, 150); }
// 🏠 Back to Inu Verse hooks (kibble-pay mountHome): confirm mid-match, save first.
globalThis.__inuHome = { busy: () => G.scr === 'fight' ? 'Leave this fight and go back to Inu Verse? The match is forfeited (rank kept).' : false };
window.__mbUI = { shopRects: () => ({ shop: SHOP_RECT, devs: DEVS_RECT, nudge: NUDGE_BOX, nudgeBtns: NUDGE_BTNS }), nudge: () => G.nudge && { ...G.nudge }, pads: () => ({ count: PM.count(), list: PM.list().map((g) => ({ index: g.index, id: g.id })), slots: [PM.family(0), PM.family(1)], active: G.padActive, fam: curFam(), maps: { ps: padMap('ps'), xbox: padMap('xbox'), generic: padMap('generic') }, vibe: G.vibe, pauseI: G.pauseI, padsI: G.padsI, remap: G.remap, padsFam: G.padsFam }), openMoveList, startTrainer, trainerReset, trainerPick, ML, menuRect: (i) => MENU_RECT(i), fxLevel: () => FX(), fxMon: FXM, refreshFeed, dailyNow, audioStarted }; // e2e/screenshot hooks (UI navigation + read-only state, no game-state cheats)
