# Flux

A local traffic dashboard for mapping road sections, forecasting demand, checking slowdowns and comparing junction layouts.

![Flux showing the four surveyed approaches to ISKCON junction in Ahmedabad](docs/ahmedabad.png)

## Start

Use Python 3.10 or newer. The dashboard runs with the standard library.

```sh
git clone https://github.com/ViralSakdecha/flux.git
cd flux
python flux.py
```

Open [localhost:8090](http://127.0.0.1:8090). Use `python3` if needed. To change the port, run `python flux.py --port 9000`.

- **Overview** shows hourly volume, peak demand, average volume, traffic shares and vehicle mix when available.
- **Road view** draws the supplied geometry or a labeled schematic. You can add an OpenStreetMap background, view congestion and save the offline drawing as SVG.
- **Compare days** measures the change between two dates over the same hours and sections. Select a pair of bars to inspect the underlying observations or download the hourly comparison.
- **Forecast** estimates the next seven days from historical readings and checks error on the last observed day.
- **Congestion** compares vehicle speeds and traffic volume with free-flow speeds and capacity.
- **Data explorer** lets you search observations, sort by available fields such as lane count, turns and speed, check source line numbers and export the selection as a normalized CSV.
- **Simulation** lets you design a junction and compare signals with a roundabout in your browser. The optional C++ engine adds the classic controller comparison.
- **Export** opens CSV and print options. Select Save as PDF in the browser print dialog to keep a report.

The interface uses a local copy of [Inter](https://github.com/rsms/inter) under the [SIL Open Font License](dashboard/INTER-LICENSE.txt). The server listens on loopback. Imports stay on your computer and clear from the dashboard on refresh. The classic simulation writes the selected rates and settings to a temporary file for the C++ engine. Only the optional street map and nearby street lookup need internet access.

## Explore Ahmedabad traffic

Flux opens with **iskcon.csv**. Open **Data details** for the source, survey limitations and CSV download. The three studies cover different places and periods. Keep them separate.

| Dataset | What to open | Result |
| --- | --- | --- |
| [iskcon.csv](dashboard/iskcon.csv) | Road view → OpenStreetMap, then Simulation | 6,107 vehicles/hour across four approaches. North is busiest at 1,770 |
| [jashoda.csv](dashboard/jashoda.csv) | Compare days → Forecast | 338,112 passages in 72 hours. Observed peak of 7,419 at 18:00 on September 21, 2024 |
| [cameras.csv](dashboard/cameras.csv) | Congestion, then Data explorer | 11 site averages. Camera 2 has the lowest speed relative to free flow |

### ISKCON junction

The four directional rates, turning movements and lane totals come from Tables 1 and 2 of [Alpana Jha's 2015 case study](https://www.ijsr.net/archive/v4i12/NOV152508.pdf) (CC BY). The survey ran from 09:00 to 11:00. The overlay places historical volumes on current surface streets and excludes the flyover. It does not reconstruct the 2015 road layout.

Select a direction on the overview map or in the approach table to see its turning movements. North has the highest volume at 1,770 vehicles/hour across four lanes. West has 1,419 across three lanes, or **473 vehicles/hour per lane** compared with 442.5 on North. The comparison assumes equal use of each lane. It cannot establish congestion or available capacity.

To try this with your own data, include four rows for the same junction and period with `side` (N, E, S, W), `vehicles_per_hour`, `lanes`, `left_vph`, `through_vph` and `right_vph`. Flux shows a directional schematic for uploads. Open **Road view** to inspect the supplied geometry.

![Incoming vehicles per hour on the ISKCON surface roads](docs/iskcon.png)

Offline [overview map](dashboard/iskcon-map.svg) and geometry © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). The CSV includes the way IDs.

Open **Simulation → View turn rates** to inspect the survey. The roundabout model samples exits using each approach's observed left, through and right shares. Uncheck **Use CSV turn shares** to compare uniform exits with the same arrivals.

![Turning rates by approach at ISKCON junction](docs/turns.png)

**Compare layouts** uses the measured arrival rates and lane counts. The following 30-minute simulation used seed 42, 20-second greens, 3-second clearance and a 2-second headway. Individual arrivals, turns and queues are simulated.

| Layout | Arrived | Entered | Still waiting | Mean entry delay |
| --- | ---: | ---: | ---: | ---: |
| Fixed signals | 3,117 | 2,766 | 351 | 119.9 s |
| Actuated signals | 3,117 | 2,863 | 254 | 81.6 s |
| Single-lane roundabout, surveyed turn shares | 3,117 | 1,037 | 2,080 | 600.7 s |
| Single-lane roundabout, uniform exits | 3,117 | 1,099 | 2,018 | 585.3 s |

The high roundabout delay reflects the model's single circulating lane and single entry stream per arm. The signal models pool each approach's lanes. These assumptions limit real-world comparisons. **Classic controllers** uses the same four demand rates in a separate C++ model with its own timing and lane assumptions.

### Jashoda Nagar Road

The [September 2024 Ahmedabad Municipal Corporation census](https://www.scribd.com/document/890895423/2-Jashodanagar-Bridge-3-Day) is available as a third-party copy. Flux groups Annexure 2's 576 quarter-hour observations into 72 hourly totals. Direction headings are inconsistent, so both directions are combined. The vehicle groups are motorized two-wheelers, passenger and goods auto rickshaws, cars and taxis, buses, and all remaining classes.

Each 24-hour survey period starts at noon local time. The totals of 114,715, 107,306 and 116,091 match the sum of the two directions in Annexure 3 and average **112,704 passages per 24 hours**. Calendar dates run from September 21 through 24 with partial first and last dates. The overview opens on September 22, the first full calendar day.

**Compare days** opens on the two full calendar days. September 23 recorded **114,933** passages, up **7,910 (+7.4%)** from 107,023 on September 22. The largest difference occurred from 18:00 to 19:00, when counts rose from 6,310 to 7,240.

![Comparison of September 22 and 23, 2024, on Jashoda Nagar Road](docs/days.png)

Flux compares only hours with readings for all sections present on either chosen date. Explicit intervals must cover the full hour without gaps or overlaps. Without interval lengths, Flux flags the assumption that a reported hour is complete. Missing hours stay blank in the comparison CSV, measured zeros are retained, and changes from zero have no percentage. September 21 and 24 have no matching hours.

![Seven-day baseline for the week after the Jashoda Nagar survey](docs/jashoda.png)

The forecast uses three readings per clock hour and repeats one daily profile for September 25 through October 1, 2024. The sum of the hourly medians is **114,191 passages per day**, peaking at 7,240 at 18:00. This is a historical baseline. A fourth observation per hour is needed to test accuracy. Combined road counts cannot supply individual junction approaches.

**Last 24 hours** compares two simpler estimates separately from the seven-day model. Flux uses the first 48 hours to estimate the final 24 hours, starting at noon on September 23. This preserves the census day boundaries. The mean absolute error was **293.9 vehicles/hour** for the average of the two earlier days and **477.1 vehicles/hour** for the previous day alone. The comparison covers one test day.

![Errors for the two baselines on the last 24 hours of the survey](docs/comparison.png)

The comparison appears when the latest 72 hours are consecutive and complete across the selected sections. Expand **Compare all 24 hours** or download **Comparison CSV** for observations, predictions and absolute errors.

### Camera speeds

The site averages come from Table 1 in the Data in Brief document by [Tsuboi and Yoshikawa (2019)](https://doi.org/10.17632/2dg8xgw622.1), adapted under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). These are measurements from ten cameras and one variable message sign site. The researchers fitted the free-flow speed and critical flow used as the capacity reference. Flux compares passenger car units per hour (PCU/h) with capacity in the same units.

![Congestion screening for 11 Ahmedabad monitoring sites](docs/cameras.png)

The 11 average speeds fall between 55.7% and 73.4% of estimated free flow. Flux flags all 11 as slow under its 80% threshold. None reach the severe threshold or critical flow. These averages cannot show the duration of congestion or current conditions. The table lacks precise coordinates, so Flux shows the sites schematically.

## Other examples

| File | Input | Result |
| --- | --- | --- |
| [sample.csv](dashboard/sample.csv) | 192 synthetic hourly observations | 22,329 vehicles across 8 approaches. Peak of 1,841 at 18:00 |
| [history.csv](dashboard/history.csv) | 28 days × 24 hours × 4 approaches to Nehrunagar Circle | Forecast demand, map slowdowns and simulate junctions with synthetic traffic |
| [roads.csv](dashboard/roads.csv) | 7 Ahmedabad road sections at 08:00 and 17:00 | Synthetic counts on Umashankar Joshi Marg M2 rise from 785 to 802 passages |
| [counts.csv](counts.csv) | Example hourly rates for a 2 × 2 grid | 2,450 vehicles/hour. Junction 1 west leads at 450 |
| [nehrunagar.csv](nehrunagar.csv) | Unverified single-junction example | 2,210 PCU/hour. West leads at 754 |

The Nehrunagar figures come from a search excerpt described in the CSV. Signal timings are placeholders. The simulation treats each passenger car unit as one vehicle for this example.

**Synthetic demo**. In **history.csv**, switch **Total volume** to **Congestion** in Road view and enable **OpenStreetMap**. Then open **Forecast**, choose an hour, select **Review junction** and **Compare layouts**. Recreate the sample with `python dashboard/generate_history.py`. Its road paths come from OpenStreetMap. Counts, speeds, lane settings and capacities are illustrative. This example tests features that need several weeks of observations for the same junction.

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

![Flux showing traffic volumes on seven Ahmedabad road sections at 08:00](docs/roads.png)

Start with a road name and count. Add a unique `segment_id` for each section, `direction` for separate flows, and `lanes` for a per-lane average. Repeat the same geometry and lane count for each observation of a section.

```csv
road,segment_id,lanes,hour,count,geometry
Umashankar Joshi Marg,M2,3,8,785,"LINESTRING (72.5637278 23.0314084, 72.5620644 23.0323198, 72.5619131 23.032363)"
Umashankar Joshi Marg,M2,3,17,802,"LINESTRING (72.5637278 23.0314084, 72.5620644 23.0323198, 72.5619131 23.032363)"
```

| Available data | What Flux draws |
| --- | --- |
| Quoted WKT `LINESTRING` | A local map using 2–500 longitude/latitude pairs in decimal degrees |
| `start_lat,start_lon,end_lat,end_lon` | A straight section between the endpoints |
| One junction with distinct compass sides or `bearing` angles | An approach schematic, with angles clockwise from north |
| Names or IDs alone | Separate schematic strips with no assumed connections |

The map uses a local projection and symbolic road widths. It draws up to 250 geographic sections at once. Filter by road or segment to inspect dense areas. The color scale is relative to the displayed peak. Gray indicates an absent reading. A recorded zero is a valid measurement. **Per lane** divides volume by the supplied number of lanes.

Flux flags repeated count rows, missing hours within a day and unequal coverage across sections. A vehicle passing two counters contributes two observations. Traffic counts alone cannot determine speed, delay or congestion.

### OpenStreetMap

With coordinate data, select **OpenStreetMap** to see the sections over a street map. Drag to pan, zoom with the buttons and use **Fit** to return to the selection. Click a section to inspect it. In this example the numbers show simulated speeds in km/h on the incoming roads.

![Four incoming road sections at Nehrunagar Circle showing simulated speeds](docs/street.png)

Map and geometry © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright). The example data in [roads.csv](dashboard/roads.csv), [nehrunagar.json](dashboard/nehrunagar.json) and [history.csv](dashboard/history.csv) are distributed under the [Open Database License 1.0](https://opendatacommons.org/licenses/odbl/1-0/). The first two files include the source way IDs for the selected street paths.

**For uploads**, Flux starts with your coordinates. Two endpoints alone produce a straight line. To follow curves, provide a detailed `LINESTRING` or select the section and click **Find nearby street**. Check the purple preview, especially on divided roads, then select **Use path** or **Cancel**. **Restore original** undoes the adjustment. This lookup matches one short road section at a time. Split multi-street routes at intersections. Adjustments affect the map and SVG during this session. CSV exports keep your source paths.

The browser requests visible tiles only after you enable this layer. Tile requests reveal your IP address and approximate viewing area to the provider. Street lookup separately sends a rounded bounding box to the Overpass API when requested. Flux keeps your CSV and calculations local. Switch back to the offline drawing at any time. SVG downloads exclude the online tiles.

The standard tile service is intended for light interactive use. Review the [tile policy](https://operations.osmfoundation.org/policies/tiles/) before deploying beyond personal use.

## Forecast hourly demand

Supply ISO dates and clock hours. Flux uses all dates for the selected roads and approaches. Forecast dates start after the last observation. Hours missing any selected section are excluded.

For shorter counts, add `interval_minutes` and give each interval's start time. Four 15-minute counts starting at 08:00, 08:15, 08:30 and 08:45 cover the hour. Flux excludes incomplete hours and overlapping intervals from hourly estimates. Split counts crossing a clock hour before import. Without interval lengths, the forecast assumes each reported hour is complete.

For each hour, Flux takes the median of observations on the same weekday when at least three dates match. Otherwise it uses all days with at least three readings for that hour. Hours without enough history are left out. P10 and P90 describe historical variation, not a guarantee about future demand.

The error check withholds the last date and re-estimates its hours using earlier data. On **history.csv**, the held-out mean absolute error was **30 vehicles per hour** over 24 hours. The next day, June 1, 2026, has an estimated 30,561 passages and an 08:00 peak of 2,742. These figures demonstrate the method on synthetic data. The model does not account for events, closures or weather.

![Hourly forecast on the four-week sample](docs/forecast.png)

For one junction with 2–16 incoming approaches and vehicle counts or rates, select a forecast hour and click **Review junction**. Flux distributes the predicted total using each approach's share of traffic in the historical observations used for that hour. Review the rates, bearings and lane settings before comparing layouts.

## Check congestion

For passenger car units, pair `pcu_hr` with `capacity_pcu_hr`. Flux rejects capacity and flow columns with mismatched units. The example below uses vehicles.

```csv
date,hour,road,count,interval_minutes,speed_kmh,free_flow_kmh,capacity_vph
2026-05-04,8,Garden Road,1034,60,9.4,50,860
```

Use measured mean speeds in km/h, a free-flow reference for the section and vehicles/hour capacity across the reported lanes. Supply `vehicles_per_hour` or complete hourly counts. For counts without interval lengths, confirm full-hour coverage in **Congestion**. The map layer requires hourly rates or explicit intervals covering a full hour for a single date or undated period.

The dashboard weights speeds by count and computes volume divided by capacity (V/C). The following thresholds are screening assumptions. Slowdowns take priority in the status column. Capacity pressure is counted separately.

| Reading | Status |
| --- | --- |
| Speed below 50% of free flow | Severe slowdown |
| Speed from 50% to below 80% | Slow |
| Speed at least 80% and V/C ≥ 1 | At capacity |
| Speed at least 80% and 0.85 ≤ V/C < 1 | High demand |
| Speed at least 80% and V/C < 0.85 | Flowing |

Zero volume has no speed assessment. Missing or conflicting inputs are flagged. These indicators cannot identify the cause of a delay. **Conditions CSV** exports the filtered status list.

![Sample congestion measurements by road and time](docs/congestion.png)

## Design a junction

Open **Simulation** with **history.csv** or choose **Custom junction & roundabout** from the classic comparison. Choose one site and hour. Check that the sections are incoming approaches to the same junction. Adjust 2–16 approaches, unique bearings clockwise from north, lane counts, demand and green times. You can also start with a T-junction, crossroad or five-arm example.

![Custom four-approach editor and roundabout preview](docs/junction.png)

Each plan uses identical seeded arrivals over 1–60 minutes. Fixed signals serve one approach at a time in row order. Actuated signals can end an empty green after five seconds and skip idle approaches. The roundabout has one circulating lane, one entry stream per approach, a configurable entry gap, lap time and direction of travel. Lanes affect signal service. Set the discharge headway and clearance separately.

For a four-way junction with arms 90° apart, include `left_vph`, `through_vph` and `right_vph` alongside `vehicles_per_hour`. The three movements must sum to the rate in each row. For class-specific turns, provide one `vehicle_type` per row. Angles point away from the junction, so a driver arriving from the north turns left toward the east. Edited demand keeps the source proportions. Forecast scenarios use average turn rates from the dates used for that hour's prediction. Other layouts use uniform exit probabilities. Turn proportions affect only the browser roundabout model.

Measured in the synthetic May 4, 08:00 scenario with the default 30-minute run and seed 42.

| Plan | Arrivals | Entered | Waiting at end | Largest approach queue | Mean entry delay |
| --- | ---: | ---: | ---: | ---: | ---: |
| Fixed | 1,443 | 1,212 | 231 | 177 | 170.2 s |
| Actuated | 1,443 | 1,315 | 128 | 107 | 93.7 s |
| Roundabout | 1,443 | 1,057 | 386 | 331 | 248.0 s |

Mean entry delay includes time already spent waiting by vehicles still queued at the end. It excludes time circulating or traveling downstream. **Results CSV** includes per-approach outcomes and settings. The model assumes unbounded approach queues, no downstream blocking and no pedestrian phases. Use it for exploratory comparisons only.

## Compare classic controllers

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

The classic engine supports a cardinal N/E/S/W junction or the fixed 2 × 2 grid. Use the browser editor for custom intersections and roundabouts.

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
node --test tests/roads.test.js tests/features.test.js
./traffic test
./traffic bench counts.csv
```

On Windows use `.\traffic.exe` in place of `./traffic`. The Python suite skips engine integration tests when the binary is absent. Node.js is only needed for the JavaScript tests.

With Chrome and the Python `playwright` package installed, run `python -m tests.browser_roads` to verify the dashboard workflows, offline map fallback and downloads in a browser. GitHub Actions runs these browser checks on pushes and pull requests.

<details>
<summary>Original simulator and tabletop demo</summary>

Run `./traffic` or `./traffic run nehrunagar.csv` from the project root and open [localhost:8080](http://localhost:8080). This separate console supports events such as rain, a blocked road or a sensor outage. The optional `TRAFFIC_KEY` setting gates changes via the original console's key query parameter.

The original [camera script](camera/count.py) and [Raspberry Pi light demo](hardware/lights.py) are standalone experiments with separate dependencies. The Flux dashboard accepts CSV files only.

</details>
