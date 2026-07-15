const { exec } = require("child_process");
const PS_TIMEOUT_MS = 30_000;
function runPowershell(command, opts = {}) {
  const timeout = opts.timeout ?? PS_TIMEOUT_MS;
  return new Promise((resolve, reject) => {
    const fullCmd = `powershell.exe -NoProfile -NonInteractive -Command "${command.replace(/"/g, '\\"')}"`;
    exec(fullCmd, { timeout, windowsHide: true }, (err, stdout, stderr) => {
      if (err) {
        const detail = stderr?.trim() || err.message;
        return reject(
          new Error(`PowerShell command failed: ${detail}\nCommand was: ${command}`)
        );
      }
      resolve(stdout.trim());
    });
  });
}
async function runPowershellJson(command, opts = {}) {
  const raw = await runPowershell(
    `${command} | ConvertTo-Json -Compress -Depth 4`,
    opts
  );
  if (!raw) return [];
  const parsed = JSON.parse(raw);
  return Array.isArray(parsed) ? parsed : [parsed];
}
module.exports = { runPowershell, runPowershellJson };