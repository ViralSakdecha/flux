# Flux

A local traffic dashboard. Drop in a CSV, map road sections, find peak hours and compare signal controllers for supported intersections.

![Flux overview showing 22,329 vehicles, an evening peak and a breakdown by vehicle type](docs/overview.png)

## Start

Use Python 3.10 or newer. The dashboard runs with the standard library.

```sh
git clone https://github.com/ViralSakdecha/flux.git
cd flux
python flux.py
```

Open [localhost:8090](http://127.0.0.1:8090). Use `python3` if needed. To change the port, run `python flux.py --port 9000`.

- **Overview** shows hourly volume, peak demand, average volume, traffic shares and vehicle mix when available.
- **Road view** draws the supplied road geometry or a labeled schematic. Select a section to inspect its counts and export the drawing as SVG.
- **Data explorer** lets you search observations, check source line numbers and export the selection as a normalized CSV.
- **Simulation** compares Fixed, MaxPressure and Smart controllers. Build the optional C++ engine below to enable it.
- **Export** opens CSV and print options. Select Save as PDF in the browser print dialog to keep a report.

The server listens on loopback. Imports stay on your computer and clear from the dashboard on refresh. A simulation writes the selected rates and settings to a temporary file for the C++ engine.

## Try a dataset

| File | Input | Result |
| --- | --- | --- |
| [sample.csv](dashboard/sample.csv) | 192 synthetic hourly observations | 22,329 vehicles across 8 approaches. Peak of 1,841 at 18:00 |
| [roads.csv](dashboard/roads.csv) | 7 synthetic road sections at 08:00 and 17:00 | Market Road M2 rises from 785 to 802 passages |
| [counts.csv](counts.csv) | Example hourly rates for a 2 × 2 grid | 2,450 vehicles/hour. Junction 1 west leads at 450 |
| [nehrunagar.csv](nehrunagar.csv) | Unverified single-junction example | 2,210 PCU/hour. West leads at 754 |

The Nehrunagar figures come from a search excerpt described in the CSV. Signal timings are placeholders. The simulation treats each passenger car unit as one vehicle for this example.

### Bring your own CSV

Drop one UTF-8 file onto the page or choose **Import CSV**. The limit is 10 MiB and 100,000 observations. Commas, tabs and semicolons work.

```csv
timestamp,junction,side,cars,bikes,buses,trucks
2026-05-18 08:00,1,N,120,55,6,9
2026-05-18 08:00,1,W,145,32,4,12
```

| Measurement | Columns |
| --- | --- |
| Counts per interval | `timestamp,junction,side,count` or separate vehicle columns as above |
| One row per vehicle | `timestamp,junction,side,vehicle_type` |
| Hourly demand | `junction,side,vehicles_per_hour` or headerless rows like `1,N,300` |

Location and time columns are optional for summaries. Flux also accepts `DateTime,Junction,Vehicles,ID` and separate `Date,Time,CarCount,BikeCount,BusCount,TruckCount,Total` columns. Use ISO dates. Day numbers 1–31 are suitable for a single month. Additional unrecognized columns are ignored.

Counts are additive. Each row belongs to the clock hour of its timestamp. Repeated observations count again, so remove duplicate records before importing. Missing hours are excluded from averages. Enter explicit zeros for observed empty hours. Rates are viewed one period at a time. Duplicate rates, negative counts and inconsistent class totals reject the import with an error.

## Map your roads

Select **roads.csv → Road view**. Move the slider to 08:00 or 17:00 and select a road on the drawing or in the list. Choose **Explore rows** to see that section and hour. **Export CSV** in Road view includes all filtered sections for the displayed hour. **SVG** saves the drawing.

![Flux showing seven road sections, traffic volumes at 08:00 and the per-lane average on Market Road](docs/roads.png)

Start with a road name and count. Add a unique `segment_id` for each section, `direction` for separate flows, and `lanes` for a per-lane average. Repeat the same geometry and lane count for each observation of a section.

```csv
road,segment_id,lanes,hour,count,geometry
Market Road,M2,3,8,785,"LINESTRING (72.528 23.024, 72.531 23.023, 72.533 23.023, 72.536 23.024)"
Market Road,M2,3,17,802,"LINESTRING (72.528 23.024, 72.531 23.023, 72.533 23.023, 72.536 23.024)"
```

| Available data | What Flux draws |
| --- | --- |
| Quoted WKT `LINESTRING` | A local map using 2–500 longitude/latitude pairs in decimal degrees |
| `start_lat,start_lon,end_lat,end_lon` | A straight section between the endpoints |
| One junction with distinct compass sides or `bearing` angles | An approach schematic, with angles clockwise from north |
| Names or IDs alone | Separate schematic strips with no assumed connections |

The map uses a local projection and symbolic road widths. It draws up to 250 geographic sections at once. Filter by road or segment to inspect dense areas. The color scale is relative to the displayed peak. Gray indicates an absent reading. A recorded zero is a valid measurement. **Per lane** divides volume by the supplied number of lanes.

Flux flags repeated count rows, missing hours within a day and unequal coverage across sections. A vehicle passing two counters contributes two observations. Traffic counts alone cannot determine speed, delay or congestion.

## Compare signals

Build once from the project root with a C++17 compiler.

**Windows with MinGW**

```powershell
g++ -std=c++17 -O2 main.cpp sim.cpp server.cpp -o traffic.exe -lws2_32
```

**Linux or macOS**

```sh
g++ -std=c++17 -O2 main.cpp sim.cpp server.cpp -o traffic
```

Open **Simulation**, select a single junction or the grid, and check every approach. The dashboard starts with the busiest reported hour for timestamped counts. Replace partial-hour totals with valid hourly rates. Supply missing directions manually. The model accepts 0–3,600 vehicles/hour per external approach.

Use a cardinal N/E/S/W junction or the fixed 2 × 2 grid for simulation. Custom road layouts and lane data are available for visualization and analysis only.

### Example output

Measured locally using the synthetic sample at 18:00, with 15-second greens, a one-second headway and 10 seeds × 3,000 simulated seconds per controller.

| Controller | Trips/run | Avg wait | Max wait | Ambulance wait | Refused/run |
| --- | ---: | ---: | ---: | ---: | ---: |
| Fixed | 1,527.4 | 39.0 s | 200 s | 18.0 s | 0 |
| MaxPressure | 1,540.1 | 13.7 s | 157 s | 5.8 s | 0 |
| Smart | 1,541.6 | 13.5 s | 95 s | 1.9 s | 0 |

![Flux simulation setup and comparison output](docs/simulation.png)

Average wait covers completed trips only. Maximum wait is the highest recorded wait across runs. Ambulance wait is per junction. Refusals occur when queues reach capacity. Compare refusals and completed trips alongside wait times.

These are simulated outcomes. The engine generates arrivals, vehicle types, pedestrian requests and turns. It uses the CSV for demand and optional timing settings. The model has no field calibration and is unsuitable for operating real signals.

## Verify

```sh
python -m unittest discover -s tests -v
node --test tests/roads.test.js
./traffic test
./traffic bench counts.csv
```

On Windows use `.\traffic.exe` in place of `./traffic`. The Python suite skips engine integration tests when the binary is absent. Node.js is only needed for the JavaScript tests.

With Chrome and the Python `playwright` package installed, run `python -m tests.browser_roads` to verify road filters, missing observations and CSV/SVG downloads in a browser.

<details>
<summary>Original simulator and tabletop demo</summary>

Run `./traffic` or `./traffic run nehrunagar.csv` from the project root and open [localhost:8080](http://localhost:8080). This separate console supports events such as rain, a blocked road or a sensor outage. The optional `TRAFFIC_KEY` setting gates changes via the original console's key query parameter.

The original [camera script](camera/count.py) and [Raspberry Pi light demo](hardware/lights.py) are standalone experiments with separate dependencies. The Flux dashboard accepts CSV files only.

</details>
