"""Fake Chicken Gate board: speaks the same MQTT protocol as the real ESP32
(see docs/MQTT.md), so the Hen House web app can be tried without the coop.

It plays an evening: light falls, hens go in one by one, one pops back out,
and the door is shut once they are all home. It obeys `cmd` messages after the
same checks the firmware does, and answers on `ack`.

Usage (password is asked for, never typed on the command line or saved):
    pip install paho-mqtt
    python fake_board.py --host xxxx.emqxsl.com --user board
    python fake_board.py --host localhost --port 1883 --no-tls --user board   (local test broker)

Options: --speed 20 plays the evening 20x faster than real time.
"""
import argparse
import getpass
import json
import os
import random
import ssl
import time
from datetime import datetime, timedelta

import paho.mqtt.client as mqtt

FLOCK_MAX = 12
ALLOWED = {"inside", "flock"}
MAX_CMDS_PER_MIN = 10


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--host", required=True)
    ap.add_argument("--port", type=int, default=8883)
    ap.add_argument("--ca", help="CA certificate file, if the broker's certificate is not in the usual trust store")
    ap.add_argument("--no-tls", action="store_true", help="plain MQTT, only for a broker on this computer")
    ap.add_argument("--user", default="board")
    ap.add_argument("--base", default="chickengate/coop1")
    ap.add_argument("--speed", type=float, default=20.0)
    a = ap.parse_args()
    if a.no_tls and a.host not in ("localhost", "127.0.0.1"):
        ap.error("--no-tls is only allowed for a broker on this computer")
    password = os.environ.get("BOARD_PASS") or getpass.getpass(f"Password for MQTT user '{a.user}': ")

    base = a.base
    st = {"fw": "fake-v4", "inside": 0, "flock": 3, "door": "open", "door_since_s": 0, "light": 20.0,
          "blue_red": 1.2, "beam_outer": "clear", "beam_inner": "clear", "sunset": "15:55",
          "last_pass": "-", "uptime_s": 0}
    log = []
    cmd_times = []
    clock = datetime.now().replace(hour=15, minute=20, second=0, microsecond=0)

    def stamp():
        return clock.strftime("%Y-%m-%d %H:%M:%S")

    c = mqtt.Client(mqtt.CallbackAPIVersion.VERSION2, client_id=f"chickengate-board-{random.randint(0, 1 << 24):06x}")
    c.username_pw_set(a.user, password)
    if not a.no_tls:
        c.tls_set(ca_certs=a.ca, cert_reqs=ssl.CERT_REQUIRED)  # checks the broker's certificate
    c.will_set(f"{base}/online", "offline", qos=1, retain=True)

    def publish_status():
        c.publish(f"{base}/status", json.dumps({**st, "time": stamp()}), qos=1, retain=True)

    def event(kind, detail):
        log.insert(0, {"time": stamp(), "type": kind, "detail": detail, "inside": st["inside"]})
        del log[30:]
        c.publish(f"{base}/log", json.dumps(log), qos=1, retain=True)
        print(f"{stamp()}  {kind:12} {detail}  (inside {st['inside']})")

    def ack(cid, ok, error=None):
        msg = {"id": cid, "ok": ok}
        if error:
            msg["error"] = error
        c.publish(f"{base}/ack", json.dumps(msg), qos=1)

    def on_connect(client, _u, _f, rc, _p=None):
        if rc != 0:
            print("Broker refused the connection:", rc)
            return
        print("Connected to", a.host)
        client.publish(f"{base}/online", "online", qos=1, retain=True)
        client.subscribe(f"{base}/cmd", qos=1)
        publish_status()

    def on_message(_c, _u, msg):
        # The same checks as the firmware: parse, only known keys, whole numbers in range, rate limit.
        if len(msg.payload) > 256:
            return event("CMD_REJECTED", "too long")
        try:
            cmd = json.loads(msg.payload)
        except ValueError:
            return event("CMD_REJECTED", "not JSON")
        cid = str(cmd.get("id", ""))[:16] if isinstance(cmd, dict) else ""
        setv = cmd.get("set") if isinstance(cmd, dict) else None
        now = time.time()
        cmd_times[:] = [t for t in cmd_times if now - t < 60]
        if len(cmd_times) >= MAX_CMDS_PER_MIN:
            event("CMD_REJECTED", "too many commands")
            return ack(cid, False, "Too many changes in a minute, try again shortly")
        cmd_times.append(now)
        if not cid or not isinstance(setv, dict) or not setv or set(setv) - ALLOWED:
            event("CMD_REJECTED", "unknown command")
            return ack(cid, False, "The house kit did not understand that")
        if not all(isinstance(v, int) and not isinstance(v, bool) for v in setv.values()):
            event("CMD_REJECTED", "not whole numbers")
            return ack(cid, False, "Numbers must be whole")
        flock = setv.get("flock", st["flock"])
        inside = setv.get("inside", min(st["inside"], flock))
        if not 1 <= flock <= FLOCK_MAX:
            event("CMD_REJECTED", f"flock={flock}")
            return ack(cid, False, f"Flock size must be 1 to {FLOCK_MAX}")
        if not 0 <= inside <= flock:
            event("CMD_REJECTED", f"inside={inside}")
            return ack(cid, False, "Hens inside must be between 0 and the flock size")
        st["flock"], st["inside"] = flock, inside
        event("SET", " ".join(f"{k}={v}" for k, v in setv.items()))
        publish_status()
        ack(cid, True)

    c.on_connect = on_connect
    c.on_message = on_message
    c.connect(a.host, a.port, keepalive=30)
    c.loop_start()

    # The evening's script, in minutes after 15:20.
    script = {38: ("PASS", "IN"), 41: ("PASS", "IN"), 44: ("PASS", "ABORT"), 47: ("PASS", "IN"),
              49: ("PASS", "OUT"), 52: ("PASS", "IN"), 75: ("DOOR", "SHUT")}
    time.sleep(1)
    event("BOOT", "fw=fake-v4")
    event("SUN", f"sunset {st['sunset']} civil_end 16:35")
    t0 = time.time()
    minute = -1
    try:
        while minute < 120:
            time.sleep(0.25)
            m = int((time.time() - t0) * a.speed / 60)
            if m == minute:
                continue
            minute = m
            clock = datetime.now().replace(hour=15, minute=20, second=0, microsecond=0) + timedelta(minutes=m)
            # clear-evening light curve: ~20 at 15:20 down to ~0.05 at 16:40
            st["light"] = round(max(0.02, 20 * 10 ** (-m / 30)), 4)
            st["uptime_s"] = int(m * 60)
            if m == 36:
                event("DUSK", f"{st['light']:.2f}")
            if m in script:
                kind, detail = script[m]
                if kind == "PASS":
                    st["inside"] += {"IN": 1, "OUT": -1}.get(detail, 0)
                    st["inside"] = max(0, min(st["flock"], st["inside"]))
                    st["last_pass"] = f"{detail} @ {clock.strftime('%H:%M:%S')}"
                    event("PASS", f"{detail} dur_ms={random.randint(900, 2600)} edges=4")
                    if detail == "IN" and st["inside"] == st["flock"]:
                        event("NOTIFY", f"All {st['flock']} hens are in. Time to shut the door. (http 200)")
                else:
                    st["door"] = "shut"
                    event("DOOR", "SHUT")
            publish_status()
        print("Evening over; staying online. Ctrl+C to stop.")
        while True:
            time.sleep(30)
            publish_status()
    except KeyboardInterrupt:
        pass
    finally:
        c.publish(f"{base}/online", "offline", qos=1, retain=True).wait_for_publish(2)
        c.loop_stop()
        c.disconnect()


if __name__ == "__main__":
    main()
