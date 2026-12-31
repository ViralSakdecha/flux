"""Optional end-to-end checks. Run from the repo root with python -m tests.browser_roads."""
import threading
import unittest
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
