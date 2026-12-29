// GPU particles: the CPU only writes a birth record; position, drag, wind, turbulence, size and colour over the
// particle's whole life are evaluated in the vertex shader. Also ambient snowfall and tracer streaks.
import * as THREE from 'three';
import { U } from './shared.js';

const CAP = 20000, SNOW = 9000, STREAKS = 400;
export const SMOKE = 0, FIRE = 1, SPARK = 2, DUST = 3, FLASH = 4;

const SOFT = /* glsl */`uniform sampler2D tDepth; uniform vec2 uNF, uRes; varying float vZ;
  float soft(float range){ float d = texture2D(tDepth, gl_FragCoord.xy/uRes).r; float z = uNF.x*uNF.y/((uNF.y-uNF.x)*d-uNF.y); return clamp((vZ - z)/range, 0., 1.); }`;
const premul = { transparent: true, depthTest: false, depthWrite: false, toneMapped: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, side: THREE.DoubleSide };

export class Particles {
  constructor() {
    this.scene = new THREE.Scene(); this.scene.matrixWorldAutoUpdate = true;
    this.u = { ...U, tDepth: { value: null }, uNF: { value: new THREE.Vector2() }, uRes: { value: new THREE.Vector2() }, uSunCol: { value: new THREE.Color(5, 5, 5) }, uSnowAmt: { value: 0 } };
    const quad = () => { const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); return g; };
    const g = quad(); this.a = [];
    for (let i = 0; i < 4; i++) { const b = new THREE.InstancedBufferAttribute(new Float32Array(CAP * 4), 4).setUsage(THREE.DynamicDrawUsage); g.setAttribute('a' + i, b); this.a.push(b); }
    this.a[0].array.fill(-1e6); g.instanceCount = CAP; this.head = 0; this.start = 0; this.count = 0;
    const mat = new THREE.ShaderMaterial({
      ...premul, uniforms: this.u,
      vertexShader: /* glsl */`attribute vec4 a0,a1,a2,a3; uniform float uTime; uniform vec2 uWind; varying vec2 vUv; varying vec4 vC; varying float vZ, vK, vA, vS;
        void main(){
          float t = uTime - a0.w, k = a2.z; vK = k; vA = t/a1.w; vS = a2.w; vUv = position.xy; vC = a3;
          if (t < 0. || vA >= 1.) { gl_Position = vec4(2.,2.,2.,1.); return; }
          float drag = k==0.?1.3:k==1.?2.6:k==2.?.7:k==3.?1.1:4., grav = k==0.?1.6:k==1.?3.5:k==2.?-9.8:k==3.?-.25:0.;
          float e = (1.-exp(-drag*t))/drag;
          vec3 p = a0.xyz + a1.xyz*e + vec3(0.,grav,0.)*(k==2.?.5*t*t:t*t/(1.+t*.8));
          float s = a2.w*37., amp = (k==2.?.1:.9)*t;
          p += amp*vec3(sin(p.y*.31+s+t*.9)+.5*sin(p.z*.73+s*2.), .5*sin(p.x*.37+s*1.7), cos(p.x*.29-s+t*.7)+.5*cos(p.y*.67+s));
          if (k != 2.) p.xz += uWind*t*.28;
          float size = mix(a2.x, a2.y, 1.-pow(1.-vA, k==0.||k==3.?2.2:1.6));
          vec4 mv = viewMatrix*vec4(p,1.);
          if (k == 2.) { vec3 v = a1.xyz*exp(-drag*t)+vec3(0.,-9.8*t,0.); vec2 d = (viewMatrix*vec4(v,0.)).xy; float l = length(d)+1e-4; d /= l;
            mv.xy += d*position.y*size*(1.+l*.05) + vec2(-d.y,d.x)*position.x*size*.35; }
          else { float r = s + t*(fract(s)-.5)*.9; mv.xy += mat2(cos(r),sin(r),-sin(r),cos(r))*position.xy*size; }
          vZ = mv.z; gl_Position = projectionMatrix*mv;
        }`,
      fragmentShader: SOFT + /* glsl */`varying vec2 vUv; varying vec4 vC; varying float vK, vA, vS; uniform sampler3D uNoise3D; uniform vec3 uSunCol;
        void main(){
          float r = length(vUv); if (r > 1.) discard; float n = texture(uNoise3D, vec3(vUv*.22+vS*7., vS*3.+vA*.25)).g, n2 = texture(uNoise3D, vec3(vUv*.6+vS*5., vS+vA*.4)).b;
          float body = smoothstep(1., .15, r + (.62-n)*.9 + (.6-n2)*.35);
          if (vK == 2.) { float f = (1.-r)*(1.-r)*(1.-vA); gl_FragColor = vec4(vC.rgb*f*vC.a*26.*soft(.5), 0.); return; }
          if (vK == 4.) { float f = pow(1.-r,2.5)*(1.-vA); gl_FragColor = vec4(vC.rgb*f*vC.a*40.*soft(3.), 0.); return; }
          if (vK == 1.) { float h = body*(1.-vA); vec3 c = mix(vec3(1.,.10,.01), vec3(1.,.72,.26), smoothstep(.15,.8,h)); 
            float a = body*smoothstep(1.,.5,vA)*soft(2.); gl_FragColor = vec4(c*h*h*32.*vC.a*soft(2.), a*.55); return; }
          float a = body*vC.a*smoothstep(0.,.06,vA)*pow(1.-vA,1.4)*soft(3.);
          vec3 lit = vC.rgb*(uSunCol*(.10+.16*clamp(.5+vUv.y*.6+(n-.5),0.,1.)) + vec3(.35,.45,.6)*.55);
          gl_FragColor = vec4(lit*a, a);
        }`,
    });
    const m = new THREE.Mesh(g, mat); m.frustumCulled = false; this.scene.add(m);

    // Snowfall: a box of flakes that wraps around the camera, entirely in the shader.
    const sg = quad(), seeds = new Float32Array(SNOW * 3); for (let i = 0; i < seeds.length; i++) seeds[i] = Math.random();
    sg.setAttribute('seed', new THREE.InstancedBufferAttribute(seeds, 3)); sg.instanceCount = SNOW;
    this.snow = new THREE.Mesh(sg, new THREE.ShaderMaterial({
      ...premul, uniforms: this.u,
      vertexShader: /* glsl */`attribute vec3 seed; uniform float uTime; uniform vec2 uWind; varying vec2 vUv; varying float vZ, vF;
        void main(){ vUv = position.xy; vec3 B = vec3(90.,60.,90.), p = seed*B; p.y -= uTime*(1.6+seed.x*1.6); p.xz += uWind*uTime*.45 + vec2(sin(uTime*.8+seed.y*40.), cos(uTime*.7+seed.z*40.))*1.2;
          p = mod(p - cameraPosition, B) - B*.5; vF = 1.-smoothstep(.6,1.,length(p/B)*2.); vec4 mv = viewMatrix*vec4(p+cameraPosition,1.); vF *= smoothstep(2.,8.,-mv.z);
          mv.xy += position.xy*(.035+.05*seed.z); vZ = mv.z; gl_Position = projectionMatrix*mv; }`,
      fragmentShader: SOFT + `varying vec2 vUv; varying float vF; uniform float uSnowAmt; uniform vec3 uSunCol;
        void main(){ float a = smoothstep(1.,.2,length(vUv))*vF*uSnowAmt*soft(.5); gl_FragColor = vec4((uSunCol*.16+vec3(.3,.36,.45))*a, a*.9); }`,
    }));
    this.snow.frustumCulled = false; this.scene.add(this.snow);

    // Streaks: glowing lines from A to B, for tracers and drone bolts.
    const tg = quad(); this.s = ['sA', 'sB', 'sC'].map(n => { const b = new THREE.InstancedBufferAttribute(new Float32Array(STREAKS * 4), 4).setUsage(THREE.DynamicDrawUsage); tg.setAttribute(n, b); return b; });
    this.sg = tg; tg.instanceCount = 0;
    const st = new THREE.Mesh(tg, new THREE.ShaderMaterial({
      ...premul, uniforms: this.u,
      vertexShader: /* glsl */`attribute vec4 sA, sB, sC; varying vec2 vUv; varying vec4 vC; varying float vZ;
        void main(){ vUv = position.xy; vC = sC; vec4 a = viewMatrix*vec4(sA.xyz,1.), b = viewMatrix*vec4(sB.xyz,1.); a.z = min(a.z,-.6); b.z = min(b.z,-.6);
          vec2 pa = a.xy/-a.z, pb = b.xy/-b.z, d = pb-pa; d = length(d)>1e-5?normalize(d):vec2(0.,1.); vec4 m = position.y>0.?b:a; float w = max(sA.w, -m.z*.0011);
          m.xy += (vec2(-d.y,d.x)*position.x + d*position.y)*w; vZ = m.z; gl_Position = projectionMatrix*m; }`,
      fragmentShader: SOFT + `varying vec2 vUv; varying vec4 vC; void main(){ float f = pow(max(0.,1.-abs(vUv.x)),2.); gl_FragColor = vec4(mix(vC.rgb, vec3(1.), f*f*.5)*f*vC.a*soft(.4), 0.); }`,
    }));
    st.frustumCulled = false; this.scene.add(st);
  }
  setDepth(c, w, h) { this.u.tDepth.value = c.tDepth.value; this.u.uNF.value.copy(c.uNF.value); this.u.uRes.value.set(w, h); }

  emit(kind, x, y, z, vx, vy, vz, life, s0, s1, r, g, b, a) {
    const i = this.head * 4, [A, B, C, D] = this.a.map(q => q.array);
    A[i] = x; A[i + 1] = y; A[i + 2] = z; A[i + 3] = U.uTime.value;
    B[i] = vx; B[i + 1] = vy; B[i + 2] = vz; B[i + 3] = life;
    C[i] = s0; C[i + 1] = s1; C[i + 2] = kind; C[i + 3] = Math.random();
    D[i] = r; D[i + 1] = g; D[i + 2] = b; D[i + 3] = a;
    this.head = (this.head + 1) % CAP; this.count++;
  }
  flush() {                                   // upload only the records written since the last frame
    if (!this.count) return;
    for (const b of this.a) {
      b.clearUpdateRanges();
      if (this.count >= CAP) b.addUpdateRange(0, CAP * 4);
      else if (this.start + this.count <= CAP) b.addUpdateRange(this.start * 4, this.count * 4);
      else { b.addUpdateRange(this.start * 4, (CAP - this.start) * 4); b.addUpdateRange(0, this.head * 4); }
      b.needsUpdate = true;
    }
    this.start = this.head; this.count = 0;
  }
  streaks(list) {
    let n = 0; const [A, B, C] = this.s.map(q => q.array);
    for (const s of list) { if (n >= STREAKS) break; const i = n++ * 4; A[i] = s.a.x; A[i + 1] = s.a.y; A[i + 2] = s.a.z; A[i + 3] = s.w; B[i] = s.b.x; B[i + 1] = s.b.y; B[i + 2] = s.b.z; C[i] = s.c[0]; C[i + 1] = s.c[1]; C[i + 2] = s.c[2]; C[i + 3] = 1; }
    this.sg.instanceCount = n; for (const b of this.s) b.needsUpdate = true;
  }

  explosion(p, k = 1, v) {
    const R = (a) => (Math.random() - .5) * 2 * a, vx = v ? v.x * .4 : 0, vy = v ? v.y * .4 : 0, vz = v ? v.z * .4 : 0;
    this.emit(FLASH, p.x, p.y, p.z, 0, 0, 0, .22, 5 * k, 13 * k, 1, .72, .4, 1);
    for (let i = 0; i < 26 * k; i++) this.emit(FIRE, p.x + R(k), p.y + R(k), p.z + R(k), vx + R(22 * k), vy + R(22 * k), vz + R(22 * k), .5 + Math.random() * .7, 1.2 * k, 4.2 * k, 1, 1, 1, 1);
    for (let i = 0; i < 24 * k; i++) { const g = .05 + Math.random() * .08; this.emit(SMOKE, p.x + R(k), p.y + R(k), p.z + R(k), vx + R(13 * k), vy + R(10 * k) + 3, vz + R(13 * k), 2 + Math.random() * 3.5, 1.6 * k, 8 * k, g, g, g, .75); }
    for (let i = 0; i < 60 * k; i++) this.emit(SPARK, p.x, p.y, p.z, vx + R(48), vy + R(48) + 8, vz + R(48), .5 + Math.random() * 1.3, .10, .06, 1, .55, .18, 1);
  }
}
