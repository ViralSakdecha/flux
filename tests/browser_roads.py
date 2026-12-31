"""Optional end-to-end checks. Run from the repo root with python -m tests.browser_roads."""
import threading
import unittest
import csv
import xml.etree.ElementTree as ET
from http.server import ThreadingHTTPServer

from playwright.sync_api import sync_playwright

from analysis_csv import parse
from flux import Handler


class BrowserTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        server = ThreadingHTTPServer(('127.0.0.1', 0), Handler)
        cls.addClassCleanup(server.server_close)
        threading.Thread(target=server.serve_forever, daemon=True).start()
        cls.addClassCleanup(server.shutdown)
        cls.url = f'http://127.0.0.1:{server.server_port}'
        playwright = sync_playwright().start()
        cls.addClassCleanup(playwright.stop)
        cls.browser = playwright.chromium.launch(channel='chrome', headless=True)
        cls.addClassCleanup(cls.browser.close)

    def setUp(self):
        self.page = self.browser.new_page()
        self.addCleanup(self.page.close)
        self.errors = []
        self.page.on('pageerror', lambda error: self.errors.append(str(error)))
        self.page.set_default_timeout(5000)
        self.page.goto(self.url)
        self.page.wait_for_selector('#map')

    def tearDown(self):
        self.assertEqual(self.errors, [])

    def test_comparison_coverage_export_and_drilldown(self):
        page = self.page
        page.click('[data-page="compare"]')
        page.click('#useSurvey')
        page.wait_for_selector('#daysCSV')
        self.assertEqual(page.input_value('#fromDate'), '2024-09-22')
        self.assertEqual(page.input_value('#toDate'), '2024-09-23')
        for total in ('107,023', '114,933', '+7,910', '+7.4%'):
            self.assertIn(total, page.locator('#dayResults .cards').inner_text())
        self.assertIn('+930', page.locator('#slice').inner_text())
        page.click('#swap')
        with page.expect_download() as report:
            page.click('#daysCSV')
        with report.value.path().open(encoding='utf-8') as handle:
            hours = list(csv.DictReader(handle))
        self.assertEqual(len(hours), 24)
        self.assertEqual(int(hours[18]['change']), -930)
        page.select_option('#fromDate', '2024-09-22')
        self.assertTrue(page.is_disabled('#daysCSV'))
        page.select_option('#fromDate', '2024-09-21')
        self.assertIn('12 / 24', page.locator('#dayResults .cards').inner_text())
        page.select_option('#toDate', '2024-09-24')
        self.assertIn('No complete hours', page.locator('#dayResults').inner_text())
        page.select_option('#toDate', '2024-09-22')
        page.click('[data-slot="18"]')
        page.click('#slice button')
        self.assertEqual(page.locator('#records tbody tr').count(), 1)
        self.assertIn('6,310', page.locator('#records tbody').inner_text())

    def test_mobile_map_turns_and_explorer(self):
        page = self.page
        page.set_viewport_size({'width': 375, 'height': 812})
        page.click('button.arm-label[data-arm=W]')
        self.assertEqual(page.input_value('#focusArm'), 'W')
        self.assertIn('1,419', page.locator('#turnMix').inner_text())
        self.assertIn('991', page.locator('#turnMix').inner_text())
        page.click('.demand-row[data-arm=W]')
        self.assertIn('6,107', page.locator('#turnMix').inner_text())
        self.assertEqual(page.evaluate('document.documentElement.scrollWidth'), 375)
        page.click('#menu')
        page.click('[data-page=data]')
        self.assertFalse(page.is_visible('#drawer'))
        page.get_by_role('button', name='Through').click()
        self.assertIn('East', page.locator('#records tbody tr').first.inner_text())
        page.get_by_role('button', name='Through').click()
        self.assertIn('North', page.locator('#records tbody tr').first.inner_text())
        page.fill('#search', 'unmatched')
        self.assertTrue(page.is_visible('.no-results'))
        self.assertEqual(page.evaluate('document.documentElement.scrollWidth'), 375)

    def test_uploaded_turns_use_schematic_and_no_survey_credit(self):
        page = self.page
        data = b'junction,side,vehicles_per_hour,lanes,left_vph,through_vph,right_vph\n'
        data += b'Square,N,0,1,0,0,0\nSquare,S,42,2,1,40,1\nSquare,E,42,2,5,30,7\nSquare,W,12,1,4,4,4\n'
        page.set_input_files('#file', {'name': 'iskcon.csv', 'mimeType': 'text/csv', 'buffer': data})
        page.wait_for_selector('.map-caption:has-text("Schematic")')
        self.assertEqual(page.locator('#chart image').count(), 0)
        self.assertIn('Tie', page.locator('.cards').inner_text())
        page.select_option('#focusArm', 'N')
        self.assertNotIn('NaN', page.locator('#view').inner_html())
        self.assertEqual(page.locator('#turnMix .ring b').inner_text(), '0')


    def test_forecast_and_capacity_export(self):
        page = self.page
        page.click('[data-page="forecast"]')
        page.click('#useHistory')
        page.wait_for_selector('#forecastCSV')
        self.assertIn('30,561', page.locator('#prediction').inner_text())
        page.click('#modelDemand')
        rates = page.locator('#arms [aria-label="Demand"]').all()
        self.assertEqual(len(rates), 4)
        self.assertEqual(sum(int(r.input_value()) for r in rates), 2742)
        page.click('#experiment .primary')
        self.assertEqual(page.locator('#result table').first.locator('tbody tr').count(), 3)
        page.select_option('#targetDate', '6')
        self.assertEqual(page.locator('#experiment').count(), 0)
        with page.expect_download() as report:
            page.click('#forecastCSV')
        with report.value.path().open(encoding='utf-8') as f:
            self.assertEqual(len(list(csv.DictReader(f))), 168)
        page.click('[data-page="congestion"]')
        page.select_option('#conditionFilter', 'Severe slowdown')
        self.assertEqual(page.locator('#readings tbody tr').count(), 8)
        with page.expect_download() as conditions:
            page.click('#conditionCSV')
        with conditions.value.path().open(encoding='utf-8') as f:
            self.assertEqual(len(list(csv.DictReader(f))), 8)

    def test_quarter_hour_export_preserves_coverage(self):
        page = self.page
        page.set_input_files('#file', {
            'name': 'intervals.csv', 'mimeType': 'text/csv',
            'buffer': (b'road,time,interval_minutes,count\n'
                       b'A,08:00,15,1\nA,08:15,15,2\nA,08:30,15,3\nA,08:45,15,4\nA,09:00,15,5'),
        })
        page.wait_for_selector('#Road')
        self.assertIn('Incomplete section-hours · 1', page.locator('#notice').inner_text())
        with page.expect_download() as report:
            page.click('#export')
            page.click('#csv')
        data = parse(report.value.path().read_bytes())
        self.assertEqual([r['seconds'] for r in data['rows']], [0, 900, 1800, 2700, 0])

    def test_offline_street_map_and_hour(self):
        page = self.page
        requested = []

        def offline(route):
            requested.append(route.request.url)
            route.abort()

        page.route('https://tile.openstreetmap.org/**', offline)
        page.get_by_text('history.csv', exact=True).click()
        page.wait_for_selector('#Date')
        page.wait_for_selector('#Road')
        page.click('#map')
        page.select_option('#scale', 'conditions')
        self.assertEqual(page.locator('#timeLabel').inner_text(), '08:00')
        self.assertIn('Severe slowdown',page.locator('#sectionInfo').inner_text())
        self.assertFalse(requested)
        page.click('#streetToggle')
        page.wait_for_selector('.tile-error')
        self.assertTrue(requested)
        self.assertEqual(page.locator('.overlay g').count(), 4)
        page.click('[aria-label="Zoom in"]')
        page.click('#streetToggle')
        self.assertTrue(page.locator('#plan').is_visible())

    def test_divided_road_preview_restore_and_overlapping_labels(self):
        page = self.page
        page.route('https://tile.openstreetmap.org/**', lambda route: route.abort())
        requests = []

        def streets(route):
            requests.append(route.request.url)
            route.fulfill(json={'elements': [
                {'id': 3, 'geometry': [{'lon': 72, 'lat': 23},
                                       {'lon': 72.0005, 'lat': 23.0001},
                                       {'lon': 72.001, 'lat': 23}]}]})

        page.route('https://overpass-api.de/**', streets)
        page.set_input_files('#file', {
            'name': 'directions.csv', 'mimeType': 'text/csv',
            'buffer': (b'road,side,start_lon,start_lat,end_lon,end_lat,count\n'
                       b'PrivateRoad,E,72,23,72.001,23,876\nPrivateRoad,W,72.001,23,72,23,456'),
        })
        page.wait_for_selector('#Road')
        page.click('#map')
        page.click('#streetToggle')
        page.click('button[data-link="1"]')
        self.assertFalse(requests)
        path = page.locator('.overlay [data-section="1"] polyline').first
        original = path.get_attribute('points')
        page.click('#align')
        page.wait_for_selector('#applyMatch')
        self.assertNotIn('PrivateRoad', requests[0])
        self.assertEqual(path.get_attribute('points'), original)
        page.click('#applyMatch')
        self.assertEqual(len(path.get_attribute('points').split()), 3)
        page.click('#align')
        self.assertEqual(path.get_attribute('points'), original)
        self.assertEqual(page.locator('.overlay text').all_text_contents(), ['456'])

    def test_edit_custom_and_invalidate_results(self):
        page = self.page
        page.click('#compare')
        page.click('#classic')
        page.click('#customJunction')
        page.select_option('#preset', '5')
        page.click('#diagramRing')
        page.click('#experiment .primary')
        self.assertEqual(page.locator('#result table').first.locator('tbody tr').count(), 3)
        self.assertEqual(page.locator('#result table').last.locator('tbody tr').count(), 15)
        page.fill('#headway', '3')
        self.assertEqual(page.locator('#result table').count(), 0)
        page.click('#addArm')
        self.assertEqual(page.locator('#arms .approach').count(), 6)
        page.locator('#arms button').last.click()
        self.assertEqual(page.locator('#arms .approach').count(), 5)

    def test_survey_map_and_junction(self):
        page = self.page
        page.route('https://tile.openstreetmap.org/**', lambda route: route.abort())
        self.assertIn('6,107', page.locator('.cards').inner_text())
        self.assertIn('North', page.locator('#chart').text_content())
        page.click('#surveyAction')
        page.click('#streetToggle')
        self.assertEqual(page.locator('.overlay g').count(), 4)
        page.click('button[data-link="0"]')
        self.assertIn('1,770 veh/h', page.locator('#sectionInfo').inner_text())
        page.click('nav [data-page="sim"]')
        rates = page.locator('#arms [aria-label="Demand"]').all()
        self.assertEqual([int(r.input_value()) for r in rates], [1770, 1495, 1423, 1419])
        page.click('#experiment .primary')
        results = page.locator('#result table').first.locator('tbody tr').all()
        self.assertEqual(len(results), 3)
        for row in results:
            cells = row.locator('td').all_text_contents()
            arrivals, entered, waiting = (int(s.replace(',', '')) for s in cells[1:4])
            self.assertEqual(arrivals, entered + waiting)
        page.click('#classic')
        self.assertEqual(page.locator('#rates [name="1E"]').input_value(), '1495')

    def test_turns_round_trip_and_simulation(self):
        page = self.page
        with page.expect_download() as exported:
            page.click('#export')
            page.click('#csv')
        traffic = exported.value.path().read_bytes()
        self.assertEqual(parse(traffic)['rows'][0]['turns'], [175, 1105, 490])
        page.set_input_files('#file', {'name': 'reloaded.csv', 'mimeType': 'text/csv', 'buffer': traffic})
        page.wait_for_selector('#files .chosen:has-text("reloaded.csv")')
        page.click('#compare')
        self.assertTrue(page.is_checked('#useTurns'))
        page.click('#experiment .primary')
        def entered():
            return page.locator('#result table').first.locator('tbody td:nth-child(3)').all_text_contents()
        self.assertEqual(entered(), ['2766','2863','1037'])
        with page.expect_download() as results:
            page.click('#customCSV')
        self.assertIn('CSV proportions',results.value.path().read_text(encoding='utf-8'))
        page.uncheck('#useTurns')
        self.assertEqual(page.locator('#result table').count(), 0)
        page.click('#experiment .primary')
        self.assertEqual(entered(), ['2766','2863','1099'])
        page.click('#addArm')
        self.assertTrue(page.locator('#turnPanel').is_hidden())
        page.click('#fromData')
        self.assertTrue(page.is_checked('#useTurns'))

    def test_survey_forecast_and_site_conditions(self):
        page = self.page
        page.click('nav [data-page="forecast"]')
        page.click('#useSurvey')
        page.wait_for_selector('#forecastCSV')
        self.assertIn('114,191', page.locator('#prediction').inner_text())
        self.assertIn('Additional history needed', page.locator('#prediction').inner_text())
        self.assertEqual(page.locator('#modelDemand').count(), 0)
        with page.expect_download() as forecast:
            page.click('#forecastCSV')
        with forecast.value.path().open(encoding='utf-8') as f:
            readings = list(csv.DictReader(f))
        self.assertEqual(len(readings), 168)
        self.assertEqual({r['Days used'] for r in readings}, {'3'})
        self.assertEqual(readings[18]['Estimate'], '7240')
        with page.expect_download() as comparison:
            page.click('#recentCSV')
        with comparison.value.path().open(encoding='utf-8') as f:
            checks = list(csv.DictReader(f))
        self.assertEqual(len(checks), 24)
        self.assertEqual(sum(int(r['Observed']) for r in checks), 116091)
        self.assertAlmostEqual(sum(abs(int(r['Observed'])-float(r['Two-day average'])) for r in checks)/24,
                               293.89583333)
        page.click('nav [data-page="overview"]')
        page.select_option('#Date', '')
        self.assertIn('338,112', page.locator('.cards').inner_text())
        with page.expect_download() as counts:
            page.click('#export')
            page.click('#csv')
        by_class = parse(counts.value.path().read_bytes())['rows']
        self.assertEqual(sum(r['n'] for r in by_class), 338112)
        page.click('nav [data-page="congestion"]')
        page.click('#useSurvey')
        page.wait_for_selector('#conditionCSV')
        self.assertIn('PCU/h', page.locator('#readings').inner_text())
        self.assertNotIn('Hour', page.locator('#readings thead').inner_text())
        self.assertEqual(page.locator('#readings tbody tr td:last-child').all_text_contents(), ['Slow'] * 11)
        self.assertEqual(page.locator('#readings tbody tr').count(), 11)
        self.assertIn('Camera 2', page.locator('#readings tbody tr').first.inner_text())
        with page.expect_download() as export:
            page.click('#export')
            page.click('#csv')
        again = parse(export.value.path().read_bytes())
        self.assertTrue(again['pcu'])
        self.assertEqual(again['rows'][0]['capacity'], 3000)
        page.click('nav [data-page="sim"]')
        page.wait_for_selector('#useSurvey')
        self.assertEqual(page.locator('#experiment').count(), 0)

    def test_hour_and_segment_selection(self):
        page = self.page
        page.get_by_text('roads.csv', exact=True).click()
        page.wait_for_selector('#Segment')
        page.click('#map')
        page.click('#nextHour')
        page.get_by_role('button', name='Umashankar Joshi Marg · M2', exact=False).click()
        page.click('#nextHour')
        self.assertIn('802 vehicles', page.locator('#sectionInfo').inner_text())
        with page.expect_download() as svg:
            page.click('#saveMap')
        drawing = ET.parse(svg.value.path())
        self.assertTrue(drawing.findall('.//{http://www.w3.org/2000/svg}polyline'))
        self.assertNotRegex(ET.tostring(drawing.getroot(), encoding='unicode'), 'Infinity|NaN')
        with page.expect_download() as csv:
            page.click('#export')
            page.click('#csv')
        data = parse(csv.value.path().read_bytes())
        self.assertEqual(len(data['layouts']), 7)
        self.assertEqual({row['hour'] for row in data['rows']}, {17})
        page.click('#inspectRoad')
        self.assertEqual(page.locator('#records tbody tr').count(), 1)
        self.assertIn('802', page.locator('#records').inner_text())

    def test_missing_zero_and_similarly_named_sections(self):
        page = self.page
        page.set_input_files('#file', {
            'name': 'roads-test.csv', 'mimeType': 'text/csv',
            'buffer': b'road,segment_id,hour,count\nMain,A1,8,0\nMain,A10,10,11\nMain,A1,10,9\nMain,A1,10,9',
        })
        page.wait_for_selector('#Segment')
        warnings = page.locator('#notice').inner_text()
        for phrase in ('Repeated count rows', 'Missing hours', 'no readings'):
            self.assertIn(phrase, warnings)
        page.click('#map')
        page.click('#nextHour')
        self.assertIn('—', page.locator('#sectionList').inner_text())
        self.assertIn('0 vehicles', page.locator('#sectionInfo').inner_text())
        page.click('#backHour')
        page.click('#inspectRoad')
        self.assertEqual(page.locator('#records tbody tr').count(), 3)
        self.assertNotIn('A10', page.locator('#records').inner_text())


if __name__ == '__main__':
    unittest.main()
