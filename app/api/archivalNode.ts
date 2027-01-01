/**
 * Lightweight fullnode / archival REST helpers for search, pruned history,
 * and historical reads after the serving public fullnode misses (before the
 * indexer, which cannot reconstruct a full REST body).
 *
 * Public nodes answer `404` for pruned transaction hashes (they cannot tell
 * a pruned hash from one that never existed) and do not advertise an
 * archival retry. Version `0` still 410s with `archival_endpoint` when the
 * node prunes. We cache that URL, or derive `archive.{rest}` from Aptos Labs
 * `api.*` hosts, and retry there **without** API credentials — archive hosts
 * 401 when the explorer's gateway key is forwarded (`archive.*.aptoslabs.com`
 * is same-site with `api.*.aptoslabs.com`, so the SDK forwards it).
 */

export const ARCHIVAL_FETCH_TIMEOUT_MS = 10_000;
const PRUNED_WATERMARK_TTL_MS = 5 * 60 * 1000;

const archivalEndpointCache = new Map<string, string | null>();
const archivalEndpointInFlight = new Map<
  string,
  Promise<string | null | undefined>
>();
const prunedWatermarkCache = new Map<
  string,
  {maxPrunedVersion: bigint; updatedAt: number}
>();

export function resetArchivalEndpointCache(): void {
  archivalEndpointCache.clear();
  archivalEndpointInFlight.clear();
  prunedWatermarkCache.clear();
}

export function toStringHeaders(
  headers?: Record<string, string | number | boolean>,
): Record<string, string> | undefined {
  if (!headers) return undefined;
  return Object.fromEntries(
    Object.entries(headers).map(([key, value]) => [key, String(value)]),
  );
}

export function headersFromAptosClient(client: {
  config?: {
    clientConfig?: {
      HEADERS?: Record<string, string | number | boolean>;
      API_KEY?: string;
      AUTH_TOKEN?: string;
    };
  };
}): Record<string, string> | undefined {
  const headers = toStringHeaders(client.config?.clientConfig?.HEADERS) ?? {};
  const hasAuthorization = Object.keys(headers).some(
    (key) => key.toLowerCase() === "authorization",
  );
  if (!hasAuthorization) {
    const token =
      client.config?.clientConfig?.API_KEY?.trim() ||
      client.config?.clientConfig?.AUTH_TOKEN?.trim();
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
  }
  return Object.keys(headers).length > 0 ? headers : undefined;
}

export function normalizeNodeUrl(url: string): string {
  return url.replace(/\/+$/, "");
}

export function normalizeTransactionHash(hash: string): string {
  const trimmed = hash.trim().toLowerCase();
  return trimmed.startsWith("0x") ? trimmed : `0x${trimmed}`;
}

/**
 * Aptos Labs archive hosts follow `api.{network}…` → `archive.{network}…`.
 * Used when a 410 does not advertise `archival_endpoint`, or the version-0
 * probe fails, so last-resort reads still have a URL.
 */
export function defaultArchiveNodeUrl(fullnodeUrl: string): string | undefined {
  try {
    const url = new URL(fullnodeUrl);
    const host = url.hostname.toLowerCase();
    if (!host.startsWith("api.")) return undefined;
    if (!host.endsWith(".aptoslabs.com") && host !== "aptoslabs.com") {
      return undefined;
    }
    url.hostname = `archive.${host.slice("api.".length)}`;
    url.hash = "";
    url.search = "";
    return normalizeNodeUrl(url.toString());
  } catch {
    return undefined;
  }
}

const NETWORK_ARCHIVE_URLS: Record<string, string> = {
  mainnet: "https://archive.mainnet.aptoslabs.com/v1",
  testnet: "https://archive.testnet.aptoslabs.com/v1",
};

export function fallbackArchiveNodeUrl(
  fullnodeUrl?: string,
  network?: string,
): string | undefined {
  if (fullnodeUrl) {
    const derived = defaultArchiveNodeUrl(fullnodeUrl);
    if (derived) return derived;
  }
  const name = network?.toLowerCase();
  if (name && name in NETWORK_ARCHIVE_URLS) {
    return NETWORK_ARCHIVE_URLS[name];
  }
  return undefined;
}

export function networkNameFromAptosClient(client: {
  config?: {network?: string};
}): string | undefined {
  const network = client.config?.network;
  return typeof network === "string" ? network : undefined;
}

export function parseArchivalEndpoint(
  data: unknown,
  originUrl?: string,
): string | undefined {
  if (
    !data ||
    typeof data !== "object" ||
    typeof (data as {archival_endpoint?: unknown}).archival_endpoint !==
      "string"
  ) {
    return undefined;
  }
  const advertised = (data as {archival_endpoint: string}).archival_endpoint;
  try {
    const archivalUrl = new URL(advertised);
    if (archivalUrl.protocol !== "https:" && archivalUrl.protocol !== "http:") {
      return undefined;
    }
    if (originUrl) {
      const origin = new URL(originUrl);
      if (origin.protocol === "https:" && archivalUrl.protocol !== "https:") {
        return undefined;
      }
    }
    return advertised.replace(/\/+$/, "");
  } catch {
    return undefined;
  }
}

async function readJsonBody(resp: Response): Promise<unknown> {
  try {
    return await resp.json();
  } catch {
    return undefined;
  }
}

async function cancelBody(resp: Response): Promise<void> {
  try {
    await resp.body?.cancel();
  } catch {
    // Already consumed or not cancellable (jsdom / mock).
  }
}

function archivalEndpointFromResponse(
  resp: Response,
  body: unknown,
  originUrl: string,
): string | undefined {
  return (
    parseArchivalEndpoint(body, originUrl) ??
    parseArchivalEndpoint(
      {archival_endpoint: resp.headers.get("x-aptos-archival-endpoint")},
      originUrl,
    )
  );
}

function cacheAndReturn(key: string, endpoint: string | null): string | null {
  archivalEndpointCache.set(key, endpoint);
  return endpoint;
}

function parsePositiveBigInt(value: unknown): bigint | undefined {
  if (typeof value === "bigint") {
    return value >= 0n ? value : undefined;
  }
  if (typeof value === "number") {
    if (!Number.isSafeInteger(value) || value < 0) return undefined;
    return BigInt(value);
  }
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (/^\d+$/.test(trimmed)) {
      return BigInt(trimmed);
    }
  }
  return undefined;
}

function recordMaxPrunedVersion(
  fullnodeUrl: string,
  maxPrunedVersion: bigint,
): void {
  if (maxPrunedVersion < 0n) return;
  const key = normalizeNodeUrl(fullnodeUrl);
  const now = Date.now();
  const existing = prunedWatermarkCache.get(key);
  if (
    existing &&
    now - existing.updatedAt < PRUNED_WATERMARK_TTL_MS &&
    existing.maxPrunedVersion >= maxPrunedVersion
  ) {
    return;
  }
  prunedWatermarkCache.set(key, {maxPrunedVersion, updatedAt: now});
}

function recordOldestLedgerVersion(
  fullnodeUrl: string,
  oldestLedgerVersion: unknown,
): void {
  const oldest = parsePositiveBigInt(oldestLedgerVersion);
  if (oldest !== undefined && oldest > 0n) {
    recordMaxPrunedVersion(fullnodeUrl, oldest - 1n);
  }
}

/**
 * Seed the archival endpoint and pruned-version watermark directly from a
 * fullnode error (e.g. a 410 `version_pruned` response) so subsequent reads of
 * older versions can route directly to the archive node without repeating 410s.
 */
export function seedArchivalInfoFromError(
  fullnodeUrl: string | undefined,
  txnHashOrVersion: string,
  error: unknown,
): void {
  if (!fullnodeUrl || !error || typeof error !== "object") return;
  const key = normalizeNodeUrl(fullnodeUrl);
  const errObj = error as {
    status?: unknown;
    data?: Record<string, unknown>;
    headers?: Headers | Record<string, unknown>;
  };
  const data = errObj.data;

  const advertised = parseArchivalEndpoint(data, key);
  if (advertised && !archivalEndpointCache.has(key)) {
    archivalEndpointCache.set(key, advertised);
  }

  if (data && "oldest_ledger_version" in data) {
    recordOldestLedgerVersion(key, data.oldest_ledger_version);
  }

  const isPrunedStatus =
    errObj.status === 410 ||
    (typeof data?.error_code === "string" &&
      (data.error_code === "version_pruned" ||
        data.error_code === "transaction_pruned"));

  if (isPrunedStatus && /^\d+$/.test(txnHashOrVersion)) {
    const version = parsePositiveBigInt(txnHashOrVersion);
    if (version !== undefined) {
      recordMaxPrunedVersion(key, version);
    }
  }
}

/**
 * True when `txnHashOrVersion` is a numeric version already known to be older
 * than the fullnode's pruning watermark and an archive URL is cached.
 */
export function isKnownPrunedVersion(
  fullnodeUrl: string | undefined,
  txnHashOrVersion: string,
): boolean {
  if (!fullnodeUrl || !/^\d+$/.test(txnHashOrVersion)) return false;
  const key = normalizeNodeUrl(fullnodeUrl);
  const cachedEndpoint = archivalEndpointCache.get(key);
  if (!cachedEndpoint) return false;
  const entry = prunedWatermarkCache.get(key);
  if (!entry) return false;
  if (Date.now() - entry.updatedAt > PRUNED_WATERMARK_TTL_MS) {
    prunedWatermarkCache.delete(key);
    return false;
  }
  const version = parsePositiveBigInt(txnHashOrVersion);
  return version !== undefined && version <= entry.maxPrunedVersion;
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number = ARCHIVAL_FETCH_TIMEOUT_MS,
): Promise<Response> {
  const externalSignal = init.signal;
  if (externalSignal?.aborted) {
    throw externalSignal.reason ?? new DOMException("Aborted", "AbortError");
  }

  const controller = new AbortController();
  const onExternalAbort = () => controller.abort(externalSignal?.reason);
  externalSignal?.addEventListener("abort", onExternalAbort, {once: true});
  const timeoutId = setTimeout(() => {
    controller.abort(new DOMException("Request timed out", "TimeoutError"));
  }, timeoutMs);

  try {
    return await fetch(url, {...init, signal: controller.signal});
  } finally {
    clearTimeout(timeoutId);
    externalSignal?.removeEventListener("abort", onExternalAbort);
  }
}

async function raceWithAbortSignal<T>(
  promise: Promise<T>,
  signal?: AbortSignal,
): Promise<T | undefined> {
  if (!signal) return promise;
  if (signal.aborted) return undefined;
  return new Promise<T | undefined>((resolve, reject) => {
    const onAbort = () => resolve(undefined);
    signal.addEventListener("abort", onAbort, {once: true});
    promise.then(
      (value) => {
        signal.removeEventListener("abort", onAbort);
        resolve(value);
      },
      (err) => {
        signal.removeEventListener("abort", onAbort);
        reject(err);
      },
    );
  });
}

/**
 * Discover the node's advertised archival endpoint, or `null` when the node
 * still holds genesis (no pruning). Returns `undefined` on probe failure.
 * A 410 without `archival_endpoint` uses the Aptos Labs archive host derived
 * from the fullnode URL (or the network default).
 *
 * Concurrent probes for the same fullnode URL share a single in-flight request.
 */
export async function resolveArchivalEndpoint(
  fullnodeUrl: string,
  fullnodeHeaders?: Record<string, string>,
  signal?: AbortSignal,
  network?: string,
): Promise<string | null | undefined> {
  const key = normalizeNodeUrl(fullnodeUrl);
  if (archivalEndpointCache.has(key)) {
    return archivalEndpointCache.get(key);
  }

  const existing = archivalEndpointInFlight.get(key);
  if (existing) {
    return raceWithAbortSignal(existing, signal);
  }

  const probePromise = (async (): Promise<string | null | undefined> => {
    const probeUrl = `${key}/transactions/by_version/0`;
    let resp: Response;
    try {
      resp = await fetchWithTimeout(probeUrl, {
        credentials: "omit",
        headers: fullnodeHeaders,
      });
    } catch {
      const fallback = fallbackArchiveNodeUrl(key, network);
      if (fallback) return cacheAndReturn(key, fallback);
      return undefined;
    }

    const headerOldest = resp.headers.get("x-aptos-ledger-oldest-version");
    if (headerOldest) {
      recordOldestLedgerVersion(key, headerOldest);
    }

    if (resp.status === 410) {
      const body = await readJsonBody(resp);
      if (body && typeof body === "object" && "oldest_ledger_version" in body) {
        recordOldestLedgerVersion(
          key,
          (body as {oldest_ledger_version?: unknown}).oldest_ledger_version,
        );
      }
      const advertised = archivalEndpointFromResponse(resp, body, key);
      const endpoint =
        advertised ?? fallbackArchiveNodeUrl(key, network) ?? null;
      return cacheAndReturn(key, endpoint);
    }

    if (resp.ok) {
      await cancelBody(resp);
      return cacheAndReturn(key, null);
    }

    await cancelBody(resp);
    const fallback = fallbackArchiveNodeUrl(key, network);
    if (fallback) return cacheAndReturn(key, fallback);
    return undefined;
  })().finally(() => {
    archivalEndpointInFlight.delete(key);
  });

  archivalEndpointInFlight.set(key, probePromise);
  return raceWithAbortSignal(probePromise, signal);
}

/**
 * Archive URL for a last-resort read. `null` from the probe means the serving
 * node still has genesis (not pruning) — do not guess an archive. `undefined`
 * (probe failed) still uses the derived / network default.
 */
export async function archivalUrlForFallback(
  fullnodeUrl: string,
  fullnodeHeaders?: Record<string, string>,
  signal?: AbortSignal,
  network?: string,
): Promise<string | undefined> {
  const resolved = await resolveArchivalEndpoint(
    fullnodeUrl,
    fullnodeHeaders,
    signal,
    network,
  );
  if (resolved) return resolved;
  if (resolved === null) return undefined;
  return fallbackArchiveNodeUrl(fullnodeUrl, network);
}

function archivalTransactionPath(txnHashOrVersion: string): string {
  if (/^\d+$/.test(txnHashOrVersion)) {
    const stripped = txnHashOrVersion.replace(/^0+(?=\d)/, "");
    return `transactions/by_version/${stripped}`;
  }
  return `transactions/by_hash/${normalizeTransactionHash(txnHashOrVersion)}`;
}

function archivalBlockPath(request: {
  height?: number | bigint;
  version?: number | bigint;
  withTransactions?: boolean;
}): string | undefined {
  const qs = `with_transactions=${request.withTransactions === true}`;
  if (request.height !== undefined) {
    return `blocks/by_height/${request.height}?${qs}`;
  }
  if (request.version !== undefined) {
    return `blocks/by_version/${request.version}?${qs}`;
  }
  return undefined;
}

async function fetchArchivalJson(
  archivalBase: string,
  path: string,
  signal?: AbortSignal,
): Promise<unknown | null> {
  let resp: Response;
  try {
    resp = await fetchWithTimeout(`${archivalBase}/${path}`, {
      signal,
      credentials: "omit",
    });
  } catch {
    return null;
  }
  if (!resp.ok) {
    await cancelBody(resp);
    return null;
  }
  return readJsonBody(resp);
}

export async function transactionHashExists(
  fullnodeUrl: string,
  hash: string,
  fullnodeHeaders?: Record<string, string>,
  signal?: AbortSignal,
  network?: string,
): Promise<boolean> {
  const node = normalizeNodeUrl(fullnodeUrl);
  const path = archivalTransactionPath(hash);
  const primaryUrl = `${node}/${path}`;

  let primary: Response;
  try {
    primary = await fetch(primaryUrl, {
      signal,
      credentials: "omit",
      headers: fullnodeHeaders,
    });
  } catch {
    return false;
  }

  if (primary.ok) {
    await cancelBody(primary);
    return true;
  }

  if (primary.status !== 404 && primary.status !== 410) {
    await cancelBody(primary);
    return false;
  }

  await cancelBody(primary);

  const archival = await archivalUrlForFallback(
    node,
    fullnodeHeaders,
    signal,
    network,
  );
  if (!archival) return false;

  let archived: Response;
  try {
    archived = await fetch(`${archival}/${path}`, {
      signal,
      credentials: "omit",
    });
  } catch {
    return false;
  }

  if (archived.ok) {
    await cancelBody(archived);
    return true;
  }
  await cancelBody(archived);
  return false;
}

export async function fetchTransactionFromArchival(
  fullnodeUrl: string,
  txnHashOrVersion: string,
  fullnodeHeaders?: Record<string, string>,
  signal?: AbortSignal,
  network?: string,
): Promise<unknown | null> {
  const archival = await archivalUrlForFallback(
    fullnodeUrl,
    fullnodeHeaders,
    signal,
    network,
  );
  if (!archival) return null;
  return fetchArchivalJson(
    archival,
    archivalTransactionPath(txnHashOrVersion),
    signal,
  );
}

export async function fetchBlockFromArchival(
  fullnodeUrl: string,
  request: {
    height?: number | bigint;
    version?: number | bigint;
    withTransactions?: boolean;
  },
  fullnodeHeaders?: Record<string, string>,
  signal?: AbortSignal,
  network?: string,
): Promise<unknown | null> {
  const path = archivalBlockPath(request);
  if (!path) return null;
  const archival = await archivalUrlForFallback(
    fullnodeUrl,
    fullnodeHeaders,
    signal,
    network,
  );
  if (!archival) return null;
  return fetchArchivalJson(archival, path, signal);
}
