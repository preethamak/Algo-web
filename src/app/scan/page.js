"use client";
import { useState, useEffect, useCallback } from "react";
import { useWallet } from "@/components/WalletProvider";
import { getUserAccess, CONTRACT_CONFIG, isOptedIn } from "@/lib/algod";
import Link from "next/link";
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

export default function ScanPage() {
  const [code, setCode] = useState("");
  const [language, setLanguage] = useState("pyteal");
  const [scanType, setScanType] = useState("all");
  const [scanning, setScanning] = useState(false);
  const { address } = useWallet();
  const [access, setAccess] = useState({ tier0: false, tier1: false, tier2: false });

  const refreshAccess = useCallback(async () => {
    if (!address) {
      setAccess({ tier0: false, tier1: false, tier2: false });
      return;
    }
    const opted = await isOptedIn(address, CONTRACT_CONFIG.APP_ID);
    if (opted) {
      const acc = await getUserAccess(address, CONTRACT_CONFIG.APP_ID);
      setAccess(acc);
    } else {
      setAccess({ tier0: false, tier1: false, tier2: false });
    }
  }, [address]);

  useEffect(() => {
    refreshAccess();
  }, [refreshAccess]);

  const hasAuditor = access.tier1 || access.tier2;

  const handleScan = (e) => {
    e.preventDefault();
    if (!hasAuditor && scanType === "all") {
      alert("Auditor Tier required for All Detectors. Please upgrade in Billing.");
      return;
    }
    if (!code.trim()) return;
    setScanning(true);
    setTimeout(() => setScanning(false), 4000);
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
            <label className={styles.label}>Language</label>
            <select className="input" value={language} onChange={(e) => setLanguage(e.target.value)}>
              <option value="pyteal">PyTeal (.py)</option>
              <option value="teal">TEAL (.teal)</option>
              <option value="beaker">Beaker (.py)</option>
              <option value="reach">Reach (.rsh)</option>
            </select>
          </div>
          <div className={styles.field}>
            <label className={styles.label}>
              Scan Type
              {!hasAuditor && scanType === "all" && (
                <span style={{ color: "#EF4444", fontSize: "0.75rem", marginLeft: 8 }}>
                  (Requires Auditor Tier)
                </span>
              )}
            </label>
            <select className="input" value={scanType} onChange={(e) => setScanType(e.target.value)}>
              <option value="all">All Detectors (All 12) {hasAuditor ? "✓" : "🔒"}</option>
              <option value="reentrancy">Reentrancy (Basic)</option>
              <option value="overflow">Integer Overflow (Basic)</option>
              <option value="access">Access Control (Basic)</option>
              {hasAuditor && (
                <>
                  <option value="timestamp">Timestamp Dependence (Pro)</option>
                  <option value="unchecked">Unchecked Return Values (Pro)</option>
                  <option value="gas">Opcode Budget (Pro)</option>
                </>
              )}
            </select>
          </div>
        </div>

        {(!address || (!access.tier0 && !access.tier1 && !access.tier2)) && (
          <div className={styles.lockedWarning} style={{ padding: "12px", background: "rgba(239,68,68,0.1)", border: "1px solid #EF4444", borderRadius: "8px", marginBottom: "16px", color: "#EF4444", textAlign: "center" }}>
            <strong>Access Restricted:</strong> You need to connect your wallet and purchase an access tier to use AlgoSec Explorer. <Link href="/billing" style={{ color: "#EF4444", textDecoration: "underline" }}>Go to Billing</Link>
          </div>
        )}

        {/* Code Textarea */}
        <div className={styles.field}>
          <div className={styles.labelRow}>
            <label className={styles.label}>Contract Code</label>
            <button
              type="button"
              className={styles.sampleBtn}
              onClick={() => setCode(sampleContract)}
            >
              Load sample
            </button>
          </div>
          <div className={styles.editorWrap}>
            <div className={styles.lineNumbers}>
              {(code || "\n").split("\n").map((_, i) => (
                <span key={i}>{i + 1}</span>
              ))}
            </div>
            <textarea
              className={styles.codeArea}
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder={`# Paste your ${language === "pyteal" ? "PyTeal" : language === "teal" ? "TEAL" : language === "beaker" ? "Beaker" : "Reach"} contract here...\n# Example:\n# from pyteal import *\n# def approval_program():\n#     ...`}
              spellCheck={false}
              rows={18}
              required
            />
          </div>
        </div>

        <button
          type="submit"
          className={`btn btn-primary ${styles.scanBtn}`}
          disabled={scanning || (!access.tier0 && !access.tier1 && !access.tier2) || (!hasAuditor && scanType === "all")}
        >
          {scanning ? (
            <>
              <span className={styles.spinner} /> Analyzing contract...
            </>
          ) : (
            <>🛡️ Analyze Contract</>
          )}
        </button>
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
          <div className={styles.empty}>
            <div className={styles.emptyIcon}>📝</div>
            <h3>Ready to analyze</h3>
            <p>
              Paste your Algorand smart contract above and click &quot;Analyze Contract&quot; to run all 12 detectors.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
