import { runAlgosecAnalyze } from "@/lib/server/algosecCli";
import {
  addUserReportServer,
  createScanJob,
  getScanJob,
  updateScanJob,
  updateUserConfigServer,
} from "@/lib/server/reportStore";

let queueChain = Promise.resolve();

async function processJob(jobId) {
  const job = await getScanJob(jobId);
  if (!job) return;

  await updateScanJob(jobId, { status: "running" });

  try {
    const payload = job.payload || {};
    const result = await runAlgosecAnalyze(payload);

    const normalizedOutput = result.parsed || {
      summary: { findings: 0, critical: 0, high: 0, medium: 0, low: 0 },
      findings: [],
      rawStdout: result.stdout,
    };

    let report = null;
    if (payload.address) {
      await updateUserConfigServer(payload.address, {
        scan: { language: payload.language, scanType: payload.scanType },
        cli: { command: payload.cliCommand, format: payload.format },
      });

      report = await addUserReportServer(payload.address, {
        source: "cli",
        contractName: payload.contractName || "CLI Workbench contract",
        language: payload.language,
        scanType: payload.scanType,
        summary: normalizedOutput.summary,
        findings: normalizedOutput.findings || [],
        output: normalizedOutput,
        command: result.command,
        meta: { source: result.source, exitCode: result.exitCode },
      });
    }

    await updateScanJob(jobId, {
      status: "completed",
      result: {
        ...result,
        reportId: report?.id || null,
      },
      error: null,
    });
  } catch (err) {
    await updateScanJob(jobId, {
      status: "failed",
      error: err?.message || "CLI job failed",
    });
  }
}

function enqueueJob(jobId) {
  queueChain = queueChain
    .then(() => processJob(jobId))
    .catch(() => processJob(jobId));
}

export async function enqueueCliScan(payload) {
  const job = await createScanJob(payload);
  enqueueJob(job.id);
  return job;
}
