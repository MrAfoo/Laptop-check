#!/usr/bin/env node
const { Command } = require("commander");
const { runReport } = require("../src/report");
const { loadProfile } = require("../src/utils/profile");
const { checkForUpdate, printUpdateNotice } = require("../src/utils/checkUpdate");
const pkg = require("../package.json");
const program = new Command();
program
  .name("laptop-check")
  .description(
    "Verify a used Windows laptop's real hardware specs and health — " +
      "replaces CrystalDiskInfo, CPU-Z, GPU-Z, and BatteryInfoView."
  )
  .version(pkg.version)
  .option("--cpu", "Run the CPU check only")
  .option("--ram", "Run the RAM check only")
  .option("--gpu", "Run the GPU check only")
  .option("--battery", "Run the battery health check only")
  .option("--ssd", "Run the SSD/NVMe health check only")
  .option("--activation", "Run the Windows activation check only")
  .option("--display", "Run the display check only")
  .option("--network", "Run the network adapter check only")
  .option("--partitions", "Run the storage partitions check only")
  .option("--system-info", "Run the system/BIOS info check only")
  .option("--webcam-audio", "Run the webcam and audio device check only")
  .option("--stress", "Run a 30-second CPU thermal stress test (opt-in, not included in --full)")
  .option("--inspect", "Run interactive step-by-step physical buyer inspection wizard")
  .option("--full", "Run all checks (default, excludes --stress)")
  .option("--expect-cpu <model>", "Expected CPU model substring (case-insensitive)")
  .option("--expect-cores <n>", "Expected physical core count (exact match)", parseInt)
  .option("--expect-threads <n>", "Expected logical thread count (exact match)", parseInt)
  .option("--expect-ram <gb>", "Minimum expected total RAM in GB (at-least)", parseInt)
  .option("--expect-ram-speed <mhz>", "Minimum expected RAM speed in MHz (at-least)", parseInt)
  .option("--expect-ram-type <type>", "Expected RAM type e.g. DDR4, DDR5 (case-insensitive substring)")
  .option("--expect-gpu <name>", "Expected GPU name substring (case-insensitive)")
  .option("--expect-edition <edition>", "Expected Windows edition substring e.g. \"Windows 11 Pro\" (case-insensitive)")
  .option("--expect-resolution <res>", "Expected display resolution e.g. \"1920x1080\" (exact match)")
  .option("--expect-refresh-rate <hz>", "Minimum expected refresh rate in Hz (at-least)", parseInt)
  .option("--expect-wifi <standard>", "Expected Wi-Fi standard substring e.g. \"Wi-Fi 6\" (case-insensitive)")
  .option("--expect-capacity <gb>", "Expected physical storage capacity in GB (±5% tolerance)", parseInt)
  .option("--expect-serial <serial>", "Expected serial number / service tag (case-insensitive exact match)")
  .option("--no-update-check", "Disable checking for newer versions on npm")
  .option(
    "--profile <name>",
    "Load expected specs from profiles/<name>.json (individual --expect-* flags override)"
  )
  .option("--json <path>", "Write a JSON report to the specified file path")
  .action(async (opts) => {
    let profileExpect = {};
    if (opts.profile) {
      try {
        profileExpect = loadProfile(opts.profile);
      } catch (err) {
        console.error(`\nError loading profile: ${err.message}\n`);
        process.exit(1);
      }
    }

    // Start update check early (non-blocking)
    let updatePromise = null;
    if (!process.pkg && !opts.noUpdateCheck) {
      updatePromise = checkForUpdate();
    }

    const options = {
      cpu: opts.cpu || false,
      ram: opts.ram || false,
      gpu: opts.gpu || false,
      battery: opts.battery || false,
      ssd: opts.ssd || false,
      activation: opts.activation || false,
      display: opts.display || false,
      network: opts.network || false,
      partitions: opts.partitions || false,
      systemInfo: opts.systemInfo || false,
      webcamAudio: opts.webcamAudio || false,
      stress: opts.stress || false,
      inspect: opts.inspect || false,
      full: opts.full || false,
      json: opts.json || undefined,
      expectCpu: opts.expectCpu ?? profileExpect.cpu ?? undefined,
      expectCores: opts.expectCores ?? profileExpect.cores ?? undefined,
      expectThreads: opts.expectThreads ?? profileExpect.threads ?? undefined,
      expectRam: opts.expectRam ?? profileExpect.ram ?? undefined,
      expectRamSpeed: opts.expectRamSpeed ?? profileExpect.ramSpeed ?? undefined,
      expectRamType: opts.expectRamType ?? profileExpect.ramType ?? undefined,
      expectGpu: opts.expectGpu ?? profileExpect.gpu ?? undefined,
      expectEdition: opts.expectEdition ?? profileExpect.edition ?? undefined,
      expectResolution: opts.expectResolution ?? profileExpect.resolution ?? undefined,
      expectRefreshRate: opts.expectRefreshRate ?? profileExpect.refreshRate ?? undefined,
      expectWifi: opts.expectWifi ?? profileExpect.wifi ?? undefined,
      expectCapacity: opts.expectCapacity ?? profileExpect.capacity ?? undefined,
      expectSerial: opts.expectSerial ?? profileExpect.serial ?? undefined,
    };
    try {
      await runReport(options);

      if (updatePromise) {
        const updateInfo = await updatePromise;
        if (updateInfo) {
          printUpdateNotice(updateInfo);
        }
      }
    } catch (err) {
      console.error(`\nFatal error: ${err.message}\n`);
      process.exit(1);
    }
  });
program.parse();