const os = require("os");
const { Worker, isMainThread } = require("worker_threads");
const { runPowershellJson } = require("../utils/powershell");
const {
  CPU_TEMP_UNDER_LOAD_MAX_C,
  STRESS_CLOCK_DROP_PCT,
  STRESS_DURATION_SEC,
} = require("../utils/thresholds");

const chalk = require("chalk");

// Worker thread code — runs a tight busy-loop
const WORKER_CODE = `
const { parentPort } = require('worker_threads');
function busyLoop() {
  const end = Date.now() + 30000;
  while (Date.now() < end) {
    for (let i = 0; i < 1e6; i++) {
      Math.sqrt(i * Math.random());
    }
  }
}
busyLoop();
parentPort.postMessage('done');
`;

/**
 * Attempt to read CPU temperature from MSAcpi_ThermalZoneTemperature.
 * Returns temperature in Celsius or null if unavailable.
 */
async function readThermalTemp() {
  try {
    const data = await runPowershellJson(
      "Get-CimInstance MSAcpi_ThermalZoneTemperature -Namespace root/wmi | Select-Object CurrentTemperature"
    );
    if (data.length > 0 && data[0].CurrentTemperature) {
      // WMI returns temperature in tenths of Kelvin
      const tempC = +(data[0].CurrentTemperature / 10 - 273.15).toFixed(1);
      if (tempC > 0 && tempC < 150) {
        return tempC;
      }
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Read current CPU clock speed in MHz.
 */
async function readClockSpeed() {
  try {
    const data = await runPowershellJson(
      "Get-CimInstance Win32_Processor | Select-Object CurrentClockSpeed, MaxClockSpeed"
    );
    if (data.length > 0) {
      return {
        current: data[0].CurrentClockSpeed || 0,
        max: data[0].MaxClockSpeed || 0,
      };
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Spawns one worker per logical CPU core, each running a CPU-bound busy loop.
 * Workers are automatically cleaned up after the duration or on Ctrl+C.
 */
function spawnStressWorkers(durationSec) {
  const numCores = os.cpus().length;
  const workers = [];

  for (let i = 0; i < numCores; i++) {
    const worker = new Worker(WORKER_CODE, { eval: true });
    workers.push(worker);
  }

  // Ensure cleanup on process exit / Ctrl+C
  const cleanup = () => {
    workers.forEach((w) => {
      try {
        w.terminate();
      } catch {}
    });
  };

  process.on("SIGINT", cleanup);
  process.on("exit", cleanup);

  return { workers, cleanup, numCores };
}

async function checkThermalStress() {
  const c = chalk;
  const durationSec = STRESS_DURATION_SEC;

  console.log("");
  console.log(
    c.yellow(
      `  ${"\u26A0"} Running ${durationSec}-second CPU stress test — laptop may become warm and fans will spin up. This is expected.`
    )
  );

  try {
    // Check if direct thermal reading is available before we start
    const initialTemp = await readThermalTemp();
    const hasThermalSensor = initialTemp !== null;
    const initialClock = await readClockSpeed();

    // Spawn stress workers
    const { workers, cleanup, numCores } = spawnStressWorkers(durationSec);

    // Monitor during the stress test
    const samples = [];
    const tempSamples = [];
    const sampleIntervalMs = 5000;
    const totalSamples = Math.floor((durationSec * 1000) / sampleIntervalMs);

    // Progress display
    const frames = ["⠋", "⠙", "⠹", "⠸", "⠼", "⠴", "⠦", "⠧", "⠇", "⠏"];
    let frameIdx = 0;
    const spinnerInterval = setInterval(() => {
      const elapsed = Math.min(
        samples.length * (sampleIntervalMs / 1000),
        durationSec
      );
      process.stdout.write(
        `\r  ${c.cyan(frames[frameIdx])} Stress test: ${elapsed}s / ${durationSec}s — ${numCores} cores loaded...`
      );
      frameIdx = (frameIdx + 1) % frames.length;
    }, 80);

    for (let s = 0; s < totalSamples; s++) {
      await new Promise((r) => setTimeout(r, sampleIntervalMs));
      const clock = await readClockSpeed();
      if (clock) samples.push(clock);

      if (hasThermalSensor) {
        const temp = await readThermalTemp();
        if (temp !== null) tempSamples.push(temp);
      }
    }

    // Stop workers
    cleanup();
    clearInterval(spinnerInterval);
    process.stdout.write("\r\x1b[K"); // Clear spinner line

    // Wait briefly for workers to actually terminate
    await Promise.all(
      workers.map(
        (w) =>
          new Promise((r) => {
            w.on("exit", r);
            setTimeout(r, 1000); // Safety timeout
          })
      )
    );

    // Analyze results
    const flags = [];
    let status = "pass";

    let dataSource = "No thermal data available on this system";
    let peakTempC = null;
    let throttleDetected = false;
    let clockDropPct = 0;

    // Analyze temperature if we got readings
    if (tempSamples.length > 0) {
      dataSource = "Direct thermal sensor";
      peakTempC = Math.max(...tempSamples);

      if (peakTempC > CPU_TEMP_UNDER_LOAD_MAX_C) {
        status = "fail";
        flags.push(
          `Peak temperature ${peakTempC}°C exceeds threshold (${CPU_TEMP_UNDER_LOAD_MAX_C}°C). Possible dried thermal paste or blocked vents.`
        );
      }
    }

    // Analyze clock speed behavior (always useful even with temp data)
    if (samples.length >= 2) {
      const maxClockSeen = Math.max(...samples.map((s) => s.current));
      const minClockSeen = Math.min(...samples.map((s) => s.current));
      const ratedMax = initialClock?.max || samples[0]?.max || maxClockSeen;

      if (ratedMax > 0 && minClockSeen > 0) {
        clockDropPct = +((1 - minClockSeen / maxClockSeen) * 100).toFixed(1);

        // Check for sustained throttling (clock stays low for >10 seconds = >2 consecutive samples at 5s interval)
        let consecutiveLow = 0;
        const dropThreshold = maxClockSeen * (1 - STRESS_CLOCK_DROP_PCT / 100);

        for (const sample of samples) {
          if (sample.current < dropThreshold) {
            consecutiveLow++;
          } else {
            consecutiveLow = 0;
          }
        }

        // >2 consecutive low samples = >10 seconds sustained drop
        if (consecutiveLow >= 2 && clockDropPct >= STRESS_CLOCK_DROP_PCT) {
          throttleDetected = true;
          if (status !== "fail") status = "warn";
          flags.push(
            `Clock speed dropped ${clockDropPct}% during sustained load (${maxClockSeen} → ${minClockSeen} MHz). Likely thermal throttling.`
          );
        }
      }

      // Set data source if no temp was available
      if (!hasThermalSensor) {
        dataSource = "Clock speed inference";
      }
    }

    return {
      status,
      dataSource,
      hasThermalSensor,
      peakTempC,
      initialTempC: initialTemp,
      throttleDetected,
      clockDropPct,
      clockSamples: samples.map((s) => s.current),
      tempSamples,
      numCores,
      durationSec,
      baseClockMHz: initialClock?.max || 0,
      flags,
      raw: { samples, tempSamples, initialClock },
    };
  } catch (err) {
    return {
      status: "error",
      dataSource: "Error",
      hasThermalSensor: false,
      peakTempC: null,
      initialTempC: null,
      throttleDetected: false,
      clockDropPct: 0,
      clockSamples: [],
      tempSamples: [],
      numCores: 0,
      durationSec,
      baseClockMHz: 0,
      flags: [`Thermal stress test failed: ${err.message}`],
      raw: null,
    };
  }
}

module.exports = { checkThermalStress };
