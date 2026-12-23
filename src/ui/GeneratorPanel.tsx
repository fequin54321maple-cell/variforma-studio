import type { GenParams, GenSummary } from "../nc/generate";
import type { ProfilePt } from "../nc/profile";

interface Props {
  open: boolean;
  trace: boolean;
  profile: ProfilePt[];
  params: GenParams;
  summary: GenSummary | null;
  status: string;
  onTrace: () => void;
  onDemo: () => void;
  onDeleteLast: () => void;
  onClear: () => void;
  onPoint: (index: number, patch: Partial<ProfilePt>) => void;
  onParams: (patch: Partial<GenParams>) => void;
  onLip: (patch: Partial<GenParams["lip"]>) => void;
  onGenerate: () => void;
  onDownload: () => void;
}

function num(value: number, onChange: (n: number) => void, testid?: string) {
  return (
    <input
      data-testid={testid}
      type="number"
      step="0.1"
      value={Number.isFinite(value) ? value : 0}
      onChange={(e) => onChange(Number(e.target.value) || 0)}
    />
  );
}

export function GeneratorPanel(props: Props) {
  if (!props.open) return null;
  const p = props.params;
  return (
    <div className="gen-panel" data-testid="gen-panel">
      <p className="muted">Generador local. No se sube el plano ni el programa. Revise en el simulador y haga una prueba en vacío antes de una pieza real.</p>
      <div className="row wrap">
        <button type="button" className={"btn" + (props.trace ? " on" : "")} data-testid="btn-trace" onClick={props.onTrace}>
          Trazar perfil en el plano
        </button>
        <button type="button" className="btn" data-testid="btn-demo-profile" onClick={props.onDemo}>
          Cargar perfil demo genérico
        </button>
        <button type="button" className="btn" data-testid="btn-profile-undo" onClick={props.onDeleteLast} disabled={!props.profile.length}>
          Borrar último
        </button>
        <button type="button" className="btn" onClick={props.onClear} disabled={!props.profile.length}>
          Borrar perfil
        </button>
      </div>

      <div className="profile-table" data-testid="profile-table">
        {props.profile.map((pt, i) => (
          <div className="tool-row" key={i}>
            <strong>P{i + 1}</strong>
            <label>Z {num(pt.z, (z) => props.onPoint(i, { z }))}</label>
            <label>X {num(pt.x, (x) => props.onPoint(i, { x }))}</label>
          </div>
        ))}
        {!props.profile.length && <p className="muted">Toque el plano o cargue el perfil demo.</p>}
      </div>

      <div className="row wrap">
        <label>O {num(p.oMain, (oMain) => props.onParams({ oMain }), "gen-o-main")}</label>
        <label>Sub O {num(p.oSub, (oSub) => props.onParams({ oSub }), "gen-o-sub")}</label>
        <label>
          Nombre
          <input data-testid="gen-name" value={p.name} onChange={(e) => props.onParams({ name: e.target.value })} />
        </label>
        <label>S {num(p.spindleS, (spindleS) => props.onParams({ spindleS }), "gen-s")}</label>
      </div>
      <div className="row wrap">
        <label className="chk"><input type="checkbox" checked={p.subP0004} onChange={(e) => props.onParams({ subP0004: e.target.checked })} /> /M98 P0004</label>
        <label className="chk"><input type="checkbox" checked={p.subP0000} onChange={(e) => props.onParams({ subP0000: e.target.checked })} /> /M98 P0000</label>
        <label className="chk"><input type="checkbox" checked={p.subExtra} onChange={(e) => props.onParams({ subExtra: e.target.checked })} /> /M98 P extra</label>
        <label>P {num(p.subExtraP, (subExtraP) => props.onParams({ subExtraP }))}</label>
        <label className="chk"><input type="checkbox" checked={p.subP0010} onChange={(e) => props.onParams({ subP0010: e.target.checked })} /> M98 P0010</label>
        <label className="chk"><input type="checkbox" checked={p.useM34} onChange={(e) => props.onParams({ useM34: e.target.checked })} /> /M34</label>
        <label className="chk"><input type="checkbox" checked={p.useM36} onChange={(e) => props.onParams({ useM36: e.target.checked })} /> /M36</label>
      </div>

      <div className="row wrap">
        <label>G50 T0101 X {num(p.g50T0101X, (g50T0101X) => props.onParams({ g50T0101X }))}</label>
        <label>Z {num(p.g50T0101Z, (g50T0101Z) => props.onParams({ g50T0101Z }))}</label>
        <label>G50 T0205 X {num(p.g50T0205X, (g50T0205X) => props.onParams({ g50T0205X }))}</label>
        <label>Z {num(p.g50T0205Z, (g50T0205Z) => props.onParams({ g50T0205Z }))}</label>
        <label>R T0101 {num(p.noseT0101, (noseT0101) => props.onParams({ noseT0101 }), "gen-r-t0101")}</label>
        <label>R T0205 {num(p.noseT0205, (noseT0205) => props.onParams({ noseT0205 }), "gen-r-t0205")}</label>
      </div>

      <div className="row wrap">
        <strong>Pasada 1</strong>
        <label>Sobremedida radial {num(p.pass1Allow, (pass1Allow) => props.onParams({ pass1Allow }))}</label>
        <label>G02 R {num(p.pass1R, (pass1R) => props.onParams({ pass1R }))}</label>
        <label>F {num(p.pass1F1, (pass1F1) => props.onParams({ pass1F1 }))}</label>
        <label>F {num(p.pass1F2, (pass1F2) => props.onParams({ pass1F2 }))}</label>
      </div>
      <div className="row wrap">
        <strong>Pasada 2</strong>
        <label>Sobremedida {num(p.pass2Allow, (pass2Allow) => props.onParams({ pass2Allow }))}</label>
        <label>G02 R {num(p.pass2G02, (pass2G02) => props.onParams({ pass2G02 }))}</label>
        <label>G03 R {num(p.pass2G03, (pass2G03) => props.onParams({ pass2G03 }))}</label>
        {p.pass2F.map((f, i) => (
          <label key={i}>F {num(f, (v) => {
            const pass2F = [...p.pass2F] as GenParams["pass2F"];
            pass2F[i] = v;
            props.onParams({ pass2F });
          })}</label>
        ))}
      </div>
      <div className="row wrap">
        <label className="chk"><input data-testid="gen-pass3" type="checkbox" checked={p.pass3On} onChange={(e) => props.onParams({ pass3On: e.target.checked })} /> Pasada 3 labio T0205</label>
        <label>G03 R {num(p.pass3R, (pass3R) => props.onParams({ pass3R }))}</label>
        <label>F {num(p.pass3F1, (pass3F1) => props.onParams({ pass3F1 }))}</label>
        <label>F {num(p.pass3F2, (pass3F2) => props.onParams({ pass3F2 }))}</label>
      </div>
      <div className="row wrap">
        <label className="chk"><input data-testid="gen-lip-manual" type="checkbox" checked={p.lipManual} onChange={(e) => props.onParams({ lipManual: e.target.checked })} /> Labio manual</label>
        <label>Z inicio {num(p.lip.zStart, (zStart) => props.onLip({ zStart }))}</label>
        <label>Z fin {num(p.lip.zEnd, (zEnd) => props.onLip({ zEnd }))}</label>
        <label>Ø labio {num(p.lip.dia, (dia) => props.onLip({ dia }))}</label>
        <label>R arco {num(p.lip.arcR, (arcR) => props.onLip({ arcR }))}</label>
      </div>
      <div className="row wrap">
        <label className="chk"><input data-testid="gen-pass4" type="checkbox" checked={p.pass4On} onChange={(e) => props.onParams({ pass4On: e.target.checked })} /> Pasada 4 T0101</label>
        <label>Sobremedida {num(p.pass4Allow, (pass4Allow) => props.onParams({ pass4Allow }))}</label>
        <label>G02 R {num(p.pass4G02, (pass4G02) => props.onParams({ pass4G02 }))}</label>
        <label>G03 R {num(p.pass4G03, (pass4G03) => props.onParams({ pass4G03 }))}</label>
        <label>F {num(p.pass4F1, (pass4F1) => props.onParams({ pass4F1 }))}</label>
        <label>F {num(p.pass4F2, (pass4F2) => props.onParams({ pass4F2 }))}</label>
      </div>

      <div className="row wrap">
        <button type="button" className="btn primary" data-testid="btn-generate" onClick={props.onGenerate}>
          Generar y cargar en simulador
        </button>
        <button type="button" className="btn" data-testid="btn-download-gen" onClick={props.onDownload}>
          Descargar .NCD
        </button>
      </div>
      {props.summary && (
        <p className="muted" data-testid="gen-summary" data-errors={String(props.summary.errors)} data-arcs={props.summary.arcsOk ? "1" : "0"} data-clearance={props.summary.minClearance.toFixed(3)}>
          {props.summary.errors} errores de sintaxis · arcos {props.summary.arcsOk ? "válidos" : "revisar"} · holgura mínima {props.summary.minClearance.toFixed(3)} mm
        </p>
      )}
      {props.status && <p className="muted" data-testid="gen-status">{props.status}</p>}
    </div>
  );
}
