import { DEFAULT_DXF_MAP, type DxfMap } from "../nc/dxf";
import { DEFAULT_F2, type F2Settings, type ToolOffset } from "../nc/f2";
import { DEFAULT_CALIB, type PlanoCalib } from "../nc/plano";

const KEY = "variforma-studio-v2-plano";

export interface PlanoStore {
  calib: PlanoCalib;
  f2: F2Settings;
  imageDataUrl: string | null;
  imageName: string;
  dxfText: string | null;
  dxfMap: DxfMap;
  cadLight: boolean;
}

export const DEFAULT_PLANO_STORE: PlanoStore = {
  calib: { ...DEFAULT_CALIB },
  f2: { ...DEFAULT_F2, tools: [] },
  imageDataUrl: null,
  imageName: "",
  dxfText: null,
  dxfMap: { ...DEFAULT_DXF_MAP },
  cadLight: false,
};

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
