import algosdk from "algosdk";
import contractInfo from "../../contracts/build/contract_info.json";

// Algorand Testnet configuration
const ALGOD_TOKEN = "";
const ALGOD_SERVER = "https://testnet-api.algonode.cloud";
const ALGOD_PORT = 443;

const INDEXER_SERVER = "https://testnet-idx.algonode.cloud";
const INDEXER_PORT = 443;

export const algodClient = new algosdk.Algodv2(ALGOD_TOKEN, ALGOD_SERVER, ALGOD_PORT);
export const indexerClient = new algosdk.Indexer(ALGOD_TOKEN, INDEXER_SERVER, INDEXER_PORT);

// Contract configuration — set APP_ID after deployment
export const CONTRACT_CONFIG = {
  APP_ID: 758629952, // Deployed via UI
  NETWORK: "testnet",
  TIERS: {
    0: { name: "Explorer", price: 100_000, priceDisplay: "0.1 ALGO", features: ["Basic scanner", "1 detector", "Text output"] },
    1: { name: "Auditor", price: 500_000, priceDisplay: "0.5 ALGO", features: ["Full scanner", "12 detectors", "JSON + SARIF output", "Severity filtering", "CI/CD integration"] },
    2: { name: "Developer", price: 1_000_000, priceDisplay: "1 ALGO", features: ["Everything in Auditor", "Auto-fix suggestions", "API access", "Priority analysis", "Custom detector rules"] },
  },
};

/**
 * Check if an account has opted in to the app
 */
export async function isOptedIn(address, appId) {
  try {
    const info = await algodClient.accountInformation(address).do();
    const apps = info.appsLocalState || [];
    return apps.some((app) => Number(app.id) === appId);
  } catch {
    return false;
  }
}

/**
 * Read user's tier access from local state
 */
export async function getUserAccess(address, appId) {
  try {
    const info = await algodClient.accountInformation(address).do();
    const apps = info.appsLocalState || [];
    const appState = apps.find((app) => Number(app.id) === appId);

    if (!appState) return { tier0: false, tier1: false, tier2: false, purchasedAt: 0 };

    const kvs = appState.keyValue || [];
    const getVal = (key) => {
      const encoded = btoa(key);
      const kv = kvs.find((k) => k.key === encoded);
      return kv ? kv.value.uint : 0;
    };

    return {
      tier0: getVal("tier_0") === 1,
      tier1: getVal("tier_1") === 1,
      tier2: getVal("tier_2") === 1,
      purchasedAt: getVal("purchased_at"),
    };
  } catch {
    return { tier0: false, tier1: false, tier2: false, purchasedAt: 0 };
  }
}

/**
 * Build the opt-in transaction
 */
export async function buildOptInTxn(address, appId) {
  const params = await algodClient.getTransactionParams().do();
  return algosdk.makeApplicationOptInTxnFromObject({
    sender: address,
    appIndex: appId,
    suggestedParams: params,
  });
}

/**
 * Build atomic group for purchasing a tier
 * Returns [paymentTxn, appCallTxn] — both need to be signed
 */
export async function buildPurchaseTxns(address, appId, tier, price) {
  const params = await algodClient.getTransactionParams().do();
  const appAddr = algosdk.getApplicationAddress(appId);

  // Payment transaction
  const payTxn = algosdk.makePaymentTxnWithSuggestedParamsFromObject({
    sender: address,
    receiver: appAddr,
    amount: price,
    suggestedParams: params,
  });

  // Application call with "purchase" method
  const appCallTxn = algosdk.makeApplicationNoOpTxnFromObject({
    sender: address,
    appIndex: appId,
    appArgs: [
      new Uint8Array(Buffer.from("purchase")),
      algosdk.encodeUint64(tier),
    ],
    suggestedParams: params,
  });

  // Assign group ID
  algosdk.assignGroupID([payTxn, appCallTxn]);

  return [payTxn, appCallTxn];
}
