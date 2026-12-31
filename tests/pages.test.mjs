import {test} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync, readFileSync, readdirSync, statSync} from 'node:fs';
import {join, dirname} from 'node:path';
import {fileURLToPath} from 'node:url';

const site = fileURLToPath(new URL('../site', import.meta.url));
const read = name => readFileSync(join(site, name), 'utf8');
const pages = {en: 'index.html', ru: 'ru/index.html'};
const html = {en: read(pages.en), ru: read(pages.ru)};
const attrs = (text, name) => [...text.matchAll(new RegExp(`\\s${name}="([^"]*)"`, 'g'))].map(m => m[1]);
const tags = (text, name) => text.match(new RegExp(`<${name}\\b[^>]*>`, 'g')) ?? [];
const links = text => tags(text, 'a').flatMap(a => attrs(a, 'href'));
const outside = url => /^(https?:)?\/\//.test(url);

const packages = ['bubble', 'ansi_escape_codes', 'format', 'solo', 'async_job', 'scopo', 'team_logger', 'navigation_node', 'denary'];
const expected = (channel, hisbible, saqlume) => [
  'https://t.me/quid_quaeritis', `https://t.me/${channel}`, 'https://www.instagram.com/quid_quaeritis',
  'https://github.com/vi-k', 'mailto:nashol.dev@gmail.com',
  hisbible, 'https://apps.apple.com/app/id6846506227', saqlume, 'https://github.com/vi-k/saqlume-mirror', 'https://curves.yet-another.dev/',
  ...packages.map(p => `https://pub.dev/packages/${p}`), 'https://pub.dev/publishers/yet-another.dev/packages',
  'https://www.instagram.com/quid_quaeritis',
];

test('контакты, проекты и пакеты на месте и одинаковы на обеих страницах', () => {
  const own = lang => links(html[lang]).filter(h => /^(https?|mailto):/.test(h));
  assert.deepEqual(own('en'), expected('not_writing_code', 'https://hisbible.yet-another.dev/', 'https://saqlume.yet-another.dev/'));
  assert.deepEqual(own('ru'), expected('ne_pishu_kod', 'https://hisbible.yet-another.dev/ru/', 'https://saqlume.yet-another.dev/ru/'));
});

test('всё подчёркнутое — настоящая ссылка', () => {
  for (const lang of ['en', 'ru']) {
    const plain = html[lang].replace(/<a\b.*?<\/a>/gs, '');
    assert.deepEqual(plain.match(/<u\b.*?<\/u>/gs), null, lang);
  }
});

test('рисунок на страницах одинаков', () => {
  const art = lang => html[lang].match(/<svg class="art"[\s\S]*?<\/svg>/)?.[0];
  assert.ok(art('en').length > 1000);
  assert.equal(art('en'), art('ru'));
});

test('язык, canonical и hreflang', () => {
  for (const [lang, url] of [['en', 'https://yet-another.dev/'], ['ru', 'https://yet-another.dev/ru/']]) {
    assert.match(html[lang], new RegExp(`<html lang="${lang}">`));
    const heads = tags(html[lang], 'link');
    assert.ok(heads.includes(`<link rel="canonical" href="${url}">`));
    for (const [code, href] of [['en', ''], ['ru', 'ru/'], ['x-default', '']]) {
      assert.ok(heads.includes(`<link rel="alternate" hreflang="${code}" href="https://yet-another.dev/${href}">`), code);
    }
  }
  assert.ok(links(html.en).includes('ru/'));
  assert.ok(links(html.ru).includes('../'));
});

test('всё, что страница грузит, лежит рядом, и пути относительные', () => {
  const css = read('style.css');
  const loads = [['style.css', [...css.matchAll(/url\(["']?([^"')]+)/g)].map(m => m[1])]];
  for (const page of Object.values(pages)) {
    const text = read(page);
    const heads = tags(text, 'link').filter(l => !/rel="(canonical|alternate)"/.test(l)).flatMap(l => attrs(l, 'href'));
    assert.ok(heads.length >= 2, page);
    loads.push([page, [...heads, ...attrs(text, 'src'), ...links(text).filter(h => !/^(https?|mailto):/.test(h))]]);
    assert.doesNotMatch(text, /<style|@import|srcset=|<iframe/);
  }
  assert.doesNotMatch(css, /@import/);
  for (const [from, urls] of loads) for (const url of urls) {
    assert.ok(!outside(url) && !url.startsWith('/'), `${from}: ${url}`);
    let target = join(site, dirname(from), url);
    if (url.endsWith('/')) target = join(target, 'index.html');
    assert.ok(existsSync(target), `${from}: нет файла ${url}`);
  }
});

test('палитра ставится до отрисовки', () => {
  for (const lang of ['en', 'ru']) {
    const head = html[lang].split('</head>')[0];
    const [script] = tags(head, 'script');
    assert.match(script, /src="[^"]*time\.js"/);
    assert.doesNotMatch(script, /defer|async|type=/);
  }
});

test('файл, который снимает старый кэш Flutter, на месте', () => {
  assert.equal(statSync(join(site, 'flutter_service_worker.js')).size, 784);
});

test('личного на сайте нет', () => {
  for (const name of readdirSync(site, {recursive: true}).filter(n => /\.(html|css|js|svg)$/.test(n))) {
    const text = read(name);
    assert.deepEqual((text.match(/[\w.+-]+@[\w-]+\.[a-z]{2,}/g) ?? []).filter(m => m !== 'nashol.dev@gmail.com'), [], name);
    assert.doesNotMatch(text, /tel:|\+7[\s(-]?\d{3}/, name);
  }
});

test('картинки превью и значки', () => {
  const size = name => {
    const png = readFileSync(join(site, 'img', name));
    assert.equal(png.toString('latin1', 1, 4), 'PNG', name);
    return [png.readUInt32BE(16), png.readUInt32BE(20)];
  };
  assert.deepEqual(size('apple-touch-icon.png'), [180, 180]);
  for (const lang of ['en', 'ru']) {
    assert.deepEqual(size(`og-${lang}.png`), [1200, 630]);
    const metas = tags(html[lang], 'meta');
    assert.ok(metas.includes(`<meta property="og:image" content="https://yet-another.dev/img/og-${lang}.png">`));
    for (const name of ['og:title', 'og:description', 'og:url']) {
      assert.ok(metas.some(m => m.includes(`property="${name}"`) && attrs(m, 'content')[0]), name);
    }
    assert.ok(tags(html[lang], 'link').some(l => l.includes('rel="icon"')));
  }
});

test('страница 404 ни от чего не зависит', () => {
  const text = read('404.html');
  assert.doesNotMatch(text, /\ssrc=|url\(|@import|<link/);
  assert.ok(links(text).includes('https://yet-another.dev/'));
  assert.ok(links(text).includes('https://yet-another.dev/ru/'));
});

test('страницы устроены одинаково, и каждая на своём языке', () => {
  const body = lang => html[lang].split('<body>')[1];
  const shape = lang => body(lang).replace(/<span class="nb">([^<]*)<\/span>/g, '$1').match(/<\/?[a-z]\w*/g);
  assert.deepEqual(shape('en'), shape('ru'));
  assert.deepEqual(body('en').match(/[а-яё]+/gi), ['Русский']);
  // Описание приложения или пакета на русской странице не осталось английским.
  const texts = [...body('ru').matchAll(/<\/b>(?:<span>)?(.*?)<\/(?:a|span><(?:u|a ))/g)].map(m => m[1]);
  assert.equal(texts.length, 13);
  for (const text of texts) assert.match(text, /[а-яё]/i);
});

test('горы, земля и тропа доходят до краёв экрана шириной 5120', () => {
  // Рисунок стоит по центру, его высота 460 единиц не больше 464 пикселей.
  const reach = 5120 / 2 / (464 / 460), left = 600 - reach, right = 600 + reach;
  const art = html.en.match(/<svg class="art"[\s\S]*?<\/svg>/)[0];
  for (const [name, color, attribute] of [['земля', '--plum', 'fill'], ['тропа', '--trail', 'stroke'], ['дальние горы', '--fl', 'fill'], ['средние горы', '--ml', 'fill'], ['ближние горы', '--nl', 'fill']]) {
    const tag = art.match(new RegExp(`<path[^>]*${attribute}="var\\(${color}\\)"[^>]*>`))[0];
    const xs = [...tag.match(/ d="([^"]*)"/)[1].matchAll(/[ML](-?[\d.]+)/g)].map(m => +m[1]);
    const [from, to] = /гор/.test(name) ? [1200 - Math.max(...xs), 1200 - Math.min(...xs)] : [Math.min(...xs), Math.max(...xs)];
    assert.ok(from <= left && to >= right, `${name}: от ${from} до ${to}, нужно от ${left} до ${right}`);
  }
});
