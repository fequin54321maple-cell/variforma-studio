export interface UiPrefs {
  theme: "dark" | "light";
  pathWidth: number;
  gColors: Record<0 | 1 | 2 | 3, string>;
  headColors: [string, string];
  bridgeUrl: string;
  skipBlockDelete: boolean;
}

const KEY = "variforma-studio-v2-ui";

export const DEFAULT_PREFS: UiPrefs = {
  theme: "dark",
  pathWidth: 2.5,
  gColors: { 0: "#9aa5b4", 1: "#3b9eff", 2: "#34d399", 3: "#c084fc" },
  headColors: ["#22d3ee", "#f472b6"],
  bridgeUrl: "http://variforma.local:8080",
  skipBlockDelete: false,
};

export function loadPrefs(): UiPrefs {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return { ...DEFAULT_PREFS, gColors: { ...DEFAULT_PREFS.gColors }, headColors: [...DEFAULT_PREFS.headColors] as [string, string] };
    const data = JSON.parse(raw) as Partial<UiPrefs>;
    return {
      ...DEFAULT_PREFS,
      ...data,
      gColors: { ...DEFAULT_PREFS.gColors, ...(data.gColors || {}) },
      headColors: (data.headColors as [string, string]) || [...DEFAULT_PREFS.headColors],
    };
  } catch {
    return { ...DEFAULT_PREFS };
  }
}

export function savePrefs(p: UiPrefs): void {
  localStorage.setItem(KEY, JSON.stringify(p));
}
