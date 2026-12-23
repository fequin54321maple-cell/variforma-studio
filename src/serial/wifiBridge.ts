export const DEFAULT_BRIDGE_URL = "http://variforma.local:8080";

export interface BridgeStatus {
  ok: boolean;
  message: string;
  detail?: string;
}

function joinUrl(base: string, path: string): string {
  return base.replace(/\/+$/, "") + path;
}

export async function checkBridge(baseUrl: string, timeoutMs = 4000): Promise<BridgeStatus> {
  const url = joinUrl(baseUrl || DEFAULT_BRIDGE_URL, "/health");
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { method: "GET", signal: ctrl.signal, mode: "cors" });
    if (!res.ok) return { ok: false, message: "El puente respondió " + res.status, detail: url };
    let detail = "Puente listo";
    try {
      const data = (await res.json()) as { ok?: boolean; name?: string };
      if (data && data.name) detail = String(data.name);
    } catch {
      /* texto plano también vale */
    }
    return { ok: true, message: "Conectado al puente WiFi", detail };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return {
      ok: false,
      message: "No hay puente en " + (baseUrl || DEFAULT_BRIDGE_URL) + ". Cuando llegue la Raspberry Pi, arranque el servicio y vuelva a comprobar.",
      detail: msg,
    };
  } finally {
    clearTimeout(t);
  }
}

export async function sendProgramWifi(baseUrl: string, name: string, text: string): Promise<BridgeStatus> {
  const url = joinUrl(baseUrl || DEFAULT_BRIDGE_URL, "/program");
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name, text }),
    });
    if (!res.ok) return { ok: false, message: "El puente no aceptó el programa (" + res.status + ")" };
    return { ok: true, message: "Programa enviado al puente WiFi" };
  } catch (e) {
    return { ok: false, message: "No se pudo enviar al puente: " + (e instanceof Error ? e.message : String(e)) };
  }
}

export async function receiveProgramWifi(baseUrl: string): Promise<{ ok: boolean; message: string; name?: string; text?: string }> {
  const url = joinUrl(baseUrl || DEFAULT_BRIDGE_URL, "/program");
  try {
    const res = await fetch(url, { method: "GET" });
    if (!res.ok) return { ok: false, message: "El puente no entregó programa (" + res.status + ")" };
    const data = (await res.json()) as { name?: string; text?: string };
    if (!data.text) return { ok: false, message: "El puente no devolvió texto NC" };
    return { ok: true, message: "Programa recibido del puente", name: data.name || "recibido.NCD", text: data.text };
  } catch (e) {
    return { ok: false, message: "No se pudo recibir del puente: " + (e instanceof Error ? e.message : String(e)) };
  }
}
