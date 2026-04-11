import Link from "next/link";
import styles from "./Footer.module.css";

export default function Footer() {
  return (
    <footer className={styles.footer}>
      <div className={`container ${styles.inner}`}>
        <div className={styles.mainGrid}>
          <div className={styles.brandBlock}>
            <div className={styles.brandRow}>
              <div className={styles.logo}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
                </svg>
              </div>
              <span className={styles.brandName}>AlgoSec</span>
            </div>
            <p className={styles.desc}>
              Static analysis and vulnerability scanning for Algorand smart contracts — PyTeal, TEAL, and Beaker.
            </p>
          </div>

          <div className={styles.linkGroups}>
            <div className={styles.linkGroup}>
              <h4>Product</h4>
              <Link href="/docs">Documentation</Link>
              <Link href="/cli">Detectors</Link>
              <Link href="/history">Metrics</Link>
            </div>
            <div className={styles.linkGroup}>
              <h4>Resources</h4>
              <Link href="/scan">Workbench</Link>
              <Link href="/results">Results</Link>
              <Link href="/docs#quick-start">Quick Start</Link>
            </div>
          </div>
        </div>
        <p className={styles.copy}>&copy; 2026 AlgoSec. All rights reserved.</p>
      </div>
    </footer>
  );
}
