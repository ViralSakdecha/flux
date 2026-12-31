"""Recreate the synthetic four-approach demo. Coordinates are illustrative."""
import csv
from datetime import date, timedelta
from pathlib import Path
from random import Random

rng = Random(124)
roads = [
    ('Garden Road', 'N', 0, 2, 860, 50, '72.570 23.039,72.571 23.036,72.571 23.033'),
    ('Union Avenue', 'E', 90, 2, 790, 45, '72.577 23.034,72.574 23.033,72.571 23.033'),
    ('Library Lane', 'S', 180, 1, 520, 40, '72.572 23.027,72.571 23.030,72.571 23.033'),
    ('Canal Street', 'W', 270, 2, 740, 50, '72.565 23.032,72.568 23.033,72.571 23.033'),
]
pattern = [9, 7, 6, 5, 8, 13, 26, 59, 95, 79, 57, 49, 56, 55, 50, 58, 74, 96, 89, 62, 47, 36, 24, 14]
with Path(__file__).with_name('history.csv').open('w', newline='', encoding='utf-8') as f:
    output = csv.writer(f, lineterminator='\n')
    output.writerow(['# Synthetic hourly observations. No field measurements.'])
    output.writerow(['date', 'hour', 'junction', 'road', 'side', 'bearing', 'lanes', 'count',
                     'interval_minutes', 'speed_kmh', 'free_flow_kmh', 'capacity_vph', 'geometry'])
    for i in range(28):
        day = date(2026, 5, 4) + timedelta(days=i)
        for hour, ratio in enumerate(pattern):
            for name, side, angle, lanes, capacity, free, shape in roads:
                factor = 0.73 if day.weekday() >= 5 else 1
                factor *= 1.17 if (side in 'NW') == (hour < 12) else 0.8
                count = round(capacity * ratio / 100 * factor * rng.uniform(.91, 1.09))
                speed = free * max(.19, 1 - .61 * (count / capacity)**2) * rng.uniform(.94, 1.04)
                output.writerow([day, hour, 'Central', name, side, angle, lanes, count, 60,
                                 round(speed, 1), free, capacity, f'LINESTRING ({shape})'])
