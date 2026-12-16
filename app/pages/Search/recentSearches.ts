const STORAGE_KEY = "aptos-explorer-recent-searches";
const MAX_RECENT_SEARCHES = 5;
const MAX_LABEL_LENGTH = 48;

export interface RecentSearchItem {
  label: string;
  to: string;
  network: string;
}

function readAll(): RecentSearchItem[] {
  if (typeof window === "undefined") {
    return [];
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is RecentSearchItem =>
        typeof item === "object" &&
        item !== null &&
        typeof (item as RecentSearchItem).label === "string" &&
        typeof (item as RecentSearchItem).to === "string" &&
        typeof (item as RecentSearchItem).network === "string" &&
        (item as RecentSearchItem).to.startsWith("/"),
    );
  } catch {
    return [];
  }
}

function writeAll(items: RecentSearchItem[]): void {
  if (typeof window === "undefined") {
    return;
  }
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
  } catch {
    // Ignore storage quota or private-mode errors
  }
}

export function getRecentSearches(network: string): RecentSearchItem[] {
  return readAll()
    .filter((item) => item.network === network)
    .slice(0, MAX_RECENT_SEARCHES);
}

export function addRecentSearch(
  network: string,
  label: string,
  to: string,
): RecentSearchItem[] {
  const cleanLabel = label.trim().slice(0, MAX_LABEL_LENGTH);
  const cleanTo = to.trim();
  if (!cleanLabel || !cleanTo.startsWith("/")) {
    return getRecentSearches(network);
  }

  const all = readAll();
  const others = all.filter((item) => item.network !== network);
  const forNetwork = all
    .filter((item) => item.network === network && item.to !== cleanTo)
    .slice(0, MAX_RECENT_SEARCHES - 1);

  const updatedForNetwork: RecentSearchItem[] = [
    {label: cleanLabel, to: cleanTo, network},
    ...forNetwork,
  ];
  writeAll([...updatedForNetwork, ...others]);
  return updatedForNetwork;
}

export function removeRecentSearch(
  network: string,
  to: string,
): RecentSearchItem[] {
  const updated = readAll().filter(
    (item) => !(item.network === network && item.to === to),
  );
  writeAll(updated);
  return updated
    .filter((item) => item.network === network)
    .slice(0, MAX_RECENT_SEARCHES);
}
