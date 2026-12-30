// Замеры вида: каждая страница во всех палитрах и на разной ширине.
// Запуск: node tools/look.mjs [папка для снимков]
import {mkdirSync, writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {open, serve} from './chrome.mjs';

const shots = process.argv[2];
if (shots) mkdirSync(shots, {recursive: true});
const SMALL = 4.8, LARGE = 3.2; // нормы 4,5 и 3 с запасом
const problems = [], worst = {};
const server = await serve(fileURLToPath(new URL('../site', import.meta.url)), '/yet-another.dev/');
const chrome = await open();
chrome.on((method, p) => {
  if (method === 'Network.requestWillBeSent' && !/^(data:|blob:)/.test(p.request.url) && !p.request.url.startsWith(server.url)) problems.push('чужой адрес: ' + p.request.url);
  if (method === 'Network.responseReceived' && p.response.status >= 400) problems.push(`${p.response.status}: ${p.response.url}`);
  if (method === 'Runtime.exceptionThrown') problems.push('ошибка скрипта: ' + p.exceptionDetails.text);
  if (method === 'Log.entryAdded' && p.entry.level === 'error') problems.push('консоль: ' + p.entry.text);
});

// Живёт на странице: строки текста с их цветом, звёзды, выход за край.
// Под кнопкой (covered) звезду не видно.
const helpers = `
window.lines = () => {
  const out = [], walker = document.createTreeWalker(document.querySelector('main'), NodeFilter.SHOW_TEXT);
  for (let node; node = walker.nextNode();) {
    if (!node.data.trim() || node.parentElement.closest('svg')) continue;
    const range = document.createRange(), style = getComputedStyle(node.parentElement);
    range.selectNodeContents(node);
    const size = parseFloat(style.fontSize), large = size >= 24 || size >= 18.66 && +style.fontWeight >= 700;
    for (const r of range.getClientRects()) if (r.width > 1) out.push({x: r.x, y: r.y + scrollY, w: r.width, h: r.height, color: style.color, large, covered: !!node.parentElement.closest('.con a'), text: node.data.trim().slice(0, 30)});
  }
  return out;
};
window.overflow = () => {
  const width = innerWidth, wide = [...document.querySelectorAll('.in, .in *')].filter(e => e.getBoundingClientRect().right > width + .5);
  return document.documentElement.scrollWidth > width || wide.length || lines().some(l => l.x + l.w > width + .5);
};
window.starsUnderText = () => {
  const text = lines();
  return [...document.querySelectorAll('.stars circle')].map(c => c.getBoundingClientRect()).filter(r => r.width).flatMap(r =>
    text.filter(l => !l.covered && r.right > l.x && r.left < l.x + l.w && r.bottom + scrollY > l.y && r.top + scrollY < l.y + l.h).map(l => l.text));
};
window.contrasts = async (shot, text) => {
  const image = new Image(); image.src = 'data:image/png;base64,' + shot; await image.decode();
  const canvas = Object.assign(document.createElement('canvas'), {width: image.width, height: image.height});
  const ctx = canvas.getContext('2d', {willReadFrequently: true}); ctx.drawImage(image, 0, 0);
  const lum = c => { const [r, g, b] = [0, 1, 2].map(i => { const v = c[i] / 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }); return .2126 * r + .7152 * g + .0722 * b; };
  return text.map(l => {
    const ink = lum(l.color.match(/[\\d.]+/g).map(Number)), {data} = ctx.getImageData(l.x, l.y, Math.max(1, l.w), Math.max(1, l.h));
    let min = 99;
    for (let i = 0; i < data.length; i += 4) { const back = lum([data[i], data[i + 1], data[i + 2]]); min = Math.min(min, (Math.max(ink, back) + .05) / (Math.min(ink, back) + .05)); }
    return {text: l.text, large: l.large, min};
  });
};1`;

try {
  for (const [lang, page] of [['en', ''], ['ru', 'ru/']]) for (const width of [320, 360, 500, 768, 1024, 1280, 1920, 2560, 3840]) {
    await chrome.size(width, 900);
    await chrome.go(server.url + page);
    await chrome.evaluate(helpers);
    const fonts = await chrome.evaluate('document.fonts.ready.then(() => [...document.fonts].filter(f => f.status === "loaded").length)');
    if (fonts !== 2) problems.push(`${lang} ${width}: загружено шрифтов ${fonts}`);
    await chrome.size(width, await chrome.evaluate('document.documentElement.scrollHeight'));
    for (const t of ['dawn', 'day', 'dusk', 'night']) {
      const where = `${lang} ${width} ${t}`;
      await chrome.evaluate(`document.documentElement.dataset.t = '${t}'`);
      if (shots) writeFileSync(`${shots}/${lang}-${width}-${t}.png`, Buffer.from(await chrome.shot(), 'base64'));
      if (await chrome.evaluate('!!overflow()')) problems.push(`${where}: выходит за край`);
      const under = await chrome.evaluate('starsUnderText()');
      if (under.length) problems.push(`${where}: звёзды под текстом: ${[...new Set(under)].join('; ')}`);
      const text = await chrome.evaluate('lines()');
      await chrome.evaluate(`(() => { const s = document.createElement('style'); s.id = 'bare'; s.textContent = '*{color:transparent!important;text-decoration:none!important}.stars{display:none!important}'; document.head.append(s); })()`);
      const bare = await chrome.shot();
      await chrome.evaluate(`document.querySelector('#bare').remove()`);
      for (const c of await chrome.evaluate(`contrasts(${JSON.stringify(bare)}, ${JSON.stringify(text)})`)) {
        const kind = t + (c.large ? ' крупный' : ' обычный');
        if (!(worst[kind]?.min <= c.min)) worst[kind] = {...c, where};
        if (c.min < (c.large ? LARGE : SMALL)) problems.push(`${where}: контраст ${c.min.toFixed(2)} — ${c.text}`);
      }
    }
    if (width === 320) {
      await chrome.evaluate(`document.documentElement.style.fontSize = '20px'`);
      if (await chrome.evaluate('!!overflow()')) problems.push(`${lang} 320, крупный шрифт: выходит за край`);
    }
  }
  // Звёзды ходят относительно текста с каждым пикселем ширины, поэтому
  // ночь проверяется часто, без снимков.
  for (const [lang, page] of [['en', ''], ['ru', 'ru/']]) {
    await chrome.go(server.url + page);
    await chrome.evaluate(helpers);
    await chrome.evaluate('document.fonts.ready.then(() => 1)');
    for (let width = 320; width <= 3840; width += width < 1400 ? 6 : 40) {
      await chrome.size(width, 900);
      const under = await chrome.evaluate(`document.documentElement.dataset.t = 'night'; starsUnderText()`);
      if (under.length) problems.push(`${lang} ${width} night: звёзды под текстом: ${[...new Set(under)].join('; ')}`);
    }
  }
} finally {
  await chrome.close();
  server.close();
}
for (const [kind, c] of Object.entries(worst).sort()) console.log(`${kind}: худший контраст ${c.min.toFixed(2)} (${c.where}, ${c.text})`);
console.log(problems.length ? [...new Set(problems)].join('\n') : 'замечаний нет');
process.exitCode = problems.length ? 1 : 0;
