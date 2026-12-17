import React from "react";
import {
  Activity,
  Cloud,
  Cpu,
  Download,
  HelpCircle,
  Lock,
  Radio,
  Settings,
  Square,
  Unlock,
  Wifi,
  WifiOff,
} from "lucide-react";

export default function TopControlBar({
  connected,
  viewMode,
  onChangeViewMode,
  transportMode,
  onSelectTransport,
  nominalVoltage,
  onSelectNominal,
  isRecording,
  recordedCount,
  onToggleRecording,
  hardwareTransport,
  hardwareError,
  controlsLocked,
  onToggleControlsLock,
  onOpenMqttModal,
  onOpenHowItWorks,
}) {
  const isDemo = transportMode === "DEMO";
  const isLiveHardware = connected && !isDemo;

  return (
    <header className="border-b border-[#262B35] bg-[#151921] sticky top-0 z-30">
      <div className="max-w-[1600px] mx-auto px-3 sm:px-5 py-2.5 flex flex-col xl:flex-row xl:items-center xl:justify-between gap-2.5">
        <div className="flex items-center justify-between gap-2 min-w-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 shrink-0 rounded bg-[#0E1116] border border-[#262B35] flex items-center justify-center text-emerald-400">
              <Activity className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-sm sm:text-base font-bold tracking-tight text-slate-100">
                  BusGuard
                </h1>
                <span
                  className={`text-[10px] font-mono font-semibold uppercase tracking-wider px-2 py-0.5 rounded border ${
                    isDemo
                      ? "bg-amber-500/10 text-amber-300 border-amber-500/30"
                      : isLiveHardware
                      ? "bg-emerald-500/10 text-emerald-300 border-emerald-500/30"
                      : "bg-red-500/10 text-red-300 border-red-500/30"
                  }`}
                >
                  {isDemo
                    ? "DEMO (BROWSER SIM)"
                    : isLiveHardware
                    ? "LIVE HARDWARE"
                    : "OFFLINE"}
                </span>
              </div>
              <p className="text-[11px] font-mono text-slate-400 truncate">
                STM32G431CBT6 · INA229 · LM5069MM-1 · ISO1044BD
              </p>
            </div>
          </div>

          {viewMode === "ENGINEERING" && (
            <button
              type="button"
              onClick={onOpenHowItWorks}
              className="flex xl:hidden items-center gap-1 px-2 py-1 rounded bg-[#0E1116] text-slate-300 border border-[#262B35] text-[11px] font-mono shrink-0"
            >
              <HelpCircle className="w-3.5 h-3.5" />
              <span>Arch</span>
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center bg-[#0E1116] p-0.5 rounded border border-[#262B35]">
            <button
              type="button"
              onClick={() => onChangeViewMode("SIMPLE")}
              className={`px-2.5 py-1 rounded text-[11px] font-mono font-semibold ${
                viewMode === "SIMPLE"
                  ? "bg-[#262B35] text-slate-100"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              Overview
            </button>
            <button
              type="button"
              onClick={() => onChangeViewMode("ENGINEERING")}
              className={`px-2.5 py-1 rounded text-[11px] font-mono font-semibold ${
                viewMode === "ENGINEERING"
                  ? "bg-[#262B35] text-slate-100"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              Bench
            </button>
          </div>

          {viewMode === "ENGINEERING" && (
            <>
              <div className="flex flex-wrap items-center bg-[#0E1116] p-0.5 rounded border border-[#262B35]">
                {[
                  { id: "DEMO", label: "DEMO", icon: Radio },
                  { id: "CLOUD_MQTT", label: "CLOUD_MQTT", icon: Cloud },
                  { id: "LOCAL_RTT", label: "LOCAL_RTT", icon: Cpu },
                  { id: "LOCAL_CAN", label: "LOCAL_CAN", icon: Wifi },
                ].map((t) => {
                  const Icon = t.icon;
                  const active = transportMode === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => onSelectTransport(t.id)}
                      className={`flex items-center gap-1 px-2 py-1 rounded text-[10px] sm:text-[11px] font-mono font-semibold ${
                        active
                          ? "bg-[#262B35] text-slate-100"
                          : "text-slate-400 hover:text-slate-200"
                      }`}
                    >
                      <Icon className="w-3 h-3" />
                      <span>{t.label}</span>
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={onOpenMqttModal}
                title="MQTT Broker Settings"
                className="flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-mono bg-[#0E1116] text-slate-200 border border-[#262B35] hover:border-slate-500"
              >
                <Settings className="w-3.5 h-3.5 text-slate-400" />
                <span className="hidden sm:inline">MQTT</span>
              </button>

              {transportMode === "CLOUD_MQTT" && (
                <button
                  type="button"
                  onClick={onToggleControlsLock}
                  className={`flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-mono border ${
                    controlsLocked
                      ? "bg-amber-500/10 text-amber-300 border-amber-500/30"
                      : "bg-red-500/10 text-red-300 border-red-500/40"
                  }`}
                >
                  {controlsLocked ? (
                    <>
                      <Lock className="w-3.5 h-3.5" />
                      <span>Read-Only</span>
                    </>
                  ) : (
                    <>
                      <Unlock className="w-3.5 h-3.5" />
                      <span>Write Enabled</span>
                    </>
                  )}
                </button>
              )}

              <div className="flex items-center bg-[#0E1116] p-0.5 rounded border border-[#262B35]">
                {[12, 24, 48].map((v) => (
                  <button
                    key={v}
                    type="button"
                    onClick={() => onSelectNominal(v)}
                    className={`px-2 py-1 rounded text-[11px] font-mono font-semibold ${
                      Math.round(nominalVoltage) === v
                        ? "bg-[#262B35] text-slate-100"
                        : "text-slate-400 hover:text-slate-200"
                    }`}
                  >
                    {v}V
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={onToggleRecording}
                className={`flex items-center gap-1.5 px-2.5 py-1 rounded text-[11px] font-mono font-semibold border ${
                  isRecording
                    ? "bg-red-500/15 text-red-300 border-red-500/40"
                    : "bg-[#0E1116] text-slate-200 border-[#262B35] hover:border-slate-500"
                }`}
              >
                {isRecording ? (
                  <>
                    <Square className="w-3 h-3 fill-current" />
                    <span className="tabular-nums">Stop ({recordedCount})</span>
                  </>
                ) : (
                  <>
                    <Download className="w-3.5 h-3.5" />
                    <span>CSV</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={onOpenHowItWorks}
                className="hidden xl:flex items-center gap-1 px-2.5 py-1 rounded bg-[#0E1116] text-slate-300 border border-[#262B35] hover:border-slate-500 text-[11px] font-mono"
              >
                <HelpCircle className="w-3.5 h-3.5 text-slate-400" />
                <span>Architecture</span>
              </button>
            </>
          )}
        </div>
      </div>

      {transportMode !== "DEMO" && hardwareError && (
        <div className="bg-red-500/10 border-t border-red-500/30 px-3 sm:px-5 py-1.5 text-[11px] font-mono text-red-300 flex items-center gap-2">
          <WifiOff className="w-3.5 h-3.5 shrink-0" />
          <span>
            {transportMode}: {hardwareError}
          </span>
        </div>
      )}
      {transportMode !== "DEMO" && !hardwareError && connected && (
        <div className="bg-emerald-500/10 border-t border-emerald-500/30 px-3 sm:px-5 py-1.5 text-[11px] font-mono text-emerald-300">
          LIVE HARDWARE: {hardwareTransport || transportMode}
        </div>
      )}
    </header>
  );
}
