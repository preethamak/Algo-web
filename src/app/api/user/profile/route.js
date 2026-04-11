import { NextResponse } from "next/server";
import { getUserProfile, updateUserConfigServer } from "@/lib/server/reportStore";
import { algodClient } from "@/lib/algod";

export const runtime = "nodejs";

export async function GET(req) {
  const { searchParams } = new URL(req.url);
  const address = searchParams.get("address") || null;
  const profile = await getUserProfile(address);

  let wallet = null;
  if (address) {
    try {
      const acct = await algodClient.accountInformation(address).do();
      const amount = Number(acct?.amount || 0);
      const minBalance = Number(acct?.["min-balance"] || acct?.minBalance || 0);
      wallet = {
        amount,
        minBalance,
        available: Math.max(0, amount - minBalance),
        algo: Number((amount / 1_000_000).toFixed(6)),
      };
    } catch {
      wallet = null;
    }
  }

  return NextResponse.json({ profile, wallet });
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
