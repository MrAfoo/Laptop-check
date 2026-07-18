const { runPowershell, runPowershellJson } = require("../utils/powershell");
const {
  ACTIVATION_STATUS_LICENSED,
  ACTIVATION_STATUS_UNLICENSED,
  ACTIVATION_STATUS_NOTIFICATION,
  ACTIVATION_GRACE_STATUSES,
} = require("../utils/thresholds");

// LicenseStatus enum from SoftwareLicensingProduct
// 0 = Unlicensed, 1 = Licensed, 2 = OOB Grace, 3 = OOT Grace,
// 4 = Non-Genuine Grace, 5 = Notification, 6 = Extended Grace
const LICENSE_LABELS = {
  0: "Unlicensed",
  1: "Licensed",
  2: "OOB Grace Period",
  3: "OOT Grace Period",
  4: "Non-Genuine Grace Period",
  5: "Notification (Non-Genuine)",
  6: "Extended Grace Period",
};

function humanStatus(licenseStatus) {
  switch (licenseStatus) {
    case ACTIVATION_STATUS_LICENSED:
      return "Activated";
    case ACTIVATION_STATUS_UNLICENSED:
      return "Not Activated";
    case ACTIVATION_STATUS_NOTIFICATION:
      return "Notification Mode (Non-Genuine)";
    case 4:
      return "Non-Genuine Grace Period";
    default:
      if (ACTIVATION_GRACE_STATUSES.includes(licenseStatus)) {
        return `Grace Period (${LICENSE_LABELS[licenseStatus] || "status " + licenseStatus})`;
      }
      return LICENSE_LABELS[licenseStatus] || `Unknown (status ${licenseStatus})`;
  }
}

async function checkActivation() {
  try {
    // Run all three queries in parallel for speed
    const [licenseData, osData, slmgrOutput] = await Promise.all([
      // 1. Authoritative: SoftwareLicensingProduct
      // Use -Filter (WQL) instead of Where-Object to avoid $_ escaping issues
      // inside runPowershell's double-quote wrapping
      runPowershellJson(
        "Get-CimInstance SoftwareLicensingProduct -Filter 'PartialProductKey IS NOT NULL' | Select-Object Name, LicenseStatus, Description"
      ).catch(() => []),
      // 2. OS edition & version
      runPowershellJson(
        "Get-CimInstance Win32_OperatingSystem | Select-Object Caption, Version, BuildNumber"
      ).catch(() => []),
      // 3. Secondary: slmgr /xpr (human-readable confirmation)
      runPowershell(
        "cscript //nologo C:\\Windows\\System32\\slmgr.vbs /xpr"
      ).catch(() => ""),
    ]);

    // Parse OS info
    const os = osData[0] || {};
    const edition = os.Caption?.trim() || "Unknown";
    const version = os.Version?.trim() || "Unknown";
    const buildNumber = os.BuildNumber?.trim() || "Unknown";

    // Parse license info — prefer the Windows OS license over Office/other products
    const license =
      licenseData.find((p) => /windows/i.test(p.Name || "")) ||
      licenseData[0] ||
      {};
    const licenseStatus = license.LicenseStatus ?? -1;
    const licenseName = license.Name?.trim() || "";
    const licenseDescription = license.Description?.trim() || "";

    // Build human-readable status
    const activationText = licenseStatus >= 0
      ? humanStatus(licenseStatus)
      : "Unknown";

    // Parse slmgr output for secondary confirmation
    const slmgrText = slmgrOutput
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean)
      .join(" ");

    // Evaluate flags
    const flags = [];
    let status = "pass";

    if (
      licenseStatus === ACTIVATION_STATUS_UNLICENSED ||
      licenseStatus === ACTIVATION_STATUS_NOTIFICATION
    ) {
      // RED FLAG
      status = "fail";
      flags.push(
        "Windows is not activated — buyer will need to purchase/activate a license separately, or it may be a pirated/non-genuine copy."
      );
    } else if (ACTIVATION_GRACE_STATUSES.includes(licenseStatus)) {
      // YELLOW/WARNING flag
      status = "warn";
      flags.push(
        "Windows is in a grace period — confirm with seller whether a valid license is included."
      );
    } else if (licenseStatus < 0) {
      // Could not determine
      status = "warn";
      flags.push(
        "Could not determine Windows activation status — SoftwareLicensingProduct returned no data."
      );
    }
    // licenseStatus === 1 → pass, no flag needed

    return {
      status,
      edition,
      version,
      buildNumber,
      activationStatus: activationText,
      licenseStatus,
      licenseStatusLabel: LICENSE_LABELS[licenseStatus] || "Unknown",
      licenseName,
      licenseDescription,
      slmgrOutput: slmgrText,
      flags,
      raw: { license, os, slmgrText },
    };
  } catch (err) {
    return {
      status: "error",
      edition: "Unknown",
      version: "Unknown",
      buildNumber: "Unknown",
      activationStatus: "Unknown",
      licenseStatus: -1,
      licenseStatusLabel: "Unknown",
      licenseName: "",
      licenseDescription: "",
      slmgrOutput: "",
      flags: [`Activation check failed: ${err.message}`],
      raw: null,
    };
  }
}

module.exports = { checkActivation };
