"""Count vehicles in a video of ONE approach and send vehicles/hour to the simulator.
pip install ultralytics opencv-python
python camera/count.py north.mp4 --junction 1 --side N [--key SECRET]"""
import argparse, time, urllib.request

VEHICLES = {2: "car", 3: "bike", 5: "bus", 7: "truck"}  # COCO class ids

def crossed(previous, current, line):
    return previous is not None and (previous < line) != (current < line)

def main():
    p = argparse.ArgumentParser()
    p.add_argument("video"); p.add_argument("--junction", type=int, required=True)
    p.add_argument("--side", choices="NESW", required=True)
    p.add_argument("--line", type=float, default=0.6, help="counting line, 0=top 1=bottom")
    p.add_argument("--key", default="")
    p.add_argument("--seconds", type=int, default=60, help="report interval for a live stream")
    a = p.parse_args()
    import cv2
    from ultralytics import YOLO
    live = a.video.isdigit() or "://" in a.video       # webcam number or rtsp/http address
    video = cv2.VideoCapture(int(a.video) if a.video.isdigit() else a.video)
    fps = video.get(cv2.CAP_PROP_FPS)
    if not video.isOpened() or (not live and fps <= 0):
        raise SystemExit("Cannot read that video")
    model, last, counted, frames = YOLO("yolov8n.pt"), {}, {}, 0
    start = time.time()
    def send(seconds):
        per_hour = min(3600, round(len(counted) * 3600 / seconds))
        print({k: list(counted.values()).count(k) for k in VEHICLES.values()}, "per hour:", per_hour)
        url = f"http://localhost:8080/count?j={a.junction}&s={'NESW'.index(a.side)}&v={per_hour}&key={a.key}"
        try:
            print(urllib.request.urlopen(url, timeout=5).read().decode())
        except OSError as error:
            print("Simulator not reached:", error)
    while True:
        ok, frame = video.read()
        if not ok:
            break
        frames += 1
        if live and time.time() - start >= a.seconds:
            send(time.time() - start)
            counted.clear()
            start = time.time()
        boxes = model.track(frame, persist=True, classes=list(VEHICLES), verbose=False)[0].boxes
        if boxes.id is None:
            continue
        for box, track, kind in zip(boxes.xyxy, boxes.id.int().tolist(), boxes.cls.int().tolist()):
            y = float(box[1] + box[3]) / 2 / frame.shape[0]
            if track not in counted and crossed(last.get(track), y, a.line):
                counted[track] = VEHICLES[kind]
            last[track] = y
    if live:
        raise SystemExit("The stream stopped")
    if not frames:
        raise SystemExit("The video has no frames")
    send(frames / fps)

if __name__ == "__main__":
    main()
