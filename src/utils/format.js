const chalk = require("chalk");

const SYM_PASS = "\u2713";
const SYM_FAIL = "\u2717";
const SYM_WARN = "\u26A0";
const SYM_INFO = "\u2139";

const LABEL_WIDTH = 14;

/**
 * Get terminal width, with fallback for piped output.
 */
function getTermWidth() {
  return process.stdout.columns || 60;
}

/**
 * Format a label-value pair with consistent padding.
 * @param {string} label - The field label
 * @param {string|number} value - The field value
 * @param {string} [unit] - Optional unit suffix (e.g. " GB", " MHz")
 * @returns {string} Formatted "    Label        : Value" string
 */
function fmtRow(label, value, unit = "") {
  return `    ${String(label).padEnd(LABEL_WIDTH)}: ${String(value)}${unit}`;
}

/**
 * Print a formatted row with chalk coloring on the value.
 */
function printRow(c, label, value, unit = "", colorFn) {
  const valStr = String(value) + unit;
  const colored = colorFn ? colorFn(valStr) : c.white(valStr);
  console.log(`    ${String(label).padEnd(LABEL_WIDTH)}: ${colored}`);
}

/**
 * Create a section divider line.
 * e.g. "  ── CPU ──────────────────────────────"
 */
function sectionDivider(c, title) {
  const w = Math.max(getTermWidth() - 4, 30); // leave 2 chars margin each side
  const prefix = "\u2500\u2500 ";
  const titleStr = ` ${title} `;
  const remaining = w - prefix.length - titleStr.length;
  const tail = "\u2500".repeat(Math.max(remaining, 3));
  return `\n  ${c.dim(prefix)}${c.bold.white(titleStr)}${c.dim(tail)}`;
}

/**
 * Create a bordered box around text lines (hand-drawn, no dependency).
 * @param {string[]} lines - Lines of text to box
 * @param {Function} borderColor - Chalk color function for the border
 * @param {string} [align] - "center" or "left"
 */
function drawBox(lines, borderColor, align = "center") {
  // Strip ANSI codes for width calculation
  const stripAnsi = (s) => s.replace(/\x1b\[[0-9;]*m/g, "");
  const maxLen = Math.max(...lines.map((l) => stripAnsi(l).length));
  const width = maxLen + 2; // 1 space padding each side

  const top = borderColor("\u250C" + "\u2500".repeat(width) + "\u2510");
  const bottom = borderColor("\u2514" + "\u2500".repeat(width) + "\u2518");

  const boxed = lines.map((line) => {
    const visible = stripAnsi(line).length;
    let padded;
    if (align === "center") {
      const totalPad = width - visible;
      const left = Math.floor(totalPad / 2);
      const right = totalPad - left;
      padded = " ".repeat(left) + line + " ".repeat(right);
    } else {
      padded = " " + line + " ".repeat(width - visible - 1);
    }
    return borderColor("\u2502") + padded + borderColor("\u2502");
  });

  return [top, ...boxed, bottom].join("\n");
}

/**
 * Color a percentage value based on a threshold.
 * Green if above threshold, yellow if within 10% of threshold, red if below.
 */
function colorPct(c, value, threshold) {
  const num = Number(value);
  if (num >= threshold) return c.green;
  if (num >= threshold * 0.9) return c.yellow;
  return c.red;
}

/**
 * Color a temperature value.
 * Green under 40°C, yellow 40-50°C, red above 50°C.
 */
function colorTemp(c, tempC) {
  if (tempC > 50) return c.red;
  if (tempC > 40) return c.yellow;
  return c.green;
}

/**
 * Get a one-line summary note for a check result, for the summary table.
 */
function getSummaryNote(name, result) {
  if (!result) return "";
  if (result.status === "error") {
    const msg = result.flags?.[0] || "Error during check";
    return msg.length > 38 ? msg.slice(0, 35) + "..." : msg;
  }

  switch (name) {
    case "CPU":
      return result.name || "";
    case "RAM":
      return result.totalGB ? `${result.totalGB} GB ${result.ramType || ""}`.trim() : "";
    case "GPU":
      return result.adapters?.[0]?.name || "";
    case "Battery":
      if (result.healthPct != null) {
        const parts = [`Health ${result.healthPct}%`];
        if (result.cycleCount) parts.push(`${result.cycleCount} cycles`);
        return parts.join(", ");
      }
      return "";
    case "SSD":
      if (result.drives?.length) {
        return result.drives.map((d) => {
          const parts = [d.model];
          if (d.healthPct >= 0) parts.push(`${d.healthPct}%`);
          return parts.join(" ");
        }).join("; ");
      }
      return "";
    case "Activation":
      return result.activationStatus || "";
    case "Display":
      return result.resolution ? `${result.resolution} @ ${result.refreshRate}Hz` : "";
    case "Network":
      return result.wifiStandard || "";
    case "Partitions":
      return result.totalPhysicalGB ? `${result.totalPhysicalGB} GB (${result.usablePct}% usable)` : "";
    case "System Info": {
      if (!result.model) return "";
      const mfr = result.manufacturer || "";
      if (mfr && mfr !== "Unknown" && !result.model.toLowerCase().startsWith(mfr.toLowerCase())) {
        return `${mfr} ${result.model}`;
      }
      return result.model;
    }
    case "Webcam/Audio":
      if (result.cameraPresent && result.audioPresent) return "Camera & Audio OK";
      if (!result.cameraPresent) return "No camera detected";
      return "";
    case "Stress Test":
      if (result.throttleDetected) return `Throttle detected (${result.clockDropPct}% drop)`;
      if (result.peakTempC != null) return `Peak ${result.peakTempC}\u00b0C, no throttle`;
      return "No throttle detected";
    case "Physical Inspection":
      if (!result.items?.length) return "";
      const passed = result.items.filter((i) => i.status === "pass").length;
      return `${passed}/${result.items.length} items passed`;
    default:
      return result.flags?.[0] || "";
  }
}

module.exports = {
  SYM_PASS,
  SYM_FAIL,
  SYM_WARN,
  SYM_INFO,
  LABEL_WIDTH,
  getTermWidth,
  fmtRow,
  printRow,
  sectionDivider,
  drawBox,
  colorPct,
  colorTemp,
  getSummaryNote,
};
