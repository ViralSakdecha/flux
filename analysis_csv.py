"""Parse traffic observations without mixing interval counts and hourly rates."""
import csv
import re
from datetime import datetime
from io import StringIO

ALIASES = {
    'j': 'junction junctionid intersection intersectionid location site road sensorid station',
    's': 'side direction approach arm',
    'date': 'date day observationdate',
    'time': 'datetime timestamp time hour starttime intervalstart',
    'rate': 'vehiclesperhour vehicleshr vehicleshour vehperhour vehhr vehh vph hourlyrate pcuhr pcuperhour',
    'n': 'vehicles vehiclecount count total totalcount totalvehicles volume trafficvolume trafficcount',
    'kind': 'type class vehicletype vehicleclass category',
    'Car': 'cars car carcount',
    'Bike': 'bike bikes bikecount motorcycle motorcycles twowheelers',
    'Bus': 'bus buses buscount',
    'Truck': 'truck trucks truckcount',
    'Other': 'other others othercount',
}
SIDES = dict(zip('NESW', ['North', 'East', 'South', 'West']))
CONFIG = {'fixed': [15]*4, 'headway': 1, 'single': False}


def key(value):
    return re.sub('[^a-z0-9]', '', value.lower())


def number(value, low=0, high=100000000):
    if not re.fullmatch(r'\d+(?:\.0+)?', value):
        raise ValueError(f'Expected a whole number, got "{value[:36]}"')
    n = int(value.split('.')[0])
    if not low <= n <= high:
        raise ValueError(f'Expected a number between {low} and {high}')
    return n


def clock(value, day):
    if value:
        parts = re.split(r'[T ]', value, maxsplit=1)
        if len(parts) == 2 and re.match(r'^\d+[-/]', parts[0]):
            day, value = parts
        if re.fullmatch(r'\d{1,2}', value):
            hour = number(value, 0, 23)
        else:
            for fmt in ('%H:%M', '%H:%M:%S', '%I:%M:%S %p', '%I:%M %p'):
                try:
                    hour = datetime.strptime(value, fmt).hour
                    break
                except ValueError:
                    pass
            else:
                raise ValueError('Use HH:MM or YYYY-MM-DD HH:MM:SS for time')
    else:
        hour = None
    if day:
        if day.isdigit():
            day = f'Day {number(day, 1, 31):02}'
        else:
            try:
                day = datetime.strptime(day.replace('/', '-'), '%Y-%m-%d').date().isoformat()
            except ValueError:
                raise ValueError('Use YYYY-MM-DD or a day number from 1 to 31') from None
    return day, hour


def parse(data):
    try:
        text = data.decode('utf-8-sig')
    except UnicodeDecodeError:
        raise ValueError('Save the file as UTF-8 CSV and retry.') from None
    if '\0' in text:
        raise ValueError('Expected a text CSV, not a binary file.')
    lines = text.splitlines()
    sample = next((x for x in lines if x.strip() and not x.lstrip().startswith('#')
                   and x.strip().lower() != 'single'), '')
    delimiter = max(',;\t', key=sample.count)
    config, seen = CONFIG.copy(), set()
    rows, errors, columns = [], [], {}
    pcu = any('pcu/hour' in x.lower() for x in lines if x.lstrip().startswith('#'))
    width = 0
    try:
        reader = csv.reader(StringIO(text), delimiter=delimiter, strict=True)
        for raw in reader:
            line = reader.line_num
            fields = [x.strip() for x in raw]
            if not fields or (len(fields) == 1 and not fields[0]) or fields[0].startswith('#'):
                continue
            try:
                tag = fields[0].lower()
                if not columns and tag in CONFIG:
                    size = {'single': 1, 'fixed': 5, 'headway': 2}[tag]
                    if tag in seen or len(fields) != size:
                        raise ValueError('Invalid or duplicate simulator setting')
                    seen.add(tag)
                    if tag == 'fixed':
                        config[tag] = [number(x, 5, 180) for x in fields[1:]]
                    elif tag == 'headway':
                        config[tag] = number(fields[1], 1, 10)
                    else:
                        config[tag] = True
                    continue
                if not columns:
                    width = len(fields)
                    if width == 3 and fields[0].isdigit():
                        columns = {'j': 0, 's': 1, 'rate': 2}
                    else:
                        for i, name in enumerate(fields):
                            for field, aliases in ALIASES.items():
                                if key(name) in aliases.split():
                                    if field in columns:
                                        raise ValueError(f'Duplicate field for {name[:32]}')
                                    columns[field] = i
                                    pcu |= key(name) in ('pcuhr', 'pcuperhour')
                        if not columns.keys() & {'rate','n','kind','Car','Bike','Bus','Truck','Other'}:
                            raise ValueError('Add a count, vehicles_per_hour, vehicle_type or vehicle class column')
                        if 'rate' in columns and 'n' in columns:
                            raise ValueError('Choose either counts or hourly rates in one file')
                        continue
                if len(fields) != width:
                    raise ValueError(f'Expected {width} fields, found {len(fields)}')
                def get(name, default=''):
                    if name not in columns:
                        return default
                    value = fields[columns[name]]
                    if not value or len(value) > 96:
                        raise ValueError(f'Missing or long value in column {columns[name]+1}')
                    return value
                j = get('j', '1')
                s = get('s').upper()
                s = next((k for k,v in SIDES.items() if s in (k, v.upper())), s)
                day, hour = clock(get('time'), get('date'))
                mix = {k: number(get(k)) for k in ('Car','Bike','Bus','Truck','Other') if k in columns}
                metric = 'rate' if 'rate' in columns else 'n'
                n = number(get(metric)) if metric in columns else (sum(mix.values()) if mix else 1)
                if 'kind' in columns:
                    if mix:
                        raise ValueError('Choose one vehicle_type field or separate class columns')
                    kind = get('kind').title()
                    mix = {kind: n}
                if mix and n != sum(mix.values()):
                    raise ValueError(f'Total {n} differs from class sum {sum(mix.values())}')
                rows.append(dict(j=j, s=s, date=day, hour=hour, n=n, mix=mix, row=line))
            except ValueError as exc:
                errors.append(f'Line {line} · {exc}')
                if len(errors) >= 5:
                    break
            if len(rows) > 100000:
                raise ValueError('Split the file into batches of up to 100,000 rows.')
    except csv.Error as exc:
        raise ValueError(f'Invalid CSV near line {reader.line_num} · {exc}') from None
    if errors:
        raise ValueError('\n'.join(errors))
    if not rows:
        raise ValueError('No observations found. Include at least one data row.')
    rate = 'rate' in columns
    if rate:
        keys = {(r['date'], r['hour'], r['j'], r['s'], tuple(r['mix']) if 'kind' in columns else '') for r in rows}
        if len(keys) < len(rows):
            raise ValueError('Duplicate hourly rate for one approach. Use one rate per approach, class and hour.')
    return dict(rows=rows, rate=rate, config=config, pcu=pcu, timed='time' in columns,
                hasJ='j' in columns, hasSide='s' in columns)
