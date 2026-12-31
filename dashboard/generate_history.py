"""Synthetic readings on selected OpenStreetMap approaches to Nehrunagar Circle."""
import csv
import json
from datetime import date, timedelta
from pathlib import Path
from random import Random

rng = Random(124)
source = json.loads(Path(__file__).with_name('nehrunagar.json').read_text(encoding='utf-8'))
roads = [('N', 0, 2, 860, 50), ('E', 90, 2, 790, 45), ('S', 180, 1, 520, 40), ('W', 270, 2, 740, 50)]
pattern = [9, 7, 6, 5, 8, 13, 26, 59, 95, 79, 57, 49, 56, 55, 50, 58, 74, 96, 89, 62, 47, 36, 24, 14]
with Path(__file__).with_name('history.csv').open('w', newline='', encoding='utf-8') as f:
    output = csv.writer(f, lineterminator='\n')
    output.writerow(['# Synthetic hourly observations. No field measurements. ' + source['credit']])
    output.writerow(['date', 'hour', 'junction', 'road', 'side', 'bearing', 'lanes', 'count',
                     'interval_minutes', 'speed_kmh', 'free_flow_kmh', 'capacity_vph', 'geometry'])
    for i in range(28):
        day = date(2026, 5, 4) + timedelta(days=i)
        for hour, ratio in enumerate(pattern):
            for side, angle, lanes, capacity, free in roads:
                arm = source['approaches'][side]
                shape = ', '.join(f'{x} {y}' for x, y in arm['points'])
                factor = 0.73 if day.weekday() >= 5 else 1
                factor *= 1.17 if (side in 'NW') == (hour < 12) else 0.8
                count = round(capacity * ratio / 100 * factor * rng.uniform(.91, 1.09))
                speed = free * max(.19, 1 - .61 * (count / capacity)**2) * rng.uniform(.94, 1.04)
                output.writerow([day, hour, 'Nehrunagar', arm['name'], side, angle, lanes, count, 60,
                                 round(speed, 1), free, capacity, f'LINESTRING ({shape})'])
