#!/usr/bin/env node
const { Command } = require("commander");
const { runReport } = require("../src/report");
const { loadProfile } = require("../src/utils/profile");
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
  .option("--full", "Run all checks (default)")
  .option("--expect-cpu <model>", "Expected CPU model substring (case-insensitive)")
  .option("--expect-cores <n>", "Expected physical core count (exact match)", parseInt)
  .option("--expect-threads <n>", "Expected logical thread count (exact match)", parseInt)
  .option("--expect-ram <gb>", "Minimum expected total RAM in GB (at-least)", parseInt)
  .option("--expect-ram-speed <mhz>", "Minimum expected RAM speed in MHz (at-least)", parseInt)
  .option("--expect-ram-type <type>", "Expected RAM type e.g. DDR4, DDR5 (case-insensitive substring)")
  .option("--expect-gpu <name>", "Expected GPU name substring (case-insensitive)")
  .option("--expect-edition <edition>", "Expected Windows edition substring e.g. \"Windows 11 Pro\" (case-insensitive)")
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
    const options = {
      cpu: opts.cpu || false,
      ram: opts.ram || false,
      gpu: opts.gpu || false,
      battery: opts.battery || false,
      ssd: opts.ssd || false,
      activation: opts.activation || false,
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
    };
    try {
      await runReport(options);
    } catch (err) {
      console.error(`\nFatal error: ${err.message}\n`);
      process.exit(1);
    }
  });
program.parse();