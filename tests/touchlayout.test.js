// Phase 1 touch layout: the six one-tap special buttons never intersect the face buttons, the floating-stick zone or the fighters' band,
// every tap target is >= 44px, on the three target phones and a spread of other landscape sizes (pure geometry from touchspecials.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { touchLayout, spRowWidth, SP_SIZE, SP_GAP, SPECIALS, clusterWidth, scaleCap } from '../src/touchspecials.js';
const hit = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
const SIZES = [[844, 390], [750, 342], [667, 375], [932, 430], [896, 414], [812, 375], [740, 360], [720, 330], [640, 360], [568, 320]];
test('tap targets are at least 44px and the row is 6 buttons wide', () => {
  assert.ok(SP_SIZE >= 44); assert.equal(SPECIALS.length, 6); assert.equal(spRowWidth(), 6 * SP_SIZE + 5 * SP_GAP);
});
test('the special row never intersects the face buttons, the stick zone or the fighters, and stays on screen', () => {
  for (const [vw, vh] of SIZES) for (const edge of vw >= 700 ? [0, 44] : [0]) {
    const L = touchLayout(vw, vh, edge), r = L.row, cl = clusterWidth(vw, vh);
    const face = { x: L.faceLeft, y: 0, w: cl + 14, h: vh }; // the whole face-button column, full height (LP is its left-most button)
    const zone = { x: 0, y: 0, w: L.zoneW, h: vh };         // the floating-stick zone (full height to be safe)
    const V = vw + 'x' + vh + ' edge ' + edge;
    assert.ok(r.x >= 0 && r.y >= 0 && r.x + r.w <= vw && r.y + r.h <= vh, 'on screen ' + V);
    assert.ok(!hit(r, face), 'face buttons ' + V); assert.ok(r.x + r.w <= L.faceLeft - 8 + 0.01, 'at least 8px left of the face buttons ' + V);
    assert.ok(!hit(r, zone), 'stick zone ' + V); assert.ok(r.x >= L.zoneW + 5, 'stick zone ends before the row ' + V);
    assert.ok(!hit(r, L.fight), 'fighters band ' + V); assert.ok(r.y >= L.fight.y + L.fight.h + 1, 'at least 1px under the fighters feet ' + V);
    assert.ok(L.zoneW >= 96, 'stick zone still usable ' + V);
  }
});
test('phone fill is kept: the arena still scales to within 6% of the full-height fit on the three target sizes', () => {
  for (const [vw, vh] of [[844, 390], [750, 342], [667, 375]]) { const full = Math.min(vw / 640, vh / 360), s = touchLayout(vw, vh).scale; assert.ok(s <= full + 1e-9 && s >= full * 0.94, vw + 'x' + vh + ' scale ' + s.toFixed(3) + ' vs ' + full.toFixed(3)); }
  assert.ok(scaleCap(390) >= 1.07);
});
