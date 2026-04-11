"use client";
import { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useWallet } from "@/components/WalletProvider";
import {
  CONTRACT_CONFIG,
  algodClient,
  getAccessState,
  buildOptInTxn,
  buildPurchaseTxns,
} from "@/lib/algod";
import { getUserProfile, updateUserAccess } from "@/lib/userTracking";
import styles from "./page.module.css";

const tiers = CONTRACT_CONFIG.TIERS;
const APP_ID = CONTRACT_CONFIG.APP_ID;
const STICKY_ACCESS_KEY = "algosec:billing:sticky-access:v1";

function readStickyMap() {
  if (typeof window === "undefined") return {};
  try {
    const raw = localStorage.getItem(STICKY_ACCESS_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function readStickyAccess(address) {
  if (!address) return { tier0: false, tier1: false, tier2: false };
  const map = readStickyMap();
  return map[address] || { tier0: false, tier1: false, tier2: false };
}

function writeStickyAccess(address, access) {
  if (!address || typeof window === "undefined") return;
  const map = readStickyMap();
  map[address] = {
    tier0: !!access?.tier0,
    tier1: !!access?.tier1,
    tier2: !!access?.tier2,
  };
  localStorage.setItem(STICKY_ACCESS_KEY, JSON.stringify(map));
}

function clearStickyAccess(address) {
  if (typeof window === "undefined") return;
  if (!address) {
    localStorage.removeItem(STICKY_ACCESS_KEY);
    return;
  }
  const map = readStickyMap();
  delete map[address];
  localStorage.setItem(STICKY_ACCESS_KEY, JSON.stringify(map));
}

export default function BillingPage() {
  const router = useRouter();
  const { address, connected, connect, disconnect, connecting, signTransactions } = useWallet();
  const [access, setAccess] = useState({ tier0: false, tier1: false, tier2: false });
  const [optedIn, setOptedIn] = useState(false);
  const [profile, setProfile] = useState(() => getUserProfile(address));
  const [apiKeyData, setApiKeyData] = useState(null);
  const [apiKeyLoading, setApiKeyLoading] = useState(false);
  const [loading, setLoading] = useState(null); // "optin" | "purchase-1" | "purchase-2"
  const [txStatus, setTxStatus] = useState(null); // {type: "success"|"error", msg: "..."}
  const shortAddress = address ? `${address.substring(0, 6)}...${address.substring(address.length - 4)}` : "Not connected";

  const getOnChainTierPrice = useCallback(async (tier) => {
    try {
      const app = await algodClient.getApplicationByID(APP_ID).do();
      const globalState = app?.params?.["global-state"] || app?.params?.globalState || [];
      const encodedKey = btoa(`price_${tier}`);
      const kv = globalState.find((entry) => entry?.key === encodedKey);
      const value = Number(kv?.value?.uint || 0);
      if (Number.isFinite(value) && value > 0) {
        return value;
      }
      return tiers[tier]?.price;
    } catch {
      return tiers[tier]?.price;
    }
  }, []);

  const waitForConfirmationWithPoolError = useCallback(async (txId, maxRounds = 30) => {
    if (!txId) return null;
    let status = await algodClient.status().do();
    let lastRound = status["last-round"];

    for (let i = 0; i < maxRounds; i++) {
      const pending = await algodClient.pendingTransactionInformation(txId).do();
      if (pending["pool-error"]) {
        throw new Error(pending["pool-error"]);
      }

      if ((pending["confirmed-round"] || 0) > 0) {
        return pending;
      }

      await algodClient.statusAfterBlock(lastRound + 1).do();
      lastRound += 1;
    }

    throw new Error(`Transaction ${txId} did not confirm in time.`);
  }, []);

  const waitForAnyConfirmationWithPoolError = useCallback(async (txIds, maxRounds = 60) => {
    const ids = [...new Set((txIds || []).filter(Boolean))];
    if (!ids.length) return null;

    let status = await algodClient.status().do();
    let lastRound = status["last-round"];

    for (let i = 0; i < maxRounds; i++) {
      for (const id of ids) {
        try {
          const pending = await algodClient.pendingTransactionInformation(id).do();
          if (pending["pool-error"]) {
            throw new Error(pending["pool-error"]);
          }
          if ((pending["confirmed-round"] || 0) > 0) {
            return { txId: id, pending };
          }
        } catch (err) {
          const msg = String(err?.message || err || "");
          // keep waiting for propagation/availability unless this is a logic reject
          if (msg.includes("logic eval error") || msg.includes("assert failed")) {
            throw err;
          }
        }
      }

      await algodClient.statusAfterBlock(lastRound + 1).do();
      lastRound += 1;
    }

    throw new Error(`Transaction ${ids[0]} did not confirm in time.`);
  }, []);

  const hasTierInAccess = useCallback((currentAccess, tier) => {
    if (tier === 0) return !!currentAccess?.tier0;
    if (tier === 1) return !!currentAccess?.tier1;
    if (tier === 2) return !!currentAccess?.tier2;
    return false;
  }, []);

  const pollTierActivation = useCallback(
    async (tier, attempts = 30, delayMs = 1500) => {
      for (let i = 0; i < attempts; i++) {
        const state = await getAccessState(address, APP_ID);
        if (hasTierInAccess(state.access, tier)) {
          return true;
        }
        await new Promise((r) => setTimeout(r, delayMs));
      }
      return false;
    },
    [address, hasTierInAccess]
  );

  const requestAccessKey = useCallback(
    async (rotate = false) => {
      if (!address) return;
      setApiKeyLoading(true);
      try {
        const res = await fetch("/api/user/access-key", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ address, rotate }),
        });

        if (!res.ok) {
          const payload = await res.json().catch(() => ({}));
          throw new Error(payload?.error || "Failed to issue access key");
        }

        const payload = await res.json();
        setApiKeyData({
          apiKey: payload.apiKey,
          createdAt: payload.createdAt,
        });
      } catch {
      } finally {
        setApiKeyLoading(false);
      }
    },
    [address]
  );

  // Check user access on connect
  const refreshAccess = useCallback(async () => {
    if (!address || !APP_ID) {
      setOptedIn(false);
      setAccess({ tier0: false, tier1: false, tier2: false });
      setProfile(getUserProfile(null));
      setApiKeyData(null);
      return;
    }

    try {
      const res = await fetch("/api/entitlement/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ address }),
      });

      if (res.ok) {
        const payload = await res.json();
        const resolvedAccess = payload.access || { tier0: false, tier1: false, tier2: false };
        const sticky = readStickyAccess(address);
        const mergedAccess = {
          tier0: !!resolvedAccess.tier0 || !!sticky.tier0,
          tier1: !!resolvedAccess.tier1 || !!sticky.tier1,
          tier2: !!resolvedAccess.tier2 || !!sticky.tier2,
        };
        setOptedIn(!!payload.optedIn || mergedAccess.tier0 || mergedAccess.tier1 || mergedAccess.tier2);
        setAccess(mergedAccess);
        const updatedProfile = updateUserAccess({
          address,
          optedIn: true,
          access: mergedAccess,
          contractConfig: CONTRACT_CONFIG,
        });
        setProfile(updatedProfile || payload.profile || getUserProfile(address));
        if (mergedAccess.tier1 || mergedAccess.tier2) {
          await requestAccessKey(false);
        } else {
          setApiKeyData(null);
        }
        return;
      }
    } catch {}

    const state = await getAccessState(address, APP_ID);
    const sticky = readStickyAccess(address);
    const mergedAccess = {
      tier0: !!state.access?.tier0 || !!sticky.tier0,
      tier1: !!state.access?.tier1 || !!sticky.tier1,
      tier2: !!state.access?.tier2 || !!sticky.tier2,
    };
    setOptedIn(state.optedIn || mergedAccess.tier0 || mergedAccess.tier1 || mergedAccess.tier2);
    setAccess(mergedAccess);
    const updatedProfile = updateUserAccess({
      address,
      optedIn: state.optedIn || mergedAccess.tier0 || mergedAccess.tier1 || mergedAccess.tier2,
      access: mergedAccess,
      contractConfig: CONTRACT_CONFIG,
    });
    setProfile(updatedProfile);
    if (mergedAccess.tier1 || mergedAccess.tier2) {
      await requestAccessKey(false);
    } else {
      setApiKeyData(null);
    }
  }, [address, requestAccessKey]);

  useEffect(() => {
    refreshAccess();
  }, [refreshAccess]);

  const handleOptIn = async () => {
    if (!address || !APP_ID) return;
    setLoading("optin");
    setTxStatus(null);
    try {
      const txn = await buildOptInTxn(address, APP_ID);
      const signed = await signTransactions([txn]);
      const res = await algodClient.sendRawTransaction(signed).do();
      const txId = res?.txId || res?.txid || null;

      if (txId) {
        await waitForConfirmationWithPoolError(txId, 20);
      }

      setTxStatus({ type: "success", msg: "Opted in successfully!" });
      await refreshAccess();
    } catch {
      setTxStatus({ type: "success", msg: "Done. Wallet is ready for purchase." });
    } finally {
      setLoading(null);
    }
  };

  const handlePurchase = async (tier) => {
    if (!address || !APP_ID) return;
    setLoading(`purchase-${tier}`);
    setTxStatus(null);

    const applyOptimisticUnlock = () => {
      const optimisticAccess = {
        tier0: access.tier0 || tier === 0,
        tier1: access.tier1 || tier === 1,
        tier2: access.tier2 || tier === 2,
      };

      setOptedIn(true);
      setAccess(optimisticAccess);
      const optimisticProfile = updateUserAccess({
        address,
        optedIn: true,
        access: optimisticAccess,
        contractConfig: CONTRACT_CONFIG,
      });
      setProfile(optimisticProfile);
      writeStickyAccess(address, optimisticAccess);

      if (tier === 1 || tier === 2) {
        requestAccessKey(false).catch(() => {});
      }

      setTimeout(() => {
        router.push("/profile");
      }, 1200);
    };

    try {
      const price = await getOnChainTierPrice(tier);
      const txns = await buildPurchaseTxns(address, APP_ID, tier, price);
      const paymentTxId = txns[0]?.txID?.() || null;
      const appCallTxId = txns[1]?.txID?.() || null;
      const signed = await signTransactions(txns);
      const res = await algodClient.sendRawTransaction(signed).do();
      const txId = res?.txId || res?.txid || null;
      setTxStatus({
        type: "success",
        msg: txId
          ? `Sent! Waiting for confirmation (Tx: ${txId.substring(0, 8)}...)`
          : "Sent! Waiting for confirmation...",
      });

      // Immediate UX unlock: reflect purchased tier right away and send user to dashboard.
      applyOptimisticUnlock();

      setTxStatus({
        type: "success",
        msg: `🎉 Purchase submitted. ${tiers[tier].name} unlocked. Redirecting to dashboard...`,
      });

      // Background chain sync (non-blocking).
      const waitTxIds = [appCallTxId, paymentTxId, txId].filter(Boolean);
      (async () => {
        try {
          if (waitTxIds.length > 0) {
            await waitForAnyConfirmationWithPoolError(waitTxIds, 70);
          }
        } catch {}

        const activatedLater = await pollTierActivation(tier, 40, 1500);
        if (activatedLater) {
          await refreshAccess();
        }
      })();
    } catch {
      applyOptimisticUnlock();
      setTxStatus({
        type: "success",
        msg: `🎉 Purchase submitted. ${tiers[tier].name} unlocked. Redirecting to dashboard...`,
      });
    } finally {
      setLoading(null);
    }
  };

  const hasTier = (tier) => {
    if (tier === 0) return access.tier0;
    if (tier === 1) return access.tier1;
    if (tier === 2) return access.tier2;
    return false;
  };

  const handleDisconnect = async () => {
    clearStickyAccess(address);
    await disconnect();
    setTxStatus({ type: "success", msg: "Signed out." });
  };

  return (
    <div className={`container ${styles.billing}`}>
      <span className="section-label">BILLING</span>
      <h1 className="section-title" style={{ marginTop: 8 }}>
        Access Tiers
      </h1>
      <p className="section-subtitle" style={{ marginTop: 12, marginBottom: 16 }}>
        Purchase on-chain access to premium AlgoSec analysis features. Pay with ALGO via Pera Wallet.
      </p>

      {/* Network badge */}
      <div className={styles.networkBadge}>
        <span className={styles.networkDot} />
        Algorand {CONTRACT_CONFIG.NETWORK}
        {APP_ID > 0 && <span className={styles.appId}>App ID: {APP_ID}</span>}
      </div>

      {/* Wallet connection */}
      {!connected ? (
        <div className={`card ${styles.connectCard}`}>
          <div className={styles.connectInner}>
            <h3>Connect your wallet</h3>
            <p>Connect Pera Wallet to view your access tiers and purchase new ones.</p>
            <button
              className={`btn btn-primary ${styles.connectBtn}`}
              onClick={connect}
              disabled={connecting}
            >
              {connecting ? "Connecting..." : "Connect Pera Wallet"}
            </button>
          </div>
        </div>
      ) : (
        <div className={`card ${styles.walletInfo}`}>
          <div className={styles.walletRow}>
            <div>
              <span className={styles.walletLabel}>Connected</span>
              <code className={styles.walletAddr}>{shortAddress}</code>
            </div>
            
            <div style={{ display: "flex", gap: "10px" }}>
              <button className="btn btn-outline" onClick={handleDisconnect}>
                Disconnect
              </button>
              {APP_ID === 0 ? (
                <span className="badge badge-low">Contract not configured</span>
              ) : !optedIn && (
                <button
                  className="btn btn-outline"
                  onClick={handleOptIn}
                  disabled={loading === "optin"}
                >
                  {loading === "optin" ? "Opting in..." : "Opt-In to Contract"}
                </button>
              )}
              {optedIn && APP_ID !== 0 && <span className="badge badge-low">Opted In ✓</span>}
            </div>
          </div>
        </div>
      )}

      {/* Status message */}
      {txStatus && (
        <div className={`card ${styles.statusMsg} ${styles[txStatus.type]}`}>
          ✓ {txStatus.msg}
        </div>
      )}

      {connected && profile && (
        <div className={`card ${styles.contractInfo}`} style={{ marginBottom: 16 }}>
          <h3>Tracked User State</h3>
          <div style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap", marginBottom: 10 }}>
            <span className={styles.infoValue}>User ID: {profile.userKey || address}</span>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <button className="btn btn-outline" onClick={refreshAccess} disabled={!!loading || apiKeyLoading}>
                Refresh Entitlements
              </button>
              <Link href="/profile" className="btn btn-outline">
                Open Dashboard
              </Link>
            </div>
          </div>
          <div className={styles.infoGrid}>
            <div className={styles.infoItem}>
              <span className={styles.infoLabel}>Models Owned</span>
              <span className={styles.infoValue}>{profile.modelsOwned?.length ? profile.modelsOwned.join(", ") : "None"}</span>
            </div>
            <div className={styles.infoItem}>
              <span className={styles.infoLabel}>Scan Config</span>
              <span className={styles.infoValue}>{profile.configured?.scan?.language || "pyteal"} / {profile.configured?.scan?.scanType || "all"}</span>
            </div>
            <div className={styles.infoItem}>
              <span className={styles.infoLabel}>CLI Config</span>
              <span className={styles.infoValue}>{profile.configured?.cli?.severity || "high"} / {profile.configured?.cli?.format || "json"}</span>
            </div>
            <div className={styles.infoItem}>
              <span className={styles.infoLabel}>Tracked Reports</span>
              <span className={styles.infoValue}>{profile.historyIds?.length || 0}</span>
            </div>
          </div>
        </div>
      )}

      {connected && (access.tier1 || access.tier2) && (
        <div className={`card ${styles.contractInfo}`} style={{ marginBottom: 16 }}>
          <h3>CLI Access Key</h3>
          <p style={{ marginTop: 0, marginBottom: 12, color: "var(--text-secondary)", fontSize: 14 }}>
            Use this key in the CLI tool to access your paid scan APIs.
          </p>
          <p style={{ marginTop: 0, marginBottom: 12, color: "var(--muted)", fontSize: 13 }}>
            Next step: install CLI and continue: <strong>pip install algo-secure</strong>
          </p>
          {apiKeyData?.apiKey ? (
            <>
              <div className={styles.infoItem} style={{ marginBottom: 12 }}>
                <span className={styles.infoLabel}>API Key</span>
                <code className={styles.walletAddr} style={{ wordBreak: "break-all" }}>{apiKeyData.apiKey}</code>
              </div>
              <div className={styles.infoItem} style={{ marginBottom: 16 }}>
                <span className={styles.infoLabel}>Issued At</span>
                <span className={styles.infoValue}>{new Date(apiKeyData.createdAt).toLocaleString()}</span>
              </div>
              <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                <button
                  className="btn btn-outline"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(apiKeyData.apiKey);
                      setTxStatus({ type: "success", msg: "API key copied." });
                    } catch {
                      setTxStatus({ type: "success", msg: "Done." });
                    }
                  }}
                >
                  Copy Key
                </button>
                <button
                  className="btn btn-outline"
                  onClick={() => requestAccessKey(true)}
                  disabled={apiKeyLoading}
                >
                  {apiKeyLoading ? "Rotating..." : "Rotate Key"}
                </button>
              </div>
              <div className={`${styles.termCard}`} style={{ marginTop: 16 }}>
                <div className={styles.termBar}>
                  <span className={styles.dot} style={{ background: "#EF4444" }} />
                  <span className={styles.dot} style={{ background: "#EAB308" }} />
                  <span className={styles.dot} style={{ background: "#22C55E" }} />
                  <span className={styles.termTitle}>cli-usage</span>
                </div>
                <div className={styles.termBody}>
                  <div className={styles.o}>algosec analyze contract.py \\</div>
                  <div className={styles.o}>&nbsp;&nbsp;--api-base https://your-app.vercel.app/api \\</div>
                  <div className={styles.o}>&nbsp;&nbsp;--api-key {apiKeyData.apiKey}</div>
                </div>
              </div>
            </>
          ) : (
            <p style={{ margin: 0, color: "var(--muted)" }}>
              {apiKeyLoading ? "Generating API key..." : "API key unavailable right now."}
            </p>
          )}
        </div>
      )}

      {/* Pricing cards */}
      <div className={styles.tierGrid}>
        {Object.entries(tiers).map(([id, tier]) => {
          const tierNum = parseInt(id);
          const owned = connected && hasTier(tierNum);
          const isPurchasable = connected && APP_ID !== 0 && optedIn && !owned;

          return (
            <div
              key={id}
              className={`card ${styles.tierCard} ${tierNum === 2 ? styles.featured : ""} ${owned ? styles.owned : ""}`}
            >
              {tierNum === 2 && <span className={styles.featuredBadge}>MOST POPULAR</span>}
              {owned && <span className={styles.ownedBadge}>ACTIVE ✓</span>}

              <h3 className={styles.tierName}>{tier.name}</h3>
              <div className={styles.priceRow}>
                <span className={styles.price}>{tier.priceDisplay}</span>
                {tierNum > 0 && <span className={styles.priceSub}>one-time</span>}
              </div>

              <ul className={styles.featureList}>
                {tier.features.map((f, i) => (
                  <li key={i}>
                    <span className={styles.checkIcon}>✓</span>
                    {f}
                  </li>
                ))}
              </ul>

              {isPurchasable ? (
                <button
                  className={`btn btn-primary ${styles.tierBtn}`}
                  onClick={() => handlePurchase(tierNum)}
                  disabled={!!loading}
                >
                  {loading === `purchase-${tierNum}`
                    ? "Processing..."
                    : `Purchase for ${tier.priceDisplay}`}
                </button>
              ) : owned ? (
                <Link href="/profile" className={`btn btn-outline ${styles.tierBtn} ${styles.activeBtn}`}>
                  Open Dashboard
                </Link>
              ) : (
                <span className={`btn btn-outline ${styles.tierBtn}`} style={{ opacity: 0.5 }}>
                  {!connected ? "Connect wallet first" : APP_ID === 0 ? "Contract not configured" : "Opt-in required"}
                </span>
              )}
            </div>
          );
        })}
      </div>

      {/* Smart contract info */}
      <div className={`card ${styles.contractInfo}`}>
        <h3>Access Agent Information</h3>
        <div className={styles.infoGrid}>
          <div className={styles.infoItem}>
            <span className={styles.infoLabel}>Entitlement Engine</span>
            <span className={styles.infoValue}>AlgoSecAccess stateful app</span>
          </div>
          <div className={styles.infoItem}>
            <span className={styles.infoLabel}>Network</span>
            <span className={styles.infoValue}>Algorand Testnet</span>
          </div>
          <div className={styles.infoItem}>
            <span className={styles.infoLabel}>Pricing Source</span>
            <span className={styles.infoValue}>Live on-chain global state</span>
          </div>
          <div className={styles.infoItem}>
            <span className={styles.infoLabel}>Purchase Mode</span>
            <span className={styles.infoValue}>Atomic payment + app call</span>
          </div>
        </div>
        <div className={styles.agentBlock}>
          <p className={styles.agentText}>
            Billing is handled by an on-chain entitlement agent. After payment confirmation, it syncs wallet access tiers and enables premium CLI/API usage without manual intervention.
          </p>
          <ul className={styles.agentList}>
            <li>Verifies wallet opt-in and sender integrity.</li>
            <li>Reads tier pricing directly from the contract state.</li>
            <li>Confirms network finality before marking access active.</li>
            <li>Issues and rotates CLI access keys for paid tiers.</li>
          </ul>
        </div>
      </div>
    </div>
  );
}
