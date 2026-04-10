import { NextResponse } from "next/server";
import { getReportContextByIdServer } from "@/lib/server/reportStore";

export const runtime = "nodejs";

export async function GET(_req, { params }) {
  const resolvedParams = await params;
  const id = resolvedParams?.id;
  if (!id) {
    return NextResponse.json({ error: "report id is required" }, { status: 400 });
  }

  const { report, previousReport } = await getReportContextByIdServer(id);
  if (!report) {
    return NextResponse.json({ error: "Report not found" }, { status: 404 });
  }

  return NextResponse.json({ report, previousReport });
}
