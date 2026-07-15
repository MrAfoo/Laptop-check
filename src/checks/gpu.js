const { runPowershellJson } = require("../utils/powershell");
async function checkGpu() {
  try {
    const data = await runPowershellJson(
      "Get-CimInstance Win32_VideoController | Select-Object Name, AdapterRAM, DriverVersion, VideoProcessor, Status"
    );
    if (!data.length) {
      return {
        status: "error",
        adapters: [],
        flags: ["Could not retrieve GPU information from WMI."],
        raw: null,
      };
    }
    const flags = [];
    const adapters = data.map((gpu) => {
      const name = (gpu.Name || "Unknown").trim();
      const adapterRamBytes = gpu.AdapterRAM ?? 0;
      const vramGB = +(adapterRamBytes / Math.pow(1024, 3)).toFixed(2);
      const driverVersion = gpu.DriverVersion || "Unknown";
      const videoProcessor = (gpu.VideoProcessor || "Unknown").trim();
      if (name.toLowerCase().includes("microsoft basic display adapter")) {
        flags.push(
          `GPU "${name}" detected — the dedicated GPU is likely dead or missing a driver! This is a MAJOR red flag.`
        );
      }
      return { name, vramGB, driverVersion, videoProcessor };
    });
    let status = "pass";
    if (flags.length) status = "fail";
    return { status, adapters, flags, raw: data };
  } catch (err) {
    return {
      status: "error",
      adapters: [],
      flags: [`GPU check failed: ${err.message}`],
      raw: null,
    };
  }
}
module.exports = { checkGpu };