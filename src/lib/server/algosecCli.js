import { spawn } from "node:child_process";
import { promises as fs } from "node:fs";
import path from "node:path";
import os from "node:os";
import { scanSource } from "@/lib/server/scanEngine";

const BASIC_COMMANDS = new Set(["analyze", "scan", "stats"]);

function extensionFor(language) {
  if (language === "teal") return "teal";
  if (language === "pyteal" || language === "beaker") return "py";
  if (language === "reach") return "rsh";
  return "txt";
}

function resolveAlgosecCandidates() {
  const candidates = [];

  if (process.env.ALGOSEC_CLI_CMD) {
    candidates.push(process.env.ALGOSEC_CLI_CMD);
  }

  if (process.env.VIRTUAL_ENV) {
    candidates.push(path.join(process.env.VIRTUAL_ENV, "bin", "algosec"));
  }

  candidates.push(path.join(process.cwd(), ".venv", "bin", "algosec"));
  candidates.push(path.join(process.cwd(), "..", ".venv", "bin", "algosec"));
  candidates.push("algosec");

  return [...new Set(candidates.filter(Boolean))];
}

function runCommand(command, args, timeoutMs = 30000) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { env: process.env });

    let stdout = "";
    let stderr = "";
    let finished = false;

    const timeout = setTimeout(() => {
      if (finished) return;
      finished = true;
      child.kill("SIGKILL");
      reject(new Error("CLI scan timed out"));
    }, timeoutMs);

    child.stdout.on("data", (chunk) => {
      stdout += String(chunk);
    });

    child.stderr.on("data", (chunk) => {
      stderr += String(chunk);
    });

    child.on("error", (err) => {
      if (finished) return;
      finished = true;
      clearTimeout(timeout);
      reject(err);
    });

    child.on("close", (code) => {
      if (finished) return;
      finished = true;
      clearTimeout(timeout);
      resolve({ code: code ?? 0, stdout, stderr });
    });
  });
}

function buildFallbackOutput(code, scanType) {
  const result = scanSource(code, scanType || "all");
  return {
    summary: result.summary,
    findings: result.findings,
    scannedAt: result.scannedAt,
    source: "internal-fallback",
  };
}

function parseConsoleOutput(stdout) {
  if (!stdout || typeof stdout !== "string") return null;

  const findings = Number((stdout.match(/Findings:\s*(\d+)/i) || [])[1] || 0);
  const critical = Number((stdout.match(/Critical:\s*(\d+)/i) || [])[1] || 0);
  const high = Number((stdout.match(/High:\s*(\d+)/i) || [])[1] || 0);
  const medium = Number((stdout.match(/Medium:\s*(\d+)/i) || [])[1] || 0);
  const low = Number((stdout.match(/Low:\s*(\d+)/i) || [])[1] || 0);

  const parsedFindings = stdout
    .split("\n")
    .filter((line) => /^\s*-\s*\[(critical|high|medium|low)\]/i.test(line))
    .map((line, idx) => {
      const match = line.match(/^\s*-\s*\[(critical|high|medium|low)\]\s*(.+)$/i);
      if (!match) return null;
      return {
        id: `CLI-${idx + 1}`,
        severity: match[1].toLowerCase(),
        title: match[2].trim(),
        recommendation: "Review this finding in the full CLI report.",
      };
    })
    .filter(Boolean);

  return {
    summary: { findings, critical, high, medium, low },
    findings: parsedFindings,
    source: "console-parse",
  };
}

function buildCliArgs({ cliCommand, targetPath, scanType, format }) {
  const command = (cliCommand || "analyze").toLowerCase();
  if (!BASIC_COMMANDS.has(command)) {
    throw new Error("Only basic commands are allowed in web UI: analyze, scan, stats");
  }

  const args = [command, targetPath];

  if (command === "analyze" && scanType) {
    args.push("--type", scanType);
  }

  if (command !== "stats" && format) {
    args.push("--format", format);
  }

  if (command === "stats") {
    args.push("--graph");
  }

  return args;
}

export async function runAlgosecAnalyze({ code, language = "pyteal", scanType = "all", format = "console", cliCommand = "analyze" }) {
  if (!code || typeof code !== "string" || !code.trim()) {
    throw new Error("Contract code is required");
  }

  let tmpDir = null;
  let tmpFile = null;

  try {
    const ext = extensionFor(language);
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "algosec-"));
    tmpFile = path.join(tmpDir, `contract.${ext}`);
    await fs.writeFile(tmpFile, code, "utf-8");

    const args = buildCliArgs({ cliCommand, targetPath: tmpFile, scanType, format });

    const commandCandidates = resolveAlgosecCandidates();

    for (const command of commandCandidates) {
      try {
        const cliResult = await runCommand(command, args);
        let parsed = null;

        if (format === "json" && cliResult.stdout?.trim()) {
          try {
            parsed = JSON.parse(cliResult.stdout);
          } catch {
            parsed = null;
          }
        } else {
          parsed = parseConsoleOutput(cliResult.stdout);
        }

        return {
          ok: cliResult.code === 0,
          command: `${command} ${args.join(" ")}`,
          exitCode: cliResult.code,
          stdout: cliResult.stdout,
          stderr: cliResult.stderr,
          parsed,
          source: "cli",
        };
      } catch (err) {
        if (err?.code === "ENOENT") continue;
        throw err;
      }
    }

    const fallback = buildFallbackOutput(code, scanType);

    return {
      ok: true,
      command: "internal-fallback",
      exitCode: 0,
      stdout: JSON.stringify(fallback, null, 2),
      stderr: `algosec CLI not found. Tried: ${commandCandidates.join(", ")}. Returned internal fallback scanner output.`,
      parsed: fallback,
      source: "fallback",
    };
  } finally {
    if (tmpFile) {
      await fs.unlink(tmpFile).catch(() => {});
    }
    if (tmpDir) {
      await fs.rmdir(tmpDir).catch(() => {});
    }
  }
}
