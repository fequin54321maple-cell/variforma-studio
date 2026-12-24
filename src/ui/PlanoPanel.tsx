import { useRef, useState } from "react";
import type { DxfMap } from "../nc/dxf";
import type { F2Settings, ToolOffset } from "../nc/f2";
import type { PlanoCalib } from "../nc/plano";

export type PlanoMode = "idle" | "calib" | "origin" | "z0" | "x0";

interface Props {
  open: boolean;
  onToggle: () => void;
  imageName: string;
  hasImage: boolean;
  hasDxf: boolean;
  calib: PlanoCalib;
  f2: F2Settings;
  mode: PlanoMode;
  distMm: string;
  tools: string[];
  status: string;
  cadLight: boolean;
  dxfMap: DxfMap;
  onLoadFile: (file: File) => void;
  onClearImage: () => void;
  onCalib: (patch: Partial<PlanoCalib>) => void;
  onF2: (patch: Partial<F2Settings>) => void;
  onTool: (tool: string, patch: Partial<ToolOffset>) => void;
  onMode: (mode: PlanoMode) => void;
  onDistMm: (v: string) => void;
  onApplySpan: () => void;
  onWizard: () => void;
  onAlign3: () => void;
  align3Applied: boolean;
  onCadLight: (on: boolean) => void;
  onDxfMap: (patch: Partial<DxfMap>) => void;
  onAutoDetect: () => void;
  onFitProgram: () => void;
  onSavePng: () => void;
}

export function PlanoPanel(props: Props) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [fineZ, setFineZ] = useState(0);
  const [fineX, setFineX] = useState(0);
  const rows = props.f2.tools.length
    ? props.f2.tools
    : props.tools.map((tool) => ({ tool, noseR: 0, offsetX: 0, offsetZ: 0 }));
  const hasDrawing = props.hasImage || props.hasDxf;

  return (
    <div className={"plano-wrap" + (props.open ? " open" : "")} data-testid="plano-wrap">
      {props.open && (
        <div className="plano-panel" data-testid="plano-panel" data-plano-loaded={hasDrawing ? "1" : "0"} data-px-per-mm={String(props.calib.pxPerMm)} data-plano-locked={props.calib.locked ? "1" : "0"}>
          <p className="muted">Todo queda en este navegador. El plano no se sube a ningún servidor.</p>
          <div className="row wrap align3-cta">
            <button type="button" className="btn primary tall" data-testid="btn-plano-align3" onClick={props.onAlign3}>
              {props.align3Applied ? "Reajustar 3 puntos (Plano ↔ Trayectoria)" : "Alinear con 3 puntos (Plano ↔ Trayectoria)"}
            </button>
            <span className="muted">Recomendado: marque 3 puntos en el plano y los mismos 3 en la trayectoria. Sin medidas en mm.</span>
          </div>
          <div className="row wrap">
            <button type="button" className="btn" data-testid="btn-plano-wizard" onClick={props.onWizard}>
              Asistente por medida (mm) / DXF
            </button>
            <button type="button" className="btn" data-testid="btn-plano-load" onClick={() => fileRef.current?.click()}>
              Cargar plano local
            </button>
            <button type="button" className="btn" data-testid="btn-plano-clear" onClick={props.onClearImage} disabled={!hasDrawing}>
              Quitar plano
            </button>
            <span className="fname" data-testid="plano-name">{props.imageName || "Sin plano"}</span>
            <input
              ref={fileRef}
              data-testid="plano-file"
              type="file"
              accept="image/png,image/jpeg,image/webp,.dxf,application/dxf,image/vnd.dxf"
              hidden
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) props.onLoadFile(f);
                e.target.value = "";
              }}
            />
          </div>

          <div className="row wrap">
            <button type="button" className={"btn" + (props.cadLight ? " on" : "")} data-testid="btn-cad-view" onClick={() => props.onCadLight(!props.cadLight)}>
              {props.cadLight ? "Vista plano claro" : "Vista plano oscuro"}
            </button>
            <button type="button" className="btn" data-testid="btn-fit-program" onClick={props.onFitProgram}>
              Encuadrar al programa
            </button>
            <button type="button" className="btn" data-testid="btn-save-png" onClick={props.onSavePng}>
              Guardar imagen PNG
            </button>
          </div>

          {props.hasDxf && (
            <div className="row wrap" data-testid="dxf-map">
              <button type="button" className={"btn" + (props.dxfMap.zAxis === "x" ? " on" : "")} data-testid="dxf-z-x" onClick={() => props.onDxfMap({ zAxis: "x" })}>
                Z = eje X del DXF
              </button>
              <button type="button" className={"btn" + (props.dxfMap.zAxis === "y" ? " on" : "")} data-testid="dxf-z-y" onClick={() => props.onDxfMap({ zAxis: "y" })}>
                Z = eje Y del DXF
              </button>
              <button type="button" className={"btn" + (props.dxfMap.flipZ ? " on" : "")} data-testid="dxf-flip-z" onClick={() => props.onDxfMap({ flipZ: !props.dxfMap.flipZ })}>
                Invertir Z
              </button>
              <button type="button" className={"btn" + (props.dxfMap.flipX ? " on" : "")} data-testid="dxf-flip-x" onClick={() => props.onDxfMap({ flipX: !props.dxfMap.flipX })}>
                Invertir X
              </button>
              <button type="button" className={"btn" + (props.dxfMap.xIsRadius ? " on" : "")} data-testid="dxf-radius" onClick={() => props.onDxfMap({ xIsRadius: !props.dxfMap.xIsRadius })}>
                {props.dxfMap.xIsRadius ? "X del DXF es radio" : "X del DXF es diámetro"}
              </button>
            </div>
          )}

          <div className="row wrap">
            <button type="button" className={"btn" + (props.mode === "calib" ? " on" : "")} data-testid="btn-calib-2pt" onClick={() => props.onMode(props.mode === "calib" ? "idle" : "calib")} disabled={!props.hasImage}>
              Calibrar 2 puntos
            </button>
            <button type="button" className={"btn" + (props.mode === "origin" ? " on" : "")} data-testid="btn-mark-origin" onClick={() => props.onMode(props.mode === "origin" ? "idle" : "origin")} disabled={!props.hasImage}>
              Marcar origen Z=0 X=0
            </button>
            <button type="button" className="btn" data-testid="btn-auto-detect" onClick={props.onAutoDetect} disabled={!props.hasImage}>
              Auto-detectar centro y base
            </button>
            <button type="button" className={"btn" + (props.calib.locked ? " on" : "")} data-testid="btn-plano-lock" onClick={() => props.onCalib({ locked: !props.calib.locked })}>
              {props.calib.locked ? "Plano bloqueado" : "Bloquear plano"}
            </button>
          </div>

          <div className="row wrap">
            <button type="button" className={"btn tall" + (!props.calib.flipV ? " on" : "")} data-testid="btn-half-upper" onClick={() => props.onCalib({ flipV: false })}>
              Mitad superior
            </button>
            <button type="button" className={"btn tall" + (props.calib.flipV ? " on" : "")} data-testid="btn-half-lower" onClick={() => props.onCalib({ flipV: true })}>
              Mitad inferior
            </button>
            <button type="button" className={"btn tall" + (!props.calib.flipH ? " on" : "")} data-testid="btn-z-right" onClick={() => props.onCalib({ flipH: false })}>
              +Z derecha
            </button>
            <button type="button" className={"btn tall" + (props.calib.flipH ? " on" : "")} data-testid="btn-z-left" onClick={() => props.onCalib({ flipH: true })}>
              +Z izquierda
            </button>
          </div>

          <div className="row wrap">
            <label>
              Cota mm
              <input data-testid="plano-dist-mm" value={props.distMm} onChange={(e) => props.onDistMm(e.target.value)} />
            </label>
            <button type="button" className="btn" data-testid="btn-apply-span" onClick={props.onApplySpan}>
              Aplicar cota
            </button>
            <label>
              px/mm
              <input
                data-testid="plano-pxmm"
                type="number"
                step="0.01"
                value={Number(props.calib.pxPerMm.toFixed(4))}
                onChange={(e) => props.onCalib({ pxPerMm: Math.max(0.01, Number(e.target.value) || 0.01) })}
              />
            </label>
          </div>

          <div className="row wrap">
            <label>
              Z=0
              <input data-testid="plano-z0" type="number" step="0.1" value={props.calib.z0} onChange={(e) => props.onCalib({ z0: Number(e.target.value) || 0 })} />
            </label>
            <label>
              Ajuste Z
              <input
                data-testid="plano-z0-fine"
                type="range"
                min={-15}
                max={15}
                step={0.1}
                value={fineZ}
                onChange={(e) => {
                  const next = Number(e.target.value);
                  props.onCalib({ z0: props.calib.z0 + (next - fineZ) });
                  setFineZ(next);
                }}
                onPointerUp={() => setFineZ(0)}
                onPointerCancel={() => setFineZ(0)}
              />
            </label>
            <label>
              X=0
              <input data-testid="plano-x0" type="number" step="0.1" value={props.calib.x0} onChange={(e) => props.onCalib({ x0: Number(e.target.value) || 0 })} />
            </label>
            <label>
              Ajuste X
              <input
                data-testid="plano-x0-fine"
                type="range"
                min={-15}
                max={15}
                step={0.1}
                value={fineX}
                onChange={(e) => {
                  const next = Number(e.target.value);
                  props.onCalib({ x0: props.calib.x0 + (next - fineX) });
                  setFineX(next);
                }}
                onPointerUp={() => setFineX(0)}
                onPointerCancel={() => setFineX(0)}
              />
            </label>
          </div>

          <div className="row wrap">
            <label>
              Opacidad
              <input data-testid="plano-opacity" type="range" min={0} max={100} value={Math.round(props.calib.opacity * 100)} onChange={(e) => props.onCalib({ opacity: Number(e.target.value) / 100 })} />
              <span>{Math.round(props.calib.opacity * 100)}%</span>
            </label>
            <label className="chk">
              <input data-testid="plano-flip-v" type="checkbox" checked={props.calib.flipV} onChange={(e) => props.onCalib({ flipV: e.target.checked })} />
              Voltear vertical
            </label>
            <label className="chk">
              <input data-testid="plano-flip-h" type="checkbox" checked={props.calib.flipH} onChange={(e) => props.onCalib({ flipH: e.target.checked })} />
              Voltear horizontal (+Z)
            </label>
            <label>
              Rotación
              <input data-testid="plano-rot" type="range" min={-180} max={180} step={0.1} value={Math.max(-180, Math.min(180, props.calib.rotDeg))} onChange={(e) => props.onCalib({ rotDeg: Number(e.target.value) })} />
              <span>{props.calib.rotDeg.toFixed(1)}°</span>
            </label>
          </div>

          <div className="row wrap">
            <label className="chk">
              <input data-testid="f2-enabled" type="checkbox" checked={props.f2.enabled} onChange={(e) => props.onF2({ enabled: e.target.checked })} />
              Aplicar radio y offsets
            </label>
            <label className="chk">
              <input type="radio" name="coord-mode" checked={props.f2.coordMode === "nose"} onChange={() => props.onF2({ coordMode: "nose" })} />
              Centro de nariz
            </label>
            <label className="chk">
              <input data-testid="f2-contact-mode" type="radio" name="coord-mode" checked={props.f2.coordMode === "contact"} onChange={() => props.onF2({ coordMode: "contact" })} />
              Punto de contacto
            </label>
            <label className="chk">
              <input data-testid="f2-sign" type="checkbox" checked={props.f2.xPositiveAway} onChange={(e) => props.onF2({ xPositiveAway: e.target.checked })} />
              +X aleja del eje
            </label>
          </div>

          <div className="row wrap">
            <label className="chk">
              <input type="checkbox" checked={props.f2.showProgrammed} onChange={(e) => props.onF2({ showProgrammed: e.target.checked })} />
              Trayectoria programada
            </label>
            <label className="chk">
              <input type="checkbox" checked={props.f2.showContact} onChange={(e) => props.onF2({ showContact: e.target.checked })} />
              Contacto real
            </label>
            <label className="chk">
              <input type="checkbox" checked={props.f2.showRoller} onChange={(e) => props.onF2({ showRoller: e.target.checked })} />
              Rodillo
            </label>
            <label className="chk">
              <input type="checkbox" checked={props.f2.showRefCircles} onChange={(e) => props.onF2({ showRefCircles: e.target.checked })} />
              Círculos en cambios/arcos
            </label>
          </div>

          <div className="tool-table" data-testid="f2-tools">
            {rows.map((row) => (
              <div className="tool-row" key={row.tool} data-tool={row.tool}>
                <strong>{row.tool}</strong>
                <label>
                  R
                  <input
                    data-testid={"f2-r-" + row.tool}
                    type="number"
                    step="0.1"
                    value={row.noseR}
                    onChange={(e) => props.onTool(row.tool, { noseR: Math.max(0, Number(e.target.value) || 0) })}
                  />
                </label>
                <label>
                  Off X
                  <input
                    data-testid={"f2-x-" + row.tool}
                    type="number"
                    step="0.05"
                    value={row.offsetX}
                    onChange={(e) => props.onTool(row.tool, { offsetX: Number(e.target.value) || 0 })}
                  />
                </label>
                <label>
                  Off Z
                  <input
                    data-testid={"f2-z-" + row.tool}
                    type="number"
                    step="0.05"
                    value={row.offsetZ}
                    onChange={(e) => props.onTool(row.tool, { offsetZ: Number(e.target.value) || 0 })}
                  />
                </label>
              </div>
            ))}
          </div>
          {props.status && <p className="muted" data-testid="plano-status">{props.status}</p>}
        </div>
      )}
    </div>
  );
}
