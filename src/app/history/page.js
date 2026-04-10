"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useWallet } from "@/components/WalletProvider";
import { getUserHistory } from "@/lib/userTracking";
import styles from "./page.module.css";

export default function HistoryPage() {
  const { address } = useWallet();
  const localReports = useMemo(() => getUserHistory(address), [address]);
  const [serverState, setServerState] = useState({
    address: null,
    reports: null,
  });
  const reports =
    serverState.address === (address || null) && Array.isArray(serverState.reports)
      ? serverState.reports
      : localReports;

  useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        const query = address ? `?address=${encodeURIComponent(address)}` : "";
        const res = await fetch(`/api/user/history${query}`, { cache: "no-store" });
        if (!res.ok) return;
        const payload = await res.json();
        if (!cancelled && Array.isArray(payload?.reports)) {
          setServerState({
            address: address || null,
            reports: payload.reports,
          });
        }
      } catch {}
    }

    load();
    return () => {
      cancelled = true;
    };
  }, [address]);

  return (
    <div className={`container ${styles.history}`}>
      <span className="section-label">LIVE METRICS</span>
      <h1 className="section-title" style={{marginTop:8}}>Analysis History & Metrics</h1>
      <p className="section-subtitle" style={{marginTop:12,marginBottom:32}}>View all previous contract analyses with timestamps, status, and report links.</p>

      <div className={`card ${styles.tableWrap}`}>
        <table className={styles.table}>
          <thead>
            <tr><th>Contract</th><th>Source</th><th>Language</th><th>Date</th><th>Findings</th><th>Score</th><th>Report</th></tr>
          </thead>
          <tbody>
            {reports.length === 0 ? (
              <tr className={styles.placeholder}><td colSpan={7}>
                <div className={styles.empty}><span className={styles.emptyIcon}>📜</span><h3>No analysis history</h3><p>Your analysis history will appear here after you analyze your first contract in the Workbench.</p></div>
              </td></tr>
            ) : (
              reports.map((report) => (
                <tr key={report.id}>
                  <td>{report.contractName}</td>
                  <td style={{ textTransform: "uppercase" }}>{report.source}</td>
                  <td>{report.language}</td>
                  <td>{new Date(report.createdAt).toLocaleString()}</td>
                  <td>{report.summary?.findings || 0}</td>
                  <td>{report.score}/100</td>
                  <td>
                    <Link href={`/report/${report.id}`} className={styles.reportLink}>
                      Open
                    </Link>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
