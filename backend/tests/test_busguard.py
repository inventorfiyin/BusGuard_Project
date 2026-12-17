import json
import os
import struct
import sys
import unittest

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

import can
from alert_mirror import AlertMirror
from hardware_bridge import HardwareBridge
from models import CanFrame, TelemetryFrame, Thresholds
from simulator import BusGuardSimulator


class TestCanRoundTrip(unittest.TestCase):
    def test_can_fd_0x120_decode(self):
        hb = HardwareBridge()
        hb._can_classic = False
        # V=24.15V (24150 mV), I=4.50A (4500 mA), P=108.675W (108675 mW), T=36.5C (365), status=0x13 (gate=1, pwrgd=1, fault=1 OC)
        payload = struct.pack(">HiIhB3x", 24150, 4500, 108675, 365, 0x13)
        msg = can.Message(arbitration_id=0x120, data=payload, is_extended_id=False, is_fd=True)
        frame = hb._decode_can_message(msg, 1700000000000)
        self.assertIsNotNone(frame)
        self.assertAlmostEqual(frame.v_bus_v, 24.15, places=2)
        self.assertAlmostEqual(frame.i_load_a, 4.50, places=2)
        self.assertAlmostEqual(frame.power_w, 108.67, places=2)
        self.assertAlmostEqual(frame.temp_c, 36.5, places=1)
        self.assertTrue(frame.gate_enabled)
        self.assertTrue(frame.pwrgd)
        self.assertEqual(frame.fault_state, "TRIPPED: OVERCURRENT")

    def test_can_classic_0x120_decode(self):
        hb = HardwareBridge()
        hb._can_classic = True
        payload = struct.pack(">HhhBB", 12340, 325, 294, 0x03, 0x00)
        msg = can.Message(arbitration_id=0x120, data=payload, is_extended_id=False, is_fd=False)
        frame = hb._decode_can_message(msg, 1700000000000)
        self.assertIsNotNone(frame)
        self.assertAlmostEqual(frame.v_bus_v, 12.34, places=2)
        self.assertAlmostEqual(frame.i_load_a, 3.25, places=2)
        self.assertAlmostEqual(frame.temp_c, 29.4, places=1)
        self.assertEqual(frame.fault_state, "NORMAL")

    def test_can_0x122_event_burst(self):
        hb = HardwareBridge()
        msg = can.Message(arbitration_id=0x122, data=b"\x02\x00", is_extended_id=False, is_fd=True)
        frame = hb._decode_can_message(msg, 1700000000000)
        self.assertIsNone(frame)
        self.assertEqual(hb._last_event_burst, "CAN_EVENT_0x122: code=2")

    def test_can_command_0x121_and_0x123_serialization(self):
        sent = []

        class DummyBus:
            def send(self, m):
                sent.append(m)

        hb = HardwareBridge()
        hb.transport = "CAN"
        hb._can_bus = DummyBus()
        hb._can_classic = False
        hb.send_command({"cmd": "UPDATE_THRESHOLDS", "ov_limit_v": 36.0, "uv_limit_v": 9.0, "oc_limit_a": 10.0})
        self.assertEqual(sent[0].arbitration_id, 0x121)
        self.assertTrue(sent[0].is_fd)
        cmd, ov, uv, oc = struct.unpack(">BHHHx", bytes(sent[0].data))
        self.assertEqual((cmd, ov, uv, oc), (0x03, 36000, 9000, 10000))

        hb._can_classic = True
        hb.send_command({"cmd": "SET_GATE", "enabled": False})
        self.assertEqual(sent[1].arbitration_id, 0x123)
        self.assertFalse(sent[1].is_fd)
        self.assertEqual(bytes(sent[1].data[:2]), b"\x01\x00")


class TestRttParserAndCommands(unittest.TestCase):
    def test_rtt_json_parser_partial_and_malformed(self):
        hb = HardwareBridge()
        self.assertIsNone(hb._parse_json_telemetry("partial non-json line", "STLINK_RTT"))
        with self.assertRaises(json.JSONDecodeError):
            hb._parse_json_telemetry("{bad json", "STLINK_RTT")

        valid = json.dumps({
            "v_bus_v": 24.05,
            "i_load_a": 2.50,
            "power_w": 60.13,
            "energy_wh": 1.25,
            "temp_c": 31.0,
            "gate_enabled": True,
            "pwrgd": True,
            "fault_state": "NORMAL",
        })
        frame = hb._parse_json_telemetry(valid, "STLINK_RTT (127.0.0.1:19021)")
        self.assertIsNotNone(frame)
        self.assertEqual(frame.v_bus_v, 24.05)
        self.assertEqual(frame.can_frame.id, "0x120")

    def test_rtt_outbound_command(self):
        written = bytearray()

        class DummySock:
            def sendall(self, data):
                written.extend(data)

        hb = HardwareBridge()
        hb.transport = "STLINK_RTT"
        hb._rtt_sock = DummySock()
        hb.send_command({"cmd": "RESET_FAULT"})
        self.assertEqual(json.loads(written.decode("utf-8").strip()), {"cmd": "RESET_FAULT"})


class TestAlertMirror(unittest.TestCase):
    def _base_frame(self, **overrides) -> TelemetryFrame:
        defaults = dict(
            timestamp_ms=1700000000000,
            mode="SIMULATOR",
            nominal_voltage_v=24.0,
            v_bus_v=24.0,
            i_load_a=2.0,
            power_w=48.0,
            energy_wh=0.5,
            temp_c=32.0,
            gate_enabled=True,
            pwrgd=True,
            fault_state="NORMAL",
            thresholds=Thresholds(ov_limit_v=36.0, uv_limit_v=9.0, oc_limit_a=10.0),
            can_frame=CanFrame(id="0x120", dlc=16, data_hex="00 " * 15 + "00"),
            hardware_connected=True,
        )
        defaults.update(overrides)
        return TelemetryFrame(**defaults)

    def test_alert_codes_and_offline(self):
        am = AlertMirror()
        f1 = am.annotate(self._base_frame(i_load_a=8.5))
        self.assertEqual(f1.event_code, "OC_WARN")
        self.assertIn("OC_WARN", f1.alert_flags)

        f2 = am.annotate(self._base_frame(fault_state="TRIPPED: OVERCURRENT", gate_enabled=False, pwrgd=False, i_load_a=0.0))
        self.assertEqual(f2.event_code, "OC_TRIP")

        f3 = am.annotate(self._base_frame(fault_state="NORMAL", gate_enabled=True, pwrgd=True))
        self.assertEqual(f3.event_code, "FAULT_RESET")

        f4 = am.annotate(self._base_frame(mode="HARDWARE", hardware_connected=False, fault_state="WAITING_FOR_HARDWARE"))
        self.assertEqual(f4.event_code, "DEVICE_OFFLINE")

    def test_load_open_after_one_second(self):
        am = AlertMirror()
        am.annotate(self._base_frame(timestamp_ms=1000, i_load_a=2.0))
        am.annotate(self._base_frame(timestamp_ms=1500, i_load_a=0.02))
        f_open = am.annotate(self._base_frame(timestamp_ms=2600, i_load_a=0.02))
        self.assertEqual(f_open.event_code, "LOAD_OPEN")
        self.assertIn("LOAD_OPEN", f_open.alert_flags)


if __name__ == "__main__":
    unittest.main()
