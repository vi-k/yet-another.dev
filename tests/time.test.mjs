import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import vm from 'node:vm';

const file = new URL('../site/time.js', import.meta.url);
const {ZONES, sun, phase, byHour, phaseAt} = createRequire(import.meta.url)(file.pathname);
const reference = JSON.parse(readFileSync(new URL('sun-reference.json', import.meta.url)));

// Когда солнце проходит высоту alt, в пределах часа от записанного момента.
const crossing = (around, alt, lat, lon) => {
  let best = Infinity, at;
  for (let t = around - 36e5; t <= around + 36e5; t += 5e3) {
    const miss = Math.abs(sun(new Date(t), lat, lon)[0] - alt);
    if (miss < best) [best, at] = [miss, t];
  }
  return at;
};

for (const r of reference) {
  test(`солнце: ${r.city}, ${r.date}`, () => {
    for (const [key, alt] of [['sunrise', -.833], ['sunset', -.833], ['dawn', -6], ['dusk', -6]]) {
      const expected = Date.parse(r[key]);
      const off = Math.abs(crossing(expected, alt, r.lat, r.lon) - expected) / 1000;
      assert.ok(off <= 60, `${key}: расхождение ${off} с`);
    }
  });
}

test('в таблице есть все пояса, которые знает браузер', () => {
  assert.deepEqual(Intl.supportedValuesOf('timeZone').filter(z => z !== 'UTC' && !ZONES[z]), []);
});

test('старое название пояса указывает туда же, что и новое', () => {
  const pairs = {
    'Asia/Calcutta': 'Asia/Kolkata', 'Europe/Kiev': 'Europe/Kyiv', 'Asia/Saigon': 'Asia/Ho_Chi_Minh',
    'Asia/Katmandu': 'Asia/Kathmandu', 'Asia/Rangoon': 'Asia/Yangon', 'America/Godthab': 'America/Nuuk',
    'America/Coral_Harbour': 'America/Atikokan', 'Africa/Asmera': 'Africa/Asmara',
    'Africa/Timbuktu': 'Africa/Bamako', 'Pacific/Truk': 'Pacific/Chuuk',
    'Pacific/Ponape': 'Pacific/Pohnpei', 'Antarctica/South_Pole': 'Antarctica/McMurdo',
  };
  for (const [old, now] of Object.entries(pairs)) {
    assert.ok(ZONES[now], now);
    assert.deepEqual(ZONES[old], ZONES[now], old);
  }
});

test('без пояса палитра идёт по часам', () => {
  const hours = {0: 'night', 4: 'night', 5: 'dawn', 8: 'dawn', 9: 'day', 16: 'day', 17: 'dusk', 20: 'dusk', 21: 'night'};
  for (const [h, expected] of Object.entries(hours)) assert.equal(byHour(+h), expected, h);
  for (let h = 0; h < 24; h++) {
    const date = new Date(2026, 11, 30, h, 30);
    for (const zone of ['UTC', 'Nowhere/City', 'toString', '', undefined]) {
      assert.equal(phaseAt(date, zone), byHour(h), `${zone} в ${h}`);
    }
  }
});

test('палитры сменяют друг друга по порядку', () => {
  const seen = [];
  for (let m = 0; m < 1440; m++) {
    const p = phaseAt(new Date(Date.parse('2026-12-30T00:00+05:00') + m * 6e4), 'Asia/Almaty');
    if (p !== seen.at(-1)) seen.push(p);
  }
  assert.deepEqual(seen, ['night', 'dawn', 'day', 'dusk', 'night']);
});

test('полярный день и полярная ночь', () => {
  for (const [date, expected] of [['2027-06-21', 'day'], ['2026-12-30', 'night']]) {
    for (let h = 0; h < 24; h++) {
      const at = new Date(Date.parse(date + 'T00:00Z') + h * 36e5);
      assert.equal(phaseAt(at, 'Arctic/Longyearbyen'), expected, `${date} ${h}`);
    }
  }
  assert.equal(phase(new Date('2027-06-21T12:00Z'), 78, 16), 'day');
});

// Скрипт в поддельном браузере: часы двигаем сами.
const browser = (start, zone) => {
  const state = {now: Date.parse(start), timers: [], listeners: {}, dataset: {}};
  class FakeDate extends Date {
    constructor(...a) { super(...(a.length ? a : [state.now])); }
    getHours() { return this.getUTCHours(); }
  }
  const document = {
    documentElement: {dataset: state.dataset},
    addEventListener: (name, f) => { state.listeners[name] = f; },
  };
  vm.runInNewContext(readFileSync(file, 'utf8'), {
    document, Date: FakeDate,
    Intl: {DateTimeFormat: () => ({resolvedOptions: () => {
      if (zone instanceof Error) throw zone;
      return {timeZone: zone};
    }})},
    setInterval: (f, ms) => state.timers.push([f, ms]),
  });
  return state;
};

test('палитра стоит сразу после загрузки и меняется вместе с солнцем', () => {
  const page = browser('2026-12-30T07:00Z', 'Asia/Almaty');
  assert.equal(page.dataset.t, 'day');
  assert.equal(page.timers.length, 1);
  assert.equal(page.timers[0][1], 60000);
  page.now = Date.parse('2026-12-30T11:30Z');
  page.timers[0][0]();
  assert.equal(page.dataset.t, 'dusk');
  page.now = Date.parse('2026-12-30T18:00Z');
  page.listeners.visibilitychange();
  assert.equal(page.dataset.t, 'night');
});

test('браузер не сказал пояс — палитра по часам', () => {
  assert.equal(browser('2026-12-30T18:00Z', new Error('нет Intl')).dataset.t, 'dusk');
  assert.equal(browser('2026-12-30T10:00Z', undefined).dataset.t, 'day');
});
