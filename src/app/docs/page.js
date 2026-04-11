import styles from "./page.module.css";

const sections = [
  {id:"overview",title:"How AlgoSec Works",content:"AlgoSec is an Algorand-native smart contract security scanner that combines multiple detection techniques to identify vulnerabilities in PyTeal, TEAL, and Beaker contracts. It runs 16 static analysis detectors against your contract code and produces a structured report with severity classifications and fix recommendations.\n\nThe scanner operates in a deterministic pipeline: code parsing → AST analysis → detector execution → severity scoring → report generation."},
  {id:"detectors",title:"Detection Engine",content:"AlgoSec includes the following built-in detector categories:",list:[{n:"Reentrancy Detection",d:"Identifies state changes after inner transaction calls that could allow recursive exploitation of contract logic."},{n:"Access Control Analysis",d:"Detects missing sender verification, unprotected UpdateApplication and DeleteApplication handlers."},{n:"Arithmetic Safety",d:"Flags unchecked integer operations on uint64 that may overflow or underflow without SafeMath guards."},{n:"AVM Resource Analysis",d:"Checks opcode budget usage, state schema validation, and inner transaction flow tracing."}]},
  {id:"scoring",title:"Severity & Scoring",content:"Each finding is assigned a severity level based on its potential impact on the Algorand contract:",sevs:[{l:"Critical",c:"var(--critical)",d:"Unrestricted update/delete, reentrancy allowing fund drain."},{l:"High",c:"var(--high)",d:"Missing access control, unchecked inner txn returns, integer overflow."},{l:"Medium",c:"var(--medium)",d:"Opcode budget exhaustion, state key collisions."},{l:"Low",c:"var(--low)",d:"Informational findings, best practice recommendations."}]},
  {id:"methodology",title:"Security Methodology",content:"AlgoSec's scanning methodology follows Algorand-specific security practices:\n\n1. Parsing — PyTeal AST construction, TEAL opcode parsing, and contract fingerprinting.\n\n2. Static Analysis — 16 detectors scan for vulnerabilities across all supported contract types.\n\n3. Severity Classification — Findings are ranked using Algorand-specific impact criteria.\n\n4. Reporting — Structured output with line-level annotations and remediation guidance.\n\nAll analysis is read-only and does not interact with any network."},
  {id:"quick-start",title:"Quick Start",content:"Get started in three steps:",steps:[{s:"1",t:"Install",d:"pip install algosec-cli"},{s:"2",t:"Analyze",d:"algosec analyze contracts/Vault.py"},{s:"3",t:"Review",d:"Open the generated report to review findings"}]},
  {id:"ci-integration",title:"CI/CD Integration",content:"AlgoSec integrates into CI pipelines with exit codes and JSON output. Use severity thresholds to fail builds that don't meet your security policy. The CLI returns: 0 for pass, 1 for findings above threshold, 2 for errors."},
];

export default function DocsPage() {
  return (
    <div className={`container ${styles.docs}`}>
      <div className={styles.layout}>
        <aside className={styles.sidebar}>
          <span className={styles.sideLabel}>Documentation</span>
          {sections.map(s=><a key={s.id} href={`#${s.id}`} className={styles.sideLink}>{s.title}</a>)}
        </aside>
        <div className={styles.content}>
          <span className="section-label">DOCUMENTATION</span>
          <h1 className="section-title" style={{marginTop:8}}>AlgoSec Docs</h1>
          <p className="section-subtitle" style={{marginTop:12,marginBottom:40}}>Technical documentation covering Algorand contract analysis, detectors, scoring, and CI integration.</p>

          {sections.map(s=>(
            <section key={s.id} id={s.id} className={styles.docSection}>
              <h2 className={styles.docH2}>{s.title}</h2>
              {s.content.split("\n\n").map((p,i)=><p key={i} className={styles.docP}>{p}</p>)}

              {s.list && <div className={styles.detGrid}>{s.list.map(d=>(
                <div key={d.n} className={`card ${styles.detCard}`}><h4>{d.n}</h4><p>{d.d}</p></div>
              ))}</div>}

              {s.sevs && <div className={styles.sevGrid}>{s.sevs.map(sv=>(
                <div key={sv.l} className={`card ${styles.sevCard}`}>
                  <span className={styles.sevDot} style={{background:sv.c}}/><div><h4 style={{color:sv.c}}>{sv.l}</h4><p>{sv.d}</p></div>
                </div>
              ))}</div>}

              {s.steps && <div className={styles.stepsGrid}>{s.steps.map(st=>(
                <div key={st.s} className={`card ${styles.stepCard}`}>
                  <span className={styles.stepNum}>{st.s}</span><h4>{st.t}</h4><code className={styles.stepCode}>{st.d}</code>
                </div>
              ))}</div>}
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}
