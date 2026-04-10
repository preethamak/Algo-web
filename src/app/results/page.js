import styles from "./page.module.css";

export default function ResultsPage() {
  return (
    <div className={`container ${styles.results}`}>
      <span className="section-label">RESULTS</span>
      <h1 className="section-title" style={{marginTop:8}}>Analysis Results</h1>
      <p className="section-subtitle" style={{marginTop:12,marginBottom:32}}>View contract vulnerability findings grouped by severity level.</p>

      {/* Filters */}
      <div className={styles.filters}>
        {["All","Critical","High","Medium","Low"].map(f=>(<button key={f} className={`btn btn-outline ${styles.filterBtn}`}>{f}</button>))}
      </div>

      {/* Empty state */}
      <div className={`card ${styles.emptyCard}`}>
        <div className={styles.empty}>
          <span className={styles.emptyIcon}>🛡️</span>
          <h3>No analysis results yet</h3>
          <p>Paste a contract in the Workbench and run an analysis to see findings here.</p>
        </div>
      </div>
    </div>
  );
}
