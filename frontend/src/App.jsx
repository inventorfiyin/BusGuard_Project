import React, { useCallback, useEffect, useRef, useState } from "react";
import TopControlBar from "./components/TopControlBar";
import KpiCards from "./components/KpiCards";
import OscilloscopeChart from "./components/OscilloscopeChart";
import ProtectionPanel from "./components/ProtectionPanel";
import CanInspector from "./components/CanInspector";
import WebSelfTestPanel from "./components/WebSelfTestPanel";
import SimpleDashboard from "./components/SimpleDashboard";
import AlertsCenter from "./components/AlertsCenter";
import MqttConfigModal from "./components/MqttConfigModal";
import HowItWorksModal from "./components/HowItWorksModal";
import { DemoBusGuardSimulator } from "./utils/demoSimulator";
import { AlertEngine, playCriticalChime, sendBrowserNotification } from "./utils/alertEngine";

const LOCAL_WS_URL = import.meta.env.VITE_LOCAL_WS_URL || "ws://localhost:8001/ws/telemetry";
const LOCAL_API_URL = import.meta.env.VITE_LOCAL_API_URL || "http://localhost:8001";

export default function App() {
  const [transportMode, setTransportMode] = useState("DEMO");
  const [viewMode, setViewMode] = useState("SIMPLE");
  const [connected, setConnected] = useState(true);
  const [telemetry, setTelemetry] = useState(null);
  const [canFrames, setCanFrames] = useState([]);
  const [canPaused, setCanPaused] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [recordedCount, setRecordedCount] = useState(0);
  const [pingRttMs, setPingRttMs] = useState(null);
  const [streamHz, setStreamHz] = useState(0);

  const [alerts, setAlerts] = useState([]);
  const [soundEnabled, setSoundEnabled] = useState(false);
  const [browserNotifEnabled, setBrowserNotifEnabled] = useState(false);
  const [controlsLocked, setControlsLocked] = useState(true);

  const [mqttModalOpen, setMqttModalOpen] = useState(false);
  const [howItWorksOpen, setHowItWorksOpen] = useState(false);
  const [mqttConfig, setMqttConfig] = useState({
    wssUrl: import.meta.env.VITE_MQTT_WSS_URL || "",
    username: import.meta.env.VITE_MQTT_USERNAME || "",
    password: "",
    deviceId: import.meta.env.VITE_DEVICE_ID || "busguard-01",
  });
  const [mqttError, setMqttError] = useState(null);

  const demoSimRef = useRef(new DemoBusGuardSimulator());
  const alertEngineRef = useRef(new AlertEngine());
  const wsRef = useRef(null);
  const mqttClientRef = useRef(null);
  const telemetryRef = useRef(null);
  const samplesRef = useRef([]);
  const csvRowsRef = useRef([]);
  const isRecordingRef = useRef(false);
  const canPausedRef = useRef(false);
  const pongResolverRef = useRef(null);
  const frameCountRef = useRef(0);
  const lastFrameTsRef = useRef(Date.now());
  const soundRef = useRef(soundEnabled);
  const notifRef = useRef(browserNotifEnabled);

  useEffect(() => {
    isRecordingRef.current = isRecording;
  }, [isRecording]);

  useEffect(() => {
    canPausedRef.current = canPaused;
  }, [canPaused]);

  useEffect(() => {
    soundRef.current = soundEnabled;
  }, [soundEnabled]);

  useEffect(() => {
    notifRef.current = browserNotifEnabled;
  }, [browserNotifEnabled]);

  useEffect(() => {
    const hzTimer = setInterval(() => {
      setStreamHz(frameCountRef.current);
      frameCountRef.current = 0;
    }, 1000);
    return () => clearInterval(hzTimer);
  }, []);

  const pushNewAlerts = useCallback((newAlerts) => {
    if (!newAlerts || newAlerts.length === 0) return;
    setAlerts((prev) => [...newAlerts.reverse(), ...prev].slice(0, 150));
    const hasCritical = newAlerts.some((a) => a.severity === "CRITICAL");
    if (hasCritical && soundRef.current) {
      playCriticalChime();
    }
    if (notifRef.current) {
      newAlerts.forEach((a) => {
        if (a.severity === "CRITICAL" || a.severity === "WARNING") {
          sendBrowserNotification(`BusGuard ${a.severity}`, a.message);
        }
      });
    }
  }, []);

  const ingestFrame = useCallback(
    (msg) => {
      lastFrameTsRef.current = Date.now();
      frameCountRef.current += 1;
      telemetryRef.current = msg;
      setTelemetry(msg);

      const generated = alertEngineRef.current.evaluate(msg);
      pushNewAlerts(generated);

      const now = msg.timestamp_ms || Date.now();
      samplesRef.current.push({ ts: now, v: msg.v_bus_v, i: msg.i_load_a });
      const cutoff = now - 12_000;
      while (samplesRef.current.length > 0 && samplesRef.current[0].ts < cutoff) {
        samplesRef.current.shift();
      }

      if (isRecordingRef.current) {
        csvRowsRef.current.push([
          msg.timestamp_ms,
          msg.mode,
          msg.v_bus_v,
          msg.i_load_a,
          msg.power_w,
          msg.energy_wh,
          msg.temp_c,
          msg.gate_enabled,
          msg.pwrgd,
          msg.fault_state,
        ]);
        setRecordedCount(csvRowsRef.current.length);
      }

      if (!canPausedRef.current && msg.can_frame) {
        setCanFrames((prev) => [
          {
            timestamp_ms: msg.timestamp_ms,
            id: msg.can_frame.id,
            dlc: msg.can_frame.dlc,
            data_hex: msg.can_frame.data_hex,
          },
          ...prev.slice(0, 99),
        ]);
      }
    },
    [pushNewAlerts]
  );

  // Offline watchdog for live modes (> 2s without telemetry)
  useEffect(() => {
    if (transportMode === "DEMO") return undefined;
    const watchdog = setInterval(() => {
      if (Date.now() - lastFrameTsRef.current > 2000) {
        const offAlert = alertEngineRef.current.markOffline();
        if (offAlert) pushNewAlerts([offAlert]);
      }
    }, 1000);
    return () => clearInterval(watchdog);
  }, [transportMode, pushNewAlerts]);

  // Transport lifecycle: DEMO / CLOUD_MQTT / LOCAL_RTT / LOCAL_CAN
  useEffect(() => {
    alertEngineRef.current.resetState();
    setMqttError(null);

    if (transportMode === "DEMO") {
      setConnected(true);
      const timer = setInterval(() => {
        ingestFrame(demoSimRef.current.step());
      }, 40);
      return () => clearInterval(timer);
    }

    if (transportMode === "CLOUD_MQTT") {
      if (!mqttConfig.wssUrl) {
        setConnected(false);
        setMqttError("No MQTT WSS broker configured. Click 'MQTT' to enter broker details.");
        return undefined;
      }

      setConnected(false);
      let cancelled = false;
      const devId = mqttConfig.deviceId || "busguard-01";

      import("mqtt")
        .then((mod) => {
          if (cancelled) return;
          const mqttLib = mod.default || mod;
          const client = mqttLib.connect(mqttConfig.wssUrl, {
            username: mqttConfig.username || undefined,
            password: mqttConfig.password || undefined,
            reconnectPeriod: 3000,
            connectTimeout: 8000,
          });
          mqttClientRef.current = client;

          client.on("connect", () => {
            setConnected(true);
            setMqttError(null);
            client.subscribe([
              `busguard/${devId}/telemetry`,
              `busguard/${devId}/alerts`,
              `busguard/${devId}/status`,
            ]);
          });

          client.on("error", (err) => {
            setConnected(false);
            setMqttError(err?.message || "MQTT connection failed");
          });

          client.on("close", () => {
            setConnected(false);
          });

          client.on("message", (topic, payloadBuf) => {
            const text = payloadBuf.toString();
            if (topic.endsWith("/status")) {
              if (text.trim().toLowerCase() === "offline") {
                const off = alertEngineRef.current.markOffline("Gateway LWT reported device offline.");
                if (off) pushNewAlerts([off]);
              }
              return;
            }
            try {
              const parsed = JSON.parse(text);
              if (topic.endsWith("/alerts")) {
                pushNewAlerts([
                  {
                    id: `${Date.now()}-MQTT`,
                    timestamp_ms: parsed.timestamp_ms || Date.now(),
                    code: parsed.code || "REMOTE_ALERT",
                    severity: parsed.severity || "WARNING",
                    message: parsed.message || text,
                    acknowledged: false,
                  },
                ]);
              } else {
                ingestFrame({
                  ...parsed,
                  mode: "CLOUD_MQTT",
                  hardware_connected: true,
                  hardware_transport: `CLOUD_MQTT (${devId})`,
                });
              }
            } catch {
              // Ignore malformed JSON
            }
          });
        })
        .catch((err) => {
          if (!cancelled) {
            setConnected(false);
            setMqttError(err?.message || "Failed to load MQTT client");
          }
        });

      return () => {
        cancelled = true;
        if (mqttClientRef.current) {
          mqttClientRef.current.end(true);
          mqttClientRef.current = null;
        }
      };
    }

    // LOCAL_RTT or LOCAL_CAN via local FastAPI WebSocket
    let reconnectTimer;
    let unmounted = false;
    const backendTransport = transportMode === "LOCAL_RTT" ? "STLINK_RTT" : "CAN";

    fetch(`${LOCAL_API_URL}/api/mode`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mode: "HARDWARE", transport: backendTransport }),
    }).catch(() => {});

    const connectWs = () => {
      if (unmounted) return;
      const ws = new WebSocket(LOCAL_WS_URL);
      wsRef.current = ws;

      ws.onopen = () => {
        if (!unmounted) setConnected(true);
      };
      ws.onclose = () => {
        if (!unmounted) {
          setConnected(false);
          setStreamHz(0);
          reconnectTimer = setTimeout(connectWs, 2000);
        }
      };
      ws.onerror = () => ws.close();
      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data);
          if (msg.type === "PONG" && pongResolverRef.current) {
            const resolver = pongResolverRef.current;
            pongResolverRef.current = null;
            resolver(msg.client_ts);
            return;
          }
          ingestFrame(msg);
        } catch {
          // Ignore
        }
      };
    };

    connectWs();
    return () => {
      unmounted = true;
      clearTimeout(reconnectTimer);
      if (wsRef.current) wsRef.current.close();
    };
  }, [transportMode, mqttConfig, ingestFrame, pushNewAlerts]);

  const sendCommand = useCallback(
    (payload) => {
      if (transportMode === "CLOUD_MQTT" && controlsLocked) {
        return;
      }
      if (transportMode === "DEMO") {
        const sim = demoSimRef.current;
        if (payload.cmd === "SET_GATE") sim.setGate(Boolean(payload.enabled));
        else if (payload.cmd === "RESET_FAULT") sim.resetFault();
        else if (payload.cmd === "UPDATE_THRESHOLDS") sim.updateThresholds(payload);
        else if (payload.cmd === "SET_NOMINAL_VOLTAGE") sim.setNominalVoltage(payload.volts);
        else if (payload.cmd === "INJECT_FAULT") sim.injectEvent(payload.type);
        return;
      }
      if (transportMode === "CLOUD_MQTT") {
        if (mqttClientRef.current && mqttClientRef.current.connected) {
          const devId = mqttConfig.deviceId || "busguard-01";
          mqttClientRef.current.publish(`busguard/${devId}/cmd`, JSON.stringify(payload));
        }
        return;
      }
      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify(payload));
      }
    },
    [transportMode, controlsLocked, mqttConfig.deviceId]
  );

  const handlePing = useCallback(() => {
    if (transportMode === "DEMO") {
      setPingRttMs(1);
      return Promise.resolve(1);
    }
    return new Promise((resolve) => {
      if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) {
        resolve(null);
        return;
      }
      const clientTs = performance.now();
      const timeout = setTimeout(() => {
        pongResolverRef.current = null;
        resolve(null);
      }, 1500);
      pongResolverRef.current = (echoTs) => {
        clearTimeout(timeout);
        const rtt = Math.max(1, Math.round(performance.now() - (echoTs ?? clientTs)));
        setPingRttMs(rtt);
        resolve(rtt);
      };
      wsRef.current.send(JSON.stringify({ cmd: "PING", client_ts: clientTs }));
    });
  }, [transportMode]);

  const handleToggleBrowserNotif = async () => {
    if (!browserNotifEnabled && typeof Notification !== "undefined") {
      const perm = await Notification.requestPermission();
      setBrowserNotifEnabled(perm === "granted");
    } else {
      setBrowserNotifEnabled(false);
    }
  };

  const handleToggleControlsLock = () => {
    if (!controlsLocked) {
      setControlsLocked(true);
      return;
    }
    const ok = window.confirm(
      "Enable remote write commands (Gate ON/OFF, Latch Reset, Thresholds) over Cloud MQTT?"
    );
    if (ok) {
      setControlsLocked(false);
    }
  };

  const handleToggleRecording = () => {
    if (!isRecording) {
      csvRowsRef.current = [];
      setRecordedCount(0);
      setIsRecording(true);
    } else {
      setIsRecording(false);
      const header = "timestamp_ms,mode,v_bus_v,i_load_a,power_w,energy_wh,temp_c,gate_enabled,pwrgd,fault_state";
      const body = csvRowsRef.current.map((r) => r.join(",")).join("\n");
      const blob = new Blob([`${header}\n${body}`], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `busguard_telemetry_${new Date().toISOString().replace(/[:.]/g, "-")}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    }
  };

  const nominalVoltage = telemetry?.nominal_voltage_v || 24;
  const activeError =
    transportMode === "CLOUD_MQTT"
      ? mqttError
      : transportMode === "LOCAL_RTT" || transportMode === "LOCAL_CAN"
      ? !connected
        ? `Local backend not reachable at ${LOCAL_WS_URL}`
        : telemetry?.hardware_error
      : null;

  const alertsCenterNode = (
    <AlertsCenter
      alerts={alerts}
      soundEnabled={soundEnabled}
      browserNotifEnabled={browserNotifEnabled}
      onToggleSound={() => setSoundEnabled((s) => !s)}
      onToggleBrowserNotif={handleToggleBrowserNotif}
      onAcknowledgeAll={() =>
        setAlerts((prev) => prev.map((a) => ({ ...a, acknowledged: true })))
      }
      onClearAll={() => setAlerts([])}
    />
  );

  return (
    <div className="min-h-screen bg-[#0E1116] text-slate-100 flex flex-col">
      <TopControlBar
        connected={connected}
        viewMode={viewMode}
        onChangeViewMode={setViewMode}
        transportMode={transportMode}
        onSelectTransport={(t) => {
          setTransportMode(t);
          if (t === "CLOUD_MQTT" && !mqttConfig.wssUrl) {
            setMqttModalOpen(true);
          }
        }}
        nominalVoltage={nominalVoltage}
        onSelectNominal={(volts) => sendCommand({ cmd: "SET_NOMINAL_VOLTAGE", volts })}
        isRecording={isRecording}
        recordedCount={recordedCount}
        onToggleRecording={handleToggleRecording}
        hardwareTransport={telemetry?.hardware_transport}
        hardwareError={activeError}
        controlsLocked={controlsLocked}
        onToggleControlsLock={handleToggleControlsLock}
        onOpenMqttModal={() => setMqttModalOpen(true)}
        onOpenHowItWorks={() => setHowItWorksOpen(true)}
      />

      <main className="max-w-[1600px] w-full mx-auto px-3 sm:px-6 py-4 sm:py-5 space-y-4 sm:space-y-5 flex-1">
        {viewMode === "SIMPLE" ? (
          <SimpleDashboard
            telemetry={telemetry}
            samplesRef={samplesRef}
            alertsSlot={alertsCenterNode}
          />
        ) : (
          <>
            {alertsCenterNode}

            <KpiCards telemetry={telemetry} />

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              <div className="lg:col-span-8">
                <OscilloscopeChart
                  samplesRef={samplesRef}
                  thresholds={telemetry?.thresholds}
                  nominalVoltage={nominalVoltage}
                />
              </div>
              <div className="lg:col-span-4">
                <ProtectionPanel
                  telemetry={telemetry}
                  transportMode={transportMode}
                  controlsLocked={transportMode === "CLOUD_MQTT" && controlsLocked}
                  onSetGate={(enabled) => sendCommand({ cmd: "SET_GATE", enabled })}
                  onResetFault={() => sendCommand({ cmd: "RESET_FAULT" })}
                  onUpdateThresholds={(th) =>
                    sendCommand({ cmd: "UPDATE_THRESHOLDS", ...th })
                  }
                  onInjectFault={(type) => sendCommand({ cmd: "INJECT_FAULT", type })}
                />
              </div>
            </div>

            <WebSelfTestPanel
              connected={connected}
              streamHz={streamHz}
              pingRttMs={pingRttMs}
              telemetryRef={telemetryRef}
              onPing={handlePing}
              onSendCommand={sendCommand}
            />

            <CanInspector
              frames={canFrames}
              paused={canPaused}
              onTogglePause={() => setCanPaused((p) => !p)}
              onClear={() => setCanFrames([])}
            />
          </>
        )}
      </main>

      <MqttConfigModal
        open={mqttModalOpen}
        config={mqttConfig}
        onClose={() => setMqttModalOpen(false)}
        onSave={(cfg) => {
          setMqttConfig(cfg);
          setTransportMode("CLOUD_MQTT");
        }}
      />

      <HowItWorksModal
        open={howItWorksOpen}
        onClose={() => setHowItWorksOpen(false)}
      />
    </div>
  );
}
