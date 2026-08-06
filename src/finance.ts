import type { Ctx, Session } from "./bot.js";

export type Entry = {
  entry_id: string;
  date: string;
  amount: number;
  note: string;
  tags: string[];
  category: string;
  location: string;
};

export type Profile = { telegram_id: number; currency: string; timezone: string };
export type FinanceData = {
  profile: Profile;
  entries: Entry[];
  categories: string[];
  pending: Entry[];
  sequence: number;
};

const BASE_CATEGORIES = [
  "Food", "Transport", "Home", "Health", "Shopping", "Entertainment", "Education", "Other", "Salary", "Income",
];

let clock: () => number = () => Date.now();
export const now = () => clock();
/** Test seam for time-dependent summaries. Production code never overrides it. */
export const setClockForTest = (source: (() => number) | undefined) => { clock = source ?? (() => Date.now()); };

function defaultData(userId: number): FinanceData {
  return {
    profile: { telegram_id: userId, currency: "RUB", timezone: "UTC" },
    entries: [], categories: [...BASE_CATEGORIES], pending: [], sequence: 0,
  };
}

type DomainEnv = { CHAT_DO?: { idFromName(name: string): unknown; get(id: unknown): { fetch(input: string, init?: RequestInit): Promise<Response> } } };
function domainEnv(ctx: Ctx): DomainEnv | undefined { return (ctx as Ctx & { env?: DomainEnv }).env; }
function userId(ctx: Ctx): number { return ctx.from?.id ?? ctx.chat?.id ?? 0; }

async function remoteData(ctx: Ctx): Promise<FinanceData | undefined> {
  const env = domainEnv(ctx);
  if (!env?.CHAT_DO || !ctx.chat) return undefined;
  const stub = env.CHAT_DO.get(env.CHAT_DO.idFromName(`chat:${ctx.chat.id}`));
  const response = await stub.fetch(`https://do/domain?key=${encodeURIComponent(`finance:${userId(ctx)}`)}`);
  if (response.status === 204) return undefined;
  if (!response.ok) throw new Error("domain storage unavailable");
  return await response.json() as FinanceData;
}

async function putRemoteData(ctx: Ctx, data: FinanceData): Promise<boolean> {
  const env = domainEnv(ctx);
  if (!env?.CHAT_DO || !ctx.chat) return false;
  const stub = env.CHAT_DO.get(env.CHAT_DO.idFromName(`chat:${ctx.chat.id}`));
  const response = await stub.fetch(`https://do/domain?key=${encodeURIComponent(`finance:${userId(ctx)}`)}`, {
    method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(data),
  });
  if (!response.ok) throw new Error("domain storage unavailable");
  return true;
}

export async function getFinanceData(ctx: Ctx): Promise<FinanceData> {
  const remote = await remoteData(ctx);
  if (remote) return remote;
  const existing = ctx.session.financeFallback as FinanceData | undefined;
  return existing ?? defaultData(userId(ctx));
}

export async function saveFinanceData(ctx: Ctx, data: FinanceData): Promise<void> {
  if (!(await putRemoteData(ctx, data))) ctx.session.financeFallback = data as Session["financeFallback"];
}

export function parseQuickAdd(text: string): { amount?: number; note?: string; ambiguous?: boolean } {
  const value = text.trim().replace(/\s+/g, " ");
  const matches = [...value.matchAll(/(?:^|\s)([+-]?)(\d+(?:[.,]\d+)?)(?=\s|$)/g)];
  if (matches.length !== 1) return matches.length > 1 ? { ambiguous: true } : {};
  const match = matches[0];
  const numeric = Number(match[2].replace(",", "."));
  if (!Number.isFinite(numeric) || numeric === 0) return { ambiguous: true };
  const sign = match[1] === "+" ? 1 : -1;
  const note = value.replace(match[0], " ").trim();
  if (!note) return { ambiguous: true };
  return { amount: sign * numeric, note };
}

export function categoryFor(note: string, amount: number): string {
  const text = note.toLowerCase();
  if (amount > 0 && /(зарплат|salary|аванс|доход|income|refund|возврат)/.test(text)) return "Salary";
  if (amount > 0) return "Income";
  if (/(коф|coffee|каф|ресторан|еда|продукт|pizza|food|lunch|супермаркет)/.test(text)) return "Food";
  if (/(такси|метро|автобус|транспорт|fuel|бензин|uber)/.test(text)) return "Transport";
  if (/(квартир|аренд|коммун|дом|rent|home)/.test(text)) return "Home";
  if (/(аптек|врач|health|лекар)/.test(text)) return "Health";
  if (/(кино|игр|concert|развлеч)/.test(text)) return "Entertainment";
  if (/(курс|книг|образован|education)/.test(text)) return "Education";
  if (/(одежд|магазин|shopping)/.test(text)) return "Shopping";
  return "Other";
}

export function tagsFrom(note: string): string[] {
  return [...note.matchAll(/#([\p{L}\p{N}_-]+)/gu)].map((m) => m[1].slice(0, 32)).slice(0, 8);
}
export function formatMoney(amount: number, currency: string): string {
  try { return new Intl.NumberFormat("ru-RU", { style: "currency", currency, maximumFractionDigits: 2 }).format(amount); }
  catch { return `${amount.toFixed(2)} ${currency}`; }
}
export function entryDate(timestamp = now()): string { return new Date(timestamp).toISOString(); }
export function makeEntry(data: FinanceData, amount: number, note: string, category: string): Entry {
  data.sequence += 1;
  return { entry_id: `entry-${now()}-${data.sequence}`, date: entryDate(), amount, note, tags: tagsFrom(note), category, location: "", };
}

export function appendEntry(data: FinanceData, entry: Entry): void { data.entries.push(entry); data.pending.push(entry); }

function envValue(ctx: Ctx, key: "GOOGLE_SHEET_ID" | "GOOGLE_CREDENTIALS"): string | undefined {
  const worker = (ctx as Ctx & { env?: Record<string, unknown> }).env?.[key];
  if (typeof worker === "string" && worker.trim()) return worker;
  if (typeof process !== "undefined") return process.env[key];
  return undefined;
}

function base64Url(bytes: Uint8Array): string {
  let binary = ""; for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
}
function pemBytes(pem: string): Uint8Array {
  const clean = pem.replace(/-----(BEGIN|END) PRIVATE KEY-----/g, "").replace(/\s/g, "");
  const raw = atob(clean); return Uint8Array.from(raw, (char) => char.charCodeAt(0));
}
async function accessToken(credentials: { client_email: string; private_key: string }): Promise<string> {
  const header = base64Url(new TextEncoder().encode(JSON.stringify({ alg: "RS256", typ: "JWT" })));
  const issued = Math.floor(now() / 1000);
  const body = base64Url(new TextEncoder().encode(JSON.stringify({ iss: credentials.client_email, scope: "https://www.googleapis.com/auth/spreadsheets", aud: "https://oauth2.googleapis.com/token", iat: issued, exp: issued + 3600 })));
  const privateKey = pemBytes(credentials.private_key);
  const pkcs8 = privateKey.buffer.slice(privateKey.byteOffset, privateKey.byteOffset + privateKey.byteLength) as ArrayBuffer;
  const key = await crypto.subtle.importKey("pkcs8", pkcs8, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
  const signed = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, new TextEncoder().encode(`${header}.${body}`));
  const assertion = `${header}.${body}.${base64Url(new Uint8Array(signed))}`;
  const response = await fetch("https://oauth2.googleapis.com/token", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion }) });
  if (!response.ok) throw new Error("Google authorization failed");
  const json = await response.json() as { access_token?: string };
  if (!json.access_token) throw new Error("Google authorization failed");
  return json.access_token;
}

/** Flushes up to 100 queued rows in one real Sheets append request. */
export async function syncPending(ctx: Ctx, data: FinanceData): Promise<"synced" | "not-configured" | "retry"> {
  if (data.pending.length === 0) return "synced";
  const id = envValue(ctx, "GOOGLE_SHEET_ID"); const raw = envValue(ctx, "GOOGLE_CREDENTIALS");
  if (!id || !raw) return "not-configured";
  try {
    const credentials = JSON.parse(raw) as { client_email?: string; private_key?: string };
    if (!credentials.client_email || !credentials.private_key) return "not-configured";
    const rows = data.pending.slice(0, 100).map((entry) => [entry.date, entry.amount, entry.note, entry.tags.join(","), entry.category, entry.location, entry.entry_id]);
    const token = await accessToken(credentials as { client_email: string; private_key: string });
    const endpoint = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(id)}/values/Entries!A:G:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`;
    const response = await fetch(endpoint, { method: "POST", headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify({ majorDimension: "ROWS", values: rows }) });
    if (!response.ok) return "retry";
    data.pending.splice(0, rows.length); await saveFinanceData(ctx, data); return "synced";
  } catch { return "retry"; }
}
