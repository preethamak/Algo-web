import algosdk from "algosdk";

// Algorand Testnet configuration
const ALGOD_TOKEN = "";
const ALGOD_SERVER = "https://testnet-api.algonode.cloud";
const ALGOD_PORT = 443;

const INDEXER_SERVER = "https://testnet-idx.algonode.cloud";
const INDEXER_PORT = 443;

export const algodClient = new algosdk.Algodv2(ALGOD_TOKEN, ALGOD_SERVER, ALGOD_PORT);
export const indexerClient = new algosdk.Indexer(ALGOD_TOKEN, INDEXER_SERVER, INDEXER_PORT);

// Contract configuration — set APP_ID after deployment
function resolveAppId() {
  const fromEnv = Number(process.env.NEXT_PUBLIC_ALGOSEC_APP_ID);
  if (Number.isFinite(fromEnv) && fromEnv > 0) return fromEnv;
  return 758629952;
}

export const CONTRACT_CONFIG = {
  APP_ID: resolveAppId(),
  NETWORK: process.env.NEXT_PUBLIC_ALGOSEC_NETWORK || "testnet",
  TIERS: {
    0: { name: "Explorer", price: 100_000, priceDisplay: "0.1 ALGO", features: ["Basic scanner", "1 detector", "Text output"] },
    1: { name: "Auditor", price: 500_000, priceDisplay: "0.5 ALGO", features: ["Full scanner", "16 detectors", "JSON + SARIF output", "Severity filtering", "CI/CD integration"] },
    2: { name: "Developer", price: 1_000_000, priceDisplay: "1 ALGO", features: ["Everything in Auditor", "Auto-fix suggestions", "API access", "Priority analysis", "Custom detector rules"] },
  },
};

function toBase64(value) {
  if (typeof btoa === "function") {
    return btoa(value);
  }
  return Buffer.from(value, "utf8").toString("base64");
}

function toBytes(value) {
  return new TextEncoder().encode(value);
}

function getKeyUint(kvs, key) {
  const encoded = toBase64(key);
  const kv = kvs.find((k) => k.key === encoded);
  return kv ? kv.value.uint : 0;
}

/**
 * Single read for user app local state.
 * Returns { optedIn, access }
 */
export async function getAccessState(address, appId) {
  try {
    const info = await algodClient.accountInformation(address).do();
    const apps = info.appsLocalState || info["apps-local-state"] || [];
    const appState = apps.find((app) => Number(app.id) === appId);

    if (!appState) {
      return {
        optedIn: false,
        access: { tier0: false, tier1: false, tier2: false, purchasedAt: 0 },
      };
    }

    const kvs = appState.keyValue || appState["key-value"] || [];
    return {
      optedIn: true,
      access: {
        tier0: getKeyUint(kvs, "tier_0") === 1,
        tier1: getKeyUint(kvs, "tier_1") === 1,
        tier2: getKeyUint(kvs, "tier_2") === 1,
        purchasedAt: getKeyUint(kvs, "purchased_at"),
      },
    };
  } catch {
    return {
      optedIn: false,
      access: { tier0: false, tier1: false, tier2: false, purchasedAt: 0 },
    };
  }
}

/**
 * Check if an account has opted in to the app
 */
export async function isOptedIn(address, appId) {
  const state = await getAccessState(address, appId);
  return state.optedIn;
}

/**
 * Read user's tier access from local state
 */
export async function getUserAccess(address, appId) {
  const state = await getAccessState(address, appId);
  return state.access;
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
      toBytes("purchase"),
      algosdk.encodeUint64(tier),
    ],
    suggestedParams: params,
  });

  // Assign group ID
  algosdk.assignGroupID([payTxn, appCallTxn]);

  return [payTxn, appCallTxn];
}
