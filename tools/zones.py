"""Обновляет таблицу поясов в site/time.js по базе tzdata этой машины.

Запуск из любой папки: python3 tools/zones.py
Координаты округлены до градуса: для палитры этого хватает.
"""
import json
import re
from pathlib import Path

TZ = Path('/usr/share/zoneinfo')
TARGET = Path(__file__).resolve().parent.parent / 'site' / 'time.js'


def degrees(text, width):
    sign, digits = -1 if text[0] == '-' else 1, text[1:]
    return round(sign * (int(digits[:width]) + int(digits[width:width + 2]) / 60))


zones = {}
for line in (TZ / 'zone.tab').read_text().splitlines():
    if line.startswith('#'):
        continue
    _, place, name = line.split('\t')[:3]
    lat, lon = re.match(r'([+-]\d+)([+-]\d+)$', place).groups()
    zones[name] = (degrees(lat, 2), degrees(lon, 3))

# Простые переименования: в базе может быть любое из двух названий.
for old, new in {
    'Asia/Calcutta': 'Asia/Kolkata', 'Europe/Kiev': 'Europe/Kyiv',
    'Asia/Saigon': 'Asia/Ho_Chi_Minh', 'Asia/Katmandu': 'Asia/Kathmandu',
    'Asia/Rangoon': 'Asia/Yangon', 'Atlantic/Faeroe': 'Atlantic/Faroe',
    'America/Buenos_Aires': 'America/Argentina/Buenos_Aires',
    'America/Godthab': 'America/Nuuk',
}.items():
    if new in zones:
        zones.setdefault(old, zones[new])
    elif old in zones:
        zones.setdefault(new, zones[old])

# Эти старые названия база ведёт к другому месту с тем же временем.
for old, new in {
    'America/Coral_Harbour': 'America/Atikokan', 'Africa/Asmera': 'Africa/Asmara',
    'Pacific/Truk': 'Pacific/Chuuk', 'Pacific/Ponape': 'Pacific/Pohnpei',
    'Africa/Timbuktu': 'Africa/Bamako', 'Antarctica/South_Pole': 'Antarctica/McMurdo',
}.items():
    zones[old] = zones[new]
zones['Atlantic/Jan_Mayen'] = (71, -8)
zones['Pacific/Yap'] = (10, 138)

links = [line.split()[1:] for line in (TZ / 'tzdata.zi').read_text().splitlines() if line.startswith('L ')]
for target, name in links:
    if '/' in name and not name.startswith('Etc/') and target in zones:
        zones.setdefault(name, zones[target])
for target, name in links:  # координаты есть только у имени-ссылки
    if '/' in target and not target.startswith('Etc/') and name in zones:
        zones.setdefault(target, zones[name])

row = 'const ZONES = ' + json.dumps(zones, separators=(',', ':')) + ';'
text, count = re.subn(r'^const ZONES = .*$', lambda _: row, TARGET.read_text(), flags=re.M)
assert count == 1, 'в site/time.js нет строки const ZONES'
TARGET.write_text(text)
print(f'поясов: {len(zones)}, скрипт: {TARGET.stat().st_size} байт')
