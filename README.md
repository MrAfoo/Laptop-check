# 💻 laptop-check

[![NPM Version](https://img.shields.io/npm/v/laptop-check.svg)](https://www.npmjs.com/package/laptop-check)
[![GitHub Repository](https://img.shields.io/badge/GitHub-Repository-blue?logo=github)](https://github.com/MrAfoo/Laptop-check)

> A zero-dependency CLI tool to verify a used Windows laptop's real hardware specs (CPU, RAM, GPU), health (Battery wear, SSD SMART data), and Windows activation status. Run it instantly via `npx`, or compile it to a standalone `.exe` for 100% offline usage on a USB stick.

---

## Why?

When buying a used laptop you want to verify that the seller's claims match reality. Is the CPU actually an i7? How much RAM is really installed? Is the dedicated GPU alive? How degraded is the battery?

`laptop-check` answers all of those questions with a single command — no GUI tools to download, no clicking through tabs. Just run it and get a colour-coded pass/fail report. It also checks whether Windows is genuinely activated, so you won't be stuck with nag screens or missing personalization options.

## Quick Start

```bash
# Run directly with npx (Node 18+ required)
npx laptop-check

# Or install globally
npm install -g laptop-check
laptop-check
```

> **Windows only.** This tool uses PowerShell and WMI queries that are only available on Windows. The package will refuse to install on macOS / Linux.

## Usage

```
laptop-check [options]

Options:
  --cpu                     Run the CPU check only
  --ram                     Run the RAM check only
  --gpu                     Run the GPU check only
  --battery                 Run the battery health check only
  --ssd                     Run the SSD/NVMe health check only
  --activation              Run the Windows activation check only
  --full                    Run all checks (default)
  --expect-cpu <model>      Expected CPU model substring (case-insensitive)
  --expect-cores <n>        Expected physical core count (exact match)
  --expect-threads <n>      Expected logical thread count (exact match)
  --expect-ram <gb>         Minimum expected total RAM in GB (at-least)
  --expect-ram-speed <mhz>  Minimum expected RAM speed in MHz (at-least)
  --expect-ram-type <type>  Expected RAM type e.g. DDR4, DDR5 (case-insensitive substring)
  --expect-gpu <name>       Expected GPU name substring (case-insensitive)
  --expect-edition <edition> Expected Windows edition substring (case-insensitive)
  --profile <name>          Load expected specs from profiles/<name>.json
  --json <path>             Write a JSON report to the specified file path
  -V, --version             Output the version number
  -h, --help                Display help for command
```

### Examples

```bash
# Full hardware report
laptop-check

# CPU and RAM only
laptop-check --cpu --ram

# Full check + save JSON report
laptop-check --full --json report.json

# Verify the seller claims it's an i7-10750H with 6 cores, 12 threads, 16 GB RAM
laptop-check --cpu --ram --expect-cpu "i7-10750H" --expect-cores 6 --expect-threads 12 --expect-ram 16

# Use a saved profile instead of typing all flags
laptop-check --full --profile dell-3550

# Override a single value from the profile
laptop-check --full --profile dell-3550 --expect-ram 32

# Check only activation status
laptop-check --activation

# Verify seller claims it's Windows 11 Pro
laptop-check --activation --expect-edition "Windows 11 Pro"
```

### Example Output (with spec comparison)

```
 💻 laptop-check   —  hardware health inspector
  Comparing against expected specs...

  CPU
    Model        : Intel(R) Core(TM) i5-6200U CPU @ 2.30GHz  ✗ MISMATCH  (expected: i7-10750H)
    Cores        : 2  ✗ MISMATCH  (expected: 6)
    Threads      : 4  ✗ MISMATCH  (expected: 12)
    Max Clock    : 2400 MHz

  RAM
    Total        : 20 GB  ✓ MATCH
    Type         : DDR4  ✓ MATCH
    Speed        : 2133 MHz  ✗ MISMATCH  (expected: 2933 MHz)
    Slot 1       : 16 GB @ 2133 MHz DDR4 — Hynix/Hyundai HMA82GS6MFR8N-TF
    Slot 2       : 4 GB @ 2133 MHz DDR4 — Samsung M471A5143EB0-CPB

  GPU
    GPU Name     : Intel(R) HD Graphics 520  ✗ MISMATCH  (expected: Quadro P620)
    VRAM         : 1 GB
    Driver       : 31.0.101.2111

  Battery
    Design Cap   : 32560 mWh
    Full Charge  : 10774 mWh
    Health       : 33.1%
    Cycle Count  : 537
    ✗ Battery health is 33.1% (threshold: 80%). The battery may need replacement.
    ✗ Battery cycle count is 537 (threshold: 200). High wear detected.

  SSD / NVMe
    ── Drive 1 ──
    Model        : SAMSUNG MZVLB512HBJQ-000L7
    Interface    : NVMe
    Capacity     : 512 GB
    Serial       : S4ENNF0M123456
    Health       : 98%
    Total Writes : 8.52 TB
    Temperature  : 42°C

  Activation
    Edition      : Windows 10 Pro  ✓ MATCH
    Build Number : 19045
    Version      : 10.0.19045
    Activation   : Activated
    slmgr        : The machine is permanently activated.

  Summary

    ✗ FAIL  CPU
    ✗ FAIL  RAM
    ✗ FAIL  GPU
    ✗ FAIL  Battery
    ✓ PASS  SSD
    ✓ PASS  Activation
```

> When no `--expect-*` flags are provided, fields display raw values without MATCH/MISMATCH annotations.

## Red-Flag Thresholds

The tool flags potential problems using these thresholds (configurable in `src/utils/thresholds.js`):

| Component | Metric | Red Flag Threshold |
|-----------|--------|-------------------|
| Battery | Health % | Below **80%** |
| Battery | Cycle Count | Above **200** |
| GPU | Adapter Name | Contains "Microsoft Basic Display Adapter" |
| SSD *(v2)* | Health % | Below **90%** |
| SSD *(v2)* | Total Writes | Above **10 TB** |
| SSD *(v2)* | Temperature | Above **50°C** |
| CPU *(v2)* | Temp under load | Above **90°C** |
| Activation | LicenseStatus | **0** (Unlicensed) or **5** (Notification/Non-Genuine) → ✗ RED FLAG |
| Activation | LicenseStatus | **2**, **3**, or **6** (Grace Periods) → ⚠ WARNING |

## What Each Check Does

### CPU (`--cpu`)
- Queries `Win32_Processor` via WMI
- Reports: model name, physical cores, logical threads, max clock speed
- With `--expect-cpu`: case-insensitive substring match against detected model
- With `--expect-cores` / `--expect-threads`: exact match (wrong count = different CPU)

### RAM (`--ram`)
- Queries `Win32_PhysicalMemory` via WMI
- Reports: total installed RAM, generation (DDR3/DDR4/DDR5), and per-slot breakdown (capacity, speed, manufacturer, part number)
- With `--expect-ram`: at-least comparison (detected ≥ expected = pass)
- With `--expect-ram-speed`: at-least comparison (seller under-promising is fine)
- With `--expect-ram-type`: case-insensitive substring match (e.g. "DDR4")
- Flags mismatched RAM speeds (may prevent dual-channel)
- Flags mismatched DDR generations across slots (indicates tampered SPD data)

### GPU (`--gpu`)
- Queries `Win32_VideoController` via WMI
- Reports: adapter name, VRAM, driver version
- With `--expect-gpu`: case-insensitive substring match against any detected adapter
- **CRITICAL FLAG**: "Microsoft Basic Display Adapter" means the dedicated GPU is dead or has no driver

### Battery (`--battery`)
- Generates a battery report via `powercfg /batteryreport`
- Parses: design capacity, full charge capacity, cycle count
- Calculates health percentage — flags if below 80% or cycles above 200

### SSD / NVMe (`--ssd`)
- Uses `smartctl` to read real SMART wear-leveling data from NVMe and SATA drives
- Requires Administrator privileges (will warn you if not elevated)
- The tool operates **100% offline**, reading data via the bundled `vendor/smartctl` binary
- Reports: interface type, exact model name, health percentage, total terabytes written, and current temperature

### Activation (`--activation`)
- Queries `SoftwareLicensingProduct` via CIM for authoritative license status (LicenseStatus 0–6)
- Runs `slmgr /xpr` as a secondary human-readable confirmation
- Queries `Win32_OperatingSystem` for edition (Caption), version, and build number
- **No administrator privileges required** — unlike the SSD check, activation check works even without elevation
- Reports: Windows edition, build number, version, activation status (human-readable)
- With `--expect-edition`: case-insensitive substring match against detected Caption (detects common misrepresentations like "Pro" vs "Home")
- **RED FLAG**: LicenseStatus 0 (Unlicensed) or 5 (Notification/Non-Genuine)
- **WARNING**: LicenseStatus 2, 3, or 6 (any grace period)

## Spec Comparison

The `--expect-*` flags let you compare detected hardware against what the seller advertised:

| Flag | Comparison | Rationale |
|------|-----------|----------|
| `--expect-cpu` | Substring (case-insensitive) | Sellers often add extra text around the model |
| `--expect-cores` | Exact match | Wrong core count = different CPU entirely |
| `--expect-threads` | Exact match | Wrong thread count = different CPU entirely |
| `--expect-ram` | At-least (≥) | More RAM than claimed is fine |
| `--expect-ram-speed` | At-least (≥) | Faster RAM than claimed is fine |
| `--expect-ram-type` | Substring (case-insensitive) | E.g., "DDR4" or "DDR5" |
| `--expect-gpu` | Substring (case-insensitive) | Matches against any installed adapter |
| `--expect-edition` | Substring (case-insensitive) | Detects edition mismatches (e.g. "Pro" vs "Home") |

## Hardware Profiles

Save expected specs in a JSON file under `profiles/` to avoid typing all flags every time:

```json
// profiles/dell-3550.json
{
  "cpu": "i7-10750H",
  "cores": 6,
  "threads": 12,
  "ram": 16,
  "ramSpeed": 2933,
  "ramType": "DDR4",
  "gpu": "Quadro P620",
  "edition": "Windows 10 Pro"
}
```

Then run:

```bash
laptop-check --full --profile dell-3550
```

Individual `--expect-*` flags **override** profile values, so you can use a profile as a base and tweak one field:

```bash
# Profile says 16 GB RAM, but this unit was upgraded to 32 GB
laptop-check --full --profile dell-3550 --expect-ram 32
```

## JSON Report

Use `--json <path>` to dump the full results as a JSON file. Useful for record-keeping when inspecting multiple laptops:

```bash
laptop-check --full --json "dell-xps-15-report.json"
```

The JSON includes all raw data returned by WMI, making it easy to script further analysis.

## Building a Standalone EXE

You can compile the tool into a standalone offline distribution folder that runs on any Windows machine with zero dependencies and no internet access:

```bash
npm run build:exe
```

This uses [pkg](https://github.com/vercel/pkg) to bundle Node.js and all dependencies into a single binary targeting `node18-win-x64`.

**Important**: Distributing the tool means sharing the full `dist/` folder, not just the `.exe`. The folder structure must look like this:
```
dist/
├── laptop-check.exe
└── vendor/
    └── smartctl/
        └── smartctl.exe
```
You can put this entire `dist/` folder on a USB stick, plug it into a target laptop, and simply run `laptop-check.exe`. It works fully offline!

## Project Structure

```
laptop-check/
├── package.json
├── bin/cli.js              → CLI entry point (commander setup)
├── profiles/
│   └── dell-3550.json      → Example hardware profile
├── src/
│   ├── checks/
│   │   ├── cpu.js          → CPU model, cores, threads
│   │   ├── ram.js          → RAM modules, total capacity, DDR type
│   │   ├── gpu.js          → GPU adapters, VRAM, driver
│   │   ├── battery.js      → Battery health, cycle count
│   │   ├── ssd.js          → SMART health, wear levels, temp
│   │   └── activation.js   → Windows activation & edition check
│   ├── utils/
│   │   ├── powershell.js   → PowerShell exec wrapper
│   │   ├── thresholds.js   → Red-flag threshold constants
│   │   ├── profile.js      → Profile loader (JSON → expectations)
│   │   └── smartctl.js     → smartmontools downloader & locator
│   └── report.js           → Runs checks, prints formatted output
└── README.md
```

## Requirements

- **Windows 10/11** (uses PowerShell 5.1+ and WMI)
- **Node.js 18+** (for `npx` or global install)
- No additional tools needed — everything runs through built-in Windows commands

## Why Windows Only?

This tool is purpose-built for the used-laptop market, where Windows machines dominate. The underlying data sources (`Win32_Processor`, `Win32_PhysicalMemory`, `Win32_VideoController`, `powercfg`) are all Windows-specific APIs with no cross-platform equivalent. Rather than providing a degraded experience on other platforms, the package enforces `"os": ["win32"]` in `package.json`.

## License

MIT
