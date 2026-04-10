const STORAGE_KEY = "algosec:client-id:v1";

export function getClientIdentity() {
  if (typeof window === "undefined") return "guest";

  const existing = localStorage.getItem(STORAGE_KEY);
  if (existing) return existing;

  const created = `guest_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
  localStorage.setItem(STORAGE_KEY, created);
  return created;
}
