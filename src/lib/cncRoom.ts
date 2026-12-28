import { roomKit, type Room } from "./roomKit";
import { type Motions, REST, cutSoFar } from "./people/motion.js";

// The CNC room (WORKSHOP_MAP.md, phase 6): 3 m wide, 4.5 m deep, door in the front wall on the
// right. Seen from the door, leaning left, so the left wall stands and the right one is cut low.
// x: left wall 0 to right wall 3. y: back wall 0 to front wall 4.5. z: up. Metres.

function build(an: Motions = {}): Room {
  const aC = an.cnc ?? REST.cnc,
    X = aC.x + 0.02,
    Y = Math.max(-0.75, aC.y + 0.06),
    Z = 0.06 * aC.z;
  const k = roomKit({ s: 80, kx: -0.12, ky: 0.84, ys: 0.86, ox: 60, oy: 330 });
  const {
    P,
    pts,
    poly,
    begin,
    end,
    prism,
    box,
    cbox,
    rot,
    prismX,
    cylZ,
    cylY,
    cylX,
    tube,
    strip,
    tstrip,
    dots,
    shadow,
    rshadow,
  } = k;
  const RW = 3;
  const RD = 4.5;
  const WH = 2.4;
  const floor = pts([P(0, 0), P(RW, 0), P(RW, RD), P(0, RD)]);

  // ---------- Back wall: hopper windows, outlets, a cord hanging from the ceiling ----------
  box(-0.15, -0.15, RW + 0.3, 0.15, 0, WH, "wall");
  for (const [a, b] of [
    [0.88, 1.3],
    [1.62, 2.04],
  ]) {
    poly(
      [
        P(a - 0.04, 0, 1.76),
        P(b + 0.04, 0, 1.76),
        P(b + 0.04, 0, 2.24),
        P(a - 0.04, 0, 2.24),
      ],
      "s",
      "n",
    );
    poly([P(a, 0, 1.8), P(b, 0, 1.8), P(b, 0, 2.2), P(a, 0, 2.2)], "t", "win");
    prism(
      [
        [a, 0],
        [b, 0],
        [b, 0.14],
        [a, 0.14],
      ],
      2.16,
      0.025,
      "d",
    ); // sash tipped open
  }
  for (const ox of [0.55, 2.2]) box(ox, 0, 0.08, 0.015, 1.15, 0.08); // outlets
  box(0.2, 0, 2, 0.012, 1.7, 0.02); // cable run
  box(1.24, 0.03, 0.02, 0.02, 1.45, 0.85); // extension cord
  for (let i = 0; i < 3; i++)
    box(1.22, 0.02, 0.06, 0.04, 1.5 + i * 0.12, 0.06, "d");
  cylX(0.12, 2.3, 0.018, 0.5, 2.9, "d"); // the pipe across the room that the air hose hangs from
  box(-0.15, -0.15, 0.15, RD + 0.3, 0, WH, "wall"); // left wall, full height

  // ---------- Dust collector with the compressor on top, back right ----------
  shadow(2.3, 0.06, 0.62, 0.62);
  cbox(2.3, 0.06, 0.62, 0.62, 0.04, 1.5, 0.04);
  for (const cx of [2.36, 2.86]) cylZ(cx, 0.62, 0.035, 0, 0.05); // casters
  cbox(2.35, 0.665, 0.52, 0.02, 0.2, 0.95, 0.01); // door
  for (let i = 0; i < 6; i++)
    strip(2.42, 2.8, 0.688, 0.95 + i * 0.045, 0.014, "w2"); // vent slots
  box(2.78, 0.688, 0.03, 0.02, 0.6, 0.18); // handle
  box(2.42, 0.688, 0.16, 0.005, 0.45, 0.1, "w2"); // label
  cylZ(2.85, 0.6, 0.045, 1.54, 0.12); // red cap
  cbox(2.36, 0.12, 0.5, 0.42, 1.54, 0.08, 0.03); // top plate
  cylX(0.3, 1.74, 0.12, 2.38, 2.84); // compressor tank and its end caps
  cylX(0.3, 1.74, 0.125, 2.36, 2.39);
  cylX(0.3, 1.74, 0.125, 2.83, 2.86);
  cylY(2.5, 1.9, 0.045, 0.32, 0.36); // gauge
  box(2.66, 0.2, 0.16, 0.2, 1.86, 0.14); // motor and fins
  for (let i = 0; i < 4; i++)
    box(2.66, 0.205 + i * 0.05, 0.16, 0.012, 2, 0.015, "w2");
  tube(
    [
      [2.62, 0.32, 1.98],
      [2.62, 0.3, 2.2],
      [2.55, 0.22, 2.38],
    ],
    0.12,
    "n",
    1,
  ); // duct to the ceiling

  // ---------- PC corner: cabinet with the jug, two monitors, keyboard shelf ----------
  for (const [px, py] of [
    [2.3, 0.74],
    [2.72, 0.74],
    [2.3, 1.12],
    [2.72, 1.12],
  ])
    box(px, py, 0.05, 0.05, 0, 0.62);
  box(2.3, 0.74, 0.47, 0.02, 0.05, 0.57);
  for (const sz of [0.04, 0.3, 0.6]) box(2.3, 0.74, 0.47, 0.43, sz, 0.03);
  box(2.36, 0.8, 0.3, 0.3, 0.33, 0.12, "d");
  cylZ(2.42, 0.95, 0.075, 0.63, 0.21); // white jug
  cylZ(2.42, 0.95, 0.03, 0.84, 0.04);
  box(2.48, 0.91, 0.03, 0.05, 0.75, 0.08);
  const monitor = (
    cx: number,
    cy: number,
    a: number,
    w: number,
    h: number,
    z: number,
    mach: boolean,
    d = 0.05,
  ) => {
    prism(rot(cx, cy, w, d, a), z, h, "d");
    const nx = -Math.sin(a);
    const ny = Math.cos(a); // its front faces the room
    const fx = cx + nx * (d / 2 + 0.006);
    const fy = cy + ny * (d / 2 + 0.006);
    // On the glass: u along it (-1 to 1), v up it (0 to 1)
    const on = (
      u0: number,
      u1: number,
      v0: number,
      v1: number,
      t: "n" | "w2" | "d",
    ) => {
      const g = (u: number, v: number) =>
        P(
          fx + (Math.cos(a) * u * (w - 0.05)) / 2,
          fy + (Math.sin(a) * u * (w - 0.05)) / 2,
          z + 0.025 + v * (h - 0.05),
        );
      poly([g(u0, v0), g(u1, v0), g(u1, v1), g(u0, v1)], "s", t);
    };
    on(-1, 1, 0, 1, "w2");
    if (mach) {
      // Mach3: read-outs left, the toolpath right, rows of buttons under them
      on(-0.94, -0.2, 0.52, 0.92, "n");
      on(-0.14, 0.5, 0.52, 0.92, "n");
      on(0.56, 0.94, 0.52, 0.92, "d");
      for (let i = 0; i < 4; i++)
        on(
          -0.88,
          -0.3 - (i % 2) * 0.14,
          0.57 + i * 0.085,
          0.605 + i * 0.085,
          "d",
        );
      for (let i = 0; i < 3; i++)
        on(-0.08, 0.42 - i * 0.12, 0.6 + i * 0.1, 0.635 + i * 0.1, "d");
      for (let i = 0; i < 6; i++)
        for (let q = 0; q < 2; q++)
          on(
            -0.94 + i * 0.32,
            -0.7 + i * 0.32,
            0.12 + q * 0.18,
            0.25 + q * 0.18,
            (i + q) % 3 ? "n" : "d",
          );
      on(-1, 1, 0, 0.06, "d");
    } else {
      on(-0.92, 0.92, 0.1, 0.86, "n");
      on(-0.92, 0.92, 0.9, 0.97, "d");
      on(-0.3, 0.24, 0.3, 0.33, "d");
      on(-0.3, -0.26, 0.3, 0.66, "d");
      on(-0.3, 0.02, 0.63, 0.66, "d");
    }
    prism(
      rot(cx - nx * (d / 2 + 0.03), cy - ny * (d / 2 + 0.03), 0.14, 0.06, a),
      z + h * 0.3,
      0.14,
    ); // mount
  };
  box(2.86, 0.96, 0.14, 0.05, 1.24, 0.06); // arm from the right wall
  box(2.82, 0.92, 0.06, 0.1, 1.2, 0.12);
  monitor(2.56, 0.98, 0, 0.6, 0.38, 1.1, true); // wide monitor, facing the room
  box(2.96, 1.5, 0.04, 0.14, 1.12, 0.22); // wall bracket and arm
  box(2.86, 1.55, 0.12, 0.04, 1.2, 0.04);
  monitor(2.74, 1.58, 0.75, 0.5, 0.4, 1, false); // second monitor, swung out
  box(2.94, 1.42, 0.06, 0.06, 0.66, 0.16); // keyboard shelf, keyboard, mouse
  prism(rot(2.8, 1.46, 0.34, 0.24, 0.75), 0.8, 0.025);
  prism(rot(2.79, 1.45, 0.26, 0.1, 0.75), 0.825, 0.014, "d");
  cylZ(2.9, 1.37, 0.022, 0.825, 0.018, "d");

  // Whiteboard toward the door
  box(2.94, 2.12, 0.06, 1.62, 0.86, 1.16);
  box(2.93, 2.17, 0.07, 1.52, 0.91, 1.06, "w2");
  box(2.86, 2.25, 0.1, 1.2, 0.86, 0.035);
  for (const mx of [2.4, 2.6, 2.75]) cylY(2.9, 0.9, 0.012, mx, mx + 0.1);

  // ---------- The CNC router: stand and bed ----------
  begin("cnc", [1.44, 1.0, 1.85]);
  const M = "m" as const;
  const M2 = "m2" as const;
  shadow(0.82, 0.12, 1.32, 2.05);
  for (const [px, py] of [
    [0.92, 0.2],
    [1.92, 0.2],
    [0.92, 1.82],
    [1.92, 1.82],
  ])
    cbox(px, py, 0.07, 0.07, 0, 0.8, 0.015, M); // stand posts
  box(0.92, 0.2, 1.07, 1.69, 0.06, 0.04, M);
  box(0.99, 0.27, 0.93, 1.5, 0.1, 0.6, "d"); // electronics bay, behind black plastic
  for (let i = 0; i < 4; i++) {
    box(1.01 + i * 0.225, 1.77, 0.18, 0.02, 0.14, 0.52, "d"); // driver boards, fins and lights
    for (let q = 0; q < 5; q++)
      strip(
        1.03 + i * 0.225,
        1.17 + i * 0.225,
        1.792,
        0.2 + q * 0.055,
        0.012,
        "w2",
      );
    dots(1.05 + i * 0.225, 1.15 + i * 0.225, 3, 1.792, 0.58, 0.012, M);
  }
  box(0.92, 0.2, 1.07, 1.69, 0.74, 0.08, M); // top frame
  cbox(0.84, 0.13, 1.3, 1.88, 0.82, 0.1, 0.03, M); // bed frame
  for (const z of [0.845, 0.885]) strip(0.86, 2.12, 2.012, z, 0.009, M2); // slots of the aluminium profile
  for (const x of [0.86, 1.98]) {
    box(x, 2.01, 0.14, 0.012, 0.828, 0.084, M); // corner plates
    dots(x + 0.03, x + 0.11, 2, 2.022, 0.848, 0.01, "d");
    dots(x + 0.03, x + 0.11, 2, 2.022, 0.892, 0.01, "d");
  }
  box(0.92, 0.2, 1.14, 1.72, 0.92, 0.015, M); // T-slot plate
  for (const tx of [0.945, 2.025])
    tstrip(tx, tx + 0.012, 0.22, 1.9, 0.936, "d");
  box(0.97, 0.25, 1.04, 1.62, 0.935, 0.018); // the spoil board: screws, old cuts
  for (const tx of [1.3, 1.65]) tstrip(tx, tx + 0.007, 0.25, 1.87, 0.9535, 'w2');
  for (const tx of [1.02, 1.48, 1.95])
    for (const ty of [0.32, 0.85, 1.38, 1.8])
      cylZ(tx, ty, 0.012, 0.953, 0.002, "d");
  if (an.cnc?.load && an.cnc.job) {
    const [pw, pd] = an.cnc.job.plate;
    box(1.46 - pw / 2, 1.38 - pd / 2, pw, pd, 0.951, 0.02, "stock"); // the plate
    for (const q of cutSoFar(an.cnc.job, aC.cut)) {
      const p = (d: number[]) => [1.46 + d[0], 1.38 + d[1]],
        [ax, ay] = p(q.a),
        [bx, by] = p(q.b),
        l = Math.hypot(bx - ax, by - ay) || 1,
        nx = ((ay - by) / l) * 0.009,
        ny = ((bx - ax) / l) * 0.009,
        ex = ((bx - ax) / l) * 0.004,
        ey = ((by - ay) / l) * 0.004;
      poly(
        [
          P(ax + nx - ex, ay + ny - ey, 0.972),
          P(bx + nx + ex, by + ny + ey, 0.972),
          P(bx - nx + ex, by - ny + ey, 0.972),
          P(ax - nx - ex, ay - ny - ey, 0.972),
        ],
        "t",
        "cut",
      );
    }
    for (const sx of [-1, 1])
      for (const sy of [-1, 1]) {
        const [qx, qy] = [
          1.46 + sx * (pw / 2 + 0.005),
          1.38 + sy * (pd / 2 - 0.07),
        ];
        box(qx - 0.045, qy - 0.016, 0.09, 0.032, 0.971, 0.014, M); // clamps holding the plate
        cylZ(qx + sx * 0.012, qy, 0.013, 0.985, 0.016, "d");
      }
  }
  box(1, 1.98, 0.92, 0.17, 0.7, 0.05, M); // tool tray and tools
  for (const [tx, tw] of [
    [1.04, 0.2],
    [1.3, 0.08],
    [1.44, 0.22],
    [1.72, 0.12],
  ])
    box(tx, 2.01, tw, 0.09, 0.75, 0.025, "d");
  box(0.85, 0.13, 0.07, 1.88, 0.92, 0.05, M); // rail supports and round rails
  box(2.07, 0.13, 0.07, 1.88, 0.92, 0.05, M);
  cylY(0.885, 1.01, 0.025, 0.14, 2, M);
  cylY(2.105, 1.01, 0.025, 0.14, 2, M);
  box(2.14, 0.3, 0.06, 1.35, 0.94, 0.05, M); // drag chain
  for (let i = 0; i < 8; i++)
    box(2.14, 0.31 + i * 0.165, 0.06, 0.1, 0.99, 0.035, "d");
  box(1.42, 0.02, 0.18, 0.12, 0.84, 0.16, "d"); // Y motor at the back
  for (let i = 0; i < 4; i++)
    box(1.42, 0.025 + i * 0.03, 0.18, 0.012, 1, 0.012, M2);
  cylZ(2.06, 2, 0.05, 0.92, 0.04, M); // emergency stop
  cylZ(2.06, 2, 0.06, 0.96, 0.035, "d");
  for (const [a, b] of [
    [2.12, 0.5],
    [2.16, 0.34],
    [2.1, 0.2],
  ])
    tube(
      [
        [2.12, 1.9, 0.92],
        [a + 0.02, 1.98, 0.7],
        [a, 1.98, b],
        [1.95, 1.9, b - 0.08],
      ],
      0.011,
      "d",
    ); // cables down to the electronics
  end();

  // Coiled air hose over the machine, behind the gantry
  tube(
    Array.from({ length: 78 }, (_, i): [number, number, number] => {
      const r = 0.055 + 0.02 * Math.sin(i * 0.05);
      return [
        1.74 + r * Math.cos(i * 1.05),
        0.4 + r * Math.sin(i * 1.05),
        1.35 + i * 0.0122,
      ];
    }),
    0.009,
    "d",
    0,
    0.2,
  );

  // ---------- The CNC router: gantry, Z and spindle ----------
  begin("cnc");
  const plate: [number, number][] = [
    [0.72 + Y, 0.92],
    [1.36 + Y, 0.92],
    [1.22 + Y, 1.66],
    [0.86 + Y, 1.66],
  ];
  prismX(0.82, 0.88, plate, M); // sloped side plates
  prismX(2.07, 2.13, plate, M);
  box(0.76, 0.92 + Y, 0.06, 0.16, 1.18, 0.16, "d"); // X motors
  box(2.13, 0.92 + Y, 0.06, 0.16, 1.18, 0.16, "d");
  cbox(0.82, 0.88 + Y, 1.31, 0.22, 1.34, 0.26, 0.02, M); // the beam: black face between two rails, ball screw
  strip(0.89, 2.06, 1.101 + Y, 1.385, 0.17, "d");
  for (const z of [1.37, 1.575]) {
    cylX(1.12 + Y, z, 0.02, 0.84, 2.11, M);
    dots(0.9, 2.05, 9, 1.135 + Y, z, 0.006, "d");
  }
  cylX(1.125 + Y, 1.47, 0.014, 0.84, 2.11, M);
  for (const x of [0.86, 2.05])
    cbox(x, 1.09 + Y, 0.06, 0.06, 1.44, 0.06, 0.01, M); // screw bearings
  for (let i = 0; i < 8; i++)
    box(0.9 + i * 0.15, 0.92 + Y, 0.1, 0.12, 1.6, 0.04, "d"); // cable chain
  box(1.94, 0.95 + Y, 0.16, 0.14, 1.6, 0.14, M);
  cbox(1.27 + X, 1.1 + Y, 0.34, 0.1, 1.12, 0.56, 0.015, M); // Z carriage, rails and screw
  strip(1.31 + X, 1.57 + X, 1.201 + Y, 1.15, 0.5, "d");
  for (const x of [1.34, 1.54]) cylZ(x + X, 1.215 + Y, 0.014, 1.13, 0.54, M);
  cylZ(1.44 + X, 1.215 + Y, 0.009, 1.13, 0.54, M);
  dots(1.295 + X, 1.585 + X, 2, 1.202 + Y, 1.15, 0.009, "d");
  dots(1.295 + X, 1.585 + X, 2, 1.202 + Y, 1.65, 0.009, "d");
  box(1.29 + X, 1.08 + Y, 0.3, 0.16, 1.68, 0.025, M); // top plate, Z motor and its plug
  box(1.375 + X, 1.1 + Y, 0.13, 0.13, 1.705, 0.13, "d");
  box(1.375 + X, 1.1 + Y, 0.13, 0.13, 1.735, 0.012, M);
  cylZ(1.44 + X, 1.165 + Y, 0.018, 1.835, 0.02, M);
  for (const [dx, h] of [
    [0, 0.16],
    [0.05, 0.22],
  ])
    tube(
      [
        [1.46 + X + dx, 1.12 + Y, 1.82],
        [1.56 + X + dx, 1.06 + Y, 1.86 + h],
        [1.7 + X + dx, 1 + Y, 1.8 + h * 0.6],
        [1.74 + X + dx, 0.98 + Y, 1.65],
      ],
      0.012,
      "d",
    ); // its cables, looping back to the chain
  cylZ(1.44 + X, 1.32 + Y, 0.003, 0.94 + Z, 0.02, "d"); // bit, brush, dust shoe, collet
  cylZ(1.44 + X, 1.32 + Y, 0.012, 0.95 + Z, 0.06, "d");
  cylZ(1.44 + X, 1.32 + Y, 0.115, 0.975 + Z, 0.03, "d");
  cylZ(1.44 + X, 1.32 + Y, 0.13, 1.005 + Z, 0.035);
  cylZ(1.44 + X, 1.32 + Y, 0.035, 1.04 + Z, 0.05, "d");
  box(1.35 + X, 1.2 + Y, 0.18, 0.12, 1.2 + Z, 0.07, M); // spindle clamp
  cylZ(1.44 + X, 1.32 + Y, 0.075, 1.09 + Z, 0.4); // spindle: steel, two dark bands, a cap with its plug
  for (const zr of [1.115, 1.42])
    cylZ(1.44 + X, 1.32 + Y, 0.077, zr + Z, 0.018, "d");
  for (const zr of [1.2, 1.255])
    cylZ(1.44 + X, 1.32 + Y, 0.083, zr + Z, 0.014);
  cylZ(1.44 + X, 1.32 + Y, 0.062, 1.49 + Z, 0.03, "d");
  cylZ(1.44 + X, 1.32 + Y, 0.024, 1.52 + Z, 0.045, M);
  tube(
    [
      [1.44 + X, 1.32 + Y, 1.56 + Z],
      [1.42 + X, 1.3 + Y, 1.74 + Z],
      [1.33 + X, 1.16 + Y, 1.8],
      [1.3 + X, 1.02 + Y, 1.66],
    ],
    0.013,
    "d",
  );
  box(1.53 + X, 1.3 + Y, 0.1, 0.06, 1.02, 0.05, M); // dust port
  end();

  // Dust hoses to the collector
  tube(
    [
      [1.6 + X, 1.33 + Y, 1.05 + Z],
      [1.74 + X * 0.85, 1.3 + Y * 0.9, 1.2],
      [1.95 + X * 0.5, 1.12 + Y * 0.6, 1.62],
      [2.2 + X * 0.2, 0.85 + Y * 0.25, 1.78],
      [2.4, 0.62, 1.6],
      [2.5, 0.5, 1.42],
    ],
    0.062,
    "n",
    1,
    0.045,
  );
  tube(
    [
      [2.3, 0.66, 0.55],
      [2.2, 0.8, 0.6],
      [2.08, 0.92, 0.66],
    ],
    0.055,
    "n",
    1,
    0.045,
  );

  // ---------- Left wall: corkboard, then the parts organizer (End mills) by the door wall ----------
  box(0, 2, 0.035, 1.35, 1, 0.6);
  box(0.03, 2.04, 0.008, 1.27, 1.03, 0.53, "w2"); // cork
  box(-0.005, 1.98, 0.05, 1.39, 1.58, 0.025);
  for (const [py, pz, ph] of [
    [2.08, 1.24, 0.3],
    [2.42, 1.3, 0.25],
    [2.72, 1.1, 0.36],
    [3.02, 1.2, 0.28],
  ]) {
    box(0.04, py, 0.012, 0.24, pz, ph);
    box(0.052, py + 0.1, 0.012, 0.025, pz + ph - 0.04, 0.025, "d"); // pin
  }
  box(0.035, 2.95, 0.015, 0.2, 1.05, 0.16);

  begin("endmills", [0.2, 3.78, 1.85]);
  cbox(0.02, 3.45, 0.36, 0.66, 1.07, 0.62, 0.02);
  for (let r = 0; r < 6; r++) {
    for (let c = 0; c < 3; c++) {
      strip(
        0.045 + c * 0.105,
        0.14 + c * 0.105,
        4.111,
        1.095 + r * 0.095,
        0.08,
        "d",
      ); // drawers with their labels
      strip(
        0.06 + c * 0.105,
        0.125 + c * 0.105,
        4.112,
        1.135 + r * 0.095,
        0.022,
      );
    }
  }
  box(0.03, 3.47, 0.38, 0.5, 1.69, 0.05); // tray with tape and bits
  box(0.08, 3.52, 0.16, 0.18, 1.74, 0.07);
  cylZ(0.16, 3.61, 0.07, 1.74, 0.07, "d");
  cylZ(0.28, 3.85, 0.05, 1.74, 0.08);
  box(0.24, 3.62, 0.1, 0.06, 1.74, 0.05);
  box(0.1, 4.12, 0.03, 0.03, 0.83, 0.36); // brush and spanner hanging off it
  box(0.07, 4.1, 0.09, 0.07, 0.71, 0.16);
  box(0.3, 4.12, 0.04, 0.04, 0.87, 0.3);
  end();

  rshadow(0.5, 4.05, 0.22); // black bin
  cylZ(0.5, 4.05, 0.22, 0, 0.56);
  cylZ(0.5, 4.05, 0.235, 0.56, 0.04);
  cylZ(0.48, 4.03, 0.17, 0.6, 0.06, "d");

  // ---------- The stool: round base, post, chrome foot ring, seat with a low back ----------
  rshadow(1.15, 3.05, 0.24);
  cylZ(1.15, 3.05, 0.24, 0, 0.02);
  cylZ(1.15, 3.05, 0.16, 0.02, 0.025);
  cylZ(1.15, 3.05, 0.03, 0.045, 0.6);
  for (let i = 0; i < 48; i++) {
    const t = (2 * Math.PI * i) / 48;
    cylZ(1.15 + 0.2 * Math.cos(t), 3.05 + 0.2 * Math.sin(t), 0.014, 0.3, 0.014);
  }
  for (const t of [0.6, 2.2, 4])
    cylZ(1.15 + 0.1 * Math.cos(t), 3.05 + 0.1 * Math.sin(t), 0.01, 0.3, 0.015);
  cylZ(1.15, 3.05, 0.07, 0.6, 0.05);
  cylZ(1.15, 3.05, 0.21, 0.64, 0.07);
  for (let i = 0; i < 26; i++) {
    const t = Math.PI * (1.05 + (0.9 * i) / 25);
    cylZ(1.15 + 0.2 * Math.cos(t), 3.05 + 0.2 * Math.sin(t), 0.035, 0.68, 0.12);
  }

  // ---------- Low walls: front (the door is the gap) and right ----------
  box(-0.15, RD, 1.75, 0.15, 0, 0.22, "wall");
  box(2.45, RD, RW - 2.3, 0.15, 0, 0.22, "wall");
  box(RW, -0.15, 0.15, RD + 0.3, 0, 0.22, "wall");

  const [ex, ey] = P(2, RD + 0.45);
  return k.done({
    name: "CNC room",
    viewBox: "0 80 430 680",
    miniViewBox: "0 170 400 420",
    floor,
    entry: [ex, ey + 14],
    entryLabel: "Door",
    machines: [{ spot: "cnc", machine: "CNC" }],
    links: [{ spot: "endmills", label: "End mills →", to: "/stock/end-mills" }],
  });
}

export const CNC_ROOM: Room = { ...build(), build };
