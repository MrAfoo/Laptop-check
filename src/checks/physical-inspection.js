const readline = require("readline");
const chalk = require("chalk");
const { SYM_PASS, SYM_FAIL, SYM_WARN, SYM_INFO } = require("../utils/format");

const INSPECTION_ITEMS = [
  {
    id: "display",
    name: "Display & Hinges",
    prompt: "Check screen for dead pixels, backlight bleed, scratches, and hinge tightness.",
  },
  {
    id: "keyboard",
    name: "Keyboard & Trackpad",
    prompt: "Press keys to check responsiveness. Test trackpad clicking & multi-touch.",
  },
  {
    id: "ports",
    name: "Ports & Connectors",
    prompt: "Inspect USB, HDMI, Audio, and USB-C ports for physical damage or loose fit.",
  },
  {
    id: "charger",
    name: "Charger & Power Port",
    prompt: "Plug in AC adapter. Verify laptop charges cleanly without wiggle connection.",
  },
  {
    id: "speakers",
    name: "Speakers & Microphone",
    prompt: "Play sample audio and check voice recorder for clear sound without crackling.",
  },
  {
    id: "webcam",
    name: "Webcam & Privacy Shutter",
    prompt: "Open Camera app. Check video clarity and physical privacy slider.",
  },
  {
    id: "chassis",
    name: "Body, Chassis & Fan",
    prompt: "Check for chassis cracks, missing screws, rubber feet, and abnormal fan grinding.",
  },
];

function askQuestion(rl, query) {
  return new Promise((resolve) => rl.question(query, resolve));
}

async function runPhysicalInspection() {
  const c = chalk;
  console.log("\n" + c.bold.cyan("  📋 Interactive Physical Buyer Inspection"));
  console.log(c.dim("  Answer each prompt: [P]ass, [W]arning, [F]ail, or [S]kip.\n"));

  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });

  const results = [];
  let overallFail = false;
  let overallWarn = false;

  for (let i = 0; i < INSPECTION_ITEMS.length; i++) {
    const item = INSPECTION_ITEMS[i];
    console.log(`  ${c.bold.white(`[${i + 1}/${INSPECTION_ITEMS.length}] ${item.name}`)}`);
    console.log(`  ${c.dim(item.prompt)}`);

    let status = null;
    while (!status) {
      const answer = await askQuestion(rl, c.cyan("  Result [P/W/F/S] > "));
      const trimmed = answer.trim().toLowerCase();
      if (["p", "pass", "y", "yes"].includes(trimmed)) {
        status = "pass";
      } else if (["w", "warn", "warning"].includes(trimmed)) {
        status = "warn";
      } else if (["f", "fail", "n", "no"].includes(trimmed)) {
        status = "fail";
      } else if (["s", "skip"].includes(trimmed) || trimmed === "") {
        status = "skip";
      } else {
        console.log(c.yellow("  Please enter P (Pass), W (Warning), F (Fail), or S (Skip)."));
      }
    }

    let note = "";
    if (status === "warn" || status === "fail") {
      note = await askQuestion(rl, c.dim("  Add a brief note (optional) > "));
      note = note.trim();
    }

    if (status === "fail") overallFail = true;
    if (status === "warn") overallWarn = true;

    results.push({
      id: item.id,
      name: item.name,
      status,
      note,
    });
    console.log("");
  }

  rl.close();

  const finalStatus = overallFail ? "fail" : overallWarn ? "warn" : "pass";
  return {
    status: finalStatus,
    items: results,
  };
}

module.exports = { runPhysicalInspection };
