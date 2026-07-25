const fs = require("fs");
const path = require("path");
const chalk = require("chalk");
const { checkCpu } = require("./checks/cpu");
const { checkRam } = require("./checks/ram");
const { checkGpu } = require("./checks/gpu");
const { checkBattery } = require("./checks/battery");
const { checkSsd } = require("./checks/ssd");
const { checkActivation } = require("./checks/activation");
const { checkDisplay } = require("./checks/display");
const { checkNetwork } = require("./checks/network");
const { checkStoragePartitions } = require("./checks/storage-partitions");
const { checkSystemInfo } = require("./checks/system-info");
const { checkWebcamAudio } = require("./checks/webcam-audio");
const { checkThermalStress } = require("./checks/thermal-stress");
const SYM_PASS = "\u2713";
const SYM_FAIL = "\u2717";
const SYM_WARN = "\u26A0";
const SYM_INFO = "\u2139";
function sectionHeader(c, title) {
  return c.bold.underline.cyan(`\n  ${title}`);
}
function printCompare(c, label, detected, expected, mode, unit = "") {
  const pad = label.padEnd(13);
  if (expected == null) {
    console.log(`    ${pad}: ${c.white(String(detected) + unit)}`);
    return null;
  }
  let match = false;
  switch (mode) {
    case "substring":
      match = String(detected).toLowerCase().includes(String(expected).toLowerCase());
      break;
    case "exact":
      match = Number(detected) === Number(expected);
      break;
    case "at-least":
      match = Number(detected) >= Number(expected);
      break;
  }
  if (match) {
    console.log(
      `    ${pad}: ${c.white(String(detected) + unit)}  ${c.green(SYM_PASS + " MATCH")}`
    );
  } else {
    console.log(
      `    ${pad}: ${c.white(String(detected) + unit)}  ${c.red(
        SYM_FAIL + " MISMATCH"
      )}  ${c.dim("(expected: " + String(expected) + unit + ")")}`
    );
  }
  return match;
}
function printCpu(c, result, opts) {
  console.log(sectionHeader(c, "CPU"));
  const comparisons = [];
  comparisons.push(
    printCompare(c, "Model", result.name, opts.expectCpu, "substring")
  );
  comparisons.push(
    printCompare(c, "Cores", result.cores, opts.expectCores, "exact")
  );
  comparisons.push(
    printCompare(c, "Threads", result.threads, opts.expectThreads, "exact")
  );
  if (result.maxClockMHz) {
    console.log(`    Max Clock    : ${c.white(result.maxClockMHz + " MHz")}`);
  }
  printFlags(c, result);
  applyMismatches(result, comparisons);
}
function printRam(c, result, opts) {
  console.log(sectionHeader(c, "RAM"));
  const comparisons = [];
  comparisons.push(
    printCompare(c, "Total", result.totalGB, opts.expectRam, "at-least", " GB")
  );
  comparisons.push(
    printCompare(c, "Type", result.ramType, opts.expectRamType, "substring")
  );
  if (result.modules?.length) {
    const maxSpeed = Math.max(...result.modules.map((m) => m.speedMHz).filter(Boolean));
    comparisons.push(
      printCompare(c, "Speed", maxSpeed || 0, opts.expectRamSpeed, "at-least", " MHz")
    );
    result.modules.forEach((m, i) => {
      console.log(
        `    Slot ${i + 1}       : ${c.white(
          `${m.capacityGB} GB @ ${m.speedMHz} MHz ${m.type} — ${m.manufacturer} ${m.partNumber}`
        )}`
      );
    });
  }
  printFlags(c, result);
  applyMismatches(result, comparisons);
}
function printGpu(c, result, opts) {
  console.log(sectionHeader(c, "GPU"));
  const comparisons = [];
  if (result.adapters?.length) {
    if (opts.expectGpu) {
      const anyMatch = result.adapters.some((a) =>
        a.name.toLowerCase().includes(opts.expectGpu.toLowerCase())
      );
      const allNames = result.adapters.map((a) => a.name).join(", ");
      if (anyMatch) {
        console.log(
          `    GPU Name     : ${c.white(allNames)}  ${c.green(SYM_PASS + " MATCH")}`
        );
        comparisons.push(true);
      } else {
        console.log(
          `    GPU Name     : ${c.white(allNames)}  ${c.red(
            SYM_FAIL + " MISMATCH"
          )}  ${c.dim("(expected: " + opts.expectGpu + ")")}`
        );
        comparisons.push(false);
      }
    }
    result.adapters.forEach((a, i) => {
      if (!opts.expectGpu) {
        const label = result.adapters.length > 1 ? `Adapter ${i + 1}  ` : "Name         ";
        console.log(`    ${label}: ${c.white(a.name)}`);
      }
      console.log(`    VRAM         : ${c.white(a.vramGB + " GB")}`);
      console.log(`    Driver       : ${c.white(a.driverVersion)}`);
      if (result.adapters.length > 1 && i < result.adapters.length - 1) {
        console.log("");
      }
    });
  }
  printFlags(c, result);
  applyMismatches(result, comparisons);
}
function printBattery(c, result) {
  console.log(sectionHeader(c, "Battery"));
  if (result.status === "error") {
    printFlags(c, result);
    return;
  }
  console.log(`    Design Cap   : ${c.white(result.designCapacityMWh + " mWh")}`);
  console.log(`    Full Charge  : ${c.white(result.fullChargeCapMWh + " mWh")}`);
  const healthColor =
    result.healthPct >= 80 ? c.green : result.healthPct >= 60 ? c.yellow : c.red;
  console.log(`    Health       : ${healthColor(result.healthPct + "%")}`);
  console.log(`    Cycle Count  : ${c.white(String(result.cycleCount))}`);
  printFlags(c, result);
}
function printSsd(c, result) {
  console.log(sectionHeader(c, "SSD / NVMe"));
  if (result.status === "error" || !result.drives || result.drives.length === 0) {
    printFlags(c, result);
    return;
  }
  result.drives.forEach((drive, i) => {
    if (result.drives.length > 1) {
      console.log(c.dim(`    ── Drive ${i + 1} ──`));
    }
    console.log(`    Model        : ${c.white(drive.model)}`);
    console.log(`    Interface    : ${c.white(drive.interface)}`);
    if (drive.capacityGB > 0) {
      console.log(`    Capacity     : ${c.white(drive.capacityGB + " GB")}`);
    }
    console.log(`    Serial       : ${c.white(drive.serial)}`);
    if (drive.healthPct >= 0) {
      const healthColor =
        drive.healthPct >= 90 ? c.green : drive.healthPct >= 70 ? c.yellow : c.red;
      console.log(`    Health       : ${healthColor(drive.healthPct + "%")}`);
    }
    if (drive.totalWritesTB >= 0) {
      console.log(`    Total Writes : ${c.white(drive.totalWritesTB + " TB")}`);
    }
    if (drive.tempC >= 0) {
      const tempColor = drive.tempC > 50 ? c.red : drive.tempC > 40 ? c.yellow : c.green;
      console.log(`    Temperature  : ${tempColor(drive.tempC + "°C")}`);
    }
    if (drive.flags?.length) {
      drive.flags.forEach((flag) => {
        const sym = drive.status === "fail" || drive.status === "error"
          ? c.red(`    ${SYM_FAIL} `)
          : c.yellow(`    ${SYM_WARN} `);
        console.log(sym + c.dim(flag));
      });
    }
    if (result.drives.length > 1 && i < result.drives.length - 1) {
      console.log("");
    }
  });
  const driveFlags = new Set(result.drives.flatMap((d) => d.flags));
  const extraFlags = result.flags.filter((f) => !driveFlags.has(f));
  if (extraFlags.length) {
    extraFlags.forEach((flag) => {
      console.log(c.yellow(`    ${SYM_WARN} `) + c.dim(flag));
    });
  }
}
function printActivation(c, result, opts) {
  console.log(sectionHeader(c, "Activation"));
  if (result.status === "error") {
    printFlags(c, result);
    return;
  }
  const comparisons = [];
  comparisons.push(
    printCompare(c, "Edition", result.edition, opts.expectEdition, "substring")
  );
  console.log(`    Build Number : ${c.white(result.buildNumber)}`);
  console.log(`    Version      : ${c.white(result.version)}`);
  // Color-code activation status
  let statusColor;
  switch (result.status) {
    case "pass":
      statusColor = c.green;
      break;
    case "warn":
      statusColor = c.yellow;
      break;
    default:
      statusColor = c.red;
  }
  console.log(`    Activation   : ${statusColor(result.activationStatus)}`);
  if (result.slmgrOutput) {
    console.log(`    slmgr        : ${c.dim(result.slmgrOutput)}`);
  }
  printFlags(c, result);
  applyMismatches(result, comparisons);
}
function printDisplay(c, result, opts) {
  console.log(sectionHeader(c, "Display"));
  if (result.status === "error") {
    printFlags(c, result);
    return;
  }
  const comparisons = [];
  comparisons.push(
    printCompare(c, "Resolution", result.resolution, opts.expectResolution, "exact")
  );
  comparisons.push(
    printCompare(c, "Refresh Rate", result.refreshRate, opts.expectRefreshRate, "at-least", " Hz")
  );
  if (result.maxRefreshRate && result.maxRefreshRate !== result.refreshRate) {
    console.log(`    Max Refresh   : ${c.white(result.maxRefreshRate + " Hz")}`);
  }
  if (result.detailedPanelInfo) {
    console.log(`    Panel Mfr    : ${c.white(result.panelManufacturer)}`);
    console.log(`    Panel Model  : ${c.white(result.panelModel)}`);
  } else {
    console.log(c.dim(`    ${SYM_INFO} Detailed panel info unavailable, showing basic display data only.`));
  }
  printFlags(c, result);
  applyMismatches(result, comparisons);
}
function printNetwork(c, result, opts) {
  console.log(sectionHeader(c, "Network"));
  if (result.status === "error") {
    printFlags(c, result);
    return;
  }
  const comparisons = [];
  // Wi-Fi
  const wifiLabel = result.wifiInferred
    ? result.wifiStandard + " (inferred)"
    : result.wifiStandard;
  comparisons.push(
    printCompare(c, "Wi-Fi", wifiLabel, opts.expectWifi, "substring")
  );
  if (result.wifiAdapterName && result.wifiPresent) {
    console.log(`    Adapter      : ${c.white(result.wifiAdapterName)}`);
  }
  // Bluetooth
  const btLabel = result.bluetoothInferred
    ? result.bluetoothDisplay + " (inferred)"
    : result.bluetoothDisplay;
  console.log(`    Bluetooth    : ${c.white(btLabel)}`);
  // Ethernet
  const ethLabel = result.ethernetPresent ? "Present" : "Not detected";
  console.log(`    Ethernet     : ${c.white(ethLabel)}`);
  if (result.ethernetPresent && result.ethernetAdapterName) {
    console.log(`    Eth Adapter  : ${c.white(result.ethernetAdapterName)}`);
  }
  printFlags(c, result);
  applyMismatches(result, comparisons);
}
function printStoragePartitions(c, result, opts) {
  console.log(sectionHeader(c, "Storage Partitions"));
  if (result.status === "error") {
    printFlags(c, result);
    return;
  }
  const comparisons = [];
  // Capacity comparison with ±5% tolerance
  if (opts.expectCapacity != null) {
    const expected = Number(opts.expectCapacity);
    const tolerance = expected * 0.05;
    const match = result.totalPhysicalGB >= (expected - tolerance);
    const pad = "Physical Cap".padEnd(13);
    if (match) {
      console.log(
        `    ${pad}: ${c.white(result.totalPhysicalGB + " GB")}  ${c.green(SYM_PASS + " MATCH")}`
      );
      comparisons.push(true);
    } else {
      console.log(
        `    ${pad}: ${c.white(result.totalPhysicalGB + " GB")}  ${c.red(
          SYM_FAIL + " MISMATCH"
        )}  ${c.dim("(expected: ~" + expected + " GB)")}`
      );
      comparisons.push(false);
    }
  } else {
    console.log(`    Physical Cap : ${c.white(result.totalPhysicalGB + " GB")}`);
  }
  console.log(`    Usable Cap   : ${c.white(result.totalUsableGB + " GB")}`);
  console.log(`    Free Space   : ${c.white(result.totalFreeGB + " GB")}`);
  const pctColor = result.usablePct >= 90 ? c.green : result.usablePct >= 80 ? c.yellow : c.red;
  console.log(`    Usable %     : ${pctColor(result.usablePct + "%")}`);
  // Drive list
  if (result.drives.length > 0) {
    result.drives.forEach((d, i) => {
      const label = result.drives.length > 1 ? `Drive ${i + 1}` : "Drive";
      console.log(`    ${label.padEnd(13)}: ${c.white(`${d.model} (${d.capacityGB} GB)`)}`);
    });
  }
  // Volume list
  if (result.volumes.length > 0) {
    result.volumes.forEach((v) => {
      const lbl = v.label ? ` "${v.label}"` : "";
      console.log(`    ${(v.letter + lbl).padEnd(13)}: ${c.white(`${v.sizeGB} GB total, ${v.freeGB} GB free`)}`);
    });
  }
  // Hidden partitions
  if (result.hiddenPartitions.length > 0 && result.hiddenTotalGB > 0) {
    console.log(c.dim(`    ── Hidden Partitions (${result.hiddenTotalGB} GB total) ──`));
    result.hiddenPartitions.forEach((p) => {
      if (p.sizeGB > 0) {
        console.log(`    ${c.dim(p.type.padEnd(13) + ": " + p.sizeGB + " GB")}`);
      }
    });
  }
  printFlags(c, result);
  applyMismatches(result, comparisons);
}
function printSystemInfo(c, result, opts) {
  console.log(sectionHeader(c, "System / BIOS"));
  if (result.status === "error") {
    printFlags(c, result);
    return;
  }
  console.log(`    Manufacturer : ${c.white(result.manufacturer)}`);
  console.log(`    Model        : ${c.white(result.model)}`);
  if (result.systemFamily) {
    console.log(`    Family       : ${c.white(result.systemFamily)}`);
  }
  // Serial with optional comparison
  const comparisons = [];
  if (opts.expectSerial != null) {
    const detected = result.serialNumber;
    const expected = opts.expectSerial;
    const match = detected.toLowerCase() === expected.toLowerCase();
    const pad = "Serial".padEnd(13);
    if (match) {
      console.log(
        `    ${pad}: ${c.white(detected)}  ${c.green(SYM_PASS + " MATCH")}`
      );
      comparisons.push(true);
    } else {
      console.log(
        `    ${pad}: ${c.white(detected)}  ${c.red(
          SYM_FAIL + " MISMATCH"
        )}  ${c.dim("(expected: " + expected + ")")}`
      );
      comparisons.push(false);
    }
  } else {
    console.log(`    Serial       : ${c.white(result.serialNumber)}`);
  }
  console.log(`    BIOS Version : ${c.white(result.biosVersion)}`);
  console.log(`    BIOS Date    : ${c.white(result.biosReleaseDate)}`);
  console.log(c.dim(`    ${SYM_INFO} Cross-check the serial number against the sticker on the chassis bottom.`));
  applyMismatches(result, comparisons);
}
function printWebcamAudio(c, result) {
  console.log(sectionHeader(c, "Webcam / Audio"));
  if (result.status === "error") {
    printFlags(c, result);
    return;
  }
  // Cameras
  if (result.cameraPresent) {
    result.cameras.forEach((cam, i) => {
      const label = result.cameras.length > 1 ? `Camera ${i + 1}` : "Camera";
      const statusColor = cam.status === "OK" ? c.green : c.red;
      console.log(`    ${label.padEnd(13)}: ${c.white(cam.name)}  ${statusColor(cam.status)}`);
    });
  } else {
    console.log(`    Camera       : ${c.red("Not detected")}`);
  }
  // Audio
  if (result.audioPresent) {
    result.audioDevices.forEach((dev, i) => {
      const label = result.audioDevices.length > 1 ? `Audio ${i + 1}` : "Audio";
      const statusColor = dev.status === "OK" ? c.green : c.red;
      console.log(`    ${label.padEnd(13)}: ${c.white(dev.name)}  ${statusColor(dev.status)}`);
    });
  } else {
    console.log(`    Audio        : ${c.red("Not detected")}`);
  }
  console.log(c.dim(`    ${SYM_INFO} This check confirms the OS sees these devices. Still test the Camera app and a voice recording in person.`));
  printFlags(c, result);
}
function printThermalStress(c, result) {
  console.log(sectionHeader(c, "Thermal Stress Test"));
  if (result.status === "error") {
    printFlags(c, result);
    return;
  }
  console.log(`    Duration     : ${c.white(result.durationSec + "s")} across ${c.white(result.numCores + " cores")}`);
  console.log(`    Data Source  : ${c.white(result.dataSource)}`);
  if (result.peakTempC !== null) {
    const tempColor = result.peakTempC > 90 ? c.red : result.peakTempC > 75 ? c.yellow : c.green;
    console.log(`    Peak Temp    : ${tempColor(result.peakTempC + "\u00b0C")}`);
    if (result.initialTempC !== null) {
      console.log(`    Idle Temp    : ${c.white(result.initialTempC + "\u00b0C")}`);
    }
  }
  if (result.clockSamples.length > 0) {
    const maxClock = Math.max(...result.clockSamples);
    const minClock = Math.min(...result.clockSamples);
    console.log(`    Clock Range  : ${c.white(minClock + " \u2013 " + maxClock + " MHz")}`);
    if (result.baseClockMHz > 0) {
      console.log(`    Rated Max    : ${c.white(result.baseClockMHz + " MHz")}`);
    }
    const throttleColor = result.throttleDetected ? c.red : c.green;
    console.log(`    Throttle     : ${throttleColor(result.throttleDetected ? "Yes (" + result.clockDropPct + "% drop)" : "No")}`);
  }
  printFlags(c, result);
}
function printFlags(c, result) {
  if (!result.flags?.length) return;
  result.flags.forEach((flag) => {
    const sym =
      result.status === "fail" || result.status === "error"
        ? c.red(`    ${SYM_FAIL} `)
        : c.yellow(`    ${SYM_WARN} `);
    console.log(sym + c.dim(flag));
  });
}
function applyMismatches(result, comparisons) {
  const mismatches = comparisons.filter((v) => v === false).length;
  if (mismatches > 0) {
    if (result.status === "pass" || result.status === "warn") {
      result.status = "fail";
    }
    result.flags.push(
      `${mismatches} spec comparison(s) did not match expected values.`
    );
  }
}
function printSummary(c, results) {
  console.log(c.bold.underline.cyan("\n  Summary"));
  console.log("");
  const rows = [
    ["CPU", results.cpu],
    ["RAM", results.ram],
    ["GPU", results.gpu],
    ["Battery", results.battery],
    ["SSD", results.ssd],
    ["Activation", results.activation],
    ["Display", results.display],
    ["Network", results.network],
    ["Partitions", results.partitions],
    ["System Info", results.systemInfo],
    ["Webcam/Audio", results.webcamAudio],
    ["Stress Test", results.stress],
  ];
  for (const [label, r] of rows) {
    if (!r) continue;
    let icon;
    switch (r.status) {
      case "pass":
        icon = c.green(`${SYM_PASS} PASS`);
        break;
      case "warn":
        icon = c.yellow(`${SYM_WARN} WARN`);
        break;
      case "fail":
        icon = c.red(`${SYM_FAIL} FAIL`);
        break;
      case "error":
        icon = c.red(`${SYM_FAIL} ERROR`);
        break;
      case "info":
        icon = c.cyan(`${SYM_INFO} INFO`);
        break;
      default:
        icon = c.dim("?");
    }
    console.log(`    ${icon}  ${c.white(label)}`);
  }
  // Manual test reminder if webcam/audio was checked
  if (results.webcamAudio) {
    console.log(c.yellow(`\n  ${SYM_WARN} Remember to manually test the webcam (Camera app) and mic (Voice Recorder) during the physical inspection.`));
  }
  console.log("");
}
async function runReport(opts = {}) {
  const c = chalk;
  const runAll = opts.full || (!opts.cpu && !opts.ram && !opts.gpu && !opts.battery && !opts.ssd && !opts.activation && !opts.display && !opts.network && !opts.partitions && !opts.systemInfo && !opts.webcamAudio && !opts.stress);
  console.log("");
  console.log(
    c.bold.cyan(" [laptop-check] ") +
      c.dim("  —  hardware health inspector")
  );
  const hasExpectations =
    opts.expectCpu || opts.expectCores || opts.expectThreads ||
    opts.expectRam || opts.expectRamSpeed || opts.expectRamType || opts.expectGpu ||
    opts.expectEdition || opts.expectResolution || opts.expectRefreshRate ||
    opts.expectWifi || opts.expectCapacity || opts.expectSerial;
  if (hasExpectations) {
    console.log(c.dim("  Comparing against expected specs..."));
  }
  const results = {};
  const promises = [];
  if (runAll || opts.cpu) {
    promises.push(
      checkCpu().then((r) => {
        results.cpu = r;
      })
    );
  }
  if (runAll || opts.ram) {
    promises.push(
      checkRam().then((r) => {
        results.ram = r;
      })
    );
  }
  if (runAll || opts.gpu) {
    promises.push(
      checkGpu().then((r) => {
        results.gpu = r;
      })
    );
  }
  if (runAll || opts.battery) {
    promises.push(
      checkBattery().then((r) => {
        results.battery = r;
      })
    );
  }
  if (runAll || opts.ssd) {
    promises.push(
      checkSsd().then((r) => {
        results.ssd = r;
      })
    );
  }
  if (runAll || opts.activation) {
    promises.push(
      checkActivation().then((r) => {
        results.activation = r;
      })
    );
  }
  if (runAll || opts.display) {
    promises.push(
      checkDisplay().then((r) => {
        results.display = r;
      })
    );
  }
  if (runAll || opts.network) {
    promises.push(
      checkNetwork().then((r) => {
        results.network = r;
      })
    );
  }
  if (runAll || opts.partitions) {
    promises.push(
      checkStoragePartitions().then((r) => {
        results.partitions = r;
      })
    );
  }
  if (runAll || opts.systemInfo) {
    promises.push(
      checkSystemInfo().then((r) => {
        results.systemInfo = r;
      })
    );
  }
  if (runAll || opts.webcamAudio) {
    promises.push(
      checkWebcamAudio().then((r) => {
        results.webcamAudio = r;
      })
    );
  }
  console.log("");
  const frames = ["⠋", "⠙", "⠹", "⠸", "⠼", "⠴", "⠦", "⠧", "⠇", "⠏"];
  let i = 0;
  const spinnerInterval = setInterval(() => {
    process.stdout.write(`\r  ${c.cyan(frames[i])} Running hardware checks...`);
    i = (i + 1) % frames.length;
  }, 80);
  await Promise.all(promises);
  clearInterval(spinnerInterval);
  process.stdout.write("\r\x1b[K"); // Clear the spinner line
  if (results.cpu) printCpu(c, results.cpu, opts);
  if (results.ram) printRam(c, results.ram, opts);
  if (results.gpu) printGpu(c, results.gpu, opts);
  if (results.battery) printBattery(c, results.battery);
  if (results.ssd) printSsd(c, results.ssd);
  if (results.activation) printActivation(c, results.activation, opts);
  if (results.display) printDisplay(c, results.display, opts);
  if (results.network) printNetwork(c, results.network, opts);
  if (results.partitions) printStoragePartitions(c, results.partitions, opts);
  if (results.systemInfo) printSystemInfo(c, results.systemInfo, opts);
  if (results.webcamAudio) printWebcamAudio(c, results.webcamAudio);
  // Stress test runs AFTER all other checks and spinner, sequentially (it has its own progress display)
  if (opts.stress && !results.stress) {
    results.stress = await checkThermalStress();
  }
  if (results.stress) printThermalStress(c, results.stress);
  printSummary(c, results);
  if (opts.json) {
    const jsonPath = path.resolve(opts.json);
    const report = {
      generatedAt: new Date().toISOString(),
      machine: process.env.COMPUTERNAME || "unknown",
      expectations: hasExpectations
        ? {
            cpu: opts.expectCpu,
            cores: opts.expectCores,
            threads: opts.expectThreads,
            ram: opts.expectRam,
            ramSpeed: opts.expectRamSpeed,
            ramType: opts.expectRamType,
            gpu: opts.expectGpu,
            edition: opts.expectEdition,
            resolution: opts.expectResolution,
            refreshRate: opts.expectRefreshRate,
            wifi: opts.expectWifi,
            capacity: opts.expectCapacity,
            serial: opts.expectSerial,
          }
        : null,
      results,
    };
    fs.writeFileSync(jsonPath, JSON.stringify(report, null, 2), "utf-8");
    console.log(c.green(`  ${SYM_PASS} JSON report saved to ${jsonPath}\n`));
  }
}
module.exports = { runReport };