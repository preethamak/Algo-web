"use client";
import { useState, useEffect, useCallback } from "react";
import { useWallet } from "@/components/WalletProvider";
import {
  CONTRACT_CONFIG,
  algodClient,
  isOptedIn,
  getUserAccess,
  buildOptInTxn,
  buildPurchaseTxns,
} from "@/lib/algod";
import styles from "./page.module.css";

const tiers = CONTRACT_CONFIG.TIERS;
const APP_ID = CONTRACT_CONFIG.APP_ID;

export default function BillingPage() {
  const { address, connected, connect, connecting, signTransactions } = useWallet();
  const [access, setAccess] = useState({ tier0: false, tier1: false, tier2: false });
  const [optedIn, setOptedIn] = useState(false);
  const [loading, setLoading] = useState(null); // "optin" | "purchase-1" | "purchase-2"
  const [txStatus, setTxStatus] = useState(null); // {type: "success"|"error", msg: "..."}

  // Check user access on connect
  const refreshAccess = useCallback(async () => {
    if (!address || !APP_ID) return;
    const opted = await isOptedIn(address, APP_ID);
    setOptedIn(opted);
    if (opted) {
      const acc = await getUserAccess(address, APP_ID);
      setAccess(acc);
    }
  }, [address]);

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
      await algodClient.sendRawTransaction(signed).do();
      setOptedIn(true);
      setTxStatus({ type: "success", msg: "Opted in successfully!" });
    } catch (err) {
      setTxStatus({ type: "error", msg: err.message || "Opt-in failed" });
    } finally {
      setLoading(null);
    }
  };

  const handleDeploy = async () => {
    if (!address) return;
    setLoading("deploy");
    setTxStatus({ type: "success", msg: "Compiling PyTeal and preparing deployment..." });
    try {
      const txn = await buildDeployTxn(address);
      setTxStatus({ type: "success", msg: "Please sign the deployment transaction in Pera Wallet." });
      const signed = await signTransactions([txn]);
      setTxStatus({ type: "success", msg: "Deploying contract to testnet..." });
      
      const res = await algodClient.sendRawTransaction(signed).do();
      const txId = res.txId || res.txid;
      
      // Wait for confirmation
      let confirmed = false;
      let newAppId = 0;
      for (let i = 0; i < 15; i++) {
        try {
          const info = await algodClient.pendingTransactionInformation(txId).do();
          if (info["confirmed-round"] > 0) {
            confirmed = true;
            newAppId = info["application-index"];
            break;
          }
        } catch(e) {}
        await new Promise(r => setTimeout(r, 2000));
      }
      
      if (confirmed && newAppId) {
        setTxStatus({
          type: "success",
          msg: `Deployed! App ID: ${newAppId}. Update src/lib/algod.js to use this ID.`,
        });
      } else {
        setTxStatus({ type: "error", msg: `Transaction sent (${txId}) but timeout waiting for confirmation.` });
      }
    } catch (err) {
      setTxStatus({ type: "error", msg: err.message || "Deployment failed" });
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
      const txId = res.txId || res.txid;
      setTxStatus({
        type: "success",
        msg: `Sent! Waiting for confirmation (Tx: ${txId.substring(0, 8)}...)`,
      });

      // Wait for confirmation
      let confirmed = false;
      for (let i = 0; i < 15; i++) {
        try {
          const info = await algodClient.pendingTransactionInformation(txId).do();
          if (info["confirmed-round"] > 0) {
            confirmed = true;
            break;
          }
        } catch(e) {}
        await new Promise(r => setTimeout(r, 2000));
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
              <code className={styles.walletAddr}>
                {address.substring(0, 6)}...{address.substring(address.length - 4)}
              </code>
            </div>
            
            <div style={{ display: "flex", gap: "10px" }}>
              {APP_ID === 0 ? (
                <button
                  className="btn btn-primary"
                  onClick={handleDeploy}
                  disabled={loading === "deploy"}
                >
                  {loading === "deploy" ? "Deploying..." : "Deploy Contract"}
                </button>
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

      {/* Pricing cards */}
      <div className={styles.tierGrid}>
        {Object.entries(tiers).map(([id, tier]) => {
          const tierNum = parseInt(id);
          const owned = connected && hasTier(tierNum);
          const isPurchasable = connected && optedIn && !owned;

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
                  {!connected ? "Connect wallet first" : "Opt-in required"}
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
              Txn[0]: Payment → App Address &nbsp;&nbsp;(5 or 10 ALGO)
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
