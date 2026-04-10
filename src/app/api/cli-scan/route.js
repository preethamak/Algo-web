import { NextResponse } from "next/server";
import { enqueueCliScan } from "@/lib/server/cliQueue";
import { runAlgosecAnalyze } from "@/lib/server/algosecCli";
import { getScanJob, getUserByApiKey } from "@/lib/server/reportStore";

export const runtime = "nodejs";

function extractApiKey(req, bodyKey) {
  const auth = req.headers.get("authorization") || "";
  if (auth.toLowerCase().startsWith("bearer ")) {
    return auth.slice(7).trim();
  }

  const headerKey = req.headers.get("x-api-key");
  if (headerKey) return headerKey.trim();
  if (bodyKey && typeof bodyKey === "string") return bodyKey.trim();
  return null;
}

export async function GET(req) {
  const { searchParams } = new URL(req.url);
  const jobId = searchParams.get("jobId");

  if (!jobId) {
    return NextResponse.json({ error: "jobId is required" }, { status: 400 });
  }

  const job = await getScanJob(jobId);
  if (!job) {
    return NextResponse.json({ error: "Job not found" }, { status: 404 });
  }

  return NextResponse.json({
    id: job.id,
    status: job.status,
    createdAt: job.createdAt,
    updatedAt: job.updatedAt,
    result: job.result,
    error: job.error,
  });
}

export async function POST(req) {
  try {
    const {
      code,
      address = null,
      apiKey = null,
      contractName = "CLI Workbench contract",
      cliCommand = "analyze",
      language = "pyteal",
      scanType = "all",
      format = "console",
      queued = true,
    } = await req.json();

    if (!code || typeof code !== "string" || !code.trim()) {
      return NextResponse.json({ error: "Contract code is required" }, { status: 400 });
    }

    let resolvedAddress = address;
    const token = extractApiKey(req, apiKey);
    if (token) {
      const profile = await getUserByApiKey(token);
      if (!profile?.address) {
        return NextResponse.json({ error: "Invalid API key" }, { status: 401 });
      }
      resolvedAddress = profile.address;
    }

    const payload = {
      code,
      address: resolvedAddress,
      contractName,
      cliCommand,
      language,
      scanType,
      format,
    };

    if (queued) {
      const job = await enqueueCliScan(payload);
      return NextResponse.json(
        {
          ok: true,
          queued: true,
          jobId: job.id,
          status: job.status,
        },
        { status: 202 }
      );
    }

    const result = await runAlgosecAnalyze(payload);
    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json(
      { error: err?.message || "CLI scan failed" },
      { status: 500 }
    );
  }
}
