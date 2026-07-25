const { runPowershellJson } = require("../utils/powershell");

async function checkWebcamAudio() {
  try {
    const [cameraDevices, audioDevices] = await Promise.all([
      // Webcam / imaging devices — use WQL LIKE to avoid $_ escaping
      runPowershellJson(
        "Get-CimInstance Win32_PnPEntity -Filter \"PNPClass LIKE 'Image' OR PNPClass LIKE 'Camera' OR Name LIKE '%camera%' OR Name LIKE '%webcam%'\" | Select-Object Name, Status, PNPClass"
      ).catch(() => []),
      // Audio / sound devices
      runPowershellJson(
        "Get-CimInstance Win32_SoundDevice | Select-Object Name, Status, Manufacturer"
      ).catch(() => []),
    ]);

    const flags = [];
    let status = "pass";

    // --- Webcam ---
    const cameras = cameraDevices.map((d) => ({
      name: d.Name?.trim() || "Unknown",
      status: d.Status?.trim() || "Unknown",
      pnpClass: d.PNPClass?.trim() || "",
    }));

    const cameraPresent = cameras.length > 0;
    if (!cameraPresent) {
      status = "fail";
      flags.push(
        "No webcam detected — either missing, disabled in BIOS, or hardware fault. Verify visually with seller."
      );
    } else {
      // Check for non-OK statuses
      cameras.forEach((cam) => {
        if (cam.status !== "OK") {
          status = "fail";
          flags.push(
            `Camera "${cam.name}" reports status: ${cam.status} — possible driver or hardware issue.`
          );
        }
      });
    }

    // --- Audio ---
    const audio = audioDevices.map((d) => ({
      name: d.Name?.trim() || "Unknown",
      status: d.Status?.trim() || "Unknown",
      manufacturer: d.Manufacturer?.trim() || "",
    }));

    const audioPresent = audio.length > 0;
    if (!audioPresent) {
      if (status !== "fail") status = "warn";
      flags.push("No audio device detected — possible hardware or driver fault.");
    } else {
      audio.forEach((dev) => {
        if (dev.status !== "OK") {
          if (status !== "fail") status = "warn";
          flags.push(
            `Audio device "${dev.name}" reports status: ${dev.status} — possible driver or hardware issue.`
          );
        }
      });
    }

    return {
      status,
      cameraPresent,
      cameras,
      audioPresent,
      audioDevices: audio,
      flags,
      raw: { cameraDevices, audioDevices },
    };
  } catch (err) {
    return {
      status: "error",
      cameraPresent: false,
      cameras: [],
      audioPresent: false,
      audioDevices: [],
      flags: [`Webcam/audio check failed: ${err.message}`],
      raw: null,
    };
  }
}

module.exports = { checkWebcamAudio };
