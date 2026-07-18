const { runPowershellJson } = require("../utils/powershell");

/**
 * Decode a WMI byte-array (array of UINT16 char codes) into a readable ASCII string.
 * Filters out trailing zeros / null padding.
 */
function decodeWmiByteArray(arr) {
  if (!Array.isArray(arr)) return "";
  return arr
    .filter((c) => c > 0 && c < 128)
    .map((c) => String.fromCharCode(c))
    .join("")
    .trim();
}

async function checkDisplay() {
  try {
    // Run queries in parallel
    const [videoData, monitorIdData] = await Promise.all([
      // 1. Resolution + refresh rate from Win32_VideoController
      runPowershellJson(
        "Get-CimInstance Win32_VideoController | Select-Object Name, CurrentHorizontalResolution, CurrentVerticalResolution, CurrentRefreshRate, MaxRefreshRate"
      ).catch(() => []),
      // 2. Panel details from WMI root\wmi namespace
      runPowershellJson(
        "Get-CimInstance -Namespace root/wmi -ClassName WmiMonitorID | Select-Object ManufacturerName, ProductCodeID, SerialNumberID, UserFriendlyName"
      ).catch(() => []),
    ]);

    // Parse video controller info — find the one with actual resolution data
    const activeVideo =
      videoData.find(
        (v) => v.CurrentHorizontalResolution && v.CurrentVerticalResolution
      ) || videoData[0] || {};

    const hRes = activeVideo.CurrentHorizontalResolution || 0;
    const vRes = activeVideo.CurrentVerticalResolution || 0;
    const resolution = hRes && vRes ? `${hRes}x${vRes}` : "Unknown";
    const refreshRate = activeVideo.CurrentRefreshRate || 0;
    const maxRefreshRate = activeVideo.MaxRefreshRate || 0;

    // Parse monitor ID info (may not be available on all systems)
    let panelManufacturer = "";
    let panelModel = "";
    let detailedPanelInfo = true;

    if (monitorIdData.length > 0) {
      const monitor = monitorIdData[0];
      panelManufacturer =
        decodeWmiByteArray(monitor.ManufacturerName) || "";
      panelModel =
        decodeWmiByteArray(monitor.UserFriendlyName) ||
        decodeWmiByteArray(monitor.ProductCodeID) ||
        "";
    }

    if (!panelManufacturer && !panelModel) {
      detailedPanelInfo = false;
    }

    const flags = [];
    const status = flags.length ? "warn" : "pass";

    return {
      status,
      resolution,
      horizontalRes: hRes,
      verticalRes: vRes,
      refreshRate,
      maxRefreshRate,
      panelManufacturer: panelManufacturer || "Unknown",
      panelModel: panelModel || "Unknown",
      detailedPanelInfo,
      flags,
      raw: { activeVideo, monitorId: monitorIdData[0] || null },
    };
  } catch (err) {
    return {
      status: "error",
      resolution: "Unknown",
      horizontalRes: 0,
      verticalRes: 0,
      refreshRate: 0,
      maxRefreshRate: 0,
      panelManufacturer: "Unknown",
      panelModel: "Unknown",
      detailedPanelInfo: false,
      flags: [`Display check failed: ${err.message}`],
      raw: null,
    };
  }
}

module.exports = { checkDisplay };
