import React, { useState } from "react";
import { CheckCircle2, Cpu, Loader2, Play, Radio, XCircle } from "lucide-react";

export default function WebSelfTestPanel({
  connected,
  streamHz,
  pingRttMs,
  telemetryRef,
  onPing,
  onSendCommand,
}) {
  const [running, setRunning] = useState(false);
  const [results, setResults] = useState([]);

  const wait = (ms) => new Promise((res) => setTimeout(res, ms));

  const runFullSelfTest = async () => {
    if (!connected || running) return;
    setRunning(true);
    const log = [];
    const pushResult = (name, ok, detail) => {
      log.push({ name, ok, detail });
      setResults([...log]);
    };

    try {
      const rtt = await onPing();
      pushResult(
        "Link Ping",
        rtt !== null && rtt < 1000,
        rtt !== null ? `RTT ${rtt} ms` : "Timeout waiting for PONG"
      );

      onSendCommand({ cmd: "SET_GATE", enabled: false });
      await wait(220);
      const afterOff = telemetryRef.current;
      const offOk = afterOff && afterOff.gate_enabled === false && afterOff.i_load_a === 0;
      onSendCommand({ cmd: "SET_GATE", enabled: true });
      await wait(220);
      const afterOn = telemetryRef.current;
      const onOk = afterOn && afterOn.gate_enabled === true && afterOn.i_load_a > 0;
      pushResult(
        "Gate Toggle (OFF -> ON)",
        Boolean(offOk && onOk),
        offOk && onOk ? "Load cut to 0.00 A and restored" : "Gate state mismatch"
      );

      onSendCommand({ cmd: "INJECT_FAULT", type: "OVERCURRENT" });
      await wait(300);
      const tripped = telemetryRef.current;
      const tripOk =
        tripped &&
        tripped.fault_state === "TRIPPED: OVERCURRENT" &&
        tripped.gate_enabled === false &&
        tripped.i_load_a === 0;
      pushResult(
        "Overcurrent Trip",
        Boolean(tripOk),
        tripOk ? "Latched TRIPPED: OVERCURRENT" : `State: ${tripped?.fault_state}`
      );

      onSendCommand({ cmd: "RESET_FAULT" });
      await wait(250);
      const recovered = telemetryRef.current;
      const recOk =
        recovered && recovered.fault_state === "NORMAL" && recovered.gate_enabled === true;
      pushResult(
        "Latch Reset",
        Boolean(recOk),
        recOk ? "Cleared latch, output nominal" : `State: ${recovered?.fault_state}`
      );
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="bg-[#151921] rounded-lg border border-[#262B35] p-3.5 sm:p-4">
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2">
          <Cpu className="w-4 h-4 text-slate-400" />
          <h2 className="text-xs sm:text-sm font-semibold text-slate-200 uppercase tracking-wider">
            Link Diagnostics &amp; Self-Test
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs font-mono tabular-nums">
          <span className="px-2 py-1 rounded bg-[#0E1116] border border-[#262B35] text-slate-300">
            Rate: <strong className="text-emerald-400">{streamHz} Hz</strong>
          </span>
          <span className="px-2 py-1 rounded bg-[#0E1116] border border-[#262B35] text-slate-300">
            RTT:{" "}
            <strong className="text-sky-400">
              {pingRttMs !== null ? `${pingRttMs} ms` : "—"}
            </strong>
          </span>
          <button
            type="button"
            disabled={!connected}
            onClick={onPing}
            className="px-2.5 py-1 rounded bg-[#0E1116] hover:border-slate-500 border border-[#262B35] text-slate-200 disabled:opacity-40"
          >
            <Radio className="w-3 h-3 inline mr-1" />
            Ping
          </button>
          <button
            type="button"
            disabled={!connected || running}
            onClick={runFullSelfTest}
            className="flex items-center gap-1.5 px-3 py-1 rounded bg-[#262B35] hover:bg-[#323846] text-slate-100 font-semibold disabled:opacity-40"
          >
            {running ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Play className="w-3.5 h-3.5" />
            )}
            {running ? "Running..." : "Run Self-Test"}
          </button>
        </div>
      </div>

      {results.length > 0 && (
        <div className="mt-3 pt-3 border-t border-[#262B35] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
          {results.map((r) => (
            <div
              key={r.name}
              className={`p-2 rounded border text-xs font-mono flex items-start gap-2 ${
                r.ok
                  ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-300"
                  : "bg-red-500/10 border-red-500/30 text-red-300"
              }`}
            >
              {r.ok ? (
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0 mt-0.5 text-emerald-400" />
              ) : (
                <XCircle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-red-400" />
              )}
              <div>
                <div className="font-semibold">{r.name}</div>
                <div className="text-[11px] opacity-80">{r.detail}</div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
