#include "sim.h"
#include <cstdio>
#include <cstring>
void serve(const char *counts);

static const char *counts = nullptr;

static bool test() {
    const char *events[] = {"ambulance", "accident", "rain", "sensor", "power", "police", "walkers"};
    bool ok = true;
    for (int m = 0; m < 3; m++) {
        City a((Mode)m, 7), b((Mode)m, 7);
        for (int i = 0; i < 20000; i++) {
            if (i % 37 == 0) { a.event(events[i % 7], i % 4, i / 7 % 4); b.event(events[i % 7], i % 4, i / 7 % 4); }
            a.step(); b.step();
        }
        const Stats &s = a.stats;
        bool kept = s.entered == s.trips + s.refused + a.inside();
        bool same = a.json() == b.json();
        printf("mode %d: no vehicle lost %s, repeatable %s, safety faults %ld\n",
               m, kept ? "PASS" : "FAIL", same ? "PASS" : "FAIL", s.faults);
        bool turns = s.firstTurns[0] && s.firstTurns[1] && s.firstTurns[2];
        printf("first turns: left %ld straight %ld right %ld\n",
               s.firstTurns[0], s.firstTurns[1], s.firstTurns[2]);
        ok = ok && kept && same && !s.faults && turns;
    }
    return ok;
}

static void benchmark() {
    const char *names[] = {"Fixed", "MaxPressure", "Smart"};
    printf("10 seeds x 3000 ticks\n%-12s %8s %8s %8s %8s %8s\n", "Mode", "Trips", "AvgWait", "MaxWait", "AmbWait", "Refused");
    for (int m = 0; m < 3; m++) {
        Stats t;
        for (unsigned seed = 1; seed <= 10; seed++) {
            City c((Mode)m, seed);
            if (counts && !c.load(counts)) { printf("Bad counts file\n"); return; }
            while (c.tick < 3000) c.step();
            t.trips += c.stats.trips; t.wait += c.stats.wait; t.refused += c.stats.refused;
            t.ambulances += c.stats.ambulances; t.ambulanceWait += c.stats.ambulanceWait;
            if (c.stats.maxWait > t.maxWait) t.maxWait = c.stats.maxWait;
        }
        printf("%-12s %8.1f %8.1f %8d %8.1f %8.1f\n", names[m], t.trips / 10.0,
               t.trips ? (double)t.wait / t.trips : 0.0, t.maxWait,
               t.ambulances ? (double)t.ambulanceWait / t.ambulances : 0.0, t.refused / 10.0);
    }
}

int main(int argc, char **argv) {
    if (argc > 2) counts = argv[2];
    if (argc > 1 && !strcmp(argv[1], "test")) return test() ? 0 : 1;
    if (argc > 1 && !strcmp(argv[1], "bench")) benchmark();
    else serve(argc > 2 && !strcmp(argv[1], "run") ? argv[2] : nullptr);
}
