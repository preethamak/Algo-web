"use client";
import { useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTheme } from "./ThemeProvider";
import { useWallet } from "./WalletProvider";
import styles from "./Navbar.module.css";

const links = [
  { label: "Experience", href: "/" },
  { label: "Workbench", href: "/scan" },
  { label: "Billing", href: "/billing" },
  { label: "Profile", href: "/profile" },
  { label: "Detectors", href: "/cli" },
  { label: "Docs", href: "/docs" },
];

export default function Navbar() {
  const pathname = usePathname();
  const { theme, toggle } = useTheme();
  const { address, connected, connect, connecting, disconnect } = useWallet();
  const [open, setOpen] = useState(false);
  const isHydrated = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false
  );
  const displayTheme = isHydrated ? theme : "light";

  return (
    <header className={styles.header}>
      <div className={styles.headerInner}>
        <div className={`container ${styles.bar}`}>
          {/* Brand */}
          <Link href="/" className={styles.brand}>
            <div className={styles.logoIcon}>
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
              </svg>
            </div>
            <div className={styles.brandText}>
              <span className={styles.brandSub}>ALGORAND-NATIVE SECURITY</span>
              <span className={styles.brandName}>Algo-Secure</span>
            </div>
          </Link>

          {/* Pill Nav */}
          <nav className={`${styles.pill} ${open ? styles.pillOpen : ""}`}>
            {links.map((l) => (
              <Link
                key={l.href}
                href={l.href}
                className={`${styles.pillLink} ${pathname === l.href ? styles.pillActive : ""}`}
                onClick={() => setOpen(false)}
              >
                {l.label}
              </Link>
            ))}
          </nav>

          {/* Right actions */}
          <div className={styles.actions}>
            {/* Theme toggle */}
            <button className={styles.themeBtn} onClick={toggle} aria-label="Toggle theme" title={`Switch to ${displayTheme === "dark" ? "light" : "dark"} mode`}>
              {displayTheme === "dark" ? (
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="12" cy="12" r="5"/><line x1="12" y1="1" x2="12" y2="3"/><line x1="12" y1="21" x2="12" y2="23"/><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/><line x1="1" y1="12" x2="3" y2="12"/><line x1="21" y1="12" x2="23" y2="12"/><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"/><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"/>
                </svg>
              ) : (
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>
                </svg>
              )}
            </button>

            {/* Wallet button */}
            {connected ? (
              <button className={styles.walletBtn} onClick={disconnect} title="Disconnect wallet">
                <span className={styles.walletDot} />
                {address.substring(0, 4)}...{address.substring(address.length - 4)}
              </button>
            ) : (
              <button className={styles.actionBtn} onClick={connect} disabled={connecting}>
                {connecting ? "Connecting..." : "Connect Wallet"}
              </button>
            )}
          </div>

          {/* Hamburger */}
          <button className={styles.hamburger} onClick={() => setOpen(!open)} aria-label="Menu">
            <span className={`${styles.hbar} ${open ? styles.hbar1 : ""}`} />
            <span className={`${styles.hbar} ${open ? styles.hbar2 : ""}`} />
            <span className={`${styles.hbar} ${open ? styles.hbar3 : ""}`} />
          </button>
        </div>
      </div>
    </header>
  );
}
