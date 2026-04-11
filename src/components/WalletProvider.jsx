"use client";
import { createContext, useContext, useState, useEffect, useCallback, useRef } from "react";

const WalletContext = createContext();
const STICKY_ACCESS_KEY = "algosec:billing:sticky-access:v1";

export function WalletProvider({ children }) {
  const [peraWallet, setPeraWallet] = useState(null);
  const [address, setAddress] = useState(null);
  const [connecting, setConnecting] = useState(false);
  const disconnectHandlerRef = useRef(() => setAddress(null));
  const walletRef = useRef(null);

  const attachDisconnectListener = useCallback((wallet) => {
    const connector = wallet?.connector;
    if (!connector) return;
    connector.off?.("disconnect", disconnectHandlerRef.current);
    connector.on?.("disconnect", disconnectHandlerRef.current);
  }, []);

  // Lazy-load Pera wallet (it uses window)
  useEffect(() => {
    const disconnectHandler = disconnectHandlerRef.current;

    import("@perawallet/connect").then(({ PeraWalletConnect }) => {
      const pw = new PeraWalletConnect();
      walletRef.current = pw;
      setPeraWallet(pw);

      // Reconnect session if exists
      pw.reconnectSession()
        .then((accounts) => {
          if (accounts.length) {
            setAddress(accounts[0]);
            attachDisconnectListener(pw);
          }
        })
        .catch(() => {});
    });

    return () => {
      walletRef.current?.connector?.off?.("disconnect", disconnectHandler);
    };
  }, [attachDisconnectListener]);

  const connect = useCallback(async () => {
    if (!peraWallet) return;
    setConnecting(true);
    try {
      const accounts = await peraWallet.connect();
      if (accounts.length) {
        setAddress(accounts[0]);
        attachDisconnectListener(peraWallet);
      }
    } catch (err) {
      if (err?.data?.type !== "CONNECT_MODAL_CLOSED") {
        console.error("Wallet connection failed:", err);
      }
    } finally {
      setConnecting(false);
    }
  }, [attachDisconnectListener, peraWallet]);

  const disconnect = useCallback(async () => {
    if (!peraWallet) return;
    try {
      await peraWallet.disconnect();
    } catch {}
    try {
      localStorage.removeItem(STICKY_ACCESS_KEY);
    } catch {}
    setAddress(null);
  }, [peraWallet]);

  const signTransactions = useCallback(
    async (txnGroups) => {
      if (!peraWallet) throw new Error("Wallet not initialized");
      const signedTxns = await peraWallet.signTransaction([
        txnGroups.map((txn) => ({ txn })),
      ]);

      if (!Array.isArray(signedTxns)) {
        return signedTxns ? [signedTxns] : [];
      }

      return signedTxns.flat().filter(Boolean);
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
