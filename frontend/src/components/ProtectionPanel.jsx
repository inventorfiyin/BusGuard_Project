import React, { useState } from "react";
import {
  ChevronDown,
  ChevronUp,
  Flame,
  Lock,
  Power,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Unplug,
  Zap,
} from "lucide-react";

export default function ProtectionPanel({
  telemetry,
  transportMode,
  controlsLocked,
  onSetGate,
  onResetFault,
  onUpdateThresholds,
  onInjectFault,
}) {
  const [drawerOpen, setDrawerOpen] = useState(false);

  const {
    gate_enabled = true,
    pwrgd = true,
    fault_state = "NORMAL",
    thresholds = { ov_limit_v: 36, uv_limit_v: 9, oc_limit_a: 10 },
    nominal_voltage_v = 24,
  } = telemetry || {};

  const isTripped = fault_state.startsWith("TRIPPED");
  const isWaiting = fault_state === "WAITING_FOR_HARDWARE";

  const ovMax = nominal_voltage_v > 32 ? 65 : nominal_voltage_v > 16 ? 40 : 20;
  const uvMax = nominal_voltage_v > 32 ? 50 : nominal_voltage_v > 16 ? 26 : 14;

  const handleThresholdChange = (key, val) => {
    const next = {
      ov_limit_v: thresholds.ov_limit_v,
      uv_limit_v: thresholds.uv_limit_v,
      oc_limit_a: thresholds.oc_limit_a,
      [key]: parseFloat(val),
    };
    onUpdateThresholds(next);
  };

  return (
    <div className="bg-[#151921] rounded-lg border border-[#262B35] p-3.5 sm:p-4 flex flex-col justify-between gap-4">
      <div>
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-xs sm:text-sm font-semibold text-slate-200 uppercase tracking-wider">
            LM5069 Protection &amp; Gate
          </h2>
          <div className="flex items-center gap-1.5 text-[11px] font-mono">
            <span
              className={`px-2 py-0.5 rounded border ${
                gate_enabled
                  ? "bg-emerald-500/10 text-emerald-300 border-emerald-500/30"
                  : "bg-[#0E1116] text-slate-400 border-[#262B35]"
              }`}
            >
              GATE {gate_enabled ? "ON" : "OFF"}
            </span>
            <span
              className={`px-2 py-0.5 rounded border ${
                pwrgd
                  ? "bg-emerald-500/10 text-emerald-300 border-emerald-500/30"
                  : "bg-red-500/10 text-red-300 border-red-500/40"
              }`}
            >
              HS_PG {pwrgd ? "HIGH" : "LOW"}
            </span>
          </div>
        </div>

        <div
          className={`rounded p-2.5 border flex items-center justify-between mb-3.5 ${
            isTripped
              ? "bg-red-500/10 border-red-500/40 text-red-300"
              : isWaiting
              ? "bg-amber-500/10 border-amber-500/30 text-amber-300"
              : "bg-emerald-500/10 border-emerald-500/30 text-emerald-300"
          }`}
        >
          <div className="flex items-center gap-2">
            {isTripped ? (
              <ShieldAlert className="w-4 h-4 text-red-400 shrink-0" />
            ) : (
              <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
            )}
            <div>
              <div className="text-[10px] font-mono uppercase opacity-75">Latch State</div>
              <div className="text-xs font-mono font-bold">{fault_state}</div>
            </div>
          </div>
        </div>

        {controlsLocked && (
          <div className="mb-3 px-2.5 py-2 rounded bg-amber-500/10 border border-amber-500/30 text-[11px] font-mono text-amber-300 flex items-center gap-2">
            <Lock className="w-3.5 h-3.5 shrink-0" />
            <span>Read-only guest mode. Enable write access in header to modify gate or limits.</span>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mb-4">
          <button
            type="button"
            disabled={isTripped || controlsLocked}
            onClick={() => onSetGate(!gate_enabled)}
            className={`flex items-center justify-center gap-1.5 py-2 px-3 rounded text-xs font-mono font-semibold border ${
              gate_enabled
                ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/40 hover:bg-emerald-500/25"
                : "bg-[#0E1116] text-slate-300 border-[#262B35] hover:border-slate-500"
            } disabled:opacity-40 disabled:cursor-not-allowed`}
          >
            <Power className="w-3.5 h-3.5" />
            {gate_enabled ? "Gate OFF" : "Gate ON"}
          </button>

          <button
            type="button"
            disabled={controlsLocked}
            onClick={onResetFault}
            className={`flex items-center justify-center gap-1.5 py-2 px-3 rounded text-xs font-mono font-semibold border ${
              isTripped
                ? "bg-red-600 text-white border-red-500 hover:bg-red-500"
                : "bg-[#0E1116] text-slate-300 border-[#262B35] hover:border-slate-500"
            } disabled:opacity-40 disabled:cursor-not-allowed`}
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset Latch
          </button>
        </div>

        <div className="space-y-3 border-t border-[#262B35] pt-3.5">
          <div className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
            Trip Thresholds
          </div>

          <div>
            <div className="flex justify-between text-xs font-mono mb-1 tabular-nums">
              <span className="text-slate-300">Overvoltage (OV)</span>
              <span className="text-red-400">{thresholds.ov_limit_v.toFixed(1)} V</span>
            </div>
            <input
              type="range"
              disabled={controlsLocked}
              min={Math.max(10, Math.round(nominal_voltage_v * 1.05))}
              max={ovMax}
              step="0.5"
              value={thresholds.ov_limit_v}
              onChange={(e) => handleThresholdChange("ov_limit_v", e.target.value)}
              className="w-full accent-red-500 cursor-pointer disabled:opacity-40"
            />
          </div>

          <div>
            <div className="flex justify-between text-xs font-mono mb-1 tabular-nums">
              <span className="text-slate-300">Undervoltage (UV)</span>
              <span className="text-amber-400">{thresholds.uv_limit_v.toFixed(1)} V</span>
            </div>
            <input
              type="range"
              disabled={controlsLocked}
              min="5"
              max={uvMax}
              step="0.5"
              value={thresholds.uv_limit_v}
              onChange={(e) => handleThresholdChange("uv_limit_v", e.target.value)}
              className="w-full accent-amber-500 cursor-pointer disabled:opacity-40"
            />
          </div>

          <div>
            <div className="flex justify-between text-xs font-mono mb-1 tabular-nums">
              <span className="text-slate-300">Overcurrent (OC)</span>
              <span className="text-orange-400">{thresholds.oc_limit_a.toFixed(1)} A</span>
            </div>
            <input
              type="range"
              disabled={controlsLocked}
              min="2"
              max="25"
              step="0.5"
              value={thresholds.oc_limit_a}
              onChange={(e) => handleThresholdChange("oc_limit_a", e.target.value)}
              className="w-full accent-orange-500 cursor-pointer disabled:opacity-40"
            />
          </div>
        </div>
      </div>

      {transportMode === "DEMO" && (
        <div className="border-t border-[#262B35] pt-3">
          <button
            type="button"
            onClick={() => setDrawerOpen(!drawerOpen)}
            className="w-full flex items-center justify-between text-xs font-mono font-semibold text-slate-300 hover:text-slate-100 py-1"
          >
            <span>Test / Fault Injection</span>
            {drawerOpen ? (
              <ChevronUp className="w-4 h-4 text-slate-400" />
            ) : (
              <ChevronDown className="w-4 h-4 text-slate-400" />
            )}
          </button>

          {drawerOpen && (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 mt-2.5">
              <button
                type="button"
                onClick={() => onInjectFault("OVERVOLTAGE")}
                className="py-1.5 px-2 rounded bg-[#0E1116] hover:border-red-500/50 border border-[#262B35] text-red-300 text-[11px] font-mono flex items-center justify-center gap-1"
              >
                <Zap className="w-3 h-3" />
                <span>OV_TRIP</span>
              </button>
              <button
                type="button"
                onClick={() => onInjectFault("UNDERVOLTAGE")}
                className="py-1.5 px-2 rounded bg-[#0E1116] hover:border-amber-500/50 border border-[#262B35] text-amber-300 text-[11px] font-mono flex items-center justify-center gap-1"
              >
                <Zap className="w-3 h-3" />
                <span>UV_TRIP</span>
              </button>
              <button
                type="button"
                onClick={() => onInjectFault("OVERCURRENT")}
                className="py-1.5 px-2 rounded bg-[#0E1116] hover:border-orange-500/50 border border-[#262B35] text-orange-300 text-[11px] font-mono flex items-center justify-center gap-1"
              >
                <Zap className="w-3 h-3" />
                <span>OC_TRIP</span>
              </button>
              <button
                type="button"
                onClick={() => onInjectFault("APPLIANCE_CUTOFF")}
                className="py-1.5 px-2 rounded bg-[#0E1116] hover:border-sky-500/50 border border-[#262B35] text-sky-300 text-[11px] font-mono flex items-center justify-center gap-1"
              >
                <Unplug className="w-3 h-3" />
                <span>LOAD_OPEN</span>
              </button>
              <button
                type="button"
                onClick={() => onInjectFault("THERMAL_TRIP")}
                className="py-1.5 px-2 rounded bg-[#0E1116] hover:border-rose-500/50 border border-[#262B35] text-rose-300 text-[11px] font-mono flex items-center justify-center gap-1"
              >
                <Flame className="w-3 h-3" />
                <span>THERMAL_TRIP</span>
              </button>
              <button
                type="button"
                onClick={() => onInjectFault("HW_LATCH_TRIP")}
                className="py-1.5 px-2 rounded bg-[#0E1116] hover:border-red-500/50 border border-[#262B35] text-red-300 text-[11px] font-mono flex items-center justify-center gap-1"
              >
                <ShieldAlert className="w-3 h-3" />
                <span>HW_LATCH_TRIP</span>
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
