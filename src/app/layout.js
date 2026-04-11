"use client";
import "./globals.css";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import { ThemeProvider } from "@/components/ThemeProvider";
import { WalletProvider } from "@/components/WalletProvider";

export default function RootLayout({ children }) {
  return (
    <html lang="en" data-theme="light" suppressHydrationWarning>
      <head>
        <title>Algo-Secure — Algorand Smart Contract Security</title>
        <meta name="description" content="Algorand-native smart contract security scanner. Detect vulnerabilities in PyTeal, TEAL, and Beaker contracts with static analysis." />
      </head>
      <body>
        <ThemeProvider>
          <WalletProvider>
            <div className="page-wrapper">
              <Navbar />
              <main className="main-content">{children}</main>
              <Footer />
            </div>
          </WalletProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
