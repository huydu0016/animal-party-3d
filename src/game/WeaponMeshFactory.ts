import * as THREE from 'three';
import type { WeaponSnapshot, WeaponType } from '../../shared/types';

export interface WeaponVisual {
  id: string;
  type: WeaponType;
  root: THREE.Group;
  bodyGroup: THREE.Group;
  parachuteGroup: THREE.Group;
  targetRing: THREE.Mesh;
  fuseSpark: THREE.Mesh | null;
  bombBodyMat: THREE.MeshStandardMaterial | null;
  candyGlowMat: THREE.MeshStandardMaterial | null;
  renderPos: THREE.Vector3;
}

/**
 * Builds a cute readable 3D weapon model centered near its grip/center.
 * Shared by both ground weapon pickups and fighter hand-mounted weapons.
 */
export function createWeaponModel(type: WeaponType): {
  group: THREE.Group;
  fuseSpark: THREE.Mesh | null;
  bombBodyMat: THREE.MeshStandardMaterial | null;
  candyGlowMat: THREE.MeshStandardMaterial | null;
} {
  const group = new THREE.Group();
  let fuseSpark: THREE.Mesh | null = null;
  let bombBodyMat: THREE.MeshStandardMaterial | null = null;
  let candyGlowMat: THREE.MeshStandardMaterial | null = null;

  switch (type) {
    case 'pan': {
      const ironMat = new THREE.MeshStandardMaterial({
        color: 0x2b303a,
        roughness: 0.42,
        metalness: 0.65,
      });
      const rimMat = new THREE.MeshStandardMaterial({
        color: 0x8e99a8,
        roughness: 0.3,
        metalness: 0.8,
      });
      const woodMat = new THREE.MeshStandardMaterial({
        color: 0xb06d3b,
        roughness: 0.68,
        metalness: 0.05,
      });

      const panDisc = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.31, 0.1, 18), ironMat);
      panDisc.position.set(0, 0, 0.45);
      panDisc.castShadow = true;
      panDisc.receiveShadow = true;
      group.add(panDisc);

      const panRim = new THREE.Mesh(new THREE.TorusGeometry(0.35, 0.032, 8, 20), rimMat);
      panRim.rotation.x = Math.PI / 2;
      panRim.position.set(0, 0.045, 0.45);
      group.add(panRim);

      const neck = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.06, 0.18), ironMat);
      neck.position.set(0, 0.01, 0.12);
      neck.castShadow = true;
      group.add(neck);

      const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.052, 0.42, 10), woodMat);
      handle.rotation.x = Math.PI / 2;
      handle.position.set(0, 0.02, -0.14);
      handle.castShadow = true;
      group.add(handle);
      break;
    }

    case 'bat': {
      const woodMat = new THREE.MeshStandardMaterial({
        color: 0xdba362,
        roughness: 0.52,
        metalness: 0.06,
      });
      const tapeMat = new THREE.MeshStandardMaterial({
        color: 0xef476f,
        roughness: 0.72,
        metalness: 0.04,
      });

      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.042, 0.96, 14), woodMat);
      barrel.rotation.x = Math.PI / 2;
      barrel.position.set(0, 0, 0.36);
      barrel.castShadow = true;
      barrel.receiveShadow = true;
      group.add(barrel);

      const tipCap = new THREE.Mesh(new THREE.SphereGeometry(0.095, 12, 10), woodMat);
      tipCap.position.set(0, 0, 0.84);
      tipCap.scale.set(1, 1, 0.55);
      group.add(tipCap);

      const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.046, 0.048, 0.28, 12), tapeMat);
      grip.rotation.x = Math.PI / 2;
      grip.position.set(0, 0, -0.04);
      group.add(grip);

      const stripe = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.072, 0.07, 12), tapeMat);
      stripe.rotation.x = Math.PI / 2;
      stripe.position.set(0, 0, 0.58);
      group.add(stripe);

      const knob = new THREE.Mesh(new THREE.CylinderGeometry(0.064, 0.056, 0.05, 12), woodMat);
      knob.rotation.x = Math.PI / 2;
      knob.position.set(0, 0, -0.18);
      group.add(knob);
      break;
    }

    case 'bomb': {
      bombBodyMat = new THREE.MeshStandardMaterial({
        color: 0x1e222b,
        roughness: 0.28,
        metalness: 0.52,
        emissive: 0x000000,
        emissiveIntensity: 0,
      });
      const brassMat = new THREE.MeshStandardMaterial({
        color: 0xe9b44c,
        roughness: 0.35,
        metalness: 0.72,
      });
      const ropeMat = new THREE.MeshStandardMaterial({
        color: 0xd9c29c,
        roughness: 0.88,
      });
      const sparkMat = new THREE.MeshBasicMaterial({ color: 0xff5a1f });

      const sphere = new THREE.Mesh(new THREE.SphereGeometry(0.29, 18, 16), bombBodyMat);
      sphere.position.set(0, 0.05, 0.14);
      sphere.castShadow = true;
      sphere.receiveShadow = true;
      group.add(sphere);

      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 0.1, 12), brassMat);
      cap.position.set(0, 0.34, 0.14);
      cap.castShadow = true;
      group.add(cap);

      const fuse = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.18, 8), ropeMat);
      fuse.position.set(0.04, 0.45, 0.14);
      fuse.rotation.z = -0.35;
      group.add(fuse);

      fuseSpark = new THREE.Mesh(new THREE.OctahedronGeometry(0.075, 0), sparkMat);
      fuseSpark.position.set(0.08, 0.54, 0.14);
      group.add(fuseSpark);

      // Cute warning skull/star emblem on front
      const badge = new THREE.Mesh(
        new THREE.CircleGeometry(0.09, 12),
        new THREE.MeshBasicMaterial({ color: 0xff595e })
      );
      badge.position.set(0, 0.07, 0.435);
      group.add(badge);
      break;
    }

    case 'mallet': {
      const redMat = new THREE.MeshStandardMaterial({
        color: 0xff3b5c,
        roughness: 0.55,
        metalness: 0.08,
      });
      const yellowMat = new THREE.MeshStandardMaterial({
        color: 0xffd23f,
        roughness: 0.48,
        metalness: 0.08,
      });
      const gripMat = new THREE.MeshStandardMaterial({
        color: 0x3a86ff,
        roughness: 0.6,
        metalness: 0.06,
      });

      const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.055, 0.72, 12), gripMat);
      handle.rotation.x = Math.PI / 2;
      handle.position.set(0, 0, 0.2);
      handle.castShadow = true;
      group.add(handle);

      const head = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.62, 16), redMat);
      head.rotation.z = Math.PI / 2;
      head.position.set(0, 0, 0.58);
      head.castShadow = true;
      head.receiveShadow = true;
      group.add(head);

      for (const side of [-1, 1]) {
        const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.1, 16), yellowMat);
        cap.rotation.z = Math.PI / 2;
        cap.position.set(side * 0.31, 0, 0.58);
        cap.castShadow = true;
        group.add(cap);
      }

      const band = new THREE.Mesh(new THREE.CylinderGeometry(0.255, 0.255, 0.12, 16), yellowMat);
      band.rotation.z = Math.PI / 2;
      band.position.set(0, 0, 0.58);
      group.add(band);
      break;
    }

    case 'candy': {
      candyGlowMat = new THREE.MeshStandardMaterial({
        color: 0xffd13b,
        roughness: 0.25,
        metalness: 0.35,
        emissive: 0xff9f1c,
        emissiveIntensity: 0.55,
      });
      const wrapMat = new THREE.MeshStandardMaterial({
        color: 0xff5ca8,
        roughness: 0.42,
        metalness: 0.12,
      });
      const starMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        emissive: 0xffe66d,
        emissiveIntensity: 0.6,
        roughness: 0.2,
      });

      const core = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.42, 16), candyGlowMat);
      core.position.set(0, 0.15, 0);
      core.castShadow = true;
      group.add(core);

      for (const dir of [-1, 1]) {
        const twist = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.2, 8), wrapMat);
        twist.position.set(0, 0.15 + dir * 0.27, 0);
        twist.rotation.x = dir > 0 ? Math.PI : 0;
        twist.castShadow = true;
        group.add(twist);
      }

      const starBadge = new THREE.Mesh(new THREE.OctahedronGeometry(0.14, 0), starMat);
      starBadge.position.set(0, 0.15, 0.2);
      group.add(starBadge);
      break;
    }
  }

  return { group, fuseSpark, bombBodyMat, candyGlowMat };
}

/**
 * Manages ground & parachuting weapon visuals in the arena.
 */
export class WeaponMeshFactory {
  public createWeaponVisual(snapshot: WeaponSnapshot): WeaponVisual {
    const root = new THREE.Group();
    const bodyGroup = new THREE.Group();
    root.add(bodyGroup);

    const { group, fuseSpark, bombBodyMat, candyGlowMat } = createWeaponModel(snapshot.type);
    // Offset slightly so the weapon spins nicely around its geometric center on the ground
    group.position.set(0, 0.12, snapshot.type === 'candy' ? 0 : -0.2);
    bodyGroup.add(group);

    const parachuteGroup = this.buildParachute();
    parachuteGroup.visible = snapshot.dropping;
    bodyGroup.add(parachuteGroup);

    const ringGeo = new THREE.RingGeometry(0.45, 0.64, 24);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xffd13b,
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const targetRing = new THREE.Mesh(ringGeo, ringMat);
    targetRing.visible = snapshot.dropping;
    root.add(targetRing);

    const visual: WeaponVisual = {
      id: snapshot.id,
      type: snapshot.type,
      root,
      bodyGroup,
      parachuteGroup,
      targetRing,
      fuseSpark,
      bombBodyMat,
      candyGlowMat,
      renderPos: new THREE.Vector3(snapshot.x, snapshot.y, snapshot.z),
    };
    this.updateWeaponVisual(visual, snapshot, 0, 1 / 60, 0);
    return visual;
  }

  public updateWeaponVisual(
    visual: WeaponVisual,
    snapshot: WeaponSnapshot,
    time: number,
    dt = 1 / 60,
    leadTime = 0
  ): void {
    const isHeld = snapshot.holderId !== null;
    visual.root.visible = !isHeld;
    if (isHeld) {
      visual.renderPos.set(snapshot.x, snapshot.y, snapshot.z);
      return;
    }

    const targetX = snapshot.x + snapshot.vx * leadTime;
    const targetY = snapshot.y + snapshot.vy * leadTime;
    const targetZ = snapshot.z + snapshot.vz * leadTime;
    const dx = targetX - visual.renderPos.x;
    const dy = targetY - visual.renderPos.y;
    const dz = targetZ - visual.renderPos.z;
    const distSq = dx * dx + dy * dy + dz * dz;

    if (distSq > 25) {
      visual.renderPos.set(targetX, targetY, targetZ);
    } else {
      const alpha = 1 - Math.exp(-20 * dt);
      visual.renderPos.x += dx * alpha;
      visual.renderPos.y += dy * alpha;
      visual.renderPos.z += dz * alpha;
    }

    visual.bodyGroup.position.copy(visual.renderPos);
    visual.bodyGroup.rotation.set(
      snapshot.dropping ? Math.sin(time * 3.2) * 0.12 : 0,
      snapshot.rotY + (snapshot.type === 'candy' ? time * 2.2 : 0),
      snapshot.dropping ? Math.cos(time * 2.6) * 0.12 : 0
    );

    visual.parachuteGroup.visible = snapshot.dropping;
    visual.targetRing.visible = snapshot.dropping;
    if (snapshot.dropping) {
      visual.targetRing.position.set(
        visual.renderPos.x,
        snapshot.dropTargetY + 0.04,
        visual.renderPos.z
      );
      const pulse = 0.88 + Math.sin(time * 7) * 0.14;
      visual.targetRing.scale.setScalar(pulse);
    }

    if (snapshot.type === 'bomb' && visual.bombBodyMat) {
      const lit = snapshot.fuseTimer > 0 && snapshot.maxFuse > 0;
      if (lit) {
        const urgency = 1 - Math.min(1, snapshot.fuseTimer / snapshot.maxFuse);
        const flashFreq = 6 + urgency * 24;
        const flash = 0.5 + 0.5 * Math.sin(time * flashFreq);
        visual.bombBodyMat.emissive.setHex(0xff2a2a);
        visual.bombBodyMat.emissiveIntensity = flash * (0.65 + urgency * 1.15);
        if (visual.fuseSpark) {
          visual.fuseSpark.visible = true;
          const sparkScale = 0.8 + flash * 0.9;
          visual.fuseSpark.scale.setScalar(sparkScale);
          visual.fuseSpark.rotation.y = time * 12;
        }
      } else {
        visual.bombBodyMat.emissiveIntensity = 0;
        if (visual.fuseSpark) {
          visual.fuseSpark.visible = true;
          visual.fuseSpark.scale.setScalar(0.75 + Math.sin(time * 8) * 0.15);
        }
      }
    }

    if (snapshot.type === 'candy' && visual.candyGlowMat) {
      visual.candyGlowMat.emissiveIntensity = 0.48 + Math.sin(time * 5.2) * 0.22;
    }
  }

  public disposeWeaponVisual(visual: WeaponVisual): void {
    disposeHierarchy(visual.root);
  }

  private buildParachute(): THREE.Group {
    const group = new THREE.Group();
    group.position.set(0, 0.35, 0);

    const colors = [0xff595e, 0xffca3a, 0x1982c4, 0xffffff];
    const canopyRadius = 0.68;

    // 4 colored canopy wedges to form a cute striped toy parachute
    for (let i = 0; i < 4; i++) {
      const wedgeGeo = new THREE.SphereGeometry(
        canopyRadius,
        8,
        6,
        (i * Math.PI) / 2,
        Math.PI / 2,
        0,
        Math.PI * 0.48
      );
      const wedgeMat = new THREE.MeshStandardMaterial({
        color: colors[i],
        roughness: 0.7,
        side: THREE.DoubleSide,
      });
      const wedge = new THREE.Mesh(wedgeGeo, wedgeMat);
      wedge.position.y = 0.95;
      wedge.castShadow = true;
      group.add(wedge);
    }

    const cordMat = new THREE.MeshBasicMaterial({ color: 0xf4f4f6 });
    const angles = [0.4, Math.PI / 2 + 0.4, Math.PI + 0.4, (3 * Math.PI) / 2 + 0.4];
    for (const angle of angles) {
      const cordGeo = new THREE.CylinderGeometry(0.01, 0.01, 0.98, 4);
      const cord = new THREE.Mesh(cordGeo, cordMat);
      const rx = Math.cos(angle) * 0.32;
      const rz = Math.sin(angle) * 0.32;
      cord.position.set(rx, 0.5, rz);
      cord.lookAt(0, 0, 0);
      cord.rotateX(Math.PI / 2);
      group.add(cord);
    }

    return group;
  }
}

export function disposeHierarchy(root: THREE.Object3D): void {
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh || obj instanceof THREE.Sprite) {
      obj.geometry.dispose();
      const materials = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const mat of materials) {
        if (mat instanceof THREE.SpriteMaterial && mat.map) {
          mat.map.dispose();
        }
        mat.dispose();
      }
    }
  });
}
