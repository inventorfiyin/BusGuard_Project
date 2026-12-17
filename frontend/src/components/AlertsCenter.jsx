import React, { useState } from "react";
import {
  Bell,
  BellOff,
  Check,
  ChevronDown,
  ChevronUp,
  Download,
  Info,
  ShieldAlert,
  Trash2,
  Volume2,
  VolumeX,
} from "lucide-react";

export default function AlertsCenter({
  alerts,
  soundEnabled,
  browserNotifEnabled,
  onToggleSound,
  onToggleBrowserNotif,
  onAcknowledgeAll,
  onClearAll,
}) {
  const [expanded, setExpanded] = useState(false);

  const unackCount = alerts.filter((a) => !a.acknowledged).length;
  const latest = alerts[0];

  const handleExportCsv = () => {
    const header = "timestamp_iso,severity,code,message,acknowledged";
    const rows = alerts.map((a) =>
      [
        new Date(a.timestamp_ms).toISOString(),
        a.severity,
        a.code,
        `"${a.message.replace(/"/g, '""')}"`,
        a.acknowledged,
      ].join(",")
    );
    const blob = new Blob([`${header}\n${rows.join("\n")}`], {
      type: "text/csv;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `busguard_events_${new Date().toISOString().replace(/[:.]/g, "-")}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const severityStyle = (sev) => {
    if (sev === "CRITICAL") {
      return "bg-red-500/10 border-red-500/40 text-red-300";
    }
    if (sev === "WARNING") {
      return "bg-amber-500/10 border-amber-500/40 text-amber-300";
    }
    return "bg-sky-500/10 border-sky-500/30 text-sky-300";
  };

  return (
    <div className="bg-[#151921] rounded-lg border border-[#262B35] overflow-hidden">
      <div className="px-3.5 sm:px-4 py-2.5 flex flex-wrap items-center justify-between gap-2.5">
        <button
          type="button"
          onClick={() => setExpanded(!expanded)}
          className="flex items-center gap-2.5 text-left min-w-0 flex-1"
        >
          <div className="relative shrink-0">
            <Bell className={`w-4 h-4 ${unackCount > 0 ? "text-amber-400" : "text-slate-400"}`} />
            {unackCount > 0 && (
              <span className="absolute -top-1.5 -right-1.5 min-w-[15px] h-3.5 px-1 rounded-full bg-red-600 text-white text-[9px] font-mono font-bold tabular-nums flex items-center justify-center">
                {unackCount > 99 ? "99+" : unackCount}
              </span>
            )}
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-slate-200 uppercase tracking-wider">
                Event Log
              </span>
              {latest && (
                <span
                  className={`text-[10px] font-mono font-semibold px-1.5 py-0.5 rounded border ${severityStyle(
                    latest.severity
                  )}`}
                >
                  {latest.severity}
                </span>
              )}
            </div>
            <p className="text-xs font-mono text-slate-400 truncate mt-0.5 tabular-nums">
              {latest
                ? `${new Date(latest.timestamp_ms).toLocaleTimeString()}  ${latest.message}`
                : "No events recorded."}
            </p>
          </div>
          {expanded ? (
            <ChevronUp className="w-4 h-4 text-slate-400 shrink-0" />
          ) : (
            <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
          )}
        </button>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={onToggleSound}
            title="Toggle Audio Alert"
            className={`flex items-center gap-1 px-2 py-1 rounded text-[11px] font-mono border ${
              soundEnabled
                ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/40"
                : "bg-[#0E1116] text-slate-400 border-[#262B35]"
            }`}
          >
            {soundEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
            <span className="hidden sm:inline">Audio</span>
          </button>

          <button
            type="button"
            onClick={onToggleBrowserNotif}
            title="Toggle Browser Notifications"
            className={`flex items-center gap-1 px-2 py-1 rounded text-[11px] font-mono border ${
              browserNotifEnabled
                ? "bg-sky-500/15 text-sky-300 border-sky-500/40"
                : "bg-[#0E1116] text-slate-400 border-[#262B35]"
            }`}
          >
            {browserNotifEnabled ? (
              <Bell className="w-3.5 h-3.5" />
            ) : (
              <BellOff className="w-3.5 h-3.5" />
            )}
            <span className="hidden sm:inline">Notify</span>
          </button>

          <button
            type="button"
            onClick={onAcknowledgeAll}
            disabled={unackCount === 0}
            className="flex items-center gap-1 px-2 py-1 rounded text-[11px] font-mono bg-[#0E1116] text-slate-200 border border-[#262B35] hover:border-slate-600 disabled:opacity-40"
          >
            <Check className="w-3.5 h-3.5" />
            <span>Ack</span>
          </button>

          <button
            type="button"
            onClick={handleExportCsv}
            disabled={alerts.length === 0}
            className="flex items-center gap-1 px-2 py-1 rounded text-[11px] font-mono bg-[#0E1116] text-slate-200 border border-[#262B35] hover:border-slate-600 disabled:opacity-40"
          >
            <Download className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">CSV</span>
          </button>

          <button
            type="button"
            onClick={onClearAll}
            disabled={alerts.length === 0}
            className="flex items-center gap-1 px-2 py-1 rounded text-[11px] font-mono bg-[#0E1116] text-slate-300 border border-[#262B35] hover:border-slate-600 disabled:opacity-40"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {expanded && (
        <div className="border-t border-[#262B35] max-h-56 overflow-y-auto divide-y divide-[#262B35]/60 bg-[#0E1116]">
          {alerts.length === 0 ? (
            <div className="p-4 text-center text-xs font-mono text-slate-500">
              No events logged.
            </div>
          ) : (
            alerts.map((a) => (
              <div
                key={a.id}
                className={`px-4 py-2 flex items-start justify-between gap-3 text-xs font-mono ${
                  a.acknowledged ? "opacity-60" : ""
                }`}
              >
                <div className="flex items-start gap-2 min-w-0">
                  {a.severity === "INFO" ? (
                    <Info className="w-3.5 h-3.5 text-sky-400 shrink-0 mt-0.5" />
                  ) : (
                    <ShieldAlert
                      className={`w-3.5 h-3.5 shrink-0 mt-0.5 ${
                        a.severity === "CRITICAL" ? "text-red-400" : "text-amber-400"
                      }`}
                    />
                  )}
                  <div className="min-w-0">
                    <span className="text-slate-200">{a.message}</span>
                  </div>
                </div>
                <span className="text-[11px] text-slate-500 shrink-0 tabular-nums">
                  {new Date(a.timestamp_ms).toLocaleTimeString()}
                </span>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}
