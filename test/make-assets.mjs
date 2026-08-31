// Headless-генерация магазинных ассетов (без внешних image-API).
// Делает: скриншоты геймплея с реального билда (RU+EN) + обложки RU/EN + иконку из card.html.
// Запуск из папки игры:  node test/make-assets.mjs
import { chromium } from 'playwright';
import { fileURLToPath } from 'url';
import { dirname, resolve } from 'path';
import { mkdirSync } from 'fs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = resolve(__dirname, '..');
const out = resolve(root, 'store-assets');
mkdirSync(out, { recursive: true });
const gameUrl = 'file://' + resolve(root, 'index.html');
const cardUrl = 'file://' + resolve(root, 'store', 'card.html');

// Герой обложки — приоткрытый бабушкин сундук со светящейся реликвией внутри
// и магическими искрами, векторный (не эмодзи).
const HERO = '<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">'
  + '<circle cx="50" cy="58" r="34" fill="#FFDFA0" opacity="0.4"/>'
  + '<rect x="22" y="55" width="56" height="30" rx="4" fill="#8B6A4A" stroke="#4A3728" stroke-width="4"/>'
  + '<rect x="22" y="76" width="56" height="9" fill="#6B4A32"/>'
  + '<path d="M20 55 L30 28 L82 28 L80 55 Z" fill="#A97C4F" stroke="#4A3728" stroke-width="4" stroke-linejoin="round"/>'
  + '<circle cx="50" cy="66" r="13" fill="#E8B84B" stroke="#4A3728" stroke-width="3"/>'
  + '<circle cx="50" cy="66" r="8.5" fill="#FFF6E4" stroke="#4A3728" stroke-width="1.6"/>'
  + '<path d="M50 66 L50 60 M50 66 L54 68" stroke="#4A3728" stroke-width="1.8" stroke-linecap="round"/>'
  + '<path d="M74 32 L76 38 L82 40 L76 42 L74 48 L72 42 L66 40 L72 38 Z" fill="#FFE9B0" stroke="#4A3728" stroke-width="1.5" stroke-linejoin="round"/>'
  + '<path d="M22 38 L23.5 42 L28 43.5 L23.5 45 L22 49 L20.5 45 L16 43.5 L20.5 42 Z" fill="#FFE9B0" stroke="#4A3728" stroke-width="1.2" stroke-linejoin="round"/>'
  + '</svg>';

const CONFIG = {
  titleRu: 'Бабушкин Чердак', titleEn: "Granny's Attic",
  subRu: 'Наведи порядок в тёплых воспоминаниях', subEn: 'Tidy up warm memories',
  heroSvg: HERO,
  accent: '#E0A45C', bg: '#EAC98A', ink: '#4A3728',
  shots: [
    ['d1-gameplay',   async p => { await p.waitForTimeout(100); }],
    ['d2-progress',   async p => { await p.evaluate(() => { const n = Math.floor(S.pieces.length/2); for (let i=0;i<n;i++) window.__place(i); }); }],
    ['d3-win',        async p => { await p.evaluate(() => window.__winLevel()); }],
    ['d4-shop',       async p => { await p.evaluate(() => window.__grantCoins(100000));
                                     await p.click('#shopBtn'); }],
    ['d5-album',      async p => { await p.evaluate(() => window.__grantCoins(100000));
                                     await p.evaluate(() => { S.heirlooms=['book','cup','thimble','spool','frame']; refreshHud(); });
                                     await p.click('#collBtn'); }],
  ],
};

const browser = await chromium.launch();

async function shot(url, w, h, file, prep, locale) {
  const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1, locale });
  await page.goto(url);
  await page.waitForTimeout(500);
  if (prep) await prep(page);
  await page.waitForTimeout(350);
  await page.screenshot({ path: resolve(out, file) });
  await page.close();
  console.log('saved', file);
}

// Скриншоты геймплея (десктоп 1920x1080) — RU и EN локали (авто-язык через navigator.language)
for (const [name, prep] of CONFIG.shots) {
  await shot(gameUrl, 1920, 1080, name + '.png',    prep, 'ru-RU');
  await shot(gameUrl, 1920, 1080, name + '-en.png', prep, 'en-US');
}

// Обложки 800x470 и иконка 512x512 из card.html
const card = (o) => cardUrl + '?' + new URLSearchParams(o).toString();
await shot(card({ w:800,h:470,mode:'cover',title:CONFIG.titleRu,sub:CONFIG.subRu,heroSvg:CONFIG.heroSvg,accent:CONFIG.accent,bg:CONFIG.bg,ink:CONFIG.ink }), 800, 470, 'cover.png');
await shot(card({ w:800,h:470,mode:'cover',title:CONFIG.titleEn,sub:CONFIG.subEn,heroSvg:CONFIG.heroSvg,accent:CONFIG.accent,bg:CONFIG.bg,ink:CONFIG.ink }), 800, 470, 'cover-en.png');
await shot(card({ w:512,h:512,mode:'icon',heroSvg:CONFIG.heroSvg,accent:CONFIG.accent,bg:CONFIG.bg,ink:CONFIG.ink }), 512, 512, 'icon.png');

await browser.close();
console.log('\nАссеты готовы в', out);
