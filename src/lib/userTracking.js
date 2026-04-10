const STORAGE_KEY = "algosec:userState:v1";

function getEmptyState() {
  return {
    profiles: {},
    reports: {},
  };
}

function safeParse(value, fallback) {
  try {
    return JSON.parse(value);
  } catch {
    return fallback;
  }
}

function readState() {
  if (typeof window === "undefined") return getEmptyState();
  const raw = localStorage.getItem(STORAGE_KEY);
  if (!raw) return getEmptyState();
  return safeParse(raw, getEmptyState());
}

function writeState(state) {
  if (typeof window === "undefined") return;
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

function getUserKey(address) {
  return address || "guest";
}

function getOrCreateProfile(state, userKey) {
  if (!state.profiles[userKey]) {
    state.profiles[userKey] = {
      userKey,
      address: userKey === "guest" ? null : userKey,
      createdAt: new Date().toISOString(),
      lastSeenAt: new Date().toISOString(),
      network: "testnet",
      appId: 0,
      optedIn: false,
      tiers: { tier0: false, tier1: false, tier2: false },
      modelsOwned: [],
      configured: {
        scan: { language: "pyteal", scanType: "all" },
        cli: { severity: "high", format: "json" },
      },
      historyIds: [],
      latestReportId: null,
    };
  }
  return state.profiles[userKey];
}

function mergeConfig(current, patch) {
  return {
    ...current,
    ...patch,
    scan: {
      ...(current?.scan || {}),
      ...(patch?.scan || {}),
    },
    cli: {
      ...(current?.cli || {}),
      ...(patch?.cli || {}),
    },
  };
}

function getScore(summary) {
  const criticalPenalty = (summary?.critical || 0) * 30;
  const highPenalty = (summary?.high || 0) * 15;
  const mediumPenalty = (summary?.medium || 0) * 7;
  const lowPenalty = (summary?.low || 0) * 3;
  return Math.max(0, 100 - criticalPenalty - highPenalty - mediumPenalty - lowPenalty);
}

export function updateUserAccess({ address, optedIn, access, contractConfig }) {
  const state = readState();
  const userKey = getUserKey(address);
  const profile = getOrCreateProfile(state, userKey);

  profile.address = address || null;
  profile.optedIn = !!optedIn;
  profile.tiers = {
    tier0: !!access?.tier0,
    tier1: !!access?.tier1,
    tier2: !!access?.tier2,
  };
  profile.lastSeenAt = new Date().toISOString();
  profile.network = contractConfig?.NETWORK || profile.network;
  profile.appId = contractConfig?.APP_ID || profile.appId;

  const tierMap = contractConfig?.TIERS || {};
  profile.modelsOwned = Object.entries(tierMap)
    .filter(([tierId]) => {
      if (tierId === "0") return profile.tiers.tier0;
      if (tierId === "1") return profile.tiers.tier1;
      if (tierId === "2") return profile.tiers.tier2;
      return false;
    })
    .map(([, tier]) => tier.name);

  writeState(state);
  return profile;
}

export function updateUserConfig(address, patch) {
  const state = readState();
  const userKey = getUserKey(address);
  const profile = getOrCreateProfile(state, userKey);

  profile.configured = mergeConfig(profile.configured, patch || {});
  profile.lastSeenAt = new Date().toISOString();

  writeState(state);
  return profile.configured;
}

export function addUserReport(address, reportInput) {
  const state = readState();
  const userKey = getUserKey(address);
  const profile = getOrCreateProfile(state, userKey);

  const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const createdAt = new Date().toISOString();
  const score = getScore(reportInput.summary);

  const report = {
    id,
    userKey,
    createdAt,
    score,
    source: reportInput.source || "web",
    contractName: reportInput.contractName || "Untitled Contract",
    language: reportInput.language || "unknown",
    scanType: reportInput.scanType || "all",
    summary: reportInput.summary || { findings: 0, critical: 0, high: 0, medium: 0, low: 0 },
    findings: reportInput.findings || [],
    command: reportInput.command || null,
    output: reportInput.output || null,
    meta: reportInput.meta || {},
  };

  state.reports[id] = report;
  profile.historyIds = [id, ...(profile.historyIds || []).filter((h) => h !== id)].slice(0, 200);
  profile.latestReportId = id;
  profile.lastSeenAt = createdAt;

  writeState(state);
  return report;
}

export function getUserHistory(address) {
  const state = readState();
  const userKey = getUserKey(address);
  const profile = state.profiles[userKey];
  if (!profile?.historyIds?.length) return [];

  return profile.historyIds
    .map((id) => state.reports[id])
    .filter(Boolean)
    .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
}

export function getUserProfile(address) {
  const state = readState();
  return state.profiles[getUserKey(address)] || null;
}

export function getLatestUserReport(address) {
  const profile = getUserProfile(address);
  if (!profile?.latestReportId) return null;
  return getReportById(profile.latestReportId);
}

export function getReportById(id) {
  if (!id) return null;
  const state = readState();
  return state.reports[id] || null;
}
