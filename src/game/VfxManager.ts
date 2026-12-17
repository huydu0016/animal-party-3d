import * as THREE from 'three';
import type { GameEvent } from '../../shared/types';

export type SwingArcStyle = 'bat' | 'pan' | 'mallet' | 'haymaker';

interface ParticleItem {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  vel: THREE.Vector3;
  rotSpeed: THREE.Vector3;
  life: number;
  maxLife: number;
  gravity: number;
  startScale: number;
  endScale: number;
  active: boolean;
}

interface RingItem {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  life: number;
  maxLife: number;
  startScale: number;
  endScale: number;
  active: boolean;
}

interface SwingArcItem {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  style: SwingArcStyle;
  baseYaw: number;
  life: number;
  maxLife: number;
  active: boolean;
}

interface FinisherStarItem {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  vel: THREE.Vector3;
  rotSpeed: THREE.Vector3;
  life: number;
  maxLife: number;
  active: boolean;
}

interface PopupItem {
  sprite: THREE.Sprite;
  mat: THREE.SpriteMaterial;
  velY: number;
  life: number;
  maxLife: number;
  baseScale: number;
  active: boolean;
}

interface ConfettiItem {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  rotVel: THREE.Vector3;
  active: boolean;
}

const CONFETTI_COLORS = [0xff595e, 0xffca3a, 0x8ac926, 0x1982c4, 0x9b5de5, 0xff7b00];

const EMOTE_TEXT_MAP: Record<string, string> = {
  wave: '👋 HI!',
  dance: '🎵 QUẨY!',
  angry: '💢 GỪ!',
};

function easeOutBack(u: number): number {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(u - 1, 3) + c1 * Math.pow(u - 1, 2);
}

export class VfxManager {
  public readonly root = new THREE.Group();

  private readonly particles: ParticleItem[] = [];
  private readonly rings: RingItem[] = [];
  private readonly swingArcs: SwingArcItem[] = [];
  private readonly finisherStars: FinisherStarItem[] = [];
  private readonly popups: PopupItem[] = [];
  private readonly confetti: ConfettiItem[] = [];
  private readonly textTextureCache = new Map<string, THREE.CanvasTexture>();
  private readonly popupThrottle = new Map<string, number>();

  private readonly sparkGeo = new THREE.OctahedronGeometry(0.14, 0);
  private readonly puffGeo = new THREE.SphereGeometry(0.16, 8, 8);
  private readonly starGeo = this.createStarGeometry();
  private readonly ringGeo = new THREE.RingGeometry(0.32, 0.5, 24);
  private readonly swingArcGeo = new THREE.RingGeometry(0.68, 1.24, 18, 1, -Math.PI * 0.42, Math.PI * 0.84);
  private readonly batArcGeo = new THREE.RingGeometry(0.76, 1.5, 26, 1, -Math.PI * 0.58, Math.PI * 1.16);
  private readonly confettiGeo = new THREE.PlaneGeometry(0.18, 0.11);

  private readonly seenEventIds = new Set<string>();
  private readonly seenEventOrder: string[] = [];

  private confettiActive = false;
  private confettiCenter = new THREE.Vector3(0, 5.5, 0);

  constructor() {
    this.ringGeo.rotateX(-Math.PI / 2);
    this.swingArcGeo.rotateX(-Math.PI / 2);
    this.swingArcGeo.rotateY(-Math.PI / 2);
    this.batArcGeo.rotateX(-Math.PI / 2);
    this.batArcGeo.rotateY(-Math.PI / 2);

    // Pre-allocate particle pool (200)
    for (let i = 0; i < 200; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 1,
      });
      const mesh = new THREE.Mesh(i % 3 === 0 ? this.sparkGeo : this.puffGeo, mat);
      mesh.visible = false;
      this.root.add(mesh);
      this.particles.push({
        mesh,
        mat,
        vel: new THREE.Vector3(),
        rotSpeed: new THREE.Vector3(),
        life: 0,
        maxLife: 0.5,
        gravity: -16,
        startScale: 1,
        endScale: 0.1,
        active: false,
      });
    }

    // Pre-allocate shockwave ring pool (28)
    for (let i = 0; i < 28; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.85,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(this.ringGeo, mat);
      mesh.visible = false;
      this.root.add(mesh);
      this.rings.push({
        mesh,
        mat,
        life: 0,
        maxLife: 0.35,
        startScale: 0.4,
        endScale: 2.5,
        active: false,
      });
    }

    // Pre-allocate weapon swing arc pool (16)
    for (let i = 0; i < 16; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xffe066,
        transparent: true,
        opacity: 0.88,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(this.swingArcGeo, mat);
      mesh.rotation.order = 'YXZ';
      mesh.visible = false;
      this.root.add(mesh);
      this.swingArcs.push({
        mesh,
        mat,
        style: 'bat',
        baseYaw: 0,
        life: 0,
        maxLife: 0.2,
        active: false,
      });
    }

    // Pre-allocate comic finisher star burst pool (32)
    for (let i = 0; i < 32; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xffd13b,
        transparent: true,
        opacity: 1,
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(this.starGeo, mat);
      mesh.visible = false;
      this.root.add(mesh);
      this.finisherStars.push({
        mesh,
        mat,
        vel: new THREE.Vector3(),
        rotSpeed: new THREE.Vector3(),
        life: 0,
        maxLife: 0.6,
        active: false,
      });
    }

    // Pre-allocate floating comic billboard popups (14)
    for (let i = 0; i < 14; i++) {
      const mat = new THREE.SpriteMaterial({
        transparent: true,
        opacity: 1,
        depthTest: false,
        depthWrite: false,
      });
      const sprite = new THREE.Sprite(mat);
      sprite.visible = false;
      sprite.renderOrder = 30;
      this.root.add(sprite);
      this.popups.push({
        sprite,
        mat,
        velY: 1.5,
        life: 0,
        maxLife: 0.9,
        baseScale: 2.1,
        active: false,
      });
    }

    // Pre-allocate podium confetti pool (90)
    for (let i = 0; i < 90; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(this.confettiGeo, mat);
      mesh.visible = false;
      this.root.add(mesh);
      this.confetti.push({
        mesh,
        vel: new THREE.Vector3(),
        rotVel: new THREE.Vector3(),
        active: false,
      });
    }
  }

  public handleEvents(events: GameEvent[]): void {
    for (const ev of events) {
      if (this.seenEventIds.has(ev.id)) continue;
      this.rememberEvent(ev.id);

      const intensity = Math.max(0.5, Math.min(1.6, ev.intensity ?? 1));
      const isFinisher = (ev.intensity ?? 1) >= 1.5;

      switch (ev.type) {
        case 'hit': {
          const isHeavy =
            ev.weaponType === 'pan' ||
            ev.weaponType === 'mallet' ||
            ev.weaponType === 'bat' ||
            ev.text === 'MEGA POW!';
          this.spawnBurst(
            ev.x,
            ev.y + 0.3,
            ev.z,
            isHeavy ? 14 : 9,
            ev.text === 'MEGA POW!'
              ? [0xff9f1c, 0xffd13b, 0xffffff]
              : [0xffd13b, 0xff7b00, 0xffffff],
            5.5 * intensity,
            0.42,
            -10
          );
          this.spawnRing(
            ev.x,
            ev.y + 0.15,
            ev.z,
            isHeavy ? 0xff9f1c : 0xffffff,
            0.4,
            2.2 * intensity,
            0.32
          );
          if (isFinisher) {
            this.spawnFinisherStars(ev.x, ev.y + 0.45, ev.z);
          }
          const defaultText =
            ev.weaponType === 'pan'
              ? 'BONK!'
              : ev.weaponType === 'bat'
              ? 'HOMERUN!'
              : ev.weaponType === 'mallet'
              ? 'SQUEAK!'
              : 'POW!';
          this.spawnPopup(
            ev.x,
            ev.y + 1.0,
            ev.z,
            ev.text ?? defaultText,
            ev.text === 'MEGA POW!' ? '#ff9f1c' : isHeavy ? '#ffd23f' : '#ffffff',
            isFinisher || ev.text === 'MEGA POW!'
          );
          break;
        }

        case 'headbutt': {
          // Burst + shockwave only; real hit damage spawns impact popup
          this.spawnBurst(ev.x, ev.y + 0.3, ev.z, 11, [0xffffff, 0xffe066], 4.8, 0.38, -10);
          this.spawnRing(ev.x, ev.y + 0.15, ev.z, 0xffe066, 0.35, 1.9, 0.28);
          break;
        }

        case 'dropkick': {
          this.spawnBurst(ev.x, ev.y + 0.25, ev.z, 10, [0x72efdd, 0xffffff], 4.5, 0.35, -6);
          this.spawnRing(ev.x, ev.y + 0.2, ev.z, 0x4cc9f0, 0.3, 1.8, 0.28);
          break;
        }

        case 'ko': {
          this.spawnBurst(
            ev.x,
            ev.y + 0.5,
            ev.z,
            isFinisher ? 22 : 16,
            [0xffd13b, 0xff595e, 0xffffff],
            6.5 * (isFinisher ? 1.25 : 1),
            0.6,
            -12
          );
          this.spawnRing(ev.x, ev.y + 0.2, ev.z, 0xff595e, 0.4, isFinisher ? 3.9 : 2.8, 0.4);
          if (isFinisher) {
            this.spawnFinisherStars(ev.x, ev.y + 0.65, ev.z);
          }
          this.spawnPopup(ev.x, ev.y + 1.25, ev.z, ev.text ?? 'KO!', '#ff595e', true);
          break;
        }

        case 'wake': {
          this.spawnBurst(ev.x, ev.y + 0.4, ev.z, 10, [0x4cc9f0, 0x8ac926], 4.0, 0.45, -8);
          break;
        }

        case 'pickup': {
          this.spawnBurst(ev.x, ev.y + 0.3, ev.z, 8, [0xffd13b, 0xffffff], 3.4, 0.35, -6);
          break;
        }

        case 'powerup': {
          this.spawnBurst(
            ev.x,
            ev.y + 0.4,
            ev.z,
            18,
            [0xffd13b, 0xff5ca8, 0x72efdd],
            6.0,
            0.6,
            -5
          );
          this.spawnRing(ev.x, ev.y + 0.1, ev.z, 0xffd13b, 0.4, 3.0, 0.45);
          this.spawnPopup(ev.x, ev.y + 1.3, ev.z, 'SIÊU LỰC!', '#ffd13b', true);
          break;
        }

        case 'splash': {
          this.spawnBurst(
            ev.x,
            ev.y + 0.2,
            ev.z,
            isFinisher ? 28 : 22,
            [0x48cae4, 0x90e0ef, 0xffffff],
            7.2 * (isFinisher ? 1.18 : 1),
            0.68,
            -18,
            1.35
          );
          this.spawnRing(ev.x, ev.y + 0.08, ev.z, 0xffffff, 0.5, isFinisher ? 4.8 : 4.0, 0.52);
          if (isFinisher) {
            this.spawnFinisherStars(ev.x, ev.y + 0.85, ev.z);
          }
          this.spawnPopup(ev.x, ev.y + 1.2, ev.z, 'SPLASH!', '#4cc9f0', true);
          break;
        }

        case 'fallout': {
          this.spawnBurst(
            ev.x,
            ev.y + 0.5,
            ev.z,
            isFinisher ? 20 : 14,
            [0xffffff, 0xcaf0f8],
            5.0 * (isFinisher ? 1.22 : 1),
            0.55,
            -4,
            1.4
          );
          if (isFinisher) {
            this.spawnFinisherStars(ev.x, ev.y + 0.75, ev.z);
          }
          this.spawnPopup(ev.x, ev.y + 1.4, ev.z, 'QUẠC!', '#ffffff', true);
          break;
        }

        case 'explosion': {
          this.spawnBurst(
            ev.x,
            ev.y + 0.4,
            ev.z,
            28,
            [0xff4d1c, 0xffa62b, 0xffe66d, 0x2b2d42],
            10.5 * intensity,
            0.72,
            -14,
            1.9
          );
          this.spawnRing(ev.x, ev.y + 0.15, ev.z, 0xff7b00, 0.5, 5.8 * intensity, 0.45);
          this.spawnRing(ev.x, ev.y + 0.2, ev.z, 0xffe66d, 0.3, 4.2 * intensity, 0.35);
          if (isFinisher) {
            this.spawnFinisherStars(ev.x, ev.y + 0.65, ev.z);
          }
          this.spawnPopup(ev.x, ev.y + 1.4, ev.z, 'BOOM!', '#ff595e', true);
          break;
        }

        case 'throw': {
          this.spawnBurst(ev.x, ev.y + 0.35, ev.z, 8, [0xffffff, 0xffd166], 4.2, 0.35, -8);
          break;
        }

        case 'emote': {
          if (ev.text) {
            const mapped = EMOTE_TEXT_MAP[ev.text] ?? ev.text;
            this.spawnPopup(ev.x, ev.y + 1.35, ev.z, mapped, '#fff3b0', false);
          }
          break;
        }
      }
    }
  }

  public spawnSwingArc(
    x: number,
    y: number,
    z: number,
    facing: number,
    colorHex: number,
    style: SwingArcStyle = 'bat'
  ): void {
    for (const arc of this.swingArcs) {
      if (arc.active) continue;
      arc.active = true;
      arc.life = 0;
      arc.style = style;
      arc.baseYaw = facing;
      arc.mat.color.setHex(colorHex);
      arc.mat.opacity = 0.94;
      arc.mesh.geometry = style === 'bat' ? this.batArcGeo : this.swingArcGeo;

      if (style === 'bat') {
        // Wide ~208° horizontal homerun sweep
        arc.maxLife = 0.24;
        arc.mesh.position.set(x, y + 0.08, z);
        arc.mesh.rotation.set(0.06, facing - 1.15, 0);
        arc.mesh.scale.setScalar(0.92);
      } else if (style === 'pan') {
        // Crisp downward vertical silver-blue skillet arc
        arc.maxLife = 0.21;
        arc.mesh.position.set(x + Math.sin(facing) * 0.18, y + 0.24, z + Math.cos(facing) * 0.18);
        arc.mesh.rotation.set(-0.95, facing, Math.PI / 2);
        arc.mesh.scale.setScalar(0.88);
      } else if (style === 'mallet') {
        // Heavy vertical downward slam arc
        arc.maxLife = 0.24;
        arc.mesh.position.set(x + Math.sin(facing) * 0.24, y + 0.26, z + Math.cos(facing) * 0.24);
        arc.mesh.rotation.set(-1.05, facing, Math.PI / 2);
        arc.mesh.scale.setScalar(1.06);
      } else {
        // Fiery diagonal haymaker uppercut arc
        arc.maxLife = 0.22;
        arc.mesh.position.set(x + Math.sin(facing) * 0.15, y + 0.06, z + Math.cos(facing) * 0.15);
        arc.mesh.rotation.set(0.55, facing - 0.75, 0.58);
        arc.mesh.scale.setScalar(0.85);
      }

      arc.mesh.visible = true;
      break;
    }
  }

  public spawnMalletShockwave(x: number, groundY: number, z: number): void {
    this.spawnRing(x, groundY + 0.05, z, 0xff5ca8, 0.45, 4.3, 0.34);
    this.spawnRing(x, groundY + 0.07, z, 0xffd13b, 0.28, 3.1, 0.26);
    this.spawnBurst(x, groundY + 0.15, z, 10, [0xffd13b, 0xff5ca8, 0xffffff], 5.2, 0.36, -12, 0.9);
  }

  public spawnFinisherStars(x: number, y: number, z: number): void {
    this.spawnRing(x, y, z, 0xffd13b, 0.5, 4.6, 0.42);
    this.spawnRing(x, y + 0.08, z, 0xffffff, 0.35, 3.5, 0.34);

    const starColors = [0xffd13b, 0xffffff, 0x38e8ff, 0xff595e];
    let spawned = 0;
    for (const st of this.finisherStars) {
      if (st.active) continue;
      const angle = (spawned / 12) * Math.PI * 2 + (Math.random() - 0.5) * 0.3;
      const elev = 0.25 + Math.random() * 0.85;
      const spd = 6.2 + Math.random() * 4.5;

      st.active = true;
      st.life = 0;
      st.maxLife = 0.52 + Math.random() * 0.18;
      st.mesh.position.set(x, y, z);
      st.mesh.scale.setScalar(1.35 + Math.random() * 0.55);
      st.vel.set(
        Math.cos(angle) * Math.cos(elev) * spd,
        Math.sin(elev) * spd + 1.8,
        Math.sin(angle) * Math.cos(elev) * spd
      );
      st.rotSpeed.set(8 + Math.random() * 8, 8 + Math.random() * 8, 8 + Math.random() * 8);
      st.mat.color.setHex(starColors[spawned % starColors.length]);
      st.mat.opacity = 1;
      st.mesh.visible = true;

      spawned += 1;
      if (spawned >= 12) break;
    }
  }

  public spawnDust(x: number, y: number, z: number): void {
    this.spawnBurst(x, y, z, 3, [0xf8f9fa, 0xdee2e6], 2.0, 0.32, -3, 0.85);
  }

  public setConfettiActive(active: boolean, center?: THREE.Vector3): void {
    this.confettiActive = active;
    if (center) {
      this.confettiCenter.copy(center);
    }
    if (!active) {
      for (const c of this.confetti) {
        c.active = false;
        c.mesh.visible = false;
      }
      return;
    }

    for (const c of this.confetti) {
      this.resetConfettiPiece(c, true);
    }
  }

  public update(dt: number): void {
    for (const p of this.particles) {
      if (!p.active) continue;
      p.life += dt;
      if (p.life >= p.maxLife) {
        p.active = false;
        p.mesh.visible = false;
        continue;
      }
      const t = p.life / p.maxLife;
      p.vel.y += p.gravity * dt;
      p.mesh.position.addScaledVector(p.vel, dt);
      p.mesh.rotation.x += p.rotSpeed.x * dt;
      p.mesh.rotation.y += p.rotSpeed.y * dt;
      p.mesh.rotation.z += p.rotSpeed.z * dt;
      const scale = THREE.MathUtils.lerp(p.startScale, p.endScale, t);
      p.mesh.scale.setScalar(scale);
      p.mat.opacity = 1 - t * t;
    }

    for (const r of this.rings) {
      if (!r.active) continue;
      r.life += dt;
      if (r.life >= r.maxLife) {
        r.active = false;
        r.mesh.visible = false;
        continue;
      }
      const t = r.life / r.maxLife;
      const eased = 1 - (1 - t) * (1 - t);
      const s = THREE.MathUtils.lerp(r.startScale, r.endScale, eased);
      r.mesh.scale.setScalar(s);
      r.mat.opacity = (1 - t) * 0.85;
    }

    for (const arc of this.swingArcs) {
      if (!arc.active) continue;
      arc.life += dt;
      if (arc.life >= arc.maxLife) {
        arc.active = false;
        arc.mesh.visible = false;
        continue;
      }
      const t = arc.life / arc.maxLife;
      if (arc.style === 'bat') {
        arc.mesh.rotation.y = arc.baseYaw - 1.15 + t * 2.15;
        arc.mesh.scale.setScalar(THREE.MathUtils.lerp(0.92, 1.38, t));
      } else if (arc.style === 'pan') {
        arc.mesh.rotation.x = THREE.MathUtils.lerp(-0.95, 0.42, t);
        arc.mesh.scale.setScalar(THREE.MathUtils.lerp(0.88, 1.24, t));
      } else if (arc.style === 'mallet') {
        arc.mesh.rotation.x = THREE.MathUtils.lerp(-1.05, 0.48, t);
        arc.mesh.scale.setScalar(THREE.MathUtils.lerp(1.06, 1.38, t));
      } else {
        arc.mesh.rotation.y = arc.baseYaw - 0.75 + t * 1.6;
        arc.mesh.rotation.x = THREE.MathUtils.lerp(0.55, -0.45, t);
        arc.mesh.scale.setScalar(THREE.MathUtils.lerp(0.85, 1.34, t));
      }
      arc.mat.opacity = (1 - t) * 0.94;
    }

    for (const st of this.finisherStars) {
      if (!st.active) continue;
      st.life += dt;
      if (st.life >= st.maxLife) {
        st.active = false;
        st.mesh.visible = false;
        continue;
      }
      const t = st.life / st.maxLife;
      st.vel.y -= 10 * dt;
      st.mesh.position.addScaledVector(st.vel, dt);
      st.mesh.rotation.x += st.rotSpeed.x * dt;
      st.mesh.rotation.y += st.rotSpeed.y * dt;
      st.mesh.rotation.z += st.rotSpeed.z * dt;
      st.mesh.scale.setScalar(THREE.MathUtils.lerp(1.6, 0.15, t));
      st.mat.opacity = 1 - t * t;
    }

    for (const pop of this.popups) {
      if (!pop.active) continue;
      pop.life += dt;
      if (pop.life >= pop.maxLife) {
        pop.active = false;
        pop.sprite.visible = false;
        continue;
      }
      const t = pop.life / pop.maxLife;
      pop.sprite.position.y += pop.velY * dt * (1 - t * 0.45);
      const punch =
        t < 0.22
          ? easeOutBack(t / 0.22)
          : THREE.MathUtils.lerp(1.0, 0.94, (t - 0.22) / 0.78);
      pop.sprite.scale.set(pop.baseScale * punch, pop.baseScale * 0.5 * punch, 1);
      pop.mat.opacity = t > 0.65 ? Math.max(0, 1 - (t - 0.65) / 0.35) : 1;
    }

    if (this.confettiActive) {
      for (const c of this.confetti) {
        if (!c.active) continue;
        c.mesh.position.addScaledVector(c.vel, dt);
        c.mesh.position.x += Math.sin(c.mesh.position.y * 2.2 + c.rotVel.x) * dt * 0.8;
        c.mesh.rotation.x += c.rotVel.x * dt;
        c.mesh.rotation.y += c.rotVel.y * dt;
        c.mesh.rotation.z += c.rotVel.z * dt;
        if (c.mesh.position.y < -1.5) {
          this.resetConfettiPiece(c, false);
        }
      }
    }
  }

  public clear(): void {
    this.setConfettiActive(false);
    for (const p of this.particles) {
      p.active = false;
      p.mesh.visible = false;
    }
    for (const r of this.rings) {
      r.active = false;
      r.mesh.visible = false;
    }
    for (const arc of this.swingArcs) {
      arc.active = false;
      arc.mesh.visible = false;
    }
    for (const st of this.finisherStars) {
      st.active = false;
      st.mesh.visible = false;
    }
    for (const pop of this.popups) {
      pop.active = false;
      pop.sprite.visible = false;
    }
    this.seenEventIds.clear();
    this.seenEventOrder.length = 0;
    this.popupThrottle.clear();
  }

  public dispose(): void {
    this.clear();
    this.sparkGeo.dispose();
    this.puffGeo.dispose();
    this.starGeo.dispose();
    this.ringGeo.dispose();
    this.swingArcGeo.dispose();
    this.batArcGeo.dispose();
    this.confettiGeo.dispose();
    for (const p of this.particles) p.mat.dispose();
    for (const r of this.rings) r.mat.dispose();
    for (const arc of this.swingArcs) arc.mat.dispose();
    for (const st of this.finisherStars) st.mat.dispose();
    for (const pop of this.popups) pop.mat.dispose();
    for (const c of this.confetti) (c.mesh.material as THREE.Material).dispose();
    for (const tex of this.textTextureCache.values()) tex.dispose();
    this.textTextureCache.clear();
  }

  private createStarGeometry(): THREE.BufferGeometry {
    const shape = new THREE.Shape();
    const spikes = 4;
    const outerR = 0.22;
    const innerR = 0.085;
    for (let i = 0; i < spikes * 2; i++) {
      const r = i % 2 === 0 ? outerR : innerR;
      const a = (i / (spikes * 2)) * Math.PI * 2;
      const px = Math.cos(a) * r;
      const py = Math.sin(a) * r;
      if (i === 0) shape.moveTo(px, py);
      else shape.lineTo(px, py);
    }
    shape.closePath();
    return new THREE.ShapeGeometry(shape);
  }

  private spawnBurst(
    x: number,
    y: number,
    z: number,
    count: number,
    colors: number[],
    speed: number,
    maxLife: number,
    gravity: number,
    scale = 1
  ): void {
    let spawned = 0;
    for (const p of this.particles) {
      if (p.active) continue;
      const theta = Math.random() * Math.PI * 2;
      const elev = (Math.random() * 0.75 + 0.15) * Math.PI * 0.5;
      const spd = speed * (0.45 + Math.random() * 0.65);

      p.active = true;
      p.life = 0;
      p.maxLife = maxLife * (0.75 + Math.random() * 0.45);
      p.gravity = gravity;
      p.startScale = scale * (0.8 + Math.random() * 0.5);
      p.endScale = 0.08;
      p.mesh.position.set(x, y, z);
      p.mesh.scale.setScalar(p.startScale);
      p.vel.set(
        Math.cos(theta) * Math.cos(elev) * spd,
        Math.sin(elev) * spd + 1.2,
        Math.sin(theta) * Math.cos(elev) * spd
      );
      p.rotSpeed.set(Math.random() * 10, Math.random() * 10, Math.random() * 10);
      p.mat.color.setHex(colors[spawned % colors.length]);
      p.mat.opacity = 1;
      p.mesh.visible = true;

      spawned += 1;
      if (spawned >= count) break;
    }
  }

  private spawnRing(
    x: number,
    y: number,
    z: number,
    color: number,
    startScale: number,
    endScale: number,
    maxLife: number
  ): void {
    for (const r of this.rings) {
      if (r.active) continue;
      r.active = true;
      r.life = 0;
      r.maxLife = maxLife;
      r.startScale = startScale;
      r.endScale = endScale;
      r.mesh.position.set(x, y, z);
      r.mesh.scale.setScalar(startScale);
      r.mat.color.setHex(color);
      r.mat.opacity = 0.9;
      r.mesh.visible = true;
      break;
    }
  }

  private spawnPopup(
    x: number,
    y: number,
    z: number,
    text: string,
    color: string,
    priority: boolean
  ): void {
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const cellKey = `${Math.round(x * 0.8)}:${Math.round(z * 0.8)}`;
    const lastAt = this.popupThrottle.get(cellKey) ?? -Infinity;
    if (!priority && now - lastAt < 110) {
      return;
    }
    this.popupThrottle.set(cellKey, now);

    for (const pop of this.popups) {
      if (pop.active) continue;
      const tex = this.getOrCreateTextTexture(text, color);
      pop.mat.map = tex;
      pop.mat.opacity = 1;
      pop.mat.needsUpdate = true;
      pop.active = true;
      pop.life = 0;
      pop.maxLife = 0.85;
      pop.velY = 1.55;
      pop.baseScale = text.length > 6 ? 2.6 : 2.15;
      pop.sprite.position.set(
        x + (Math.random() - 0.5) * 0.9,
        y + (priority ? 0.25 : 0),
        z + (Math.random() - 0.5) * 0.9
      );
      pop.sprite.scale.set(0.01, 0.01, 1);
      pop.sprite.visible = true;
      break;
    }
  }

  private getOrCreateTextTexture(text: string, color: string): THREE.CanvasTexture {
    const key = `${text}|${color}`;
    const existing = this.textTextureCache.get(key);
    if (existing) return existing;

    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 128;
    const ctx = canvas.getContext('2d')!;

    ctx.clearRect(0, 0, canvas.width, canvas.height);

    ctx.save();
    ctx.translate(128, 64);
    ctx.fillStyle = 'rgba(36, 27, 53, 0.42)';
    ctx.beginPath();
    const spikes = 10;
    for (let i = 0; i < spikes * 2; i++) {
      const r = i % 2 === 0 ? 54 : 36;
      const a = (i / (spikes * 2)) * Math.PI * 2;
      const px = Math.cos(a) * r * 1.9;
      const py = Math.sin(a) * r * 0.85;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    ctx.font = '900 44px Fredoka, Nunito, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 10;
    ctx.strokeStyle = '#241b35';
    ctx.strokeText(text, 128, 64, 232);

    ctx.fillStyle = color;
    ctx.fillText(text, 128, 64, 232);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    this.textTextureCache.set(key, tex);
    return tex;
  }

  private resetConfettiPiece(c: ConfettiItem, randomY: boolean): void {
    c.active = true;
    c.mesh.visible = true;
    c.mesh.position.set(
      this.confettiCenter.x + (Math.random() - 0.5) * 11,
      randomY ? Math.random() * 8 : this.confettiCenter.y + Math.random() * 3,
      this.confettiCenter.z + (Math.random() - 0.5) * 7
    );
    c.vel.set((Math.random() - 0.5) * 1.2, -(1.6 + Math.random() * 1.6), (Math.random() - 0.5) * 1.2);
    c.rotVel.set(3 + Math.random() * 5, 3 + Math.random() * 5, 3 + Math.random() * 5);
  }

  private rememberEvent(id: string): void {
    this.seenEventIds.add(id);
    this.seenEventOrder.push(id);
    if (this.seenEventOrder.length > 300) {
      const oldest = this.seenEventOrder.shift();
      if (oldest) this.seenEventIds.delete(oldest);
    }
  }
}
