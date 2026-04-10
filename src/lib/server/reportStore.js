import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";

const DB_FILE =
  process.env.ALGOSEC_DATA_FILE ||
  path.join(os.tmpdir(), "algosec", "algosec-db.json");

let writeChain = Promise.resolve();

function emptyDb() {
  return {
    users: {},
    reports: {},
    jobs: {},
  };
}

function userKey(address) {
  return address || "guest";
}

function nowIso() {
  return new Date().toISOString();
}

function scoreFromSummary(summary) {
  const criticalPenalty = (summary?.critical || 0) * 30;
  const highPenalty = (summary?.high || 0) * 15;
  const mediumPenalty = (summary?.medium || 0) * 7;
  const lowPenalty = (summary?.low || 0) * 3;
  return Math.max(0, 100 - criticalPenalty - highPenalty - mediumPenalty - lowPenalty);
}

async function ensureDbFile() {
  const dir = path.dirname(DB_FILE);
  await fs.mkdir(dir, { recursive: true });
  try {
    await fs.access(DB_FILE);
  } catch {
    await fs.writeFile(DB_FILE, JSON.stringify(emptyDb(), null, 2), "utf-8");
  }
}

async function readDb() {
  await ensureDbFile();
  const raw = await fs.readFile(DB_FILE, "utf-8");
  try {
    return JSON.parse(raw);
  } catch {
    return emptyDb();
  }
}

async function writeDb(db) {
  await ensureDbFile();
  await fs.writeFile(DB_FILE, JSON.stringify(db, null, 2), "utf-8");
}

async function mutateDb(mutator) {
  writeChain = writeChain.then(async () => {
    const db = await readDb();
    const result = await mutator(db);
    await writeDb(db);
    return result;
  });

  return writeChain;
}

function getOrCreateProfile(db, address) {
  const key = userKey(address);
  if (!db.users[key]) {
    db.users[key] = {
      userKey: key,
      address: key === "guest" ? null : key,
      createdAt: nowIso(),
      lastSeenAt: nowIso(),
      network: "testnet",
      appId: 0,
      optedIn: false,
      tiers: { tier0: false, tier1: false, tier2: false },
      modelsOwned: [],
      configured: {
        scan: { language: "pyteal", scanType: "all" },
        cli: { severity: "high", format: "json" },
      },
      apiKey: null,
      apiKeyCreatedAt: null,
      historyIds: [],
      latestReportId: null,
    };
  }
  return db.users[key];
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

export async function getUserProfile(address) {
  const db = await readDb();
  return db.users[userKey(address)] || null;
}

export async function updateUserAccessServer({ address, optedIn, access, contractConfig }) {
  return mutateDb(async (db) => {
    const profile = getOrCreateProfile(db, address);

    profile.address = address || null;
    profile.optedIn = !!optedIn;
    profile.tiers = {
      tier0: !!access?.tier0,
      tier1: !!access?.tier1,
      tier2: !!access?.tier2,
    };
    profile.lastSeenAt = nowIso();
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

    return profile;
  });
}

export async function updateUserConfigServer(address, patch) {
  return mutateDb(async (db) => {
    const profile = getOrCreateProfile(db, address);
    profile.configured = mergeConfig(profile.configured, patch || {});
    profile.lastSeenAt = nowIso();
    return profile;
  });
}

export async function addUserReportServer(address, reportInput) {
  return mutateDb(async (db) => {
    const profile = getOrCreateProfile(db, address);
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const createdAt = nowIso();

    const report = {
      id,
      userKey: userKey(address),
      createdAt,
      score: scoreFromSummary(reportInput.summary),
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

    db.reports[id] = report;
    profile.historyIds = [id, ...(profile.historyIds || []).filter((h) => h !== id)].slice(0, 500);
    profile.latestReportId = id;
    profile.lastSeenAt = createdAt;

    return report;
  });
}

export async function getUserHistoryServer(address) {
  const db = await readDb();
  const profile = db.users[userKey(address)];
  if (!profile?.historyIds?.length) return [];

  return profile.historyIds
    .map((id) => db.reports[id])
    .filter(Boolean)
    .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
}

export async function getLatestUserReportServer(address) {
  const db = await readDb();
  const profile = db.users[userKey(address)];
  if (!profile?.latestReportId) return null;
  return db.reports[profile.latestReportId] || null;
}

export async function getReportByIdServer(id) {
  const db = await readDb();
  return db.reports[id] || null;
}

export async function getReportContextByIdServer(id) {
  const db = await readDb();
  const report = db.reports[id] || null;
  if (!report) {
    return { report: null, previousReport: null };
  }

  const siblings = Object.values(db.reports)
    .filter((r) => r?.userKey && r.userKey === report.userKey)
    .sort((a, b) => (a.createdAt < b.createdAt ? -1 : 1));

  const index = siblings.findIndex((r) => r.id === id);
  const previousReport = index > 0 ? siblings[index - 1] : null;

  return { report, previousReport };
}

export async function createScanJob(payload) {
  return mutateDb(async (db) => {
    const id = `job-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    db.jobs[id] = {
      id,
      status: "queued",
      createdAt: nowIso(),
      updatedAt: nowIso(),
      payload,
      result: null,
      error: null,
    };
    return db.jobs[id];
  });
}

export async function updateScanJob(id, patch) {
  return mutateDb(async (db) => {
    if (!db.jobs[id]) return null;
    db.jobs[id] = {
      ...db.jobs[id],
      ...patch,
      updatedAt: nowIso(),
    };
    return db.jobs[id];
  });
}

export async function getScanJob(id) {
  const db = await readDb();
  return db.jobs[id] || null;
}

export async function issueApiKeyForUser(address) {
  if (!address) {
    throw new Error("address is required");
  }

  return mutateDb(async (db) => {
    const profile = getOrCreateProfile(db, address);

    if (!profile.apiKey) {
      profile.apiKey = `ask_${crypto.randomBytes(24).toString("hex")}`;
      profile.apiKeyCreatedAt = nowIso();
      profile.lastSeenAt = nowIso();
    }

    return {
      apiKey: profile.apiKey,
      createdAt: profile.apiKeyCreatedAt,
      address: profile.address,
    };
  });
}

export async function rotateApiKeyForUser(address) {
  if (!address) {
    throw new Error("address is required");
  }

  return mutateDb(async (db) => {
    const profile = getOrCreateProfile(db, address);
    profile.apiKey = `ask_${crypto.randomBytes(24).toString("hex")}`;
    profile.apiKeyCreatedAt = nowIso();
    profile.lastSeenAt = nowIso();

    return {
      apiKey: profile.apiKey,
      createdAt: profile.apiKeyCreatedAt,
      address: profile.address,
    };
  });
}

export async function getUserByApiKey(apiKey) {
  if (!apiKey) return null;
  const db = await readDb();

  for (const profile of Object.values(db.users)) {
    if (profile?.apiKey === apiKey) {
      return profile;
    }
  }

  return null;
}
