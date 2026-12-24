import { DEFAULT_DXF_MAP, type DxfMap } from "../nc/dxf";
import { DEFAULT_F2, type F2Settings, type ToolOffset } from "../nc/f2";
import { DEFAULT_CALIB, type PlanoCalib } from "../nc/plano";
import { EMPTY_ALIGN3, type Align3Saved } from "../nc/align3";

const KEY = "variforma-studio-v2-plano";

export interface PlanoStore {
  calib: PlanoCalib;
  f2: F2Settings;
  imageDataUrl: string | null;
  imageName: string;
  dxfText: string | null;
  dxfMap: DxfMap;
  cadLight: boolean;
  align3: Align3Saved;
}

export const DEFAULT_PLANO_STORE: PlanoStore = {
  calib: { ...DEFAULT_CALIB },
  f2: { ...DEFAULT_F2, tools: [] },
  imageDataUrl: null,
  imageName: "",
  dxfText: null,
  dxfMap: { ...DEFAULT_DXF_MAP },
  cadLight: false,
  align3: cloneAlign3(EMPTY_ALIGN3),
};

function cloneAlign3(a: Align3Saved): Align3Saved {
  return { img: [...a.img], path: [...a.path], keepHorizontal: a.keepHorizontal, applied: a.applied };
}

function cleanAlign3(raw: unknown): Align3Saved {
  const out = cloneAlign3(EMPTY_ALIGN3);
  if (!raw || typeof raw !== "object") return out;
  const r = raw as Partial<Align3Saved>;
  const num = (v: unknown) => typeof v === "number" && Number.isFinite(v);
  if (Array.isArray(r.img)) {
    for (let i = 0; i < 3; i++) {
      const p = r.img[i] as { x?: unknown; y?: unknown } | null | undefined;
      out.img[i] = p && num(p.x) && num(p.y) ? { x: p.x as number, y: p.y as number } : null;
    }
  }
  if (Array.isArray(r.path)) {
    for (let i = 0; i < 3; i++) {
      const p = r.path[i] as { z?: unknown; x?: unknown; head?: unknown } | null | undefined;
      out.path[i] = p && num(p.z) && num(p.x) ? { z: p.z as number, x: p.x as number, head: p.head === 1 ? 1 : 0 } : null;
    }
  }
  out.keepHorizontal = !!r.keepHorizontal;
  out.applied = !!r.applied;
  return out;
}

function cleanTools(rows: unknown): ToolOffset[] {
  if (!Array.isArray(rows)) return [];
  return rows
    .map((r) => {
      const row = r as Partial<ToolOffset>;
      if (!row || typeof row.tool !== "string") return null;
      return {
        tool: row.tool,
        noseR: Number(row.noseR) || 0,
        offsetX: Number(row.offsetX) || 0,
        offsetZ: Number(row.offsetZ) || 0,
      };
    })
    .filter((r): r is ToolOffset => !!r);
}

export function loadPlanoStore(): PlanoStore {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return { ...DEFAULT_PLANO_STORE, calib: { ...DEFAULT_CALIB }, f2: { ...DEFAULT_F2, tools: [] } };
    const data = JSON.parse(raw) as Partial<PlanoStore>;
    return {
      calib: { ...DEFAULT_CALIB, ...(data.calib || {}) },
      f2: {
        ...DEFAULT_F2,
        ...(data.f2 || {}),
        tools: cleanTools(data.f2?.tools),
      },
      imageDataUrl: typeof data.imageDataUrl === "string" ? data.imageDataUrl : null,
      imageName: typeof data.imageName === "string" ? data.imageName : "",
      dxfText: typeof data.dxfText === "string" ? data.dxfText : null,
      dxfMap: { ...DEFAULT_DXF_MAP, ...(data.dxfMap || {}) },
      cadLight: !!data.cadLight,
      align3: cleanAlign3(data.align3),
    };
  } catch {
    return { ...DEFAULT_PLANO_STORE, calib: { ...DEFAULT_CALIB }, f2: { ...DEFAULT_F2, tools: [] } };
  }
}

export function savePlanoStore(store: PlanoStore): { ok: boolean; imageSaved: boolean; quota: boolean } {
  const payload: PlanoStore = {
    calib: store.calib,
    f2: store.f2,
    imageDataUrl: store.imageDataUrl,
    imageName: store.imageName,
    dxfText: store.dxfText,
    dxfMap: store.dxfMap,
    cadLight: store.cadLight,
    align3: store.align3,
  };
  try {
    localStorage.setItem(KEY, JSON.stringify(payload));
    return { ok: true, imageSaved: !!store.imageDataUrl, quota: false };
  } catch (err) {
    const quota = isQuotaError(err);
    try {
      localStorage.setItem(
        KEY,
        JSON.stringify({
          ...payload,
          imageDataUrl: null,
          dxfText: store.dxfText && store.dxfText.length < 400000 ? store.dxfText : null,
        }),
      );
      return { ok: true, imageSaved: false, quota };
    } catch {
      return { ok: false, imageSaved: false, quota };
    }
  }
}

export function isQuotaError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const e = err as { name?: string; code?: number };
  return e.name === "QuotaExceededError" || e.name === "NS_ERROR_DOM_QUOTA_REACHED" || e.code === 22 || e.code === 1014;
}

export async function fileToStoredImage(file: File, maxSide = 1600): Promise<{ dataUrl: string; width: number; height: number }> {
  const url = URL.createObjectURL(file);
  try {
    const img = await loadHtmlImage(url);
    const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
    const w = Math.max(1, Math.round(img.width * scale));
    const h = Math.max(1, Math.round(img.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("canvas");
    ctx.drawImage(img, 0, 0, w, h);
    const keepSharp = file.type === "image/png" || file.type === "image/webp";
    const dataUrl = keepSharp ? canvas.toDataURL("image/png") : canvas.toDataURL("image/jpeg", 0.86);
    return { dataUrl, width: w, height: h };
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function loadHtmlImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("No se pudo leer la imagen"));
    img.src = src;
  });
}
