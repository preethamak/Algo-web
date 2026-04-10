import { NextResponse } from "next/server";
import { CONTRACT_CONFIG, getAccessState } from "@/lib/algod";
import { updateUserAccessServer } from "@/lib/server/reportStore";

export const runtime = "nodejs";

export async function POST(req) {
  try {
    const { address } = await req.json();
    if (!address || typeof address !== "string") {
      return NextResponse.json({ error: "address is required" }, { status: 400 });
    }

    const appId = Number(CONTRACT_CONFIG.APP_ID || 0);
    const state = appId > 0
      ? await getAccessState(address, appId)
      : { optedIn: false, access: { tier0: false, tier1: false, tier2: false } };

    const profile = await updateUserAccessServer({
      address,
      optedIn: state.optedIn,
      access: state.access,
      contractConfig: CONTRACT_CONFIG,
    });

    return NextResponse.json({
      address,
      appId,
      optedIn: state.optedIn,
      access: state.access,
      profile,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err?.message || "Failed to verify entitlement" },
      { status: 500 }
    );
  }
}
