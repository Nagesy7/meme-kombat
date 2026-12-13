// Touch screenshots (title, menu, select, fight with the controls showing; optional fight with SUPER ready) at phone-landscape sizes.
// Usage: URL=https://meme-brawl.vercel.app/ OUT=/workspace/meme-brawl-shots/phase1-scale/before SIZES=844x390,750x342,667x375 node scripts/shots-touch.mjs
// SUPER=1 adds a fight shot with a full bag meter (visual only: sets the meter on the training dummy fight).
import { chromium } from 'playwright'; import fs from 'node:fs';
const URL = process.env.URL || 'https://meme-brawl.vercel.app/', OUT = process.env.OUT || 'proof/shots-touch', SIZES = (process.env.SIZES || '844x390').split(',').map((s) => s.split('x').map(Number)), SUPER = !!process.env.SUPER, ONLY = process.env.ONLY ? process.env.ONLY.split(',') : null;
fs.mkdirSync(OUT, { recursive: true });
const b = await chromium.launch();
for (const [W, H] of SIZES) {
  const V = W + 'x' + H, ctx = await b.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }), pg = await ctx.newPage(), errs = []; pg.on('pageerror', (e) => errs.push(e.message));
  await pg.goto(URL); await pg.waitForTimeout(1500);
  const wait = (f) => pg.waitForFunction(f, null, { timeout: 15000 }), C = async (s) => { const r = await pg.locator(s).boundingBox(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; };
  const shot = async (n) => { if (!ONLY || ONLY.includes(n)) await pg.screenshot({ path: OUT + '/' + n + '-' + V + '.png' }); };
  await shot('01-title');
  await pg.touchscreen.tap(W / 2, H / 3); await wait(() => window.__mb.scr === 'menu'); await pg.waitForTimeout(500); await shot('02-menu');
  const lp = await C('[data-k=lp]'); await pg.touchscreen.tap(lp.x, lp.y); await wait(() => window.__mb.scr === 'select'); await pg.waitForTimeout(500); await shot('03-select');
  await pg.touchscreen.tap(lp.x, lp.y); await wait(() => window.__mb.scr === 'ladder'); await pg.waitForTimeout(500); await pg.touchscreen.tap(lp.x, lp.y); await wait(() => window.__mb.scr === 'fight');
  await pg.evaluate(() => (window.__mb.cpuLevel = -1)); await wait(() => window.__mb.match.phase === 'fight'); await pg.waitForTimeout(700); await shot('04-fight');
  if (SUPER) { await pg.evaluate(() => { const m = window.__mb.match; m.f[0].meter = 100; m.f[0].x = 200; m.f[1].x = 470; }); await pg.waitForTimeout(500); await shot('05-fight-super-ready'); }
  console.log(V, 'errors', errs.length ? errs.join('|') : 'none'); await ctx.close();
}
console.log('shots in', OUT); await b.close();
