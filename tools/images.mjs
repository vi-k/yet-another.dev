// Картинки для превью ссылок и значок для iPhone. Запуск: node tools/images.mjs
// Имя и должность берутся со страниц, поэтому после их правки запусти снова.
import {writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {open, serve} from './chrome.mjs';

const site = fileURLToPath(new URL('../site', import.meta.url));
const server = await serve(site), chrome = await open();
const save = async name => {
  await chrome.evaluate('document.fonts.ready.then(() => 1)');
  writeFileSync(`${site}/img/${name}.png`, Buffer.from(await chrome.shot(), 'base64'));
};
try {
  await chrome.size(1200, 630);
  for (const [lang, page] of [['en', ''], ['ru', 'ru/']]) {
    await chrome.go(server.url + page);
    await chrome.evaluate(`(() => {
      document.documentElement.dataset.t = 'day';
      document.querySelectorAll('.lead,.con,nav').forEach(e => e.remove());
      const style = document.createElement('style');
      style.textContent = ':root{--sx:64px!important}.hero{min-height:0;height:630px;--art:460px;padding:0}.hero .in{width:1072px}.top{padding-top:34px;font-size:26px}h1{font-size:92px;margin-top:14px}.role{font-size:36px;margin-top:16px}';
      document.head.append(style);
    })()`);
    await save('og-' + lang);
  }
  await chrome.size(180, 180);
  await chrome.go(server.url);
  await chrome.evaluate(`document.body.innerHTML = '<img src="img/favicon.svg" style="position:fixed;inset:-14px;width:208px;height:208px">'; document.images[0].decode().then(() => 1)`);
  await save('apple-touch-icon');
} finally {
  await chrome.close();
  server.close();
}
