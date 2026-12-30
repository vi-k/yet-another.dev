// Рисует горы, небо и ёлки и вставляет готовый SVG в обе страницы.
// Запуск из любой папки: node tools/art.mjs
// Цвета — переменные из site/style.css, поэтому рисунок один на все палитры.
import {readFileSync, writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';

const r = v => +v.toFixed(1);
const line = points => points.map(([x, y], i) => `${i ? 'L' : 'M'}${r(x)} ${r(y)}`).join('');

// Рисунок стоит по центру и рассчитан на экран до 5120 точек: хребты, земля,
// ёлки и звёзды продолжаются влево и вправо за пределы viewBox.
const repeat = points => {
  const width = points.at(-1)[0] - points[0][0], out = [];
  for (const k of [-2, -1, 0, 1, 2]) points.forEach(([x, y], i) => {
    if (i || k === -2) out.push([x + k * width, i === points.length - 1 ? points[0][1] : y]);
  });
  return out;
};

const ridge = (points, light, dark, snow) => {
  const p = repeat(points), base = 460;
  let lit = '', shade = '', caps = '';
  for (let i = 1; i < p.length - 1; i += 2) {
    const [x, y] = p[i], [a, b] = p[i - 1], [c, d] = p[i + 1], h = base - y;
    lit += line([[a, b], [x, y], [c, d]]) + `V${base}H${r(a)}Z`;
    shade += line([[x, y], [c, d], [c - (c - x) * .45, base]]) + `H${r(x + h * .1)}` +
      `L${r(x - h * .06)} ${r(y + h * .62)}L${r(x + h * .09)} ${r(y + h * .36)}Z`;
    if (!snow) continue;
    const k = .42, lx = x + (a - x) * k, ly = y + (b - y) * k, rx = x + (c - x) * k, ry = y + (d - y) * k, m = (ly + ry) / 2;
    caps += `<path fill="var(--sl)" d="${line([[x, y], [lx, ly], [x + (lx - x) * .55, m - 10], [x + (lx - x) * .28, m + 20], [x + h * .045, m - 4]])}Z"/>` +
      `<path fill="var(--sd)" d="${line([[x, y], [rx, ry], [x + (rx - x) * .6, m - 8], [x + (rx - x) * .34, m + 22], [x + h * .045, m - 4]])}Z"/>`;
  }
  return `<path fill="var(${light})" d="${lit}"/><path fill="var(${dark})" d="${shade}"/>${caps}`;
};

const EDGE = [-1992, 3192];
const crest = x => 404 - 30 * Math.sin((x - 430) / 210);
const crestLine = shift => {
  const points = [];
  for (let x = EDGE[0]; x <= EDGE[1]; x += 24) points.push([x, crest(x) + shift]);
  return line(points);
};

const fir = (x, h) => {
  const y = crest(x) + 3, t = y - h;
  const side = (k, color) => `<path fill="var(${color})" d="${line([[x, t], [x + k * .15 * h, t + .36 * h], [x + k * .07 * h, t + .36 * h],
    [x + k * .22 * h, t + .62 * h], [x + k * .1 * h, t + .62 * h], [x + k * .29 * h, t + .9 * h]])}H${r(x)}Z"/>`;
  return `<path fill="var(--td)" d="M${r(x - .035 * h)} ${r(t + .88 * h)}h${r(.07 * h)}V${r(y + 4)}h${r(-.07 * h)}z"/>` + side(-1, '--td') + side(1, '--tl');
};
const trees = [[34, 58], [64, 78], [98, 54], [196, 64], [226, 46], [352, 50], [384, 70], [830, 56], [862, 82], [898, 62], [1012, 48], [1096, 66], [1130, 50]]
  .flatMap(([x, h]) => [-2460, -1230, 0, 1230, 2460].filter(shift => x + shift > EDGE[0] && x + shift < EDGE[1]).map(shift => fir(x + shift, h))).join('');

// Звёзды. Где на широком экране стоит текст, их нет вовсе; группу .hi стили
// прячут на узком экране, там текст занимает всю ширину неба.
const stars = {hi: '', lo: ''};
for (let i = 0; i < 150; i++) {
  const x = -700 + (i * 617) % 2600, y = -330 + (i * 211) % 520;
  const underText = x > -10 && x < 790 && y < 0, underLanguages = x > 1000 && x < 1190 && y < -250;
  const underMoon = Math.hypot(x - 945, y - 66) < 112;
  for (const at of [x - 2600, x, x + 2600]) {
    if (at < EDGE[0] || at > EDGE[1] || at === x && (underText || underLanguages || underMoon)) continue;
    stars[y < 0 ? 'hi' : 'lo'] += `<circle cx="${at}" cy="${y}" r="${1 + (i % 3) * .5}" opacity="${r(.35 + (i % 5) * .13)}"/>`;
  }
}

export const art = `<svg class="art" viewBox="0 0 1200 460" aria-hidden="true">
<g class="stars"><g class="hi">${stars.hi}</g><g>${stars.lo}</g></g>
<g class="sun"><circle cx="985" cy="150" r="104" fill="var(--glow)" opacity=".4"/><circle cx="985" cy="150" r="66" fill="var(--sun)"/></g>
<g transform="matrix(-1 0 0 1 1200 0)">
${ridge([[-60, 300], [70, 212], [180, 272], [300, 186], [420, 262], [560, 190], [690, 268], [820, 172], [950, 262], [1090, 186], [1260, 300]], '--fl', '--fd')}
${ridge([[-80, 360], [120, 236], [270, 330], [470, 92], [650, 304], [800, 150], [960, 318], [1110, 204], [1290, 370]], '--ml', '--md', true)}
${ridge([[-60, 400], [60, 330], [210, 392], [380, 306], [560, 396], [730, 318], [890, 390], [1050, 304], [1270, 410]], '--nl', '--nd')}
</g>
<g>${trees}</g>
<path fill="var(--plum)" d="${crestLine(0)}V460H${EDGE[0]}Z"/><path fill="none" stroke="var(--trail)" stroke-width="5" d="${crestLine(2)}"/>
</svg>`;

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  for (const page of ['index.html', 'ru/index.html']) {
    const file = new URL(`../site/${page}`, import.meta.url), html = readFileSync(file, 'utf8');
    const next = html.replace(/<svg class="art"[\s\S]*?<\/svg>/, () => art);
    if (!next.includes(art)) throw new Error(`${page}: нет места для рисунка`);
    writeFileSync(file, next);
  }
  console.log(`рисунок: ${art.length} байт`);
}
