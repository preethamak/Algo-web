"use client";
import { useState } from "react";
import Link from "next/link";
import { useWallet } from "@/components/WalletProvider";
import { getClientIdentity } from "@/lib/clientIdentity";
import { addUserReport, updateUserConfig } from "@/lib/userTracking";
import styles from "./page.module.css";

/* Real Algorand / AVM vulnerability detectors based on known attack vectors */
const coreDetectors = [
  {name:"Reentrancy via Inner Transactions",severity:"critical",desc:"Detects contract state mutations after InnerTxnBuilder.Execute() calls. In AVM, inner transactions execute atomically, but if global state is updated after an inner call that transfers control, the called contract may re-enter and exploit stale state. This mirrors the classic reentrancy pattern adapted for Algorand's inner transaction model.",syntax:"Seq([InnerTxnBuilder.Execute(), App.globalPut(Bytes('balance'), new_val)])"},
  {name:"Unrestricted UpdateApplication",severity:"critical",desc:"Flags OnComplete.UpdateApplication handlers that lack sender authorization. Without a check like Assert(Txn.sender() == Global.creator_address()), any account can replace the approval program TEAL bytecode, fully compromising the contract. This is a real attack vector seen in unaudited Algorand DeFi contracts.",syntax:"Cond([Txn.on_completion() == OnComplete.UpdateApplication, Return(Int(1))])"},
  {name:"Unrestricted DeleteApplication",severity:"critical",desc:"Detects OnComplete.DeleteApplication handlers without proper auth. If any user can delete the app, all escrowed ALGO and ASAs in the app account are permanently lost. This must always be gated by creator or admin check.",syntax:"Cond([Txn.on_completion() == OnComplete.DeleteApplication, Approve()])"},
  {name:"Missing CloseRemainderTo Validation",severity:"high",desc:"Identifies payment or asset transfer transactions where Txn.close_remainder_to() or Txn.asset_close_to() is not validated against Global.zero_address(). An attacker can drain the full account balance by setting close-to to their own address. This is one of the most common Algorand exploits.",syntax:"Assert(Txn.close_remainder_to() == Global.zero_address())  # MISSING"},
  {name:"Missing RekeyTo Validation",severity:"high",desc:"Flags transactions that do not assert Txn.rekey_to() == Global.zero_address(). Without this, a malicious transaction can rekey the contract's auth address, granting permanent control to an attacker. Every Algorand stateful contract must validate this.",syntax:"Assert(Txn.rekey_to() == Global.zero_address())  # MISSING"},
  {name:"Unchecked Group Transaction Index",severity:"high",desc:"Warns when Txn.group_index() is not validated, allowing atomic group reordering attacks. An attacker can submit a valid group with transactions in a different order, bypassing sequential validation logic.",syntax:"Assert(Txn.group_index() == Int(0))  # MISSING"},
  {name:"Integer Overflow in uint64 Arithmetic",severity:"high",desc:"AVM uint64 arithmetic wraps on overflow and panics on underflow. Detects operations like subtraction without prior bounds checking (App.globalGet(key) - amount) where amount could exceed the stored value, causing a panic or exploitable wrap-around in older TEAL versions.",syntax:"App.globalGet(Bytes('balance')) - Btoi(Txn.application_args[1])"},
  {name:"Missing Fee Validation",severity:"high",desc:"Detects contracts that don't validate Txn.fee() against a maximum threshold. Without Assert(Txn.fee() <= Int(max_fee)), an attacker can set an excessively high fee to drain the contract's ALGO balance through miner fee extraction.",syntax:"Assert(Txn.fee() <= Int(10000))  # MISSING"},
  {name:"Opcode Budget Exhaustion",severity:"medium",desc:"Warns when contract logic paths may exceed the 700 opcode budget per transaction. Complex loops, recursive Subroutine calls, or multiple byte operations can exceed the budget, causing transaction failure. Suggests using OpUp inner transactions for budget increases.",syntax:"While(counter.load() < limit): ... # may exceed 700 opcodes"},
  {name:"Timestamp Manipulation",severity:"medium",desc:"Flags business logic that depends on Global.latest_timestamp() for critical decisions. Block proposers on Algorand can manipulate the timestamp within a ±25 second window, making time-dependent logic like auction deadlines or vesting schedules exploitable.",syntax:"Assert(Global.latest_timestamp() > Int(deadline))"},
  {name:"Global State Key Collision",severity:"medium",desc:"Detects when multiple code paths write to the same global state key with different types or semantics, creating data corruption risks. Also flags contracts approaching the 64 global state key limit.",syntax:"App.globalPut(Bytes('data'), value)  # written in 2 branches with different types"},
  {name:"Unsafe Scratch Space Usage",severity:"low",desc:"Identifies scratch space usage (ScratchVar) where values are read before being written in a given execution path, which returns a default zero value. This can lead to logic errors when the zero is used in arithmetic or conditionals.",syntax:"ScratchVar().load()  # before .store() in this path"},
  {name:"Missing App Argument Bounds Check",severity:"high",desc:"Detects direct access to Txn.application_args[N] without asserting the argument count first. Missing bounds checks can panic execution and create denial-of-service surfaces under malformed calls.",syntax:"Btoi(Txn.application_args[2])  # without Assert(Txn.application_args.length() > Int(2))"},
  {name:"Unvalidated Inner Transaction Receiver",severity:"high",desc:"Flags inner payment or asset transfer builders where receiver/asset_receiver is not constrained to a trusted address or argument policy. This can route funds to attacker-controlled accounts.",syntax:"InnerTxnBuilder.SetFields({TxnField.receiver: Txn.accounts[1], ...})  # no allowlist/assert"},
  {name:"Box Storage Access Control Gap",severity:"medium",desc:"Warns when box read/write operations are performed without sender authorization for sensitive namespaces. Attackers may overwrite business-critical box state when access checks are absent.",syntax:"App.box_put(Bytes('cfg'), value)  # no role/owner check"},
  {name:"Missing ABI Selector Validation",severity:"low",desc:"Identifies ABI dispatch handlers that do not validate the first 4-byte selector before executing a branch. This increases ambiguity and may route malformed calls into unintended logic paths.",syntax:"Cond([Txn.on_completion() == OnComplete.NoOp, handler])  # selector check missing"},
];

const keyFeatures = [
  {title:"PyTeal AST Analysis",desc:"Deep abstract syntax tree parsing for PyTeal contracts. Understands Seq, Cond, If, While, Subroutine, and all PyTeal constructs at the Python level before TEAL compilation.",icon:"🌳"},
  {title:"TEAL Opcode Coverage",desc:"Direct TEAL bytecode analysis covering all AVM v10 opcodes including box_create, box_put, vrf_verify, block, and state proof operations.",icon:"⚙️"},
  {title:"Inner Transaction Tracing",desc:"Tracks inner transaction flows including itxn_begin/itxn_submit sequences and InnerTxnBuilder chains to detect composability vulnerabilities across contract-to-contract calls.",icon:"🔗"},
  {title:"Atomic Group Validation",desc:"Analyzes grouped transaction logic to verify correct group_index assertions, prevent reordering attacks, and validate cross-transaction dependencies in atomic swaps and DeFi operations.",icon:"⚛️"},
  {title:"ARC Compliance Checking",desc:"Validates contracts against Algorand Request for Comments standards including ARC-4 (ABI), ARC-28 (Events), and ARC-72 (NFTs) for interface correctness.",icon:"📋"},
  {title:"CI/CD Integration",desc:"Exit codes and JSON/SARIF output for GitHub Actions, GitLab CI, and custom pipelines. Set severity thresholds to fail builds before mainnet deployment.",icon:"🚀"},
];

const commands = [
  {name:"analyze",syntax:"algosec analyze <path> [options]",desc:"Analyze contract security posture (free basic workflow).",opts:[{f:"--type <type>",d:"Detector scope"},{f:"--format <fmt>",d:"console, json, sarif, markdown, html"},{f:"-o <file>",d:"Write report output"}]},
  {name:"stats",syntax:"algosec stats <path>",desc:"Show concise security stats with visual summary.",opts:[{f:"--graph",d:"Show graph output when available"}]},
  {name:"scan",syntax:"algosec scan <path> [options]",desc:"Scan contracts from a file or folder (basic workflow).",opts:[{f:"--type <type>",d:"Detector scope"},{f:"--format <fmt>",d:"console, json, sarif, markdown, html"}]},
];

const sampleContract = `from pyteal import *

def approval_program():
    admin = Bytes("admin")

    on_create = Seq([
        App.globalPut(admin, Txn.sender()),
        Approve(),
    ])

    on_noop = Seq([
        If(Txn.application_args[0] == Bytes("withdraw"),
           Return(Int(1))
        ),
        Approve(),
    ])

    return Cond(
        [Txn.application_id() == Int(0), on_create],
        [Txn.on_completion() == OnComplete.NoOp, on_noop],
    )`;

export default function CLIPage() {
  const { address } = useWallet();
  const identity = address || getClientIdentity();
  const [code, setCode] = useState(sampleContract);
  const [cliCommand, setCliCommand] = useState("analyze");
  const [language, setLanguage] = useState("pyteal");
  const [scanType, setScanType] = useState("all");
  const [format, setFormat] = useState("console");
  const [running, setRunning] = useState(false);
  const [jobStatus, setJobStatus] = useState("");
  const [error, setError] = useState("");
  const [result, setResult] = useState(null);

  const runCliScan = async (e) => {
    e.preventDefault();
    setError("");
    setJobStatus("");
    setRunning(true);

    updateUserConfig(identity, { cli: { command: cliCommand, format }, scan: { language, scanType } });

    try {
      const res = await fetch("/api/cli-scan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code,
          cliCommand,
          language,
          scanType,
          format,
          address: identity,
          contractName: "CLI Workbench contract",
          queued: true,
        }),
      });

      const payload = await res.json();
      if (!res.ok) throw new Error(payload?.error || "CLI scan failed");

      if (!payload?.jobId) {
        throw new Error("No job ID returned from CLI queue.");
      }

      setJobStatus(`Queued (${payload.jobId}). Running...`);

      let finished = null;
      for (let i = 0; i < 90; i++) {
        await new Promise((r) => setTimeout(r, 1500));
        const jobRes = await fetch(`/api/cli-scan?jobId=${encodeURIComponent(payload.jobId)}`);
        const jobPayload = await jobRes.json();

        if (!jobRes.ok) {
          throw new Error(jobPayload?.error || "Failed to read CLI job status");
        }

        setJobStatus(`Job ${jobPayload.status}...`);
        if (jobPayload.status === "completed" || jobPayload.status === "failed") {
          finished = jobPayload;
          break;
        }
      }

      if (!finished) {
        throw new Error("CLI job timed out while waiting for completion.");
      }

      if (finished.status === "failed") {
        throw new Error(finished.error || "CLI job failed.");
      }

      setJobStatus("Completed");
      setResult(finished.result);

      const normalizedOutput = finished.result?.parsed || {
        summary: { findings: 0, critical: 0, high: 0, medium: 0, low: 0 },
        findings: [],
        rawStdout: finished.result?.stdout,
      };

      const report = addUserReport(identity, {
        source: "cli",
        contractName: "CLI Workbench contract",
        language,
        scanType,
        summary: normalizedOutput.summary,
        findings: normalizedOutput.findings || [],
        output: normalizedOutput,
        command: finished.result?.command,
        meta: { source: finished.result?.source, exitCode: finished.result?.exitCode },
      });
      sessionStorage.setItem("algosec:lastReportId", finished.result?.reportId || report.id);
    } catch (err) {
      setError(err.message || "Unable to run CLI scan.");
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className={`container ${styles.cli}`}>
      <span className="section-label">DETECTORS & CLI</span>
      <h1 className="section-title" style={{marginTop:8}}>Algorand contract detectors</h1>
      <p className="section-subtitle" style={{marginTop:12,marginBottom:40}}>16 built-in detectors targeting real Algorand AVM attack vectors. Each detector maps to documented exploit patterns from mainnet incidents and audit findings.</p>

      <h2 className={styles.h2}>CLI Scan Workbench</h2>
      <p className="section-subtitle" style={{ marginTop: -8, marginBottom: 12 }}>
        Basic static scan commands are free. AI workflow commands require paid access.
      </p>
      <p className="section-subtitle" style={{ marginTop: 0, marginBottom: 18 }}>
        Website exposes basic scan workflows. For full access commands (on-chain scans, deployment helpers, serve mode), install and run local CLI: <strong>pip install algo-secure</strong> then <strong>algosec --help</strong>.
      </p>
      <form className={`card ${styles.cliWorkbench}`} onSubmit={runCliScan}>
        <div className={styles.actions}>
          {["analyze", "scan", "stats"].map((cmd) => (
            <button
              key={cmd}
              type="button"
              className={`btn ${cliCommand === cmd ? "btn-primary" : "btn-outline"}`}
              onClick={() => setCliCommand(cmd)}
            >
              {cmd}
            </button>
          ))}
        </div>

        <div className={styles.controls}>
          <select className="input" value={language} onChange={(e) => setLanguage(e.target.value)}>
            <option value="pyteal">.py (PyTeal)</option>
          </select>
          <select className="input" value={scanType} onChange={(e) => setScanType(e.target.value)}>
            <option value="all">all</option>
            <option value="access">access</option>
            <option value="reentrancy">reentrancy</option>
            <option value="overflow">overflow</option>
            <option value="unchecked">unchecked</option>
            <option value="gas">gas</option>
          </select>
          <select className="input" value={format} onChange={(e) => setFormat(e.target.value)}>
            <option value="console">console</option>
            <option value="json">json</option>
            <option value="markdown">markdown</option>
            <option value="html">html</option>
            <option value="sarif">sarif</option>
          </select>
        </div>

        <textarea
          className={styles.editor}
          value={code}
          onChange={(e) => setCode(e.target.value)}
          spellCheck={false}
          rows={14}
          required
        />

        <div className={styles.actions}>
          <button type="button" className="btn btn-outline" onClick={() => setCode(sampleContract)}>
            Load sample
          </button>
          <button type="submit" className="btn btn-primary" disabled={running}>
            {running ? "Running CLI..." : "Run CLI Scan"}
          </button>
        </div>

        {error && <p className={styles.error}>{error}</p>}
        {jobStatus && <p className={styles.error} style={{ color: "var(--text-secondary)" }}>{jobStatus}</p>}
      </form>

      {result && (
        <div className={`card ${styles.outputCard}`}>
          <div className={styles.outputMeta}>
            <strong>Command:</strong> <code>{result.command}</code>
          </div>

          <div style={{ display: "flex", gap: 10, marginBottom: 8, flexWrap: "wrap" }}>
            <button
              type="button"
              className="btn btn-outline"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(result.stdout || "");
                  setJobStatus("CLI output copied to clipboard.");
                } catch {
                  setError("Could not copy CLI output.");
                }
              }}
            >
              Copy Raw Output
            </button>
          </div>

          <pre className={styles.stdout}><code>{result.stdout || "(no output)"}</code></pre>
          {result.stderr ? <pre className={styles.stderr}><code>{result.stderr}</code></pre> : null}

          <div style={{ marginTop: 10 }}>
            <Link href="/history" className="section-label">View tracked scan history →</Link>
          </div>
        </div>
      )}

      {/* Core Detectors Table */}
      <h2 className={styles.h2}>Core Detectors <span className={styles.count}>({coreDetectors.length})</span></h2>
      <div className={styles.detectorGrid}>
        {coreDetectors.map(d=>(
          <div key={d.name} className={`card ${styles.detectorCard}`}>
            <div className={styles.detHeader}>
              <h4 className={styles.detName}>{d.name}</h4>
              <span className={`badge badge-${d.severity}`}>{d.severity}</span>
            </div>
            <p className={styles.detDesc}>{d.desc}</p>
            <div className={styles.syntaxBlock}>
              <span className={styles.syntaxLabel}>Vulnerable Pattern</span>
              <code className={styles.syntaxCode}>{d.syntax}</code>
            </div>
          </div>
        ))}
      </div>

      {/* Key Features */}
      <h2 className={styles.h2}>Key Features</h2>
      <div className={styles.featureGrid}>
        {keyFeatures.map(f=>(
          <div key={f.title} className={`card ${styles.featureCard}`}>
            <span className={styles.featureIcon}>{f.icon}</span>
            <h4>{f.title}</h4>
            <p>{f.desc}</p>
          </div>
        ))}
      </div>

      {/* Installation */}
      <h2 className={styles.h2}>Installation</h2>
      <div className={styles.installGrid}>
        {[{l:"pip",c:"pip install algo-secure"},{l:"scan",c:"algosec analyze contracts/contract.py --severity high"},{l:"serve",c:"algosec serve"}].map(m=>(
          <div key={m.l} className={`card ${styles.installCard}`}>
            <span className={styles.installLabel}>{m.l}</span>
            <code className={styles.installCmd}>{m.c}</code>
          </div>
        ))}
      </div>

      {/* Quick Start Terminal */}
      <h2 className={styles.h2}>Quick start</h2>
      <div className={`card ${styles.termCard}`}>
        <div className={styles.termBar}>
          <span className={styles.dot} style={{background:"#EF4444"}}/><span className={styles.dot} style={{background:"#EAB308"}}/><span className={styles.dot} style={{background:"#22C55E"}}/>
          <span className={styles.termTitle}>algosec-cli</span>
        </div>
        <div className={styles.termBody}>
          <div><span className={styles.pr}>$</span> <span className={styles.cm}>algosec analyze contracts/AMM.py --severity high</span></div>
          <div className={styles.o}>&nbsp;&nbsp;⠿ Loading detectors...</div>
          <div className={styles.o}>&nbsp;&nbsp;✓ 16 detectors loaded (3 critical, 7 high, 4 medium, 2 low)</div>
          <div className={styles.o}>&nbsp;&nbsp;⠿ Parsing PyTeal AST...</div>
          <div className={styles.o}>&nbsp;&nbsp;⠿ Running analysis...</div>
          <div className={styles.o}></div>
          <div className={styles.o}>&nbsp;&nbsp;<span style={{color:"var(--critical)"}}>✗ CRITICAL</span> Unrestricted UpdateApplication handler (line 47)</div>
          <div className={styles.o}>&nbsp;&nbsp;&nbsp;&nbsp;→ OnComplete.UpdateApplication returns Approve() without sender check</div>
          <div className={styles.o}>&nbsp;&nbsp;&nbsp;&nbsp;→ Fix: Add Assert(Txn.sender() == Global.creator_address())</div>
          <div className={styles.o}></div>
          <div className={styles.o}>&nbsp;&nbsp;<span style={{color:"var(--high)"}}>✗ HIGH</span> Missing CloseRemainderTo validation (line 82)</div>
          <div className={styles.o}>&nbsp;&nbsp;&nbsp;&nbsp;→ Payment inner txn does not assert close_remainder_to == zero</div>
          <div className={styles.o}>&nbsp;&nbsp;&nbsp;&nbsp;→ Fix: Add Assert(Txn.close_remainder_to() == Global.zero_address())</div>
          <div className={styles.o}></div>
          <div className={styles.o}>&nbsp;&nbsp;<span style={{color:"var(--high)"}}>✗ HIGH</span> Missing RekeyTo validation (line 15)</div>
          <div className={styles.o}>&nbsp;&nbsp;&nbsp;&nbsp;→ No rekey_to guard in approval program entry</div>
          <div className={styles.o}>&nbsp;&nbsp;&nbsp;&nbsp;→ Fix: Add Assert(Txn.rekey_to() == Global.zero_address())</div>
          <br/>
          <div className={styles.o}>&nbsp;&nbsp;# Score: 62 / 100</div>
          <div className={styles.o}>&nbsp;&nbsp;# Findings: 3 (1 critical, 2 high)</div>
          <div className={styles.o}>&nbsp;&nbsp;# Report saved: ./report-amm.json</div>
        </div>
      </div>

      {/* Commands */}
      <h2 className={styles.h2}>Commands</h2>
      <div className={styles.cmdList}>
        {commands.map(cmd=>(
          <div key={cmd.name} className={`card ${styles.cmdCard}`}>
            <div className={styles.cmdHeader}>
              <code className={styles.cmdName}>{cmd.name}</code>
              <code className={styles.cmdSyntax}>{cmd.syntax}</code>
            </div>
            <p className={styles.cmdDesc}>{cmd.desc}</p>
            <div className={styles.opts}>
              {cmd.opts.map(o=>(
                <div key={o.f} className={styles.opt}>
                  <code className={styles.optFlag}>{o.f}</code>
                  <span className={styles.optDesc}>{o.d}</span>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
      <p className="section-subtitle" style={{ marginTop: 14 }}>
        Web UI intentionally exposes only basic commands (`analyze`, `scan`, `stats`). For full command set use local CLI: `pip install algo-secure` and run `algosec --help`.
      </p>
    </div>
  );
}
