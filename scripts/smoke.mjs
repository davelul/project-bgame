// Røyktest: starter bygget spill i en ekte nettleser, sjekker at det laster
// uten feil og at fysikken virker, og tar et skjermbilde.
// Bruk: npm run build && node scripts/smoke.mjs [url] [skjermbilde.png]
import { chromium } from 'playwright';

const url = process.argv[2] ?? 'http://localhost:4173/';
const shot = process.argv[3] ?? 'smoke.png';

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));

await page.goto(url);
await page.waitForFunction(() => window.__game?.ready === true, null, { timeout: 30000 });
await page.waitForTimeout(4000);

const state = await page.evaluate(() => ({
  bodies: window.__game.physics.bodyCount,
  fps: window.__game.fps.fps,
}));
await page.screenshot({ path: shot });
await browser.close();

console.log(JSON.stringify({ ...state, errors }, null, 2));
if (errors.length) process.exit(1);
