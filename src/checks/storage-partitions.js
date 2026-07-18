const { runPowershellJson } = require("../utils/powershell");
const { STORAGE_USABLE_MIN_PCT } = require("../utils/thresholds");

const BYTES_PER_GB = 1024 * 1024 * 1024;

function bytesToGB(bytes) {
  return +(bytes / BYTES_PER_GB).toFixed(1);
}

async function checkStoragePartitions() {
  try {
    // Run all queries in parallel
    const [diskDrives, logicalDisks, partitions] = await Promise.all([
      // 1. Physical drives
      runPowershellJson(
        "Get-CimInstance Win32_DiskDrive | Select-Object Model, Size, MediaType, DeviceID"
      ).catch(() => []),
      // 2. Logical (lettered) disks — DriveType 3 = local fixed disk
      runPowershellJson(
        "Get-CimInstance Win32_LogicalDisk -Filter 'DriveType = 3' | Select-Object DeviceID, Size, FreeSpace, VolumeName"
      ).catch(() => []),
      // 3. All partitions including hidden (Recovery, EFI, etc.)
      runPowershellJson(
        "Get-Partition | Select-Object DriveLetter, Size, Type, DiskNumber"
      ).catch(() => []),
    ]);

    // Calculate total physical capacity
    const totalPhysicalBytes = diskDrives.reduce(
      (sum, d) => sum + (Number(d.Size) || 0),
      0
    );
    const totalPhysicalGB = bytesToGB(totalPhysicalBytes);

    // Calculate total usable (lettered) capacity
    const totalUsableBytes = logicalDisks.reduce(
      (sum, d) => sum + (Number(d.Size) || 0),
      0
    );
    const totalUsableGB = bytesToGB(totalUsableBytes);

    // Calculate total free space
    const totalFreeBytes = logicalDisks.reduce(
      (sum, d) => sum + (Number(d.FreeSpace) || 0),
      0
    );
    const totalFreeGB = bytesToGB(totalFreeBytes);

    // Identify hidden partitions (those without a drive letter)
    const hiddenPartitions = partitions
      .filter((p) => !p.DriveLetter)
      .map((p) => ({
        type: p.Type || "Unknown",
        sizeGB: bytesToGB(Number(p.Size) || 0),
        sizeBytes: Number(p.Size) || 0,
        diskNumber: p.DiskNumber,
      }));

    const hiddenTotalBytes = hiddenPartitions.reduce(
      (sum, p) => sum + p.sizeBytes,
      0
    );
    const hiddenTotalGB = bytesToGB(hiddenTotalBytes);

    // Calculate usable percentage
    const usablePct =
      totalPhysicalBytes > 0
        ? +((totalUsableBytes / totalPhysicalBytes) * 100).toFixed(1)
        : 0;

    // Build drive list for display
    const drives = diskDrives.map((d) => ({
      model: d.Model?.trim() || "Unknown",
      capacityGB: bytesToGB(Number(d.Size) || 0),
      mediaType: d.MediaType?.trim() || "Unknown",
    }));

    // Build logical volumes for display
    const volumes = logicalDisks.map((d) => ({
      letter: d.DeviceID || "?",
      label: d.VolumeName?.trim() || "",
      sizeGB: bytesToGB(Number(d.Size) || 0),
      freeGB: bytesToGB(Number(d.FreeSpace) || 0),
    }));

    // Evaluate flags
    const flags = [];
    let status = "pass";

    if (usablePct > 0 && usablePct < STORAGE_USABLE_MIN_PCT) {
      status = "warn";
      flags.push(
        `Only ${usablePct}% of physical capacity is usable (threshold: ${STORAGE_USABLE_MIN_PCT}%). ` +
          `${hiddenTotalGB} GB is consumed by hidden/recovery partitions.`
      );
    }

    return {
      status,
      totalPhysicalGB,
      totalUsableGB,
      totalFreeGB,
      usablePct,
      hiddenTotalGB,
      hiddenPartitions,
      drives,
      volumes,
      flags,
      raw: { diskDrives, logicalDisks, partitions },
    };
  } catch (err) {
    return {
      status: "error",
      totalPhysicalGB: 0,
      totalUsableGB: 0,
      totalFreeGB: 0,
      usablePct: 0,
      hiddenTotalGB: 0,
      hiddenPartitions: [],
      drives: [],
      volumes: [],
      flags: [`Storage partitions check failed: ${err.message}`],
      raw: null,
    };
  }
}

module.exports = { checkStoragePartitions };
