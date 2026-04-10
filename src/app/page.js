import styles from "./page.module.css";
import Link from "next/link";
import Image from "next/image";

export default function HomePage() {
  return (
    <div className={styles.home}>
      {/* ===== HERO ===== */}
      <section className={`container ${styles.hero}`}>
        <div className={styles.heroLeft}>
          <span className={styles.platformLabel}>ALGO-SECURE PLATFORM</span>
          <h1 className={styles.heroTitle}>
            Algorand contract security that feels operational.
          </h1>
          <p className={styles.heroSub}>
            Trusted PyTeal &amp; TEAL security signals from local development to production gates — fast to run, easy to review, and strict where it matters.
          </p>
          <div className={styles.heroCTA}>
            <Link href="/docs" className="btn btn-primary">Quick start</Link>
            <Link href="/scan" className="btn btn-dark">Open workbench</Link>
          </div>
        </div>
        <div className={styles.heroRight}>
          <div className={`card ${styles.mascotCard}`}>
            <span className={styles.mascotLabel}>MR. ALGO</span>
            <Image
              src="/mascot.jpg"
              alt="Mr. Algo mascot"
              width={280}
              height={280}
              className={styles.mascotImg}
              priority
            />
          </div>
        </div>
      </section>

      {/* ===== METRIC CHIPS ===== */}
      <section className={`container ${styles.chips}`}>
        <div className={`card ${styles.chip}`}>
          <span className={styles.chipLabel}>DETECTORS</span>
          <strong>12 active checks</strong>
        </div>
        <div className={`card ${styles.chip}`}>
          <span className={styles.chipLabel} style={{color:"var(--high)"}}>HIGHEST RISK</span>
          <strong>2 critical findings</strong>
        </div>
        <div className={`card ${styles.chip}`}>
          <span className={styles.chipLabel} style={{color:"var(--critical)"}}>POSTURE</span>
          <strong>Review required</strong>
        </div>
      </section>

      {/* ===== LIVE WORKFLOW PREVIEW ===== */}
      <section className={`container ${styles.preview}`}>
        <div className={styles.previewGrid}>
          {/* Terminal */}
          <div className={`card ${styles.terminal}`}>
            <h3 className={styles.termTitle}>Live workflow preview</h3>
            <div className={styles.termWindow}>
              <div className={styles.termBar}>
                <span className={styles.dot} style={{background:"#EF4444"}}/>
                <span className={styles.dot} style={{background:"#EAB308"}}/>
                <span className={styles.dot} style={{background:"#22C55E"}}/>
                <span className={styles.termLabel}>algosec-audit</span>
              </div>
              <div className={styles.termBody}>
                <div className={styles.cmdLine}><span className={styles.prompt}>$</span> <span className={styles.cmd}>algosec analyze contracts/Vault.py</span></div>
                <div className={styles.out}>&nbsp;&nbsp;# detectors loaded: 12</div>
                <div className={styles.out}>&nbsp;&nbsp;# critical: 2</div>
                <div className={styles.out}>&nbsp;&nbsp;# high: 7</div>
                <div className={styles.out}>&nbsp;&nbsp;# score: 74 / 100</div>
                <div className={styles.out}>&nbsp;&nbsp;# recommendation: Review required</div>
                <br/>
                <div className={styles.cmdLine}><span className={styles.prompt}>$</span> <span className={styles.cmd}>algosec analyze contracts/Vault.py --fix-dry-run --max-auto-fix-tier B</span></div>
                <div className={styles.out}>&nbsp;&nbsp;# proposed edits: 3</div>
                <div className={styles.out}>&nbsp;&nbsp;# write operations: 0</div>
              </div>
            </div>
          </div>

          {/* Coverage sidebar */}
          <div className={`card ${styles.coverage}`}>
            <h3 className={styles.covTitle}>Detector<br/>coverage snapshot</h3>
            <span className={styles.covSub}>CURRENT DATASET</span>
            <div className={styles.sevBars}>
              {[
                {l:"CRITICAL",c:"var(--critical)",w:"30%",n:"2"},
                {l:"HIGH",c:"var(--high)",w:"85%",n:"7"},
                {l:"MEDIUM",c:"var(--medium)",w:"15%",n:"1"},
                {l:"LOW",c:"var(--low)",w:"30%",n:"2"},
              ].map(s=>(
                <div key={s.l} className={styles.sevRow}>
                  <span className={styles.sevLabel}>{s.l}</span>
                  <div className={styles.sevTrack}><div className={styles.sevFill} style={{background:s.c,width:s.w}}/></div>
                  <span className={styles.sevNum}>{s.n}</span>
                </div>
              ))}
            </div>
            <div className={styles.covFooter}>
              <div><span className={styles.covBig}>12</span><span className={styles.covSmall}>Total</span></div>
              <div><span className={styles.covBig}>12</span><span className={styles.covSmall}>findings</span></div>
            </div>
          </div>
        </div>
      </section>

      {/* ===== SCAN LIFECYCLE ===== */}
      <section className={`container ${styles.timeline}`}>
        <span className="section-label">Scan Lifecycle</span>
        <h2 className="section-title" style={{marginTop:8}}>From pasted code to security report</h2>
        <p className="section-subtitle" style={{marginTop:12}}>A structured analysis path from contract code to exportable vulnerability report.</p>
        <div className={styles.phases}>
          {[
            {ph:"01",t:"Code Input & Parsing",d:"Paste your PyTeal or TEAL contract. The parser validates syntax and builds the AST for analysis."},
            {ph:"02",t:"Static Analysis",d:"12 detectors scan for reentrancy, unchecked math, access control violations, and ABI misuse."},
            {ph:"03",t:"Severity Classification",d:"Findings are classified as Critical, High, Medium, or Low and grouped into triage lanes."},
            {ph:"04",t:"Report Generation",d:"Structured reports with line-level fix recommendations exported as JSON or text."},
          ].map(s=>(
            <div key={s.ph} className={`card ${styles.phaseCard}`}>
              <span className={styles.phaseNum}>Phase {s.ph}</span>
              <h3 className={styles.phaseTitle}>{s.t}</h3>
              <p className={styles.phaseDesc}>{s.d}</p>
            </div>
          ))}
        </div>
      </section>

      {/* ===== COMMAND STUDIO ===== */}
      <section className={`container ${styles.cmdStudio}`}>
        <span className="section-label">Command Studio</span>
        <h2 className="section-title" style={{marginTop:8}}>Understand the workflow in under a minute.</h2>
        <p className="section-subtitle" style={{marginTop:12}}>Choose a command path and preview realistic output.</p>

        <div className={styles.cmdGrid}>
          <div className={styles.cmdPaths}>
            {[
              {n:"Path 1",c:"algosec analyze contracts/Vault.py",d:"Run all 12 detectors against a PyTeal contract file."},
              {n:"Path 2",c:"algosec analyze contracts/Token.teal --type reentrancy",d:"Check for reentrancy and state manipulation vulnerabilities."},
              {n:"Path 3",c:"algosec analyze contracts/AMM.py --format json",d:"Generate machine-readable JSON output for CI pipelines."},
              {n:"Path 4",c:"algosec analyze contracts/ --depth 3 --all",d:"Deep recursive scan across an entire contracts directory."},
            ].map((p,i)=>(
              <div key={i} className={`card ${styles.pathCard}`}>
                <span className={styles.pathLabel}>{p.n}</span>
                <code className={styles.pathCmd}>{p.c}</code>
                <p className={styles.pathDesc}>{p.d}</p>
              </div>
            ))}
          </div>
          <div className={styles.cmdFeatures}>
            <div className={`card ${styles.featureCard}`}><h4>CLI-first</h4><p>Predictable command outputs for local and CI pipelines.</p></div>
            <div className={`card ${styles.featureCard}`}><h4>Safe by default</h4><p>Read-only analysis with no contract state changes.</p></div>
            <div className={`card ${styles.featureCard}`}><h4>Audit ready</h4><p>Exportable reports keep review trails transparent.</p></div>
            <Link href="/docs" className="btn btn-outline" style={{marginTop:8}}>Open docs →</Link>
          </div>
        </div>
      </section>

      {/* ===== USAGE PATTERNS ===== */}
      <section className={`container ${styles.usage}`}>
        <span className="section-label">Usage Patterns</span>
        <h2 className="section-title" style={{marginTop:8}}>How teams actually use AlgoSec</h2>
        <p className="section-subtitle" style={{marginTop:12}}>Practical usage patterns from first local scan to CI gating and audit reporting.</p>

        <div className={styles.usageGrid}>
          {[
            {id:"why",t:"Why teams keep AlgoSec in CI",d:"Teams adopt AlgoSec because it behaves the same in local runs and in CI.",pts:["Deterministic output keeps triage stable","Severity policy stays consistent from PR to release","Fix planning remains reviewer-led","JSON export supports post-deploy verification"]},
            {id:"how",t:"How an analysis executes",d:"Each scan follows one clear pipeline: code parsing, detector execution, severity scoring, and report synthesis.",pts:["Input guardrails reject empty or invalid code","Pattern + AST checks reduce false positives","Severity levels map cleanly to deployment risk","CLI, JSON, and text outputs remain consistent"]},
            {id:"fix",t:"Remediation guidance",d:"Each finding includes a concrete fix recommendation.",pts:["Context-aware fix suggestions per vulnerability","Impact descriptions help teams prioritize","Line-level annotations for quick navigation"]},
            {id:"ops",t:"Operational rollout",d:"Roll out in phases: local developer checks first, PR gates next, then release policy enforcement.",pts:["Use severity thresholds to fail unsafe builds","Run quick analysis on every PR to mainnet","Generate stats and graphs for audit reporting"]},
          ].map(s=>(
            <div key={s.id} className={`card ${styles.usageCard}`}>
              <h3>{s.t}</h3>
              <p className={styles.usageDesc}>{s.d}</p>
              <ul>
                {s.pts.map((pt,i)=>(
                  <li key={i}><span className={styles.arrow}>→</span>{pt}</li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </section>

      {/* ===== CTA ===== */}
      <section className={`container ${styles.analyticsCta}`}>
        <Link href="/history" className="btn btn-primary">Open Live Metrics</Link>
      </section>
    </div>
  );
}
