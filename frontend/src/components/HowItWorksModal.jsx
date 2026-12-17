import React from "react";
import { Globe, X } from "lucide-react";

export default function HowItWorksModal({ open, onClose }) {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
      <div className="bg-[#151921] border border-[#262B35] rounded-lg max-w-lg w-full p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-slate-100 font-semibold text-sm">
            <Globe className="w-4 h-4 text-emerald-400" />
            <span>Connection Architecture</span>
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
          <p>
            The BusGuard PCB (<code className="text-slate-100">STM32G431CBT6</code> +{" "}
            <code className="text-slate-100">INA229</code> +{" "}
            <code className="text-slate-100">LM5069MM-1</code>) has no onboard Wi-Fi. It
            communicates via isolated CAN-FD (<code className="text-slate-100">ISO1044BD</code>)
            and SWD RTT (<code className="text-slate-100">ST-LINK</code>).
          </p>

          <div className="bg-[#0E1116] border border-[#262B35] rounded p-3 space-y-2 font-mono text-[11px]">
            <div>
              <strong className="text-slate-100">1. DEMO:</strong> Client-side physics simulator in
              browser. No backend or hardware required.
            </div>
            <div>
              <strong className="text-slate-100">2. CLOUD_MQTT:</strong> Subscribes over WSS to a
              broker fed by a PC/Raspberry Pi gateway or CAN-to-Wi-Fi bridge.
            </div>
            <div>
              <strong className="text-slate-100">3. LOCAL_RTT / LOCAL_CAN:</strong> Direct local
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
