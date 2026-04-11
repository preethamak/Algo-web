"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useWallet } from "@/components/WalletProvider";
import { CONTRACT_CONFIG } from "@/lib/algod";
import { getUserProfile as getLocalUserProfile } from "@/lib/userTracking";
import styles from "./page.module.css";

const STICKY_ACCESS_KEY = "algosec:billing:sticky-access:v1";

function readStickyAccess(address) {
  if (!address || typeof window === "undefined") {
    return { tier0: false, tier1: false, tier2: false };
  }

  try {
    const raw = localStorage.getItem(STICKY_ACCESS_KEY);
    const map = raw ? JSON.parse(raw) : {};
    return map[address] || { tier0: false, tier1: false, tier2: false };
  } catch {
    return { tier0: false, tier1: false, tier2: false };
  }
}

function deriveModelsOwned(tiers) {
  const tierMap = CONTRACT_CONFIG?.TIERS || {};
  return Object.entries(tierMap)
    .filter(([tierId]) => {
      if (tierId === "0") return !!tiers?.tier0;
      if (tierId === "1") return !!tiers?.tier1;
      if (tierId === "2") return !!tiers?.tier2;
      return false;
    })
    .map(([, tier]) => tier.name);
}

export default function ProfilePage() {
  const { address, connected, connect, connecting, disconnect } = useWallet();
  const [profile, setProfile] = useState(null);
  const [wallet, setWallet] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const refreshProfile = useCallback(async () => {
    if (!address) {
      setProfile(null);
      setWallet(null);
      return;
    }

    setLoading(true);
    setError("");
    try {
      await fetch("/api/entitlement/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ address }),
      });

      const res = await fetch(`/api/user/profile?address=${encodeURIComponent(address)}`);
      const payload = await res.json();
      if (!res.ok) throw new Error(payload?.error || "Failed to load profile");

      const serverProfile = payload?.profile || null;
      const localProfile = getLocalUserProfile(address);
      const stickyTiers = readStickyAccess(address);

      const mergedTiers = {
        tier0: !!serverProfile?.tiers?.tier0 || !!localProfile?.tiers?.tier0 || !!stickyTiers?.tier0,
        tier1: !!serverProfile?.tiers?.tier1 || !!localProfile?.tiers?.tier1 || !!stickyTiers?.tier1,
        tier2: !!serverProfile?.tiers?.tier2 || !!localProfile?.tiers?.tier2 || !!stickyTiers?.tier2,
      };

      const mergedModels = Array.from(
        new Set([
          ...(serverProfile?.modelsOwned || []),
          ...(localProfile?.modelsOwned || []),
          ...deriveModelsOwned(mergedTiers),
        ])
      );

      setProfile({
        ...(serverProfile || {}),
        ...(localProfile || {}),
        tiers: mergedTiers,
        modelsOwned: mergedModels,
      });
      setWallet(payload?.wallet || null);
    } catch (err) {
      setError(err?.message || "Failed to load dashboard");
    } finally {
      setLoading(false);
    }
  }, [address]);

  useEffect(() => {
    refreshProfile();
  }, [refreshProfile]);

  return (
    <div className={`container ${styles.profile}`}>
      <span className="section-label">PROFILE DASHBOARD</span>
      <h1 className="section-title" style={{ marginTop: 8 }}>User Profile</h1>
      <p className="section-subtitle" style={{ marginTop: 12, marginBottom: 20 }}>
        Manage your connected wallet profile, owned models, and account state.
      </p>

      {!connected ? (
        <div className={`card ${styles.connectCard}`}>
          <h3>Connect wallet to view dashboard</h3>
          <p>Your profile is linked to your Algorand wallet address.</p>
          <button className="btn btn-primary" onClick={connect} disabled={connecting}>
            {connecting ? "Connecting..." : "Connect Wallet"}
          </button>
        </div>
      ) : (
        <>
          <div className={styles.topRow}>
            <div className={`card ${styles.card}`}>
              <span className={styles.label}>Wallet</span>
              <div className={styles.valueMono}>{address}</div>
              <div className={styles.balanceRow}>
                <div>
                  <span className={styles.label}>Balance</span>
                  <div className={styles.big}>{wallet ? `${wallet.algo} ALGO` : "--"}</div>
                </div>
                <div>
                  <span className={styles.label}>Available</span>
                  <div className={styles.big}>{wallet ? `${(wallet.available / 1_000_000).toFixed(6)} ALGO` : "--"}</div>
                </div>
              </div>
            </div>

            <div className={`card ${styles.card}`}>
              <span className={styles.label}>Account Actions</span>
              <div className={styles.actions}>
                <button className="btn btn-outline" onClick={refreshProfile} disabled={loading}>
                  {loading ? "Refreshing..." : "Refresh"}
                </button>
                <button className="btn btn-outline" onClick={disconnect}>
                  Sign out
                </button>
              </div>
              <Link href="/billing" className={styles.link}>Manage tiers in Billing →</Link>
            </div>
          </div>

          <div className={`card ${styles.card}`}>
            <span className={styles.label}>Models Owned</span>
            {profile?.modelsOwned?.length ? (
              <div className={styles.modelList}>
                {profile.modelsOwned.map((model) => (
                  <span key={model} className="badge badge-low">{model}</span>
                ))}
              </div>
            ) : (
              <p className={styles.muted}>No paid models active yet.</p>
            )}

            <div className={styles.tierRow}>
              <span className={`badge ${profile?.tiers?.tier0 ? "badge-low" : "badge-medium"}`}>Explorer</span>
              <span className={`badge ${profile?.tiers?.tier1 ? "badge-low" : "badge-medium"}`}>Auditor</span>
              <span className={`badge ${profile?.tiers?.tier2 ? "badge-low" : "badge-medium"}`}>Developer</span>
            </div>
          </div>

          {error ? <p className={styles.error}>{error}</p> : null}
        </>
      )}
    </div>
  );
}
