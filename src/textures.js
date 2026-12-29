// All textures are made on the GPU or on a canvas at start-up: 3D cloud noise and the PBR ground materials.
import * as THREE from 'three';
import { pass, draw } from './shared.js';

const NOISE = /* glsl */`
uvec3 pcg(uvec3 v){ v = v*1664525u + 1013904223u; v.x += v.y*v.z; v.y += v.z*v.x; v.z += v.x*v.y; v ^= v >> 16u; v.x += v.y*v.z; v.y += v.z*v.x; v.z += v.x*v.y; return v; }
vec3 hash3(ivec3 p, int per, int s){ p = ((p % per) + per) % per; return vec3(pcg(uvec3(p) + uvec3(s*7919))) / 4294967295.0; }
float perlin(vec3 x, int per, int s){
  ivec3 i = ivec3(floor(x)); vec3 f = fract(x), u = f*f*f*(f*(f*6.-15.)+10.); float r = 0.;
  for (int k = 0; k < 8; k++) { ivec3 o = ivec3(k&1, (k>>1)&1, k>>2); vec3 fo = vec3(o);
    vec3 g = hash3(i + o, per, s)*2.-1., w = mix(1.-u, u, fo); r += dot(g, f - fo)*w.x*w.y*w.z; }
  return r;
}
float worley(vec3 x, int per, int s){
  ivec3 i = ivec3(floor(x)); vec3 f = fract(x); float d = 9.;
  for (int a=-1;a<=1;a++) for (int b=-1;b<=1;b++) for (int c=-1;c<=1;c++) { ivec3 o = ivec3(a,b,c); vec3 q = vec3(o)+hash3(i+o,per,s)-f; d = min(d, dot(q,q)); }
  return 1. - clamp(sqrt(d), 0., 1.);
}`;

export function makeCloudNoise(renderer) {
  const N = 96;
  const rt = new THREE.WebGL3DRenderTarget(N, N, N, { depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
  const t = rt.texture;
  t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping;
  const m = pass(NOISE + /* glsl */`
    varying vec2 vUv; uniform float z;
    void main(){
      vec3 p = vec3(vUv, z);
      float pf = 0., a = .5; int f = 4;
      for (int i = 0; i < 5; i++) { pf += a*perlin(p*float(f), f, i); f *= 2; a *= .5; }
      pf = clamp(pf*1.1 + .5, 0., 1.);
      float w1 = worley(p*4., 4, 11)*.625 + worley(p*8., 8, 12)*.25 + worley(p*16., 16, 13)*.125;
      float w2 = worley(p*8., 8, 21)*.625 + worley(p*16., 16, 22)*.25 + worley(p*32., 32, 23)*.125;
      float w3 = worley(p*16., 16, 31)*.7 + worley(p*32., 32, 32)*.3;
      gl_FragColor = vec4(clamp((pf - (w1 - 1.)*-1. + 1.) * .5 + w1*.35, 0., 1.), w1, w2, w3);
    }`, { z: { value: 0 } });
  for (let i = 0; i < N; i++) { m.uniforms.z.value = (i + .5) / N; draw(renderer, m, rt, i); }
  renderer.setRenderTarget(null);
  return t;
}

// Layers: 0 rock, 1 snow, 2 grass, 3 scree.
// colour array: sqrt(albedo) rgb + height.  surface array: normal xy, roughness, ambient occlusion.
export function makeGroundMaterials(renderer, size) {
  const mk = () => {
    const rt = new THREE.WebGLArrayRenderTarget(size, size, 4, {
      depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter,
    });
    rt.texture.wrapS = rt.texture.wrapT = THREE.RepeatWrapping;
    rt.texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    return rt;
  };
  const colour = mk(), surface = mk();
  const COMMON = NOISE + /* glsl */`
    varying vec2 vUv;
    float pn(vec2 u, int f, int s){ return perlin(vec3(u*float(f), .37), f, s); }
    float fb(vec2 u, int f, int o, int s){ float a=.5, r=0.; for(int i=0;i<o;i++){ r+=a*pn(u,f,s+i); f*=2; a*=.5; } return r; }
    float rd(vec2 u, int f, int o, int s){ float a=.5, r=0.; for(int i=0;i<o;i++){ float n=1.-abs(pn(u,f,s+i))*2.; r+=a*n*n; f*=2; a*=.5; } return r; }
    vec4 vor(vec2 u, int f, int s){                     // x = distance to centre, y = distance to edge, zw = cell random
      vec2 x = u*float(f); ivec2 i = ivec2(floor(x)); vec2 q = fract(x); float a = 9., b = 9.; vec2 id = vec2(0.);
      for(int k=-1;k<=1;k++) for(int l=-1;l<=1;l++){ ivec2 o = ivec2(k,l); vec3 h = hash3(ivec3(i+o,0), f, s); float d = length(vec2(o)+h.xy-q);
        if (d<a) { b=a; a=d; id=h.yz; } else if (d<b) b=d; }
      return vec4(a, b-a, id);
    }`;
  // Pass 1 per material: its height field and two masks. One small shader each, because Windows compiles big ones slowly.
  const HEIGHTS = [
    `vec2 w = u + .03*vec2(fb(u,4,4,50), fb(u,4,4,60)); vec4 c = vor(w, 5, 3), c2 = vor(w, 13, 4);
     float facets = c.z*.42 + c2.z*.17 + (c.x*(c.w-.5))*.35, crack = smoothstep(0., .07, c.y)*.6 + smoothstep(0., .10, c2.y)*.4;
     h = facets*.75 + rd(w,5,7,9)*.42 + fb(u,20,6,30)*.55 - (1.-crack)*.10*smoothstep(-.1,.2,fb(u,3,3,33)) - .06; m1 = fb(u,4,5,200)+.5; m2 = fb(u,9,5,210)+.5;`,
    `h = .5 + fb(u,3,5,70)*.55 + .06*sin(6.2832*(u.x*9.+u.y*4.+fb(u,4,3,80)*1.6)) + fb(u,96,2,90)*.10;`,
    `h = .42 + fb(u,6,4,100)*.5 + rd(u,40,3,110)*.42 - .12 + fb(u,128,2,120)*.35; m1 = fb(u,5,5,220)+.5;`,
    `vec4 a = vor(u, 11, 130), b = vor(u, 26, 131), c = vor(u, 60, 132);
     h = max((1.-a.x*1.25)*step(.35,a.z)*(.6+.4*a.w), max((1.-b.x*1.2)*.62*step(.25,b.z), (1.-c.x)*.36)) + fb(u,40,3,140)*.14; m1 = a.w;`,
  ];
  // Pass 2: albedo, normal, roughness and occlusion, all derived from that height field.
  const m = pass(/* glsl */`
    varying vec2 vUv; uniform int layer, mode; uniform float px; uniform sampler2D tH;
    float H(vec2 u){ return texture2D(tH, u).r; }
    void main(){
      vec2 u = vUv; vec4 q = texture2D(tH, u); float h = q.r, t = q.g;
      if (mode == 0) {
        vec3 c;
        if (layer == 0) {
          c = mix(vec3(.052,.052,.056), vec3(.285,.282,.278), clamp(h*1.25 - .12 + (t-.5)*.6, 0., 1.));
          c = mix(c, c*vec3(1.14,.96,.80), smoothstep(.55,.8,t)*.7);
          c = mix(c, vec3(.21,.22,.15), smoothstep(.62,.8,q.b)*.3*smoothstep(.35,.6,h));
        } else if (layer == 1) c = mix(vec3(.72,.79,.90), vec3(.90,.92,.95), smoothstep(.2,.65,h));
        else if (layer == 2) c = mix(mix(vec3(.030,.042,.012), vec3(.125,.150,.045), h*1.05), vec3(.19,.155,.075)*(.4+h), smoothstep(.5,.78,t)*.65);
        else c = mix(vec3(.10,.088,.075), vec3(.30,.275,.245), h)*(.75+.5*t);
        gl_FragColor = vec4(sqrt(clamp(c,0.,1.)), h);
      } else {
        float k = layer==0 ? 52. : layer==1 ? 9. : layer==2 ? 20. : 26.;
        vec2 g = vec2(H(u-vec2(px,0.))-H(u+vec2(px,0.)), H(u-vec2(0.,px))-H(u+vec2(0.,px))) * k * (.00098/px) * .5;
        vec3 n = normalize(vec3(g, 1.));
        float av = 0.; for (int i=0;i<8;i++){ float a=float(i)*.7854; av += H(u+vec2(cos(a),sin(a))*.012); }
        float ao = clamp(1. - max(av/8.-h, 0.)*(layer==1?1.:3.2), .25, 1.);
        float r = layer==0 ? mix(.92,.68,h) : layer==1 ? mix(.62,.42,h) : layer==2 ? .93 : mix(.95,.78,h);
        gl_FragColor = vec4(n.xy*.5+.5, r, ao);
      }
    }`, { layer: { value: 0 }, mode: { value: 0 }, px: { value: 1 / size }, tH: { value: null } });
  const hrt = new THREE.WebGLRenderTarget(size, size, { type: renderer.extensions.has('OES_texture_float_linear') ? THREE.FloatType : THREE.HalfFloatType, depthBuffer: false, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping });
  m.uniforms.tH.value = hrt.texture;
  for (let l = 0; l < 4; l++) {
    const hp = pass(COMMON + `void main(){ vec2 u = vUv; float h = 0., m1 = .5, m2 = .5; ${HEIGHTS[l]} gl_FragColor = vec4(clamp(h,0.,1.), m1, m2, 1.); }`);
    draw(renderer, hp, hrt); hp.dispose();
    m.uniforms.layer.value = l;
    m.uniforms.mode.value = 0; draw(renderer, m, colour, l);
    m.uniforms.mode.value = 1; draw(renderer, m, surface, l);
  }
  hrt.dispose();
  renderer.setRenderTarget(null);
  return { colour: colour.texture, surface: surface.texture };
}

// A fir bough seen from above, drawn needle by needle.
export function makeBranchTexture() {
  const W = 256, H = 256, c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d');
  g.fillStyle = 'rgba(24,40,16,0.004)'; g.fillRect(0, 0, W, H);
  g.lineCap = 'round';
  let s = 5; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const needles = (x0, y0, x1, y1, len) => {
    const n = Math.hypot(x1 - x0, y1 - y0) / 1.7, a = Math.atan2(y1 - y0, x1 - x0);
    g.strokeStyle = '#3a2a18'; g.lineWidth = 2.4; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke();
    for (let i = 0; i < n; i++) for (const sd of [-1, 1]) {
      const t = i / n, x = x0 + (x1 - x0) * t, y = y0 + (y1 - y0) * t, l = len * (1 - t * .55) * (.7 + rnd() * .5);
      const b = a + sd * (.75 + rnd() * .35), k = rnd();
      g.strokeStyle = `rgb(${32 + k * 40 | 0},${58 + k * 50 | 0},${28 + k * 22 | 0})`; g.lineWidth = 1.9;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(b) * l, y + Math.sin(b) * l); g.stroke();
    }
  };
  for (let i = 0; i < 15; i++) {
    const t = i / 15, y = 250 - t * 215, l = 118 * Math.pow(1 - t, .7) * (.82 + rnd() * .25);
    for (const sd of [-1, 1]) needles(128, y, 128 + sd * l, y - l * .55, 15);
  }
  needles(128, 254, 128, 8, 16);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}
