const { runPowershellJson } = require("../utils/powershell");
async function checkCpu() {
  try {
    const data = await runPowershellJson(
      "Get-CimInstance Win32_Processor | Select-Object Name, NumberOfCores, NumberOfLogicalProcessors, MaxClockSpeed"
    );
    if (!data.length) {
      return {
        status: "error",
        name: "Unknown",
        cores: 0,
        threads: 0,
        flags: ["Could not retrieve CPU information from WMI."],
        raw: null,
      };
    }
    const cpu = data[0];
    const name = cpu.Name?.trim() || "Unknown";
    const cores = cpu.NumberOfCores ?? 0;
    const threads = cpu.NumberOfLogicalProcessors ?? 0;
    const maxClock = cpu.MaxClockSpeed ?? 0;
    const flags = [];
    if (threads < cores) {
      flags.push(
        `Thread count (${threads}) is lower than core count (${cores}) — this looks inconsistent.`
      );
    }
    const status = flags.length ? "warn" : "pass";
    return {
      status,
      name,
      cores,
      threads,
      maxClockMHz: maxClock,
      flags,
      raw: cpu,
    };
  } catch (err) {
    return {
      status: "error",
      name: "Unknown",
      cores: 0,
      threads: 0,
      flags: [`CPU check failed: ${err.message}`],
      raw: null,
    };
  }
}
module.exports = { checkCpu };