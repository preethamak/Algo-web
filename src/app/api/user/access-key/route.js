import { NextResponse } from "next/server";
import { CONTRACT_CONFIG, getAccessState } from "@/lib/algod";
import {
  issueApiKeyForUser,
  rotateApiKeyForUser,
  getUserProfile,
} from "@/lib/server/reportStore";

export const runtime = "nodejs";

function hasPaidAccess(access) {
  return !!(access?.tier1 || access?.tier2);
}

export async function POST(req) {
  try {
    const { address, rotate = false } = await req.json();

    if (!address || typeof address !== "string") {
      return NextResponse.json({ error: "address is required" }, { status: 400 });
    }

    const appId = Number(CONTRACT_CONFIG.APP_ID || 0);
    if (!appId) {
      return NextResponse.json({ error: "Contract app id is not configured" }, { status: 400 });
    }

    const state = await getAccessState(address, appId);
    if (!state.optedIn || !hasPaidAccess(state.access)) {
      return NextResponse.json(
        { error: "Paid tier (Auditor/Developer) required to issue API key" },
        { status: 403 }
      );
    }

    const keyPayload = rotate
      ? await rotateApiKeyForUser(address)
      : await issueApiKeyForUser(address);

    const profile = await getUserProfile(address);

    return NextResponse.json({
      address,
      apiKey: keyPayload.apiKey,
      createdAt: keyPayload.createdAt,
      tiers: profile?.tiers || state.access,
      note: "Use this key in your CLI client as Bearer token or x-api-key.",
    });
  } catch (err) {
    return NextResponse.json(
      { error: err?.message || "Failed to issue API key" },
      { status: 500 }
    );
  }
}
