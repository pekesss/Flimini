import { useMemo } from "react";
import { hasColorEdits, PhotoEditParams } from "../types";
import { computeWhiteBalanceGains, evalColorPipelineLutFloat } from "../utils/colorPipeline";

interface ColorGradeFilterProps {
  id: string;
  edit: PhotoEditParams;
}

export default function ColorGradeFilter({ id, edit }: ColorGradeFilterProps) {
  const active = hasColorEdits(edit);

  const { tableR, tableG, tableB } = useMemo(() => {
    if (!active) return { tableR: "", tableG: "", tableB: "" };
    const { lutR, lutG, lutB } = evalColorPipelineLutFloat(edit, 64);
    const rVals: string[] = [];
    const gVals: string[] = [];
    const bVals: string[] = [];
    for (let i = 0; i <= 64; i++) {
      rVals.push(lutR[i].toFixed(4));
      gVals.push(lutG[i].toFixed(4));
      bVals.push(lutB[i].toFixed(4));
    }
    return {
      tableR: rVals.join(" "),
      tableG: gVals.join(" "),
      tableB: bVals.join(" "),
    };
  }, [
    active,
    edit.negEnabled,
    edit.negBaseRgb,
    edit.negDLow,
    edit.negDHigh,
    edit.negGamma,
    edit.negBlack,
    edit.negRoll,
    edit.invert,
    edit.exposure,
    edit.highlights,
    edit.shadows,
    edit.contrast,
    edit.curveRgb,
    edit.curveR,
    edit.curveG,
    edit.curveB,
  ]);

  const wbMatrix = useMemo(() => {
    if (!active) return "";
    const [rGain, gGain, bGain] = computeWhiteBalanceGains(edit.temperature, edit.tint);
    return `${rGain.toFixed(4)} 0 0 0 0  0 ${gGain.toFixed(4)} 0 0 0  0 0 ${bGain.toFixed(4)} 0 0  0 0 0 1 0`;
  }, [active, edit.temperature, edit.tint]);

  const satValue = useMemo(() => {
    if (edit.negEnabled && edit.negMode === "bw") return "0";
    return Math.max(0, Math.min(2, 1 + (edit.vibrance / 100) * 0.65)).toFixed(4);
  }, [edit.negEnabled, edit.negMode, edit.vibrance]);

  if (!active) return null;

  return (
    <svg className="pointer-events-none absolute h-0 w-0" aria-hidden="true">
      <defs>
        <filter id={id} colorInterpolationFilters="sRGB">
          <feComponentTransfer result="tone">
            <feFuncR type="table" tableValues={tableR} />
            <feFuncG type="table" tableValues={tableG} />
            <feFuncB type="table" tableValues={tableB} />
          </feComponentTransfer>
          <feColorMatrix in="tone" type="matrix" values={wbMatrix} result="wb" />
          <feColorMatrix in="wb" type="saturate" values={satValue} />
        </filter>
      </defs>
    </svg>
  );
}
