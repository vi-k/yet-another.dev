// Chrome без окна и маленький сервер для замеров. Нужен установленный Chrome;
// другой путь к нему задаёт переменная CHROME.
import {spawn} from 'node:child_process';
import {createServer} from 'node:http';
import {mkdtempSync, readFileSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {extname, join, normalize} from 'node:path';

const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const TYPES = {'.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.woff2': 'font/woff2'};

// Отдаёт папку по адресу с префиксом, как Pages: чужой адрес — 404.html.
export const serve = (folder, prefix = '/', port = 0) => new Promise(resolve => {
  const server = createServer((request, response) => {
    let path = decodeURIComponent(new URL(request.url, 'http://x').pathname);
    const send = (status, file) => {
      const body = readFileSync(join(folder, file));
      response.writeHead(status, {'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-store'}).end(body);
    };
    try {
      if (!path.startsWith(prefix)) throw new Error('чужой адрес');
      path = normalize('/' + path.slice(prefix.length));
      send(200, path.endsWith('/') ? path + 'index.html' : path);
    } catch {
      try { send(404, '404.html'); } catch { response.writeHead(404).end(); }
    }
  });
  server.listen(port, '127.0.0.1', () => resolve({
    url: `http://127.0.0.1:${server.address().port}${prefix}`,
    close: () => { server.close(); server.closeAllConnections(); },
  }));
});

export const open = async () => {
  const profile = mkdtempSync(join(tmpdir(), 'yad-chrome-'));
  const chrome = spawn(CHROME, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run', '--hide-scrollbars', '--force-color-profile=srgb', 'about:blank'], {stdio: ['ignore', 'ignore', 'pipe']});
  const exited = new Promise(done => chrome.once('exit', done));
  const endpoint = await new Promise((resolve, reject) => {
    let log = '';
    chrome.stderr.on('data', chunk => {
      log += chunk;
      const found = log.match(/ws:\/\/\S+/);
      if (found) resolve(found[0]);
    });
    chrome.once('error', reject);
    chrome.once('exit', () => reject(new Error('Chrome не запустился: ' + log)));
  });
  const socket = new WebSocket(endpoint);
  await new Promise(done => socket.addEventListener('open', done, {once: true}));
  let id = 0, session;
  const waiting = new Map(), listeners = new Set();
  socket.addEventListener('message', ({data}) => {
    const message = JSON.parse(data);
    if (!message.id) return listeners.forEach(f => f(message.method, message.params));
    const {resolve, reject} = waiting.get(message.id);
    waiting.delete(message.id);
    message.error ? reject(new Error(message.error.message)) : resolve(message.result);
  });
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    waiting.set(++id, {resolve, reject});
    socket.send(JSON.stringify({id, method, params, sessionId: session}));
  });
  const {targetId} = await send('Target.createTarget', {url: 'about:blank'});
  session = (await send('Target.attachToTarget', {targetId, flatten: true})).sessionId;
  await Promise.all(['Page', 'Runtime', 'Network', 'Log'].map(domain => send(domain + '.enable')));

  return {
    send,
    on: f => listeners.add(f),
    evaluate: async code => {
      const {result, exceptionDetails} = await send('Runtime.evaluate', {expression: code, awaitPromise: true, returnByValue: true});
      if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
      return result.value;
    },
    size: (width, height) => send('Emulation.setDeviceMetricsOverride', {width, height, deviceScaleFactor: 1, mobile: false}),
    go: async url => {
      const loaded = new Promise(done => {
        const f = method => { if (method === 'Page.loadEventFired') { listeners.delete(f); done(); } };
        listeners.add(f);
      });
      await send('Page.navigate', {url});
      await loaded;
    },
    shot: async () => (await send('Page.captureScreenshot', {format: 'png'})).data,
    close: async () => {
      socket.close();
      chrome.kill();
      await exited;
      rmSync(profile, {recursive: true, force: true, maxRetries: 5});
    },
  };
};
