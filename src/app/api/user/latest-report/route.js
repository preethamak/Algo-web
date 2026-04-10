import { NextResponse } from "next/server";
import { getLatestUserReportServer } from "@/lib/server/reportStore";

export const runtime = "nodejs";

export async function GET(req) {
  const { searchParams } = new URL(req.url);
  const address = searchParams.get("address") || null;
  const report = await getLatestUserReportServer(address);
  return NextResponse.json({ report });
}
