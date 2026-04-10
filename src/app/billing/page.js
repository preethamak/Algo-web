"use client";
import { useState, useEffect, useCallback } from "react";
import algosdk from "algosdk";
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

export default function BillingPage() {
  const { address, connected, connect, disconnect, connecting, signTransactions } = useWallet();
  const [access, setAccess] = useState({ tier0: false, tier1: false, tier2: false });
  const [optedIn, setOptedIn] = useState(false);
  const [profile, setProfile] = useState(() => getUserProfile(address));
  const [apiKeyData, setApiKeyData] = useState(null);
  const [apiKeyLoading, setApiKeyLoading] = useState(false);
  const [loading, setLoading] = useState(null); // "optin" | "purchase-1" | "purchase-2"
  const [txStatus, setTxStatus] = useState(null); // {type: "success"|"error", msg: "..."}
  const shortAddress = address ? `${address.substring(0, 6)}...${address.substring(address.length - 4)}` : "Not connected";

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
      } catch (err) {
        setTxStatus({ type: "error", msg: err?.message || "Unable to issue API key" });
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
        setOptedIn(!!payload.optedIn);
        const resolvedAccess = payload.access || { tier0: false, tier1: false, tier2: false };
        setAccess(resolvedAccess);
        setProfile(payload.profile || getUserProfile(address));
        if (resolvedAccess.tier1 || resolvedAccess.tier2) {
          await requestAccessKey(false);
        } else {
          setApiKeyData(null);
        }
        return;
      }
    } catch {}

    const state = await getAccessState(address, APP_ID);
    setOptedIn(state.optedIn);
    setAccess(state.access);
    const updatedProfile = updateUserAccess({
      address,
      optedIn: state.optedIn,
      access: state.access,
      contractConfig: CONTRACT_CONFIG,
    });
    setProfile(updatedProfile);
    if (state.access?.tier1 || state.access?.tier2) {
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
        await algosdk.waitForConfirmation(algodClient, txId, 8);
      }

      setTxStatus({ type: "success", msg: "Opted in successfully!" });
      await refreshAccess();
    } catch (err) {
      setTxStatus({ type: "error", msg: err.message || "Opt-in failed" });
    } finally {
      setLoading(null);
    }
  };

  const handlePurchase = async (tier) => {
    if (!address || !APP_ID) return;
    setLoading(`purchase-${tier}`);
    setTxStatus(null);
    try {
      const price = tiers[tier].price;
      const txns = await buildPurchaseTxns(address, APP_ID, tier, price);
      const signed = await signTransactions(txns);
      const res = await algodClient.sendRawTransaction(signed).do();
      const txId = res?.txId || res?.txid || null;
      setTxStatus({
        type: "success",
        msg: txId
          ? `Sent! Waiting for confirmation (Tx: ${txId.substring(0, 8)}...)`
          : "Sent! Waiting for confirmation...",
      });

      // Wait for confirmation
      let confirmed = !txId;
      if (txId) {
        for (let i = 0; i < 15; i++) {
          try {
            const info = await algodClient.pendingTransactionInformation(txId).do();
            if (info["confirmed-round"] > 0) {
              confirmed = true;
              break;
            }
          } catch {}
          await new Promise((r) => setTimeout(r, 2000));
        }
      }

      if (confirmed) {
        setTxStatus({
          type: "success",
          msg: `Purchased ${tiers[tier].name} tier successfully!`,
        });
      } else {
        setTxStatus({
          type: "error",
          msg: `Transaction ${txId} took too long to confirm.`,
        });
      }
      
      await refreshAccess();
    } catch (err) {
      setTxStatus({ type: "error", msg: err.message || "Purchase failed" });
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
              <button className="btn btn-outline" onClick={disconnect}>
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
          {txStatus.type === "success" ? "✓" : "✗"} {txStatus.msg}
        </div>
      )}

      {connected && profile && (
        <div className={`card ${styles.contractInfo}`} style={{ marginBottom: 16 }}>
          <h3>Tracked User State</h3>
          <div style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap", marginBottom: 10 }}>
            <span className={styles.infoValue}>User ID: {profile.userKey || address}</span>
            <button className="btn btn-outline" onClick={refreshAccess} disabled={!!loading || apiKeyLoading}>
              Refresh Entitlements
            </button>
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
                      setTxStatus({ type: "error", msg: "Could not copy API key." });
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
                <span className={`btn btn-outline ${styles.tierBtn} ${styles.activeBtn}`}>
                  Access granted
                </span>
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
        <h3>Smart Contract Details</h3>
        <div className={styles.infoGrid}>
          <div className={styles.infoItem}>
            <span className={styles.infoLabel}>Network</span>
            <span className={styles.infoValue}>Algorand Testnet</span>
          </div>
          <div className={styles.infoItem}>
            <span className={styles.infoLabel}>Contract</span>
            <span className={styles.infoValue}>AlgoSecAccess (Stateful App)</span>
          </div>
          <div className={styles.infoItem}>
            <span className={styles.infoLabel}>Language</span>
            <span className={styles.infoValue}>PyTeal → TEAL v10</span>
          </div>
          <div className={styles.infoItem}>
            <span className={styles.infoLabel}>Payment</span>
            <span className={styles.infoValue}>Atomic Group Transaction</span>
          </div>
        </div>
        <div className={`${styles.termCard}`}>
          <div className={styles.termBar}>
            <span className={styles.dot} style={{ background: "#EF4444" }} />
            <span className={styles.dot} style={{ background: "#EAB308" }} />
            <span className={styles.dot} style={{ background: "#22C55E" }} />
            <span className={styles.termTitle}>purchase-flow</span>
          </div>
          <div className={styles.termBody}>
            <div className={styles.o}>
              # Purchase flow (atomic group of 2 transactions):
            </div>
            <div className={styles.o}>&nbsp;</div>
            <div className={styles.o}>
              Txn[0]: Payment → App Address &nbsp;&nbsp;(0.5 or 1 ALGO)
            </div>
            <div className={styles.o}>
              Txn[1]: App Call → &quot;purchase&quot; &nbsp;&nbsp;(tier 1 or 2)
            </div>
            <div className={styles.o}>&nbsp;</div>
            <div className={styles.o}>
              # Contract validates:
            </div>
            <div className={styles.o}>
              &nbsp;&nbsp;✓ Payment amount matches tier price
            </div>
            <div className={styles.o}>
              &nbsp;&nbsp;✓ Payment goes to app escrow address
            </div>
            <div className={styles.o}>
              &nbsp;&nbsp;✓ No CloseRemainderTo or RekeyTo set
            </div>
            <div className={styles.o}>
              &nbsp;&nbsp;✓ Same sender for both transactions
            </div>
            <div className={styles.o}>&nbsp;</div>
            <div className={styles.o}>
              # On success: local state updated → tier_N = 1
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
