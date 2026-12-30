// Sky, aerial perspective, volumetric clouds, bloom and tone mapping.
// Atmosphere follows Hillaire 2020 ("A Scalable and Production Ready Sky and Atmosphere Rendering Technique").
import * as THREE from 'three';
import { U, CLOUD_GLSL, WORLD, pass, draw } from './shared.js';

const ATMO = /* glsl */`
#define PI 3.14159265
const float Rg = 6360.0, Rt = 6440.0;
uniform float uHaze, uSunE; uniform sampler2D uTransLUT, uMultiLUT;
void medium(float h, out vec3 ray, out float mie, out vec3 ext){
  ray = vec3(5.802, 13.558, 33.1)*1e-3*exp(-h/8.);
  float m = exp(-h/1.2)*1e-3*uHaze; mie = 3.996*m;
  ext = ray + 8.40*m*.62 + vec3(.650, 1.881, .085)*1e-3*max(0., 1.-abs(h-25.)/15.);
}
float raySphere(float r, float mu, float R){ float d = r*r*(mu*mu-1.) + R*R; if (d < 0.) return -1.; float s = sqrt(d), a = -r*mu-s, b = -r*mu+s; return a > 0. ? a : b > 0. ? b : -1.; }
vec2 transUV(float r, float mu){
  float H = sqrt(Rt*Rt-Rg*Rg), rho = sqrt(max(0., r*r-Rg*Rg)), d = max(0., -r*mu + sqrt(max(0., r*r*(mu*mu-1.)+Rt*Rt)));
  float a = Rt-r, b = rho+H; return vec2((d-a)/(b-a), rho/H);
}
vec3 sunTrans(float r, float mu){                       // sunlight left after crossing the air, zero below the horizon
  float hor = -sqrt(max(0., 1.-(Rg/r)*(Rg/r)));
  return textureLod(uTransLUT, transUV(r, mu), 0.).rgb*smoothstep(-.012, .012, mu-hor);
}
vec3 multi(float h, float mu){ return textureLod(uMultiLUT, vec2(mu*.5+.5, clamp(h/(Rt-Rg),0.,1.))*(31./32.)+.5/32., 0.).rgb; }
float phR(float c){ return 3./(16.*PI)*(1.+c*c); }
float phM(float c){ const float g = .78; return 3./(8.*PI)*((1.-g*g)*(1.+c*c))/((2.+g*g)*pow(1.+g*g-2.*g*c, 1.5)); }
`;
const SKYFETCH = /* glsl */`
uniform sampler2D uSkyLUT;
vec3 skyColor(vec3 d){
  float el = asin(clamp(d.y,-1.,1.)), v = .5+.5*sign(el)*sqrt(abs(el)/(PI*.5));
  vec2 s = normalize(uSunDir.xz), q = normalize(d.xz+vec2(1e-5,0.));
  float u = acos(clamp(dot(s,q),-1.,1.))/PI;
  return textureLod(uSkyLUT, vec2(u*(255./256.)+.5/256., v), 0.).rgb;
}`;
const DEPTH = /* glsl */`
uniform sampler2D tDepth; uniform mat4 uProjInv, uCamW; uniform vec2 uNF; uniform vec3 uCamPos;
float viewZ(float d){ return uNF.x*uNF.y/((uNF.y-uNF.x)*d - uNF.y); }
vec3 viewRay(vec2 uv){ vec4 v = uProjInv*vec4(uv*2.-1., 1., 1.); return v.xyz/v.w; }      // not normalised
float ign(vec2 p){ return fract(52.9829189*fract(dot(p, vec2(.06711056,.00583715)))); }
`;
const AERIAL = /* glsl */`
uniform sampler2D uSunShadow;
void aerial(vec3 ro, vec3 rd, float dist, float jit, out vec3 L, out vec3 T){
  const int N = 10; float c = dot(rd, uSunDir), pr = phR(c), pm = phM(c); L = vec3(0.); T = vec3(1.); float t0 = 0.;
  for (int i = 0; i < N; i++) {
    float f = (float(i)+1.)/float(N), t1 = dist*f*f, dt = (t1-t0)*.001; vec3 p = ro + rd*mix(t0, t1, jit); t0 = t1;
    float h = max(p.y,0.)*.001; vec3 ray, ext; float mie; medium(h, ray, mie, ext);
    vec3 st = exp(-ext*dt), sT = sunTrans(Rg+h, uSunDir.y);
    float vis = smoothstep(-60., 60., p.y - textureLod(uSunShadow, p.xz/${WORLD}., 0.).r);
    vec3 S = sT*vis*(ray*pr + mie*pm) + multi(h, uSunDir.y)*(ray+mie);
    L += T*S*(1.-st)/ext; T *= st;
  }
  L *= uSunE;
}`;

export class Atmosphere {
  constructor(renderer) {
    this.r = renderer;
    const lut = (w, h) => new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, depthBuffer: false });
    this.trans = lut(256, 64); this.multi = lut(32, 32); this.sky = lut(256, 160);
    U.uTransLUT.value = this.trans.texture; U.uMultiLUT.value = this.multi.texture; U.uSkyLUT.value = this.sky.texture;
    const noLut = { ...U, uTransLUT: { value: null } }, noMulti = { ...U, uMultiLUT: { value: null } };

    draw(renderer, pass(ATMO + /* glsl */`varying vec2 vUv; void main(){
      vec2 q = (gl_FragCoord.xy-.5)/vec2(255.,63.);
      float H = sqrt(Rt*Rt-Rg*Rg), rho = H*q.y, r = sqrt(rho*rho+Rg*Rg), a = Rt-r, d = a+q.x*(rho+H-a), mu = d==0.?1.:clamp((H*H-rho*rho-d*d)/(2.*r*d),-1.,1.);
      vec3 o = vec3(0.); float dt = d/60.;
      for (int i=0;i<60;i++){ float t=(float(i)+.5)*dt, h = sqrt(r*r+t*t+2.*r*mu*t)-Rg; vec3 a1,e; float m; medium(max(h,0.),a1,m,e); o += e*dt; }
      gl_FragColor = vec4(exp(-o),1.); }`, noLut), this.trans);

    draw(renderer, pass(ATMO + /* glsl */`varying vec2 vUv; void main(){
      vec2 q = (gl_FragCoord.xy-.5)/31.; float mus = q.x*2.-1., r = Rg+.01+q.y*(Rt-Rg-.02); vec3 sun = vec3(sqrt(max(0.,1.-mus*mus)), mus, 0.);
      vec3 L2 = vec3(0.), F = vec3(0.);
      for (int i=0;i<64;i++){ float z = 1.-(float(i)+.5)/32., a = float(i)*2.39996; vec3 d = vec3(sqrt(1.-z*z)*cos(a), z, sqrt(1.-z*z)*sin(a));
        float tg = raySphere(r,d.y,Rg), tt = raySphere(r,d.y,Rt), tm = tg>0.?tg:tt, dt = tm/20.; vec3 T = vec3(1.);
        for (int k=0;k<20;k++){ vec3 p = vec3(0.,r,0.)+d*(float(k)+.5)*dt; float rr = length(p), h = max(rr-Rg,0.), mu = dot(p,sun)/rr; vec3 ray,e; float m; medium(h,ray,m,e);
          vec3 st = exp(-e*dt), S = (ray+m)/e*(1.-st); L2 += T*S*sunTrans(rr,mu)/(4.*PI); F += T*S; T *= st; }
        if (tg>0.) { vec3 p = vec3(0.,r,0.)+d*tg; float mu = dot(normalize(p),sun); L2 += T*sunTrans(Rg,mu)*max(mu,0.)*.3/PI; } }
      L2 /= 64.; F /= 64.; gl_FragColor = vec4(L2/(1.-F),1.); }`, noMulti), this.multi);

    this.skyPass = pass(ATMO + /* glsl */`varying vec2 vUv; uniform vec3 uSunDir, uCamPos; void main(){
      float u = clamp((gl_FragCoord.x-.5)/255.,0.,1.), az = u*PI, v = vUv.y*2.-1., el = sign(v)*v*v*PI*.5;
      vec3 d = vec3(cos(el)*cos(az), sin(el), cos(el)*sin(az)), sun = vec3(length(uSunDir.xz), uSunDir.y, 0.);
      float r = Rg+max(uCamPos.y,5.)*.001, tg = raySphere(r,d.y,Rg), tt = raySphere(r,d.y,Rt), tm = tg>0.?tg:tt; vec3 L = vec3(0.), T = vec3(1.);
      float c = dot(d,sun), pr = phR(c), pm = phM(c), t0 = 0.;
      for (int i=0;i<36;i++){ float f=(float(i)+1.)/36., t1 = tm*f*f, dt=t1-t0; vec3 p = vec3(0.,r,0.)+d*mix(t0,t1,.4); t0=t1;
        float rr = length(p), h = max(rr-Rg,0.), mu = dot(p,sun)/rr; vec3 ray,e; float m; medium(h,ray,m,e); vec3 st = exp(-e*dt);
        L += T*(sunTrans(rr,mu)*(ray*pr+m*pm)+multi(h,mu)*(ray+m))*(1.-st)/e; T *= st; }
      gl_FragColor = vec4(L*uSunE,1.); }`, U);

    // Sky dome used only to light the scene (image-based lighting).
    this.envScene = new THREE.Scene();
    this.envScene.add(new THREE.Mesh(new THREE.SphereGeometry(10, 48, 32), new THREE.ShaderMaterial({
      side: THREE.BackSide, uniforms: U, toneMapped: false, depthWrite: false, vertexShader: 'varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: ATMO + 'uniform vec3 uSunDir;' + SKYFETCH + `varying vec3 d; void main(){ vec3 n = normalize(d);
        vec3 g = vec3(.10,.11,.08)*(sunTrans(Rg+.3,uSunDir.y)*max(uSunDir.y,0.)*uSunE/PI*.7 + skyColor(vec3(0.,1.,.01))*.8);
        gl_FragColor = vec4(mix(g, skyColor(normalize(vec3(n.x,max(n.y,.01),n.z))), smoothstep(-.06,.03,n.y)),1.); }`,
    })));
    this.pmrem = new THREE.PMREMGenerator(renderer);

    this.cam = {
      tDepth: { value: null }, uProjInv: { value: new THREE.Matrix4() }, uCamW: { value: new THREE.Matrix4() }, uNF: { value: new THREE.Vector2() },
      uFrame: { value: 0 }, uPrevVP: { value: new THREE.Matrix4() }, uSteps: { value: 48 },
    };
    const CU = { ...U, ...this.cam };
    const HEAD = 'precision highp sampler3D; varying vec2 vUv; uniform vec3 uSunDir; uniform float uTime, uCover, uFrame; uniform vec2 uWind; uniform sampler3D uNoise3D;\n';

    this.cloudPass = pass(HEAD + ATMO + SKYFETCH + DEPTH + AERIAL + CLOUD_GLSL + /* glsl */`
      uniform int uSteps; uniform vec2 uFull;
      float hg(float c, float g){ return (1.-g*g)/(4.*PI*pow(1.+g*g-2.*g*c,1.5)); }
      void main(){
        float d = texelFetch(tDepth, min(ivec2(gl_FragCoord.xy)*2, ivec2(uFull)-1), 0).r;
        vec3 vr = viewRay(vUv), rd = normalize(mat3(uCamW)*vr), ro = uCamPos;
        float tMax = d >= 1. ? 38000. : -viewZ(d)*length(vr)/-vr.z;
        float a = (CLOUD_LO-ro.y)/rd.y, b = (CLOUD_HI-ro.y)/rd.y, t0 = max(0., min(a,b)), t1 = min(max(a,b), tMax);
        if (abs(rd.y) < 1e-4) { t0 = 0.; t1 = ro.y>CLOUD_LO && ro.y<CLOUD_HI ? tMax : -1.; }
        gl_FragColor = vec4(0.,0.,0.,1.);
        if (t1 <= t0) return;
        t1 = min(t1, t0 + 11000.);
        float n = float(uSteps), dt = (t1-t0)/n, jit = fract(ign(gl_FragCoord.xy)+uFrame*.61803), t = t0+dt*jit;
        float c = dot(rd,uSunDir), T = 1., wt = 0., wd = 0.; vec3 L = vec3(0.);
        vec3 sunL = sunTrans(Rg+2.4, uSunDir.y)*uSunE;
        vec3 amb = skyColor(vec3(0.,1.,.01))*.75 + skyColor(normalize(vec3(-uSunDir.x,.25,-uSunDir.z)))*.45 + sunL*.012;
        float p1 = mix(hg(c,.72), hg(c,-.22), .38), p2 = mix(hg(c,.36), hg(c,-.1), .4), p3 = .0796;
        for (int i = 0; i < uSteps; i++) {
          vec3 p = ro+rd*t; float de = cloudDensity(p, true);
          if (de > .002) {
            float od = 0., s = 45.;
            for (int k = 0; k < 5; k++) { od += cloudDensity(p + uSunDir*s, k < 2)*s*.9; s *= 1.85; }
            od *= .055; float h = remap01(p.y, CLOUD_LO, CLOUD_HI), ext = de*.055;
            vec3 S = sunL*(exp(-od)*p1 + .55*exp(-od*.32)*p2 + .32*exp(-od*.1)*p3)*mix(1., 1.-exp(-de*14.), .45) + amb*.30*mix(.45,1.,h);
            float st = exp(-ext*dt); L += T*S*(1.-st); wt += T*(1.-st)*t; wd += T*(1.-st); T *= st;
            if (T < .015) { T = 0.; break; }
          }
          t += dt;
        }
        if (wd > 0.) {
          float md = wt/wd; vec3 al, at; aerial(ro, rd, md, .5, al, at);
          float fade = 1.-smoothstep(22000., 36000., md);
          L = (L*at + al*(1.-T))*fade; T = mix(1., T, fade);
        }
        gl_FragColor = vec4(L, T);
      }`, { ...CU, uFull: { value: new THREE.Vector2() } });

    this.resolvePass = pass(HEAD + DEPTH + /* glsl */`uniform sampler2D tCur, tHist; uniform mat4 uPrevVP; uniform float uKeep;
      void main(){
        ivec2 q = ivec2(gl_FragCoord.xy), mx = textureSize(tCur,0)-1; vec4 c = texelFetch(tCur,q,0), lo = c, hi = c, av = c;
        for (int j=-1;j<=1;j++) for (int i=-1;i<=1;i++) if (i!=0||j!=0) { vec4 s = texelFetch(tCur,clamp(q+ivec2(i,j),ivec2(0),mx),0); lo=min(lo,s); hi=max(hi,s); av+=s; }
        vec3 rd = normalize(mat3(uCamW)*viewRay(vUv)); float t = rd.y > .02 && uCamPos.y < 1900. ? min((1900.-uCamPos.y)/rd.y, 15000.) : 7000.;
        vec4 pp = uPrevVP*vec4(uCamPos+rd*t, 1.); vec2 uv = pp.xy/pp.w*.5+.5;
        float k = uKeep*(pp.w>0. && all(greaterThan(uv,vec2(0.))) && all(lessThan(uv,vec2(1.))) ? 1. : 0.);
        vec4 m = av/9., e = (hi-lo)*.25;
        gl_FragColor = mix(mix(c, m, .25), clamp(texture2D(tHist, uv), lo-e, hi+e), k);
      }`, { ...CU, tCur: { value: null }, tHist: { value: null }, uKeep: { value: 0 } });

    this.compPass = pass(HEAD + ATMO + SKYFETCH + DEPTH + AERIAL + /* glsl */`
      uniform sampler2D tScene, tCloud;
      void main(){
        float d = texelFetch(tDepth, ivec2(gl_FragCoord.xy), 0).r; vec3 vr = viewRay(vUv), rd = normalize(mat3(uCamW)*vr), c;
        if (d >= 1.) {
          c = skyColor(rd); float m = dot(rd,uSunDir);
          c += sunTrans(Rg+max(uCamPos.y,5.)*.001, uSunDir.y)*uSunE*(smoothstep(.99994,.99997,m)*900. + pow(max(m,0.),1800.)*3.)*smoothstep(-.01,.0,rd.y);
        } else {
          vec3 L, T; aerial(uCamPos, rd, -viewZ(d)*length(vr)/-vr.z, .3+.4*ign(gl_FragCoord.xy), L, T);
          c = texelFetch(tScene, ivec2(gl_FragCoord.xy), 0).rgb*T + L;
        }
        // depth-aware upsampling keeps mountain and helicopter edges clean against the half-size clouds
        ivec2 sz = textureSize(tCloud,0), b = ivec2(floor(gl_FragCoord.xy*.5-.5)); vec2 f = fract(gl_FragCoord.xy*.5-.5);
        float z = d>=1.?-4e4:viewZ(d); vec4 cl = vec4(0.); float w = 0.;
        for (int k=0;k<4;k++){ ivec2 o = ivec2(k&1,k>>1), q = clamp(b+o,ivec2(0),sz-1); float dq = texelFetch(tDepth, min(q*2, textureSize(tDepth,0)-1), 0).r, zq = dq>=1.?-4e4:viewZ(dq);
          float ww = (o.x==1?f.x:1.-f.x)*(o.y==1?f.y:1.-f.y)/(.002+abs(zq-z)/abs(z)) + 1e-5; cl += texelFetch(tCloud,q,0)*ww; w += ww; }
        cl /= w; gl_FragColor = vec4(c*cl.a + cl.rgb, 1.);
      }`, { ...CU, tScene: { value: null }, tCloud: { value: null } });

    this.down = pass(/* glsl */`varying vec2 vUv; uniform sampler2D t; uniform float first; uniform vec2 px;
      void main(){ vec3 c = texture2D(t,vUv).rgb*4.; for(int i=0;i<4;i++) c += texture2D(t, vUv+px*vec2(i<2?-1.:1., (i&1)==0?-1.:1.)).rgb;
        c /= 8.; if (first>.5) { c = min(c, vec3(60.)); float l = max(c.r,max(c.g,c.b)); c *= smoothstep(1.6,5.,l); } gl_FragColor = vec4(c,1.); }`,
      { t: { value: null }, first: { value: 0 }, px: { value: new THREE.Vector2() } });
    this.up = pass(/* glsl */`varying vec2 vUv; uniform sampler2D t; uniform vec2 px;
      void main(){ vec3 c = vec3(0.); for(int j=-1;j<=1;j++) for(int i=-1;i<=1;i++) c += texture2D(t, vUv+px*vec2(i,j)).rgb*float((2-abs(i))*(2-abs(j))); gl_FragColor = vec4(c/16.,1.); }`,
      { t: { value: null }, px: { value: new THREE.Vector2() } }, { blending: THREE.AdditiveBlending, transparent: true });
    this.finalPass = pass(/* glsl */`varying vec2 vUv; uniform sampler2D t, tB; uniform float uExp, uHurt, uTime;
      vec3 agx(vec3 v){ v = mat3(.842479062253094,.0423282422610123,.0423756549057051, .0784335999999992,.878468636469772,.0784336, .0792237451477643,.0791661274605434,.879142973793104)*v;
        v = clamp(log2(max(v,1e-10)),-12.47393,4.026069); v = (v+12.47393)/16.5; vec3 x2=v*v, x4=x2*x2;
        v = 15.5*x4*x2-40.14*x4*v+31.96*x4-6.868*x2*v+.4298*x2+.1191*v-.00232;
        float l = dot(v,vec3(.2126,.7152,.0722)); v = pow(max(v,0.),vec3(1.22)); v = l + 1.28*(v-l);
        return mat3(1.19687900512017,-.0528968517574562,-.0529716355144438, -.0980208811401368,1.15190312990417,-.0980434501171241, -.0990297440797205,-.0989611768448433,1.15107367264116)*v; }
      void main(){ vec3 c = texture2D(t,vUv).rgb + texture2D(tB,vUv).rgb*.16; vec2 q = vUv-.5;
        c = agx(max(c,0.)*uExp*(1.-dot(q,q)*.45)); c = mix(c, vec3(.5,.02,.01), clamp(uHurt*dot(q,q)*3.2,0.,.75));
        c += (fract(52.98*fract(dot(gl_FragCoord.xy,vec2(.0671,.00584))+uTime))-.5)/255.; gl_FragColor = vec4(c,1.); }`,
      { t: { value: null }, tB: { value: null }, uExp: { value: .42 }, uHurt: { value: 0 }, uTime: U.uTime });
    this.prevVP = new THREE.Matrix4(); this.frame = 0; this.samples = 4;
  }

  free() { for (const k of ['main', 'comp', 'over', 'cur', 'hA', 'hB']) if (this[k]) { this[k].depthTexture?.dispose(); this[k].dispose(); } this.mips?.forEach(m => m.dispose()); }
  setSize(w, h, samples) {
    this.free();
    const H = THREE.HalfFloatType, w2 = Math.ceil(w / 2), h2 = Math.ceil(h / 2), o = { type: H, depthBuffer: false };
    this.main = new THREE.WebGLRenderTarget(w, h, { type: H, samples, depthTexture: new THREE.DepthTexture(w, h, THREE.FloatType) });
    this.comp = new THREE.WebGLRenderTarget(w, h, o);
    this.over = new THREE.WebGLRenderTarget(w, h, { type: H, samples });
    this.cur = new THREE.WebGLRenderTarget(w2, h2, o); this.hA = new THREE.WebGLRenderTarget(w2, h2, o); this.hB = new THREE.WebGLRenderTarget(w2, h2, o);
    this.mips = []; for (let i = 0, a = w2, b = h2; i < 6; i++) { this.mips.push(new THREE.WebGLRenderTarget(a, b, o)); a = Math.max(2, a >> 1); b = Math.max(2, b >> 1); }
    this.cloudPass.uniforms.uFull.value.set(w, h); this.w = w; this.h = h; this.frame = 0;
  }

  // After the sun moves: sky, ambient light, and the colour of direct sunlight.
  relight(scene, light) {
    draw(this.r, this.skyPass, this.sky); this.r.setRenderTarget(null);
    const old = this.env; this.env = this.pmrem.fromScene(this.envScene, 0, .1, 100); scene.environment = this.env.texture; old?.dispose();
    const b = new Float32Array(4), t = new THREE.WebGLRenderTarget(1, 1, { type: THREE.FloatType, depthBuffer: false });
    draw(this.r, pass(ATMO + 'uniform vec3 uSunDir; void main(){ gl_FragColor = vec4(sunTrans(Rg+.4,uSunDir.y),1.); }', U), t);
    this.r.readRenderTargetPixels(t, 0, 0, 1, 1, b); this.r.setRenderTarget(null); t.dispose();
    light.color.setRGB(b[0], b[1], b[2]); light.intensity = U.uSunE.value; this.sunColor = light.color.clone().multiplyScalar(U.uSunE.value);
    this.frame = 0;
  }

  // The cockpit: drawn on its own (short near plane, own depth) and laid over the world.
  drawOverlay(o) {
    const r = this.r, old = r.getClearColor(new THREE.Color()), oa = r.getClearAlpha();
    r.setClearColor(0x000000, 0); r.setRenderTarget(this.over); r.clear(); r.render(o.scene, o.camera); r.setClearColor(old, oa);
    this.overPass ||= pass('varying vec2 vUv; uniform sampler2D t; void main(){ gl_FragColor = texture2D(t, vUv); }', { t: { value: null } },
      { transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor });
    this.overPass.uniforms.t.value = this.over.texture; draw(r, this.overPass, this.comp);
  }
  render(scene, camera, particles, overlay) {
    const r = this.r, c = this.cam;
    U.uCamPos.value.copy(camera.position);
    draw(r, this.skyPass, this.sky);
    r.setRenderTarget(this.main); r.clear(); r.render(scene, camera);
    c.tDepth.value = this.main.depthTexture; c.uProjInv.value.copy(camera.projectionMatrixInverse); c.uCamW.value.copy(camera.matrixWorld);
    c.uNF.value.set(camera.near, camera.far); c.uFrame.value = this.frame % 64; c.uPrevVP.value.copy(this.prevVP);
    draw(r, this.cloudPass, this.cur);
    const u = this.resolvePass.uniforms; u.tCur.value = this.cur.texture; u.tHist.value = this.hA.texture; u.uKeep.value = this.frame ? .9 : 0;
    draw(r, this.resolvePass, this.hB); [this.hA, this.hB] = [this.hB, this.hA];
    this.compPass.uniforms.tScene.value = this.main.texture; this.compPass.uniforms.tCloud.value = this.hA.texture;
    draw(r, this.compPass, this.comp);
    const ac = r.autoClear; r.autoClear = false;
    particles.setDepth(c, this.w, this.h); r.setRenderTarget(this.comp); r.render(particles.scene, camera); r.autoClear = ac;
    if (overlay) { this.drawOverlay(overlay); this.overUsed = true; } else if (this.overUsed) { this.over.dispose(); this.overUsed = false; }
    let src = this.comp;
    this.mips.forEach((m, i) => { const d = this.down.uniforms; d.t.value = src.texture; d.first.value = i ? 0 : 1; d.px.value.set(1 / src.width, 1 / src.height); draw(r, this.down, m); src = m; });
    for (let i = this.mips.length - 1; i > 0; i--) { const d = this.up.uniforms, m = this.mips[i]; d.t.value = m.texture; d.px.value.set(1 / m.width, 1 / m.height); draw(r, this.up, this.mips[i - 1]); }
    const f = this.finalPass.uniforms; f.t.value = this.comp.texture; f.tB.value = this.mips[0].texture; draw(r, this.finalPass, null);
    this.prevVP.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); this.frame++;
  }
}
