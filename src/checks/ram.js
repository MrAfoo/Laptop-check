const { runPowershellJson } = require("../utils/powershell");
const MEMORY_TYPE_MAP = {
  20: "DDR",
  21: "DDR2",
  24: "DDR3",
  26: "DDR4",
  34: "DDR5",
};
function resolveMemoryType(smbiosType, memType) {
  if (smbiosType && smbiosType !== 0) {
    return MEMORY_TYPE_MAP[smbiosType] || `Unknown (code ${smbiosType})`;
  }
  if (memType && memType !== 0) {
    return MEMORY_TYPE_MAP[memType] || `Unknown (code ${memType})`;
  }
  return "Unknown";
}
async function checkRam() {
  try {
    const data = await runPowershellJson(
      "Get-CimInstance Win32_PhysicalMemory | Select-Object Manufacturer, PartNumber, Capacity, Speed, MemoryType, SMBIOSMemoryType, FormFactor, DeviceLocator"
    );
    if (!data.length) {
      return {
        status: "error",
        totalGB: 0,
        ramType: "Unknown",
        modules: [],
        flags: ["Could not retrieve RAM information from WMI."],
        raw: null,
      };
    }
    const modules = data.map((dimm) => {
      const capacityBytes = dimm.Capacity ?? 0;
      const type = resolveMemoryType(
        dimm.SMBIOSMemoryType ?? null,
        dimm.MemoryType ?? null
      );
      return {
        manufacturer: (dimm.Manufacturer || "Unknown").trim(),
        partNumber: (dimm.PartNumber || "Unknown").trim(),
        capacityGB: +(capacityBytes / Math.pow(1024, 3)).toFixed(2),
        speedMHz: dimm.Speed ?? 0,
        type,
        slot: dimm.DeviceLocator || "Unknown",
      };
    });
    const totalGB = modules.reduce((sum, m) => sum + m.capacityGB, 0);
    const ramType = modules[0]?.type || "Unknown";
    const flags = [];
    const zeroDimms = modules.filter((m) => m.capacityGB === 0);
    if (zeroDimms.length) {
      flags.push(
        `${zeroDimms.length} DIMM slot(s) reported 0 GB — possible empty slot or WMI glitch.`
      );
    }
    const speeds = [...new Set(modules.map((m) => m.speedMHz).filter(Boolean))];
    if (speeds.length > 1) {
      flags.push(
        `Mixed RAM speeds detected (${speeds.join(", ")} MHz) — may not run in dual-channel.`
      );
    }
    const types = [...new Set(modules.map((m) => m.type).filter((t) => t !== "Unknown"))];
    if (types.length > 1) {
      flags.push(
        `Mismatched RAM types across slots (${types.join(", ")}) — mixing DDR generations is invalid and may indicate tampered SPD data.`
      );
    }
    const status = flags.length ? "warn" : "pass";
    return { status, totalGB, ramType, modules, flags, raw: data };
  } catch (err) {
    return {
      status: "error",
      totalGB: 0,
      ramType: "Unknown",
      modules: [],
      flags: [`RAM check failed: ${err.message}`],
      raw: null,
    };
  }
}
module.exports = { checkRam };