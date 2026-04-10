import styles from "./page.module.css";

export default function HistoryPage() {
  return (
    <div className={`container ${styles.history}`}>
      <span className="section-label">LIVE METRICS</span>
      <h1 className="section-title" style={{marginTop:8}}>Analysis History & Metrics</h1>
      <p className="section-subtitle" style={{marginTop:12,marginBottom:32}}>View all previous contract analyses with timestamps, status, and report links.</p>

      <div className={`card ${styles.tableWrap}`}>
        <table className={styles.table}>
          <thead>
            <tr><th>Contract</th><th>Language</th><th>Date</th><th>Findings</th><th>Score</th><th>Report</th></tr>
          </thead>
          <tbody>
            <tr className={styles.placeholder}><td colSpan={6}>
              <div className={styles.empty}><span className={styles.emptyIcon}>📜</span><h3>No analysis history</h3><p>Your analysis history will appear here after you analyze your first contract in the Workbench.</p></div>
            </td></tr>
          </tbody>
        </table>
      </div>
    </div>
  );
}
