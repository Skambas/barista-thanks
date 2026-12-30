import { CUP, CUP_UV_RADIUS, VIEW_SIZE } from './latte-logic.js';

const SIM_RES = 160;
const JACOBI_ITERS = 24;
const VELOCITY_DECAY_RATE = 1.9;
const VORTICITY_STRENGTH = 5.0;

const VERT_SRC = `
attribute vec2 aPosition;
varying vec2 vUv;
void main() {
  vUv = aPosition * 0.5 + 0.5;
  gl_Position = vec4(aPosition, 0.0, 1.0);
}
`;

function fragHeader(prec) {
  return `precision ${prec} float;\nvarying vec2 vUv;\n`;
}

const INIT_CREMA_FRAG = `
uniform float uCupRadius;
void main() {
  vec2 d = (vUv - 0.5) / uCupRadius;
  float dist = clamp(length(d), 0.0, 1.0);
  float ang = atan(d.y, d.x);
  float swirl = 0.5 + 0.5 * sin(dist * 7.5 + sin(d.x * 3.1 - d.y * 2.7) * 1.45 + cos(ang * 2.0 + dist * 4.0) * 0.65);
  float grain = 0.5 + 0.5 * sin(d.x * 11.0 + d.y * 8.5 + swirl * 2.8);
  float tiger = clamp(swirl * 0.72 + grain * 0.28, 0.0, 1.0);
  float edge = dist * dist;
  vec3 center = vec3(0.651, 0.388, 0.180);
  vec3 rim = vec3(0.278, 0.137, 0.055);
  vec3 base = mix(center, rim, edge);
  float shift = (tiger - 0.5) * (0.26 * (1.0 - 0.45 * edge));
  vec3 col = clamp(base + vec3(shift * 1.05, shift * 0.68, shift * 0.36), vec3(0.08, 0.05, 0.03), vec3(0.98, 0.95, 0.90));
  gl_FragColor = vec4(col, 1.0);
}
`;

const SPLAT_VEL_FRAG = `
uniform sampler2D uTarget;
uniform vec2 uPoint;
uniform vec2 uForce;
uniform float uRadius;
uniform float uDt;
uniform float uCupRadius;
void main() {
  vec2 vel = texture2D(uTarget, vUv).xy;
  if (length(vUv - 0.5) > uCupRadius) {
    gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0);
    return;
  }
  vec2 d = vUv - uPoint;
  float w = exp(-dot(d, d) / (2.0 * uRadius * uRadius));
  vel += uForce * uDt * w;
  gl_FragColor = vec4(vel, 0.0, 1.0);
}
`;

const SPLAT_DYE_FRAG = `
uniform sampler2D uTarget;
uniform vec2 uPoint;
uniform vec3 uColor;
uniform float uRadius;
uniform float uAlpha;
uniform float uDtRatio;
uniform float uCupRadius;
void main() {
  vec3 cur = texture2D(uTarget, vUv).rgb;
  if (length(vUv - 0.5) > uCupRadius + 0.015) {
    gl_FragColor = vec4(cur, 1.0);
    return;
  }
  vec2 d = vUv - uPoint;
  float w = exp(-dot(d, d) / (2.0 * uRadius * uRadius));
  float a = clamp(1.0 - exp(-uAlpha * uDtRatio * w), 0.0, 1.0);
  gl_FragColor = vec4(mix(cur, uColor, a), 1.0);
}
`;

const CURL_FRAG = `
uniform sampler2D uVelocity;
uniform vec2 uTexel;
uniform float uCupRadius;
float inMask(vec2 uv) {
  return step(length(uv - 0.5), uCupRadius);
}
void main() {
  if (inMask(vUv) < 0.5) {
    gl_FragColor = vec4(0.0);
    return;
  }
  float vR = texture2D(uVelocity, vUv + vec2(uTexel.x, 0.0)).y * inMask(vUv + vec2(uTexel.x, 0.0));
  float vL = texture2D(uVelocity, vUv - vec2(uTexel.x, 0.0)).y * inMask(vUv - vec2(uTexel.x, 0.0));
  float uU = texture2D(uVelocity, vUv + vec2(0.0, uTexel.y)).x * inMask(vUv + vec2(0.0, uTexel.y));
  float uD = texture2D(uVelocity, vUv - vec2(0.0, uTexel.y)).x * inMask(vUv - vec2(0.0, uTexel.y));
  float c = 0.5 * ((vR - vL) - (uU - uD));
  gl_FragColor = vec4(c, 0.0, 0.0, 1.0);
}
`;

const VORTICITY_FRAG = `
uniform sampler2D uVelocity;
uniform sampler2D uCurl;
uniform vec2 uTexel;
uniform float uCurlStrength;
uniform float uDt;
uniform float uCupRadius;
vec2 enforceWall(vec2 vel, vec2 uv) {
  vec2 d = uv - 0.5;
  float r = length(d);
  if (r > uCupRadius) return vec2(0.0);
  if (r > uCupRadius - 2.2 * uTexel.x && r > 1e-5) {
    vec2 n = d / r;
    float outward = dot(vel, n);
    if (outward > 0.0) vel -= outward * n;
  }
  return vel;
}
void main() {
  vec2 vel = texture2D(uVelocity, vUv).xy;
  if (length(vUv - 0.5) > uCupRadius) {
    gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0);
    return;
  }
  float cL = abs(texture2D(uCurl, vUv - vec2(uTexel.x, 0.0)).x);
  float cR = abs(texture2D(uCurl, vUv + vec2(uTexel.x, 0.0)).x);
  float cD = abs(texture2D(uCurl, vUv - vec2(0.0, uTexel.y)).x);
  float cU = abs(texture2D(uCurl, vUv + vec2(0.0, uTexel.y)).x);
  float c = texture2D(uCurl, vUv).x;
  vec2 grad = 0.5 * vec2(cR - cL, cU - cD) / uTexel.x;
  vec2 dir = grad / (length(grad) + 1e-5);
  vec2 force = uCurlStrength * vec2(dir.y, -dir.x) * c;
  vel = enforceWall(vel + force * uDt, vUv);
  gl_FragColor = vec4(vel, 0.0, 1.0);
}
`;

const DIVERGENCE_FRAG = `
uniform sampler2D uVelocity;
uniform vec2 uTexel;
uniform float uCupRadius;
float inMask(vec2 uv) {
  return step(length(uv - 0.5), uCupRadius);
}
void main() {
  if (inMask(vUv) < 0.5) {
    gl_FragColor = vec4(0.0);
    return;
  }
  vec2 uvR = vUv + vec2(uTexel.x, 0.0);
  vec2 uvL = vUv - vec2(uTexel.x, 0.0);
  vec2 uvU = vUv + vec2(0.0, uTexel.y);
  vec2 uvD = vUv - vec2(0.0, uTexel.y);
  float uR = texture2D(uVelocity, uvR).x * inMask(uvR);
  float uL = texture2D(uVelocity, uvL).x * inMask(uvL);
  float vU = texture2D(uVelocity, uvU).y * inMask(uvU);
  float vD = texture2D(uVelocity, uvD).y * inMask(uvD);
  float div = 0.5 * ((uR - uL) + (vU - vD)) / uTexel.x;
  gl_FragColor = vec4(div, 0.0, 0.0, 1.0);
}
`;

const PRESSURE_FRAG = `
uniform sampler2D uPressure;
uniform sampler2D uDivergence;
uniform vec2 uTexel;
uniform float uCupRadius;
float sampleP(vec2 uv, float pC) {
  if (length(uv - 0.5) > uCupRadius) return pC;
  return texture2D(uPressure, uv).x;
}
void main() {
  if (length(vUv - 0.5) > uCupRadius) {
    gl_FragColor = vec4(0.0);
    return;
  }
  float pC = texture2D(uPressure, vUv).x;
  float pL = sampleP(vUv - vec2(uTexel.x, 0.0), pC);
  float pR = sampleP(vUv + vec2(uTexel.x, 0.0), pC);
  float pD = sampleP(vUv - vec2(0.0, uTexel.y), pC);
  float pU = sampleP(vUv + vec2(0.0, uTexel.y), pC);
  float div = texture2D(uDivergence, vUv).x;
  float h2 = uTexel.x * uTexel.x;
  gl_FragColor = vec4(0.25 * (pL + pR + pD + pU - div * h2), 0.0, 0.0, 1.0);
}
`;

const GRAD_SUBTRACT_FRAG = `
uniform sampler2D uPressure;
uniform sampler2D uVelocity;
uniform vec2 uTexel;
uniform float uCupRadius;
float sampleP(vec2 uv, float pC) {
  if (length(uv - 0.5) > uCupRadius) return pC;
  return texture2D(uPressure, uv).x;
}
void main() {
  vec2 d = vUv - 0.5;
  float r = length(d);
  if (r > uCupRadius) {
    gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0);
    return;
  }
  float pC = texture2D(uPressure, vUv).x;
  float pL = sampleP(vUv - vec2(uTexel.x, 0.0), pC);
  float pR = sampleP(vUv + vec2(uTexel.x, 0.0), pC);
  float pD = sampleP(vUv - vec2(0.0, uTexel.y), pC);
  float pU = sampleP(vUv + vec2(0.0, uTexel.y), pC);
  vec2 vel = texture2D(uVelocity, vUv).xy - 0.5 * vec2(pR - pL, pU - pD) / uTexel.x;
  if (r > uCupRadius - 2.2 * uTexel.x && r > 1e-5) {
    vec2 n = d / r;
    float outward = dot(vel, n);
    if (outward > 0.0) vel -= outward * n;
  }
  gl_FragColor = vec4(vel, 0.0, 1.0);
}
`;

const ADVECT_VEL_FRAG = `
uniform sampler2D uVelocity;
uniform vec2 uTexel;
uniform float uDt;
uniform float uDecay;
uniform float uCupRadius;
void main() {
  vec2 d = vUv - 0.5;
  float r = length(d);
  if (r > uCupRadius) {
    gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0);
    return;
  }
  vec2 vel = texture2D(uVelocity, vUv).xy;
  vec2 prev = clamp(vUv - vel * uDt, vec2(0.0), vec2(1.0));
  vec2 outVel = texture2D(uVelocity, prev).xy * uDecay;
  if (r > uCupRadius - 2.2 * uTexel.x && r > 1e-5) {
    vec2 n = d / r;
    float outward = dot(outVel, n);
    if (outward > 0.0) outVel -= outward * n;
  }
  gl_FragColor = vec4(outVel, 0.0, 1.0);
}
`;

const ADVECT_DYE_FWD_FRAG = `
uniform sampler2D uVelocity;
uniform sampler2D uSource;
uniform float uDt;
uniform float uCupRadius;
uniform vec2 uPoint;
uniform float uRadialQ;
uniform float uRadialSigma;
uniform vec2 uPullVel;
uniform float uPullSigma;
vec2 surfaceVel(vec2 uv) {
  bool hasRadial = abs(uRadialQ) > 1e-6;
  bool hasPull = dot(uPullVel, uPullVel) > 1e-10;
  if (!hasRadial && !hasPull) return vec2(0.0);
  vec2 d = uv - uPoint;
  float d2 = dot(d, d);
  float dc = length(uv - 0.5) / uCupRadius;
  float d2c = dc * dc;
  float wf = max(0.0, 1.0 - d2c * d2c);
  vec2 outVel = vec2(0.0);
  if (hasRadial) {
    outVel += uRadialQ * (d / (d2 + uRadialSigma * uRadialSigma)) * wf;
  }
  if (hasPull) {
    float pw = exp(-d2 / (2.0 * uPullSigma * uPullSigma)) * wf;
    outVel += uPullVel * pw;
  }
  return outVel;
}
void main() {
  vec2 vel = texture2D(uVelocity, vUv).xy + surfaceVel(vUv);
  if (dot(vel, vel) * uDt * uDt < 1e-10) {
    gl_FragColor = texture2D(uSource, vUv);
    return;
  }
  vec2 prev = clamp(vUv - vel * uDt, vec2(0.0), vec2(1.0));
  gl_FragColor = texture2D(uSource, prev);
}
`;

const ADVECT_DYE_MACCORMACK_FRAG = `
uniform sampler2D uVelocity;
uniform sampler2D uSource;
uniform sampler2D uHat;
uniform vec2 uDyeTexel;
uniform float uDt;
uniform float uCupRadius;
uniform vec2 uPoint;
uniform float uRadialQ;
uniform float uRadialSigma;
uniform vec2 uPullVel;
uniform float uPullSigma;
vec2 surfaceVel(vec2 uv) {
  bool hasRadial = abs(uRadialQ) > 1e-6;
  bool hasPull = dot(uPullVel, uPullVel) > 1e-10;
  if (!hasRadial && !hasPull) return vec2(0.0);
  vec2 d = uv - uPoint;
  float d2 = dot(d, d);
  float dc = length(uv - 0.5) / uCupRadius;
  float d2c = dc * dc;
  float wf = max(0.0, 1.0 - d2c * d2c);
  vec2 outVel = vec2(0.0);
  if (hasRadial) {
    outVel += uRadialQ * (d / (d2 + uRadialSigma * uRadialSigma)) * wf;
  }
  if (hasPull) {
    float pw = exp(-d2 / (2.0 * uPullSigma * uPullSigma)) * wf;
    outVel += uPullVel * pw;
  }
  return outVel;
}
void main() {
  vec2 vel = texture2D(uVelocity, vUv).xy + surfaceVel(vUv);
  if (dot(vel, vel) * uDt * uDt < 1e-10) {
    gl_FragColor = texture2D(uSource, vUv);
    return;
  }
  vec2 prev = clamp(vUv - vel * uDt, vec2(0.0), vec2(1.0));
  vec2 fwd = clamp(vUv + vel * uDt, vec2(0.0), vec2(1.0));
  vec3 phi = texture2D(uSource, vUv).rgb;
  vec3 phiHat = texture2D(uHat, vUv).rgb;
  vec3 phiBack = texture2D(uHat, fwd).rgb;
  vec3 corrected = phiHat + 0.5 * (phi - phiBack);

  vec2 gridPos = prev / uDyeTexel - 0.5;
  vec2 baseUv = (floor(gridPos) + 0.5) * uDyeTexel;
  vec3 s00 = texture2D(uSource, clamp(baseUv, vec2(0.0), vec2(1.0))).rgb;
  vec3 s10 = texture2D(uSource, clamp(baseUv + vec2(uDyeTexel.x, 0.0), vec2(0.0), vec2(1.0))).rgb;
  vec3 s01 = texture2D(uSource, clamp(baseUv + vec2(0.0, uDyeTexel.y), vec2(0.0), vec2(1.0))).rgb;
  vec3 s11 = texture2D(uSource, clamp(baseUv + uDyeTexel, vec2(0.0), vec2(1.0))).rgb;
  vec3 lo = min(min(s00, s10), min(s01, s11));
  vec3 hi = max(max(s00, s10), max(s01, s11));

  gl_FragColor = vec4(clamp(corrected, lo, hi), 1.0);
}
`;

const DISPLAY_FRAG = `
uniform sampler2D uDye;
uniform vec2 uDyeTexel;
uniform vec2 uCupCenter;
uniform float uCupRadiusCanvas;
uniform float uCupUvRadius;
uniform vec2 uNozzle;
uniform float uActive;
uniform float uIsHigh;
float luma(vec3 c) {
  return dot(c, vec3(0.30, 0.59, 0.11));
}
void main() {
  vec2 rel = (vUv - uCupCenter) / uCupRadiusCanvas;
  float dist = length(rel);
  float aa = 1.5 / 480.0 / uCupRadiusCanvas;
  float alpha = clamp((1.0 - dist) / aa + 0.5, 0.0, 1.0);
  if (alpha <= 0.001) {
    gl_FragColor = vec4(0.0);
    return;
  }

  vec2 uv = 0.5 + rel * uCupUvRadius;
  vec2 sm = uDyeTexel * 0.75;
  vec3 c0 = texture2D(uDye, clamp(uv, vec2(0.0), vec2(1.0))).rgb;
  vec3 cL = texture2D(uDye, clamp(uv - vec2(sm.x, 0.0), vec2(0.0), vec2(1.0))).rgb;
  vec3 cR = texture2D(uDye, clamp(uv + vec2(sm.x, 0.0), vec2(0.0), vec2(1.0))).rgb;
  vec3 cD = texture2D(uDye, clamp(uv - vec2(0.0, sm.y), vec2(0.0), vec2(1.0))).rgb;
  vec3 cU = texture2D(uDye, clamp(uv + vec2(0.0, sm.y), vec2(0.0), vec2(1.0))).rgb;
  vec3 col = c0 * 0.6 + (cL + cR + cD + cU) * 0.1;

  // М'який 3D мікро-рельєф пінки від градієнта яскравості
  float lL = luma(texture2D(uDye, clamp(uv - vec2(uDyeTexel.x * 2.0, 0.0), vec2(0.0), vec2(1.0))).rgb);
  float lR = luma(texture2D(uDye, clamp(uv + vec2(uDyeTexel.x * 2.0, 0.0), vec2(0.0), vec2(1.0))).rgb);
  float lD = luma(texture2D(uDye, clamp(uv - vec2(0.0, uDyeTexel.y * 2.0), vec2(0.0), vec2(1.0))).rgb);
  float lU = luma(texture2D(uDye, clamp(uv + vec2(0.0, uDyeTexel.y * 2.0), vec2(0.0), vec2(1.0))).rgb);
  float relief = dot(vec2(lR - lL, lU - lD), vec2(-0.65, 0.76)) * 0.14;
  col += vec3(relief, relief * 0.96, relief * 0.9);

  // Тінь меніска біля бортика кераміки
  float meniscus = smoothstep(0.68, 1.0, dist);
  col *= 1.0 - meniscus * meniscus * 0.42;

  // Теплий відблиск на поверхні рідини
  float sheen = smoothstep(0.58, 0.0, length(rel - vec2(-0.30, 0.30)));
  col += vec3(0.14, 0.125, 0.10) * sheen * sheen;

  // Делікатний слід струменя під пальцем лише під час лиття
  if (uActive > 0.5) {
    float nd = length(uv - uNozzle);
    if (uIsHigh > 0.5) {
      float dimple = exp(-nd * nd / (2.0 * 0.01 * 0.01));
      col = mix(col, col * 0.62, dimple * 0.48);
    } else {
      float bead = exp(-nd * nd / (2.0 * 0.011 * 0.011));
      col = mix(col, vec3(1.0, 0.985, 0.95), bead * 0.42);
    }
  }

  col = clamp(col, vec3(0.0), vec3(1.0));
  gl_FragColor = vec4(col * alpha, alpha);
}
`;

function compileShader(gl, type, source) {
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

function createProgram(gl, fragSrc) {
  const vs = compileShader(gl, gl.VERTEX_SHADER, VERT_SRC);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, fragSrc);
  if (!vs || !fs) {
    if (vs) gl.deleteShader(vs);
    if (fs) gl.deleteShader(fs);
    return null;
  }
  const program = gl.createProgram();
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.bindAttribLocation(program, 0, 'aPosition');
  gl.linkProgram(program);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    gl.deleteProgram(program);
    return null;
  }

  const uniforms = {};
  const count = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < count; i++) {
    const info = gl.getActiveUniform(program, i);
    if (info) uniforms[info.name] = gl.getUniformLocation(program, info.name);
  }
  return { program, uniforms };
}

function detectHalfFloatFormat(gl, isWebGL2) {
  if (isWebGL2) {
    gl.getExtension('EXT_color_buffer_float');
    gl.getExtension('EXT_color_buffer_half_float');
    return {
      internalFormat: gl.RGBA16F,
      format: gl.RGBA,
      type: gl.HALF_FLOAT,
    };
  }
  const half = gl.getExtension('OES_texture_half_float');
  const linear = gl.getExtension('OES_texture_half_float_linear');
  gl.getExtension('EXT_color_buffer_half_float');
  if (!half || !linear) return null;
  return {
    internalFormat: gl.RGBA,
    format: gl.RGBA,
    type: half.HALF_FLOAT_OES,
  };
}

function createFbo(gl, width, height, fmt) {
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texImage2D(gl.TEXTURE_2D, 0, fmt.internalFormat, width, height, 0, fmt.format, fmt.type, null);

  const fbo = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
  const complete = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.bindTexture(gl.TEXTURE_2D, null);

  if (!complete) {
    gl.deleteTexture(tex);
    gl.deleteFramebuffer(fbo);
    return null;
  }

  return {
    tex,
    fbo,
    width,
    height,
    bind(unit) {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      return unit;
    },
  };
}

function createDoubleFbo(gl, width, height, fmt) {
  const a = createFbo(gl, width, height, fmt);
  const b = createFbo(gl, width, height, fmt);
  if (!a || !b) {
    if (a) {
      gl.deleteTexture(a.tex);
      gl.deleteFramebuffer(a.fbo);
    }
    if (b) {
      gl.deleteTexture(b.tex);
      gl.deleteFramebuffer(b.fbo);
    }
    return null;
  }
  return {
    read: a,
    write: b,
    swap() {
      const tmp = this.read;
      this.read = this.write;
      this.write = tmp;
    },
  };
}

/**
 * Створює GPU-прискорений WebGL2/WebGL1 солвер Нав'є–Стокса для латте-арту.
 * Повертає `null`, якщо контекст або half-float FBO недоступні (тоді використовується CPU fallback).
 */
export function createLatteGlRenderer(canvas, { onContextLost } = {}) {
  const opts = {
    alpha: true,
    antialias: false,
    depth: false,
    stencil: false,
    premultipliedAlpha: true,
    preserveDrawingBuffer: false,
  };
  let isWebGL2 = true;
  let gl = canvas.getContext('webgl2', opts);
  if (!gl) {
    isWebGL2 = false;
    gl = canvas.getContext('webgl', opts) || canvas.getContext('experimental-webgl', opts);
  }
  if (!gl) return null;

  const fmt = detectHalfFloatFormat(gl, isWebGL2);
  if (!fmt) return null;

  // Перевіряємо реальну підтримку рендерингу в half-float FBO
  const probe = createFbo(gl, 4, 4, fmt);
  if (!probe) return null;
  gl.deleteTexture(probe.tex);
  gl.deleteFramebuffer(probe.fbo);

  const highP = gl.getShaderPrecisionFormat(gl.FRAGMENT_SHADER, gl.HIGH_FLOAT);
  const header = fragHeader(highP && highP.precision > 0 ? 'highp' : 'mediump');

  const maxTex = gl.getParameter(gl.MAX_TEXTURE_SIZE) || 1024;
  const dyeRes = maxTex >= 4096 ? 1024 : maxTex >= 2048 ? 768 : 512;

  const quad = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, quad);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

  const programs = {
    initCrema: createProgram(gl, header + INIT_CREMA_FRAG),
    splatVel: createProgram(gl, header + SPLAT_VEL_FRAG),
    splatDye: createProgram(gl, header + SPLAT_DYE_FRAG),
    curl: createProgram(gl, header + CURL_FRAG),
    vorticity: createProgram(gl, header + VORTICITY_FRAG),
    divergence: createProgram(gl, header + DIVERGENCE_FRAG),
    pressure: createProgram(gl, header + PRESSURE_FRAG),
    gradSubtract: createProgram(gl, header + GRAD_SUBTRACT_FRAG),
    advectVel: createProgram(gl, header + ADVECT_VEL_FRAG),
    advectDyeFwd: createProgram(gl, header + ADVECT_DYE_FWD_FRAG),
    advectDyeMac: createProgram(gl, header + ADVECT_DYE_MACCORMACK_FRAG),
    display: createProgram(gl, header + DISPLAY_FRAG),
  };

  const velocity = createDoubleFbo(gl, SIM_RES, SIM_RES, fmt);
  const pressure = createDoubleFbo(gl, SIM_RES, SIM_RES, fmt);
  const divergence = createFbo(gl, SIM_RES, SIM_RES, fmt);
  const curl = createFbo(gl, SIM_RES, SIM_RES, fmt);
  const dye = createDoubleFbo(gl, dyeRes, dyeRes, fmt);
  const dyeTemp = createFbo(gl, dyeRes, dyeRes, fmt);

  let destroyed = false;

  function deleteFbo(target) {
    if (!target) return;
    gl.deleteTexture(target.tex);
    gl.deleteFramebuffer(target.fbo);
  }

  function cleanupResources() {
    for (const p of Object.values(programs)) {
      if (p) gl.deleteProgram(p.program);
    }
    if (velocity) {
      deleteFbo(velocity.read);
      deleteFbo(velocity.write);
    }
    if (pressure) {
      deleteFbo(pressure.read);
      deleteFbo(pressure.write);
    }
    deleteFbo(divergence);
    deleteFbo(curl);
    if (dye) {
      deleteFbo(dye.read);
      deleteFbo(dye.write);
    }
    deleteFbo(dyeTemp);
    if (quad) gl.deleteBuffer(quad);
  }

  if (
    Object.values(programs).some((p) => !p) ||
    !velocity ||
    !pressure ||
    !divergence ||
    !curl ||
    !dye ||
    !dyeTemp
  ) {
    cleanupResources();
    return null;
  }

  function blit(target) {
    if (target) {
      gl.viewport(0, 0, target.width, target.height);
      gl.bindFramebuffer(gl.FRAMEBUFFER, target.fbo);
    } else {
      gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  function clearFbo(target) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, target.fbo);
    gl.viewport(0, 0, target.width, target.height);
    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
  }

  function reset() {
    if (destroyed) return;
    clearFbo(velocity.read);
    clearFbo(velocity.write);
    clearFbo(pressure.read);
    clearFbo(pressure.write);
    clearFbo(divergence);
    clearFbo(curl);

    const p = programs.initCrema;
    gl.useProgram(p.program);
    gl.uniform1f(p.uniforms.uCupRadius, CUP_UV_RADIUS);
    blit(dye.read);
    blit(dye.write);
  }

  function step(dt, impulse) {
    if (destroyed || dt <= 0) return;
    const simTexel = 1 / SIM_RES;
    const dyeTexel = 1 / dyeRes;

    // Конвертація координат з SVG Y-вниз у WebGL Y-вгору
    const hasImpulse = Boolean(impulse);
    const glU = hasImpulse ? impulse.u : 0.5;
    const glV = hasImpulse ? 1 - impulse.v : 0.5;
    const glFx = hasImpulse ? impulse.fx : 0;
    const glFy = hasImpulse ? -impulse.fy : 0;

    if (hasImpulse) {
      const sv = programs.splatVel;
      gl.useProgram(sv.program);
      gl.uniform1i(sv.uniforms.uTarget, velocity.read.bind(0));
      gl.uniform2f(sv.uniforms.uPoint, glU, glV);
      gl.uniform2f(sv.uniforms.uForce, glFx, glFy);
      gl.uniform1f(sv.uniforms.uRadius, impulse.forceRadius);
      gl.uniform1f(sv.uniforms.uDt, dt);
      gl.uniform1f(sv.uniforms.uCupRadius, CUP_UV_RADIUS);
      blit(velocity.write);
      velocity.swap();

      if (impulse.dyeAlpha > 1e-5) {
        const sd = programs.splatDye;
        gl.useProgram(sd.program);
        gl.uniform1i(sd.uniforms.uTarget, dye.read.bind(0));
        gl.uniform2f(sd.uniforms.uPoint, glU, glV);
        gl.uniform3f(sd.uniforms.uColor, impulse.dyeColor[0], impulse.dyeColor[1], impulse.dyeColor[2]);
        gl.uniform1f(sd.uniforms.uRadius, impulse.dyeRadius);
        gl.uniform1f(sd.uniforms.uAlpha, impulse.dyeAlpha);
        gl.uniform1f(sd.uniforms.uDtRatio, dt * 60);
        gl.uniform1f(sd.uniforms.uCupRadius, CUP_UV_RADIUS);
        blit(dye.write);
        dye.swap();
      }
    }

    // Вихори (curl)
    const cp = programs.curl;
    gl.useProgram(cp.program);
    gl.uniform1i(cp.uniforms.uVelocity, velocity.read.bind(0));
    gl.uniform2f(cp.uniforms.uTexel, simTexel, simTexel);
    gl.uniform1f(cp.uniforms.uCupRadius, CUP_UV_RADIUS);
    blit(curl);

    // Vorticity confinement + ковзні стінки
    const vp = programs.vorticity;
    gl.useProgram(vp.program);
    gl.uniform1i(vp.uniforms.uVelocity, velocity.read.bind(0));
    gl.uniform1i(vp.uniforms.uCurl, curl.bind(1));
    gl.uniform2f(vp.uniforms.uTexel, simTexel, simTexel);
    gl.uniform1f(vp.uniforms.uCurlStrength, VORTICITY_STRENGTH);
    gl.uniform1f(vp.uniforms.uDt, dt);
    gl.uniform1f(vp.uniforms.uCupRadius, CUP_UV_RADIUS);
    blit(velocity.write);
    velocity.swap();

    // Дивергенція нестисливої складової швидкості
    const dp = programs.divergence;
    gl.useProgram(dp.program);
    gl.uniform1i(dp.uniforms.uVelocity, velocity.read.bind(0));
    gl.uniform2f(dp.uniforms.uTexel, simTexel, simTexel);
    gl.uniform1f(dp.uniforms.uCupRadius, CUP_UV_RADIUS);
    blit(divergence);

    // Проєкція тиску Якобі
    const pp = programs.pressure;
    gl.useProgram(pp.program);
    gl.uniform1i(pp.uniforms.uDivergence, divergence.bind(1));
    gl.uniform2f(pp.uniforms.uTexel, simTexel, simTexel);
    gl.uniform1f(pp.uniforms.uCupRadius, CUP_UV_RADIUS);
    for (let i = 0; i < JACOBI_ITERS; i++) {
      gl.uniform1i(pp.uniforms.uPressure, pressure.read.bind(0));
      blit(pressure.write);
      pressure.swap();
    }

    // Віднімання градієнта тиску
    const gp = programs.gradSubtract;
    gl.useProgram(gp.program);
    gl.uniform1i(gp.uniforms.uPressure, pressure.read.bind(0));
    gl.uniform1i(gp.uniforms.uVelocity, velocity.read.bind(1));
    gl.uniform2f(gp.uniforms.uTexel, simTexel, simTexel);
    gl.uniform1f(gp.uniforms.uCupRadius, CUP_UV_RADIUS);
    blit(velocity.write);
    velocity.swap();

    // Адвекція швидкості
    const av = programs.advectVel;
    gl.useProgram(av.program);
    gl.uniform1i(av.uniforms.uVelocity, velocity.read.bind(0));
    gl.uniform2f(av.uniforms.uTexel, simTexel, simTexel);
    gl.uniform1f(av.uniforms.uDt, dt);
    gl.uniform1f(av.uniforms.uDecay, Math.exp(-VELOCITY_DECAY_RATE * dt));
    gl.uniform1f(av.uniforms.uCupRadius, CUP_UV_RADIUS);
    blit(velocity.write);
    velocity.swap();

    // MacCormack-адвекція кольору з Helmholtz-розкладом (u_incomp + u_expand + u_pull)
    const radialQ = hasImpulse ? impulse.radialQ : 0;
    const radialSigma = hasImpulse ? impulse.radialSigma : 0.08;
    const glPullVx = hasImpulse ? impulse.pullVx : 0;
    const glPullVy = hasImpulse ? -impulse.pullVy : 0;
    const pullSigma = hasImpulse ? impulse.pullSigma : 0.05;

    const af = programs.advectDyeFwd;
    gl.useProgram(af.program);
    gl.uniform1i(af.uniforms.uVelocity, velocity.read.bind(0));
    gl.uniform1i(af.uniforms.uSource, dye.read.bind(1));
    gl.uniform1f(af.uniforms.uDt, dt);
    gl.uniform1f(af.uniforms.uCupRadius, CUP_UV_RADIUS);
    gl.uniform2f(af.uniforms.uPoint, glU, glV);
    gl.uniform1f(af.uniforms.uRadialQ, radialQ);
    gl.uniform1f(af.uniforms.uRadialSigma, radialSigma);
    gl.uniform2f(af.uniforms.uPullVel, glPullVx, glPullVy);
    gl.uniform1f(af.uniforms.uPullSigma, pullSigma);
    blit(dyeTemp);

    const am = programs.advectDyeMac;
    gl.useProgram(am.program);
    gl.uniform1i(am.uniforms.uVelocity, velocity.read.bind(0));
    gl.uniform1i(am.uniforms.uSource, dye.read.bind(1));
    gl.uniform1i(am.uniforms.uHat, dyeTemp.bind(2));
    gl.uniform2f(am.uniforms.uDyeTexel, dyeTexel, dyeTexel);
    gl.uniform1f(am.uniforms.uDt, dt);
    gl.uniform1f(am.uniforms.uCupRadius, CUP_UV_RADIUS);
    gl.uniform2f(am.uniforms.uPoint, glU, glV);
    gl.uniform1f(am.uniforms.uRadialQ, radialQ);
    gl.uniform1f(am.uniforms.uRadialSigma, radialSigma);
    gl.uniform2f(am.uniforms.uPullVel, glPullVx, glPullVy);
    gl.uniform1f(am.uniforms.uPullSigma, pullSigma);
    blit(dye.write);
    dye.swap();
  }

  function render(nozzle, pourMode) {
    if (destroyed) return;
    const p = programs.display;
    const uNoz = 0.5 + ((nozzle.x - CUP.cx) / CUP.r) * CUP_UV_RADIUS;
    const vNoz = 1 - (0.5 + ((nozzle.y - CUP.cy) / CUP.r) * CUP_UV_RADIUS);

    gl.useProgram(p.program);
    gl.uniform1i(p.uniforms.uDye, dye.read.bind(0));
    gl.uniform2f(p.uniforms.uDyeTexel, 1 / dyeRes, 1 / dyeRes);
    gl.uniform2f(p.uniforms.uCupCenter, CUP.cx / VIEW_SIZE, 1 - CUP.cy / VIEW_SIZE);
    gl.uniform1f(p.uniforms.uCupRadiusCanvas, CUP.r / VIEW_SIZE);
    gl.uniform1f(p.uniforms.uCupUvRadius, CUP_UV_RADIUS);
    gl.uniform2f(p.uniforms.uNozzle, uNoz, vNoz);
    gl.uniform1f(p.uniforms.uActive, nozzle.active ? 1 : 0);
    gl.uniform1f(p.uniforms.uIsHigh, pourMode === 'high' ? 1 : 0);
    blit(null);
  }

  const handleContextLost = (e) => {
    e.preventDefault();
    if (!destroyed) {
      destroyed = true;
      onContextLost?.();
    }
  };
  canvas.addEventListener('webglcontextlost', handleContextLost, false);

  function destroy() {
    if (destroyed) return;
    destroyed = true;
    canvas.removeEventListener('webglcontextlost', handleContextLost, false);
    cleanupResources();
  }

  reset();
  return { reset, step, render, destroy };
}
