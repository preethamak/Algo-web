"use client";
import { createContext, useContext, useState, useEffect, useCallback } from "react";

const WalletContext = createContext();

export function WalletProvider({ children }) {
  const [peraWallet, setPeraWallet] = useState(null);
  const [address, setAddress] = useState(null);
  const [connecting, setConnecting] = useState(false);

  // Lazy-load Pera wallet (it uses window)
  useEffect(() => {
    import("@perawallet/connect").then(({ PeraWalletConnect }) => {
      const pw = new PeraWalletConnect();
      setPeraWallet(pw);

      // Reconnect session if exists
      pw.reconnectSession()
        .then((accounts) => {
          if (accounts.length) {
            setAddress(accounts[0]);
            pw.connector?.on("disconnect", () => setAddress(null));
          }
        })
        .catch(() => {});
    });
  }, []);

  const connect = useCallback(async () => {
    if (!peraWallet) return;
    setConnecting(true);
    try {
      const accounts = await peraWallet.connect();
      if (accounts.length) {
        setAddress(accounts[0]);
        peraWallet.connector?.on("disconnect", () => setAddress(null));
      }
    } catch (err) {
      if (err?.data?.type !== "CONNECT_MODAL_CLOSED") {
        console.error("Wallet connection failed:", err);
      }
    } finally {
      setConnecting(false);
    }
  }, [peraWallet]);

  const disconnect = useCallback(async () => {
    if (!peraWallet) return;
    try {
      await peraWallet.disconnect();
    } catch {}
    setAddress(null);
  }, [peraWallet]);

  const signTransactions = useCallback(
    async (txnGroups) => {
      if (!peraWallet) throw new Error("Wallet not initialized");
      const signedTxns = await peraWallet.signTransaction([
        txnGroups.map((txn) => ({ txn })),
      ]);
      return signedTxns;
    },
    [peraWallet]
  );

  return (
    <WalletContext.Provider
      value={{
        address,
        connecting,
        connected: !!address,
        connect,
        disconnect,
        signTransactions,
        peraWallet,
      }}
    >
      {children}
    </WalletContext.Provider>
  );
}

export function useWallet() {
  return useContext(WalletContext);
}
