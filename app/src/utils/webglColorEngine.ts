import { PhotoEditParams } from "../types";
import { computeWhiteBalanceGains, evalColorPipelineLutUint8 } from "./colorPipeline";

export { evalColorPipelineLutUint8 as evalColorPipelineLut };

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
  private quadBuf: WebGLBuffer | null;
  private imgTex: WebGLTexture;
  private lutTex: WebGLTexture;
  private maxTexSize: number;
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
    this.maxTexSize = Number(gl.getParameter(gl.MAX_TEXTURE_SIZE)) || 4096;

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
    this.quadBuf = buf;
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

    const maxDim = Math.min(this.maxTexSize, 2560);
    let drawW = w;
    let drawH = h;
    if (w > maxDim || h > maxDim) {
      const scale = maxDim / Math.max(w, h);
      drawW = Math.max(1, Math.round(w * scale));
      drawH = Math.max(1, Math.round(h * scale));
    }

    const canvas = gl.canvas as HTMLCanvasElement;
    if (canvas.width !== drawW || canvas.height !== drawH) {
      canvas.width = drawW;
      canvas.height = drawH;
    }
    gl.viewport(0, 0, drawW, drawH);

    if (this.uploadedSrc !== srcKey) {
      try {
        let uploadSource: TexImageSource = img;
        if (w > this.maxTexSize || h > this.maxTexSize) {
          const off = document.createElement("canvas");
          off.width = drawW;
          off.height = drawH;
          const ctx = off.getContext("2d");
          if (ctx) {
            ctx.drawImage(img, 0, 0, drawW, drawH);
            uploadSource = off;
          }
        }
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, this.imgTex);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, uploadSource);
        this.uploadedSrc = srcKey;
      } catch {
        // SecurityError (CORS / asset protocol taint) — let caller fall back cleanly to SVG filter
        return false;
      }
    }

    const lut = evalColorPipelineLutUint8(edit);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.lutTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 256, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, lut);

    const [rGain, gGain, bGain] = computeWhiteBalanceGains(edit.temperature, edit.tint);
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
    if (this.quadBuf) {
      gl.deleteBuffer(this.quadBuf);
      this.quadBuf = null;
    }
    gl.deleteTexture(this.imgTex);
    gl.deleteTexture(this.lutTex);
    gl.deleteProgram(this.program);
  }
}
