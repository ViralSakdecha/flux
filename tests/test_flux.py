from collections import Counter
from datetime import datetime, timedelta
from pathlib import Path
import subprocess
import tempfile
import unittest

from analysis_csv import parse
from flux import BASE, BINARY, compare

ORIGINAL = b'single\nheadway,2\nfixed,30,15,30,15\n1,N,438\n'
PADDED = (b'\xef\xbb\xbf"# Source, counts",,,,\r\nsingle,,,,\r\nheadway,2,,,\r\n'
          b'fixed,30,15,30,15\r\n1,N,438,,\r\n')


class CSVTests(unittest.TestCase):
    def test_spreadsheet_padding(self):
        data = parse(PADDED)
        self.assertEqual(data['config'], parse(ORIGINAL)['config'])
        self.assertEqual(data['rows'][0]['n'], 438)

    def test_interval_offset(self):
        header = b'timestamp,count,interval_minutes\n'
        data = parse(header + b'2026-01-01 08:15:00,10,15')
        self.assertEqual(data['rows'][0]['seconds'], 900)
        with self.assertRaisesRegex(ValueError, 'cross a clock hour'):
            parse(header + b'2026-01-01 08:45:01,10,15')

    def test_sample(self):
        result = parse((BASE / 'dashboard/sample.csv').read_bytes())
        self.assertFalse(result['rate'])
        hours = Counter()
        for row in result['rows']:
            hours[row['hour']] += row['n']
        self.assertEqual(len(hours), 24)
        self.assertEqual(sum(hours.values()), 22329)
        self.assertEqual(hours.most_common(1), [(18, 1841)])

    def test_legacy_inputs(self):
        for filename, total, single in [('counts.csv', 2450, False), ('nehrunagar.csv', 2210, True)]:
            result = parse((BASE / filename).read_bytes())
            self.assertTrue(result['rate'])
            self.assertEqual(sum(r['n'] for r in result['rows']), total)
            self.assertEqual(result['config']['single'], single)
            self.assertEqual(result['pcu'], single)

    def test_interval_schema(self):
        result = parse(b'Time,Date,Day of the week,CarCount,BikeCount,BusCount,TruckCount,Total,Traffic Situation\n'
                       b'12:15:00 PM,4,Tuesday,3,4,2,0,9,normal')
        row = result['rows'][0]
        self.assertEqual((row['hour'], row['date'], row['n']), (12, 'Day 04', 9))

    def test_datetime_schema(self):
        row = parse(b'DateTime,Junction,Vehicles,ID\n2025-01-05 21:30:00,3,12,7')['rows'][0]
        self.assertEqual((row['date'], row['hour'], row['j'], row['n']), ('2025-01-05',21,'3',12))

    def test_events_and_quoted_values(self):
        result = parse(b'\xef\xbb\xbflocation;vehicle_type;direction\n"High; Road";car;South')
        row = result['rows'][0]
        self.assertEqual((row['j'], row['s'], row['mix']), ('High; Road','S',{'Car': 1}))

    def test_rates_in_separate_hours(self):
        data = parse(b'hour,side,vph\n0,N,23\n1,N,28')
        self.assertTrue(data['rate'])
        self.assertEqual(len(data['rows']), 2)

    def test_invalid_rows_reject_entire_file(self):
        for data in [b'', b'\0', b'\xff', b'# blank', b'a,b,c\n3,4,5', b'count\n1\n-1',
                     b'1,N,15\n1,North,15', b'cars,total\n1,2', b'time,count\n25:60,3',
                     b'vehicles_per_hour,count\n5,2', b'count\n1,2', b'single\nheadway,0\n1,N,4',
                     b'count\n1.25', b'count\n"unfinished', b'date,count\n2025-02-29,9']:
            with self.subTest(data=data), self.assertRaises(ValueError):
                parse(data)

    def test_zero_is_valid(self):
        self.assertEqual(parse(b'count\n0')['rows'][0]['n'], 0)


class RoadTests(unittest.TestCase):
    def test_jashoda_census(self):
        rows = parse((BASE / 'dashboard/jashoda.csv').read_bytes())['rows']
        self.assertEqual(len(rows), 72)
        for index, row in enumerate(rows):
            start = datetime(2024, 9, 21, 12) + timedelta(hours=index)
            self.assertEqual((row['date'], row['hour']), (start.date().isoformat(), start.hour))
            self.assertEqual(sum(row['mix'].values()), row['n'])
        # Annexure 3 reports totals by direction for each noon-to-noon period.
        totals = [sum(x['n'] for x in rows[i:i+24]) for i in (0, 24, 48)]
        self.assertEqual(totals, [59857+54858, 51241+56065, 55726+60365])
        self.assertEqual(sum(totals) / 3, 112704)

    def test_iskcon_approaches(self):
        d = parse((BASE / 'dashboard/iskcon.csv').read_bytes())
        self.assertTrue(d['rate'])
        self.assertFalse(d['pcu'])
        self.assertEqual(sum(r['n'] for r in d['rows']), 6107)
        self.assertEqual({r['s']: r['n'] for r in d['rows']},
                         {'N': 1770, 'E': 1495, 'S': 1423, 'W': 1419})
        self.assertEqual([a['lanes'] for a in d['layouts']], [4, 4, 4, 3])
        self.assertEqual([r['turns'] for r in d['rows']],
                         [[175, 1105, 490], [183, 916, 396], [141, 995, 287], [144, 991, 284]])
        for layout in d['layouts']:
            lon, lat = layout['points'][-1]
            self.assertAlmostEqual(lon, 72.5074, places=3)
            self.assertAlmostEqual(lat, 23.0273, places=3)

    def test_movement_rates_require_matching_vehicle_totals(self):
        for invalid in [
            b'vehicles_per_hour,left_vph,right_vph\n10,8,2',
            b'vehicles_per_hour,left_vph,through_vph,right_vph\n10,8,1,2',
            b'vehicles_per_hour,left_vph,through_vph,right_vph\n10,9,2,-1',
            b'pcu_hr,left_vph,through_vph,right_vph\n10,8,1,1',
            b'count,left_vph,through_vph,right_vph\n10,8,1,1',
        ]:
            with self.subTest(invalid=invalid), self.assertRaises(ValueError):
                parse(invalid)

    def test_camera_units(self):
        d = parse((BASE / 'dashboard/cameras.csv').read_bytes())
        self.assertTrue(d['pcu'] and d['rate'])
        self.assertFalse(d['timed'])
        self.assertEqual(len(d['rows']), 11)
        self.assertEqual(d['rows'][1]['capacity'], 3500)
        for mismatch in [b'pcu_hr,capacity_vph', b'vehicles_per_hour,capacity_pcu_hr',
                         b'count,capacity_pcu_hr', b'# no PCU/hour conversion\nvehicles_per_hour,capacity_pcu_hr']:
            with self.assertRaisesRegex(ValueError, 'Match units'):
                parse(mismatch + b'\n700,1400')

    def test_history(self):
        data = parse((BASE / 'dashboard/history.csv').read_bytes())
        self.assertEqual(len(data['rows']), 28 * 24 * 4)
        self.assertEqual(len(data['layouts']), 4)
        self.assertEqual(data['repeats'], 0)
        self.assertEqual(data['rows'][0]['speed'], 49.3)

    def test_speed_and_capacity(self):
        header = b'count,speed_kmh,free_flow_kmh,capacity_vph,interval_minutes\n'
        for row in [b'2,-1,60,900,60', b'2,NaN,60,900,60', b'2,30,0,800,60',
                    b'2,40,60,0,60', b'10,50,60,750,0']:
            with self.subTest(row=row), self.assertRaises(ValueError):
                parse(header + row)
        data = parse(header + b'2,,60,400,60\n2,0,60,400,60')
        self.assertIsNone(data['rows'][0]['speed'])
        self.assertEqual(data['rows'][1]['speed'], 0)

    def test_road_sample(self):
        data = parse((BASE / 'dashboard/roads.csv').read_bytes())
        self.assertEqual(len(data['layouts']), 7)
        self.assertEqual(len(data['rows']), 14)
        self.assertEqual(data['repeats'], 0)
        market = [r for r in data['rows'] if r['segment'] == 'M2']
        self.assertEqual([(r['hour'], r['n']) for r in market], [(8, 785), (17, 802)])
        self.assertEqual(market[0]['link'], market[1]['link'])
        self.assertEqual(data['layouts'][market[0]['link']]['lanes'], 3)

    def test_endpoints_match_wkt(self):
        straight = parse(b'road,start_lat,start_lon,end_lat,end_lon,count\nA,12,-45,-33,120,1')
        shape = parse(b'road,geometry,count\nA,"LINESTRING (-45 12,120 -33)",1')
        self.assertEqual(straight['layouts'], shape['layouts'])
        self.assertEqual(straight['layouts'][0]['points'], [(-45, 12), (120, -33)])

    def test_distinct_road_rates(self):
        data = parse(b'junction,road,segment_id,direction,bearing,vph\n'
                     b'A,Main,M1,NW,315,210\nA,Main,M10,NW,315,140\nA,Park,P1,NW,315,0')
        self.assertEqual(len(data['layouts']), 3)
        self.assertEqual(data['rows'][2]['n'], 0)
        self.assertEqual(data['layouts'][1]['bearing'], 315)
        with self.assertRaisesRegex(ValueError, 'Duplicate hourly rate'):
            parse(b'road,direction,vph\nMain,E,11\nMain,East,13')

    def test_duplicate_counts_are_retained_and_flagged(self):
        data = parse(b'road,hour,count\nMain,8,7\nMain,8,7\nMain,9,7')
        self.assertEqual(data['repeats'], 1)
        self.assertEqual(sum(r['n'] for r in data['rows']), 21)
        self.assertEqual(parse(b'road,vehicle_type\nMain,car\nMain,car')['repeats'], 0)

    def test_invalid_geometry_and_metadata(self):
        for raw in [
            b'road,count,lanes\nMain,1,0',
            b'road,count,bearing\nMain,1,NaN',
            b'road,count,bearing\nMain,1,361',
            b'road,count,lanes\nMain,1,2\nMain,2,3',
            b'road,count,start_lat\nMain,1,40',
            b'road,count,geometry\nMain,1,"LINESTRING (10 90,20 91)"',
            b'road,count,geometry\nMain,1,"LINESTRING (10 90,180.1 0)"',
            b'road,count,geometry\nMain,1,"LINESTRING (10 20,10 20)"',
            b'road,count,geometry\nMain,1,"LINESTRING (10 20,Infinity 0)"',
            b'road,count,geometry\nMain,1,"LINESTRING (10 20,10)"',
            b'road,count,geometry\nMain,1,"POINT (10 20)"',
            b'road,count,geometry,start_lon\nMain,1,"LINESTRING (1 2,3 4)",1',
            b'road,count,timestamp\nMain,1,08:00\nMain,2,2026-05-18 08:00'
        ]:
            with self.subTest(raw=raw), self.assertRaises(ValueError):
                parse(raw)


@unittest.skipUnless(BINARY.exists(), 'build the simulator for integration tests')
class BenchmarkTests(unittest.TestCase):
    def test_spreadsheet_padding(self):
        with tempfile.TemporaryDirectory() as tmp:
            def bench(data):
                path = Path(tmp) / 'input.csv'
                path.write_bytes(data)
                return subprocess.check_output([str(BINARY), 'bench', path.name], cwd=tmp)
            self.assertEqual(bench(PADDED), bench(ORIGINAL))

    def setUp(self):
        self.body = dict(single=True, rates={'1'+s: 0 for s in 'NESW'}, headway=1, fixed=[15]*4)

    def test_no_traffic(self):
        result = compare(self.body)
        self.assertEqual(len(result), 3)
        self.assertTrue(all(row[1:] == [0]*5 for row in result))

    def test_invalid_demand(self):
        self.body['rates']['1N'] = 3601
        with self.assertRaises(ValueError):
            compare(self.body)

    def test_reproducible_comparison(self):
        self.body['rates']['1N'] = 420
        first = compare(self.body)
        self.assertEqual(first, compare(self.body))
        self.assertTrue(all(row[1] > 0 for row in first))
