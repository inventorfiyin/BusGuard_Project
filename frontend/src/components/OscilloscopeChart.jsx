import React, { useEffect, useRef } from "react";
import { Activity, Download } from "lucide-react";

const WINDOW_MS = 10_000;

export default function OscilloscopeChart({
  samplesRef,
  thresholds,
  nominalVoltage,
  showExport = true,
}) {
  const canvasRef = useRef(null);
  const thresholdsRef = useRef(thresholds);
  const nominalRef = useRef(nominalVoltage);

  useEffect(() => {
    thresholdsRef.current = thresholds;
  }, [thresholds]);

  useEffect(() => {
    nominalRef.current = nominalVoltage;
  }, [nominalVoltage]);

  useEffect(() => {
    let animId;

    const render = () => {
      const canvas = canvasRef.current;
      if (canvas) {
        const dpr = window.devicePixelRatio || 1;
        const rect = canvas.getBoundingClientRect();
        const width = Math.max(260, Math.floor(rect.width));
        const height = Math.max(200, Math.floor(rect.height));

        if (canvas.width !== width * dpr || canvas.height !== height * dpr) {
          canvas.width = width * dpr;
          canvas.height = height * dpr;
        }

        const ctx = canvas.getContext("2d");
        ctx.save();
        ctx.scale(dpr, dpr);

        const compact = width < 480;
        const padL = compact ? 38 : 52;
        const padR = compact ? 40 : 52;
        const padT = 18;
        const padB = 26;
        const plotW = width - padL - padR;
        const plotH = height - padT - padB;

        // Background
        ctx.fillStyle = "#0E1116";
        ctx.fillRect(0, 0, width, height);

        const th = thresholdsRef.current || {
          ov_limit_v: 30,
          uv_limit_v: 18,
          oc_limit_a: 10,
        };
        const nomV = nominalRef.current || 24;

        // Dynamic Y scales
        const maxV = Math.max(th.ov_limit_v * 1.15, nomV * 1.35, 16);
        const minV = 0;
        const maxI = Math.max(th.oc_limit_a * 1.35, 12);
        const minI = 0;

        const mapV = (v) =>
          padT + plotH - ((Math.max(minV, Math.min(maxV, v)) - minV) / (maxV - minV)) * plotH;
        const mapI = (i) =>
          padT + plotH - ((Math.max(minI, Math.min(maxI, i)) - minI) / (maxI - minI)) * plotH;

        // Gridlines
        ctx.strokeStyle = "#1E2430";
        ctx.lineWidth = 1;
        const hDivs = 5;
        for (let i = 0; i <= hDivs; i++) {
          const y = padT + (plotH / hDivs) * i;
          ctx.beginPath();
          ctx.moveTo(padL, y);
          ctx.lineTo(padL + plotW, y);
          ctx.stroke();

          // Left Voltage Axis Labels
          const vVal = maxV - (i / hDivs) * (maxV - minV);
          ctx.fillStyle = "#10B981";
          ctx.font = "11px monospace";
          ctx.textAlign = "right";
          ctx.fillText(`${vVal.toFixed(0)}V`, padL - 8, y + 4);

          // Right Current Axis Labels
          const iVal = maxI - (i / hDivs) * (maxI - minI);
          ctx.fillStyle = "#F59E0B";
          ctx.textAlign = "left";
          ctx.fillText(`${iVal.toFixed(1)}A`, padL + plotW + 8, y + 4);
        }

        const vDivs = 10;
        for (let i = 0; i <= vDivs; i++) {
          const x = padL + (plotW / vDivs) * i;
          ctx.beginPath();
          ctx.moveTo(x, padT);
          ctx.lineTo(x, padT + plotH);
          ctx.stroke();

          if (i % 2 === 0) {
            ctx.fillStyle = "#64748B";
            ctx.font = "10px monospace";
            ctx.textAlign = "center";
            ctx.fillText(`-${10 - i}s`, x, padT + plotH + 16);
          }
        }

        // Dashed Limit Lines (OV, UV, OC)
        const drawThreshold = (yPos, color, label, alignRight = false) => {
          if (yPos < padT || yPos > padT + plotH) return;
          ctx.save();
          ctx.setLineDash([5, 5]);
          ctx.strokeStyle = color;
          ctx.lineWidth = 1.25;
          ctx.beginPath();
          ctx.moveTo(padL, yPos);
          ctx.lineTo(padL + plotW, yPos);
          ctx.stroke();
          ctx.restore();

          ctx.fillStyle = color;
          ctx.font = "bold 10px monospace";
          ctx.textAlign = alignRight ? "right" : "left";
          ctx.fillText(label, alignRight ? padL + plotW - 6 : padL + 6, yPos - 4);
        };

        drawThreshold(mapV(th.ov_limit_v), "#EF4444", `OV ${th.ov_limit_v}V`, false);
        drawThreshold(mapV(th.uv_limit_v), "#F59E0B", `UV ${th.uv_limit_v}V`, false);
        drawThreshold(mapI(th.oc_limit_a), "#F97316", `OC ${th.oc_limit_a}A`, true);

        // Plot Traces
        const samples = samplesRef.current || [];
        if (samples.length > 1) {
          const latestTs = samples[samples.length - 1].ts;
          const startTs = latestTs - WINDOW_MS;

          // Voltage Trace (#10B981)
          ctx.beginPath();
          ctx.strokeStyle = "#10B981";
          ctx.lineWidth = 2;
          let started = false;
          for (let i = 0; i < samples.length; i++) {
            const s = samples[i];
            if (s.ts < startTs) continue;
            const x = padL + ((s.ts - startTs) / WINDOW_MS) * plotW;
            const y = mapV(s.v);
            if (!started) {
              ctx.moveTo(x, y);
              started = true;
            } else {
              ctx.lineTo(x, y);
            }
          }
          ctx.stroke();

          // Current Trace (#F59E0B)
          ctx.beginPath();
          ctx.strokeStyle = "#F59E0B";
          ctx.lineWidth = 2;
          started = false;
          for (let i = 0; i < samples.length; i++) {
            const s = samples[i];
            if (s.ts < startTs) continue;
            const x = padL + ((s.ts - startTs) / WINDOW_MS) * plotW;
            const y = mapI(s.i);
            if (!started) {
              ctx.moveTo(x, y);
              started = true;
            } else {
              ctx.lineTo(x, y);
            }
          }
          ctx.stroke();
        }

        // Plot Border
        ctx.strokeStyle = "#334155";
        ctx.lineWidth = 1;
        ctx.strokeRect(padL, padT, plotW, plotH);

        ctx.restore();
      }
      animId = requestAnimationFrame(render);
    };

    animId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(animId);
  }, [samplesRef]);

  const handleExportSnapshot = () => {
    const samples = samplesRef.current || [];
    const header = "timestamp_ms,v_bus_v,i_load_a";
    const rows = samples.map((s) => `${s.ts},${s.v},${s.i}`);
    const blob = new Blob([`${header}\n${rows.join("\n")}`], {
      type: "text/csv;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `busguard_waveform_${new Date().toISOString().replace(/[:.]/g, "-")}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="bg-[#151921] rounded-lg border border-[#262B35] p-3.5 sm:p-4 flex flex-col">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <div className="flex items-center gap-2">
          <Activity className="w-4 h-4 text-emerald-400" />
          <h2 className="text-xs sm:text-sm font-semibold text-slate-200 uppercase tracking-wider">
            Waveform Scope (10 s)
          </h2>
        </div>
        <div className="flex items-center gap-3 text-xs font-mono">
          <span className="flex items-center gap-1.5 text-emerald-400">
            <span className="w-3 h-0.5 bg-emerald-400 inline-block"></span>
            VBUS (V)
          </span>
          <span className="flex items-center gap-1.5 text-amber-400">
            <span className="w-3 h-0.5 bg-amber-400 inline-block"></span>
            ILOAD (A)
          </span>
          {showExport && (
            <button
              type="button"
              onClick={handleExportSnapshot}
              className="flex items-center gap-1 px-2 py-0.5 rounded bg-[#0E1116] border border-[#262B35] text-slate-300 hover:border-slate-500 text-[11px]"
            >
              <Download className="w-3 h-3" />
              <span>Snapshot CSV</span>
            </button>
          )}
        </div>
      </div>

      <div className="relative w-full h-[220px] sm:h-[300px] lg:h-[340px] rounded overflow-hidden border border-[#262B35] touch-pan-y">
        <canvas ref={canvasRef} className="w-full h-full block" />
      </div>
    </div>
  );
}
