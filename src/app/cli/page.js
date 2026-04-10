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
  {name:"analyze",syntax:"algosec analyze <file> [options]",desc:"Run static analysis on a PyTeal (.py), TEAL (.teal), or Beaker contract file.",opts:[{f:"--type <type>",d:"reentrancy, overflow, access, rekey, closeto, all"},{f:"--format <fmt>",d:"json, text, sarif"},{f:"--output <path>",d:"Save report to file"},{f:"--severity <level>",d:"Minimum severity: critical, high, medium, low"}]},
  {name:"fix",syntax:"algosec fix <file> [options]",desc:"Propose auto-fix patches for detected vulnerabilities (adds missing asserts, guards).",opts:[{f:"--fix-dry-run",d:"Show proposed fixes without applying"},{f:"--max-auto-fix-tier <tier>",d:"A = safe guards only, B = logic changes, C = refactors"}]},
  {name:"report",syntax:"algosec report <scan-id>",desc:"Retrieve or regenerate a previously generated analysis report.",opts:[{f:"--format <fmt>",d:"json, text, html, sarif"}]},
  {name:"config",syntax:"algosec config [key] [value]",desc:"View or set analyzer configuration (severity thresholds, network, output defaults).",opts:[{f:"--reset",d:"Reset to defaults"},{f:"--network <net>",d:"mainnet, testnet, betanet"}]},
];

export default function CLIPage() {
  return (
    <div className={`container ${styles.cli}`}>
      <span className="section-label">DETECTORS & CLI</span>
      <h1 className="section-title" style={{marginTop:8}}>Algorand contract detectors</h1>
      <p className="section-subtitle" style={{marginTop:12,marginBottom:40}}>12 built-in detectors targeting real Algorand AVM attack vectors. Each detector maps to documented exploit patterns from mainnet incidents and audit findings.</p>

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
        {[{l:"pip",c:"pip install algosec-cli"},{l:"npx",c:"npx algosec analyze contract.py"},{l:"docker",c:"docker run algosec/cli analyze contract.py"}].map(m=>(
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
          <div className={styles.o}>&nbsp;&nbsp;✓ 12 detectors loaded (3 critical, 5 high, 3 medium, 1 low)</div>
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
    </div>
  );
}
