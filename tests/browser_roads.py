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

    def test_forecast_and_capacity_export(self):
        page = self.page
        page.click('[data-page="forecast"]')
        page.click('#useHistory')
        page.wait_for_selector('#forecastCSV')
        self.assertIn('30,561', page.locator('#prediction').inner_text())
        page.select_option('#targetDate', '6')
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

    def test_edit_custom_and_invalidate_results(self):
        page = self.page
        page.click('#compare')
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

    def test_hour_and_segment_selection(self):
        page = self.page
        page.get_by_text('roads.csv', exact=True).click()
        page.wait_for_selector('#Segment')
        page.click('#map')
        page.click('#nextHour')
        page.get_by_role('button', name='Market Road · M2', exact=False).click()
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
