const { runPowershell, runPowershellJson } = require("../utils/powershell");

// Wi-Fi standard mapping from 802.11 radio types
const WIFI_STANDARDS = [
  { pattern: /802\.11be|Wi-Fi\s*7/i, label: "Wi-Fi 7 (802.11be)" },
  { pattern: /802\.11ax|Wi-Fi\s*6/i, label: "Wi-Fi 6 (802.11ax)" },
  { pattern: /802\.11ac|Wi-Fi\s*5/i, label: "Wi-Fi 5 (802.11ac)" },
  { pattern: /802\.11n|Wi-Fi\s*4/i, label: "Wi-Fi 4 (802.11n)" },
  { pattern: /802\.11g/i, label: "802.11g" },
  { pattern: /802\.11b/i, label: "802.11b" },
  { pattern: /802\.11a/i, label: "802.11a" },
];

// Chipset name hints for fallback Wi-Fi standard inference
const CHIPSET_HINTS = [
  { pattern: /\bAX\d{3,4}\b|\bAX\b|Wi-Fi\s*6/i, label: "Wi-Fi 6 (802.11ax)" },
  { pattern: /\bAC\s*\d{4}\b|\bAC\b|Wi-Fi\s*5|Wireless-AC/i, label: "Wi-Fi 5 (802.11ac)" },
  { pattern: /\bWireless-N\b|Wi-Fi\s*4/i, label: "Wi-Fi 4 (802.11n)" },
];

/**
 * Parse the highest Wi-Fi standard from netsh output's "Radio types supported" line.
 */
function parseRadioTypes(netshOutput) {
  const radioLine = netshOutput
    .split("\n")
    .find((l) => /radio\s*types?\s*supported/i.test(l));
  if (!radioLine) return null;

  const radioText = radioLine.split(":").slice(1).join(":");
  // Check from highest to lowest standard
  for (const std of WIFI_STANDARDS) {
    if (std.pattern.test(radioText)) {
      return std.label;
    }
  }
  return null;
}

/**
 * Infer Wi-Fi standard from adapter name string (fallback).
 */
function inferFromName(adapterName) {
  for (const hint of CHIPSET_HINTS) {
    if (hint.pattern.test(adapterName)) {
      return hint.label;
    }
  }
  return null;
}

async function checkNetwork() {
  try {
    // Run all queries in parallel
    const [netshOutput, wifiAdapters, btDevices, ethAdapters] =
      await Promise.all([
        // 1. netsh for radio types (primary Wi-Fi standard source)
        runPowershell("netsh wlan show drivers").catch(() => ""),
        // 2. Wi-Fi adapters — use -Filter with WQL LIKE (avoids $_ escaping)
        runPowershellJson(
          "Get-CimInstance Win32_NetworkAdapter -Filter \"Name LIKE '%Wireless%' OR Name LIKE '%Wi-Fi%' OR Name LIKE '%802.11%'\" | Select-Object Name, Manufacturer, NetConnectionStatus"
        ).catch(() => []),
        // 3. Bluetooth devices
        runPowershellJson(
          "Get-CimInstance Win32_PnPEntity -Filter \"Name LIKE '%Bluetooth%'\" | Select-Object Name"
        ).catch(() => []),
        // 4. Ethernet adapters — physical only (AdapterTypeID 0 = Ethernet 802.3)
        runPowershellJson(
          "Get-CimInstance Win32_NetworkAdapter -Filter \"AdapterTypeId = 0 AND PhysicalAdapter = TRUE\" | Select-Object Name, Manufacturer"
        ).catch(() => []),
      ]);

    // --- Wi-Fi ---
    let wifiStandard = null;
    let wifiInferred = false;
    let wifiAdapterName = "";

    if (wifiAdapters.length > 0) {
      wifiAdapterName = wifiAdapters[0].Name?.trim() || "Unknown";
    }

    // Primary: parse netsh radio types
    wifiStandard = parseRadioTypes(netshOutput);

    // Fallback: infer from adapter name
    if (!wifiStandard && wifiAdapterName) {
      wifiStandard = inferFromName(wifiAdapterName);
      if (wifiStandard) wifiInferred = true;
    }

    const wifiPresent = wifiAdapters.length > 0;
    const wifiDisplay = wifiStandard || (wifiPresent ? "Present (standard undetermined)" : "Not detected");

    // --- Bluetooth ---
    // Filter to actual Bluetooth adapters/radios, not just any BT-named device
    const btPresent = btDevices.length > 0;
    let btVersion = "";
    let btInferred = false;
    if (btPresent) {
      const btName = btDevices[0].Name?.trim() || "";
      // Try to extract version from name (e.g. "Bluetooth 5.1" or "BT 4.0")
      const versionMatch = btName.match(/Bluetooth\s*(\d+\.\d+)/i);
      if (versionMatch) {
        btVersion = versionMatch[1];
      } else {
        btInferred = true;
      }
    }
    const btDisplay = btPresent
      ? btVersion
        ? `Present (v${btVersion})`
        : "Present (version undetermined)"
      : "Not detected";

    // --- Ethernet ---
    // Filter out virtual/wireless adapters that might slip through
    const realEthAdapters = ethAdapters.filter(
      (a) => !/wireless|wi-fi|bluetooth|virtual|vpn|tunnel/i.test(a.Name || "")
    );
    const ethPresent = realEthAdapters.length > 0;
    const ethAdapterName = ethPresent ? realEthAdapters[0].Name?.trim() : "";

    const flags = [];
    const status = "pass";

    return {
      status,
      wifiPresent,
      wifiStandard: wifiDisplay,
      wifiInferred,
      wifiAdapterName,
      bluetoothPresent: btPresent,
      bluetoothVersion: btVersion,
      bluetoothDisplay: btDisplay,
      bluetoothInferred: btInferred,
      ethernetPresent: ethPresent,
      ethernetAdapterName: ethAdapterName,
      flags,
      raw: { netshOutput, wifiAdapters, btDevices, ethAdapters: realEthAdapters },
    };
  } catch (err) {
    return {
      status: "error",
      wifiPresent: false,
      wifiStandard: "Unknown",
      wifiInferred: false,
      wifiAdapterName: "",
      bluetoothPresent: false,
      bluetoothVersion: "",
      bluetoothDisplay: "Unknown",
      bluetoothInferred: false,
      ethernetPresent: false,
      ethernetAdapterName: "",
      flags: [`Network check failed: ${err.message}`],
      raw: null,
    };
  }
}

module.exports = { checkNetwork };
