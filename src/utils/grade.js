/**
 * Calculates a comprehensive Laptop Health Grade and Risk Score (0-100).
 */

function calculateHealthGrade(results, opts = {}) {
  let score = 100;
  const riskFactors = [];
  const positiveFactors = [];

  // 1. Battery Check
  if (results.battery && results.battery.status !== "error") {
    const b = results.battery;
    if (b.healthPct != null) {
      if (b.healthPct < 40) {
        score -= 40;
        riskFactors.push(`Severe battery degradation (${b.healthPct}% health remaining)`);
      } else if (b.healthPct < 60) {
        score -= 25;
        riskFactors.push(`Poor battery health (${b.healthPct}%)`);
      } else if (b.healthPct < 80) {
        score -= 15;
        riskFactors.push(`Battery health below 80% threshold (${b.healthPct}%)`);
      } else {
        positiveFactors.push(`Good battery health (${b.healthPct}%)`);
      }
    }
    if (b.cycleCount > 500) {
      score -= 10;
      riskFactors.push(`High battery cycle count (${b.cycleCount} cycles)`);
    } else if (b.cycleCount > 200) {
      score -= 5;
      riskFactors.push(`Elevated battery cycle count (${b.cycleCount} cycles)`);
    }
  } else if (results.battery?.status === "error") {
    score -= 10;
    riskFactors.push("Battery status unavailable or missing battery");
  }

  // 2. SSD / Storage SMART Check
  if (results.ssd?.drives?.length) {
    results.ssd.drives.forEach((d) => {
      if (d.healthPct >= 0) {
        if (d.healthPct < 50) {
          score -= 40;
          riskFactors.push(`Critical SSD wear level (${d.model}: ${d.healthPct}% health)`);
        } else if (d.healthPct < 75) {
          score -= 20;
          riskFactors.push(`Significant SSD wear (${d.model}: ${d.healthPct}% health)`);
        } else if (d.healthPct < 90) {
          score -= 10;
          riskFactors.push(`SSD health below 90% (${d.model}: ${d.healthPct}% health)`);
        } else {
          positiveFactors.push(`SSD healthy (${d.model}: ${d.healthPct}%)`);
        }
      }
      if (d.tempC > 50) {
        score -= 5;
        riskFactors.push(`High SSD temperature (${d.tempC}°C)`);
      }
    });
  }

  // 3. GPU / Display Driver Check
  if (results.gpu?.adapters?.length) {
    const isBasicAdapter = results.gpu.adapters.some((a) =>
      a.name.toLowerCase().includes("microsoft basic display adapter")
    );
    if (isBasicAdapter) {
      score -= 35;
      riskFactors.push("Microsoft Basic Display Adapter detected (GPU driver missing or dead GPU)");
    }
  }

  // 4. Windows Activation
  if (results.activation) {
    if (results.activation.status === "fail") {
      score -= 30;
      riskFactors.push(`Windows not genuine or unlicensed (${results.activation.activationStatus})`);
    } else if (results.activation.status === "warn") {
      score -= 10;
      riskFactors.push(`Windows activation in grace period (${results.activation.activationStatus})`);
    } else if (results.activation.status === "pass") {
      positiveFactors.push("Windows permanently activated");
    }
  }

  // 5. Webcam & Audio Devices
  if (results.webcamAudio) {
    if (!results.webcamAudio.cameraPresent) {
      score -= 15;
      riskFactors.push("Webcam not detected or disabled in BIOS");
    }
    if (!results.webcamAudio.audioPresent) {
      score -= 15;
      riskFactors.push("Audio output controller not detected");
    }
    if (results.webcamAudio.status === "fail") {
      score -= 10;
      riskFactors.push("Webcam or audio device reported driver/hardware status error");
    }
  }

  // 6. Thermal Stress & Throttling
  if (results.stress) {
    if (results.stress.peakTempC > 90) {
      score -= 15;
      riskFactors.push(`High peak CPU thermal temperature under load (${results.stress.peakTempC}°C)`);
    }
    if (results.stress.throttleDetected) {
      score -= 15;
      riskFactors.push(`Thermal throttling detected (${results.stress.clockDropPct}% clock drop)`);
    }
  }

  // 7. Spec Mismatches against Expectations
  const checksWithMismatches = [
    { name: "CPU", res: results.cpu },
    { name: "RAM", res: results.ram },
    { name: "GPU", res: results.gpu },
    { name: "Display", res: results.display },
    { name: "Network", res: results.network },
    { name: "Storage Partitions", res: results.partitions },
    { name: "System Info", res: results.systemInfo },
  ];

  checksWithMismatches.forEach(({ name, res }) => {
    if (res?.status === "fail") {
      score -= 15;
      riskFactors.push(`${name} failed spec expectation matching`);
    }
  });

  // 8. Physical Inspection Results (if run)
  if (results.physicalInspection?.items?.length) {
    results.physicalInspection.items.forEach((item) => {
      if (item.status === "fail") {
        score -= 15;
        riskFactors.push(`Physical inspection failed: ${item.name}${item.note ? ` (${item.note})` : ""}`);
      } else if (item.status === "warn") {
        score -= 5;
        riskFactors.push(`Physical inspection warning: ${item.name}${item.note ? ` (${item.note})` : ""}`);
      }
    });
  }

  // Clamp score between 0 and 100
  score = Math.max(0, Math.min(100, Math.round(score)));

  // Determine Grade Letter and Verdict
  let grade = "A";
  let verdict = "EXCELLENT";
  let color = "green";

  if (score >= 90) {
    grade = "A";
    verdict = "EXCELLENT";
    color = "green";
  } else if (score >= 75) {
    grade = "B";
    verdict = "GOOD";
    color = "cyan";
  } else if (score >= 60) {
    grade = "C";
    verdict = "FAIR - PROCEED WITH CAUTION";
    color = "yellow";
  } else if (score >= 40) {
    grade = "D";
    verdict = "POOR - HIGH RISK";
    color = "magenta";
  } else {
    grade = "F";
    verdict = "CRITICAL / DO NOT BUY";
    color = "red";
  }

  return {
    score,
    grade,
    verdict,
    color,
    riskFactors,
    positiveFactors,
  };
}

module.exports = { calculateHealthGrade };
