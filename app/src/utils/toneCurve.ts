export type CurvePoint = [number, number];

export const DEFAULT_CURVE: CurvePoint[] = [
  [0, 0],
  [1, 1],
];

export function cloneCurve(pts?: CurvePoint[] | null): CurvePoint[] {
  if (!Array.isArray(pts) || pts.length < 2) {
    return [
      [0, 0],
      [1, 1],
    ];
  }
  return pts.map((p) => [
    Math.max(0, Math.min(1, Number(p[0]) || 0)),
    Math.max(0, Math.min(1, Number(p[1]) || 0)),
  ]);
}

export function normalizeCurvePoints(pts: CurvePoint[]): CurvePoint[] {
  const cleaned = pts
    .map((p): CurvePoint => [Math.max(0, Math.min(1, p[0])), Math.max(0, Math.min(1, p[1]))])
    .sort((a, b) => a[0] - b[0]);

  const deduped: CurvePoint[] = [];
  for (const p of cleaned) {
    const last = deduped[deduped.length - 1];
    if (last && Math.abs(p[0] - last[0]) < 1e-4) {
      last[1] = p[1];
    } else {
      deduped.push([p[0], p[1]]);
    }
  }
  if (deduped.length < 2) {
    return [
      [0, 0],
      [1, 1],
    ];
  }
  return deduped;
}

export function isCurveModified(pts?: CurvePoint[] | null): boolean {
  if (!pts || pts.length < 2) return false;
  if (pts.length === 2) {
    return (
      Math.abs(pts[0][0] - 0) > 0.002 ||
      Math.abs(pts[0][1] - 0) > 0.002 ||
      Math.abs(pts[1][0] - 1) > 0.002 ||
      Math.abs(pts[1][1] - 1) > 0.002
    );
  }
  return true;
}

/** 1:1 mirror of core/src/export.rs::eval_monotone_curve (Fritsch–Carlson monotone cubic spline) */
export function evalMonotoneCurve(xIn: number, rawPts: CurvePoint[]): number {
  const pts = normalizeCurvePoints(rawPts);
  const n = pts.length;
  const x = Math.max(0, Math.min(1, xIn));
  if (x <= pts[0][0]) return pts[0][1];
  if (x >= pts[n - 1][0]) return pts[n - 1][1];
  if (n === 2) {
    const dx = Math.max(1e-6, pts[1][0] - pts[0][0]);
    const t = (x - pts[0][0]) / dx;
    return Math.max(0, Math.min(1, pts[0][1] + t * (pts[1][1] - pts[0][1])));
  }

  const dxs = new Array<number>(n - 1);
  const slopes = new Array<number>(n - 1);
  for (let i = 0; i < n - 1; i++) {
    const dx = Math.max(1e-6, pts[i + 1][0] - pts[i][0]);
    dxs[i] = dx;
    slopes[i] = (pts[i + 1][1] - pts[i][1]) / dx;
  }

  const m = new Array<number>(n);
  m[0] = slopes[0];
  m[n - 1] = slopes[n - 2];
  for (let i = 1; i < n - 1; i++) {
    if (slopes[i - 1] * slopes[i] <= 0) {
      m[i] = 0;
    } else {
      m[i] = (slopes[i - 1] + slopes[i]) * 0.5;
    }
  }

  for (let i = 0; i < n - 1; i++) {
    if (Math.abs(slopes[i]) < 1e-8) {
      m[i] = 0;
      m[i + 1] = 0;
    } else {
      const a = m[i] / slopes[i];
      const b = m[i + 1] / slopes[i];
      const sumSq = a * a + b * b;
      if (sumSq > 9) {
        const tau = 3 / Math.sqrt(sumSq);
        m[i] = tau * a * slopes[i];
        m[i + 1] = tau * b * slopes[i];
      }
    }
  }

  let seg = 0;
  for (let i = 0; i < n - 1; i++) {
    if (x >= pts[i][0] && x <= pts[i + 1][0]) {
      seg = i;
      break;
    }
  }
  const h = dxs[seg];
  const t = (x - pts[seg][0]) / h;
  const t2 = t * t;
  const t3 = t2 * t;
  const h00 = 2 * t3 - 3 * t2 + 1;
  const h10 = t3 - 2 * t2 + t;
  const h01 = -2 * t3 + 3 * t2;
  const h11 = t3 - t2;

  return Math.max(
    0,
    Math.min(1, h00 * pts[seg][1] + h10 * h * m[seg] + h01 * pts[seg + 1][1] + h11 * h * m[seg + 1])
  );
}

export const TONE_CURVE_PRESETS: { key: string; label: string; points: CurvePoint[] }[] = [
  {
    key: "linear",
    label: "线性",
    points: [
      [0, 0],
      [1, 1],
    ],
  },
  {
    key: "soft-s",
    label: "柔和 S",
    points: [
      [0, 0],
      [0.25, 0.2],
      [0.75, 0.8],
      [1, 1],
    ],
  },
  {
    key: "high-contrast",
    label: "高反差",
    points: [
      [0, 0],
      [0.22, 0.12],
      [0.78, 0.88],
      [1, 1],
    ],
  },
  {
    key: "lifted-black",
    label: "翘黑场",
    points: [
      [0, 0.08],
      [0.28, 0.24],
      [0.75, 0.78],
      [1, 0.96],
    ],
  },
];
