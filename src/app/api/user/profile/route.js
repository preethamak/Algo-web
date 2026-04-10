import { NextResponse } from "next/server";
import { getUserProfile, updateUserConfigServer } from "@/lib/server/reportStore";

export const runtime = "nodejs";

export async function GET(req) {
  const { searchParams } = new URL(req.url);
  const address = searchParams.get("address") || null;
  const profile = await getUserProfile(address);
  return NextResponse.json({ profile });
}

export async function PATCH(req) {
  try {
    const { address = null, configPatch = {} } = await req.json();
    const profile = await updateUserConfigServer(address, configPatch);
    return NextResponse.json({ profile });
  } catch (err) {
    return NextResponse.json({ error: err?.message || "Failed to update profile" }, { status: 500 });
  }
}
