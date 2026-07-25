const { runPowershellJson } = require("../utils/powershell");

async function checkSystemInfo() {
  try {
    const [biosData, csData] = await Promise.all([
      runPowershellJson(
        "Get-CimInstance Win32_BIOS | Select-Object SerialNumber, Manufacturer, SMBIOSBIOSVersion, ReleaseDate"
      ).catch(() => []),
      runPowershellJson(
        "Get-CimInstance Win32_ComputerSystem | Select-Object Manufacturer, Model, SystemFamily"
      ).catch(() => []),
    ]);

    const bios = biosData[0] || {};
    const cs = csData[0] || {};

    const serialNumber = bios.SerialNumber?.trim() || "Unknown";
    const biosManufacturer = bios.Manufacturer?.trim() || "";
    const biosVersion = bios.SMBIOSBIOSVersion?.trim() || "Unknown";

    // BIOS ReleaseDate comes as a CIM date string — extract readable date
    let biosReleaseDate = "Unknown";
    if (bios.ReleaseDate) {
      try {
        const d = new Date(bios.ReleaseDate);
        if (!isNaN(d.getTime())) {
          biosReleaseDate = d.toISOString().split("T")[0]; // YYYY-MM-DD
        }
      } catch {
        biosReleaseDate = String(bios.ReleaseDate);
      }
    }

    const manufacturer = cs.Manufacturer?.trim() || biosManufacturer || "Unknown";
    const model = cs.Model?.trim() || "Unknown";
    const systemFamily = cs.SystemFamily?.trim() || "";

    return {
      status: "info",
      manufacturer,
      model,
      systemFamily,
      serialNumber,
      biosVersion,
      biosReleaseDate,
      flags: [],
      raw: { bios, cs },
    };
  } catch (err) {
    return {
      status: "error",
      manufacturer: "Unknown",
      model: "Unknown",
      systemFamily: "",
      serialNumber: "Unknown",
      biosVersion: "Unknown",
      biosReleaseDate: "Unknown",
      flags: [`System info check failed: ${err.message}`],
      raw: null,
    };
  }
}

module.exports = { checkSystemInfo };
