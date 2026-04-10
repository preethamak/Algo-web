import { NextResponse } from "next/server";
import { scanSource } from "@/lib/server/scanEngine";
import { addUserReportServer, updateUserConfigServer } from "@/lib/server/reportStore";

export async function POST(req) {
  try {
    const { code, language, scanType, address, contractName } = await req.json();

    if (!code || typeof code !== "string" || !code.trim()) {
      return NextResponse.json({ error: "Contract code is required" }, { status: 400 });
    }

    const result = scanSource(code, scanType || "all");
    let reportId = null;

    if (address) {
      await updateUserConfigServer(address, {
        scan: { language: language || "unknown", scanType: scanType || "all" },
      });

      const report = await addUserReportServer(address, {
        source: "web",
        contractName: contractName || "Workbench contract",
        language: language || "unknown",
        scanType: scanType || "all",
        summary: result.summary,
        findings: result.findings,
        output: {
          language: language || "unknown",
          scanType: scanType || "all",
          ...result,
        },
      });

      reportId = report.id;
    }

    return NextResponse.json({
      language: language || "unknown",
      scanType: scanType || "all",
      reportId,
      ...result,
    });
  } catch {
    return NextResponse.json({ error: "Invalid request payload" }, { status: 400 });
  }
}
