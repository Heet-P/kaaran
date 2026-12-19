// The landing page's fab, drawn like a sketchbook page in three.js: paper fills
// with pen hatching in the shade, charcoal outlines that overshoot their corners
// and boil (re-drawn a little differently 8 times a second), and magenta only
// where something is wrong. Real WM-811K wafers ride a belt that never stops;
// each wafer's test map appears as it passes under the probe card.
import * as THREE from "three";
import { LineSegments2 } from "three/examples/jsm/lines/LineSegments2.js";
import { LineSegmentsGeometry } from "three/examples/jsm/lines/LineSegmentsGeometry.js";
import { LineMaterial } from "three/examples/jsm/lines/LineMaterial.js";
import { Line2 } from "three/examples/jsm/lines/Line2.js";
import { LineGeometry } from "three/examples/jsm/lines/LineGeometry.js";

export type Palette = Record<"paper" | "sheet" | "ink" | "soft" | "rule" | "mag" | "wash", string>;
export type BeltWafer = { cls: string; conf: number; source: string; map: Uint8Array };
export type Label = { el: HTMLElement; at: [number, number, number] };
type Role = "sheet" | "paper" | "rule";
type Pose = { pos: THREE.Vector3; look: THREE.Vector3; shift: number; lift: number };

const BELT_Y = 0.9;
const BELT_HALF = 14.2;
const SLOTS = 18;
const SPACING = (BELT_HALF * 2) / SLOTS;
const SPEED = 0.55; // belt, world units per second
const PROBE_X = 8.5; // the probe line: maps are revealed past it
const BOIL_HZ = 8;
const VARIANTS = 3;

const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
// One pose per story section. `shift` moves the picture sideways and `lift`
// upwards (fractions of the screen) so it sits clear of that section's text.
const STOPS: Pose[] = [
  { pos: v(24.5, 12.5, 21), look: v(1.8, 0.6, -1.2), shift: 0.17, lift: 0.04 },
  { pos: v(-0.4, 10.5, 31), look: v(-0.4, 1.3, -1), shift: 0, lift: 0.16 },
  { pos: v(14.2, 5.2, 9.5), look: v(9.4, 1.0, -0.4), shift: 0.18, lift: 0 },
  { pos: v(5.5, 9.5, 21), look: v(4.4, 1.6, -1), shift: 0.08, lift: 0.14 },
];
export const STOP_COUNT = STOPS.length;

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
function seeded(seed: number) {
  let s = seed >>> 0 || 1;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

// Overshoot each stroke past its corners and nudge its ends, like a pen line.
function sketch(src: ArrayLike<number>, seed: number, wobble = 0.014) {
  const r = seeded(seed);
  const out = new Float32Array(src.length);
  for (let i = 0; i < src.length; i += 6) {
    const a = [src[i], src[i + 1], src[i + 2]], b = [src[i + 3], src[i + 4], src[i + 5]];
    const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const len = Math.hypot(d[0], d[1], d[2]) || 1;
    const o1 = (0.02 + r() * 0.05) * Math.min(len, 1.2), o2 = (0.02 + r() * 0.05) * Math.min(len, 1.2);
    for (let k = 0; k < 3; k++) {
      out[i + k] = a[k] - (d[k] / len) * o1 + (r() - 0.5) * wobble * 2;
      out[i + 3 + k] = b[k] + (d[k] / len) * o2 + (r() - 0.5) * wobble * 2;
    }
  }
  return out;
}

const INK_VERT = /* glsl */ `
  varying vec3 vN;
  void main() {
    vN = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }`;
// Paper fill, a slightly darker band in the shade, and screen-space pen hatching:
// one direction in half shade, cross-hatching in deep shade.
const INK_FRAG = /* glsl */ `
  uniform vec3 uFill; uniform vec3 uInk; uniform vec3 uLight; uniform float uScale; uniform float uHatch;
  varying vec3 vN;
  float stripe(float t) { float d = abs(fract(t) - 0.5); return 1.0 - smoothstep(0.07, 0.17, d); }
  void main() {
    float shade = 0.5 + 0.5 * dot(normalize(vN), normalize(uLight));
    vec2 p = gl_FragCoord.xy / uScale;
    float h = 0.0;
    if (shade < 0.56) h = stripe(p.x + p.y);
    if (shade < 0.3) h = max(h, stripe(p.x - p.y));
    vec3 col = mix(uFill, uFill * 0.94, step(shade, 0.56));
    gl_FragColor = vec4(mix(col, uInk, h * uHatch), 1.0);
    #include <colorspace_fragment>
  }`;
// Hatching alone, for shadows cast on the page.
const SHADOW_FRAG = /* glsl */ `
  uniform vec3 uInk; uniform float uScale; uniform float uAlpha;
  float stripe(float t) { float d = abs(fract(t) - 0.5); return 1.0 - smoothstep(0.07, 0.17, d); }
  void main() {
    vec2 p = gl_FragCoord.xy / uScale;
    gl_FragColor = vec4(uInk, stripe(p.x + p.y) * uAlpha);
    #include <colorspace_fragment>
  }`;

export class FabScene {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(30, 1, 0.1, 200);
  private pal!: Palette;
  private inks: { mat: THREE.ShaderMaterial; role: Role }[] = [];
  private shadows: THREE.ShaderMaterial[] = [];
  private lineMats: LineMaterial[] = [];
  private inkLine = new LineMaterial({ linewidth: 1.6, worldUnits: false });
  private boilers: { line: LineSegments2; variants: LineSegmentsGeometry[] }[] = [];
  private staticSegs: number[] = [];
  private wafers: {
    group: THREE.Group; disc: THREE.Mesh; tex: THREE.CanvasTexture; canvas: HTMLCanvasElement;
    mapIndex: number; lift: number; liftTo: THREE.Vector3 | null; hover: number;
  }[] = [];
  private blankTex!: THREE.CanvasTexture;
  private blankCanvas = document.createElement("canvas");
  private beltCanvas = document.createElement("canvas");
  private beltTex!: THREE.CanvasTexture;
  private platen!: THREE.Group;
  private head!: THREE.Group;
  private plasma!: THREE.Mesh;
  private thread!: Line2;
  private threadMat = new LineMaterial({ linewidth: 3, worldUnits: false, dashed: true, dashSize: 0.32, gapSize: 0.18, transparent: true });
  private travel = 0;
  private t = 0; // story position, 0..STOP_COUNT-1
  private pose: Pose = { ...STOPS[0], pos: STOPS[0].pos.clone(), look: STOPS[0].look.clone() };
  private size = { w: 1, h: 1 };
  private raf = 0;
  private last = 0;
  private boilClock = 0;
  private boilK = 0;
  private running = false;
  private reduced = false;
  private picked = -1;
  private hovered = -1;
  private ray = new THREE.Raycaster();
  private ndc = new THREE.Vector2();
  private labels: Label[] = [];
  private tmp = new THREE.Vector3();

  onPick: (w: BeltWafer | null) => void = () => {};
  onHover: (on: boolean) => void = () => {};

  constructor(private canvas: HTMLCanvasElement, private belt: BeltWafer[], palette: Palette) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.localClippingEnabled = true;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
    this.lineMats.push(this.inkLine, this.threadMat);
    this.build();
    this.setPalette(palette);
    canvas.addEventListener("pointermove", this.move);
    canvas.addEventListener("pointerleave", this.leave);
    canvas.addEventListener("click", this.click);
  }

  // ── building ────────────────────────────────────────────────────────────────
  private ink(role: Role, hatch = 0.55) {
    const mat = new THREE.ShaderMaterial({
      vertexShader: INK_VERT, fragmentShader: INK_FRAG,
      uniforms: {
        uFill: { value: new THREE.Color() }, uInk: { value: new THREE.Color() },
        uLight: { value: new THREE.Vector3(-0.45, 1, 0.55) }, uScale: { value: 7 }, uHatch: { value: hatch },
      },
    });
    this.inks.push({ mat, role });
    return mat;
  }

  /** A solid with an ink outline. Static parts join one merged outline; moving ones boil on their own. */
  private solid(geo: THREE.BufferGeometry, role: Role, at: [number, number, number], parent: THREE.Object3D = this.scene, opts: { rot?: [number, number, number]; edges?: number; moving?: boolean; hatch?: number; hull?: number } = {}) {
    const mesh = new THREE.Mesh(geo, this.ink(role, opts.hatch));
    mesh.position.set(...at);
    if (opts.rot) mesh.rotation.set(...opts.rot);
    parent.add(mesh);
    // curved surfaces have no edges to draw, so their silhouette is an ink shell behind them
    if (opts.hull) {
      const shell = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ side: THREE.BackSide }));
      shell.scale.setScalar(opts.hull);
      shell.userData.role = "ink";
      mesh.add(shell);
    }
    const edges = new THREE.EdgesGeometry(geo, opts.edges ?? 28).attributes.position.array as Float32Array;
    if (opts.moving) {
      const line = this.boiling(edges, mesh.id);
      mesh.add(line);
    } else {
      mesh.updateWorldMatrix(true, false);
      const p = new THREE.Vector3();
      for (let i = 0; i < edges.length; i += 3) {
        p.set(edges[i], edges[i + 1], edges[i + 2]).applyMatrix4(mesh.matrixWorld);
        this.staticSegs.push(p.x, p.y, p.z);
      }
    }
    return mesh;
  }

  private boiling(segs: ArrayLike<number>, seed: number, mat = this.inkLine, wobble?: number) {
    const variants = Array.from({ length: VARIANTS }, (_, k) => new LineSegmentsGeometry().setPositions(sketch(segs, seed * 7 + k * 101, wobble)));
    const line = new LineSegments2(variants[0], mat);
    this.boilers.push({ line, variants });
    return line;
  }

  private shadow(w: number, d: number, at: [number, number, number]) {
    const mat = new THREE.ShaderMaterial({
      vertexShader: "void main(){ gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }",
      fragmentShader: SHADOW_FRAG, transparent: true, depthWrite: false,
      uniforms: { uInk: { value: new THREE.Color() }, uScale: { value: 6 }, uAlpha: { value: 0.32 } },
    });
    this.shadows.push(mat);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat);
    m.rotation.x = -Math.PI / 2;
    m.position.set(at[0], 0.003, at[2]);
    this.scene.add(m);
  }

  private build() {
    const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);
    const cyl = (r: number, h: number, seg = 32) => new THREE.CylinderGeometry(r, r, h, seg);

    // conveyor: frame, belt surface, side guides, end rollers, legs
    const L = BELT_HALF * 2;
    this.solid(box(L + 0.3, 0.22, 2.1), "rule", [0, BELT_Y - 0.12, 0]);
    this.beltCanvas.width = 256; this.beltCanvas.height = 32;
    this.beltTex = new THREE.CanvasTexture(this.beltCanvas);
    this.beltTex.wrapS = THREE.RepeatWrapping;
    this.beltTex.repeat.set(L / 0.55, 1);
    this.beltTex.colorSpace = THREE.SRGBColorSpace;
    const top = new THREE.Mesh(new THREE.PlaneGeometry(L, 1.86), new THREE.MeshBasicMaterial({ map: this.beltTex }));
    top.rotation.x = -Math.PI / 2;
    top.position.set(0, BELT_Y + 0.002, 0);
    this.scene.add(top);
    for (const z of [-1.04, 1.04]) this.solid(box(L + 0.3, 0.1, 0.06), "sheet", [0, BELT_Y + 0.05, z]);
    for (const x of [-BELT_HALF - 0.05, BELT_HALF + 0.05]) this.solid(cyl(0.16, 2.1, 20), "sheet", [x, BELT_Y - 0.1, 0], this.scene, { rot: [Math.PI / 2, 0, 0], edges: 40, hull: 1.12 });
    for (let x = -BELT_HALF + 0.6; x <= BELT_HALF; x += 3.4)
      for (const z of [-0.85, 0.85]) this.solid(box(0.14, BELT_Y - 0.22, 0.14), "sheet", [x, (BELT_Y - 0.22) / 2, z]);
    this.shadow(L + 0.4, 2.2, [0.35, 0, 0.45]);

    // 1. lithography scanner: a body behind the belt, an arm over it, a lens shining down
    this.solid(box(3.0, 2.7, 2.2), "sheet", [-8.6, 1.35, -2.45]);
    this.solid(box(2.2, 0.5, 1.6), "sheet", [-8.6, 2.95, -2.45]);
    this.solid(box(0.9, 0.4, 2.0), "sheet", [-8.6, 2.15, -0.75]);
    this.solid(cyl(0.26, 0.55), "rule", [-8.6, 1.72, 0], this.scene, { edges: 40, hull: 1.08 });
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.62, 0.72, 32, 1, true), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.55, depthWrite: false, side: THREE.DoubleSide }));
    cone.position.set(-8.6, BELT_Y + 0.38, 0);
    cone.userData.role = "wash";
    this.scene.add(cone);
    this.shadow(3.2, 2.4, [-8.25, 0, -2.0]);

    // 2. etch: two chambers on a mainframe; ETX-2/B, the worn one, glows magenta
    this.solid(box(5.2, 0.7, 2.4), "rule", [-3, 0.35, -2.4]);
    for (const [x, worn] of [[-4.4, false], [-1.6, true]] as const) {
      this.solid(cyl(0.95, 1.5, 36), "sheet", [x, 1.45, -2.4], this.scene, { edges: 40, hull: 1.025 });
      this.solid(new THREE.SphereGeometry(0.95, 36, 12, 0, Math.PI * 2, 0, Math.PI / 2), "sheet", [x, 2.2, -2.4], this.scene, { edges: 89, hull: 1.025 });
      const win = new THREE.Mesh(new THREE.CircleGeometry(0.36, 36), new THREE.MeshBasicMaterial());
      win.position.set(x, 1.5, -1.44);
      win.userData.role = worn ? "mag" : "paper";
      this.scene.add(win);
      if (worn) this.plasma = win;
      const ring = new THREE.EdgesGeometry(new THREE.CircleGeometry(0.38, 36), 1).attributes.position.array as Float32Array;
      const l = this.boiling(ring, worn ? 77 : 78);
      l.position.set(x, 1.5, -1.43);
      this.scene.add(l);
    }
    this.solid(box(1.0, 0.3, 1.4), "sheet", [-3, BELT_Y + 0.25, -1.15]);
    this.shadow(5.4, 2.6, [-2.6, 0, -2.0]);
    // ETX-2/B's window is where the magenta thread ends
    this.solid(box(0.16, 0.6, 0.16), "rule", [-1.6, 2.95, -2.4]);

    // 3. CMP polisher: a turning platen and a polishing head swinging over it
    this.solid(box(3.4, 0.95, 2.8), "sheet", [3, 0.48, -2.5]);
    this.platen = new THREE.Group();
    this.platen.position.set(3, 1.02, -2.5);
    this.scene.add(this.platen);
    this.solid(cyl(1.2, 0.12, 48), "rule", [0, 0, 0], this.platen, { moving: true, edges: 40, hull: 1.02 });
    const grooves: number[] = [];
    for (const r of [0.35, 0.7, 1.0]) for (let k = 0; k < 40; k++) {
      const a = (k / 40) * Math.PI * 2, b = ((k + 1) / 40) * Math.PI * 2;
      if (k % 3 === 2) continue;
      grooves.push(Math.cos(a) * r, 0.065, Math.sin(a) * r, Math.cos(b) * r, 0.065, Math.sin(b) * r);
    }
    this.platen.add(this.boiling(grooves, 31, this.inkLine, 0.006));
    this.solid(box(0.3, 1.5, 0.3), "sheet", [4.75, 1.4, -3.55]);
    this.head = new THREE.Group();
    this.head.position.set(4.75, 2.05, -3.55);
    this.scene.add(this.head);
    this.solid(box(1.6, 0.16, 0.2), "sheet", [-0.8, 0, 0], this.head, { moving: true });
    this.solid(cyl(0.36, 0.42), "sheet", [-1.5, -0.38, 0], this.head, { moving: true, edges: 40, hull: 1.06 });
    this.shadow(3.6, 3.0, [3.35, 0, -2.1]);

    // 4. probe tester: a bridge over the belt, the probe card with its needles, a sort screen
    this.solid(box(0.8, 2.7, 0.8), "sheet", [PROBE_X, 1.35, -1.6]);
    this.solid(box(0.9, 0.42, 2.9), "sheet", [PROBE_X, 2.5, -0.5]);
    this.solid(box(0.5, 0.12, 2.0), "rule", [PROBE_X, 1.28, 0]);
    const needles: number[] = [];
    for (let k = 0; k < 18; k++) {
      const z = -0.92 + (k / 17) * 1.84;
      needles.push(PROBE_X - 0.08, 1.22, z, PROBE_X + 0.02, BELT_Y + 0.07, z);
    }
    this.scene.add(this.boiling(needles, 55, this.inkLine, 0.004));
    this.solid(box(1.6, 1.1, 0.25), "sheet", [PROBE_X + 1.3, 2.2, -2.05]);
    this.shadow(1.6, 1.4, [PROBE_X + 0.4, 0, -1.2]);

    // wafers
    this.blankCanvas.width = this.blankCanvas.height = 64;
    this.blankTex = this.texture(this.blankCanvas);
    const disc = cyl(0.6, 0.04, 48);
    const face = new THREE.CircleGeometry(0.575, 48);
    const rim: number[] = [];
    for (let k = 0; k < 48; k++) {
      const a = (k / 48) * Math.PI * 2, b = ((k + 1) / 48) * Math.PI * 2;
      rim.push(Math.cos(a) * 0.6, 0.022, Math.sin(a) * 0.6, Math.cos(b) * 0.6, 0.022, Math.sin(b) * 0.6);
    }
    const blank = new THREE.Plane(new THREE.Vector3(-1, 0, 0), PROBE_X);
    const tested = new THREE.Plane(new THREE.Vector3(1, 0, 0), -PROBE_X);
    for (let i = 0; i < SLOTS; i++) {
      const group = new THREE.Group();
      this.scene.add(group);
      const d = new THREE.Mesh(disc, this.ink("sheet", 0.4));
      group.add(d);
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 64;
      const tex = this.texture(canvas);
      const top = new THREE.Mesh(face, new THREE.MeshBasicMaterial({ map: this.blankTex, transparent: true, clippingPlanes: [blank] }));
      const map = new THREE.Mesh(face, new THREE.MeshBasicMaterial({ map: tex, transparent: true, clippingPlanes: [tested] }));
      for (const m of [top, map]) { m.rotation.x = -Math.PI / 2; m.position.y = 0.021; group.add(m); }
      group.add(this.boiling(rim, 900 + i, this.inkLine, 0.008));
      this.wafers.push({ group, disc: d, tex, canvas, mapIndex: -1, lift: 0, liftTo: null, hover: 0 });
    }

    // the thread from the ringed wafers back to ETX-2/B's window
    const curve = new THREE.CatmullRomCurve3([v(10.6, 1.0, 0.2), v(7.5, 4.6, 1.2), v(1.5, 5.4, 0.4), v(-1.6, 3.0, -1.0), v(-1.6, 1.5, -1.36)]);
    const pts = curve.getPoints(80).flatMap((p) => [p.x, p.y, p.z]);
    this.thread = new Line2(new LineGeometry().setPositions(pts), this.threadMat);
    this.thread.computeLineDistances();
    this.thread.visible = false;
    this.scene.add(this.thread);

    // one merged, boiling outline for everything that stands still
    this.scene.add(this.boiling(this.staticSegs, 1));
  }

  private texture(c: HTMLCanvasElement) {
    const t = new THREE.CanvasTexture(c);
    t.magFilter = THREE.NearestFilter;
    t.minFilter = THREE.LinearFilter;
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }

  // ── palette ─────────────────────────────────────────────────────────────────
  setPalette(p: Palette) {
    this.pal = p;
    const c = (k: keyof Palette) => new THREE.Color(p[k]);
    for (const { mat, role } of this.inks) {
      (mat.uniforms.uFill.value as THREE.Color).copy(c(role));
      (mat.uniforms.uInk.value as THREE.Color).copy(c("ink"));
    }
    for (const m of this.shadows) (m.uniforms.uInk.value as THREE.Color).copy(c("ink"));
    this.inkLine.color.copy(c("ink"));
    this.threadMat.color.copy(c("mag"));
    this.scene.traverse((o) => {
      const role = o.userData.role as keyof Palette | undefined;
      if (role && o instanceof THREE.Mesh) (o.material as THREE.MeshBasicMaterial).color.copy(c(role));
    });
    // belt slats
    const g = this.beltCanvas.getContext("2d")!;
    g.fillStyle = p.sheet; g.fillRect(0, 0, 256, 32);
    g.strokeStyle = p.ink; g.globalAlpha = 0.45; g.lineWidth = 3;
    g.beginPath(); g.moveTo(128, 2); g.lineTo(130, 30); g.stroke();
    g.globalAlpha = 1;
    this.beltTex.needsUpdate = true;
    // untested wafer face: a faint die grid
    const b = this.blankCanvas.getContext("2d")!;
    b.clearRect(0, 0, 64, 64);
    b.fillStyle = p.sheet;
    b.beginPath(); b.arc(32, 32, 31.5, 0, Math.PI * 2); b.fill();
    b.fillStyle = p.rule;
    for (let y = 2; y < 64; y += 4) for (let x = 2; x < 64; x += 4) if ((x - 32) ** 2 + (y - 32) ** 2 < 29 ** 2) b.fillRect(x, y, 3, 3);
    this.blankTex.needsUpdate = true;
    for (const w of this.wafers) if (w.mapIndex >= 0) this.paint(w, w.mapIndex);
  }

  private paint(w: (typeof this.wafers)[number], index: number) {
    w.mapIndex = index;
    const g = w.canvas.getContext("2d")!;
    const img = g.createImageData(64, 64);
    const map = this.belt[index].map;
    const rgb = (hex: string) => { const n = new THREE.Color(hex).getHex(); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
    const P = rgb(this.pal.rule), F = rgb(this.pal.mag);
    for (let i = 0; i < 4096; i++) {
      const s = map[i];
      if (!s) continue;
      const col = s === 2 ? F : P;
      img.data.set([col[0], col[1], col[2], 255], i * 4);
    }
    g.putImageData(img, 0, 0);
    w.tex.needsUpdate = true;
  }

  // ── input ───────────────────────────────────────────────────────────────────
  private hit(e: PointerEvent | MouseEvent) {
    const r = this.canvas.getBoundingClientRect();
    this.ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    this.ray.setFromCamera(this.ndc, this.camera);
    const hits = this.ray.intersectObjects(this.wafers.map((w) => w.disc), false);
    for (const h of hits) {
      const i = this.wafers.findIndex((w) => w.disc === h.object);
      if (this.testable(i)) return i;
    }
    return -1;
  }
  private testable(i: number) {
    if (i < 0) return false;
    const x = this.wafers[i].group.position.x;
    return i === this.picked || (x > PROBE_X + 0.7 && x < BELT_HALF - 0.8);
  }
  private move = (e: PointerEvent) => {
    const i = this.hit(e);
    if (i !== this.hovered) { this.hovered = i; this.onHover(i >= 0); }
  };
  private leave = () => { if (this.hovered >= 0) { this.hovered = -1; this.onHover(false); } };
  private click = (e: MouseEvent) => {
    const i = this.hit(e);
    if (i >= 0 && i !== this.picked) this.pick(i);
    else if (this.picked >= 0) this.release();
  };

  pick(i: number) {
    if (this.picked >= 0) this.wafers[this.picked].liftTo = null;
    this.picked = i;
    const w = this.wafers[i];
    const x = Math.min(Math.max(w.group.position.x, PROBE_X + 1.2), BELT_HALF - 1.5);
    w.liftTo = new THREE.Vector3(x, BELT_Y + 1.55, 1.1);
    this.onPick(this.belt[w.mapIndex]);
  }
  /** Lift the next tested wafer (for the keyboard button). */
  pickNext() {
    const order = this.wafers.map((w, i) => [w.group.position.x, i] as const).filter(([, i]) => this.testable(i) && i !== this.picked).sort((a, b) => a[0] - b[0]);
    if (order.length) this.pick(order[0][1]);
  }
  release() {
    if (this.picked < 0) return;
    this.wafers[this.picked].liftTo = null;
    this.picked = -1;
    this.onPick(null);
  }

  // ── story, size, loop ───────────────────────────────────────────────────────
  setStory(t: number) { this.t = Math.max(0, Math.min(STOP_COUNT - 1, t)); }
  setReduced(r: boolean) { this.reduced = r; }
  setLabels(l: Label[]) { this.labels = l; }
  resize(w: number, h: number) {
    this.size = { w, h };
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    const dpr = this.renderer.getPixelRatio();
    for (const m of this.lineMats) m.resolution.set(w * dpr, h * dpr);
    for (const { mat } of this.inks) mat.uniforms.uScale.value = 6.5 * dpr;
    for (const m of this.shadows) m.uniforms.uScale.value = 5.5 * dpr;
    this.camera.updateProjectionMatrix();
  }
  start() {
    if (this.running) return;
    this.running = true;
    this.last = performance.now();
    const loop = (now: number) => {
      if (!this.running) return;
      this.frame(Math.min(0.05, Math.max(0, (now - this.last) / 1000)));
      this.last = now;
      this.raf = requestAnimationFrame(loop);
    };
    this.raf = requestAnimationFrame(loop);
  }
  stop() { this.running = false; cancelAnimationFrame(this.raf); }

  private target(): Pose {
    const i = Math.min(STOP_COUNT - 2, Math.floor(this.t));
    // hold at each stop for a while, then ease to the next
    const u = smooth(0.2, 0.8, this.t - i);
    const a = STOPS[i], b = STOPS[i + 1];
    const narrow = this.size.w / this.size.h < 1.1;
    const pose = { pos: a.pos.clone().lerp(b.pos, u), look: a.look.clone().lerp(b.look, u), shift: a.shift + (b.shift - a.shift) * u, lift: a.lift + (b.lift - a.lift) * u };
    if (narrow) {
      pose.pos.sub(pose.look).multiplyScalar(this.size.w / this.size.h < 0.7 ? 1.9 : 1.4).add(pose.look);
      pose.shift = 0;
      // the phone hero sits low, so the first view rides higher
      pose.lift = 0.2 + 0.12 * Math.max(0, 1 - this.t);
    }
    return pose;
  }

  private frame(dt: number) {
    const move = this.reduced ? 0 : dt;
    // camera follows the scroll, damped
    const goal = this.target();
    const k = this.reduced ? 1 : 1 - Math.exp(-dt * 4.5);
    this.pose.pos.lerp(goal.pos, k);
    this.pose.look.lerp(goal.look, k);
    this.pose.shift += (goal.shift - this.pose.shift) * k;
    this.pose.lift += (goal.lift - this.pose.lift) * k;
    this.camera.position.copy(this.pose.pos);
    this.camera.lookAt(this.pose.look);
    const { w, h } = this.size;
    this.camera.setViewOffset(w, h, -this.pose.shift * w, this.pose.lift * h, w, h);

    // belt and machines
    this.travel += move * SPEED;
    this.beltTex.offset.x = -(this.travel / 0.55) % 1;
    this.platen.rotation.y -= move * 1.2;
    this.head.rotation.y = Math.sin(this.travel * 1.3) * 0.35;
    const flick = this.reduced ? 1 : 0.92 + Math.sin(performance.now() / 90) * 0.05 + Math.sin(performance.now() / 37) * 0.03;
    this.plasma.scale.setScalar(flick);

    const L = BELT_HALF * 2;
    this.wafers.forEach((wf, i) => {
      const run = i * SPACING + this.travel;
      const cycle = Math.floor(run / L);
      const x = -BELT_HALF + (run % L);
      if (wf.lift === 0 && !wf.liftTo) {
        const n = this.belt.length;
        const idx = (((i + cycle * SLOTS) % n) + n) % n;
        if (idx !== wf.mapIndex) this.paint(wf, idx);
      }
      wf.lift = Math.min(1, Math.max(0, wf.lift + (wf.liftTo ? 1 : -1) * dt * (this.reduced ? 99 : 2.2)));
      wf.hover += ((i === this.hovered && i !== this.picked ? 1 : 0) - wf.hover) * Math.min(1, dt * 12);
      const e = wf.lift * wf.lift * (3 - 2 * wf.lift);
      const on = this.tmp.set(x, BELT_Y + 0.02 + wf.hover * 0.12, 0);
      const to = wf.liftTo ?? on;
      wf.group.position.copy(on).lerp(to, e);
      // a lifted wafer turns to face the camera; on the belt it lies flat
      const face = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), this.camera.position.clone().sub(wf.group.position).normalize());
      wf.group.quaternion.copy(new THREE.Quaternion().slerp(face, e * 0.92));
      // drop off the end of the belt, appear at the start
      const edge = Math.min(smooth(-BELT_HALF, -BELT_HALF + 0.7, x), 1 - smooth(BELT_HALF - 0.7, BELT_HALF, x));
      wf.group.scale.setScalar(wf.lift > 0 ? 1 : Math.max(0.001, edge));
    });

    // the thread appears at the last stop
    const show = smooth(2.25, 2.9, this.t);
    this.thread.visible = show > 0.01;
    this.threadMat.opacity = show;
    if (!this.reduced) this.threadMat.dashOffset -= dt * 0.9;

    // hand-drawn lines boil
    this.boilClock += this.reduced ? 0 : dt;
    if (this.boilClock > 1 / BOIL_HZ) {
      this.boilClock = 0;
      this.boilK = (this.boilK + 1) % VARIANTS;
      for (const b of this.boilers) b.line.geometry = b.variants[this.boilK];
    }

    this.renderer.render(this.scene, this.camera);

    // HTML labels pinned to the tools
    // read every width before writing any transform, then keep each label inside the frame
    const widths = this.labels.map((l) => l.el.offsetWidth);
    this.labels.forEach((l, i) => {
      const p = this.tmp.set(...l.at).project(this.camera);
      const visible = p.z < 1 && Math.abs(p.x) < 1.1 && Math.abs(p.y) < 1.1;
      const half = widths[i] / 2 + 6;
      const x = Math.min(w - half, Math.max(half, ((p.x + 1) / 2) * w));
      l.el.style.transform = `translate(${x}px, ${((1 - p.y) / 2) * h}px) translate(-50%, -100%)`;
      l.el.style.opacity = visible ? "" : "0";
    });
  }

  dispose() {
    this.stop();
    this.canvas.removeEventListener("pointermove", this.move);
    this.canvas.removeEventListener("pointerleave", this.leave);
    this.canvas.removeEventListener("click", this.click);
    this.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      m.geometry?.dispose();
      const mat = m.material as THREE.Material | THREE.Material[] | undefined;
      (Array.isArray(mat) ? mat : mat ? [mat] : []).forEach((x) => x.dispose());
    });
    for (const b of this.boilers) b.variants.forEach((g) => g.dispose());
    for (const w of this.wafers) w.tex.dispose();
    this.blankTex.dispose();
    this.beltTex.dispose();
    this.renderer.dispose();
  }
}
