import React from "react";
import { BatteryCharging, Flame, Gauge, Thermometer, Zap } from "lucide-react";

export default function KpiCards({ telemetry }) {
  const {
    v_bus_v = 0,
    i_load_a = 0,
    power_w = 0,
    energy_wh = 0,
    temp_c = 25,
    thresholds = { ov_limit_v: 36, uv_limit_v: 9, oc_limit_a: 10 },
    fault_state = "NORMAL",
  } = telemetry || {};

  const isTripped = fault_state !== "NORMAL" && fault_state !== "WAITING_FOR_HARDWARE";
  const vWarn =
    v_bus_v > thresholds.ov_limit_v * 0.94 || v_bus_v < thresholds.uv_limit_v * 1.06;
  const iWarn = i_load_a > thresholds.oc_limit_a * 0.8;

  const cards = [
    {
      label: "Bus Voltage",
      value: v_bus_v.toFixed(2),
      unit: "V",
      sub: `UV ${thresholds.uv_limit_v.toFixed(1)} V / OV ${thresholds.ov_limit_v.toFixed(1)} V`,
      icon: Zap,
      accent:
        isTripped && fault_state.includes("VOLTAGE")
          ? "text-red-400 border-red-500/50"
          : vWarn
          ? "text-amber-400 border-amber-500/40"
          : "text-emerald-400 border-[#262B35]",
    },
    {
      label: "Load Current",
      value: i_load_a.toFixed(2),
      unit: "A",
      sub: `OC Limit ${thresholds.oc_limit_a.toFixed(1)} A`,
      icon: Gauge,
      accent:
        isTripped && fault_state.includes("CURRENT")
          ? "text-red-400 border-red-500/50"
          : iWarn
          ? "text-amber-400 border-amber-500/40"
          : "text-amber-300 border-[#262B35]",
    },
    {
      label: "Active Power",
      value: power_w.toFixed(1),
      unit: "W",
      sub: "INA229 20-bit",
      icon: Flame,
      accent: "text-sky-400 border-[#262B35]",
    },
    {
      label: "Energy",
      value: energy_wh.toFixed(3),
      unit: "Wh",
      sub: "Accumulated",
      icon: BatteryCharging,
      accent: "text-slate-200 border-[#262B35]",
    },
    {
      label: "Die / Board Temp",
      value: temp_c.toFixed(1),
      unit: "C",
      sub: temp_c >= 85 ? "Thermal Trip" : temp_c >= 60 ? "Warning (>= 60 C)" : "Nominal",
      icon: Thermometer,
      accent:
        temp_c >= 85
          ? "text-red-400 border-red-500/50"
          : temp_c >= 60
          ? "text-amber-400 border-amber-500/40"
          : "text-slate-200 border-[#262B35]",
    },
  ];

  return (
    <div className="grid grid-cols-1 min-[420px]:grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
      {cards.map((card) => {
        const Icon = card.icon;
        return (
          <div
            key={card.label}
            className={`bg-[#151921] rounded-lg border p-3.5 flex flex-col justify-between min-w-0 ${card.accent}`}
          >
            <div className="flex items-center justify-between text-slate-400 mb-1.5">
              <span className="text-[11px] font-medium uppercase tracking-wider truncate">
                {card.label}
              </span>
              <Icon className="w-3.5 h-3.5 opacity-75 shrink-0" />
            </div>
            <div className="flex items-baseline gap-1.5">
              <span className="text-2xl xl:text-[26px] font-mono font-bold tabular-nums tracking-tight">
                {card.value}
              </span>
              <span className="text-xs font-mono text-slate-400">{card.unit}</span>
            </div>
            <div className="mt-1.5 text-[11px] font-mono text-slate-500 tabular-nums truncate">
              {card.sub}
            </div>
          </div>
        );
      })}
    </div>
  );
}
