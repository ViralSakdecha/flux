#include "sim.h"
#include <chrono>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <fstream>
#include <sstream>
#ifdef _WIN32
#define NOGDI
#include <winsock2.h>
typedef int socklen_t;
#else
#include <arpa/inet.h>
#include <sys/socket.h>
#include <sys/select.h>
#include <unistd.h>
#define closesocket close
#endif

static int number(const std::string &url, const char *key, int fallback) {
    size_t p = url.find(key);
    return p == std::string::npos ? fallback : atoi(url.c_str() + p + std::string(key).size());
}

void serve(const char *counts) {
#ifdef _WIN32
    WSADATA w; WSAStartup(MAKEWORD(2, 2), &w);
#endif
    auto listener = socket(AF_INET, SOCK_STREAM, 0);
    sockaddr_in a{};
    a.sin_family = AF_INET; a.sin_port = htons(8080); a.sin_addr.s_addr = inet_addr("127.0.0.1");
    if (bind(listener, (sockaddr *)&a, sizeof a) || listen(listener, 8)) { puts("Port 8080 is busy"); return; }
    puts("Open http://localhost:8080");
    City city(SMART, 42);
    if (counts && !city.load(counts)) { puts("Bad counts file"); return; }
    std::ofstream log("log.csv");
    log << "tick,trips,totalWait,maxWait\n";
    auto last = std::chrono::steady_clock::now();
    for (;;) {
        fd_set set; FD_ZERO(&set); FD_SET(listener, &set);
        timeval tv{0, 50000};
        if (select((int)listener + 1, &set, 0, 0, &tv) > 0) {
            auto c = accept(listener, 0, 0);
            char buf[2048] = {0};
            fd_set in; FD_ZERO(&in); FD_SET(c, &in);
            timeval wait{0, 200000};
            if (select((int)c + 1, &in, 0, 0, &wait) > 0) recv(c, buf, sizeof buf - 1, 0);
            std::istringstream req(buf);
            std::string method, url, body, type = "application/json";
            req >> method >> url;
            // Set TRAFFIC_KEY to require ?key=... for anything that changes the simulation.
            const char *key = getenv("TRAFFIC_KEY");
            bool changes = url.rfind("/event?", 0) == 0 || url.rfind("/mode?", 0) == 0 || url.rfind("/count?", 0) == 0;
            size_t at = url.find("key=");
            if (changes && key && (at == std::string::npos || url.substr(at + 4) != key)) body = "{\"ok\":false}";
            else if (url.rfind("/state", 0) == 0) body = city.json();
            else if (url.rfind("/count?", 0) == 0)
                body = city.setCount(number(url, "j=", 0) - 1, number(url, "s=", -1), number(url, "v=", -1))
                           ? "{\"ok\":true}" : "{\"ok\":false}";
            else if (url.rfind("/event?", 0) == 0) {
                std::string n = url.substr(7, url.find('&') - 7);
                body = city.event(n, number(url, "j=", 0), number(url, "s=", 0)) ? "{\"ok\":true}" : "{\"ok\":false}";
            } else if (url.rfind("/mode?", 0) == 0) {
                int m = number(url, "m=", SMART);
                if (m >= 0 && m <= 2) {
                    City fresh((Mode)m, 42);
                    for (int j = 0; j < JUNCTIONS; j++)
                        for (int s = 0; s < SIDES; s++) fresh.perHour[j][s] = city.perHour[j][s];
                    fresh.measured = city.measured;
                    city = fresh;
                }
                body = "{\"ok\":true}";
            } else {
                std::ifstream f("web/index.html");
                std::stringstream s; s << f.rdbuf(); body = s.str(); type = "text/html";
            }
            std::string r = "HTTP/1.1 200 OK\r\nContent-Type: " + type + "\r\nContent-Length: " +
                            std::to_string(body.size()) + "\r\nConnection: close\r\n\r\n" + body;
            send(c, r.c_str(), (int)r.size(), 0);
            closesocket(c);
        }
        if (std::chrono::steady_clock::now() - last > std::chrono::milliseconds(300)) {
            last = std::chrono::steady_clock::now();
            city.step();
            if (city.tick % 50 == 0)
                log << city.tick << ',' << city.stats.trips << ',' << city.stats.wait << ',' << city.stats.maxWait << std::endl;
        }
    }
}
