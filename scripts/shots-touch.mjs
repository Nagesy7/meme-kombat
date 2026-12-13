// Phase-1 touch screenshots at 844x390 (title, select, fight with the touch controls showing). URL=<base> OUT=<dir>
// Usage: URL=https://meme-brawl.vercel.app OUT=/workspace/meme-brawl-shots/phase1-touch/before node scripts/shots-touch.mjs
import { chromium } from 'playwright'; import fs from 'node:fs';
const URL = process.env.URL || 'https://meme-brawl.vercel.app/', OUT = process.env.OUT || 'proof/shots-touch', W = 844, H = 390;
fs.mkdirSync(OUT, { recursive: true });
const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }); const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', (e) => errs.push(e.message));
await pg.goto(URL); await pg.waitForTimeout(1500);
const wait = (f) => pg.waitForFunction(f, null, { timeout: 15000 }); const C = async (s) => { const r = await pg.locator(s).boundingBox(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; };
await pg.screenshot({ path: OUT + '/01-title.png' });
await pg.touchscreen.tap(W / 2, H / 3); await wait(() => window.__mb.scr === 'menu'); await pg.waitForTimeout(500); await pg.screenshot({ path: OUT + '/02-menu.png' });
const lp = await C('[data-k=lp]'); await pg.touchscreen.tap(lp.x, lp.y); await wait(() => window.__mb.scr === 'select'); await pg.waitForTimeout(500); await pg.screenshot({ path: OUT + '/03-select.png' });
await pg.touchscreen.tap(lp.x, lp.y); await wait(() => window.__mb.scr === 'ladder'); await pg.waitForTimeout(500); await pg.touchscreen.tap(lp.x, lp.y); await wait(() => window.__mb.scr === 'fight');
await pg.evaluate(() => (window.__mb.cpuLevel = -1)); await wait(() => window.__mb.match.phase === 'fight'); await pg.waitForTimeout(700); await pg.screenshot({ path: OUT + '/04-fight.png' });
console.log('shots in', OUT, 'errors', errs.length ? errs.join('|') : 'none'); await b.close();
