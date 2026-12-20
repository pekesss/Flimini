import { PhotoEditParams } from "../types";
import { evalMonotoneCurve, isCurveModified } from "./toneCurve";

/** 1:1 mirror of core/src/negative.rs::srgb_to_linear */
function srgbToLinear(v: number): number {
  const x = Math.max(0, Math.min(1, v));
  return x <= 0.04045 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4);
}

/** 1:1 mirror of core/src/negative.rs::eval_negative_channel */
function evalNegativeChannel(
  rawSrgb: number,
  baseSrgb: number,
  dLow: number,
  dHigh: number,
  gamma: number,
  blackOffset: number,
  highlightRoll: number
): number {
  const lin = Math.max(srgbToLinear(rawSrgb), 1e-5);
  const baseLin = Math.max(srgbToLinear(baseSrgb), 1e-4);
  const transmittance = Math.max(1e-4, Math.min(2.0, lin / baseLin));
  const density = -Math.log10(transmittance);

  const span = Math.max(dHigh - dLow, 0.08);
  const low = dLow + blackOffset;
  let u = Math.max(0, Math.min(1, (density - low) / span));

  const g = Math.max(0.55, Math.min(1.8, gamma));
  u = Math.pow(u, g);

  const roll = Math.max(0, Math.min(1, highlightRoll / 100));
  if (roll > 0.01 && u > 0.72) {
    const t = (u - 0.72) / 0.28;
    const shoulder = 1 - Math.pow(1 - t, 1 + roll * 1.45);
    u = 0.72 + 0.28 * shoulder;
  }

  return Math.max(0, Math.min(1, u));
}

function evalToneCurve(
  x: number,
  exposure: number,
  highlights: number,
  shadows: number,
  contrast: number
): number {
  let v = x * Math.pow(2, Math.max(-2, Math.min(2, exposure)));
  v = Math.max(0, Math.min(1, v));
  if (Math.abs(shadows) > 0.01) {
    v += (shadows / 100) * 1.9 * v * Math.pow(1 - v, 2.4);
  }
  if (Math.abs(highlights) > 0.01) {
    v += (highlights / 100) * 1.9 * (1 - v) * Math.pow(v, 2.4);
  }
  v = Math.max(0, Math.min(1, v));
  if (Math.abs(contrast) > 0.01) {
    const c = 1 + (contrast / 100) * 0.65;
    v = Math.max(0, Math.min(1, (v - 0.5) * c + 0.5));
  }
  return v;
}

/**
 * Generates a 256×1 RGBA8 1D LUT texture matching core/src/export.rs::apply_color_grade 1:1.
 * Includes optical-density negative inversion, basic tone curve, and 4-channel monotone cubic spline.
 */
export function evalColorPipelineLut(edit: PhotoEditParams): Uint8Array {
  const lut = new Uint8Array(256 * 4);
  const hasCurve =
    isCurveModified(edit.curveRgb) ||
    isCurveModified(edit.curveR) ||
    isCurveModified(edit.curveG) ||
    isCurveModified(edit.curveB);

  for (let i = 0; i < 256; i++) {
    const raw = i / 255;
    const baseR = edit.negEnabled
      ? evalNegativeChannel(
          raw,
          edit.negBaseRgb[0],
          edit.negDLow[0],
          edit.negDHigh[0],
          edit.negGamma,
          edit.negBlack,
          edit.negRoll
        )
      : edit.invert
      ? 1 - raw
      : raw;
    const baseG = edit.negEnabled
      ? evalNegativeChannel(
          raw,
          edit.negBaseRgb[1],
          edit.negDLow[1],
          edit.negDHigh[1],
          edit.negGamma,
          edit.negBlack,
          edit.negRoll
        )
      : edit.invert
      ? 1 - raw
      : raw;
    const baseB = edit.negEnabled
      ? evalNegativeChannel(
          raw,
          edit.negBaseRgb[2],
          edit.negDLow[2],
          edit.negDHigh[2],
          edit.negGamma,
          edit.negBlack,
          edit.negRoll
        )
      : edit.invert
      ? 1 - raw
      : raw;

    let tr = evalToneCurve(baseR, edit.exposure, edit.highlights, edit.shadows, edit.contrast);
    let tg = evalToneCurve(baseG, edit.exposure, edit.highlights, edit.shadows, edit.contrast);
    let tb = evalToneCurve(baseB, edit.exposure, edit.highlights, edit.shadows, edit.contrast);

    if (hasCurve) {
      tr = evalMonotoneCurve(tr, edit.curveRgb);
      tg = evalMonotoneCurve(tg, edit.curveRgb);
      tb = evalMonotoneCurve(tb, edit.curveRgb);
      tr = evalMonotoneCurve(tr, edit.curveR);
      tg = evalMonotoneCurve(tg, edit.curveG);
      tb = evalMonotoneCurve(tb, edit.curveB);
    }

    const offset = i * 4;
    lut[offset] = Math.max(0, Math.min(255, Math.round(tr * 255)));
    lut[offset + 1] = Math.max(0, Math.min(255, Math.round(tg * 255)));
    lut[offset + 2] = Math.max(0, Math.min(255, Math.round(tb * 255)));
    lut[offset + 3] = 255;
  }

  return lut;
}

const VERT_SRC = `
attribute vec2 a_pos;
attribute vec2 a_uv;
varying vec2 v_uv;
void main() {
  v_uv = a_uv;
  gl_Position = vec4(a_pos, 0.0, 1.0);
}
`;

const FRAG_SRC = `
precision mediump float;
uniform sampler2D u_image;
uniform sampler2D u_lut;
uniform vec3 u_wbGain;
uniform float u_vib;
uniform float u_isBw;
varying vec2 v_uv;

void main() {
  vec4 src = texture2D(u_image, v_uv);
  float r = texture2D(u_lut, vec2((src.r * 255.0 + 0.5) / 256.0, 0.5)).r;
  float g = texture2D(u_lut, vec2((src.g * 255.0 + 0.5) / 256.0, 0.5)).g;
  float b = texture2D(u_lut, vec2((src.b * 255.0 + 0.5) / 256.0, 0.5)).b;

  r = clamp(r * u_wbGain.r, 0.0, 1.0);
  g = clamp(g * u_wbGain.g, 0.0, 1.0);
  b = clamp(b * u_wbGain.b, 0.0, 1.0);

  float lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  if (u_isBw > 0.5) {
    r = lum;
    g = lum;
    b = lum;
  } else if (u_vib > 0.005) {
    float maxC = max(r, max(g, b));
    float minC = min(r, min(g, b));
    float satCur = (maxC - minC) / max(maxC, 0.001);
    float rg = clamp((r - g) * 4.0, 0.0, 1.0);
    float gb = clamp((g - b) * 4.0, 0.0, 1.0);
    float skin = rg * gb * (1.0 - clamp(abs((r - g) - (g - b) * 1.4) * 3.0, 0.0, 1.0));
    float skinProtect = 1.0 - 0.55 * skin;
    float effSat = 1.0 + u_vib * 0.95 * (1.0 - satCur * 0.78) * skinProtect;
    r = clamp(lum + (r - lum) * effSat, 0.0, 1.0);
    g = clamp(lum + (g - lum) * effSat, 0.0, 1.0);
    b = clamp(lum + (b - lum) * effSat, 0.0, 1.0);
  } else if (u_vib < -0.005) {
    float effSat = clamp(1.0 + u_vib * 0.85, 0.0, 1.0);
    r = clamp(lum + (r - lum) * effSat, 0.0, 1.0);
    g = clamp(lum + (g - lum) * effSat, 0.0, 1.0);
    b = clamp(lum + (b - lum) * effSat, 0.0, 1.0);
  }

  gl_FragColor = vec4(r, g, b, src.a);
}
`;

function compileShader(gl: WebGLRenderingContext, type: number, source: string): WebGLShader | null {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

export class WebGLColorRenderer {
  private gl: WebGLRenderingContext;
  private program: WebGLProgram;
  private imgTex: WebGLTexture;
  private lutTex: WebGLTexture;
  private uWbGain: WebGLUniformLocation | null;
  private uVib: WebGLUniformLocation | null;
  private uIsBw: WebGLUniformLocation | null;
  private uploadedSrc = "";
  readonly canvas: HTMLCanvasElement;
  readonly isWebGL2: boolean;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const gl2 = canvas.getContext("webgl2", {
      alpha: false,
      antialias: false,
      preserveDrawingBuffer: false,
    });
    const gl =
      gl2 ||
      canvas.getContext("webgl", {
        alpha: false,
        antialias: false,
        preserveDrawingBuffer: false,
      });
    if (!gl) {
      throw new Error("WebGL unavailable");
    }
    this.isWebGL2 = Boolean(gl2);
    this.gl = gl;

    const vs = compileShader(gl, gl.VERTEX_SHADER, VERT_SRC);
    const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAG_SRC);
    if (!vs || !fs) {
      throw new Error("Shader compile failed");
    }
    const prog = gl.createProgram();
    if (!prog) throw new Error("Program create failed");
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      throw new Error("Program link failed");
    }
    gl.useProgram(prog);
    this.program = prog;

    // Full-screen quad
    const quad = new Float32Array([
      -1, -1, 0, 1,
       1, -1, 1, 1,
      -1,  1, 0, 0,
       1,  1, 1, 0,
    ]);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, quad, gl.STATIC_DRAW);

    const posLoc = gl.getAttribLocation(prog, "a_pos");
    const uvLoc = gl.getAttribLocation(prog, "a_uv");
    gl.enableVertexAttribArray(posLoc);
    gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 16, 0);
    gl.enableVertexAttribArray(uvLoc);
    gl.vertexAttribPointer(uvLoc, 2, gl.FLOAT, false, 16, 8);

    const imgTex = gl.createTexture();
    const lutTex = gl.createTexture();
    if (!imgTex || !lutTex) throw new Error("Texture create failed");
    this.imgTex = imgTex;
    this.lutTex = lutTex;

    gl.bindTexture(gl.TEXTURE_2D, imgTex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

    gl.bindTexture(gl.TEXTURE_2D, lutTex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

    gl.uniform1i(gl.getUniformLocation(prog, "u_image"), 0);
    gl.uniform1i(gl.getUniformLocation(prog, "u_lut"), 1);
    this.uWbGain = gl.getUniformLocation(prog, "u_wbGain");
    this.uVib = gl.getUniformLocation(prog, "u_vib");
    this.uIsBw = gl.getUniformLocation(prog, "u_isBw");
  }

  render(img: HTMLImageElement, srcKey: string, edit: PhotoEditParams): boolean {
    const gl = this.gl;
    if (gl.isContextLost()) return false;

    const w = img.naturalWidth;
    const h = img.naturalHeight;
    if (w === 0 || h === 0) return false;

    const canvas = gl.canvas as HTMLCanvasElement;
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    gl.viewport(0, 0, w, h);

    if (this.uploadedSrc !== srcKey) {
      try {
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, this.imgTex);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
        this.uploadedSrc = srcKey;
      } catch {
        // SecurityError (CORS / asset protocol taint) — let caller fall back cleanly to SVG filter
        return false;
      }
    }

    const lut = evalColorPipelineLut(edit);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.lutTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 256, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, lut);

    const temp = edit.temperature / 100;
    const tint = edit.tint / 100;
    const rGain = Math.max(0.5, Math.min(1.6, 1 + temp * 0.18 + tint * 0.08));
    const gGain = Math.max(0.5, Math.min(1.6, 1 - tint * 0.14));
    const bGain = Math.max(0.5, Math.min(1.6, 1 - temp * 0.18 + tint * 0.08));
    const vib = Math.max(-1, Math.min(1, edit.vibrance / 100));
    const isBw = edit.negEnabled && edit.negMode === "bw" ? 1.0 : 0.0;

    gl.useProgram(this.program);
    gl.uniform3f(this.uWbGain, rGain, gGain, bGain);
    gl.uniform1f(this.uVib, vib);
    gl.uniform1f(this.uIsBw, isBw);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    return true;
  }

  dispose() {
    const gl = this.gl;
    gl.deleteTexture(this.imgTex);
    gl.deleteTexture(this.lutTex);
    gl.deleteProgram(this.program);
  }
}
