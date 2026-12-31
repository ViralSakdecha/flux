#include "sim.h"
#include <algorithm>
#include <cstdio>
#include <fstream>
#include <sstream>

// 2x2 grid: junction 0 1 on top, 2 3 below. -1 means the vehicle leaves the city.
static int headway = 1;                    // seconds between vehicles leaving one lane
static int fixedGreen[4] = {15, 15, 15, 15}; // fixed-timer green seconds per phase
bool oneJunction = false;   // set by a counts file that starts with "single"
static int neighbour(int j, int side) {
    if (oneJunction) return -1;
    int r = j / 2, c = j % 2;
    if (side == 0) r--; else if (side == 1) c++; else if (side == 2) r++; else c--;
    return (r < 0 || r > 1 || c < 0 || c > 1) ? -1 : r * 2 + c;
}
// Turn is fixed by the vehicle's route number, so every controller sees the same trips.
// Left-hand traffic: 20% left, 60% straight, 20% right.
static int exitSide(const Vehicle &v, int side) {
    // The old XOR with an unshifted copy was always zero on the first hop.
    int p = (v.route >> ((v.hops % 8) * 3)) % 10;
    return (side + (p < 2 ? 1 : p < 8 ? 2 : 3)) % SIDES;
}

// The phase that lets this vehicle go.
static int phaseOf(const Vehicle &v, int side) {
    return (side % 2) * 2 + (exitSide(v, side) == (side + 3) % SIDES);
}

City::City(Mode m, unsigned seed) : mode(m), arrivals(seed * 2654435761u + 1), chaos(seed + 99) {
    for (auto &j : perHour) for (int &v : j) v = 252;
}

// Lines of: junction(1-4),side(N/E/S/W),vehicles_per_hour. Nothing changes if any line is bad.
bool City::load(const char *file) {
    std::ifstream in(file);
    if (!in) return false;
    oneJunction = false;
    headway = 1;
    for (int &g : fixedGreen) g = 15;
    int next[JUNCTIONS][SIDES] = {}, rows = 0;
    std::string line;
    while (std::getline(in, line)) {
        // Spreadsheet editors quote comments, add a UTF-8 BOM and pad rows.
        if (line.rfind("\xEF\xBB\xBF", 0) == 0) line.erase(0, 3);
        line.erase(line.find_last_not_of(", \t\r") + 1);
        if (line.empty() || line[0] == '#' || line.rfind("\"#", 0) == 0) continue;
        if (line.rfind("single", 0) == 0) { oneJunction = true; continue; }
        if (line.rfind("headway", 0) == 0) {
            if (sscanf(line.c_str(), "headway,%d", &headway) != 1 || headway < 1 || headway > 10) return false;
            continue;
        }
        if (line.rfind("fixed", 0) == 0) {
            int *g = fixedGreen;
            if (sscanf(line.c_str(), "fixed,%d,%d,%d,%d", g, g + 1, g + 2, g + 3) != 4) return false;
            for (int i = 0; i < 4; i++) if (g[i] < 5 || g[i] > 180) return false;
            continue;
        }
        int j, v; char side;
        if (sscanf(line.c_str(), "%d,%c,%d", &j, &side, &v) != 3) return false;
        size_t s = std::string("NESW").find(side);
        if (j < 1 || j > JUNCTIONS || s == std::string::npos || v < 0 || v > 3600 ||
            neighbour(j - 1, (int)s) >= 0) return false;
        next[j - 1][s] = v; rows++;
    }
    if (!rows) return false;
    for (int j = 0; j < JUNCTIONS; j++) for (int s = 0; s < SIDES; s++) perHour[j][s] = next[j][s];
    return measured = true;
}

// Live count from a camera, for an outside road only.
bool City::setCount(int j, int side, int v) {
    if (j < 0 || j >= JUNCTIONS || side < 0 || side >= SIDES || v < 0 || v > 3600 || neighbour(j, side) >= 0) return false;
    perHour[j][side] = v;
    return measured = true;
}

long City::inside() const {
    long n = (long)road.size();
    for (const Junction &x : junction) for (const auto &q : x.q) n += (long)q.size();
    return n;
}

int City::random(unsigned &s, int n) { s = s * 1103515245u + 12345u; return (s >> 8) % n; }

void City::arrive(int j, int side, const Vehicle &v) {
    std::deque<Vehicle> &q = junction[j].q[side];
    if (v.type == AMBULANCE) q.push_front(v);        // others pull over
    else if ((int)q.size() < CAP) q.push_back(v);
    else stats.refused++;
}

double City::score(int j, int phase) const {
    const Junction &x = junction[j];
    double sum = 0;
    for (int side = phase / 2; side < SIDES; side += 2) {
        if (x.blocked[side]) continue;
        for (const Vehicle &v : x.q[side]) {
            if (phaseOf(v, side) != phase) continue;
            double w = v.type == BUS ? 3 : v.type == BIKE ? 0.5 : 1;
            if (mode == SMART) w *= 1 + v.wait / 30.0;
            int out = exitSide(v, side), n = neighbour(j, out);
            if (n >= 0) w *= std::max(0.0, 1 - junction[n].q[(out + 2) % 4].size() / (double)CAP);
            sum += w;
        }
    }
    return sum;
}

int City::choose(int j) const {
    const Junction &x = junction[j];
    int cur = x.green;
    if (x.police) return (x.policeSide % 2) * 2;
    // Without sensors every mode falls back to a fixed timer.
    if (mode == FIXED || x.sensorDown) return x.timer >= fixedGreen[cur] ? (cur + 1) % 4 : cur;
    if (mode == SMART) {
        int best = -1, longest = -1;
        for (int s = 0; s < SIDES; s++)                 // ambulances: longest waiting first
            for (const Vehicle &v : x.q[s])
                if (v.type == AMBULANCE && !x.blocked[s] && v.wait > longest) { longest = v.wait; best = phaseOf(v, s); }
        if (best >= 0) return best;
        for (const Transit &t : road)                   // green corridor
            if (t.v.type == AMBULANCE && t.junction == j && t.eta <= 5) return phaseOf(t.v, t.side);
    }
    if (x.timer < 5) return cur;
    if (mode == SMART)                                  // nobody waits forever
        for (int p = 0; p < 4; p++)
            if (p != cur && x.red[p] > 90 && score(j, p) > 0) return p;
    int best = cur;
    for (int p = 0; p < 4; p++) if (score(j, p) > score(j, best)) best = p;
    return (score(j, best) > score(j, cur) * 1.3 || x.timer >= 40) ? best : cur;
}

void City::control(int j) {
    Junction &x = junction[j];
    x.timer++;
    for (int s = 0; s < 4; s++) x.red[s] = (s == x.green && x.light == GREEN) ? 0 : x.red[s] + 1;
    if (x.light == YELLOW) { if (x.timer >= 2) { x.light = ALLRED; x.timer = 0; } return; }
    if (x.light == ALLRED) {
        if (x.timer < 1) return;
        bool walk = x.walkers >= 8 || x.walkerWait > 90;
        x.light = walk ? WALK : GREEN; x.green = x.next; x.timer = 0;
        return;
    }
    if (x.light == WALK) {
        if (x.timer >= 6) { x.walkers = x.walkerWait = 0; x.light = GREEN; x.timer = 0; }
        return;
    }
    int want = choose(j);
    bool walkDue = x.walkerWait > 90 && x.timer >= 5 && !x.police;
    if (want == x.green && walkDue) want = (x.green + 1) % 4;
    if (want != x.green) { x.next = want; x.light = YELLOW; x.timer = 0; }
}

// Each movement has its own lane: take the first vehicle in that lane. Returns its type, or -1.
int City::leave(int j, int side, int phase) {
    std::deque<Vehicle> &q = junction[j].q[side];
    for (int i = 0; i < (int)q.size(); i++) {
        Vehicle v = q[i];
        int out = exitSide(v, side), n = neighbour(j, out);
        if (phase >= 0 && phaseOf(v, side) != phase) continue;
        if (phase == -2 && out != (side + 1) % 4) continue;
        if (n >= 0 && v.type != AMBULANCE && (int)junction[n].q[(out + 2) % 4].size() >= CAP) continue; // spillback
        if (v.type == BUS && (tick / headway) % 2) return -1;       // buses take longer
        q.erase(q.begin() + i);
        if (!v.hops) stats.firstTurns[(out - side + 4) % 4 - 1]++;
        if (v.type == AMBULANCE) {
            stats.ambulances++;
            stats.ambulanceWait += v.wait;
            v.previousWait += v.wait;
            v.wait = 0;
        }
        v.hops++;
        if (n >= 0 && v.hops < 6) road.push_back({v, n, (out + 2) % 4, TRAVEL});
        else { stats.trips++; stats.wait += v.previousWait + v.wait; }
        return v.type;
    }
    return -1;
}

void City::move(int j) {
    Junction &x = junction[j];
    if (x.powerDown) {                                  // dark signal: take turns, slowly
        int s = (tick / 3) % 4;
        if (tick % 3 == 0 && !x.blocked[s]) leave(j, s, -1);
    } else if (!(rain && random(chaos, 10) < 3)) {      // rain slows discharge
        for (int s = 0; s < SIDES; s++) {
            if (x.blocked[s]) continue;
            bool through = s % 2 == x.green / 2 && x.green % 2 == 0;
            if (x.light == GREEN && tick % headway == 0 && s % 2 == x.green / 2 && leave(j, s, x.green) == BIKE)
                leave(j, s, x.green);                   // two bikes fit
            if (x.light != WALK && !(through && x.light == GREEN) && tick % 4 == 0) leave(j, s, -2);  // free left
        }
    }
    for (std::deque<Vehicle> &q : x.q)
        for (Vehicle &v : q) { v.wait++; stats.maxWait = std::max(stats.maxWait, v.wait); }
}

void City::step() {
    bool rush = !measured && tick % 1000 >= 600 && tick % 1000 < 800;
    for (int j = 0; j < JUNCTIONS; j++)
        for (int s = 0; s < SIDES; s++) {
            int chance = random(arrivals, 36000), kind = random(arrivals, 100);
            unsigned route = random(arrivals, 1000000) * 16807u + 7;
            if (neighbour(j, s) >= 0) continue;          // only outside roads create traffic
            if (chance >= perHour[j][s] * (rush ? 15 : 10)) continue;
            Type t = kind < 1 ? AMBULANCE : kind < 45 ? BIKE : kind < 88 ? CAR : BUS;
            stats.entered++;
            arrive(j, s, Vehicle{t, route});
        }
    for (int i = (int)road.size() - 1; i >= 0; i--)
        if (--road[i].eta <= 0) { arrive(road[i].junction, road[i].side, road[i].v); road.erase(road.begin() + i); }
    for (Junction &x : junction) {
        int walker = random(arrivals, 100);
        if (walker < 6) x.walkers++;
        if (x.walkers) x.walkerWait++;
    }
    for (int j = 0; j < JUNCTIONS; j++) {
        Junction &x = junction[j];
        if (!x.powerDown) {
            Light before = x.light; int was = x.green;
            control(j);
            // Safety check: the green road may only change after a clearance interval.
            if (before == GREEN && x.light == GREEN && x.green != was) { stats.faults++; x.powerDown = 60; }
        }
        move(j);
        for (int &b : x.blocked) if (b) b--;
        if (x.sensorDown) x.sensorDown--;
        // after a power cut, start from all red
        if (x.powerDown && --x.powerDown == 0) { x.light = ALLRED; x.next = x.green; x.timer = 0; }
        if (x.police) x.police--;
    }
    if (rain) rain--;
    tick++;
}

bool City::event(const std::string &n, int j, int side) {
    if (j < 0 || j >= JUNCTIONS || side < 0 || side >= SIDES) return false;
    Junction &x = junction[j];
    if (n == "ambulance") { stats.entered++; arrive(j, side, Vehicle{AMBULANCE, 12345u + tick}); }
    else if (n == "accident") x.blocked[side] = 60;
    else if (n == "rain") rain = 200;
    else if (n == "sensor") x.sensorDown = 100;
    else if (n == "power") x.powerDown = 60;
    else if (n == "police") { x.police = 40; x.policeSide = side; }
    else if (n == "walkers") x.walkers += 10;
    else return false;
    return true;
}

std::string City::json() const {
    std::ostringstream o;
    o << "{\"tick\":" << tick << ",\"rain\":" << rain << ",\"trips\":" << stats.trips
      << ",\"avg\":" << (stats.trips ? (double)stats.wait / stats.trips : 0) << ",\"max\":" << stats.maxWait
      << ",\"amb\":" << (stats.ambulances ? (double)stats.ambulanceWait / stats.ambulances : 0) << ",\"j\":[";
    for (int j = 0; j < JUNCTIONS; j++) {
        const Junction &x = junction[j];
        o << (j ? "," : "") << "{\"light\":" << x.light << ",\"green\":" << x.green << ",\"walk\":" << x.walkers
          << ",\"power\":" << x.powerDown << ",\"sensor\":" << x.sensorDown << ",\"police\":" << x.police << ",\"q\":[";
        for (int s = 0; s < SIDES; s++) {
            o << (s ? ",\"" : "\"") << (x.blocked[s] ? "X" : "");
            for (const Vehicle &v : x.q[s]) o << "cbBA"[v.type];
            o << "\"";
        }
        o << "]}";
    }
    o << "]}";
    return o.str();
}
