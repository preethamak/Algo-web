"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useWallet } from "@/components/WalletProvider";
import { getLatestUserReport } from "@/lib/userTracking";
import styles from "./page.module.css";

export default function ResultsPage() {
  const { address } = useWallet();
  const [filter, setFilter] = useState("All");
  const localResult = useMemo(() => {
    const tracked = getLatestUserReport(address);
    if (tracked?.output) {
      return {
        ...tracked.output,
        reportId: tracked.id,
      };
    }

    if (typeof window === "undefined") return null;
    const raw = sessionStorage.getItem("algosec:lastScan");
    if (!raw) return null;
    try {
      return JSON.parse(raw);
    } catch {
      return null;
    }
  }, [address]);
  const [serverResultState, setServerResultState] = useState({
    address: null,
    result: null,
  });
  const result =
    serverResultState.address === (address || null) && serverResultState.result
      ? serverResultState.result
      : localResult;

  useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        const query = address ? `?address=${encodeURIComponent(address)}` : "";
        const res = await fetch(`/api/user/latest-report${query}`, { cache: "no-store" });
        if (!res.ok) return;
        const payload = await res.json();
        const report = payload?.report;
        if (!cancelled && report?.output) {
          setServerResultState({
            address: address || null,
            result: { ...report.output, reportId: report.id },
          });
        }
      } catch {}
    }

    load();

    return () => {
      cancelled = true;
    };
  }, [address]);

  const filteredFindings = useMemo(() => {
    if (!result?.findings) return [];
    if (filter === "All") return result.findings;
    return result.findings.filter(
      (finding) => finding.severity.toLowerCase() === filter.toLowerCase()
    );
  }, [filter, result]);

  return (
    <div className={`container ${styles.results}`}>
      <span className="section-label">RESULTS</span>
      <h1 className="section-title" style={{marginTop:8}}>Analysis Results</h1>
      <p className="section-subtitle" style={{marginTop:12,marginBottom:32}}>View contract vulnerability findings grouped by severity level.</p>

      {/* Filters */}
      <div className={styles.filters}>
        {["All","Critical","High","Medium","Low"].map((f) => (
          <button
            key={f}
            onClick={() => setFilter(f)}
            className={`btn ${filter === f ? "btn-primary" : "btn-outline"} ${styles.filterBtn}`}
          >
            {f}
          </button>
        ))}
      </div>

      {!result ? (
        <div className={`card ${styles.emptyCard}`}>
          <div className={styles.empty}>
            <span className={styles.emptyIcon}>🛡️</span>
            <h3>No analysis results yet</h3>
            <p>Paste a contract in the Workbench and run an analysis to see findings here.</p>
          </div>
        </div>
      ) : (
        <>
          <div className={`card ${styles.emptyCard}`} style={{ marginBottom: 16 }}>
            <p style={{ margin: 0 }}>
              <strong>Total findings:</strong> {result.summary?.findings || 0} &nbsp;|&nbsp;
              <strong>Critical:</strong> {result.summary?.critical || 0} &nbsp;|&nbsp;
              <strong>High:</strong> {result.summary?.high || 0} &nbsp;|&nbsp;
              <strong>Medium:</strong> {result.summary?.medium || 0} &nbsp;|&nbsp;
              <strong>Low:</strong> {result.summary?.low || 0}
            </p>
            {result.reportId && (
              <p style={{ marginTop: 10, marginBottom: 0 }}>
                <Link href={`/report/${result.reportId}`} className="section-label">
                  Open full report →
                </Link>
              </p>
            )}
          </div>

          <div className={`card ${styles.emptyCard}`}>
            {filteredFindings.length === 0 ? (
              <div className={styles.empty}>
                <span className={styles.emptyIcon}>✅</span>
                <h3>No findings for {filter}</h3>
              </div>
            ) : (
              <div style={{ display: "grid", gap: 12 }}>
                {filteredFindings.map((finding) => (
                  <div key={finding.id} style={{ border: "1px solid rgba(255,255,255,0.08)", borderRadius: 10, padding: 14 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                      <strong>{finding.id} — {finding.title}</strong>
                      <span className={`badge badge-${finding.severity === "critical" ? "high" : finding.severity === "high" ? "medium" : "low"}`}>
                        {finding.severity.toUpperCase()}
                      </span>
                    </div>
                    <p style={{ marginTop: 8, marginBottom: 0, opacity: 0.9 }}>{finding.recommendation}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
