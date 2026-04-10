import { NextResponse } from "next/server";
import { getUserHistoryServer } from "@/lib/server/reportStore";

export const runtime = "nodejs";

export async function GET(req) {
  const { searchParams } = new URL(req.url);
  const address = searchParams.get("address") || null;
  const reports = await getUserHistoryServer(address);
  return NextResponse.json({ reports });
}
