import React, { useState } from "react";
import { ChevronDown, ChevronUp, Pause, Play, Terminal, Trash2 } from "lucide-react";
import { decodeCanPayload } from "../utils/canDecoder";

export default function CanInspector({
  frames,
  paused,
  onTogglePause,
  onClear,
}) {
  const [collapsed, setCollapsed] = useState(false);
  const [idFilter, setIdFilter] = useState("");

  const filtered = frames.filter((f) =>
    idFilter.trim() === ""
      ? true
      : f.id.toLowerCase().includes(idFilter.trim().toLowerCase())
  );

  return (
    <div className="bg-[#151921] rounded-lg border border-[#262B35] overflow-hidden">
      <div className="px-3.5 sm:px-4 py-2.5 flex flex-wrap items-center justify-between gap-2.5 border-b border-[#262B35]">
        <button
          type="button"
          onClick={() => setCollapsed(!collapsed)}
          className="flex items-center gap-2 text-xs sm:text-sm font-semibold text-slate-200 uppercase tracking-wider hover:text-slate-100"
        >
          <Terminal className="w-4 h-4 text-slate-400" />
          <span>CAN-FD Frame Inspector (ISO1044BD)</span>
          <span className="text-xs font-mono text-slate-400 lowercase tabular-nums">
            ({filtered.length})
          </span>
          {collapsed ? (
            <ChevronDown className="w-4 h-4 text-slate-400" />
          ) : (
            <ChevronUp className="w-4 h-4 text-slate-400" />
          )}
        </button>

        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
          <input
            type="text"
            value={idFilter}
            onChange={(e) => setIdFilter(e.target.value)}
            placeholder="Filter ID (e.g. 0x120)"
            className="flex-1 sm:flex-initial min-w-[150px] bg-[#0E1116] border border-[#262B35] rounded px-2.5 py-1 text-xs font-mono text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-slate-500"
          />
          <button
            type="button"
            onClick={onTogglePause}
            className={`flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-mono font-semibold border ${
              paused
                ? "bg-amber-500/15 text-amber-300 border-amber-500/40"
                : "bg-[#0E1116] text-slate-200 border-[#262B35] hover:border-slate-500"
            }`}
          >
            {paused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
            {paused ? "Resume" : "Pause"}
          </button>
          <button
            type="button"
            onClick={onClear}
            className="flex items-center gap-1 px-2.5 py-1 rounded text-xs font-mono bg-[#0E1116] text-slate-300 border border-[#262B35] hover:border-slate-500"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Clear
          </button>
        </div>
      </div>

      {!collapsed && (
        <div className="max-h-60 overflow-y-auto overflow-x-auto">
          <table className="w-full min-w-[680px] text-left border-collapse text-xs font-mono tabular-nums">
            <thead className="bg-[#0E1116] text-slate-400 sticky top-0 border-b border-[#262B35]">
              <tr>
                <th className="py-2 px-4">Timestamp</th>
                <th className="py-2 px-3">CAN ID</th>
                <th className="py-2 px-3">DLC</th>
                <th className="py-2 px-4">Raw Hex Bytes</th>
                <th className="py-2 px-4">Decoded Payload</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan="5" className="py-6 text-center text-slate-500">
                    Waiting for CAN-FD frames on 0x120...
                  </td>
                </tr>
              ) : (
                filtered.map((f, idx) => (
                  <tr
                    key={`${f.timestamp_ms}-${idx}`}
                    className="hover:bg-slate-800/40 transition-colors"
                  >
                    <td className="py-1.5 px-4 text-slate-400 whitespace-nowrap">
                      {new Date(f.timestamp_ms).toLocaleTimeString("en-US", {
                        hour12: false,
                        hour: "2-digit",
                        minute: "2-digit",
                        second: "2-digit",
                        fractionalSecondDigits: 2,
                      })}
                    </td>
                    <td className="py-1.5 px-3 text-emerald-400 font-semibold">
                      {f.id}
                    </td>
                    <td className="py-1.5 px-3 text-slate-300">{f.dlc}</td>
                    <td className="py-1.5 px-4 text-sky-300 whitespace-nowrap">
                      {f.data_hex}
                    </td>
                    <td className="py-1.5 px-4 text-slate-300 whitespace-nowrap">
                      {decodeCanPayload(f.id, f.data_hex)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
