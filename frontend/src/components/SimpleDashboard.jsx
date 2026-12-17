import React from "react";
import { CheckCircle2, ShieldAlert } from "lucide-react";
import KpiCards from "./KpiCards";
import OscilloscopeChart from "./OscilloscopeChart";

export default function SimpleDashboard({ telemetry, samplesRef, alertsSlot }) {
  const {
    gate_enabled = true,
    fault_state = "NORMAL",
    nominal_voltage_v = 24,
    thresholds = { ov_limit_v: 36, uv_limit_v: 9, oc_limit_a: 10 },
  } = telemetry || {};

  const isTripped = fault_state.startsWith("TRIPPED");
  const isWaiting = fault_state === "WAITING_FOR_HARDWARE" || fault_state === "OFFLINE";

  let statusTitle = "OUTPUT ACTIVE — NOMINAL";
  let statusSubtitle = "Bus voltage, load current, and board temperature are within configured limits.";
  if (isTripped) {
    statusTitle = `PROTECTION TRIPPED — ${fault_state.replace("TRIPPED: ", "")}`;
    statusSubtitle = "Load output disconnected by protection latch.";
  } else if (!gate_enabled) {
    statusTitle = "OUTPUT DISABLED";
    statusSubtitle = "Load switch gate is currently OFF.";
  } else if (isWaiting) {
    statusTitle = "WAITING FOR TELEMETRY";
    statusSubtitle = "No live packets received. Select DEMO to run client-side simulation.";
  }

  return (
    <div className="space-y-4">
      <div
        className={`rounded-lg border px-4 py-3 flex items-center gap-3 ${
          isTripped
            ? "bg-red-500/10 border-red-500/40 text-red-200"
            : isWaiting || !gate_enabled
            ? "bg-amber-500/10 border-amber-500/30 text-amber-200"
            : "bg-emerald-500/10 border-emerald-500/30 text-emerald-200"
        }`}
      >
        {isTripped ? (
          <ShieldAlert className="w-6 h-6 text-red-400 shrink-0" />
        ) : (
          <CheckCircle2
            className={`w-6 h-6 shrink-0 ${
              isWaiting || !gate_enabled ? "text-amber-400" : "text-emerald-400"
            }`}
          />
        )}
        <div className="min-w-0">
          <h2 className="text-sm sm:text-base font-mono font-bold tracking-tight">{statusTitle}</h2>
          <p className="text-xs text-slate-300 mt-0.5">{statusSubtitle}</p>
        </div>
      </div>

      {alertsSlot}

      <KpiCards telemetry={telemetry} />

      <OscilloscopeChart
        samplesRef={samplesRef}
        thresholds={thresholds}
        nominalVoltage={nominal_voltage_v}
      />
    </div>
  );
}
