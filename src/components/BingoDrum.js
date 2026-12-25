import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { gsap } from 'gsap';
import { paintBallTexture } from '../utils/ballTexture.js';
import { ballColor } from '../utils/colors.js';

const R_INNER = 0.95;
const BALL_R = 0.082;
const GRAVITY = 7.5;
const IDLE_OMEGA = 0.55;
const SPIN_OMEGA = 7.5;
// Drum footprint in rig units, used to fit the model inside the canvas.
const FOOT = { minX: -1.76, maxX: 1.95, minY: -1.74, maxY: 1.08 };

export function webglAvailable() {
  try {
    const c = document.createElement('canvas');
    return !!(window.WebGLRenderingContext && (c.getContext('webgl2') || c.getContext('webgl')));
  } catch {
    return false;
  }
}

function cylinderBetween(a, b, radius, material, segments = 16) {
  const dir = new THREE.Vector3().subVectors(b, a);
  const geo = new THREE.CylinderGeometry(radius, radius, dir.length(), segments);
  const mesh = new THREE.Mesh(geo, material);
  mesh.position.copy(a).addScaledVector(dir, 0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  return mesh;
}

function radialTexture(inner, outer) {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(128, 128, 0, 128, 128, 128);
  grd.addColorStop(0, inner);
  grd.addColorStop(1, outer);
  g.fillStyle = grd;
  g.fillRect(0, 0, 256, 256);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export class BingoDrum {
  constructor(container, { hero = true, quality = 'auto' } = {}) {
    this.container = container;
    this.withHero = hero;
    this.quality = quality;
    this.balls = [];
    this.omega = IDLE_OMEGA;
    this.targetOmega = IDLE_OMEGA;
    this.angle = 0;
    this.active = true;
    this.agitation = 0;
    this.materialCache = new Map();
    this.timer = new THREE.Timer();
    this.frameTimes = [];
    this.tmp = new THREE.Vector3();
    this.tmp2 = new THREE.Vector3();
    this.heroNumber = null;
    this.ready = this.init();
  }

  async init() {
    try { await document.fonts.load('800 64px Sora'); } catch { /* canvas falls back to Outfit */ }
    const low = this.quality === 'low';
    const renderer = new THREE.WebGLRenderer({ antialias: !low, alpha: true, powerPreference: 'high-performance' });
    renderer.setClearColor(0x000000, 0);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.NeutralToneMapping;
    renderer.toneMappingExposure = 1.0;
    renderer.shadowMap.enabled = !low;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer = renderer;
    this.applyPixelRatio();
    renderer.domElement.className = 'drum-canvas';
    this.container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    this.scene = scene;
    const pmrem = new THREE.PMREMGenerator(renderer);
    this.envTexture = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = this.envTexture;
    pmrem.dispose();

    this.camera = new THREE.PerspectiveCamera(30, 1, 0.1, 60);
    this.camera.position.set(0, 0.35, 10);
    this.camera.lookAt(0, 0, 0);

    scene.add(new THREE.HemisphereLight(0xbcd7ff, 0x0b1a2e, 0.55));
    const key = new THREE.DirectionalLight(0xfff1d6, 2.2);
    key.position.set(-3, 5, 6);
    key.castShadow = !low;
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.camera.left = -3; key.shadow.camera.right = 3;
    key.shadow.camera.top = 3; key.shadow.camera.bottom = -3;
    key.shadow.bias = -0.0008;
    key.shadow.radius = 4;
    scene.add(key);
    this.keyLight = key;
    const rim = new THREE.DirectionalLight(0x5aa0ff, 1.6);
    rim.position.set(4, 2, -5);
    scene.add(rim);

    this.buildDrum();
    if (this.withHero) this.buildHero();

    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(this.container);
    this.resize();
    this.loop = this.loop.bind(this);
    this.raf = requestAnimationFrame(this.loop);
  }

  applyPixelRatio() {
    const cap = this.quality === 'low' ? 1 : this.quality === 'high' ? 2 : 1.75;
    this.renderer?.setPixelRatio(Math.min(window.devicePixelRatio || 1, cap));
  }

  setQuality(quality) {
    this.quality = quality;
    this.applyPixelRatio();
    if (this.renderer) this.renderer.shadowMap.enabled = quality !== 'low';
    this.resize();
  }

  buildDrum() {
    const rig = new THREE.Group();
    this.rig = rig;
    this.scene.add(rig);

    const gold = new THREE.MeshStandardMaterial({ color: 0xd9a93a, metalness: 1, roughness: 0.28 });
    const chrome = new THREE.MeshStandardMaterial({ color: 0xdfe7ee, metalness: 1, roughness: 0.16 });
    const lacquer = new THREE.MeshPhysicalMaterial({ color: 0x0e2442, metalness: 0.2, roughness: 0.35, clearcoat: 1, clearcoatRoughness: 0.15 });
    const red = new THREE.MeshPhysicalMaterial({ color: 0xc8202e, metalness: 0.3, roughness: 0.3, clearcoat: 1 });
    this.sharedMaterials = [gold, chrome, lacquer, red];

    // Rotating cage
    const spinner = new THREE.Group();
    this.spinner = spinner;
    rig.add(spinner);
    const wire = 0.016;
    for (let i = 0; i < 6; i++) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(1, wire, 8, 96), chrome);
      ring.rotation.x = (i * Math.PI) / 6;
      spinner.add(ring);
    }
    for (const x of [-0.72, -0.4, 0, 0.4, 0.72]) {
      const radius = Math.sqrt(1 - x * x);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(radius, x === 0 ? wire * 1.9 : wire, 8, 96), x === 0 ? gold : chrome);
      ring.rotation.y = Math.PI / 2;
      ring.position.x = x;
      spinner.add(ring);
    }
    // Loading hatch on the cage
    const hatch = new THREE.Mesh(new THREE.TorusGeometry(0.2, wire * 1.6, 8, 48), gold);
    hatch.position.set(0, 0, 1.0);
    spinner.add(hatch);

    const glass = new THREE.Mesh(
      new THREE.SphereGeometry(0.985, 64, 48),
      new THREE.MeshPhysicalMaterial({
        color: 0xcfe6ff, metalness: 0, roughness: 0.04, transparent: true, opacity: 0.13,
        clearcoat: 1, clearcoatRoughness: 0.02, envMapIntensity: 1.6, depthWrite: false, side: THREE.DoubleSide,
      }),
    );
    glass.renderOrder = 2;
    rig.add(glass);
    this.glass = glass;

    // Axle, hubs and crank
    const axle = cylinderBetween(new THREE.Vector3(-1.3, 0, 0), new THREE.Vector3(1.3, 0, 0), 0.04, chrome);
    rig.add(axle);
    for (const x of [-1.07, 1.07]) {
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.1, 32), gold);
      hub.rotation.z = Math.PI / 2;
      hub.position.x = x;
      rig.add(hub);
    }
    const crank = new THREE.Group();
    crank.position.x = 1.32;
    crank.add(cylinderBetween(new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0.42, 0), 0.03, chrome));
    const knob = cylinderBetween(new THREE.Vector3(0, 0.42, 0), new THREE.Vector3(0.2, 0.42, 0), 0.05, red);
    crank.add(knob);
    rig.add(crank);
    this.crank = crank;

    // A-frame supports
    const baseTop = -1.42;
    for (const x of [-1.2, 1.2]) {
      const top = new THREE.Vector3(x, 0, 0);
      for (const z of [-0.45, 0.45]) {
        const leg = cylinderBetween(top, new THREE.Vector3(x * 1.06, baseTop, z), 0.045, lacquer);
        leg.castShadow = true;
        rig.add(leg);
      }
      const cap = new THREE.Mesh(new THREE.SphereGeometry(0.075, 20, 14), gold);
      cap.position.copy(top);
      rig.add(cap);
    }

    // Base
    const plinth = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.62, 0.2, 72), lacquer);
    plinth.position.y = baseTop - 0.1;
    plinth.receiveShadow = true;
    rig.add(plinth);
    const trim = new THREE.Mesh(new THREE.TorusGeometry(1.5, 0.028, 10, 96), gold);
    trim.rotation.x = Math.PI / 2;
    trim.position.y = baseTop;
    rig.add(trim);
    const foot = new THREE.Mesh(new THREE.CylinderGeometry(1.64, 1.7, 0.08, 72), gold);
    foot.position.y = baseTop - 0.24;
    rig.add(foot);
    const top = new THREE.Mesh(new THREE.CylinderGeometry(1.3, 1.3, 0.02, 72), new THREE.MeshStandardMaterial({ color: 0x14325a, roughness: 0.6, metalness: 0.1 }));
    top.position.y = baseTop + 0.005;
    top.receiveShadow = true;
    rig.add(top);

    // Exit chute: from the bottom of the sphere to a tray at the front-right
    const exitDir = new THREE.Vector3(0.32, -0.8, 0.5).normalize();
    this.chuteCurve = new THREE.CatmullRomCurve3([
      exitDir.clone().multiplyScalar(0.78),
      exitDir.clone().multiplyScalar(1.06),
      new THREE.Vector3(0.78, -1.13, 0.86),
      new THREE.Vector3(1.25, -1.2, 1.0),
      new THREE.Vector3(1.66, -1.14, 1.02),
    ]);
    const tubeGlass = new THREE.MeshPhysicalMaterial({
      color: 0xd8ecff, roughness: 0.05, transparent: true, opacity: 0.32, clearcoat: 1, depthWrite: false, side: THREE.DoubleSide,
    });
    const tube = new THREE.Mesh(new THREE.TubeGeometry(this.chuteCurve, 80, BALL_R * 1.35, 20, false), tubeGlass);
    tube.renderOrder = 3;
    rig.add(tube);
    for (const t of [0.22, 0.55, 0.85]) {
      const collar = new THREE.Mesh(new THREE.TorusGeometry(BALL_R * 1.36, 0.008, 8, 32), chrome);
      const p = this.chuteCurve.getPointAt(t);
      collar.position.copy(p);
      collar.lookAt(p.clone().add(this.chuteCurve.getTangentAt(t)));
      rig.add(collar);
    }
    const end = this.chuteCurve.getPointAt(1);
    const tray = new THREE.Mesh(new THREE.TorusGeometry(BALL_R * 1.25, 0.022, 10, 40), gold);
    tray.position.copy(end).add(new THREE.Vector3(0, -BALL_R * 0.7, 0));
    tray.rotation.x = Math.PI / 2;
    rig.add(tray);
    rig.add(cylinderBetween(tray.position.clone(), new THREE.Vector3(end.x, baseTop - 0.2, end.z), 0.02, chrome));
    this.chuteEnd = end;

    // Soft floor shadow and glow under the drum
    const shadow = new THREE.Mesh(
      new THREE.PlaneGeometry(4.6, 4.6),
      new THREE.MeshBasicMaterial({ map: radialTexture('rgba(0,0,0,0.55)', 'rgba(0,0,0,0)'), transparent: true, depthWrite: false }),
    );
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = baseTop - 0.29;
    rig.add(shadow);

    this.ballGeometry = new THREE.SphereGeometry(BALL_R, this.quality === 'low' ? 18 : 28, this.quality === 'low' ? 12 : 20);
  }

  buildHero() {
    const canvas = document.createElement('canvas');
    canvas.width = 2048;
    canvas.height = 1024;
    this.heroCanvas = canvas;
    this.heroTexture = new THREE.CanvasTexture(canvas);
    this.heroTexture.colorSpace = THREE.SRGBColorSpace;
    this.heroTexture.anisotropy = this.renderer.capabilities.getMaxAnisotropy();
    const material = new THREE.MeshPhysicalMaterial({
      map: this.heroTexture, roughness: 0.26, clearcoat: 1, clearcoatRoughness: 0.08, envMapIntensity: 0.6,
    });
    this.heroPivot = new THREE.Group();
    this.hero = new THREE.Mesh(new THREE.SphereGeometry(1, 96, 64), material);
    this.heroPivot.add(this.hero);
    this.heroPivot.visible = false;
    this.scene.add(this.heroPivot);

    this.halo = new THREE.Sprite(new THREE.SpriteMaterial({
      map: radialTexture('rgba(255,255,255,0.9)', 'rgba(255,255,255,0)'),
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0,
    }));
    this.scene.add(this.halo);
  }

  resize() {
    if (!this.renderer) return;
    const { clientWidth: w, clientHeight: h } = this.container;
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.layout(w / h);
  }

  visibleHalfSize(depth) {
    const dist = this.camera.position.z - depth;
    const hh = dist * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2));
    return { hw: hh * this.camera.aspect, hh };
  }

  layout(aspect) {
    const footW = FOOT.maxX - FOOT.minX;
    const footH = FOOT.maxY - FOOT.minY;
    const { hw, hh } = this.visibleHalfSize(0);
    let s;
    let left;
    let topY;
    this.heroRest = null;
    if (!this.withHero) {
      s = Math.min((2 * hw * 0.94) / footW, (2 * hh * 0.94) / footH);
      left = -footW * s / 2;
      topY = footH * s / 2;
    } else if (aspect >= 1.2) {
      const regionW = 2 * hw * 0.56;
      s = Math.min((regionW * 0.95) / footW, (2 * hh * 0.9) / footH);
      left = -hw + (regionW - footW * s) / 2;
      topY = footH * s / 2;
      const hz = 1.6;
      const h2 = this.visibleHalfSize(hz);
      const radius = Math.min(h2.hw * 0.34, h2.hh * 0.66);
      this.heroRest = { x: h2.hw - h2.hw * 0.42, y: h2.hh * 0.1, z: hz, r: radius };
    } else {
      s = Math.min((2 * hw * 0.8) / footW, (2 * hh * 0.6) / footH);
      left = -hw + 2 * hw * 0.03;
      topY = hh - 2 * hh * 0.03;
      const hz = 1.6;
      const h2 = this.visibleHalfSize(hz);
      const radius = Math.min(h2.hw, h2.hh) * 0.52;
      // Leave room under the ball for the announcer's phrase.
      this.heroRest = { x: h2.hw - radius * 1.1, y: -h2.hh + radius * 1.5, z: hz, r: radius };
    }
    this.rig.scale.setScalar(s);
    this.rig.position.set(left - FOOT.minX * s, topY - FOOT.maxY * s, 0);
    this.rigScale = s;
    if (this.withHero && this.heroPivot && this.heroRest && !this.heroTween) this.placeHeroAtRest();
  }

  placeHeroAtRest() {
    const { x, y, z, r } = this.heroRest;
    this.heroPivot.position.set(x, y, z);
    this.heroPivot.scale.setScalar(r);
    this.halo.position.set(x, y, z - r * 0.6);
    this.halo.scale.setScalar(r * 3.4);
  }

  materialFor(number) {
    if (!this.materialCache.has(number)) {
      const canvas = document.createElement('canvas');
      canvas.width = 256;
      canvas.height = 128;
      paintBallTexture(canvas, number);
      const map = new THREE.CanvasTexture(canvas);
      map.colorSpace = THREE.SRGBColorSpace;
      map.anisotropy = 4;
      const Material = this.quality === 'low' ? THREE.MeshStandardMaterial : THREE.MeshPhysicalMaterial;
      const params = { map, roughness: 0.28, envMapIntensity: 0.55 };
      if (Material === THREE.MeshPhysicalMaterial) Object.assign(params, { clearcoat: 1, clearcoatRoughness: 0.08 });
      this.materialCache.set(number, new Material(params));
    }
    return this.materialCache.get(number);
  }

  async setNumbers(numbers) {
    await this.ready;
    for (const b of this.balls) this.rig.remove(b.mesh);
    this.balls = [];
    for (const number of numbers) {
      const mesh = new THREE.Mesh(this.ballGeometry, this.materialFor(number));
      mesh.castShadow = this.quality !== 'low';
      const p = new THREE.Vector3().randomDirection().multiplyScalar(Math.random() * 0.7);
      mesh.position.copy(p);
      mesh.quaternion.random();
      this.rig.add(mesh);
      this.balls.push({ number, mesh, p, v: new THREE.Vector3() });
    }
    for (let i = 0; i < 240; i++) this.step(1 / 120);
    this.syncMeshes();
  }

  async showHero(number) {
    await this.ready;
    if (!this.withHero) return;
    if (number == null) {
      this.heroPivot.visible = false;
      this.halo.material.opacity = 0;
      this.heroNumber = null;
      return;
    }
    this.paintHero(number);
    this.placeHeroAtRest();
    this.hero.rotation.set(0, 0, 0);
    this.heroPivot.visible = true;
    this.halo.material.opacity = 0.32;
  }

  paintHero(number) {
    paintBallTexture(this.heroCanvas, number);
    this.heroTexture.needsUpdate = true;
    this.heroNumber = number;
    this.halo.material.color.set(ballColor(number));
  }

  step(dt) {
    const omegaVec = this.tmp.set(this.omega, 0, 0);
    const maxD = R_INNER - BALL_R;
    const spinning = this.omega > 2.5;
    for (const b of this.balls) {
      if (b.exiting) continue;
      b.v.y -= GRAVITY * dt;
      b.v.multiplyScalar(0.998);
      b.p.addScaledVector(b.v, dt);
      const d = b.p.length();
      if (d > maxD) {
        const n = this.tmp2.copy(b.p).divideScalar(d);
        b.p.copy(n).multiplyScalar(maxD);
        const vn = b.v.dot(n);
        if (vn > 0) b.v.addScaledVector(n, -(1.45) * vn);
        // Wall friction drags balls with the rotating cage.
        const wall = new THREE.Vector3().crossVectors(omegaVec, b.p);
        const rel = new THREE.Vector3().subVectors(b.v, wall);
        rel.addScaledVector(n, -rel.dot(n));
        b.v.addScaledVector(rel, -0.18);
        if (spinning && Math.random() < 0.05 * this.agitation) {
          b.v.addScaledVector(n, -(2 + Math.random() * 3.2));
          b.v.x += (Math.random() - 0.5) * 2;
        }
      }
    }
    const minD = BALL_R * 2;
    const minD2 = minD * minD;
    const n = new THREE.Vector3();
    for (let i = 0; i < this.balls.length; i++) {
      const a = this.balls[i];
      if (a.exiting) continue;
      for (let j = i + 1; j < this.balls.length; j++) {
        const b = this.balls[j];
        if (b.exiting) continue;
        const dx = b.p.x - a.p.x;
        const dy = b.p.y - a.p.y;
        const dz = b.p.z - a.p.z;
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 >= minD2 || d2 === 0) continue;
        const d = Math.sqrt(d2);
        n.set(dx / d, dy / d, dz / d);
        const push = (minD - d) / 2;
        a.p.addScaledVector(n, -push);
        b.p.addScaledVector(n, push);
        const rv = (b.v.x - a.v.x) * n.x + (b.v.y - a.v.y) * n.y + (b.v.z - a.v.z) * n.z;
        if (rv < 0) {
          const j2 = -(1.5 * rv) / 2;
          a.v.addScaledVector(n, -j2);
          b.v.addScaledVector(n, j2);
        }
      }
    }
  }

  syncMeshes(dt = 0) {
    const axis = new THREE.Vector3();
    const q = new THREE.Quaternion();
    for (const b of this.balls) {
      if (b.exiting) continue;
      b.mesh.position.copy(b.p);
      const speed = Math.hypot(b.v.x, b.v.z);
      if (dt && speed > 0.01) {
        axis.set(b.v.z, 0, -b.v.x).normalize();
        q.setFromAxisAngle(axis, (speed * dt) / BALL_R);
        b.mesh.quaternion.premultiply(q);
      }
    }
  }

  loop(timestamp) {
    this.raf = requestAnimationFrame(this.loop);
    this.timer.update(timestamp);
    const dt = Math.min(this.timer.getDelta(), 1 / 30);
    if (!this.active || document.hidden) return;
    this.omega += (this.targetOmega - this.omega) * Math.min(1, dt * 3);
    this.angle += this.omega * dt;
    this.spinner.rotation.x = this.angle;
    this.crank.rotation.x = this.angle;
    const sub = 3;
    for (let i = 0; i < sub; i++) this.step(dt / sub);
    this.syncMeshes(dt);
    if (this.heroPivot?.visible) this.heroPivot.lookAt(this.camera.position);
    this.renderer.render(this.scene, this.camera);
    this.trackPerformance(dt);
  }

  trackPerformance(dt) {
    if (this.quality !== 'auto') return;
    this.frameTimes.push(dt);
    if (this.frameTimes.length < 120) return;
    const avg = this.frameTimes.reduce((a, b) => a + b, 0) / this.frameTimes.length;
    this.frameTimes = [];
    const ratio = this.renderer.getPixelRatio();
    if (avg > 1 / 40 && ratio > 1) this.renderer.setPixelRatio(Math.max(1, ratio - 0.25));
  }

  setActive(active) {
    this.active = active;
    if (active) this.timer.reset?.();
  }

  /** Visual extraction sequence. The number is decided by the game engine beforehand. */
  async extract(number, { fast = false } = {}) {
    await this.ready;
    const k = fast ? 0.35 : 1;
    const ball = this.balls.find((b) => b.number === number);
    const tl = [];

    if (this.withHero && this.heroPivot.visible) {
      const prev = this.heroPivot;
      tl.push(gsap.to(prev.scale, { x: 0.001, y: 0.001, z: 0.001, duration: 0.35 * k, ease: 'power2.in' }));
      tl.push(gsap.to(prev.position, { y: prev.position.y - this.heroRest.r * 0.8, duration: 0.35 * k, ease: 'power2.in' }));
      gsap.to(this.halo.material, { opacity: 0, duration: 0.3 * k });
    }

    this.targetOmega = SPIN_OMEGA;
    this.agitation = 1;
    await new Promise((r) => setTimeout(r, 650 * k));

    if (this.withHero) this.paintHero(number);

    const worldEnd = new THREE.Vector3();
    if (ball) {
      ball.exiting = true;
      const start = ball.p.clone();
      const chuteStart = this.chuteCurve.getPointAt(0);
      const state = { t: 0 };
      await gsap.to(state, {
        t: 1,
        duration: 0.6 * k,
        ease: 'power1.in',
        onUpdate: () => {
          if (state.t < 0.25) ball.mesh.position.lerpVectors(start, chuteStart, state.t / 0.25);
          else ball.mesh.position.copy(this.chuteCurve.getPointAt((state.t - 0.25) / 0.75));
          ball.mesh.rotateZ(-0.25);
        },
      });
      ball.mesh.getWorldPosition(worldEnd);
      this.rig.remove(ball.mesh);
      this.balls = this.balls.filter((b) => b !== ball);
    } else {
      this.rig.localToWorld(worldEnd.copy(this.chuteEnd));
    }
    this.targetOmega = IDLE_OMEGA;
    this.agitation = 0;

    if (!this.withHero) return;
    const rest = this.heroRest;
    this.heroTween = true;
    gsap.killTweensOf([this.heroPivot.position, this.heroPivot.scale, this.hero.rotation]);
    this.heroPivot.position.copy(worldEnd);
    this.heroPivot.scale.setScalar(BALL_R * this.rigScale);
    this.heroPivot.visible = true;
    this.hero.rotation.set(-0.6, -Math.PI * 3.2, 0.25);
    const flight = 0.85 * k;
    this.halo.position.set(rest.x, rest.y, rest.z - rest.r * 0.6);
    this.halo.scale.setScalar(rest.r * 3.4);
    await Promise.all([
      gsap.to(this.heroPivot.position, { x: rest.x, z: rest.z, duration: flight, ease: 'power3.out' }),
      gsap.timeline()
        .to(this.heroPivot.position, { y: rest.y + rest.r * 0.18, duration: flight * 0.7, ease: 'power2.out' })
        .to(this.heroPivot.position, { y: rest.y, duration: flight * 0.45, ease: 'bounce.out' }),
      gsap.to(this.heroPivot.scale, { x: rest.r, y: rest.r, z: rest.r, duration: flight, ease: 'back.out(1.3)' }),
      gsap.to(this.hero.rotation, { x: 0, y: 0, z: 0, duration: flight * 1.15, ease: 'back.out(1.6)' }),
      gsap.to(this.halo.material, { opacity: 0.32, duration: flight, delay: flight * 0.4 }),
    ]);
    this.heroTween = false;
  }

  /** Screen rectangle (container-relative CSS px) of the presented ball. */
  heroScreenRect() {
    if (!this.heroPivot?.visible) return null;
    const rect = this.container.getBoundingClientRect();
    const c = this.heroPivot.position.clone().project(this.camera);
    const edge = this.heroPivot.position.clone().add(new THREE.Vector3(this.heroPivot.scale.x, 0, 0)).project(this.camera);
    const x = rect.left + ((c.x + 1) / 2) * rect.width;
    const y = rect.top + ((1 - c.y) / 2) * rect.height;
    const r = Math.abs(((edge.x - c.x) / 2) * rect.width);
    return { x, y, r };
  }

  dispose() {
    cancelAnimationFrame(this.raf);
    this.resizeObserver?.disconnect();
    this.scene?.traverse((o) => {
      o.geometry?.dispose();
      if (o.material) {
        o.material.map?.dispose();
        o.material.dispose();
      }
    });
    this.materialCache.forEach((m) => { m.map?.dispose(); m.dispose(); });
    this.envTexture?.dispose();
    this.renderer?.dispose();
    this.renderer?.domElement.remove();
  }
}
