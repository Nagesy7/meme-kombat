// Phase 1 touch e2e (Playwright, real touch events) at 844x390 (+ 750x342, 667x375): the one-tap special buttons.
// Checks: hidden outside fights; laid out without overlapping the stick / attacks / jump / HUD / each other; every button produces
// its special on a real tap (both facings); SUPER needs a full bag meter; works while the stick is held (multi-touch) and hands the
// stick back; the pad stays in the 8 netcode bits; the settings switch hides them; no scroll/zoom/page errors.
// URL=<base> tests a deployment. SHOTS=<dir> saves screenshots.
import { chromium } from 'playwright'; import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
const root = path.resolve('.'), types = { '.js': 'text/javascript', '.html': 'text/html', '.css': 'text/css', '.ttf': 'font/ttf', '.png': 'image/png' };
const srv = http.createServer((q, r) => { let p = path.join(root, decodeURIComponent(q.url.split('?')[0])); if (p.endsWith('/')) p += 'index.html'; fs.readFile(p, (e, d) => { if (e) { r.writeHead(404); r.end(); } else { r.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream' }); r.end(d); } }); }).listen(0);
const URL = process.env.URL || `http://localhost:${srv.address().port}/`, SHOTS = process.env.SHOTS; if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
const results = []; const ok = (name, cond, extra = '') => { results.push({ name, pass: !!cond, extra }); console.log((cond ? 'PASS ' : 'FAIL ') + name + (extra ? '  ' + extra : '')); };
const SLOT = { shot: 'proj', rush: 'rush', rise: 'rise', slide: 'low', over: 'over', super: 'super' };
const b = await chromium.launch(); const sizes = (process.env.SIZES || '844x390,750x342,667x375').split(',').map((s) => s.split('x').map(Number));
const hit = (a, c) => a.x < c.x + c.width && a.x + a.width > c.x && a.y < c.y + c.height && a.y + a.height > c.y;
for (const [w, h] of sizes) {
  const V = w + 'x' + h, ctx = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }), pg = await ctx.newPage(), errs = [];
  pg.on('pageerror', (e) => errs.push(e.message));
  await pg.goto(URL); await pg.waitForTimeout(900);
  const box = async (s) => pg.locator(s).boundingBox(), C = (r) => ({ x: r.x + r.width / 2, y: r.y + r.height / 2 });
  const wait = (f, a) => pg.waitForFunction(f, a, { timeout: 15000 }), tap = (p) => pg.touchscreen.tap(p.x, p.y);
  const lp = C(await box('[data-k=lp]'));
  ok(V + ': special buttons are hidden on the title screen', !(await pg.locator('#sp').isVisible()));
  await pg.touchscreen.tap(w / 2, h / 3); await wait(() => window.__mb.scr === 'menu'); await tap(lp); await wait(() => window.__mb.scr === 'select');
  ok(V + ': hidden on the fighter select screen', !(await pg.locator('#sp').isVisible()));
  await pg.waitForTimeout(300); await tap(lp); await wait(() => window.__mb.scr === 'ladder'); await pg.waitForTimeout(500); await tap(lp); await wait(() => window.__mb.scr === 'fight');
  await pg.evaluate(() => (window.__mb.cpuLevel = -1)); await wait(() => window.__mb.match.phase === 'fight');
  const place = (x0, x1) => pg.evaluate(([a, c]) => { const m = window.__mb.match; m.f[0].x = a; m.f[1].x = c; m.f[0].meter = 0; m.f[1].hp = 99999; m.f[1].maxHp = 99999; }, [x0, x1]);
  await place(150, 560); await pg.waitForTimeout(250);
  ok(V + ': special buttons show during a fight', await pg.locator('#sp').isVisible());
  // layout: 6 buttons, on screen, no overlaps with stick / jump / attacks / each other, below the HUD bars, big enough to tap
  const ids = ['shot', 'over', 'rise', 'rush', 'slide', 'super'], B = {}; for (const id of ids) B[id] = await box('[data-sp=' + id + ']');
  const others = { stick: await box('#stick'), jump: await box('#jump'), lp: await box('[data-k=lp]'), hp: await box('[data-k=hp]'), lk: await box('[data-k=lk]'), hk: await box('[data-k=hk]') }, cv = await box('canvas');
  ok(V + ': all 6 special buttons inside the screen', ids.every((i) => B[i].x >= 0 && B[i].y >= 0 && B[i].x + B[i].width <= w && B[i].y + B[i].height <= h), ids.map((i) => Math.round(B[i].width) + 'x' + Math.round(B[i].height)).join(' '));
  ok(V + ': each special button >= 34px', ids.every((i) => B[i].width >= 34 && B[i].height >= 34));
  ok(V + ': no overlap with stick, jump or LP/HP/LK/HK', ids.every((i) => Object.values(others).every((o) => !hit(B[i], o))));
  ok(V + ': buttons do not overlap each other', ids.every((i, x) => ids.every((j, y) => x >= y || !hit(B[i], B[j]))));
  ok(V + ': buttons stay below the HUD meter bars', ids.every((i) => B[i].y > cv.y + (80 * cv.height) / 360));
  if (SHOTS) await pg.screenshot({ path: SHOTS + '/touch-fight-' + V + '.png' });
  // every special from one real tap, facing right
  const move = () => pg.evaluate(() => window.__mb.match.f[0].move?.name || null);
  const tryTap = async (id) => { await pg.evaluate(() => { const m = window.__mb.match; m.f[0].st = 'idle'; m.f[0].move = null; m.f[0].t = 0; m.f[0].buf = []; m.proj = []; }); await pg.waitForTimeout(120);
    await tap(C(B[id])); let got = null; for (let i = 0; i < 40 && !got; i++) { await pg.waitForTimeout(25); got = await move(); } await pg.waitForTimeout(700); return got; };
  for (const id of ids) { await place(150, 560); await pg.evaluate(() => (window.__mb.match.f[0].meter = 100)); const got = await tryTap(id); ok(V + ': tap ' + id.toUpperCase() + ' (facing right) -> ' + SLOT[id], got === SLOT[id], 'got ' + got); }
  // facing left: fighter 0 on the right of the dummy
  for (const id of ['shot', 'rush', 'over']) { await place(560, 150); await pg.waitForFunction(() => window.__mb.match.f[0].face === -1, null, { timeout: 5000 }).catch(() => {}); await pg.waitForTimeout(150); const f = await pg.evaluate(() => window.__mb.match.f[0].face); const got = await tryTap(id); ok(V + ': tap ' + id.toUpperCase() + ' facing left (face ' + f + ') -> ' + SLOT[id], f === -1 && got === SLOT[id], 'got ' + got); }
  // SUPER without meter does nothing special
  await place(150, 560); await pg.evaluate(() => (window.__mb.match.f[0].meter = 20)); const noSuper = await tryTap('super'); ok(V + ': SUPER with an empty bag meter does nothing', noSuper !== 'super' && noSuper == null, 'got ' + noSuper);
  const cls = await pg.evaluate(() => document.getElementById('spSuper').className); ok(V + ': SUPER button shows its not-ready state', /wait/.test(cls) && !/ready/.test(cls), cls);
  await pg.evaluate(() => (window.__mb.match.f[0].meter = 100)); await pg.waitForTimeout(150); ok(V + ': SUPER button lights up when the meter is full', /ready/.test(await pg.evaluate(() => document.getElementById('spSuper').className)));
  if (SHOTS && w === 844) await pg.screenshot({ path: SHOTS + '/touch-super-ready-' + V + '.png' });
  // multi-touch: stick held right + tap SHOT; pad stays in the 8 bits; stick comes back after the macro
  await place(150, 560); await pg.evaluate(() => { const m = window.__mb.match; m.f[0].st = 'idle'; m.f[0].move = null; m.proj = []; });
  const cdp = await ctx.newCDPSession(pg), S = await box('#stick'), sc = C(S);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ id: 1, x: sc.x, y: sc.y }] }); await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ id: 1, x: sc.x + S.width * 0.45, y: sc.y }] }); await pg.waitForTimeout(250);
  const pre = await pg.evaluate(() => window.__mbPad()); ok(V + ': stick held right before the tap', pre.r === 1 && !pre.d, JSON.stringify(pre));
  const sh = C(B.shot); await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ id: 1, x: sc.x + S.width * 0.45, y: sc.y }, { id: 2, x: sh.x, y: sh.y }] });
  const seen = []; for (let i = 0; i < 14; i++) { seen.push(await pg.evaluate(() => ({ pad: window.__mbPad(), mv: window.__mb.match.f[0].move?.name || null }))); await pg.waitForTimeout(16); }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [{ id: 2, x: sh.x, y: sh.y }] });
  ok(V + ': SHOT tapped with the stick held still throws the shot', seen.some((s) => s.mv === 'proj'), seen.map((s) => s.mv || '-').join(','));
  ok(V + ': every pad during the macro uses only the 8 netcode bits', seen.every((s) => Object.keys(s.pad).every((k) => ['u', 'd', 'l', 'r', 'lp', 'hp', 'lk', 'hk'].includes(k))));
  await pg.waitForTimeout(900); const post = await pg.evaluate(() => window.__mbPad()); ok(V + ': stick direction comes back after the macro', post.r === 1 && !post.d && !post.lp, JSON.stringify(post));
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] });
  // other controls keep working: attack button and jump still register next to the special pad
  await pg.waitForTimeout(100); const J = C(others.jump); await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ id: 3, x: J.x, y: J.y }] }); await pg.waitForTimeout(60);
  ok(V + ': JUMP still works', (await pg.evaluate(() => window.__mbPad())).u === 1); await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [{ id: 3, x: J.x, y: J.y }] });
  // pause: tapping a special while paused does nothing
  await place(150, 560); await pg.evaluate(() => { const f = window.__mb.match.f[0]; f.st = 'idle'; f.move = null; window.__mb.paused = true; }); await pg.waitForTimeout(100);
  await tap(C(B.shot)); await pg.waitForTimeout(400); const pm = await move(); await pg.evaluate(() => (window.__mb.paused = false)); ok(V + ': no special fires while paused', pm == null, 'got ' + pm);
  const v = await pg.evaluate(() => ({ sx: scrollX, sy: scrollY, scale: visualViewport.scale })); ok(V + ': no scroll or zoom', v.sx === 0 && v.sy === 0 && v.scale === 1, JSON.stringify(v));
  // settings switch: off -> buttons gone (saved flag mb.tsp), other saves untouched
  await pg.evaluate(() => localStorage.setItem('mb.tsp', 'false')); await pg.reload(); await pg.waitForTimeout(900);
  await pg.touchscreen.tap(w / 2, h / 3); await wait(() => window.__mb.scr === 'menu'); await tap(lp); await wait(() => window.__mb.scr === 'select'); await pg.waitForTimeout(300); await tap(lp); await wait(() => window.__mb.scr === 'ladder'); await pg.waitForTimeout(500); await tap(lp); await wait(() => window.__mb.scr === 'fight'); await pg.waitForTimeout(400);
  ok(V + ': with the setting OFF the special buttons are hidden', !(await pg.locator('#sp').isVisible()));
  ok(V + ': no page errors', !errs.length, errs.join(' | '));
  await ctx.close();
}
await b.close(); srv.close();
const pass = results.filter((r) => r.pass).length; console.log('\n' + pass + '/' + results.length + ' passed');
fs.mkdirSync('proof', { recursive: true }); fs.writeFileSync('proof/e2e-touch-results.json', JSON.stringify(results, null, 1));
process.exit(pass === results.length ? 0 : 1);
