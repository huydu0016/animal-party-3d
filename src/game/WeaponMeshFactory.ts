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
 * Builds a tactile, toy-box 3D weapon model centered near its grip/center.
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
      const ironMat = new THREE.MeshPhysicalMaterial({
        color: 0x262b35,
        roughness: 0.36,
        metalness: 0.68,
        clearcoat: 0.25,
        clearcoatRoughness: 0.35,
      });
      const rimMat = new THREE.MeshStandardMaterial({
        color: 0x9aa6b8,
        roughness: 0.26,
        metalness: 0.84,
      });
      const woodMat = new THREE.MeshPhysicalMaterial({
        color: 0xb6703c,
        roughness: 0.58,
        metalness: 0.04,
        clearcoat: 0.2,
      });

      // Beveled recessed cast-iron skillet dish via LatheGeometry
      const panProfile = [
        new THREE.Vector2(0.001, -0.045),
        new THREE.Vector2(0.28, -0.045),
        new THREE.Vector2(0.32, -0.03),
        new THREE.Vector2(0.37, 0.045),
        new THREE.Vector2(0.355, 0.055),
        new THREE.Vector2(0.335, 0.042),
        new THREE.Vector2(0.285, -0.02),
        new THREE.Vector2(0.001, -0.02),
      ];
      const panDish = new THREE.Mesh(new THREE.LatheGeometry(panProfile, 26), ironMat);
      panDish.position.set(0, 0, 0.46);
      panDish.castShadow = true;
      panDish.receiveShadow = true;
      group.add(panDish);

      const panRim = new THREE.Mesh(new THREE.TorusGeometry(0.355, 0.022, 10, 26), rimMat);
      panRim.rotation.x = Math.PI / 2;
      panRim.position.set(0, 0.048, 0.46);
      group.add(panRim);

      // Riveted steel collar bracket
      const collar = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.052, 0.18), ironMat);
      collar.position.set(0, 0.012, 0.11);
      collar.castShadow = true;
      group.add(collar);

      for (const side of [-1, 1]) {
        const rivet = new THREE.Mesh(new THREE.SphereGeometry(0.016, 8, 8), rimMat);
        rivet.position.set(side * 0.034, 0.042, 0.145);
        group.add(rivet);
      }

      // Turned hardwood handle + hanging loop ring
      const handle = new THREE.Mesh(new THREE.CapsuleGeometry(0.044, 0.34, 8, 14), woodMat);
      handle.rotation.x = Math.PI / 2;
      handle.position.set(0, 0.018, -0.14);
      handle.castShadow = true;
      group.add(handle);

      const hangLoop = new THREE.Mesh(new THREE.TorusGeometry(0.034, 0.01, 8, 16), rimMat);
      hangLoop.rotation.x = Math.PI / 2;
      hangLoop.position.set(0, 0.018, -0.36);
      group.add(hangLoop);
      break;
    }

    case 'bat': {
      const woodMat = new THREE.MeshPhysicalMaterial({
        color: 0xdfaa68,
        roughness: 0.44,
        metalness: 0.04,
        clearcoat: 0.35,
        clearcoatRoughness: 0.28,
      });
      const tapeMat = new THREE.MeshStandardMaterial({
        color: 0xef476f,
        roughness: 0.74,
        metalness: 0.03,
      });
      const whiteTapeMat = new THREE.MeshStandardMaterial({
        color: 0xfff5e8,
        roughness: 0.76,
      });

      // Smooth pro-lathed baseball bat silhouette (knob -> handle -> barrel -> rounded tip)
      const batProfile = [
        new THREE.Vector2(0.001, -0.22),
        new THREE.Vector2(0.068, -0.2),
        new THREE.Vector2(0.068, -0.165),
        new THREE.Vector2(0.042, -0.14),
        new THREE.Vector2(0.044, 0.12),
        new THREE.Vector2(0.062, 0.34),
        new THREE.Vector2(0.094, 0.62),
        new THREE.Vector2(0.098, 0.8),
        new THREE.Vector2(0.075, 0.86),
        new THREE.Vector2(0.001, 0.885),
      ];
      const batMesh = new THREE.Mesh(new THREE.LatheGeometry(batProfile, 20), woodMat);
      batMesh.rotation.x = Math.PI / 2;
      batMesh.castShadow = true;
      batMesh.receiveShadow = true;
      group.add(batMesh);

      // Wrapped athletic grip tape + barrel accent rings
      const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.046, 0.25, 14), tapeMat);
      grip.rotation.x = Math.PI / 2;
      grip.position.set(0, 0, -0.02);
      group.add(grip);

      for (let r = 0; r < 4; r++) {
        const wrap = new THREE.Mesh(new THREE.TorusGeometry(0.047, 0.005, 6, 14), whiteTapeMat);
        wrap.position.set(0, 0, -0.11 + r * 0.06);
        wrap.rotation.y = 0.22;
        group.add(wrap);
      }

      const barrelBand = new THREE.Mesh(new THREE.CylinderGeometry(0.092, 0.088, 0.065, 16), tapeMat);
      barrelBand.rotation.x = Math.PI / 2;
      barrelBand.position.set(0, 0, 0.58);
      group.add(barrelBand);
      break;
    }

    case 'bomb': {
      bombBodyMat = new THREE.MeshStandardMaterial({
        color: 0x1b1f29,
        roughness: 0.22,
        metalness: 0.58,
        emissive: 0x000000,
        emissiveIntensity: 0,
      });
      const brassMat = new THREE.MeshStandardMaterial({
        color: 0xf0ba4e,
        roughness: 0.28,
        metalness: 0.78,
      });
      const ropeMat = new THREE.MeshStandardMaterial({
        color: 0xdec69e,
        roughness: 0.88,
      });

      const sphere = new THREE.Mesh(new THREE.SphereGeometry(0.295, 24, 20), bombBodyMat);
      sphere.position.set(0, 0.05, 0.14);
      sphere.castShadow = true;
      sphere.receiveShadow = true;
      group.add(sphere);

      const collarRim = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.022, 8, 18), brassMat);
      collarRim.rotation.x = Math.PI / 2;
      collarRim.position.set(0, 0.32, 0.14);
      group.add(collarRim);

      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.115, 0.09, 16), brassMat);
      cap.position.set(0, 0.355, 0.14);
      cap.castShadow = true;
      group.add(cap);

      // Curved braided S-arc fuse
      const fuseCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, 0.39, 0.14),
        new THREE.Vector3(0.03, 0.47, 0.15),
        new THREE.Vector3(0.095, 0.53, 0.14),
      ]);
      const fuse = new THREE.Mesh(new THREE.TubeGeometry(fuseCurve, 12, 0.022, 8, false), ropeMat);
      group.add(fuse);

      const sparkCoreMat = new THREE.MeshBasicMaterial({ color: 0xfff3b0 });
      const sparkOuterMat = new THREE.MeshBasicMaterial({ color: 0xff5a1f });
      fuseSpark = new THREE.Mesh(new THREE.OctahedronGeometry(0.082, 0), sparkOuterMat);
      fuseSpark.position.set(0.1, 0.54, 0.14);
      const innerStar = new THREE.Mesh(new THREE.OctahedronGeometry(0.052, 0), sparkCoreMat);
      innerStar.rotation.y = Math.PI / 4;
      fuseSpark.add(innerStar);
      group.add(fuseSpark);

      // Crisp danger emblem on front
      const badge = new THREE.Mesh(
        new THREE.CircleGeometry(0.088, 16),
        new THREE.MeshBasicMaterial({ color: 0xff595e })
      );
      badge.position.set(0, 0.065, 0.438);
      group.add(badge);
      break;
    }

    case 'mallet': {
      const redMat = new THREE.MeshPhysicalMaterial({
        color: 0xff3b5c,
        roughness: 0.42,
        metalness: 0.06,
        clearcoat: 0.35,
      });
      const yellowMat = new THREE.MeshPhysicalMaterial({
        color: 0xffd23f,
        roughness: 0.38,
        metalness: 0.08,
        clearcoat: 0.35,
      });
      const creamMat = new THREE.MeshStandardMaterial({
        color: 0xfff8ea,
        roughness: 0.45,
      });
      const gripMat = new THREE.MeshPhysicalMaterial({
        color: 0x3a86ff,
        roughness: 0.48,
        metalness: 0.06,
        clearcoat: 0.25,
      });

      const handle = new THREE.Mesh(new THREE.CapsuleGeometry(0.05, 0.66, 8, 14), gripMat);
      handle.rotation.x = Math.PI / 2;
      handle.position.set(0, 0, 0.2);
      handle.castShadow = true;
      group.add(handle);

      const pommel = new THREE.Mesh(new THREE.SphereGeometry(0.072, 12, 10), yellowMat);
      pommel.position.set(0, 0, -0.15);
      group.add(pommel);

      const head = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.58, 22), redMat);
      head.rotation.z = Math.PI / 2;
      head.position.set(0, 0, 0.58);
      head.castShadow = true;
      head.receiveShadow = true;
      group.add(head);

      // Domed squeaky carnival accordion end-caps
      for (const side of [-1, 1]) {
        const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.262, 0.262, 0.08, 22), yellowMat);
        ring.rotation.z = Math.PI / 2;
        ring.position.set(side * 0.295, 0, 0.58);
        ring.castShadow = true;
        group.add(ring);

        const squeaker = new THREE.Mesh(new THREE.SphereGeometry(0.225, 18, 14), creamMat);
        squeaker.scale.set(0.32, 1, 1);
        squeaker.position.set(side * 0.34, 0, 0.58);
        squeaker.castShadow = true;
        group.add(squeaker);
      }

      // Studded central collar band
      const band = new THREE.Mesh(new THREE.CylinderGeometry(0.256, 0.256, 0.13, 22), yellowMat);
      band.rotation.z = Math.PI / 2;
      band.position.set(0, 0, 0.58);
      group.add(band);

      for (let s = 0; s < 6; s++) {
        const a = (s / 6) * Math.PI * 2;
        const stud = new THREE.Mesh(new THREE.SphereGeometry(0.028, 8, 8), creamMat);
        stud.position.set(0, Math.cos(a) * 0.255, 0.58 + Math.sin(a) * 0.255);
        group.add(stud);
      }
      break;
    }

    case 'candy': {
      candyGlowMat = new THREE.MeshStandardMaterial({
        color: 0xffd13b,
        roughness: 0.22,
        metalness: 0.38,
        emissive: 0xff9f1c,
        emissiveIntensity: 0.55,
      });
      const wrapMat = new THREE.MeshPhysicalMaterial({
        color: 0xff5ca8,
        roughness: 0.34,
        metalness: 0.14,
        clearcoat: 0.5,
      });
      const starMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        emissive: 0xffe66d,
        emissiveIntensity: 0.68,
        roughness: 0.18,
      });

      // Plump rounded golden candy core
      const core = new THREE.Mesh(new THREE.CapsuleGeometry(0.185, 0.18, 12, 20), candyGlowMat);
      core.position.set(0, 0.15, 0);
      core.castShadow = true;
      group.add(core);

      // Fluted wrapper fan twists on top & bottom
      for (const dir of [-1, 1]) {
        const twist = new THREE.Mesh(new THREE.ConeGeometry(0.175, 0.2, 10), wrapMat);
        twist.position.set(0, 0.15 + dir * 0.31, 0);
        twist.rotation.x = dir > 0 ? Math.PI : 0;
        twist.castShadow = true;
        group.add(twist);

        const knotRing = new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.022, 8, 14), wrapMat);
        knotRing.rotation.x = Math.PI / 2;
        knotRing.position.set(0, 0.15 + dir * 0.22, 0);
        group.add(knotRing);
      }

      for (const zSide of [-1, 1]) {
        const starBadge = new THREE.Mesh(new THREE.OctahedronGeometry(0.12, 0), starMat);
        starBadge.scale.set(1, 1, 0.45);
        starBadge.position.set(0, 0.15, zSide * 0.185);
        group.add(starBadge);
      }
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
