const fs = require("fs");
const path = require("path");
const chalk = require("chalk");
const Table = require("cli-table3");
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
const { runPhysicalInspection } = require("./checks/physical-inspection");
const { calculateHealthGrade } = require("./utils/grade");
const {
  SYM_PASS, SYM_FAIL, SYM_WARN, SYM_INFO,
  printRow, sectionDivider, drawBox, colorPct, colorTemp, getSummaryNote,
} = require("./utils/format");

const LABEL_WIDTH = 14;

// ─── Comparison helper ──────────────────────────────────────────
function printCompare(c, label, detected, expected, mode, unit = "") {
  const pad = String(label).padEnd(LABEL_WIDTH);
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
      match = String(detected) === String(expected);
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

// ─── Section printers ───────────────────────────────────────────

function printCpu(c, result, opts) {
  console.log(sectionDivider(c, "CPU"));
  const comparisons = [];
  comparisons.push(printCompare(c, "Model", result.name, opts.expectCpu, "substring"));
  comparisons.push(printCompare(c, "Cores", result.cores, opts.expectCores, "exact"));
  comparisons.push(printCompare(c, "Threads", result.threads, opts.expectThreads, "exact"));
  if (result.maxClockMHz) {
    printRow(c, "Max Clock", result.maxClockMHz, " MHz");
  }
  printFlags(c, result);
  applyMismatches(result, comparisons);
}

function printRam(c, result, opts) {
  console.log(sectionDivider(c, "RAM"));
  const comparisons = [];
  comparisons.push(printCompare(c, "Total", result.totalGB, opts.expectRam, "at-least", " GB"));
  comparisons.push(printCompare(c, "Type", result.ramType, opts.expectRamType, "substring"));
  if (result.modules?.length) {
    const maxSpeed = Math.max(...result.modules.map((m) => m.speedMHz).filter(Boolean));
    comparisons.push(printCompare(c, "Speed", maxSpeed || 0, opts.expectRamSpeed, "at-least", " MHz"));
    result.modules.forEach((m, i) => {
      printRow(c, `Slot ${i + 1}`, `${m.capacityGB} GB @ ${m.speedMHz} MHz ${m.type} \u2014 ${m.manufacturer} ${m.partNumber}`);
    });
  }
  printFlags(c, result);
  applyMismatches(result, comparisons);
}

function printGpu(c, result, opts) {
  console.log(sectionDivider(c, "GPU"));
  const comparisons = [];
  if (result.adapters?.length) {
    if (opts.expectGpu) {
      const anyMatch = result.adapters.some((a) =>
        a.name.toLowerCase().includes(opts.expectGpu.toLowerCase())
      );
      const allNames = result.adapters.map((a) => a.name).join(", ");
      const pad = "GPU Name".padEnd(LABEL_WIDTH);
      if (anyMatch) {
        console.log(`    ${pad}: ${c.white(allNames)}  ${c.green(SYM_PASS + " MATCH")}`);
        comparisons.push(true);
      } else {
        console.log(`    ${pad}: ${c.white(allNames)}  ${c.red(SYM_FAIL + " MISMATCH")}  ${c.dim("(expected: " + opts.expectGpu + ")")}`);
        comparisons.push(false);
      }
    }
    result.adapters.forEach((a, i) => {
      if (!opts.expectGpu) {
        const label = result.adapters.length > 1 ? `Adapter ${i + 1}` : "Name";
        printRow(c, label, a.name);
      }
      printRow(c, "VRAM", a.vramGB, " GB");
      printRow(c, "Driver", a.driverVersion);
      if (result.adapters.length > 1 && i < result.adapters.length - 1) console.log("");
    });
  }
  printFlags(c, result);
  applyMismatches(result, comparisons);
}

function printBattery(c, result) {
  console.log(sectionDivider(c, "Battery"));
  if (result.status === "error") { printFlags(c, result); return; }
  printRow(c, "Design Cap", result.designCapacityMWh, " mWh");
  printRow(c, "Full Charge", result.fullChargeCapMWh, " mWh");
  const hColor = colorPct(c, result.healthPct, 80);
  printRow(c, "Health", result.healthPct, "%", hColor);
  printRow(c, "Cycle Count", result.cycleCount);
  printFlags(c, result);
}

function printSsd(c, result) {
  console.log(sectionDivider(c, "SSD / NVMe"));
  if (result.status === "error" || !result.drives || result.drives.length === 0) {
    printFlags(c, result);
    return;
  }
  result.drives.forEach((drive, i) => {
    if (result.drives.length > 1) console.log(c.dim(`    \u2500\u2500 Drive ${i + 1} \u2500\u2500`));
    printRow(c, "Model", drive.model);
    printRow(c, "Interface", drive.interface);
    if (drive.capacityGB > 0) printRow(c, "Capacity", drive.capacityGB, " GB");
    printRow(c, "Serial", drive.serial);
    if (drive.healthPct >= 0) {
      const hColor = colorPct(c, drive.healthPct, 90);
      printRow(c, "Health", drive.healthPct, "%", hColor);
    }
    if (drive.totalWritesTB >= 0) printRow(c, "Total Writes", drive.totalWritesTB, " TB");
    if (drive.tempC >= 0) {
      const tColor = colorTemp(c, drive.tempC);
      printRow(c, "Temperature", drive.tempC, "\u00b0C", tColor);
    }
    if (drive.flags?.length) {
      drive.flags.forEach((flag) => {
        const sym = drive.status === "fail" || drive.status === "error"
          ? c.red(`    ${SYM_FAIL} `) : c.yellow(`    ${SYM_WARN} `);
        console.log(sym + c.dim(flag));
      });
    }
    if (result.drives.length > 1 && i < result.drives.length - 1) console.log("");
  });
  const driveFlags = new Set(result.drives.flatMap((d) => d.flags));
  const extraFlags = result.flags.filter((f) => !driveFlags.has(f));
  if (extraFlags.length) {
    extraFlags.forEach((flag) => console.log(c.yellow(`    ${SYM_WARN} `) + c.dim(flag)));
  }
}

function printActivation(c, result, opts) {
  console.log(sectionDivider(c, "Activation"));
  if (result.status === "error") { printFlags(c, result); return; }
  const comparisons = [];
  comparisons.push(printCompare(c, "Edition", result.edition, opts.expectEdition, "substring"));
  printRow(c, "Build Number", result.buildNumber);
  printRow(c, "Version", result.version);
  let statusColor;
  switch (result.status) {
    case "pass": statusColor = c.green; break;
    case "warn": statusColor = c.yellow; break;
    default: statusColor = c.red;
  }
  printRow(c, "Activation", result.activationStatus, "", statusColor);
  if (result.slmgrOutput) {
    console.log(`    ${"slmgr".padEnd(LABEL_WIDTH)}: ${c.dim(result.slmgrOutput)}`);
  }
  printFlags(c, result);
  applyMismatches(result, comparisons);
}

function printDisplay(c, result, opts) {
  console.log(sectionDivider(c, "Display"));
  if (result.status === "error") { printFlags(c, result); return; }
  const comparisons = [];
  comparisons.push(printCompare(c, "Resolution", result.resolution, opts.expectResolution, "exact"));
  comparisons.push(printCompare(c, "Refresh Rate", result.refreshRate, opts.expectRefreshRate, "at-least", " Hz"));
  if (result.maxRefreshRate && result.maxRefreshRate !== result.refreshRate) {
    printRow(c, "Max Refresh", result.maxRefreshRate, " Hz");
  }
  if (result.detailedPanelInfo) {
    printRow(c, "Panel Mfr", result.panelManufacturer);
    printRow(c, "Panel Model", result.panelModel);
  } else {
    console.log(c.italic.gray(`    ${SYM_INFO} Detailed panel info unavailable, showing basic display data only.`));
  }
  printFlags(c, result);
  applyMismatches(result, comparisons);
}

function printNetwork(c, result, opts) {
  console.log(sectionDivider(c, "Network"));
  if (result.status === "error") { printFlags(c, result); return; }
  const comparisons = [];
  const wifiLabel = result.wifiInferred ? result.wifiStandard + " (inferred)" : result.wifiStandard;
  comparisons.push(printCompare(c, "Wi-Fi", wifiLabel, opts.expectWifi, "substring"));
  if (result.wifiAdapterName && result.wifiPresent) printRow(c, "Adapter", result.wifiAdapterName);
  const btLabel = result.bluetoothInferred ? result.bluetoothDisplay + " (inferred)" : result.bluetoothDisplay;
  printRow(c, "Bluetooth", btLabel);
  const ethLabel = result.ethernetPresent ? "Present" : "Not detected";
  printRow(c, "Ethernet", ethLabel);
  if (result.ethernetPresent && result.ethernetAdapterName) printRow(c, "Eth Adapter", result.ethernetAdapterName);
  printFlags(c, result);
  applyMismatches(result, comparisons);
}

function printStoragePartitions(c, result, opts) {
  console.log(sectionDivider(c, "Storage Partitions"));
  if (result.status === "error") { printFlags(c, result); return; }
  const comparisons = [];
  if (opts.expectCapacity != null) {
    const expected = Number(opts.expectCapacity);
    const tolerance = expected * 0.05;
    const match = result.totalPhysicalGB >= (expected - tolerance);
    const pad = "Physical Cap".padEnd(LABEL_WIDTH);
    if (match) {
      console.log(`    ${pad}: ${c.white(result.totalPhysicalGB + " GB")}  ${c.green(SYM_PASS + " MATCH")}`);
      comparisons.push(true);
    } else {
      console.log(`    ${pad}: ${c.white(result.totalPhysicalGB + " GB")}  ${c.red(SYM_FAIL + " MISMATCH")}  ${c.dim("(expected: ~" + expected + " GB)")}`);
      comparisons.push(false);
    }
  } else {
    printRow(c, "Physical Cap", result.totalPhysicalGB, " GB");
  }
  printRow(c, "Usable Cap", result.totalUsableGB, " GB");
  printRow(c, "Free Space", result.totalFreeGB, " GB");
  const pColor = colorPct(c, result.usablePct, 90);
  printRow(c, "Usable %", result.usablePct, "%", pColor);
  if (result.drives.length > 0) {
    result.drives.forEach((d, i) => {
      const label = result.drives.length > 1 ? `Drive ${i + 1}` : "Drive";
      printRow(c, label, `${d.model} (${d.capacityGB} GB)`);
    });
  }
  if (result.volumes.length > 0) {
    result.volumes.forEach((v) => {
      const lbl = v.label ? ` "${v.label}"` : "";
      printRow(c, v.letter + lbl, `${v.sizeGB} GB total, ${v.freeGB} GB free`);
    });
  }
  if (result.hiddenPartitions.length > 0 && result.hiddenTotalGB > 0) {
    console.log(c.dim(`    \u2500\u2500 Hidden Partitions (${result.hiddenTotalGB} GB total) \u2500\u2500`));
    result.hiddenPartitions.forEach((p) => {
      if (p.sizeGB > 0) console.log(`    ${c.dim(p.type.padEnd(LABEL_WIDTH) + ": " + p.sizeGB + " GB")}`);
    });
  }
  printFlags(c, result);
  applyMismatches(result, comparisons);
}

function printSystemInfo(c, result, opts) {
  console.log(sectionDivider(c, "System / BIOS"));
  if (result.status === "error") { printFlags(c, result); return; }
  printRow(c, "Manufacturer", result.manufacturer);
  printRow(c, "Model", result.model);
  if (result.systemFamily) printRow(c, "Family", result.systemFamily);
  const comparisons = [];
  if (opts.expectSerial != null) {
    const detected = result.serialNumber;
    const expected = opts.expectSerial;
    const match = detected.toLowerCase() === expected.toLowerCase();
    const pad = "Serial".padEnd(LABEL_WIDTH);
    if (match) {
      console.log(`    ${pad}: ${c.white(detected)}  ${c.green(SYM_PASS + " MATCH")}`);
      comparisons.push(true);
    } else {
      console.log(`    ${pad}: ${c.white(detected)}  ${c.red(SYM_FAIL + " MISMATCH")}  ${c.dim("(expected: " + expected + ")")}`);
      comparisons.push(false);
    }
  } else {
    printRow(c, "Serial", result.serialNumber);
  }
  printRow(c, "BIOS Version", result.biosVersion);
  printRow(c, "BIOS Date", result.biosReleaseDate);
  console.log(c.italic.gray(`    ${SYM_INFO} Cross-check the serial number against the sticker on the chassis bottom.`));
  applyMismatches(result, comparisons);
}

function printWebcamAudio(c, result) {
  console.log(sectionDivider(c, "Webcam / Audio"));
  if (result.status === "error") { printFlags(c, result); return; }
  if (result.cameraPresent) {
    result.cameras.forEach((cam, i) => {
      const label = result.cameras.length > 1 ? `Camera ${i + 1}` : "Camera";
      const statusColor = cam.status === "OK" ? c.green : c.red;
      console.log(`    ${label.padEnd(LABEL_WIDTH)}: ${c.white(cam.name)}  ${statusColor(cam.status)}`);
    });
  } else {
    printRow(c, "Camera", "Not detected", "", c.red);
  }
  if (result.audioPresent) {
    result.audioDevices.forEach((dev, i) => {
      const label = result.audioDevices.length > 1 ? `Audio ${i + 1}` : "Audio";
      const statusColor = dev.status === "OK" ? c.green : c.red;
      console.log(`    ${label.padEnd(LABEL_WIDTH)}: ${c.white(dev.name)}  ${statusColor(dev.status)}`);
    });
  } else {
    printRow(c, "Audio", "Not detected", "", c.red);
  }
  console.log(c.italic.gray(`    ${SYM_INFO} This check confirms the OS sees these devices. Still test the Camera app and a voice recording in person.`));
  printFlags(c, result);
}

function printThermalStress(c, result) {
  console.log(sectionDivider(c, "Thermal Stress Test"));
  if (result.status === "error") { printFlags(c, result); return; }
  printRow(c, "Duration", `${result.durationSec}s across ${result.numCores} cores`);
  printRow(c, "Data Source", result.dataSource);
  if (result.peakTempC !== null) {
    const tColor = result.peakTempC > 90 ? c.red : result.peakTempC > 75 ? c.yellow : c.green;
    printRow(c, "Peak Temp", result.peakTempC, "\u00b0C", tColor);
    if (result.initialTempC !== null) printRow(c, "Idle Temp", result.initialTempC, "\u00b0C");
  }
  if (result.clockSamples.length > 0) {
    const maxClock = Math.max(...result.clockSamples);
    const minClock = Math.min(...result.clockSamples);
    printRow(c, "Clock Range", `${minClock} \u2013 ${maxClock} MHz`);
    if (result.baseClockMHz > 0) printRow(c, "Rated Max", result.baseClockMHz, " MHz");
    const throttleColor = result.throttleDetected ? c.red : c.green;
    printRow(c, "Throttle", result.throttleDetected ? `Yes (${result.clockDropPct}% drop)` : "No", "", throttleColor);
  }
  printFlags(c, result);
}

// ─── Shared helpers ─────────────────────────────────────────────

function printFlags(c, result) {
  if (!result.flags?.length) return;
  result.flags.forEach((flag) => {
    const sym = result.status === "fail" || result.status === "error"
      ? c.red(`    ${SYM_FAIL} `) : c.yellow(`    ${SYM_WARN} `);
    console.log(sym + c.dim(flag));
  });
}

function applyMismatches(result, comparisons) {
  const mismatches = comparisons.filter((v) => v === false).length;
  if (mismatches > 0) {
    if (result.status === "pass" || result.status === "warn") result.status = "fail";
    result.flags.push(`${mismatches} spec comparison(s) did not match expected values.`);
  }
}

function printPhysicalInspection(c, result) {
  console.log(sectionDivider(c, "Physical Inspection"));
  if (!result || !result.items) return;
  result.items.forEach((item) => {
    let statusIcon = c.green(`${SYM_PASS} PASS`);
    if (item.status === "warn") statusIcon = c.yellow(`${SYM_WARN} WARN`);
    if (item.status === "fail") statusIcon = c.red(`${SYM_FAIL} FAIL`);
    if (item.status === "skip") statusIcon = c.dim("SKIP");
    const pad = item.name.padEnd(LABEL_WIDTH + 6);
    const noteStr = item.note ? c.dim(` (${item.note})`) : "";
    console.log(`    ${pad}: ${statusIcon}${noteStr}`);
  });
}

function printHealthGradeBanner(c, health) {
  let colorFn = c.green;
  if (health.grade === "B") colorFn = c.cyan;
  if (health.grade === "C") colorFn = c.yellow;
  if (health.grade === "D") colorFn = c.magenta;
  if (health.grade === "F") colorFn = c.bold.red;

  const lines = [
    c.bold.white("LAPTOP HEALTH GRADE"),
    colorFn(`[ ${health.grade} ]  (${health.score} / 100) — ${health.verdict}`),
  ];
  console.log("\n  " + drawBox(lines, colorFn).split("\n").join("\n  ") + "\n");

  if (health.riskFactors.length > 0) {
    console.log(c.bold.yellow("    Risk / Degradation Factors:"));
    health.riskFactors.forEach((rf) => {
      console.log(`      ${c.red(SYM_FAIL)} ${c.dim(rf)}`);
    });
    console.log("");
  }
}

// ─── Summary table ──────────────────────────────────────────────

function printSummary(c, results) {
  const health = calculateHealthGrade(results);
  results.healthGrade = health;

  printHealthGradeBanner(c, health);

  console.log(sectionDivider(c, "Summary"));
  console.log("");

  const table = new Table({
    chars: {
      top: "\u2500", "top-mid": "\u252c", "top-left": "\u250c", "top-right": "\u2510",
      bottom: "\u2500", "bottom-mid": "\u2534", "bottom-left": "\u2514", "bottom-right": "\u2518",
      left: "\u2502", "left-mid": "\u251c", mid: "\u2500", "mid-mid": "\u253c",
      right: "\u2502", "right-mid": "\u2524", middle: "\u2502",
    },
    style: { head: ["cyan", "bold"], border: ["dim"] },
    colWidths: [22, 12, 36],
    wordWrap: true,
  });

  table.push([c.bold.cyan("Check"), c.bold.cyan("Status"), c.bold.cyan("Notes")]);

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
    ["Physical Inspection", results.physicalInspection],
  ];

  for (const [label, r] of rows) {
    if (!r) continue;
    let icon;
    switch (r.status) {
      case "pass": icon = c.green(`${SYM_PASS} PASS`); break;
      case "warn": icon = c.yellow(`${SYM_WARN} WARN`); break;
      case "fail": icon = c.red(`${SYM_FAIL} FAIL`); break;
      case "error": icon = c.red(`${SYM_FAIL} ERROR`); break;
      case "info": icon = c.cyan(`${SYM_INFO} INFO`); break;
      default: icon = c.dim("?");
    }
    const note = getSummaryNote(label, r);
    table.push([c.white(label), icon, c.dim(note)]);
  }

  console.log(table.toString());

  // Manual test reminder
  if (results.webcamAudio && !results.physicalInspection) {
    console.log(c.italic.gray(`\n  ${SYM_INFO} Tip: Run with --inspect for interactive physical buyer verification (screen, keyboard, hinges).`));
  }
}

// ─── Main report runner ─────────────────────────────────────────

async function runReport(opts = {}) {
  const c = chalk;
  const results = {};

  // Run physical inspection first if requested
  if (opts.inspect) {
    const physicalRes = await runPhysicalInspection();
    results.physicalInspection = physicalRes;
  }

  const runAll = opts.full || (!opts.cpu && !opts.ram && !opts.gpu && !opts.battery && !opts.ssd && !opts.activation && !opts.display && !opts.network && !opts.partitions && !opts.systemInfo && !opts.webcamAudio && !opts.stress);

  const hasExpectations =
    opts.expectCpu || opts.expectCores || opts.expectThreads ||
    opts.expectRam || opts.expectRamSpeed || opts.expectRamType || opts.expectGpu ||
    opts.expectEdition || opts.expectResolution || opts.expectRefreshRate ||
    opts.expectWifi || opts.expectCapacity || opts.expectSerial;

  const promises = [];

  if (runAll || opts.cpu)        promises.push(checkCpu().then((r) => { results.cpu = r; }));
  if (runAll || opts.ram)        promises.push(checkRam().then((r) => { results.ram = r; }));
  if (runAll || opts.gpu)        promises.push(checkGpu().then((r) => { results.gpu = r; }));
  if (runAll || opts.battery)    promises.push(checkBattery().then((r) => { results.battery = r; }));
  if (runAll || opts.ssd)        promises.push(checkSsd().then((r) => { results.ssd = r; }));
  if (runAll || opts.activation) promises.push(checkActivation().then((r) => { results.activation = r; }));
  if (runAll || opts.display)    promises.push(checkDisplay().then((r) => { results.display = r; }));
  if (runAll || opts.network)    promises.push(checkNetwork().then((r) => { results.network = r; }));
  if (runAll || opts.partitions) promises.push(checkStoragePartitions().then((r) => { results.partitions = r; }));
  if (runAll || opts.systemInfo) promises.push(checkSystemInfo().then((r) => { results.systemInfo = r; }));
  if (runAll || opts.webcamAudio) promises.push(checkWebcamAudio().then((r) => { results.webcamAudio = r; }));

  // Spinner
  console.log("");
  const frames = ["\u280b", "\u2819", "\u2839", "\u2838", "\u283c", "\u2834", "\u2826", "\u2827", "\u2807", "\u280f"];
  let i = 0;
  const spinnerInterval = setInterval(() => {
    process.stdout.write(`\r  ${c.cyan(frames[i])} Running hardware checks...`);
    i = (i + 1) % frames.length;
  }, 80);

  await Promise.all(promises);
  clearInterval(spinnerInterval);
  process.stdout.write("\r\x1b[K");

  // ── Header box ──
  const modelName = results.systemInfo?.model || "";
  const mfr = results.systemInfo?.manufacturer || "";
  let machineLabel = "";
  if (modelName && modelName !== "Unknown") {
    if (mfr && mfr !== "Unknown" && !modelName.toLowerCase().startsWith(mfr.toLowerCase())) {
      machineLabel = `${mfr} ${modelName}`;
    } else {
      machineLabel = modelName;
    }
  }

  const headerLines = [];
  if (machineLabel) {
    headerLines.push(c.bold.white(machineLabel));
    headerLines.push(c.dim("Hardware Inspection Report"));
  } else {
    headerLines.push(c.bold.white("laptop-check"));
    headerLines.push(c.dim("Hardware Inspection Report"));
  }
  if (hasExpectations) {
    headerLines.push(c.cyan("Comparing against expected specs..."));
  }

  console.log("\n  " + drawBox(headerLines, c.cyan).split("\n").join("\n  "));

  // ── Print sections ──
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
  if (results.physicalInspection) printPhysicalInspection(c, results.physicalInspection);

  // Stress test runs sequentially after all other checks
  if (opts.stress && !results.stress) {
    results.stress = await checkThermalStress();
  }
  if (results.stress) printThermalStress(c, results.stress);

  // ── Summary ──
  printSummary(c, results);

  // ── JSON export ──
  if (opts.json) {
    const jsonPath = path.resolve(opts.json);
    const report = {
      generatedAt: new Date().toISOString(),
      machine: process.env.COMPUTERNAME || "unknown",
      expectations: hasExpectations
        ? {
            cpu: opts.expectCpu, cores: opts.expectCores, threads: opts.expectThreads,
            ram: opts.expectRam, ramSpeed: opts.expectRamSpeed, ramType: opts.expectRamType,
            gpu: opts.expectGpu, edition: opts.expectEdition,
            resolution: opts.expectResolution, refreshRate: opts.expectRefreshRate,
            wifi: opts.expectWifi, capacity: opts.expectCapacity, serial: opts.expectSerial,
          }
        : null,
      results,
    };
    fs.writeFileSync(jsonPath, JSON.stringify(report, null, 2), "utf-8");
    console.log(c.green(`  ${SYM_PASS} JSON report saved to ${jsonPath}\n`));
  }
}

module.exports = { runReport };