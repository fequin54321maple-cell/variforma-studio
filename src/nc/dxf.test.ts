import { describe, expect, it } from "vitest";
import { dxfToMachine, parseDxf } from "./dxf";

const SAMPLE = `0
SECTION
2
ENTITIES
0
LINE
10
0
20
0
11
100
21
0
0
ARC
10
100
20
0
40
10
50
0
51
90
0
CIRCLE
10
40
20
20
40
5
0
LWPOLYLINE
90
3
70
0
10
0
20
10
10
20
20
10
10
20
20
30
0
POLYLINE
70
0
0
VERTEX
10
1
20
2
0
VERTEX
10
3
20
4
0
SEQEND
0
ENDSEC
0
EOF
`;

describe("parser DXF", () => {
  it("lee LINE, ARC, CIRCLE, LWPOLYLINE y POLYLINE", () => {
    const ents = parseDxf(SAMPLE);
    expect(ents.some((e) => e.kind === "line" && e.pts[1].x === 100)).toBe(true);
    expect(ents.some((e) => e.kind === "arc" && e.pts.length > 4)).toBe(true);
    expect(ents.some((e) => e.kind === "circle" && e.pts.length > 8)).toBe(true);
    expect(ents.some((e) => e.kind === "poly" && e.pts.length >= 3)).toBe(true);
    expect(ents.filter((e) => e.kind === "poly").length).toBeGreaterThanOrEqual(2);
  });

  it("convierte el bulge de LWPOLYLINE en un arco muestreado", () => {
    const text = `0
SECTION
2
ENTITIES
0
LWPOLYLINE
90
2
70
0
10
0
20
0
42
1
10
10
20
0
0
ENDSEC
0
EOF
`;
    const ents = parseDxf(text);
    expect(ents).toHaveLength(1);
    expect(ents[0].kind).toBe("poly");
    expect(ents[0].pts.length).toBeGreaterThan(4);
    expect(ents[0].pts[0].x).toBeCloseTo(0);
    expect(ents[0].pts[ents[0].pts.length - 1].x).toBeCloseTo(10);
  });

  it("mapea el eje Z del DXF y puede tratar X como radio", () => {
    const m = dxfToMachine({ x: 40, y: 15 }, { zAxis: "x", flipZ: false, flipX: false, xIsRadius: true });
    expect(m.z).toBe(40);
    expect(m.x).toBe(30);
    const flipped = dxfToMachine({ x: 40, y: 15 }, { zAxis: "y", flipZ: true, flipX: true, xIsRadius: false });
    expect(flipped.z).toBe(-15);
    expect(flipped.x).toBe(-40);
  });
});
