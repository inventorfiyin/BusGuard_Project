import React, { useState } from "react";
import { Cloud, X } from "lucide-react";

export default function MqttConfigModal({ open, config, onClose, onSave }) {
  const [wssUrl, setWssUrl] = useState(config.wssUrl || "");
  const [username, setUsername] = useState(config.username || "");
  const [password, setPassword] = useState(config.password || "");
  const [deviceId, setDeviceId] = useState(config.deviceId || "busguard-01");

  if (!open) return null;

  const handleSubmit = (e) => {
    e.preventDefault();
    onSave({
      wssUrl: wssUrl.trim(),
      username: username.trim(),
      password,
      deviceId: deviceId.trim() || "busguard-01",
    });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
      <div className="bg-[#151921] border border-[#262B35] rounded-lg max-w-md w-full p-5">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2 text-slate-100 text-sm font-semibold">
            <Cloud className="w-4 h-4 text-sky-400" />
            <span>MQTT Broker Settings</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-slate-200 p-1"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3 text-xs font-mono">
          <div>
            <label className="block text-slate-400 mb-1">WSS Broker URL</label>
            <input
              type="text"
              value={wssUrl}
              onChange={(e) => setWssUrl(e.target.value)}
              placeholder="wss://broker.example.com:8884/mqtt"
              className="w-full bg-[#0E1116] border border-[#262B35] rounded px-3 py-2 text-slate-100 focus:outline-none focus:border-sky-500"
              required
            />
          </div>

          <div>
            <label className="block text-slate-400 mb-1">Device ID</label>
            <input
              type="text"
              value={deviceId}
              onChange={(e) => setDeviceId(e.target.value)}
              placeholder="busguard-01"
              className="w-full bg-[#0E1116] border border-[#262B35] rounded px-3 py-2 text-slate-100 focus:outline-none focus:border-sky-500"
              required
            />
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-slate-400 mb-1">Username</label>
              <input
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="optional"
                className="w-full bg-[#0E1116] border border-[#262B35] rounded px-3 py-2 text-slate-100 focus:outline-none focus:border-sky-500"
              />
            </div>
            <div>
              <label className="block text-slate-400 mb-1">Password</label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="runtime only"
                className="w-full bg-[#0E1116] border border-[#262B35] rounded px-3 py-2 text-slate-100 focus:outline-none focus:border-sky-500"
              />
            </div>
          </div>

          <p className="text-[11px] text-slate-400 pt-1 leading-relaxed">
            Credentials are stored in memory for this session only. Topics:{" "}
            <span className="text-slate-200">busguard/{deviceId || "busguard-01"}/telemetry</span>.
            Read-only guest mode is active by default; unlocking remote write commands allows
            publishing to <span className="text-slate-200">/cmd</span>.
          </p>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-1.5 rounded bg-[#0E1116] border border-[#262B35] text-slate-300 hover:border-slate-600"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-3.5 py-1.5 rounded bg-sky-500 text-slate-950 font-semibold hover:bg-sky-400"
            >
              Connect
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
