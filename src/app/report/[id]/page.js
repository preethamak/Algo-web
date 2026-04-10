"use client";
import { use, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { getReportById } from "@/lib/userTracking";
import styles from "./page.module.css";

export default function ReportPage({ params }) {
  const resolvedParams = use(params);
  const id = resolvedParams?.id;
  const fallbackReport = useMemo(() => getReportById(id), [id]);
  const [serverReportState, setServerReportState] = useState({ id: null, report: null, previousReport: null });
  const report = serverReportState.id === id && serverReportState.report
    ? serverReportState.report
    : fallbackReport;
  const previousReport = serverReportState.id === id ? serverReportState.previousReport : null;

  function saveFile(filename, content, contentType) {
    const blob = new Blob([content], { type: contentType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  }

  function exportJson() {
    if (!report) return;
    saveFile(`algosec-report-${report.id}.json`, JSON.stringify(report, null, 2), "application/json");
  }

  function exportMd() {
    if (!report) return;
    const md = `# AlgoSec Report ${report.id}\n\n` +
      `- Contract: ${report.contractName}\n` +
      `- Source: ${report.source}\n` +
      `- Language: ${report.language}\n` +
      `- Score: ${report.score}/100\n\n` +
      `## Summary\n` +
      `- Findings: ${report.summary?.findings || 0}\n` +
      `- Critical: ${report.summary?.critical || 0}\n` +
      `- High: ${report.summary?.high || 0}\n` +
      `- Medium: ${report.summary?.medium || 0}\n` +
      `- Low: ${report.summary?.low || 0}\n\n` +
      `## Findings\n` +
      (report.findings || []).map((f) => `- **${String(f.severity || "low").toUpperCase()}** ${f.title || f.id}\n  - ${f.recommendation || "No recommendation provided."}`).join("\n");

    saveFile(`algosec-report-${report.id}.md`, md, "text/markdown");
  }

  function exportHtml() {
    if (!report) return;
    const findings = (report.findings || []).map((f) => `<li><b>[${String(f.severity || "low").toUpperCase()}]</b> ${f.title || f.id}<br/><small>${f.recommendation || ""}</small></li>`).join("");
    const html = `<!doctype html><html><head><meta charset="utf-8"/><title>AlgoSec Report ${report.id}</title></head><body style="font-family:Arial,sans-serif;max-width:900px;margin:20px auto;padding:16px"><h1>AlgoSec Report ${report.id}</h1><p><b>Contract:</b> ${report.contractName}</p><p><b>Score:</b> ${report.score}/100</p><h2>Summary</h2><ul><li>Findings: ${report.summary?.findings || 0}</li><li>Critical: ${report.summary?.critical || 0}</li><li>High: ${report.summary?.high || 0}</li><li>Medium: ${report.summary?.medium || 0}</li><li>Low: ${report.summary?.low || 0}</li></ul><h2>Findings</h2><ol>${findings}</ol></body></html>`;
    saveFile(`algosec-report-${report.id}.html`, html, "text/html");
  }

  const diff = useMemo(() => {
    if (!report || !previousReport) return null;
    const curr = report.summary || {};
    const prev = previousReport.summary || {};
    return {
      findings: (curr.findings || 0) - (prev.findings || 0),
      critical: (curr.critical || 0) - (prev.critical || 0),
      high: (curr.high || 0) - (prev.high || 0),
      medium: (curr.medium || 0) - (prev.medium || 0),
      low: (curr.low || 0) - (prev.low || 0),
    };
  }, [report, previousReport]);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      if (!id) return;
      try {
        const res = await fetch(`/api/report/${encodeURIComponent(id)}`, {
          cache: "no-store",
        });
        if (!res.ok) return;
        const payload = await res.json();
        if (!cancelled) {
          setServerReportState({
            id,
            report: payload?.report || null,
            previousReport: payload?.previousReport || null,
          });
        }
      } catch {}
    }

    load();
    return () => {
      cancelled = true;
    };
  }, [id]);

  return (
    <div className={`container ${styles.report}`}>
      <span className="section-label">REPORT</span>
      <h1 className="section-title" style={{marginTop:8}}>Vulnerability Report</h1>
      <p className="section-subtitle" style={{marginTop:12}}>Report ID: <code className={styles.reportId}>{id}</code></p>

      {!report ? (
        <div className={`card ${styles.emptyCard}`}>
          <div className={styles.empty}>
            <span className={styles.emptyIcon}>📋</span>
            <h3>Report not found</h3>
            <p>No report data exists for ID &quot;{id}&quot;. Run a scan first, then access the generated report.</p>
          </div>
        </div>
      ) : (
        <>
          <div className={`card ${styles.metricsCard}`}>
            <div className={styles.actions}>
              <button className="btn btn-outline" onClick={exportJson}>Export JSON</button>
              <button className="btn btn-outline" onClick={exportMd}>Export MD</button>
              <button className="btn btn-outline" onClick={exportHtml}>Export HTML</button>
            </div>
            <div className={styles.metricsRow}>
              <span><strong>Contract:</strong> {report.contractName}</span>
              <span><strong>Source:</strong> {report.source?.toUpperCase()}</span>
              <span><strong>Language:</strong> {report.language}</span>
              <span><strong>Score:</strong> {report.score}/100</span>
            </div>
            <div className={styles.metricsRow}>
              <span><strong>Findings:</strong> {report.summary?.findings || 0}</span>
              <span><strong>Critical:</strong> {report.summary?.critical || 0}</span>
              <span><strong>High:</strong> {report.summary?.high || 0}</span>
              <span><strong>Medium:</strong> {report.summary?.medium || 0}</span>
              <span><strong>Low:</strong> {report.summary?.low || 0}</span>
            </div>
            {diff && (
              <div className={styles.metricsRow}>
                <span><strong>Diff vs previous:</strong></span>
                <span>Findings {diff.findings >= 0 ? `+${diff.findings}` : diff.findings}</span>
                <span>Critical {diff.critical >= 0 ? `+${diff.critical}` : diff.critical}</span>
                <span>High {diff.high >= 0 ? `+${diff.high}` : diff.high}</span>
                <span>Medium {diff.medium >= 0 ? `+${diff.medium}` : diff.medium}</span>
                <span>Low {diff.low >= 0 ? `+${diff.low}` : diff.low}</span>
              </div>
            )}
            <div className={styles.graphWrap}>
              {["critical", "high", "medium", "low"].map((sev) => {
                const value = report.summary?.[sev] || 0;
                const total = Math.max(1, report.summary?.findings || 1);
                const width = Math.min(100, Math.round((value / total) * 100));
                return (
                  <div key={sev} className={styles.graphRow}>
                    <span className={styles.graphLabel}>{sev.toUpperCase()}</span>
                    <div className={styles.graphBar}><div className={styles.graphFill} style={{ width: `${width}%` }} /></div>
                    <span className={styles.graphValue}>{value}</span>
                  </div>
                );
              })}
            </div>
          </div>

          <div className={`card ${styles.findingsCard}`}>
            {(report.findings || []).length === 0 ? (
              <div className={styles.empty}>
                <span className={styles.emptyIcon}>✅</span>
                <h3>No findings</h3>
                <p>This report has no vulnerabilities for the selected scan type.</p>
              </div>
            ) : (
              <div className={styles.findingsList}>
                {report.findings.map((finding) => (
                  <div key={finding.id} className={styles.findingItem}>
                    <div className={styles.findingHeader}>
                      <h4>{finding.id} — {finding.title}</h4>
                      <span className={`badge badge-${finding.severity === "critical" ? "critical" : finding.severity === "high" ? "high" : finding.severity === "medium" ? "medium" : "low"}`}>
                        {finding.severity}
                      </span>
                    </div>
                    <p>{finding.recommendation}</p>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div style={{ marginTop: 16 }}>
            <Link href="/history" className="section-label">← Back to history</Link>
          </div>
        </>
      )}

      <h3 className={styles.structTitle}>What a report includes</h3>
      <div className={styles.structGrid}>
        {[{i:"🔍",t:"Description",d:"Detailed explanation of each vulnerability."},{i:"⚠️",t:"Impact",d:"Risk assessment for each issue."},{i:"🔧",t:"Fix Suggestion",d:"Actionable remediation steps."},{i:"📊",t:"Severity",d:"Critical, High, Medium, or Low classification."}].map((it,i)=>(
          <div key={i} className={`card ${styles.structCard}`}>
            <span className={styles.structIcon}>{it.i}</span><h4>{it.t}</h4><p>{it.d}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
