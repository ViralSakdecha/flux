#ifndef SIM_H
#define SIM_H
#include <deque>
#include <string>
#include <vector>

// Sides of a junction: 0 North, 1 East, 2 South, 3 West
// Green phases: 0 N+S left/straight, 1 N+S right, 2 E+W left/straight, 3 E+W right
const int SIDES = 4, JUNCTIONS = 4, CAP = 30, TRAVEL = 8;
enum Type { CAR, BIKE, BUS, AMBULANCE };
enum Mode { FIXED, MAXPRESSURE, SMART };
enum Light { GREEN, YELLOW, ALLRED, WALK };

struct Vehicle { Type type; unsigned route; int wait = 0, hops = 0, previousWait = 0; };
struct Transit { Vehicle v; int junction, side, eta; };

struct Junction {
    std::deque<Vehicle> q[SIDES];
    Light light = GREEN;
    int green = 0, next = 0, timer = 0;
    int red[SIDES] = {0, 0, 0, 0};
    int walkers = 0, walkerWait = 0;
    int blocked[SIDES] = {0, 0, 0, 0};   // accident ticks left
    int sensorDown = 0, powerDown = 0, police = 0, policeSide = 0;
};

struct Stats {
    long trips = 0, wait = 0, ambulances = 0, ambulanceWait = 0, refused = 0;
    long firstTurns[3] = {};
    int maxWait = 0;
    long entered = 0, faults = 0;
};

class City {
public:
    Junction junction[JUNCTIONS];
    Stats stats;
    Mode mode;
    int tick = 0, rain = 0;
    int perHour[JUNCTIONS][SIDES];       // vehicles per hour on each outside road
    bool measured = false;               // true once real counts are loaded
    City(Mode m, unsigned seed);
    bool load(const char *file);
    long inside() const;
    bool setCount(int j, int side, int vehiclesPerHour);
    void step();
    bool event(const std::string &name, int j, int side);
    std::string json() const;
private:
    std::vector<Transit> road;
    unsigned arrivals, chaos;
    int random(unsigned &state, int n);
    void arrive(int j, int side, const Vehicle &v);
    void control(int j);
    void move(int j);
    int leave(int j, int side, int phase);   // phase -1: any lane, -2: left lane
    double score(int j, int phase) const;
    int choose(int j) const;
};
#endif
