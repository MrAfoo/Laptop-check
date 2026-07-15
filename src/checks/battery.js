const fs = require("fs");
const path = require("path");
const os = require("os");
const { runPowershell } = require("../utils/powershell");
const {
  BATTERY_HEALTH_MIN_PCT,
  BATTERY_CYCLE_COUNT_MAX,
} = require("../utils/thresholds");
async function checkBattery() {
  const tmpDir = os.tmpdir();
  const reportPath = path.join(tmpDir, `laptop-check-battery-${Date.now()}.xml`);
  try {
    await runPowershell(
      `powercfg /batteryreport /output '${reportPath}' /xml`,
      { timeout: 15_000 }
    );
    if (!fs.existsSync(reportPath)) {
      return {
        status: "error",
        designCapacityMWh: 0,
        fullChargeCapMWh: 0,
        healthPct: 0,
        cycleCount: 0,
        flags: [
          "Battery report was not generated — this machine may not have a battery (desktop PC).",
        ],
        raw: null,
      };
    }
    const xml = fs.readFileSync(reportPath, "utf-8");
    const designCap = extractXmlValue(xml, "DesignCapacity");
    const fullChargeCap = extractXmlValue(xml, "FullChargeCapacity");
    const cycleCount = extractXmlValue(xml, "CycleCount");
    try { fs.unlinkSync(reportPath); } catch {  }
    if (designCap === null || fullChargeCap === null) {
      return {
        status: "error",
        designCapacityMWh: 0,
        fullChargeCapMWh: 0,
        healthPct: 0,
        cycleCount: cycleCount ?? 0,
        flags: ["Could not parse battery capacity values from the report."],
        raw: { xml: xml.slice(0, 500) },
      };
    }
    const healthPct = designCap > 0
      ? +((fullChargeCap / designCap) * 100).toFixed(1)
      : 0;
    const flags = [];
    if (healthPct < BATTERY_HEALTH_MIN_PCT) {
      flags.push(
        `Battery health is ${healthPct}% (threshold: ${BATTERY_HEALTH_MIN_PCT}%). The battery may need replacement.`
      );
    }
    if (cycleCount !== null && cycleCount > BATTERY_CYCLE_COUNT_MAX) {
      flags.push(
        `Battery cycle count is ${cycleCount} (threshold: ${BATTERY_CYCLE_COUNT_MAX}). High wear detected.`
      );
    }
    const status = flags.length ? "fail" : "pass";
    return {
      status,
      designCapacityMWh: designCap,
      fullChargeCapMWh: fullChargeCap,
      healthPct,
      cycleCount: cycleCount ?? 0,
      flags,
      raw: { designCap, fullChargeCap, cycleCount, healthPct },
    };
  } catch (err) {
    try { fs.unlinkSync(reportPath); } catch {  }
    const msg = err.message || "";
    if (msg.includes("requires elevation") || msg.includes("Access is denied")) {
      return {
        status: "error",
        designCapacityMWh: 0,
        fullChargeCapMWh: 0,
        healthPct: 0,
        cycleCount: 0,
        flags: [
          "Battery report requires administrator privileges. Re-run with elevated permissions.",
        ],
        raw: null,
      };
    }
    return {
      status: "error",
      designCapacityMWh: 0,
      fullChargeCapMWh: 0,
      healthPct: 0,
      cycleCount: 0,
      flags: [`Battery check failed: ${err.message}`],
      raw: null,
    };
  }
}
function extractXmlValue(xml, tagName) {
  const regex = new RegExp(`<${tagName}[^>]*>([^<]+)</${tagName}>`, "i");
  const match = xml.match(regex);
  if (!match) return null;
  const num = parseInt(match[1].trim(), 10);
  return isNaN(num) ? null : num;
}
module.exports = { checkBattery };