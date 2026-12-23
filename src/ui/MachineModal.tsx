import { useEffect, useRef, useState } from "react";
import {
  DEFAULTS,
  PRESETS,
  PROTOCOLS,
  buildSendPlan,
  cfgLabel,
  createRxParser,
  groupPrograms,
  normCfg,
  portOptions,
  visible,
  C,
  type ProtocolId,
  type SerialCfg,
} from "../serial/proto";
import { DEFAULT_BRIDGE_URL, checkBridge, receiveProgramWifi, sendProgramWifi } from "../serial/wifiBridge";

interface Props {
  open: boolean;
  onClose: () => void;
  text: string;
  name: string;
  bridgeUrl: string;
  onBridgeUrl: (url: string) => void;
  onReceived: (text: string, name: string) => void;
}

export function MachineModal({ open, onClose, text, name, bridgeUrl, onBridgeUrl, onReceived }: Props) {
  const supported = typeof navigator !== "undefined" && !!navigator.serial && window.isSecureContext !== false;
  const [cfg, setCfg] = useState<SerialCfg>(() => {
    try {
      return normCfg(JSON.parse(localStorage.getItem("variforma-studio-v2-serial") || "null"));
    } catch {
      return { ...DEFAULTS };
    }
  });
  const [status, setStatus] = useState("");
  const [log, setLog] = useState<string[]>([]);
  const [busy, setBusy] = useState("");
  const [bridgeMsg, setBridgeMsg] = useState("");
  const portRef = useRef<SerialPort | null>(null);
  const cancelRef = useRef(false);
  const ackRef = useRef(0);

  useEffect(() => {
    localStorage.setItem("variforma-studio-v2-serial", JSON.stringify(cfg));
  }, [cfg]);

  if (!open) return null;

  const addLog = (m: string) => setLog((prev) => prev.concat(m).slice(-200));

  const connect = async () => {
    if (!navigator.serial) return;
    try {
      const p = await navigator.serial.requestPort();
      portRef.current = p;
      await p.open(portOptions(cfg));
      try {
        await p.setSignals?.({ dataTerminalReady: true, requestToSend: true });
      } catch {
        /* algunos adaptadores no exponen señales */
      }
      setStatus("Conectado · " + cfgLabel(cfg));
      addLog("Puerto abierto " + cfgLabel(cfg));
    } catch (e) {
      setStatus("No se pudo abrir el puerto: " + (e instanceof Error ? e.message : String(e)));
    }
  };

  const disconnect = async () => {
    try {
      await portRef.current?.close();
    } catch {
      /* ignore */
    }
    portRef.current = null;
    setStatus("Puerto cerrado");
  };

  const writeBytes = async (bytes: Uint8Array) => {
    const port = portRef.current;
    if (!port?.writable) throw new Error("El puerto no está abierto");
    const w = port.writable.getWriter();
    try {
      await w.write(bytes);
    } finally {
      w.releaseLock();
    }
  };

  const sendUsb = async () => {
    if (!portRef.current) {
      setStatus("Primero conecte el puerto");
      return;
    }
    if (/PLACEHOLDER/i.test(text)) {
      setStatus("Este programa tiene valores PLACEHOLDER: no se envía a la máquina.");
      return;
    }
    const plan = buildSendPlan(text, cfg);
    if (!plan.lineCount) {
      setStatus("No hay líneas para enviar");
      return;
    }
    if (!confirm("¿Enviar " + name + " (" + plan.lineCount + " líneas) a la máquina?\nEn la máquina: F3 Recibir programa.\n" + cfgLabel(cfg))) return;
    setBusy("send");
    cancelRef.current = false;
    ackRef.current = 0;
    const port = portRef.current;
    const reader = port.readable?.getReader();
    const pump = (async () => {
      if (!reader) return;
      try {
        while (!cancelRef.current) {
          const r = await reader.read();
          if (r.done) break;
          if (r.value) {
            addLog("← " + visible(r.value));
            for (let i = 0; i < r.value.length; i++) if ((r.value[i] & 0x7f) === C.ACK) ackRef.current += 1;
          }
        }
      } catch {
        /* closed */
      } finally {
        try {
          reader.releaseLock();
        } catch {
          /* ignore */
        }
      }
    })();
    try {
      const ackBaseStart = ackRef.current;
      let ackBase = ackBaseStart;
      for (const st of plan.steps) {
        if (cancelRef.current) throw new Error("cancelado");
        if (st.kind === "waitAck") {
          setStatus("Esperando ACK de la máquina…");
          const lim = Date.now() + (st.timeoutMs || 20000);
          while (ackRef.current <= ackBase) {
            if (cancelRef.current) throw new Error("cancelado");
            if (Date.now() > lim) throw new Error("La máquina no contestó ACK. Ponga F3 Recibir programa.");
            await sleep(50);
          }
          addLog("ACK recibido");
          continue;
        }
        if (st.bytes) {
          await writeBytes(st.bytes);
          addLog("→ " + visible(st.bytes));
        }
        if (st.delayMs) await sleep(st.delayMs);
      }
      setStatus("Programa enviado (" + plan.lineCount + " líneas)");
    } catch (e) {
      setStatus(e instanceof Error ? e.message : String(e));
    } finally {
      cancelRef.current = true;
      try {
        await reader?.cancel();
      } catch {
        /* ignore */
      }
      await pump;
      setBusy("");
    }
  };

  const recvUsb = async () => {
    if (!portRef.current) {
      setStatus("Primero conecte el puerto");
      return;
    }
    setBusy("recv");
    cancelRef.current = false;
    const parser = createRxParser();
    const port = portRef.current;
    const reader = port.readable?.getReader();
    let lastRx = 0;
    setStatus("Esperando datos… En la máquina: F5 Enviar programa");
    try {
      while (reader && !cancelRef.current) {
        const r = await Promise.race([
          reader.read(),
          sleep(150).then(() => ({ done: false, value: undefined, idle: true }) as { done: boolean; value?: Uint8Array; idle?: boolean }),
        ]);
        if ("idle" in r && r.idle) {
          if (parser.ended) break;
          if (parser.started && lastRx && Date.now() - lastRx > cfg.idleEndS * 1000) break;
          continue;
        }
        if (r.done) break;
        if (r.value) {
          lastRx = Date.now();
          addLog("← " + visible(r.value));
          const evs = parser.push(r.value);
          for (const ev of evs) {
            if (ev.type === "enq" && ev.code === "P" && cfg.replyAck) {
              await writeBytes(new TextEncoder().encode("\x06\r\n"));
              addLog("→ <ACK>");
            }
          }
          if (parser.ended) break;
        }
      }
    } catch (e) {
      setStatus(e instanceof Error ? e.message : String(e));
    } finally {
      try {
        await reader?.cancel();
      } catch {
        /* ignore */
      }
      try {
        reader?.releaseLock();
      } catch {
        /* ignore */
      }
      setBusy("");
    }
    const res = parser.finish();
    if (!res.lines.length) {
      setStatus("No llegó ningún programa");
      return;
    }
    const groups = groupPrograms(res.lines);
    if (groups[0]) {
      onReceived(groups[0].text, groups[0].name);
      setStatus("Recibido " + groups[0].name);
    }
  };

  return (
    <div className="modal-back" data-testid="machine-modal" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h2>Máquina</h2>
          <button type="button" className="btn" onClick={onClose} aria-label="Cerrar">
            ✕
          </button>
        </div>
        <section>
          <h3>Cable USB (PC / Web Serial)</h3>
          {!supported && (
            <p className="notice" data-testid="serial-unsupported">
              Este navegador no tiene Web Serial. En iPhone o Safari use un PC con Chrome o Edge, o el puente WiFi cuando esté la Raspberry Pi.
            </p>
          )}
          <p className="muted">Ajuste de programas: 9600, paridad par, 7 bits, 2 de parada, RTS/CTS.</p>
          <div className="row wrap">
            <button type="button" className="btn" onClick={() => setCfg(normCfg({ ...cfg, ...PRESETS["9600E72"] }))}>
              9600 E 7 2
            </button>
            <label>
              Protocolo
              <select value={cfg.protocol} onChange={(e) => setCfg(normCfg({ ...cfg, protocol: e.target.value as ProtocolId }))}>
                {(Object.keys(PROTOCOLS) as ProtocolId[]).map((k) => (
                  <option key={k} value={k}>
                    {PROTOCOLS[k].label}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="row wrap">
            <button type="button" className="btn primary" disabled={!supported || !!busy} onClick={connect}>
              Conectar puerto
            </button>
            <button type="button" className="btn" disabled={!supported || !!busy} onClick={disconnect}>
              Cerrar puerto
            </button>
            <button type="button" className="btn" disabled={!supported || !!busy} onClick={sendUsb} data-testid="serial-send">
              Enviar .NCD
            </button>
            <button type="button" className="btn" disabled={!supported || !!busy} onClick={recvUsb}>
              Recibir .NCD
            </button>
            {busy && (
              <button type="button" className="btn" onClick={() => (cancelRef.current = true)}>
                Cancelar
              </button>
            )}
          </div>
          <p className="status">{status}</p>
          <pre className="ser-log">{log.join("\n")}</pre>
        </section>
        <section>
          <h3>Puente WiFi (Raspberry Pi)</h3>
          <label className="block">
            URL del puente
            <input
              data-testid="bridge-url"
              value={bridgeUrl}
              onChange={(e) => onBridgeUrl(e.target.value)}
              placeholder={DEFAULT_BRIDGE_URL}
            />
          </label>
          <div className="row wrap">
            <button
              type="button"
              className="btn"
              data-testid="bridge-check"
              onClick={async () => {
                const r = await checkBridge(bridgeUrl);
                setBridgeMsg(r.message);
              }}
            >
              Comprobar conexión
            </button>
            <button
              type="button"
              className="btn"
              onClick={async () => {
                const r = await sendProgramWifi(bridgeUrl, name, text);
                setBridgeMsg(r.message);
              }}
            >
              Enviar al puente
            </button>
            <button
              type="button"
              className="btn"
              onClick={async () => {
                const r = await receiveProgramWifi(bridgeUrl);
                setBridgeMsg(r.message);
                if (r.ok && r.text) onReceived(r.text, r.name || "recibido.NCD");
              }}
            >
              Recibir del puente
            </button>
          </div>
          <p className="status">{bridgeMsg || "Listo para cuando llegue la Raspberry Pi. URL por defecto: " + DEFAULT_BRIDGE_URL}</p>
        </section>
      </div>
    </div>
  );
}

function sleep(ms: number) {
  return new Promise((res) => setTimeout(res, ms));
}
