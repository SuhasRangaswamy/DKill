// Forests: procedural firs scattered per 256 m chunk around the camera, with three levels of detail.
import * as THREE from 'three';
import { WORLD, U, patch } from './shared.js';
import { makeBranchTexture } from './textures.js';

const CHUNK = 256, STEP = 8.5, PER = Math.floor(CHUNK / STEP), NWRAP = WORLD / CHUNK;
export const TREE_H = 17;

function treeGeometry(layers, boughs, trunkSides, segs) {
  const pos = [], nor = [], uv = [], col = [], idx = [];
  let s = 11; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const v = (p, n, u, w, c) => { pos.push(p.x, p.y, p.z); nor.push(n.x, n.y, n.z); uv.push(u, w); col.push(c, c, c); return pos.length / 3 - 1; };
  // trunk: its uv sits on the brown stem of the bough texture
  for (let i = 0; i <= trunkSides; i++) {
    const a = i / trunkSides * Math.PI * 2, n = new THREE.Vector3(Math.cos(a), .1, Math.sin(a));
    v(new THREE.Vector3(n.x * .32, -1.5, n.z * .32), n, .5, .02, .5); v(new THREE.Vector3(0, TREE_H * .93, 0), n, .5, .021, .6);
    if (i) { const k = i * 2; idx.push(k - 2, k - 1, k, k, k - 1, k + 1); }
  }
  for (let l = 0; l < layers; l++) {
    const t = l / (layers - 1), y = 2 + t * (TREE_H - 3.0), len = (1 - t * .9) * 4.4 * (.85 + rnd() * .3) + .35, n = Math.max(3, Math.round(boughs * (1 - t * .4)));
    const rot = rnd() * 6.28;
    for (let b = 0; b < n; b++) {
      const a = rot + b / n * Math.PI * 2 + (rnd() - .5) * .5, L = len * (.8 + rnd() * .4), w = L * (.52 + .5 / Math.sqrt(boughs));
      const dir = new THREE.Vector3(Math.cos(a), 0, Math.sin(a)), side = new THREE.Vector3(-dir.z, (rnd() - .5) * .5, dir.x);
      const up = .12 + t * .45, base = pos.length / 3;
      for (let k = 0; k <= segs; k++) {
        const f = k / segs, yy = y + L * (up * f - .62 * f * f), ao = .32 + .68 * f;
        for (const sd of [-1, 1]) {
          const p = dir.clone().multiplyScalar(L * f).addScaledVector(side, sd * w * .5); p.y = yy + side.y * sd * w * .5 - Math.abs(sd) * .06 * w;
          const nn = dir.clone().multiplyScalar(.7).addScaledVector(side, sd * .25); nn.y = .55 + t * .4; nn.normalize();
          v(p, nn, sd * .5 + .5, f, ao * (.75 + t * .25));
        }
        if (k) { const q = base + k * 2; idx.push(q - 2, q - 1, q, q, q - 1, q + 1); }
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  return g;
}

const VERT = /* glsl */`
  attribute vec4 iT; uniform float uTime; uniform vec2 uWind;
  float th(vec2 p){ return fract(sin(dot(floor(p*3.), vec2(12.9898,78.233)))*43758.5453); }`;
const PLACE = /* glsl */`
  float rnd = th(iT.xz), ca = cos(rnd*40.), sa = sin(rnd*40.);
  mat3 rotT = mat3(ca,0.,-sa, 0.,1.,0., sa,0.,ca);`;
const MOVE = /* glsl */`
  vec3 transformed = rotT*(position*vec3(iT.w*(.8+.35*fract(rnd*7.)), iT.w, iT.w*(.8+.35*fract(rnd*7.))));
  float sw = position.y*position.y*.00045;
  transformed.xz += uWind*sw*(1.+sin(uTime*1.7 + rnd*20. + iT.x*.05))*.35;
  transformed += iT.xyz;`;
const TINT = /* glsl */`diffuseColor.rgb *= mix(vec3(.62,.62,.60), vec3(1.05,.86,.52), vTint*vTint);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.75,.80,.87), vSnow*smoothstep(.35,.8,vUpT));`;

export class Forest {
  constructor(renderer, scene, terrain) {
    this.terrain = terrain; this.scene = scene; this.chunks = new Map(); this.range = 3300;
    const map = makeBranchTexture();
    this.high = treeGeometry(17, 7, 5, 2); this.low = treeGeometry(9, 5, 3, 1);
    const card = new THREE.PlaneGeometry(1, 1); card.translate(0, .5, 0); this.card = card;
    const tints = s => s.replace('#include <common>', '#include <common>\nvarying float vTint, vSnow, vUpT;' + VERT);
    const vary = 'vTint = fract(rnd*13.7); vSnow = smoothstep(620.,900.,iT.y + rnd*160.); vUpT = objectNormal.y;';
    const fragCommon = '#include <common>\nvarying float vTint, vSnow, vUpT;';

    this.mat = patch(new THREE.MeshStandardMaterial({ map, vertexColors: true, alphaTest: .42, side: THREE.DoubleSide, roughness: .85 }), 'tree', s => {
      s.vertexShader = tints(s.vertexShader)
        .replace('#include <beginnormal_vertex>', PLACE + 'vec3 objectNormal = rotT*normal;' + vary)
        .replace('#include <begin_vertex>', MOVE);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', fragCommon)
        .replace('#include <color_fragment>', '#include <color_fragment>\n' + TINT)
        .replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;');
    });
    this.depthMat = new THREE.MeshDepthMaterial({ map, alphaTest: .42, side: THREE.DoubleSide });
    this.depthMat.onBeforeCompile = s => {
      Object.assign(s.uniforms, U);
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>' + VERT).replace('#include <begin_vertex>', PLACE + MOVE);
    };

    const imp = this.impostor(renderer, map);
    this.cardMat = patch(new THREE.MeshStandardMaterial({ map: imp, alphaTest: .36, roughness: .9, side: THREE.DoubleSide }), 'treecard', s => {
      s.vertexShader = tints(s.vertexShader).replace('varying float vTint', 'varying vec3 vR; varying float vTint')
        .replace('#include <beginnormal_vertex>', /* glsl */`
          float rnd = th(iT.xz); vec3 toC = normalize(vec3(cameraPosition.x-iT.x, 0., cameraPosition.z-iT.z)), rt = vec3(toC.z, 0., -toC.x);
          vec3 objectNormal = normalize(toC*.55 + vec3(0.,.6,0.) + rt*position.x*1.5);` + vary)
        .replace('#include <begin_vertex>', `float wS = .8+.35*fract(rnd*7.);
          vec3 transformed = iT.xyz + rt*position.x*${(TREE_H * .6).toFixed(2)}*iT.w*wS + vec3(0., (position.y*${(TREE_H * 1.05).toFixed(2)}-.7)*iT.w, 0.);`);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', fragCommon)
        .replace('#include <map_fragment>', '#include <map_fragment>\n diffuseColor.rgb /= max(diffuseColor.a, .2);\n' + TINT)
        .replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;');
    });
  }

  // Photograph the detailed tree once; distant trees are this picture on a card.
  impostor(renderer, map) {
    const rt = new THREE.WebGLRenderTarget(256, 512, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, type: THREE.HalfFloatType });
    const cam = new THREE.OrthographicCamera(-TREE_H * .3, TREE_H * .3, TREE_H * 1.05 - .7, -.7, -50, 50), sc = new THREE.Scene();
    sc.add(new THREE.Mesh(this.high, new THREE.MeshBasicMaterial({ map, vertexColors: true, alphaTest: .42, side: THREE.DoubleSide })));
    const old = renderer.getClearColor(new THREE.Color()), oa = renderer.getClearAlpha();
    renderer.setClearColor(0x000000, 0); renderer.setRenderTarget(rt); renderer.clear(); renderer.render(sc, cam);
    renderer.setRenderTarget(null); renderer.setClearColor(old, oa);
    return rt.texture;
  }

  build(cx, cz) {
    const wx = ((cx % NWRAP) + NWRAP) % NWRAP, wz = ((cz % NWRAP) + NWRAP) % NWRAP, T = this.terrain, out = [];
    let s = (wx * 7919 + wz * 104729 + 12345) % 2147483647; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
    rnd(); rnd();
    let lo = 1e9, hi = -1e9;
    for (let j = 0; j < PER; j++) for (let i = 0; i < PER; i++) {
      const x = cx * CHUNK + (i + rnd()) * STEP, z = cz * CHUNK + (j + rnd()) * STEP, r = rnd(), q = rnd();
      if (T.attrAt(x, z, 2) / 255 * .9 < r) continue;
      const y = T.height(x, z), k = (.55 + q * .75) * (1 - Math.max(0, y - 500) / 1100);
      out.push(x, y, z, k); lo = Math.min(lo, y); hi = Math.max(hi, y);
    }
    const c = { cx, cz, data: null, meshes: null, lod: -1 };
    if (!out.length) return c;
    c.data = new Float32Array(out);
    const at = new THREE.InstancedBufferAttribute(c.data, 4), n = out.length / 4;
    const sph = new THREE.Sphere(new THREE.Vector3((cx + .5) * CHUNK, (lo + hi) / 2 + 9, (cz + .5) * CHUNK), Math.hypot(CHUNK * .72, (hi - lo) / 2 + 14));
    c.meshes = [this.high, this.low, this.card].map((src, l) => {
      const g = new THREE.InstancedBufferGeometry();
      g.setIndex(src.index); for (const k in src.attributes) g.setAttribute(k, src.attributes[k]);
      g.setAttribute('iT', at); g.instanceCount = n; g.boundingSphere = sph;
      const m = new THREE.Mesh(g, l === 2 ? this.cardMat : this.mat);
      m.visible = false; m.matrixAutoUpdate = false; m.receiveShadow = l === 0; m.castShadow = l === 0; m.customDepthMaterial = this.depthMat;
      this.scene.add(m); return m;
    });
    return c;
  }

  update(p, budget = 6) {
    const R = Math.ceil(this.range / CHUNK), px = Math.floor(p.x / CHUNK), pz = Math.floor(p.z / CHUNK);
    if (!this.order || this.orderR !== R) {
      this.orderR = R; this.order = [];
      for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) if (Math.hypot(i, j) <= R) this.order.push([i, j]);
      this.order.sort((a, b) => a[0] ** 2 + a[1] ** 2 - b[0] ** 2 - b[1] ** 2);
    }
    for (const [i, j] of this.order) {
      const k = (px + i) + ',' + (pz + j); if (this.chunks.has(k)) continue;
      this.chunks.set(k, this.build(px + i, pz + j)); if (--budget <= 0) break;
    }
    for (const [k, c] of this.chunks) {
      const d = Math.hypot((c.cx + .5) * CHUNK - p.x, (c.cz + .5) * CHUNK - p.z);
      if (d > this.range + 700) {
        if (c.meshes) for (const m of c.meshes) { this.scene.remove(m); m.geometry.setIndex(null); for (const a in m.geometry.attributes) if (a !== 'iT') m.geometry.deleteAttribute(a); m.geometry.dispose(); }
        this.chunks.delete(k); continue;
      }
      if (!c.meshes) continue;
      const dy = Math.max(0, p.y - c.data[1] - 60), dd = Math.hypot(d, dy), l = dd < 330 ? 0 : dd < 950 ? 1 : 2;
      if (l !== c.lod) { c.lod = l; c.meshes.forEach((m, i) => { m.visible = i === l; }); }
    }
  }

  // Is a point (with some radius) inside a tree?
  hit(x, y, z, r) {
    const c = this.chunks.get(Math.floor(x / CHUNK) + ',' + Math.floor(z / CHUNK)); if (!c || !c.data) return false;
    const a = c.data;
    for (let i = 0; i < a.length; i += 4) {
      const h = TREE_H * a[i + 3], dy = y - a[i + 1]; if (dy > h || dy < -5) continue;
      const rr = r + 1.6 * (1 - Math.max(0, dy) / h) * a[i + 3], dx = x - a[i], dz = z - a[i + 2];
      if (dx * dx + dz * dz < rr * rr) return true;
    }
    return false;
  }
}
