const NOMINAL_DEFAULTS = {
  12: { ov: 15.0, uv: 7.5, oc: 10.0, loadA: 4.2 },
  24: { ov: 36.0, uv: 9.0, oc: 10.0, loadA: 4.6 },
  48: { ov: 58.0, uv: 36.0, oc: 10.0, loadA: 3.8 },
};

export class DemoBusGuardSimulator {
  constructor() {
    this.nominalV = 24.0;
    this.thresholds = { ov_limit_v: 36.0, uv_limit_v: 9.0, oc_limit_a: 10.0 };
    this.baseLoadA = 4.6;
    this.vBusV = 24.0;
    this.iLoadA = 4.6;
    this.energyWh = 0.0;
    this.tempC = 29.0;
    this.ambientTempC = 25.0;

    this.gateEnabled = true;
    this.pwrgd = true;
    this.faultState = "NORMAL";

    this._injectedEvent = null;
    this._eventTicksRemaining = 0;
    this._stressTicksRemaining = 0;
    this._applianceCutoffActive = false;
    this._lastStepMs = performance.now();
    this._phase = 0;
  }

  setNominalVoltage(volts) {
    const vInt = Math.round(volts);
    const cfg = NOMINAL_DEFAULTS[vInt];
    if (!cfg) return;
    this.nominalV = vInt;
    this.thresholds = {
      ov_limit_v: cfg.ov,
      uv_limit_v: cfg.uv,
      oc_limit_a: cfg.oc,
    };
    this.baseLoadA = cfg.loadA;
    this.vBusV = vInt;
    this._injectedEvent = null;
    this._eventTicksRemaining = 0;
    this._applianceCutoffActive = false;
  }

  setGate(enabled) {
    if (enabled && this.faultState !== "NORMAL") return;
    this.gateEnabled = enabled;
    this.pwrgd = enabled && this.faultState === "NORMAL";
    if (!enabled) {
      this.iLoadA = 0.0;
    } else {
      this._applianceCutoffActive = false;
    }
  }

  resetFault() {
    this.faultState = "NORMAL";
    this._injectedEvent = null;
    this._eventTicksRemaining = 0;
    this._stressTicksRemaining = 0;
    this._applianceCutoffActive = false;
    this.vBusV = this.nominalV;
    if (this.tempC >= 80) this.tempC = 42.0;
    this.gateEnabled = true;
    this.pwrgd = true;
  }

  updateThresholds(th) {
    this.thresholds = {
      ov_limit_v: Number((th.ov_limit_v ?? this.thresholds.ov_limit_v).toFixed(2)),
      uv_limit_v: Number((th.uv_limit_v ?? this.thresholds.uv_limit_v).toFixed(2)),
      oc_limit_a: Number((th.oc_limit_a ?? this.thresholds.oc_limit_a).toFixed(2)),
    };
  }

  injectEvent(type) {
    if (["OVERCURRENT", "UNDERVOLTAGE", "OVERVOLTAGE"].includes(type)) {
      this._injectedEvent = type;
      this._eventTicksRemaining = 4;
    } else if (type === "INRUSH") {
      this._injectedEvent = "INRUSH";
      this._eventTicksRemaining = 10;
    } else if (type === "THERMAL_STRESS") {
      this._stressTicksRemaining = 150;
    } else if (type === "THERMAL_TRIP") {
      this._injectedEvent = "THERMAL_TRIP";
      this._eventTicksRemaining = 4;
    } else if (type === "HW_LATCH_TRIP") {
      this.pwrgd = false;
      this.faultState = "TRIPPED: HW_LATCH";
      this.gateEnabled = false;
      this.iLoadA = 0.0;
    } else if (type === "APPLIANCE_CUTOFF") {
      this._applianceCutoffActive = true;
    } else if (type === "RESTORE_APPLIANCE") {
      this._applianceCutoffActive = false;
    }
  }

  _packCanHex(vBus, iLoad, powerW, tempC) {
    const bytes = new Uint8Array(16);
    const view = new DataView(bytes.buffer);
    const vMv = Math.max(0, Math.min(65535, Math.round(vBus * 1000)));
    const iMa = Math.round(iLoad * 1000);
    const pMw = Math.max(0, Math.round(powerW * 1000));
    const tX10 = Math.max(-32768, Math.min(32767, Math.round(tempC * 10)));

    let faultCode = 0;
    if (this.faultState.includes("OVERCURRENT")) faultCode = 1;
    else if (this.faultState.includes("OVERVOLTAGE")) faultCode = 2;
    else if (this.faultState.includes("UNDERVOLTAGE")) faultCode = 3;

    const status =
      (this.gateEnabled ? 1 : 0) |
      ((this.pwrgd ? 1 : 0) << 1) |
      ((faultCode & 0x0f) << 4);

    view.setUint16(0, vMv, false);
    view.setInt32(2, iMa, false);
    view.setUint32(6, pMw, false);
    view.setInt16(10, tX10, false);
    view.setUint8(12, status);

    return Array.from(bytes)
      .map((b) => b.toString(16).padStart(2, "0").toUpperCase())
      .join(" ");
  }

  step() {
    const nowMono = performance.now();
    const dt = Math.max(0.005, Math.min(0.2, (nowMono - this._lastStepMs) / 1000));
    this._lastStepMs = nowMono;
    this._phase += dt * 2 * Math.PI * 1.8;

    const vRipple =
      0.07 * Math.sin(this._phase) +
      0.025 * Math.sin(this._phase * 3.7) +
      (Math.random() - 0.5) * 0.04;
    const iRipple =
      0.14 * Math.sin(this._phase * 0.65) +
      0.05 * Math.cos(this._phase * 2.3) +
      (Math.random() - 0.5) * 0.05;

    let vBus = this.nominalV + vRipple;
    let iLoad = 0.0;

    if (this.gateEnabled && this.faultState === "NORMAL") {
      if (this._applianceCutoffActive) {
        iLoad = 0.02;
      } else {
        let activeBase = this.baseLoadA;
        if (this._stressTicksRemaining > 0) {
          activeBase = Math.max(this.baseLoadA, this.thresholds.oc_limit_a * 0.86);
          this._stressTicksRemaining -= 1;
        }
        iLoad = Math.max(0.05, activeBase + iRipple);
      }
    }

    if (this._injectedEvent && this._eventTicksRemaining > 0) {
      if (this._injectedEvent === "OVERVOLTAGE") {
        vBus = this.thresholds.ov_limit_v + 2.8 + Math.random() * 0.5;
      } else if (this._injectedEvent === "UNDERVOLTAGE") {
        vBus = Math.max(1.0, this.thresholds.uv_limit_v - 2.4 - Math.random() * 0.5);
      } else if (this._injectedEvent === "OVERCURRENT" && this.gateEnabled) {
        iLoad = this.thresholds.oc_limit_a + 3.2 + Math.random() * 0.6;
      } else if (this._injectedEvent === "INRUSH" && this.gateEnabled) {
        const progress = (10 - this._eventTicksRemaining) / 10;
        const peak = this.thresholds.oc_limit_a * 0.92;
        iLoad = this.baseLoadA + (peak - this.baseLoadA) * Math.exp(-2.2 * progress);
        vBus -= 0.65 * Math.exp(-2.2 * progress);
      } else if (this._injectedEvent === "THERMAL_TRIP") {
        this.tempC = 87.5;
      }
      this._eventTicksRemaining -= 1;
      if (this._eventTicksRemaining <= 0) {
        this._injectedEvent = null;
      }
    }

    // LM5069 & Thermal protection latching
    if (this.gateEnabled && this.faultState === "NORMAL") {
      if (vBus > this.thresholds.ov_limit_v) {
        this.faultState = "TRIPPED: OVERVOLTAGE";
        this.gateEnabled = false;
        this.pwrgd = false;
        iLoad = 0.0;
      } else if (vBus < this.thresholds.uv_limit_v) {
        this.faultState = "TRIPPED: UNDERVOLTAGE";
        this.gateEnabled = false;
        this.pwrgd = false;
        iLoad = 0.0;
      } else if (iLoad > this.thresholds.oc_limit_a) {
        this.faultState = "TRIPPED: OVERCURRENT";
        this.gateEnabled = false;
        this.pwrgd = false;
        iLoad = 0.0;
      } else if (this.tempC >= 85.0) {
        this.faultState = "TRIPPED: OVERTEMP";
        this.gateEnabled = false;
        this.pwrgd = false;
        iLoad = 0.0;
      }
    }

    this.vBusV = Number(vBus.toFixed(2));
    this.iLoadA = Number(iLoad.toFixed(2));
    const powerW = Number((this.vBusV * this.iLoadA).toFixed(2));
    this.energyWh = Number((this.energyWh + powerW * (dt / 3600)).toFixed(4));

    const targetTemp =
      this.ambientTempC + 0.55 * this.iLoadA * this.iLoadA + (this.gateEnabled ? 1.2 : 0.0);
    this.tempC = Number((this.tempC + (targetTemp - this.tempC) * (dt / 6.0)).toFixed(2));

    return {
      timestamp_ms: Date.now(),
      mode: "DEMO",
      nominal_voltage_v: this.nominalV,
      v_bus_v: this.vBusV,
      i_load_a: this.iLoadA,
      power_w: powerW,
      energy_wh: Number(this.energyWh.toFixed(3)),
      temp_c: this.tempC,
      gate_enabled: this.gateEnabled,
      pwrgd: this.pwrgd,
      fault_state: this.faultState,
      thresholds: { ...this.thresholds },
      can_frame: {
        id: "0x120",
        dlc: 16,
        data_hex: this._packCanHex(this.vBusV, this.iLoadA, powerW, this.tempC),
      },
      hardware_connected: false,
      hardware_transport: "BROWSER_DEMO",
      hardware_error: null,
    };
  }
}
