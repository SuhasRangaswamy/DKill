// The ground: a quadtree of grid patches whose detail follows the camera, displaced on the GPU by the heightmap.
import * as THREE from 'three';
import { WORLD, WATER, U, patch, pass, draw, clamp } from './shared.js';
import { BORE } from './roadplan.js';


const N = 2048, CELL = WORLD / N, M = N - 1, LEAF = 128, GRID = 32, LEVELS = 8, R = 4.8, MAXP = 1400;

export class Terrain {
  constructor(renderer, scene, data, ground) {
    this.h = data.height; this.attr = data.attr; this.pads = data.pads; this.tunnels = data.tunnels || []; this.roads = null;
    const tex = (a, fmt, type) => {
      const t = new THREE.DataTexture(a, N, N, fmt, type);
      t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearFilter;
      return t;
    };
    const fl = renderer.extensions.has('OES_texture_float_linear');           // many phones cannot smooth 32-bit textures
    U.uHeight.value = fl ? tex(this.h, THREE.RedFormat, THREE.FloatType) : tex(Uint16Array.from(this.h, THREE.DataUtils.toHalfFloat), THREE.RedFormat, THREE.HalfFloatType);
    U.uHeight.value.needsUpdate = true;
    const at = U.uAttr.value = tex(this.attr, THREE.RGBAFormat, THREE.UnsignedByteType);
    at.generateMipmaps = true; at.minFilter = THREE.LinearMipmapLinearFilter; at.anisotropy = 4; at.needsUpdate = true;
    this.renderer = renderer;
    this.shadowRT = new THREE.WebGLRenderTarget(1024, 1024, {
      type: fl ? THREE.FloatType : THREE.HalfFloatType, format: THREE.RedFormat, depthBuffer: false, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping,
    });
    U.uSunShadow.value = this.shadowRT.texture;
    // For every column: the lowest altitude that still sees the sun. Works for the ground and for things in the air.
    this.shadowPass = pass(/* glsl */`varying vec2 vUv; uniform sampler2D uHeight; uniform vec3 uSunDir;
      void main(){ vec2 d = normalize(uSunDir.xz); float tn = uSunDir.y / length(uSunDir.xz), m = -1e4, t = 24.;
        for (int i = 0; i < 150; i++) { m = max(m, texture2D(uHeight, vUv + d*t/${WORLD}.).r - t*tn); t += 14. + t*.022; }
        gl_FragColor = vec4(m, 0., 0., 1.); }`, U);

    this.buildGround(scene, ground);
    this.buildWater(scene);
  }

  bakeSun() { draw(this.renderer, this.shadowPass, this.shadowRT); this.renderer.setRenderTarget(null); }

  height(x, z) {
    const u = x / CELL, v = z / CELL, i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, h = this.h;
    const i0 = i & M, i1 = (i + 1) & M, j0 = (j & M) * N, j1 = ((j + 1) & M) * N;
    return (h[j0 + i0] * (1 - a) + h[j0 + i1] * a) * (1 - b) + (h[j1 + i0] * (1 - a) + h[j1 + i1] * a) * b;
  }
  // With a height y the answer knows about tunnels: something inside one stands on the road, not on the mountain.
  surface(x, z, y) { if (y !== undefined && this.roads) { const q = this.roads.bore(x, z, y); if (q) return q.y; } return Math.max(WATER, this.height(x, z)); }
  over(x, z) { return Math.max(this.surface(x, z), this.sea ? this.sea.top(x, z) : 0); }      // with the rigs on the lakes
  attrAt(x, z, k) { return this.attr[((Math.round(z / CELL) & M) * N + (Math.round(x / CELL) & M)) * 4 + k]; }
  normal(x, z, out) {
    return out.set(this.height(x - 6, z) - this.height(x + 6, z), 12, this.height(x, z - 6) - this.height(x, z + 6)).normalize();
  }
  // Distance along a ray to the ground, or max.
  raycast(o, d, max) {
    let t = 0, prev = 0;
    while (t < max) {
      const y = o.y + d.y * t, g = this.surface(o.x + d.x * t, o.z + d.z * t, y);
      if (y < g) {
        let a = prev, b = t;
        for (let i = 0; i < 8; i++) { const m = (a + b) / 2; const q = o.y + d.y * m; if (q < this.surface(o.x + d.x * m, o.z + d.z * m, q)) b = m; else a = m; }
        return b;
      }
      prev = t; t += clamp((y - g) * .4, 4, 120);
    }
    return max;
  }

  buildGround(scene, ground) {
    const g = new THREE.InstancedBufferGeometry(), pos = [], idx = [];
    for (let j = 0; j <= GRID; j++) for (let i = 0; i <= GRID; i++) pos.push(i / GRID, 0, j / GRID);
    for (let j = 0; j < GRID; j++) for (let i = 0; i < GRID; i++) {
      const a = j * (GRID + 1) + i, b = a + 1, c = a + GRID + 1, d = c + 1;
      if ((i + j) & 1) idx.push(a, c, b, b, c, d); else idx.push(a, c, d, a, d, b);
    }
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    this.inst = new THREE.InstancedBufferAttribute(new Float32Array(MAXP * 4), 4).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('iPatch', this.inst);
    this.geo = g;
    const cam = this.camInfo = { value: new THREE.Vector3() };
    // the heightmap cannot have holes, so the ground inside a tunnel's bore is simply not drawn
    const tun = this.tunnels, TN = tun.length, cut = TN ? /* glsl */`for (int i = 0; i < ${TN}; i++) { vec2 d = vWP.xz - uTunA[i].xy; d -= ${WORLD}.*floor(d/${WORLD}. + .5); float v = abs(dot(d, vec2(-uTunA[i].w, uTunA[i].z))); if (v > ${(BORE.half + 3).toFixed(1)}) continue;
          float s = dot(d, uTunA[i].zw), h = vWP.y - uTunB[i].x - uTunB[i].y*s; if (h < ${BORE.wall.toFixed(1)} + ${(BORE.top - BORE.wall + 3).toFixed(1)}*sqrt(max(0., 1. - v*v/${((BORE.half + 3) ** 2).toFixed(1)})) && s > -60. && s < uTunB[i].z + 60. && h > (s > -.5 && s < uTunB[i].z + .5 ? -1. : 2.)) discard; }` : '';
    const mat = patch(new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 }), 'terrain', s => {
      s.uniforms.uCol = { value: ground.colour }; s.uniforms.uSurf = { value: ground.surface }; s.uniforms.uCamInfo = cam; s.uniforms.uTunA = { value: tun.map(t => new THREE.Vector4(t.x, t.z, t.ux, t.uz)) }; s.uniforms.uTunB = { value: tun.map(t => new THREE.Vector3(t.y, t.g, t.L)) };
      s.vertexShader = s.vertexShader.replace('#include <common>', /* glsl */`#include <common>
        attribute vec4 iPatch; uniform sampler2D uHeight; uniform vec3 uCamInfo; varying vec3 vWP;
        vec3 ground(){
          vec2 g = position.xz, w = iPatch.xy + g*iPatch.z;
          float d = length(vec3(w - uCamInfo.xy, uCamInfo.z)), rng = iPatch.z*${R.toFixed(2)};
          float k = clamp((d/rng - .8)/.18, 0., 1.);                       // slide odd vertices onto the coarser grid
          w -= fract(g*${GRID / 2}.)*${2 / GRID}*iPatch.z*k;
          return vec3(w.x, textureLod(uHeight, w/${WORLD}. + ${.5 / N}, 0.).r, w.y);
        }`)
        .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = vec3(0.,1.,0.);')
        .replace('#include <begin_vertex>', 'vec3 transformed = ground(); vWP = transformed;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', /* glsl */`#include <common>
        precision highp sampler2DArray;
        varying vec3 vWP; uniform sampler2D uAttr; uniform sampler2DArray uCol, uSurf;${TN ? ` uniform vec4 uTunA[${TN}]; uniform vec3 uTunB[${TN}];` : ''}
        vec3 gN; float gRough;
        struct Smp { vec4 c; vec4 s; };
        Smp tapT(vec2 uv, vec2 dx, vec2 dy, float l){ return Smp(textureGrad(uCol, vec3(uv,l), dx, dy), textureGrad(uSurf, vec3(uv,l), dx, dy)); }
        Smp tap2(vec2 uv, vec2 dx, vec2 dy, float l, float far){      // two scales hide the tiling
          const mat2 R = mat2(.115,.075,-.075,.115);
          Smp b = tapT(R*uv+.31, R*dx, R*dy, l); if (far > .995) return b;
          Smp a = tapT(uv, dx, dy, l); float k = mix(.42, 1., far);
          return Smp(mix(a.c, b.c, k), mix(a.s, b.s, k));
        }
        void groundMaterial(out vec3 alb){
          vec4 at = texture2D(uAttr, vWP.xz/${WORLD}. + ${.5 / N});
          vec2 nxz = at.xy*2. - 1.004; vec3 N = normalize(vec3(nxz.x, sqrt(max(.02, 1.-dot(nxz,nxz))), nxz.y));
          float dist = length(vWP - cameraPosition), far = smoothstep(60., 900., dist), forest = at.z, ridge = at.w*2.-1.;
          vec3 p = vWP/9., dx = dFdx(p), dy = dFdy(p);
          vec3 bw = pow(abs(N), vec3(6.)); bw /= bw.x+bw.y+bw.z; bw = max(bw-.10, 0.); bw /= bw.x+bw.y+bw.z;
          float macro = texture(uNoise3D, vWP/1300.).g, macro2 = texture(uNoise3D, vWP.zyx/210.).b;
          p += (vec3(macro2, macro, macro2*.7+macro*.3)-.5)*1.1;                       // bend the projection so tiles never line up
          float slope = N.y + (macro2-.5)*.14, alt = vWP.y + (macro-.5)*420. - ridge*60. + N.z*70.;
          float wGrass = smoothstep(.70, .84, slope)*(1.-smoothstep(640., 980., alt));
          // rock, projected from three sides
          vec4 rc = vec4(.4,.4,.4,.5), rs = vec4(.5,.5,.9,1.); vec3 rn = vec3(0.);
          if (wGrass < .97) { rc = vec4(0.); rs = vec4(0.);
          if (bw.x > .03) { Smp a = tap2(p.zy, dx.zy, dy.zy, 0., far); rc += a.c*bw.x; rs += a.s*bw.x; vec2 t = a.s.xy*2.-1.; rn += vec3(0., t.y, t.x)*bw.x; }
          if (bw.y > .03) { Smp a = tap2(p.xz, dx.xz, dy.xz, 0., far); rc += a.c*bw.y; rs += a.s*bw.y; vec2 t = a.s.xy*2.-1.; rn += vec3(t.x, 0., t.y)*bw.y; }
          if (bw.z > .03) { Smp a = tap2(p.xy, dx.xy, dy.xy, 0., far); rc += a.c*bw.z; rs += a.s*bw.z; vec2 t = a.s.xy*2.-1.; rn += vec3(t.x, t.y, 0.)*bw.z; }
          // broad colour beds and weathering across the cliffs
          float bed = texture(uNoise3D, vec3(macro*.35, vWP.y/760., .4)).b;
          rc.rgb *= mix(vec3(.66,.69,.75), vec3(1.0,.97,.93), smoothstep(.25,.7,bed))*(.78+.44*macro2); }
          float wSnow = smoothstep(680., 980., alt)*smoothstep(.50, .66, slope + (rc.a-.5)*.22 - ridge*.05);
          wSnow = clamp(wSnow*1.6 - rc.a*.6*(1.-wSnow), 0., 1.);
          float wScree = clamp(smoothstep(.62,.75,slope) - wGrass, 0., 1.);
          float shore = 1.-smoothstep(${WATER}.+1., ${WATER}.+7., vWP.y + macro2*4.);
          wScree = max(wScree, shore); wGrass *= 1.-shore;
          vec3 c = rc.rgb; vec4 sf = rs; vec3 dn = rn*2.3;
          if (wScree > .01) { Smp a = tap2(p.xz*1.7, dx.xz*1.7, dy.xz*1.7, 3., far); float k = clamp(wScree*2.-1.+ (a.c.a-rc.a)+.5,0.,1.)*step(.01,wScree); c = mix(c,a.c.rgb,k); sf = mix(sf,a.s,k); dn = mix(dn, vec3(a.s.x*2.-1.,0.,a.s.y*2.-1.), k); }
          if (wGrass > .01) { Smp a = tap2(p.xz*1.3, dx.xz*1.3, dy.xz*1.3, 2., far); float k = smoothstep(.25,.75, wGrass + (a.c.a-rc.a)*.4);
            vec3 gc = a.c.rgb*mix(vec3(.78,.86,.80), vec3(1.22,1.08,.96), smoothstep(.25,.75,macro*.6+macro2*.4)); c = mix(c,gc,k); sf = mix(sf,a.s,k); dn = mix(dn, vec3(a.s.x*2.-1.,0.,a.s.y*2.-1.), k); }
          if (wSnow > .01) { Smp a = tap2(p.xz*.7, dx.xz*.7, dy.xz*.7, 1., far); c = mix(c,a.c.rgb,wSnow); sf = mix(sf,a.s,wSnow); dn = mix(dn, vec3(a.s.x*2.-1.,0.,a.s.y*2.-1.), wSnow); }
          alb = c*c*mix(1., sf.a, .8);
          alb *= mix(1., .62 + .38*smoothstep(-.8,.3,ridge), 1.-wSnow*.7);           // valleys and gullies darker
          float canopy = smoothstep(2600., 3400., dist);                              // trees stop here, colour takes over
          alb = mix(alb, mix(alb*.55, vec3(.020,.032,.014), canopy), smoothstep(.25,.7,forest)*(1.-wSnow));
          gRough = mix(sf.z, .9, canopy*.5);
          float wet = 1.-smoothstep(${WATER}.-.2, ${WATER}.+1.6, vWP.y); alb *= mix(1., .45, wet); gRough = mix(gRough, .3, wet*.7);
          gN = normalize(N + dn*mix(1., .45, far));
        }`)
        .replace('#include <map_fragment>', cut + ' vec3 galb; groundMaterial(galb); diffuseColor.rgb = galb;')
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = gRough;')
        .replace('#include <normal_fragment_maps>', 'normal = normalize((viewMatrix*vec4(gN,0.)).xyz);');
    });
    const mesh = this.mesh = new THREE.Mesh(g, mat);
    mesh.frustumCulled = false; mesh.receiveShadow = true;
    scene.add(mesh);
  }

  buildWater(scene) {
    const mat = patch(new THREE.MeshStandardMaterial({ color: 0x06222b, roughness: .08, metalness: 0, transparent: true }), 'water', s => {
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP;')
        .replace('#include <begin_vertex>', 'vec3 transformed = position; vWP = (modelMatrix*vec4(position,1.)).xyz;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP; uniform sampler2D uHeight;')
        .replace('#include <map_fragment>', /* glsl */`
          float depth = ${WATER}. - texture2D(uHeight, vWP.xz/${WORLD}. + ${.5 / N}).r;
          if (depth < 0.) discard;
          diffuseColor.rgb = mix(vec3(.02,.13,.13), vec3(.004,.030,.045), 1.-exp(-depth*.12));
          diffuseColor.a = 1.-exp(-depth*.55-.05);`)
        .replace('#include <normal_fragment_maps>', /* glsl */`
          vec2 wv = vec2(0.); float wd = length(vWP-cameraPosition), am = 1./(1.+wd*.004);
          for (int i=0;i<3;i++){ float f = i==0?1./160.:i==1?1./53.:1./17.; vec3 q = vec3(vWP.xz*f + uTime*vec2(.012,.009)*float(i+1), uTime*.02);
            float a = texture(uNoise3D,q).g; wv += vec2(texture(uNoise3D,q+vec3(.012,0.,0.)).g-a, texture(uNoise3D,q+vec3(0.,.012,0.)).g-a); }
          normal = normalize((viewMatrix*vec4(normalize(vec3(wv.x*.55*am, 1., wv.y*.55*am)),0.)).xyz);`);
    });
    const m = this.water = new THREE.Mesh(new THREE.PlaneGeometry(60000, 60000).rotateX(-Math.PI / 2), mat);
    m.position.y = WATER; m.receiveShadow = true; m.frustumCulled = false; m.renderOrder = 1;
    scene.add(m);
  }

  update(camera, frustum) {
    const p = camera.position, hc = Math.max(0, p.y - this.surface(p.x, p.z)), a = this.inst.array;
    this.camInfo.value.set(p.x, p.z, hc);
    this.water.position.x = p.x; this.water.position.z = p.z;
    let n = 0;
    const box = this.box || (this.box = new THREE.Box3());
    const visit = (x, z, size, lvl) => {
      box.min.set(x, 20, z); box.max.set(x + size, 2900, z + size);
      if (size <= 512) {                                              // tighter vertical bounds near the camera
        const c = this.height(x + size / 2, z + size / 2); box.min.y = c - size * 1.6; box.max.y = c + size * 1.6;
      }
      if (!frustum.intersectsBox(box)) return;
      const dx = Math.max(x - p.x, 0, p.x - x - size), dz = Math.max(z - p.z, 0, p.z - z - size);
      if (lvl > 0 && Math.sqrt(dx * dx + dz * dz + hc * hc) < size / 2 * R) {
        const s = size / 2;
        visit(x, z, s, lvl - 1); visit(x + s, z, s, lvl - 1); visit(x, z + s, s, lvl - 1); visit(x + s, z + s, s, lvl - 1);
      } else if (n < MAXP) { a[n * 4] = x; a[n * 4 + 1] = z; a[n * 4 + 2] = size; a[n * 4 + 3] = lvl; n++; }
    };
    const root = LEAF << (LEVELS - 1), rx = Math.floor(p.x / root), rz = Math.floor(p.z / root);
    for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) visit((rx + i) * root, (rz + j) * root, root, LEVELS - 1);
    this.geo.instanceCount = n; this.inst.clearUpdateRanges(); this.inst.addUpdateRange(0, n * 4); this.inst.needsUpdate = true;
  }
}
