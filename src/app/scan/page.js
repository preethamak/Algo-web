"use client";
import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { useWallet } from "@/components/WalletProvider";
import { getAccessState, CONTRACT_CONFIG } from "@/lib/algod";
import { addUserReport, updateUserAccess, updateUserConfig } from "@/lib/userTracking";
import { getClientIdentity } from "@/lib/clientIdentity";
import Link from "next/link";
import { useRouter } from "next/navigation";
import styles from "./page.module.css";

const sampleContract = `# PyTeal — Algorand Smart Contract
from pyteal import *

def approval_program():
    on_create = Seq([
        App.globalPut(Bytes("Creator"), Txn.sender()),
        App.globalPut(Bytes("TotalSupply"), Int(1000000)),
        Return(Int(1))
    ])

    on_transfer = Seq([
        Assert(App.globalGet(Bytes("TotalSupply")) > Int(0)),
        App.globalPut(
            Bytes("TotalSupply"),
            App.globalGet(Bytes("TotalSupply")) - Txn.application_args[1]
        ),
        Return(Int(1))
    ])

    program = Cond(
        [Txn.application_id() == Int(0), on_create],
        [Txn.on_completion() == OnComplete.NoOp, on_transfer],
    )
    return program

if __name__ == "__main__":
    print(compileTeal(approval_program(), mode=Mode.Application, version=8))`;

function escapeHtml(value) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function highlightSource(code, language) {
  const escaped = escapeHtml(code || "");
  const keywordList =
    language === "teal"
      ? ["txn", "gtxn", "itxn_begin", "itxn_submit", "int", "byte", "assert", "bz", "bnz", "return"]
      : ["def", "return", "if", "elif", "else", "for", "while", "in", "from", "import", "as", "class", "try", "except", "with", "True", "False", "None"];

  const keywordRegex = new RegExp(`\\b(${keywordList.join("|")})\\b`, "g");

  return escaped
    .replace(/#.*$/gm, '<span class="token-comment">$&</span>')
    .replace(/"([^"\\]|\\.)*"|'([^'\\]|\\.)*'/g, '<span class="token-string">$&</span>')
    .replace(/\b\d+\b/g, '<span class="token-number">$&</span>')
    .replace(keywordRegex, '<span class="token-keyword">$1</span>');
}

export default function ScanPage() {
  const router = useRouter();
  const [code, setCode] = useState("");
  const [language, setLanguage] = useState("pyteal");
  const [scanType, setScanType] = useState("all");
  const [scanning, setScanning] = useState(false);
  const [scanError, setScanError] = useState("");
  const [scanStatus, setScanStatus] = useState("");
  const [scanResult, setScanResult] = useState(null);
  const [reportId, setReportId] = useState(null);
  const { address } = useWallet();
  const identity = address || getClientIdentity();
  const [access, setAccess] = useState({ tier0: false, tier1: false, tier2: false });
  const highlighted = useMemo(() => highlightSource(code, language), [code, language]);
  const syntaxRef = useRef(null);

  const syncEditorScroll = useCallback((event) => {
    if (!syntaxRef.current) return;
    syntaxRef.current.scrollTop = event.target.scrollTop;
    syntaxRef.current.scrollLeft = event.target.scrollLeft;
  }, []);

  const refreshAccess = useCallback(async () => {
    if (!address) {
      setAccess({ tier0: false, tier1: false, tier2: false });
      return;
    }

    const state = await getAccessState(address, CONTRACT_CONFIG.APP_ID);
    setAccess(state.optedIn ? state.access : { tier0: false, tier1: false, tier2: false });

    updateUserAccess({
      address,
      optedIn: state.optedIn,
      access: state.access,
      contractConfig: CONTRACT_CONFIG,
    });
  }, [address]);

  useEffect(() => {
    refreshAccess();
  }, [refreshAccess]);

  useEffect(() => {
    updateUserConfig(identity, {
      scan: { language, scanType },
    });
  }, [identity, language, scanType]);

  const handleScan = async (e) => {
    e.preventDefault();
    setScanError("");
    setScanStatus("");
    setScanResult(null);
    setReportId(null);

    if (!code.trim()) return;

    setScanning(true);
    try {
      const res = await fetch("/api/cli-scan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code,
          cliCommand: "scan",
          language,
          scanType,
          format: "console",
          address: identity,
          contractName: "Workbench contract",
          queued: true,
        }),
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData?.error || "Scan failed");
      }

      const payload = await res.json();
      if (!payload?.jobId) {
        throw new Error("No job ID returned from scan queue.");
      }

      setScanStatus(`Queued (${payload.jobId}). Running...`);

      let finished = null;
      for (let i = 0; i < 90; i++) {
        await new Promise((r) => setTimeout(r, 1500));
        const jobRes = await fetch(`/api/cli-scan?jobId=${encodeURIComponent(payload.jobId)}`);
        const jobPayload = await jobRes.json();

        if (!jobRes.ok) {
          throw new Error(jobPayload?.error || "Failed to read scan status");
        }

        setScanStatus(`Job ${jobPayload.status}...`);
        if (jobPayload.status === "completed" || jobPayload.status === "failed") {
          finished = jobPayload;
          break;
        }
      }

      if (!finished) {
        throw new Error("Scan job timed out while waiting for completion.");
      }

      if (finished.status === "failed") {
        throw new Error(finished.error || "Scan job failed.");
      }

      setScanStatus("Completed");
      const cliResult = finished.result || null;
      setScanResult(cliResult);

      const normalizedOutput = cliResult?.parsed || {
        summary: { findings: 0, critical: 0, high: 0, medium: 0, low: 0 },
        findings: [],
      };

      const report = addUserReport(identity, {
        source: "web",
        contractName: "Workbench contract",
        language,
        scanType,
        summary: normalizedOutput.summary,
        findings: normalizedOutput.findings || [],
        output: normalizedOutput,
        command: cliResult?.command,
        meta: { source: cliResult?.source, exitCode: cliResult?.exitCode },
      });

      const rid = cliResult?.reportId || report.id;
      setReportId(rid);
      sessionStorage.setItem("algosec:lastScan", JSON.stringify(normalizedOutput));
      sessionStorage.setItem("algosec:lastReportId", rid);
    } catch (err) {
      setScanError(err.message || "Unable to scan contract right now.");
    } finally {
      setScanning(false);
    }
  };

  return (
    <div className={`container ${styles.scan}`}>
      <span className="section-label">CONTRACT WORKBENCH</span>
      <h1 className="section-title" style={{ marginTop: 8 }}>
        Analyze your Algorand contract
      </h1>
      <p className="section-subtitle" style={{ marginTop: 12, marginBottom: 32 }}>
        Paste your PyTeal, TEAL, or Beaker contract code below. AlgoSec will detect vulnerabilities, gas issues, and security anti-patterns.
      </p>

      <form onSubmit={handleScan} className={`card ${styles.form}`}>
        {/* Language & Scan Type */}
        <div className={styles.row}>
          <div className={styles.field}>
            <label htmlFor="scan-language" className={styles.label}>Language</label>
            <select id="scan-language" className="input" value={language} onChange={(e) => setLanguage(e.target.value)}>
              <option value="pyteal">.py (PyTeal)</option>
            </select>
          </div>
          <div className={styles.field}>
            <label className={styles.label}>
              <span id="scan-type-label">Scan Type</span>
            </label>
            <select id="scan-type" aria-labelledby="scan-type-label" className="input" value={scanType} onChange={(e) => setScanType(e.target.value)}>
              <option value="all">All Detectors (All 12)</option>
              <option value="reentrancy">Reentrancy (Basic)</option>
              <option value="overflow">Integer Overflow (Basic)</option>
              <option value="access">Access Control (Basic)</option>
              <option value="timestamp">Timestamp Dependence</option>
              <option value="unchecked">Unchecked Return Values</option>
              <option value="gas">Opcode Budget</option>
            </select>
          </div>
        </div>

        {(!address || (!access.tier1 && !access.tier2)) && (
          <div className={styles.lockedWarning} style={{ padding: "12px", background: "rgba(245,158,11,0.1)", border: "1px solid #F59E0B", borderRadius: "8px", marginBottom: "16px", color: "#F59E0B", textAlign: "center" }}>
            <strong>Basic scan is free:</strong> AI-assist requires paid tier. Connect wallet and upgrade in <Link href="/billing" style={{ color: "#F59E0B", textDecoration: "underline" }}>Billing</Link> when needed.
          </div>
        )}

        {/* Code Textarea */}
        <div className={styles.field}>
          <div className={styles.labelRow}>
            <label htmlFor="scan-code" className={styles.label}>Contract Code</label>
            <button
              type="button"
              className={styles.sampleBtn}
              onClick={() => setCode(sampleContract)}
            >
              Load sample
            </button>
          </div>
          <div className={styles.editorWrap}>
            <div className={styles.editorTitle}>Editor</div>
            <div className={styles.editorStage}>
              <pre className={styles.syntaxPreview} ref={syntaxRef} aria-hidden>
                <code dangerouslySetInnerHTML={{ __html: highlighted || "# Code preview" }} />
              </pre>
              <textarea
                id="scan-code"
                className={styles.codeArea}
                value={code}
                onChange={(e) => setCode(e.target.value)}
                onScroll={syncEditorScroll}
                placeholder={`# Paste your ${language === "pyteal" ? "PyTeal" : language === "teal" ? "TEAL" : language === "beaker" ? "Beaker" : "Reach"} contract here...\n# Example:\n# from pyteal import *\n# def approval_program():\n#     ...`}
                spellCheck={false}
                rows={18}
                required
              />
            </div>
          </div>
        </div>

        <button
          type="submit"
          className={`btn btn-primary ${styles.scanBtn}`}
          disabled={scanning}
        >
          {scanning ? (
            <>
              <span className={styles.spinner} /> Analyzing contract...
            </>
          ) : (
            <>🛡️ Analyze Contract</>
          )}
        </button>

        {!!scanError && (
          <div style={{ marginTop: 12, color: "#EF4444", fontSize: "0.9rem" }}>
            {scanError}
          </div>
        )}
        {!!scanStatus && (
          <div style={{ marginTop: 12, color: "var(--text-secondary)", fontSize: "0.9rem" }}>
            {scanStatus}
          </div>
        )}
      </form>

      {/* Progress / Results area */}
      <div className={`card ${styles.progress}`}>
        {scanning ? (
          <>
            <div className={styles.progHeader}>
              <strong>Analyzing contract...</strong>
              <code style={{ color: "var(--teal)" }}>{language === "pyteal" ? ".py" : language === "teal" ? ".teal" : language === "beaker" ? ".py" : ".rsh"}</code>
            </div>
            <div className={styles.progBar}>
              <div className={styles.progFill} />
            </div>
            <div className={styles.progSteps}>
              {[
                "Parsing contract AST",
                "Checking reentrancy patterns",
                "Scanning for integer overflows",
                "Analyzing access control flow",
                "Checking opcode budget limits",
                "Validating inner transaction calls",
                "Verifying state schema usage",
              ].map((s, i) => (
                <div key={i} className={styles.progStep}>
                  <span className={styles.progDot} />
                  {s}
                </div>
              ))}
            </div>
          </>
        ) : (
          <>
            {scanResult ? (
              <div>
                <div className={styles.progHeader}>
                  <strong>CLI Output</strong>
                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                    <button
                      className="btn btn-outline"
                      onClick={async () => {
                        try {
                          await navigator.clipboard.writeText(scanResult.stdout || "");
                          setScanStatus("Raw CLI output copied.");
                        } catch {
                          setScanError("Could not copy CLI output.");
                        }
                      }}
                    >
                      Copy Raw Output
                    </button>
                    {reportId && (
                      <button
                        className="btn btn-outline"
                        onClick={() => router.push(`/report/${reportId}`)}
                      >
                        Open full report
                      </button>
                    )}
                  </div>
                </div>
                <div className={styles.termCard}>
                  <div className={styles.termBar}>
                    <span className={styles.dot} style={{ background: "#EF4444" }} />
                    <span className={styles.dot} style={{ background: "#EAB308" }} />
                    <span className={styles.dot} style={{ background: "#22C55E" }} />
                    <span className={styles.termTitle}>{scanResult.command || "algosec scan"}</span>
                  </div>
                  <pre className={styles.termBody}><code>{scanResult.stdout || "(no output)"}</code></pre>
                  {scanResult.stderr ? <pre className={styles.termBody}><code>{scanResult.stderr}</code></pre> : null}
                </div>
              </div>
            ) : (
              <div className={styles.empty}>
                <div className={styles.emptyIcon}>📝</div>
                <h3>Ready to analyze</h3>
                <p>
                  Paste your Algorand smart contract above and click &quot;Analyze Contract&quot; to run detectors.
                </p>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
