"""Raspberry Pi LED model of junction 1. For a tabletop demo only, never a real signal.
pip install gpiozero   then: python hardware/lights.py  (run the simulator on the same Pi)"""
import json, sys, time, urllib.request
from gpiozero import LED

PINS = [(2, 3, 4), (17, 27, 22), (10, 9, 11), (5, 6, 13)]   # red, yellow, green for N E S W
lamps = [[LED(pin) for pin in side] for side in PINS]

def show(colours):
    for side, colour in zip(lamps, colours):
        for i, lamp in enumerate(side):
            lamp.value = i == colour

while True:
    try:
        url = (sys.argv[1] if len(sys.argv) > 1 else "http://localhost:8080") + "/state"
        j = json.load(urllib.request.urlopen(url, timeout=2))["j"][0]
        colour = {0: 2, 1: 1}.get(j["light"], 0)
        show([colour if s % 2 == j["green"] // 2 and not j["power"] else 0 for s in range(4)])
    except (OSError, ValueError):
        show([0, 0, 0, 0])      # lost contact: all red
    time.sleep(0.2)
