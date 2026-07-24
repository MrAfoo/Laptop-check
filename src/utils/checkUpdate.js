const https = require("https");
const semver = require("semver");
const chalk = require("chalk");
const pkg = require("../../package.json");

/**
 * Checks npm registry for the latest version of laptop-check.
 * Resolves with { current, latest } if an update is available, or null otherwise.
 * Silently catches all errors and times out quickly to never block the main flow.
 */
function checkForUpdate() {
  return new Promise((resolve) => {
    const currentVersion = pkg.version;
    const req = https.get("https://registry.npmjs.org/laptop-check/latest", (res) => {
      if (res.statusCode !== 200) {
        return resolve(null);
      }

      let data = "";
      res.on("data", (chunk) => {
        data += chunk;
      });
      res.on("end", () => {
        try {
          const parsed = JSON.parse(data);
          const latestVersion = parsed.version;
          if (latestVersion && semver.lt(currentVersion, latestVersion)) {
            resolve({ current: currentVersion, latest: latestVersion });
          } else {
            resolve(null);
          }
        } catch (e) {
          resolve(null);
        }
      });
    });

    req.on("error", () => {
      resolve(null);
    });

    req.setTimeout(1500, () => {
      req.destroy();
      resolve(null);
    });
  });
}

/**
 * Prints a friendly boxed notice if an update is available.
 */
function printUpdateNotice(info) {
  if (!info) return;
  const { current, latest } = info;
  
  const msg1 = " A new version of laptop-check is available! ";
  const msg2 = ` Current: ${current}   Latest: ${latest} `;
  const msg3 = " Run: npm install -g laptop-check@latest ";
  
  const width = Math.max(msg1.length, msg2.length, msg3.length);
  
  const top = "┌" + "─".repeat(width) + "┐";
  const bottom = "└" + "─".repeat(width) + "┘";
  
  console.log("");
  console.log(chalk.yellow(top));
  console.log(chalk.yellow(`│${chalk.cyan(msg1.padEnd(width))}│`));
  console.log(chalk.yellow(`│${chalk.white(msg2.padEnd(width))}│`));
  console.log(chalk.yellow(`│${chalk.white(msg3.padEnd(width))}│`));
  console.log(chalk.yellow(bottom));
  console.log("");
}

module.exports = { checkForUpdate, printUpdateNotice };
