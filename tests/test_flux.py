from collections import Counter
import unittest

from analysis_csv import parse
from flux import BASE, BINARY, compare


class CSVTests(unittest.TestCase):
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


@unittest.skipUnless(BINARY.exists(), 'build the simulator for integration tests')
class BenchmarkTests(unittest.TestCase):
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
