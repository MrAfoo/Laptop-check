const { execSync } = require("child_process");
const { findSmartctl } = require("../utils/smartctl");
const { runPowershell } = require("../utils/powershell");
const {
  SSD_HEALTH_MIN_PCT,
  SSD_TOTAL_WRITES_MAX_BYTES,
  COMPONENT_TEMP_MAX_C,
} = require("../utils/thresholds");
async function checkSsd() {
  const smartctlPath = findSmartctl();
  if (!smartctlPath) {
    return {
      status: "error",
      drives: [],
      flags: [
        "smartctl.exe is missing from the vendor folder. Make sure the 'vendor' folder is distributed alongside laptop-check.exe.",
      ],
      raw: null,
    };
  }
  try {
    const devices = scanDevices(smartctlPath);
    if (!devices.length) {
      return {
        status: "error",
        drives: [],
        flags: [
          "No drives detected by smartctl. This usually means the tool needs Administrator privileges. " +
            "Re-run this terminal as Administrator and try again.",
        ],
        raw: null,
      };
    }
    const diskSizes = await getDiskSizes();
    const drives = [];
    const allFlags = [];
    const rawOutputs = [];
    for (const devicePath of devices) {
      const driveResult = queryDrive(smartctlPath, devicePath, diskSizes);
      drives.push(driveResult);
      rawOutputs.push(driveResult._raw);
      delete driveResult._raw;
      allFlags.push(...driveResult.flags);
    }
    const hasError = drives.some((d) => d.status === "error");
    const hasFail = allFlags.length > 0;
    let status = "pass";
    if (hasFail) status = "fail";
    if (hasError) status = "error";
    return {
      status,
      drives,
      flags: allFlags,
      raw: rawOutputs,
    };
  } catch (err) {
    const msg = err.message || "";
    if (
      msg.includes("Access is denied") ||
      msg.includes("requires elevation") ||
      msg.includes("Administrator")
    ) {
      return {
        status: "error",
        drives: [],
        flags: [
          "SSD check requires Administrator privileges. Re-run this terminal as Administrator and try again.",
        ],
        raw: null,
      };
    }
    return {
      status: "error",
      drives: [],
      flags: [`SSD check failed: ${err.message}`],
      raw: null,
    };
  }
}
function scanDevices(smartctlPath) {
  try {
    const output = execSync(`"${smartctlPath}" --scan --json`, {
      timeout: 15_000,
      windowsHide: true,
    }).toString();
    const data = JSON.parse(output);
    if (!data.devices || !Array.isArray(data.devices)) {
      return [];
    }
    return data.devices.map((d) => d.name).filter(Boolean);
  } catch (err) {
    const stderr = err.stderr?.toString() || err.message || "";
    if (stderr.includes("Access is denied") || stderr.includes("Permission")) {
      throw new Error(
        "SSD check requires Administrator privileges. Re-run this terminal as Administrator and try again."
      );
    }
    return [];
  }
}
function queryDrive(smartctlPath, devicePath, diskSizes) {
  const result = {
    device: devicePath,
    model: "Unknown",
    interface: "Unknown",
    serial: "Unknown",
    capacityGB: -1,
    healthPct: -1,
    totalWritesBytes: -1,
    totalWritesTB: -1,
    tempC: -1,
    status: "pass",
    flags: [],
    _raw: null,
  };
  try {
    let output;
    try {
      output = execSync(`"${smartctlPath}" -a "${devicePath}" --json`, {
        timeout: 30_000,
        windowsHide: true,
      }).toString();
    } catch (execErr) {
      if (execErr.stdout) {
        output = execErr.stdout.toString();
      } else {
        throw execErr;
      }
    }
    const data = JSON.parse(output);
    result._raw = data;
    result.model = data.model_name || data.model_family || "Unknown";
    result.serial = data.serial_number ? data.serial_number.trim() : "Unknown";
    if (data.user_capacity?.bytes) {
      result.capacityGB = Math.round(data.user_capacity.bytes / Math.pow(1000, 3));
    } else if (result.serial !== "Unknown" && diskSizes.has(result.serial.toLowerCase())) {
      const sizeBytes = diskSizes.get(result.serial.toLowerCase());
      result.capacityGB = Math.round(sizeBytes / Math.pow(1000, 3));
    }
    const deviceType = data.device?.type || "";
    const protocol = data.device?.protocol || "";
    if (protocol.toLowerCase().includes("nvme") || deviceType.includes("nvme")) {
      result.interface = "NVMe";
    } else if (
      protocol.toLowerCase().includes("ata") ||
      protocol.toLowerCase().includes("sat") ||
      deviceType.includes("ata") ||
      deviceType.includes("sat")
    ) {
      result.interface = "SATA";
    }
    if (result.interface === "NVMe") {
      parseNvme(data, result);
    } else {
      parseSata(data, result);
    }
    if (result.healthPct >= 0 && result.healthPct < SSD_HEALTH_MIN_PCT) {
      result.flags.push(
        `Drive "${result.model}" health is ${result.healthPct}% (threshold: ${SSD_HEALTH_MIN_PCT}%). Drive may need replacement.`
      );
    }
    if (result.totalWritesBytes >= 0 && result.totalWritesBytes > SSD_TOTAL_WRITES_MAX_BYTES) {
      const writtenTB = +(result.totalWritesBytes / Math.pow(1024, 4)).toFixed(2);
      const thresholdTB = +(SSD_TOTAL_WRITES_MAX_BYTES / Math.pow(1024, 4)).toFixed(0);
      result.flags.push(
        `Drive "${result.model}" has ${writtenTB} TB total writes (threshold: ${thresholdTB} TB). High wear.`
      );
    }
    if (result.tempC >= 0 && result.tempC > COMPONENT_TEMP_MAX_C) {
      result.flags.push(
        `Drive "${result.model}" temperature is ${result.tempC}°C (threshold: ${COMPONENT_TEMP_MAX_C}°C). Running hot.`
      );
    }
    if (result.totalWritesBytes >= 0) {
      result.totalWritesTB = +(result.totalWritesBytes / Math.pow(1024, 4)).toFixed(2);
    }
    if (result.flags.length) {
      result.status = "fail";
    }
  } catch (err) {
    const msg = err.message || "";
    if (msg.includes("Access is denied") || msg.includes("Permission")) {
      result.status = "error";
      result.flags.push(
        `SSD check requires Administrator privileges. Re-run this terminal as Administrator and try again.`
      );
    } else {
      result.status = "error";
      result.flags.push(`Failed to query ${devicePath}: ${msg}`);
    }
  }
  return result;
}
function parseNvme(data, result) {
  const log = data.nvme_smart_health_information_log;
  if (!log) return;
  if (log.percentage_used != null) {
    result.healthPct = Math.max(0, 100 - log.percentage_used);
  }
  if (log.data_units_written != null) {
    result.totalWritesBytes = log.data_units_written * 512000;
  }
  if (data.temperature?.current != null) {
    result.tempC = data.temperature.current;
  } else if (log.temperature != null) {
    result.tempC = log.temperature;
  }
}
function parseSata(data, result) {
  const smartStatus = data.smart_status?.passed;
  if (smartStatus === false) {
    result.healthPct = 0;
    result.flags.push(
      `SMART overall health test: FAILED. This drive is reporting critical issues.`
    );
  }
  const attrs = data.ata_smart_attributes?.table;
  if (!Array.isArray(attrs)) return;
  for (const attr of attrs) {
    const id = attr.id;
    const rawValue = attr.raw?.value ?? 0;
    const currentValue = attr.value ?? 0;
    switch (id) {
      case 231:
      case 233:
        if (result.healthPct < 0) {
          result.healthPct = currentValue;
        }
        break;
      case 5:
        if (rawValue > 0 && result.healthPct < 0) {
          result.healthPct = Math.max(0, 100 - rawValue);
        }
        break;
      case 241:
        result.totalWritesBytes = rawValue * 512;
        break;
      case 194:
        result.tempC = rawValue;
        if (result.tempC > 200) {
          result.tempC = rawValue & 0xffff;
        }
        break;
    }
  }
  if (result.tempC < 0 && data.temperature?.current != null) {
    result.tempC = data.temperature.current;
  }
  if (result.healthPct < 0 && smartStatus === true) {
    result.healthPct = 100;
  }
}
async function getDiskSizes() {
  const map = new Map();
  try {
    const psCmd = `Get-CimInstance Win32_DiskDrive | Select-Object SerialNumber, Size | ConvertTo-Json`;
    const output = await runPowershell(psCmd);
    if (!output.trim()) return map;
    let data = JSON.parse(output);
    if (!Array.isArray(data)) data = [data];
    for (const disk of data) {
      if (disk.SerialNumber && disk.Size != null) {
        map.set(disk.SerialNumber.trim().toLowerCase(), Number(disk.Size));
      }
    }
  } catch (err) {
  }
  return map;
}
module.exports = { checkSsd };