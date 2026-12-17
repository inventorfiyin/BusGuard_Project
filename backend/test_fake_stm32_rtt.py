import json
import os
import socket
import threading
import time

from simulator import BusGuardSimulator


def handle_client(conn: socket.socket, addr, sim: BusGuardSimulator) -> None:
    print(f"[fake-stm32-rtt] client connected: {addr}")
    stop_event = threading.Event()

    def reader() -> None:
        buf = bytearray()
        conn.settimeout(0.2)
        while not stop_event.is_set():
            try:
                chunk = conn.recv(1024)
                if not chunk:
                    break
                buf.extend(chunk)
                while b"\n" in buf:
                    idx = buf.index(b"\n")
                    line = buf[:idx].decode("utf-8", errors="ignore").strip()
                    del buf[: idx + 1]
                    if not line:
                        continue
                    try:
                        cmd = json.loads(line)
                        name = cmd.get("cmd")
                        if name == "SET_GATE":
                            sim.set_gate(bool(cmd.get("enabled", True)))
                        elif name == "RESET_FAULT":
                            sim.reset_fault()
                        elif name == "UPDATE_THRESHOLDS":
                            sim.update_thresholds(
                                float(cmd.get("ov_limit_v", sim.thresholds.ov_limit_v)),
                                float(cmd.get("uv_limit_v", sim.thresholds.uv_limit_v)),
                                float(cmd.get("oc_limit_a", sim.thresholds.oc_limit_a)),
                            )
                        elif name == "SET_NOMINAL_VOLTAGE":
                            sim.set_nominal_voltage(float(cmd.get("volts", 24)))
                        elif name == "INJECT_FAULT":
                            sim.inject_fault(str(cmd.get("type", "")))
                    except json.JSONDecodeError:
                        pass
            except socket.timeout:
                continue
            except OSError:
                break
        stop_event.set()

    t = threading.Thread(target=reader, daemon=True)
    t.start()

    try:
        while not stop_event.is_set():
            f = sim.step()
            line = json.dumps(
                {
                    "v_bus_v": f.v_bus_v,
                    "i_load_a": f.i_load_a,
                    "power_w": f.power_w,
                    "energy_wh": f.energy_wh,
                    "temp_c": f.temp_c,
                    "gate_enabled": f.gate_enabled,
                    "pwrgd": f.pwrgd,
                    "fault_state": f.fault_state,
                }
            ) + "\n"
            conn.sendall(line.encode("utf-8"))
            time.sleep(0.04)
    except OSError:
        pass
    finally:
        stop_event.set()
        conn.close()
        print(f"[fake-stm32-rtt] client disconnected: {addr}")


def main() -> None:
    host = os.getenv("RTT_HOST", "127.0.0.1")
    port = int(os.getenv("RTT_PORT", "19021"))
    sim = BusGuardSimulator()

    srv = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    srv.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
    srv.bind((host, port))
    srv.listen(4)
    print(f"[fake-stm32-rtt] listening on {host}:{port} (25 Hz JSON)")

    try:
        while True:
            conn, addr = srv.accept()
            threading.Thread(target=handle_client, args=(conn, addr, sim), daemon=True).start()
    except KeyboardInterrupt:
        print("[fake-stm32-rtt] stopped")
    finally:
        srv.close()


if __name__ == "__main__":
    main()
