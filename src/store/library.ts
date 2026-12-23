export interface LibraryItem {
  id: string;
  name: string;
  text: string;
  mode: "one" | "two";
  updatedAt: number;
}

const KEY = "variforma-studio-v2-library";

export function loadLibrary(): LibraryItem[] {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return [];
    const data = JSON.parse(raw) as LibraryItem[];
    return Array.isArray(data) ? data : [];
  } catch {
    return [];
  }
}

export function saveLibrary(items: LibraryItem[]): void {
  localStorage.setItem(KEY, JSON.stringify(items));
}

export function upsertLibrary(item: Omit<LibraryItem, "id" | "updatedAt"> & { id?: string }): LibraryItem[] {
  const items = loadLibrary();
  const now = Date.now();
  if (item.id) {
    const i = items.findIndex((x) => x.id === item.id);
    if (i >= 0) {
      items[i] = { ...items[i], name: item.name, text: item.text, mode: item.mode, updatedAt: now };
      saveLibrary(items);
      return items;
    }
  }
  const created: LibraryItem = {
    id: "p" + now.toString(36) + Math.random().toString(36).slice(2, 7),
    name: item.name,
    text: item.text,
    mode: item.mode,
    updatedAt: now,
  };
  items.unshift(created);
  saveLibrary(items);
  return items;
}

export function deleteLibrary(id: string): LibraryItem[] {
  const items = loadLibrary().filter((x) => x.id !== id);
  saveLibrary(items);
  return items;
}
