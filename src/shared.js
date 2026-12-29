import * as THREE from 'three';

export const WORLD = 16384, WATER = 40;
export const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smoothstep = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };
export const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
export const wrapDelta = d => d - WORLD * Math.round(d / WORLD);      // shortest way round the repeating world

// Uniforms every lit material and every full-screen pass share.
export const U = {
  uTime: { value: 0 },
  uSunDir: { value: new THREE.Vector3(.5, .4, .3).normalize() },
  uSunE: { value: 11 },
  uHeight: { value: null }, uAttr: { value: null }, uSunShadow: { value: null },
  uNoise3D: { value: null }, uCover: { value: .5 },
  uWind: { value: new THREE.Vector2(9, 4) },
  uTransLUT: { value: null }, uMultiLUT: { value: null }, uSkyLUT: { value: null },
  uHaze: { value: 2.2 },
  uCamPos: { value: new THREE.Vector3() },
};

export const CLOUD_GLSL = /* glsl */`
const float CLOUD_LO = 1750.0, CLOUD_HI = 3150.0;
float remap01(float x, float a, float b){ return clamp((x - a) / (b - a), 0.0, 1.0); }
float cloudCoverage(vec2 p){
  float w = textureLod(uNoise3D, vec3(p / 23000.0, 0.31), 0.0).r * 0.65 + textureLod(uNoise3D, vec3(p.yx / 9100.0, 0.73), 0.0).r * 0.35;
  return smoothstep(0.62 - uCover * 0.5, 0.86 - uCover * 0.34, w);
}
float cloudDensity(vec3 p, bool fine){
  float h = (p.y - CLOUD_LO) / (CLOUD_HI - CLOUD_LO);
  if (h < 0.0 || h > 1.0) return 0.0;
  p.xz += uWind * uTime;
  float cov = cloudCoverage(p.xz);
  if (cov < 0.02) return 0.0;
  float prof = smoothstep(0.0, 0.09, h) * (1.0 - smoothstep(0.25 + 0.55 * cov, 0.45 + 0.55 * cov, h));
  vec4 n = textureLod(uNoise3D, p / vec3(3400.0, 2600.0, 3400.0), 0.0);
  float s = n.r * 0.7 + n.g * 0.3;
  float d = remap01(s * prof, 1.0 - cov * 0.86, 1.0);
  if (d <= 0.0) return 0.0;
  if (fine) {
    vec4 e = textureLod(uNoise3D, p / 620.0 + vec3(0.0, -uTime * 0.004, 0.0), 0.0);
    float er = e.g * 0.45 + e.b * 0.35 + e.a * 0.2;
    d = remap01(d, mix(er, 1.0 - er, clamp(h * 5.0, 0.0, 1.0)) * 0.42, 1.0);
  }
  return d;
}
`;
export const SUNVIS_GLSL = /* glsl */`
uniform sampler2D uSunShadow; uniform vec3 uSunDir; uniform float uTime, uCover; uniform vec2 uWind;
uniform sampler3D uNoise3D;
${CLOUD_GLSL}
float sunVisibility(vec3 wp){
  float sh = texture2D(uSunShadow, wp.xz / ${WORLD}.0).r;             // lowest altitude the sun reaches here
  float t = smoothstep(-14.0, 14.0, wp.y - sh);
  if (wp.y < CLOUD_LO) {
    vec3 q = wp + uSunDir * ((CLOUD_LO + 330.0 - wp.y) / max(uSunDir.y, 0.08));
    t *= mix(1.0, 0.22, clamp(cloudDensity(q, false) * 4.0, 0.0, 1.0));
  }
  return t;
}
`;

const dirCall = 'getDirectionalLightInfo( directionalLight, directLight );';
export const LIGHTS_CHUNK = THREE.ShaderChunk.lights_fragment_begin.replace(dirCall, dirCall + `
  { vec3 wpSun = (vec4(-vViewPosition, 0.0) * viewMatrix).xyz + cameraPosition; directLight.color *= sunVisibility(wpSun); }`);
if (!LIGHTS_CHUNK.includes('sunVisibility')) console.error('three.js light chunk changed: mountain and cloud shadows are off');

// Adds mountain and cloud shadows to any MeshStandardMaterial. `edit` can patch the shader further.
export function patch(mat, key = 'std', edit) {
  mat.onBeforeCompile = s => {
    Object.assign(s.uniforms, U);
    if (edit) edit(s);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + SUNVIS_GLSL)
      .replace('#include <lights_fragment_begin>', LIGHTS_CHUNK);
  };
  mat.customProgramCacheKey = () => key;
  return mat;
}

// Full-screen pass helper.
const fsGeo = new THREE.BufferGeometry();
fsGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
const fsCam = new THREE.Camera(), fsScene = new THREE.Scene(), fsMesh = new THREE.Mesh(fsGeo);
fsMesh.frustumCulled = false; fsScene.add(fsMesh);
export function pass(fragmentShader, uniforms = {}, opts = {}) {
  return new THREE.ShaderMaterial({
    uniforms, fragmentShader, vertexShader: 'varying vec2 vUv; void main(){ vUv = position.xy*.5+.5; gl_Position = vec4(position.xy, 0., 1.); }',
    depthTest: false, depthWrite: false, toneMapped: false, ...opts,
  });
}
export function draw(renderer, material, target, layer = 0) {
  const a = renderer.autoClear; renderer.autoClear = false;
  fsMesh.material = material; renderer.setRenderTarget(target, layer); renderer.render(fsScene, fsCam);
  renderer.autoClear = a;
}
