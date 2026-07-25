const fs = require("fs");
const path = require("path");
function resolveProfilePath(nameOrPath) {
  const direct = path.resolve(nameOrPath);
  if (fs.existsSync(direct) && direct.endsWith(".json")) {
    return direct;
  }
  const directJson = path.resolve(nameOrPath + ".json");
  if (fs.existsSync(directJson)) {
    return directJson;
  }
  const projectRoot = path.resolve(__dirname, "..", "..");
  const profileDir = path.join(projectRoot, "profiles");
  const inProfiles = path.join(profileDir, `${nameOrPath}.json`);
  if (fs.existsSync(inProfiles)) {
    return inProfiles;
  }
  throw new Error(
    `Profile "${nameOrPath}" not found.\n` +
      `  Looked in: ${direct}, ${directJson}, ${inProfiles}\n` +
      `  Create a profile JSON file or provide a full path.`
  );
}
function loadProfile(nameOrPath) {
  const filePath = resolveProfilePath(nameOrPath);
  const raw = fs.readFileSync(filePath, "utf-8");
  let profile;
  try {
    profile = JSON.parse(raw);
  } catch (err) {
    throw new Error(`Invalid JSON in profile "${filePath}": ${err.message}`);
  }
  return {
    cpu: profile.cpu != null ? String(profile.cpu) : undefined,
    cores: profile.cores != null ? Number(profile.cores) : undefined,
    threads: profile.threads != null ? Number(profile.threads) : undefined,
    ram: profile.ram != null ? Number(profile.ram) : undefined,
    ramSpeed: profile.ramSpeed != null ? Number(profile.ramSpeed) : undefined,
    ramType: profile.ramType != null ? String(profile.ramType) : undefined,
    gpu: profile.gpu != null ? String(profile.gpu) : undefined,
    edition: profile.edition != null ? String(profile.edition) : undefined,
    resolution: profile.resolution != null ? String(profile.resolution) : undefined,
    refreshRate: profile.refreshRate != null ? Number(profile.refreshRate) : undefined,
    wifi: profile.wifi != null ? String(profile.wifi) : undefined,
    capacity: profile.capacity != null ? Number(profile.capacity) : undefined,
    serial: profile.serial != null ? String(profile.serial) : undefined,
  };
}
module.exports = { loadProfile, resolveProfilePath };