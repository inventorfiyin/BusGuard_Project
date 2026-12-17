import React from "react";
import { BookOpen, X } from "lucide-react";

export default function HowItWorksModal({ open, onClose }) {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
      <div className="bg-[#151921] border border-[#262B35] rounded-lg max-w-lg w-full p-5 space-y-4 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-slate-100 font-semibold text-sm">
            <BookOpen className="w-4 h-4 text-emerald-400" />
            <span>How to Use BusGuard</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-slate-200 p-1"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-3 text-xs text-slate-300 leading-relaxed">
          <div className="bg-[#0E1116] border border-[#262B35] rounded p-3 space-y-2">
            <div className="text-[11px] font-mono uppercase tracking-wider text-slate-400">
              Quick Start
            </div>
            <ol className="list-decimal list-inside space-y-1.5 text-slate-200">
              <li>
                <strong>Overview (Default):</strong> Displays live system status, Voltage (V),
                Current (A), Power (W), Energy (Wh), Temperature (C), and the 10 s waveform graph.
              </li>
              <li>
                <strong>Bench View:</strong> Click <strong>Bench</strong> in the top bar for voltage
                presets (12V/24V/48V), Gate ON/OFF, Threshold sliders (OV/UV/OC), Event Log, and
                CAN-FD Inspector.
              </li>
              <li>
                <strong>Test Faults (DEMO):</strong> In <strong>Bench</strong> view, open{" "}
                <strong>Test / Fault Injection</strong> to trigger OV, UV, OC, Load Open, Overtemp,
                or HW Latch trips. Click <strong>Reset Latch</strong> to restore output.
              </li>
              <li>
                <strong>Export Data:</strong> Use <strong>CSV</strong> in the top bar,{" "}
                <strong>Snapshot CSV</strong> on the chart, or <strong>CSV</strong> in Event Log.
              </li>
            </ol>
          </div>

          <div className="bg-[#0E1116] border border-[#262B35] rounded p-3 space-y-1.5 font-mono text-[11px]">
            <div className="uppercase tracking-wider text-slate-400 mb-1">
              Connection Architecture
            </div>
            <p className="font-sans text-slate-300 mb-2">
              BusGuard (<code className="text-slate-100">STM32G431CBT6</code> +{" "}
              <code className="text-slate-100">INA229</code> +{" "}
              <code className="text-slate-100">LM5069MM-1</code>) has no onboard Wi-Fi.
            </p>
            <div>
              <strong className="text-slate-100">DEMO:</strong> Browser-side physics simulator.
              Requires no backend or hardware.
            </div>
            <div>
              <strong className="text-slate-100">CLOUD_MQTT:</strong> Subscribes over WSS to a
              broker fed by a PC/Pi gateway or CAN-to-Wi-Fi bridge.
            </div>
            <div>
              <strong className="text-slate-100">LOCAL_RTT / LOCAL_CAN:</strong> Direct local
              FastAPI WebSocket connection to ST-LINK SWD RTT or USB-to-CAN-FD.
            </div>
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-1.5 rounded bg-slate-200 text-slate-950 text-xs font-mono font-semibold hover:bg-white"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
