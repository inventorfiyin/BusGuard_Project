export function playCriticalChime() {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(880, ctx.currentTime);
    osc.frequency.setValueAtTime(660, ctx.currentTime + 0.12);
    gain.gain.setValueAtTime(0.1, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.25);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.26);
  } catch {
    // Autoplay blocked
  }
}

export function sendBrowserNotification(title, body) {
  if (typeof Notification === "undefined") return;
  if (Notification.permission === "granted") {
    try {
      new Notification(title, { body });
    } catch {
      // Unsupported webview
    }
  }
}

export class AlertEngine {
  constructor() {
    this.resetState();
  }

  resetState() {
    this.prevFault = "NORMAL";
    this.prevGate = true;
    this.prevPwrgd = true;
    this.hadLoadSinceMs = null;
    this.lowLoadSinceMs = null;
    this.cutoffFired = false;
    this.ocWarnFired = false;
    this.thermalWarnFired = false;
    this.thermalTripFired = false;
    this.offlineFired = false;
  }

  evaluate(frame) {
    if (!frame) return [];
    const now = frame.timestamp_ms || Date.now();
    const th = frame.thresholds || { ov_limit_v: 36, uv_limit_v: 9, oc_limit_a: 10 };
    const alerts = [];

    const push = (code, severity, message) => {
      alerts.push({
        id: `${now}-${code}-${Math.random().toString(36).slice(2, 6)}`,
        timestamp_ms: now,
        code,
        severity,
        message,
        acknowledged: false,
      });
    };

    if (this.offlineFired) {
      this.offlineFired = false;
      push("DEV_ONLINE", "INFO", "Telemetry stream active.");
    }

    const fState = frame.fault_state || "NORMAL";
    if (fState !== this.prevFault) {
      if (fState.includes("OVERVOLTAGE")) {
        push(
          "OV_TRIP",
          "CRITICAL",
          `OV_TRIP: VBUS ${frame.v_bus_v.toFixed(2)} V (limit ${th.ov_limit_v.toFixed(1)} V) — gate latched OFF`
        );
      } else if (fState.includes("UNDERVOLTAGE")) {
        push(
          "UV_TRIP",
          "CRITICAL",
          `UV_TRIP: VBUS ${frame.v_bus_v.toFixed(2)} V (limit ${th.uv_limit_v.toFixed(1)} V) — gate latched OFF`
        );
      } else if (fState.includes("OVERCURRENT")) {
        push(
          "OC_TRIP",
          "CRITICAL",
          `OC_TRIP: ILOAD ${frame.i_load_a.toFixed(2)} A (limit ${th.oc_limit_a.toFixed(1)} A) — gate latched OFF`
        );
      } else if (fState.includes("OVERTEMP")) {
        push(
          "THERMAL_TRIP",
          "CRITICAL",
          `THERMAL_TRIP: TEMP ${frame.temp_c.toFixed(1)} C (limit 85.0 C) — gate latched OFF`
        );
      } else if (fState === "NORMAL" && this.prevFault.startsWith("TRIPPED")) {
        push("FAULT_RESET", "INFO", "FAULT_RESET: latch cleared — output enabled");
        this.cutoffFired = false;
        this.thermalTripFired = false;
      }
      this.prevFault = fState;
    }

    if (frame.gate_enabled !== this.prevGate) {
      if (!frame.gate_enabled && fState === "NORMAL") {
        push("GATE_OFF_MANUAL", "INFO", "GATE_OFF_MANUAL: output disabled manually");
        this.cutoffFired = false;
      } else if (frame.gate_enabled && this.prevFault === "NORMAL") {
        push("GATE_ON", "INFO", "GATE_ON: output enabled");
      }
      this.prevGate = frame.gate_enabled;
    }

    if (frame.gate_enabled && !frame.pwrgd && this.prevPwrgd && fState === "NORMAL") {
      push("HW_LATCH_TRIP", "CRITICAL", "HW_LATCH_TRIP: HS_PG low while gate ON — LM5069 latched OFF");
    }
    this.prevPwrgd = frame.pwrgd;

    if (frame.gate_enabled && frame.i_load_a >= 0.8 * th.oc_limit_a && frame.i_load_a < th.oc_limit_a) {
      if (!this.ocWarnFired) {
        this.ocWarnFired = true;
        push(
          "OC_WARN",
          "WARNING",
          `OC_WARN: ILOAD ${frame.i_load_a.toFixed(2)} A (>= 80% of ${th.oc_limit_a.toFixed(1)} A limit)`
        );
      }
    } else if (frame.i_load_a < 0.72 * th.oc_limit_a) {
      this.ocWarnFired = false;
    }

    if (frame.gate_enabled && fState === "NORMAL") {
      if (frame.i_load_a >= 0.5) {
        this.hadLoadSinceMs = now;
        this.lowLoadSinceMs = null;
        this.cutoffFired = false;
      } else if (frame.i_load_a < 0.1 && this.hadLoadSinceMs !== null) {
        if (this.lowLoadSinceMs === null) {
          this.lowLoadSinceMs = now;
        } else if (now - this.lowLoadSinceMs > 1000 && !this.cutoffFired) {
          this.cutoffFired = true;
          push(
            "LOAD_OPEN",
            "WARNING",
            `LOAD_OPEN: ILOAD ${frame.i_load_a.toFixed(2)} A while gate ON (> 1.0 s)`
          );
        }
      }
    } else {
      this.lowLoadSinceMs = null;
    }

    if (frame.temp_c >= 85 && !this.thermalTripFired) {
      this.thermalTripFired = true;
      push(
        "THERMAL_TRIP",
        "CRITICAL",
        `THERMAL_TRIP: TEMP ${frame.temp_c.toFixed(1)} C (limit 85.0 C)`
      );
    } else if (frame.temp_c >= 60 && frame.temp_c < 85 && !this.thermalWarnFired) {
      this.thermalWarnFired = true;
      push(
        "THERMAL_WARN",
        "WARNING",
        `THERMAL_WARN: TEMP ${frame.temp_c.toFixed(1)} C (warn 60.0 C)`
      );
    } else if (frame.temp_c < 55) {
      this.thermalWarnFired = false;
      this.thermalTripFired = false;
    }

    return alerts;
  }

  markOffline(reason = "DEVICE_OFFLINE: no telemetry for > 2.0 s") {
    if (this.offlineFired) return null;
    this.offlineFired = true;
    return {
      id: `${Date.now()}-OFFLINE`,
      timestamp_ms: Date.now(),
      code: "DEVICE_OFFLINE",
      severity: "CRITICAL",
      message: reason,
      acknowledged: false,
    };
  }
}
