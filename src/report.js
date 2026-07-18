const fs = require("fs");
const path = require("path");
const chalk = require("chalk");
const { checkCpu } = require("./checks/cpu");
const { checkRam } = require("./checks/ram");
const { checkGpu } = require("./checks/gpu");
const { checkBattery } = require("./checks/battery");
const { checkSsd } = require("./checks/ssd");
const { checkActivation } = require("./checks/activation");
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
      default:
        icon = c.dim("?");
    }
    console.log(`    ${icon}  ${c.white(label)}`);
  }
  console.log("");
}
async function runReport(opts = {}) {
  const c = chalk;
  const runAll = opts.full || (!opts.cpu && !opts.ram && !opts.gpu && !opts.battery && !opts.ssd && !opts.activation);
  console.log("");
  console.log(
    c.bold.cyan(" [laptop-check] ") +
      c.dim("  —  hardware health inspector")
  );
  const hasExpectations =
    opts.expectCpu || opts.expectCores || opts.expectThreads ||
    opts.expectRam || opts.expectRamSpeed || opts.expectRamType || opts.expectGpu ||
    opts.expectEdition;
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
          }
        : null,
      results,
    };
    fs.writeFileSync(jsonPath, JSON.stringify(report, null, 2), "utf-8");
    console.log(c.green(`  ${SYM_PASS} JSON report saved to ${jsonPath}\n`));
  }
}
module.exports = { runReport };