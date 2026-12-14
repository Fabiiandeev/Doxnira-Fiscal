import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { logger } from "../config/logger.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "../../../..");
const SELF_HEALING_SCRIPT = path.join(REPO_ROOT, "agents/fiscal_auditor/self_healing.py");

function runPythonAuditor(mode, payload, timeoutMs = 15000) {
  return new Promise((resolve) => {
    const child = spawn("python3", [SELF_HEALING_SCRIPT, mode], {
      cwd: REPO_ROOT,
      env: { ...process.env, PYTHONPATH: REPO_ROOT },
      stdio: ["pipe", "pipe", "pipe"],
    });

    let stdout = "";
    let stderr = "";
    let settled = false;

    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      child.kill("SIGKILL");
      logger.warn({ mode, timeoutMs }, "Fiscal auditor Python bridge timed out");
      resolve({ ok: false, skipped: true, reason: "timeout" });
    }, timeoutMs);

    child.stdout.on("data", (chunk) => {
      stdout += chunk.toString("utf8");
    });
    child.stderr.on("data", (chunk) => {
      stderr += chunk.toString("utf8");
    });
    child.on("error", (error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      logger.warn({ mode, err: error.message }, "Fiscal auditor Python bridge unavailable");
      resolve({ ok: false, skipped: true, reason: error.message });
    });
    child.on("close", (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (code !== 0) {
        logger.warn({ mode, code, stderr: stderr.slice(0, 300) }, "Fiscal auditor exited non-zero");
        resolve({ ok: false, skipped: true, reason: stderr.slice(0, 200) || `exit_${code}` });
        return;
      }
      try {
        resolve({ ok: true, result: JSON.parse(stdout) });
      } catch (parseError) {
        logger.warn({ mode, err: parseError.message }, "Fiscal auditor returned invalid JSON");
        resolve({ ok: false, skipped: true, reason: "invalid_json" });
      }
    });

    child.stdin.write(JSON.stringify(payload || {}));
    child.stdin.end();
  });
}

export async function prevalidateXmlWithAuditor(xml, context = {}) {
  return runPythonAuditor("prevalidate_xml", { xml, context });
}

export async function healSefazRejectionWithAuditor(payload, cStat, xMotivo = "", attempt = 1) {
  return runPythonAuditor("heal_rejection", { payload, cStat, xMotivo, attempt });
}

export async function auditSpedWithAuditor(content, { spedType = "SPED_FISCAL", autoFix = true } = {}) {
  return runPythonAuditor("audit_sped", { content, spedType, autoFix });
}
