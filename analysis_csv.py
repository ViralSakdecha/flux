"""Parse traffic observations without mixing interval counts and hourly rates."""
import csv
import math
import re
from datetime import datetime
from io import StringIO

ALIASES = {
    'j': 'junction junctionid intersection intersectionid location site sensorid station',
    'road': 'road roadname street streetname route highway segment link corridor',
    'segment': 'segmentid linkid roadid',
    'lanes': 'lanes lanecount numberoflanes',
    'speed': 'speedkmh speedkph avgspeedkmh averagespeedkmh',
    'free': 'freeflowkmh freeflowspeedkmh freeflowkph',
    'capacity': 'capacityvph capacityvehiclesperhour hourlycapacity capacitypcuhr capacitypcuperhour',
    'interval': 'intervalminutes durationminutes',
    'bearing': 'bearing bearingdeg azimuth',
    'left': 'leftvph leftturnvph',
    'through': 'throughvph straightvph',
    'right': 'rightvph rightturnvph',
    'geometry': 'geometry wkt linestring',
    'x1': 'fromlon startlon startlng fromlng startlongitude',
    'y1': 'fromlat startlat startlatitude',
    'x2': 'tolon endlon endlng tolng endlongitude',
    'y2': 'tolat endlat endlatitude',
    's': 'side direction approach arm traveldirection',
    'date': 'date day observationdate',
    'time': 'datetime timestamp time hour starttime intervalstart',
    'rate': 'vehiclesperhour vehicleshr vehicleshour vehperhour vehhr vehh vph hourlyrate pcuhr pcuperhour',
    'n': 'vehicles vehiclecount count total totalcount totalvehicles volume trafficvolume trafficcount',
    'kind': 'type class vehicletype vehicleclass category',
    'Car': 'cars car carcount',
    'Bike': 'bike bikes bikecount motorcycle motorcycles twowheelers',
    'Auto rickshaw': 'autorickshaw autorickshaws',
    'Bus': 'bus buses buscount',
    'Truck': 'truck trucks truckcount',
    'Other': 'other others othercount',
}
SIDES = dict(zip('NESW', ['North', 'East', 'South', 'West']))
CONFIG = {'fixed': [15]*4, 'headway': 1, 'single': False}
MOVEMENTS = ('left', 'through', 'right')


def key(value):
    return re.sub('[^a-z0-9]', '', value.lower())


def number(value, low=0, high=100000000):
    if not re.fullmatch(r'\d+(?:\.0+)?', value):
        raise ValueError(f'Expected a whole number, got "{value[:36]}"')
    n = int(value.split('.')[0])
    if not low <= n <= high:
        raise ValueError(f'Expected a number between {low} and {high}')
    return n


def decimal(value, low, high, label='coordinate or angle'):
    try:
        n = float(value)
    except ValueError:
        n = math.nan
    if not math.isfinite(n) or not low <= n <= high:
        raise ValueError(f'Expected {label} between {low} and {high}')
    return n


def geometry(get, columns):
    endpoints = ['x1', 'y1', 'x2', 'y2']
    if 'geometry' in columns:
        match = re.fullmatch(r'LINESTRING\s*\(([^()]+)\)', get('geometry'), re.I)
        if not match:
            raise ValueError('Use LINESTRING (longitude latitude, longitude latitude, …)')
        pairs = [p.split() for p in match[1].split(',')]
    elif any(k in columns for k in endpoints):
        if not all(k in columns for k in endpoints):
            raise ValueError('Include start_lat, start_lon, end_lat and end_lon together')
        pairs = [[get('x1'), get('y1')], [get('x2'), get('y2')]]
    else:
        return None
    if not 2 <= len(pairs) <= 500 or any(len(p) != 2 for p in pairs):
        raise ValueError('Use 2–500 longitude/latitude pairs per segment')
    points = [(decimal(x, -180, 180), decimal(y, -90, 90)) for x, y in pairs]
    if len(set(points)) < 2:
        raise ValueError('Road geometry must contain distinct points')
    return points


def clock(value, day):
    seconds = 0
    if value:
        parts = re.split(r'[T ]', value, maxsplit=1)
        if len(parts) == 2 and re.match(r'^\d+[-/]', parts[0]):
            day, value = parts
        if re.fullmatch(r'\d{1,2}', value):
            hour = number(value, 0, 23)
        else:
            for fmt in ('%H:%M', '%H:%M:%S', '%I:%M:%S %p', '%I:%M %p'):
                try:
                    parsed = datetime.strptime(value, fmt)
                    hour = parsed.hour
                    seconds = parsed.minute * 60 + parsed.second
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
    return day, hour, seconds


def parse(data):
    try:
        text = data.decode('utf-8-sig')
    except UnicodeDecodeError:
        raise ValueError('Save the file as UTF-8 CSV and retry.') from None
    if '\0' in text:
        raise ValueError('Expected a text CSV, not a binary file.')
    lines = text.splitlines()
    sample = next((x for x in lines if x.strip() and not x.lstrip().startswith(('#', '"#'))
                   and x.strip().rstrip(',;\t').lower() != 'single'), '')
    delimiter = max(',;\t', key=sample.count)
    config, seen = CONFIG.copy(), set()
    rows, errors, columns, segments = [], [], {}, {}
    layouts, observed = [], set()
    repeats = 0
    pcu = any('pcu/hour' in x.lower() for x in lines if x.lstrip().startswith(('#', '"#')))
    width = 0
    try:
        reader = csv.reader(StringIO(text), delimiter=delimiter, strict=True)
        for raw in reader:
            line = reader.line_num
            fields = [x.strip() for x in raw]
            if not any(fields) or fields[0].startswith('#'):
                continue
            # Spreadsheet editors pad legacy directives and count rows to the
            # width of the longest record. Never discard nonempty extra cells.
            if not columns:
                while fields and not fields[-1]:
                    fields.pop()
            elif len(fields) > width and not any(fields[width:]):
                fields = fields[:width]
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
                        # Comments only supply units for headerless legacy files.
                        pcu = False
                        for i, name in enumerate(fields):
                            for field, aliases in ALIASES.items():
                                if key(name) in aliases.split():
                                    if field in columns:
                                        raise ValueError(f'Duplicate field for {name[:32]}')
                                    columns[field] = i
                                    pcu |= key(name) in ('pcuhr', 'pcuperhour')
                        if 'geometry' in columns and columns.keys() & {'x1','x2','y1','y2'}:
                            raise ValueError('Use either a LINESTRING or endpoint columns')
                        if not columns.keys() & {'rate','n','kind','Car','Bike','Auto rickshaw','Bus','Truck','Other'}:
                            raise ValueError('Add a count, vehicles_per_hour, vehicle_type or vehicle class column')
                        if 'rate' in columns and 'n' in columns:
                            raise ValueError('Choose either counts or hourly rates in one file')
                        if any(k in columns for k in MOVEMENTS):
                            if pcu or not all(k in columns for k in ('rate', *MOVEMENTS)):
                                raise ValueError('Use left_vph, through_vph and right_vph together with vehicles_per_hour')
                            if columns.keys() & {'Car','Bike','Auto rickshaw','Bus','Truck','Other'}:
                                raise ValueError('For turn rates by class use one vehicle_type per row')
                        if 'capacity' in columns:
                            pcu_capacity = key(fields[columns['capacity']]).startswith('capacitypcu')
                            if pcu_capacity != pcu or (pcu and 'rate' not in columns):
                                raise ValueError('Match units: pcu_hr with capacity_pcu_hr or vehicle counts/rates with capacity_vph')
                        continue
                if len(fields) != width:
                    raise ValueError(f'Expected {width} fields, found {len(fields)}')
                def get(name, default=''):
                    if name not in columns:
                        return default
                    value = fields[columns[name]]
                    if not value or len(value) > (32000 if name == 'geometry' else 96):
                        raise ValueError(f'Missing or long value in column {columns[name]+1}')
                    return value
                j = get('j', '1')
                s = get('s').upper()
                s = next((k for k,v in SIDES.items() if s in (k, v.upper())), s)
                road, segment = get('road'), get('segment')
                segment_key = (j, road, segment, s)
                layout = dict(points=geometry(get, columns),
                              lanes=number(get('lanes'), 1, 64) if 'lanes' in columns else None,
                              bearing=decimal(get('bearing'), 0, 360) if 'bearing' in columns else None)
                if segment_key not in segments:
                    segments[segment_key] = len(layouts)
                    layouts.append(layout)
                segment_index = segments[segment_key]
                if layouts[segment_index] != layout:
                    raise ValueError('Conflicting geometry, bearing or lane count. Give each road section a unique segment_id')
                day, hour, seconds = clock(get('time'), get('date'))
                mix = {k: number(get(k)) for k in ('Car','Bike','Auto rickshaw','Bus','Truck','Other') if k in columns}
                metric = 'rate' if 'rate' in columns else 'n'
                n = number(get(metric)) if metric in columns else (sum(mix.values()) if mix else 1)
                if 'kind' in columns:
                    if mix:
                        raise ValueError('Choose one vehicle_type field or separate class columns')
                    kind = get('kind').title()
                    mix = {kind: n}
                if mix and n != sum(mix.values()):
                    raise ValueError(f'Total {n} differs from class sum {sum(mix.values())}')
                if 'rate' not in columns and ('kind' not in columns or 'n' in columns):
                    signature = tuple(fields)
                    repeats += signature in observed
                    observed.add(signature)
                readings = {}
                if 'left' in columns:
                    turns = [number(get(k)) for k in MOVEMENTS]
                    if sum(turns) != n:
                        raise ValueError(f'Turn rates sum to {sum(turns)}, expected {n} vehicles/hour')
                    readings['turns'] = turns
                if 'interval' in columns:
                    readings['interval'] = number(get('interval'), 1, 60)
                    if seconds + readings['interval'] * 60 > 3600:
                        raise ValueError('Split intervals that cross a clock hour into separate counts')
                    readings['seconds'] = seconds
                for field, low, high in [('speed', 0, 500), ('free', 0.1, 500), ('capacity', 1, 1000000)]:
                    if field in columns:
                        raw_value = fields[columns[field]]
                        readings[field] = decimal(raw_value, low, high, field) if raw_value else None
                rows.append(dict(j=j, s=s, date=day, hour=hour, n=n, mix=mix, row=line,
                                 road=road, segment=segment, link=segment_index, **readings))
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
    if any(r['date'] for r in rows) and not all(r['date'] for r in rows):
        raise ValueError('Use dates consistently. Some timestamps have no date.')
    rate = 'rate' in columns
    if rate:
        keys = {(r['date'], r['hour'], r['link'], tuple(r['mix']) if 'kind' in columns else '') for r in rows}
        if len(keys) < len(rows):
            raise ValueError('Duplicate hourly rate for one approach. Use one rate per approach, class and hour.')
    return dict(rows=rows, layouts=layouts, repeats=repeats, rate=rate, config=config, pcu=pcu, timed='time' in columns,
                hasJ='j' in columns, hasSide='s' in columns)
