import styles from "./page.module.css";

export default async function ReportPage({ params }) {
  const { id } = await params;
  return (
    <div className={`container ${styles.report}`}>
      <span className="section-label">REPORT</span>
      <h1 className="section-title" style={{marginTop:8}}>Vulnerability Report</h1>
      <p className="section-subtitle" style={{marginTop:12}}>Report ID: <code className={styles.reportId}>{id}</code></p>

      <div className={`card ${styles.emptyCard}`}>
        <div className={styles.empty}>
          <span className={styles.emptyIcon}>📋</span>
          <h3>Report not found</h3>
          <p>No report data exists for ID &quot;{id}&quot;. Run a scan first, then access the generated report.</p>
        </div>
      </div>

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
