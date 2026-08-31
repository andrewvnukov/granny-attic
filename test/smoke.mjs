// Playwright smoke-тест «Бабушкин Чердак».
// Запуск:  npx playwright install chromium  (один раз)
//          node test/smoke.mjs
// Проверяет: загрузку без ошибок консоли, тест-хуки, реальное перетаскивание
// вещи мышью на подходящее место, промах мимо места, рестарт, подсказку,
// победу на уровне (монеты+переход+лидерборд), апгрейды, альбом реликвий,
// переключатель языка, ежедневный подарок, сейв/перезагрузку.
import { chromium } from 'playwright';
import { fileURLToPath } from 'url';
import { dirname, resolve } from 'path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const url = 'file://' + resolve(__dirname, '..', 'index.html');

const errors = [];
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 420, height: 800 } });
page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', e => errors.push(String(e)));

await page.goto(url);
await page.waitForFunction(() => typeof window.render_game_to_text === 'function', { timeout: 8000 });
await page.waitForFunction(() => { try { return JSON.parse(window.render_game_to_text()).pieces != null; } catch(e){ return false; } }, { timeout: 8000 });

let pass = 0, fail = 0;
const assert = (cond, msg) => { if (!cond) { console.error('FAIL:', msg); fail++; process.exitCode = 1; } else { console.log('ok  ', msg); pass++; } };
const state = async () => JSON.parse(await page.evaluate(() => window.render_game_to_text()));

let s0 = await state();
assert(typeof s0.coins === 'number', 'render_game_to_text returns state');
assert(s0.level === 1, 'starts on level 1');
assert(Array.isArray(s0.pieces) && s0.pieces.length >= 3, 'level 1 has pieces to place');
assert(s0.pieces.every(p => !p.placed), 'no piece starts placed');

// реальное перетаскивание мышью: первая нерасставленная вещь -> её собственное место на полке
const rect0 = await page.evaluate(() => { const i = S.pieces.findIndex(p => !p.placed); const p = pieceLayout[i]; return { i, x: p.x, y: p.y, sx: p.slotX, sy: p.slotY }; });
await page.mouse.move(rect0.x, rect0.y);
await page.mouse.down();
await page.mouse.move((rect0.x + rect0.sx) / 2, (rect0.y + rect0.sy) / 2, { steps: 4 });
await page.mouse.move(rect0.sx, rect0.sy, { steps: 4 });
await page.mouse.up();
let s1 = await state();
assert(s1.pieces[rect0.i].placed === true, 'real mouse drag onto the matching slot places the item');
assert(s1.moves === 1, 'a successful placement counts as a move');

// промах: перетащить нерасставленную вещь на ЧУЖОЕ место -> засчитывается ошибка
const rect1 = await page.evaluate(() => {
  const i = S.pieces.findIndex(p => !p.placed); if (i < 0) return null;
  let j = -1;
  for (let k = 0; k < S.pieces.length; k++) { if (k !== i && !S.pieces[k].placed) { j = k; break; } }
  if (j < 0) return null;
  return { i, x: pieceLayout[i].x, y: pieceLayout[i].y, sx: pieceLayout[j].slotX, sy: pieceLayout[j].slotY };
});
if (rect1) {
  const before = await state();
  const wrong = await page.evaluate(([i, sx, sy]) => window.__dragTo(i, sx, sy), [rect1.i, rect1.sx, rect1.sy]);
  const after = await state();
  assert(wrong === true, '__dragTo executes a drop attempt');
  assert(after.mistakes === before.mistakes + 1, 'dropping on a mismatched slot counts as a mistake');
  assert(after.pieces[rect1.i].placed === false, 'mismatched drop does not place the item');
}

// хук __place напрямую
let before2 = await state();
const freeIdx = before2.pieces.findIndex(p => !p.placed);
if (freeIdx >= 0) {
  await page.evaluate(i => window.__place(i), freeIdx);
  let after2 = await state();
  assert(after2.pieces[freeIdx].placed === true, '__place hook places a piece directly');
}

// рестарт возвращает уровень к начальной раскладке
await page.evaluate(() => window.__restart());
let s3 = await state();
assert(s3.moves === 0 && s3.mistakes === 0, 'restart resets moves/mistakes to 0');
assert(s3.pieces.every(p => !p.placed), 'restart unplaces all pieces');

// подсказка (бесплатный путь без SDK -> showRewarded вызывает onReward сразу)
await page.evaluate(() => window.__hint());
await page.waitForTimeout(50);

// принудительная победа уровня через тест-хук -> начисление монет + переход на след. уровень
let beforeWin = await state();
await page.evaluate(() => window.__winLevel());
await page.waitForTimeout(1700); // авто-переход на следующий уровень после короткой паузы
let afterWin = await state();
assert(afterWin.coins > beforeWin.coins, 'clearing a level awards coins');
assert(afterWin.level === beforeWin.level + 1, 'clearing a level advances to the next one');
assert(afterWin.bestLevel >= beforeWin.level, 'bestLevel tracks progress (leaderboard score)');

// апгрейд в магазине
await page.evaluate(() => window.__grantCoins(100000));
await page.click('#shopBtn');
await page.waitForTimeout(150);
let upBefore = await page.evaluate(() => S.gripUp);
await page.evaluate(() => { document.querySelectorAll('#mBody .row .buy')[0].click(); });
let upAfter = await page.evaluate(() => S.gripUp);
assert(upAfter === upBefore + 1, 'buying an upgrade increases its level');
await page.click('#mClose');

// альбом реликвий
await page.click('#collBtn');
await page.waitForTimeout(150);
let hlBefore = await page.evaluate(() => S.heirlooms.length);
await page.evaluate(() => {
  const btns = document.querySelectorAll('#mBody .card .buy:not(.owned)');
  if (btns.length) btns[0].click();
});
let hlAfter = await page.evaluate(() => S.heirlooms.length);
assert(hlAfter === hlBefore + 1, 'buying a heirloom adds it to the album');
await page.click('#mClose');

// переключатель языка
let langBefore = await page.evaluate(() => document.getElementById('coinsL').textContent);
await page.click('#langBtn');
let langAfter = await page.evaluate(() => document.getElementById('coinsL').textContent);
assert(langAfter !== langBefore, 'language toggle changes HUD text');

// ежедневный подарок: сдвигаем виртуальные часы на сутки вперёд и забираем
await page.evaluate(() => window.advanceTime(24 * 3600 * 1000 + 1000));
let coinsBeforeGift = await state();
await page.click('#giftBtn');
let coinsAfterGift = await state();
assert(coinsAfterGift.coins > coinsBeforeGift.coins, 'daily gift button grants coins when available');

// сейв переживает перезагрузку
let beforeReload = await state();
await page.reload();
await page.waitForFunction(() => typeof window.render_game_to_text === 'function', { timeout: 8000 });
await page.waitForFunction(() => { try { return JSON.parse(window.render_game_to_text()).pieces != null; } catch(e){ return false; } }, { timeout: 8000 });
let afterReload = await state();
assert(afterReload.coins === beforeReload.coins, 'save survives reload (coins preserved)');
assert(afterReload.level === beforeReload.level, 'save survives reload (level preserved)');

assert(errors.length === 0, 'no console/page errors' + (errors.length ? ' -> ' + errors.join(' | ') : ''));

await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
console.log(process.exitCode ? 'SMOKE FAILED' : 'SMOKE PASSED');
