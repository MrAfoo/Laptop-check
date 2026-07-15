const fs = require("fs");
const path = require("path");
const { execSync } = require("child_process");

function findSmartctl() {
  // 1. Check if running from pkg compiled binary
  let vendorPath;
  if (process.pkg) {
    // pkg puts the executable path in process.execPath
    vendorPath = path.join(path.dirname(process.execPath), "vendor", "smartctl", "smartctl.exe");
  } else {
    // 2. Running in normal Node dev mode
    vendorPath = path.join(__dirname, "..", "..", "vendor", "smartctl", "smartctl.exe");
  }

  if (fs.existsSync(vendorPath)) {
    return vendorPath;
  }

  // 3. Fallback to system PATH
  try {
    const result = execSync("where smartctl.exe", {
      windowsHide: true,
      timeout: 5000,
      stdio: "pipe",
    })
      .toString()
      .trim();
    if (result) {
      return result.split(/\r?\n/)[0].trim();
    }
  } catch {
    // Not on PATH
  }

  return null;
}

module.exports = {
  findSmartctl,
};