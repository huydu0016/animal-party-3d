import * as THREE from 'three';
import { ANIMALS } from '../../shared/constants';
import type { AccessoryId, AnimalId, FighterSnapshot, WeaponType } from '../../shared/types';
import type { CustomModelLoader } from './CustomModelLoader';
import { createWeaponModel, disposeHierarchy } from './WeaponMeshFactory';

export interface AnimalRig {
  id: string;
  animal: AnimalId;
  accessory: AccessoryId;
  root: THREE.Group;
  bodyPivot: THREE.Group;
  headPivot: THREE.Group;
  leftArmPivot: THREE.Group;
  rightArmPivot: THREE.Group;
  leftLegPivot: THREE.Group;
  rightLegPivot: THREE.Group;
  tailPivot: THREE.Group;
  earLeftPivot: THREE.Group | null;
  earRightPivot: THREE.Group | null;
  weaponMount: THREE.Group;
  weaponCache: Map<WeaponType, THREE.Group>;
  activeWeapon: WeaponType | null;
  awakeEyes: THREE.Group;
  koEyes: THREE.Group;
  leftEyelid: THREE.Mesh;
  rightEyelid: THREE.Mesh;
  leftBrow: THREE.Mesh;
  rightBrow: THREE.Mesh;
  dizzyRing: THREE.Group;
  powerAura: THREE.Group;
  crownMesh: THREE.Group;
  nameSprite: THREE.Sprite;
  nameCanvas: HTMLCanvasElement;
  nameCtx: CanvasRenderingContext2D;
  nameTexture: THREE.CanvasTexture;
  lastHudKey: string;
  // Species collar/bandana that hides cleanly if scarf is worn
  builtInCollar: THREE.Object3D | null;
  // Accessory mounts
  accessoryNodes: Record<Exclude<AccessoryId, 'none'>, THREE.Object3D>;
  scarfTailPivot: THREE.Group;
  capePivot: THREE.Group;
  // Custom .glb support
  proceduralParts: THREE.Object3D[];
  customModelContainer: THREE.Group;
  customMixer: THREE.AnimationMixer | null;
  hasCustomModel: boolean;
  // Smooth animation state
  earAngle: number;
  earVel: number;
  squash: number;
  squashVel: number;
  wasGrounded: boolean;
  walkPhase: number;
  blinkOffset: number;
  baseEarRotX: number;
  baseEarRotZ: number;
}

export interface RigUpdateOptions {
  isLeader?: boolean;
  showHud?: boolean;
  renderPos?: THREE.Vector3;
  renderFacing?: number;
}

interface PlushTexturePair {
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
}

let cachedPlushTextures: PlushTexturePair | null = null;

/**
 * Generates a singleton tileable 256x256 micro-fur fiber texture pair (bump + roughness)
 * so every plushie surface reads as soft stuffed-toy velvet without per-rig allocations.
 */
function getPlushTextures(): PlushTexturePair {
  if (cachedPlushTextures) return cachedPlushTextures;

  const size = 256;
  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d')!;

  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#ececec';
  rCtx.fillRect(0, 0, size, size);

  // Deterministic pseudo-random helper for consistent velvet grain
  let seed = 1337;
  const rand = (): number => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  for (let i = 0; i < 4200; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const len = 2.5 + rand() * 4.5;
    const angle = Math.PI * 0.5 + (rand() - 0.5) * 0.9;
    const dx = Math.cos(angle) * len;
    const dy = Math.sin(angle) * len;

    const shade = Math.floor(104 + rand() * 58);
    bCtx.strokeStyle = `rgb(${shade},${shade},${shade})`;
    bCtx.lineWidth = 0.8 + rand() * 0.8;
    bCtx.lineCap = 'round';

    const rShade = Math.floor(216 + rand() * 34);
    rCtx.strokeStyle = `rgb(${rShade},${rShade},${rShade})`;
    rCtx.lineWidth = 1.0 + rand() * 0.7;
    rCtx.lineCap = 'round';

    // Wrap across edges for seamless tiling
    for (const ox of [-size, 0, size]) {
      for (const oy of [-size, 0, size]) {
        const px = x + ox;
        const py = y + oy;
        if (px < -8 || px > size + 8 || py < -8 || py > size + 8) continue;
        bCtx.beginPath();
        bCtx.moveTo(px, py);
        bCtx.lineTo(px + dx, py + dy);
        bCtx.stroke();

        rCtx.beginPath();
        rCtx.moveTo(px, py);
        rCtx.lineTo(px + dx, py + dy);
        rCtx.stroke();
      }
    }
  }

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(3.5, 3.5);

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(3.5, 3.5);

  cachedPlushTextures = { bumpMap, roughnessMap };
  return cachedPlushTextures;
}

function plushMat(color: string | number, roughness = 0.92): THREE.MeshPhysicalMaterial {
  const { bumpMap, roughnessMap } = getPlushTextures();
  const base = new THREE.Color(color);
  const sheenColor = base.clone().lerp(new THREE.Color(0xfff5e8), 0.58);

  return new THREE.MeshPhysicalMaterial({
    color: base,
    roughness,
    metalness: 0,
    sheen: 0.92,
    sheenRoughness: 0.58,
    sheenColor,
    bumpMap,
    bumpScale: 0.02,
    roughnessMap,
  });
}

function acrylicMat(color: string | number): THREE.MeshPhysicalMaterial {
  return new THREE.MeshPhysicalMaterial({
    color,
    roughness: 0.08,
    metalness: 0.04,
    clearcoat: 1.0,
    clearcoatRoughness: 0.06,
  });
}

function makeCapsule(radius: number, length: number, mat: THREE.Material): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.CapsuleGeometry(radius, length, 8, 14), mat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

export class AnimalMeshFactory {
  public createRig(
    id: string,
    animal: AnimalId,
    displayName: string,
    playerColor: string,
    showHud = true,
    accessory: AccessoryId = 'none',
    customLoader?: CustomModelLoader
  ): AnimalRig {
    const meta = ANIMALS[animal];
    const primary = plushMat(meta.primaryColor);
    const secondary = plushMat(meta.secondaryColor);
    const accent = plushMat(meta.accentColor);
    const pawPadMat = plushMat('#ff8fab', 0.85);

    const root = new THREE.Group();
    const bodyPivot = new THREE.Group();
    bodyPivot.position.set(0, -0.06, 0);
    root.add(bodyPivot);

    const proceduralParts: THREE.Object3D[] = [];

    // Plumper pear-shaped plushie torso (upper chest + wider lower tummy)
    const torso = new THREE.Mesh(new THREE.SphereGeometry(0.39, 20, 18), primary);
    torso.scale.set(1.06, 1.05, 0.98);
    torso.position.set(0, 0.0, 0);
    torso.castShadow = true;
    torso.receiveShadow = true;
    bodyPivot.add(torso);
    proceduralParts.push(torso);

    const lowerTummy = new THREE.Mesh(new THREE.SphereGeometry(0.34, 16, 14), primary);
    lowerTummy.scale.set(1.16, 0.84, 1.05);
    lowerTummy.position.set(0, -0.1, 0.02);
    lowerTummy.castShadow = true;
    lowerTummy.receiveShadow = true;
    bodyPivot.add(lowerTummy);
    proceduralParts.push(lowerTummy);

    // Soft lighter belly patch + fluffy chest tuft
    const bellyColor = animal === 'panda' ? meta.primaryColor : meta.secondaryColor;
    const bellyMat = plushMat(bellyColor);
    const belly = new THREE.Mesh(new THREE.SphereGeometry(0.32, 16, 14), bellyMat);
    belly.scale.set(0.95, 0.98, 0.66);
    belly.position.set(0, -0.02, 0.22);
    belly.castShadow = true;
    belly.receiveShadow = true;
    bodyPivot.add(belly);
    proceduralParts.push(belly);

    const chestTuft = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 10), bellyMat);
    chestTuft.scale.set(1.15, 0.85, 0.72);
    chestTuft.position.set(0, 0.19, 0.26);
    bodyPivot.add(chestTuft);
    proceduralParts.push(chestTuft);

    // Panda classic black shoulder harness band
    if (animal === 'panda') {
      const band = new THREE.Mesh(new THREE.TorusGeometry(0.325, 0.098, 10, 20), secondary);
      band.rotation.x = Math.PI / 2 + 0.12;
      band.position.set(0, 0.22, -0.01);
      band.castShadow = true;
      bodyPivot.add(band);
      proceduralParts.push(band);
    }

    // Head pivot
    const headPivot = new THREE.Group();
    headPivot.position.set(0, 0.44, 0.04);
    bodyPivot.add(headPivot);
    proceduralParts.push(headPivot);

    const headMat = animal === 'panda' ? plushMat(meta.primaryColor) : primary;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.365, 22, 18), headMat);
    head.scale.set(1.08, 0.98, 1.02);
    head.castShadow = true;
    head.receiveShadow = true;
    headPivot.add(head);

    // Fluffy plush cheek puffs + rosy blush
    const blushMat = plushMat('#ff8fab', 0.9);
    const cheekFurMat = animal === 'panda' ? headMat : animal === 'corgi' || animal === 'cat' || animal === 'bunny' ? secondary : headMat;
    for (const side of [-1, 1]) {
      const cheekTuft = new THREE.Mesh(new THREE.SphereGeometry(0.115, 10, 10), cheekFurMat);
      cheekTuft.scale.set(1.05, 0.82, 0.72);
      cheekTuft.position.set(side * 0.28, -0.1, 0.19);
      headPivot.add(cheekTuft);

      const cheek = new THREE.Mesh(new THREE.SphereGeometry(0.068, 10, 10), blushMat);
      cheek.scale.set(1.12, 0.72, 0.55);
      cheek.position.set(side * 0.24, -0.065, 0.285);
      headPivot.add(cheek);
    }

    // Glossy acrylic eyes with double catchlights, blinking eyelids, expressive brows & KO 'X' eyes
    const { awakeEyes, koEyes, leftEyelid, rightEyelid, leftBrow, rightBrow } = this.buildEyes(
      headPivot,
      animal,
      headMat,
      animal === 'panda' ? secondary : plushMat(meta.primaryColor)
    );

    // Arms & weapon mount (weaponMount lives directly on rightArmPivot)
    const armMat = animal === 'panda' ? secondary : primary;
    const { leftArmPivot, rightArmPivot, weaponMount } = this.buildArms(
      bodyPivot,
      animal,
      armMat,
      secondary,
      pawPadMat
    );
    proceduralParts.push(leftArmPivot, rightArmPivot);

    // Legs & feet with cute toe beans on soles
    const legMat = animal === 'panda' ? secondary : animal === 'duck' ? accent : primary;
    const footMat =
      animal === 'duck' ? accent : animal === 'corgi' || animal === 'cat' ? secondary : legMat;
    const { leftLegPivot, rightLegPivot } = this.buildLegs(
      bodyPivot,
      animal,
      legMat,
      footMat,
      pawPadMat
    );
    proceduralParts.push(leftLegPivot, rightLegPivot);

    // Tail pivot
    const tailPivot = new THREE.Group();
    tailPivot.position.set(0, -0.15, -0.35);
    bodyPivot.add(tailPivot);
    proceduralParts.push(tailPivot);

    // Species-specific adorable features
    const { earLeftPivot, earRightPivot, baseEarRotX, baseEarRotZ, builtInCollar } =
      this.addSpeciesDetails(animal, bodyPivot, headPivot, tailPivot, primary, secondary, accent);

    // Build all 5 3D accessories (mounted cleanly on headPivot / bodyPivot)
    const { accessoryNodes, scarfTailPivot, capePivot } = this.buildAccessories(
      animal,
      headPivot,
      bodyPivot
    );

    // Crown above head
    const crownMesh = this.buildCrown();
    crownMesh.position.set(0, 0.44, 0);
    crownMesh.visible = false;
    headPivot.add(crownMesh);

    // Dizzy spinning 3-star ring above head
    const dizzyRing = this.buildDizzyRing();
    dizzyRing.position.set(0, 1.02, 0);
    dizzyRing.visible = false;
    root.add(dizzyRing);

    // Golden Candy Super Power Aura
    const powerAura = this.buildPowerAura();
    powerAura.position.set(0, -0.2, 0);
    powerAura.visible = false;
    root.add(powerAura);

    // Optional Custom .glb container inside bodyPivot
    const customModelContainer = new THREE.Group();
    customModelContainer.visible = false;
    bodyPivot.add(customModelContainer);

    // Floating Name & Stamina/KO Billboard Sprite
    const nameCanvas = document.createElement('canvas');
    nameCanvas.width = 256;
    nameCanvas.height = 84;
    const nameCtx = nameCanvas.getContext('2d')!;
    const nameTexture = new THREE.CanvasTexture(nameCanvas);
    nameTexture.colorSpace = THREE.SRGBColorSpace;
    const spriteMat = new THREE.SpriteMaterial({
      map: nameTexture,
      transparent: true,
      depthTest: false,
      depthWrite: false,
    });
    const nameSprite = new THREE.Sprite(spriteMat);
    nameSprite.scale.set(1.85, 0.61, 1);
    nameSprite.position.set(0, 1.28, 0);
    nameSprite.renderOrder = 20;
    nameSprite.visible = showHud;
    root.add(nameSprite);

    const rig: AnimalRig = {
      id,
      animal,
      accessory: 'none',
      root,
      bodyPivot,
      headPivot,
      leftArmPivot,
      rightArmPivot,
      leftLegPivot,
      rightLegPivot,
      tailPivot,
      earLeftPivot,
      earRightPivot,
      weaponMount,
      weaponCache: new Map(),
      activeWeapon: null,
      awakeEyes,
      koEyes,
      leftEyelid,
      rightEyelid,
      leftBrow,
      rightBrow,
      dizzyRing,
      powerAura,
      crownMesh,
      nameSprite,
      nameCanvas,
      nameCtx,
      nameTexture,
      lastHudKey: '',
      builtInCollar,
      accessoryNodes,
      scarfTailPivot,
      capePivot,
      proceduralParts,
      customModelContainer,
      customMixer: null,
      hasCustomModel: false,
      earAngle: 0,
      earVel: 0,
      squash: 0,
      squashVel: 0,
      wasGrounded: true,
      walkPhase: 0,
      blinkOffset: Math.random() * 3.5,
      baseEarRotX,
      baseEarRotZ,
    };

    this.setRigAccessory(rig, accessory);
    if (customLoader) {
      this.applyCustomModel(rig, customLoader);
    }

    if (showHud) {
      this.redrawHudSprite(rig, displayName, playerColor, 1, 0, false);
    }

    return rig;
  }

  public setRigAccessory(rig: AnimalRig, accessory: AccessoryId): void {
    rig.accessory = accessory;

    for (const [key, node] of Object.entries(rig.accessoryNodes)) {
      node.visible = key === accessory;
    }

    // Hide built-in collar when scarf is worn to prevent clipping
    if (rig.builtInCollar) {
      rig.builtInCollar.visible = accessory !== 'scarf';
    }

    // Raise crown slightly if wearing beanie so they stack cleanly
    rig.crownMesh.position.y = accessory === 'beanie' ? 0.57 : 0.44;
  }

  public applyCustomModel(rig: AnimalRig, customLoader: CustomModelLoader): void {
    const inst = customLoader.instantiate(rig.animal);
    if (rig.customMixer) {
      rig.customMixer.stopAllAction();
      rig.customMixer = null;
    }
    rig.customModelContainer.clear();

    if (!inst) {
      rig.hasCustomModel = false;
      rig.customModelContainer.visible = false;
      for (const part of rig.proceduralParts) part.visible = true;
      for (const [key, node] of Object.entries(rig.accessoryNodes)) {
        node.visible = key === rig.accessory;
      }
      // Keep weaponMount attached to rightArmPivot
      if (rig.weaponMount.parent !== rig.rightArmPivot) {
        rig.rightArmPivot.add(rig.weaponMount);
        rig.weaponMount.position.set(0.04, -0.22, 0.1);
      }
      return;
    }

    rig.hasCustomModel = true;
    rig.customModelContainer.add(inst.group);
    rig.customModelContainer.visible = true;
    rig.customMixer = inst.mixer;

    for (const part of rig.proceduralParts) part.visible = false;
    // Keep bodyPivot accessories (scarf / cape) hidden on arbitrary custom meshes to avoid clipping
    for (const node of Object.values(rig.accessoryNodes)) {
      node.visible = false;
    }
    // Mount weapon directly onto bodyPivot so custom characters still visibly hold items
    if (rig.weaponMount.parent !== rig.bodyPivot) {
      rig.bodyPivot.add(rig.weaponMount);
      rig.weaponMount.position.set(0.42, -0.04, 0.25);
    }
  }

  public updateRig(
    rig: AnimalRig,
    snapshot: FighterSnapshot,
    dt: number,
    time: number,
    options?: RigUpdateOptions
  ): void {
    const pos = options?.renderPos;
    if (pos) {
      rig.root.position.copy(pos);
    } else {
      rig.root.position.set(snapshot.x, snapshot.y, snapshot.z);
    }

    const visible = snapshot.alive || snapshot.action !== 'eliminated';
    rig.root.visible = visible;
    if (!visible) return;

    const facing = options?.renderFacing ?? snapshot.facing;
    rig.root.rotation.y = facing + snapshot.spinY;

    const desiredAcc = snapshot.accessory ?? 'none';
    if (!rig.hasCustomModel && rig.accessory !== desiredAcc) {
      this.setRigAccessory(rig, desiredAcc);
    }

    if (rig.customMixer) {
      rig.customMixer.update(dt);
    }

    // Squash & stretch on jump launch / landing impact
    if (rig.wasGrounded && !snapshot.grounded && snapshot.vy > 3.5) {
      rig.squash = 0.24;
    } else if (!rig.wasGrounded && snapshot.grounded) {
      rig.squash = -0.26;
    }
    rig.wasGrounded = snapshot.grounded;

    const squashForce = -rig.squash * 120 - rig.squashVel * 14;
    rig.squashVel += squashForce * dt;
    rig.squash += rig.squashVel * dt;
    const sy = 1 + rig.squash;
    const sxz = 1 / Math.sqrt(Math.max(0.65, sy));

    // Damped spring for floppy ears reacting to vertical velocity
    const earTarget = THREE.MathUtils.clamp(-snapshot.vy * 0.045, -0.45, 0.45);
    const earAccel = (earTarget - rig.earAngle) * 85 - rig.earVel * 9.5;
    rig.earVel += earAccel * dt;
    rig.earAngle += rig.earVel * dt;

    // Update equipped weapon mesh
    this.syncEquippedWeapon(rig, snapshot.weaponType);

    // Eyes, blinking, expressive brows, Dizzy, Power Aura, Crown
    const isKo = snapshot.action === 'ko';
    rig.awakeEyes.visible = !isKo;
    rig.koEyes.visible = isKo;

    this.updateFacialExpressions(rig, time, snapshot.action, snapshot.emote);

    rig.dizzyRing.visible = isKo;
    if (isKo) {
      rig.dizzyRing.rotation.y = time * 4.5;
      rig.dizzyRing.position.y = 0.72 + Math.sin(time * 6) * 0.05;
    }

    const hasPower = snapshot.powerTimer > 0;
    rig.powerAura.visible = hasPower;
    if (hasPower) {
      rig.powerAura.rotation.y = time * 3.8;
      const pulse = 1 + Math.sin(time * 10) * 0.09;
      rig.powerAura.scale.set(pulse, 1, pulse);
    }

    rig.crownMesh.visible = !rig.hasCustomModel && Boolean(options?.isLeader && snapshot.score > 0);

    // Limb animation
    const horizSpeed = Math.hypot(snapshot.vx, snapshot.vz);
    const isMoving = horizSpeed > 0.65;
    if (isMoving && snapshot.grounded) {
      rig.walkPhase += dt * (5.5 + horizSpeed * 1.1);
    }

    let bodyPosY = -0.06;
    let bodyRotX = snapshot.tiltX;
    let bodyRotZ = snapshot.tiltZ;
    let bodyRotY = 0;
    let headRotX = 0;
    let headRotY = 0;
    let headRotZ = 0;
    let lArmX = 0;
    let lArmZ = 0.24;
    let rArmX = 0;
    let rArmZ = -0.24;
    let lLegX = 0;
    let rLegX = 0;
    let tailX = 0.25;
    let tailY = Math.sin(time * 5.2) * 0.28;

    const swing = Math.sin(rig.walkPhase);

    switch (snapshot.action) {
      case 'idle': {
        const breathe = Math.sin(time * 3.2) * 0.025;
        bodyPosY = -0.06 + breathe;
        lArmX = Math.sin(time * 2.4) * 0.08;
        rArmX = -Math.sin(time * 2.4) * 0.08;
        headRotZ = Math.sin(time * 1.6) * 0.05;
        break;
      }

      case 'run': {
        const waddle = Math.sin(rig.walkPhase);
        bodyPosY = -0.06 + Math.abs(waddle) * 0.085;
        bodyRotZ += waddle * 0.12;
        bodyRotX += 0.12;
        lLegX = waddle * 0.72;
        rLegX = -waddle * 0.72;
        lArmX = -waddle * 0.68;
        rArmX = waddle * 0.68;
        tailY = Math.sin(rig.walkPhase * 1.3) * 0.45;
        break;
      }

      case 'jump': {
        lArmZ = 0.9;
        rArmZ = -0.9;
        lArmX = -0.45;
        rArmX = -0.45;
        lLegX = 0.4;
        rLegX = -0.35;
        headRotX = -0.15;
        break;
      }

      case 'punch': {
        const t = Math.min(1, snapshot.actionTimer * 4.5);
        const punchExtend = Math.sin(t * Math.PI);
        if (snapshot.punchHand === 'left') {
          lArmX = -1.45 * punchExtend - 0.35;
          lArmZ = 0.1;
          rArmX = 0.4;
          bodyRotY = -0.45 * punchExtend;
        } else {
          rArmX = -1.45 * punchExtend - 0.35;
          rArmZ = -0.1;
          lArmX = 0.4;
          bodyRotY = 0.45 * punchExtend;
        }
        bodyRotX += 0.22 * punchExtend;
        if (isMoving) {
          lLegX = swing * 0.5;
          rLegX = -swing * 0.5;
        }
        break;
      }

      case 'dropkick': {
        bodyPosY = 0.08;
        bodyRotX = -Math.PI * 0.44;
        lLegX = -0.65;
        rLegX = -0.82;
        lArmZ = 1.05;
        rArmZ = -1.05;
        headRotX = 0.55;
        break;
      }

      case 'headbutt': {
        bodyRotX = 0.62;
        headRotX = 0.42;
        lArmX = 0.65;
        rArmX = 0.65;
        lLegX = -0.4;
        rLegX = 0.3;
        break;
      }

      case 'grabbing': {
        lArmX = -1.18;
        rArmX = -1.18;
        lArmZ = -0.15;
        rArmZ = 0.15;
        if (isMoving) {
          lLegX = swing * 0.55;
          rLegX = -swing * 0.55;
        }
        break;
      }

      case 'carrying': {
        lArmX = -2.65;
        rArmX = -2.65;
        lArmZ = 0.18;
        rArmZ = -0.18;
        bodyPosY = -0.06 + (isMoving ? Math.abs(swing) * 0.06 : 0);
        if (isMoving) {
          lLegX = swing * 0.55;
          rLegX = -swing * 0.55;
        }
        break;
      }

      case 'ko': {
        bodyPosY = -0.22;
        bodyRotX = Math.PI * 0.42;
        bodyRotZ = Math.sin(time * 3.5) * 0.35 + 0.55;
        lArmZ = 1.1 + Math.sin(time * 8) * 0.25;
        rArmZ = -1.1 + Math.cos(time * 8) * 0.25;
        lLegX = Math.sin(time * 7) * 0.35;
        rLegX = -Math.sin(time * 7) * 0.35;
        break;
      }

      case 'celebrate': {
        const hop = Math.abs(Math.sin(time * 7.2));
        bodyPosY = -0.06 + hop * 0.28;
        bodyRotY = Math.sin(time * 3.6) * 0.35;
        lArmZ = 1.2 + Math.sin(time * 12) * 0.35;
        rArmZ = -1.2 - Math.sin(time * 12) * 0.35;
        lArmX = -1.6;
        rArmX = -1.6;
        lLegX = Math.sin(time * 7.2) * 0.35;
        rLegX = -Math.sin(time * 7.2) * 0.35;
        tailY = Math.sin(time * 14) * 0.65;
        break;
      }
    }

    if (snapshot.emote && snapshot.emoteTimer > 0 && !isKo) {
      if (snapshot.emote === 'wave') {
        rArmZ = -1.15 - Math.sin(time * 15) * 0.45;
        rArmX = -1.9;
        headRotZ = 0.14;
      } else if (snapshot.emote === 'dance') {
        const groove = Math.sin(time * 11);
        bodyPosY += Math.abs(groove) * 0.12;
        bodyRotZ += groove * 0.22;
        lArmZ = 0.8 + groove * 0.5;
        rArmZ = -0.8 + groove * 0.5;
        lArmX = -1.2;
        rArmX = -1.2;
        tailY = groove * 0.7;
      } else if (snapshot.emote === 'angry') {
        bodyPosY += Math.abs(Math.sin(time * 18)) * 0.08;
        headRotZ = Math.sin(time * 24) * 0.16;
        lArmX = -0.85;
        rArmX = -0.85;
        lArmZ = 0.45;
        rArmZ = -0.45;
      }
    }

    if (snapshot.invulnTimer > 0) {
      const blink = Math.floor(time * 18) % 2 === 0;
      rig.bodyPivot.visible = blink || snapshot.invulnTimer > 0.7;
    } else {
      rig.bodyPivot.visible = true;
    }

    rig.bodyPivot.position.y = bodyPosY;
    rig.bodyPivot.scale.set(sxz, sy, sxz);
    rig.bodyPivot.rotation.set(bodyRotX, bodyRotY, bodyRotZ);

    rig.headPivot.rotation.set(headRotX, headRotY, headRotZ);
    rig.leftArmPivot.rotation.set(lArmX, 0, lArmZ);
    rig.rightArmPivot.rotation.set(rArmX, 0, rArmZ);
    rig.leftLegPivot.rotation.set(lLegX, 0, 0);
    rig.rightLegPivot.rotation.set(rLegX, 0, 0);
    rig.tailPivot.rotation.set(tailX, tailY, 0);

    // Dynamic scarf & cape flutter reacting to speed & air time
    const flutterSpeed = 4.5 + horizSpeed * 1.4;
    const flutterAmp = Math.min(0.65, 0.08 + horizSpeed * 0.065 + (snapshot.grounded ? 0 : 0.16));
    rig.scarfTailPivot.rotation.x = 0.18 + flutterAmp * 0.75 + Math.sin(time * flutterSpeed) * flutterAmp * 0.45;
    rig.scarfTailPivot.rotation.z = Math.cos(time * flutterSpeed * 0.85) * flutterAmp * 0.4;

    rig.capePivot.rotation.x = 0.14 + flutterAmp * 0.95 + Math.sin(time * (flutterSpeed + 1.5)) * flutterAmp * 0.35;
    rig.capePivot.rotation.z = Math.sin(time * flutterSpeed * 0.7) * flutterAmp * 0.22;

    if (rig.earLeftPivot && rig.earRightPivot) {
      const bounce = rig.earAngle + (isMoving ? Math.sin(rig.walkPhase * 2) * 0.09 : 0);
      rig.earLeftPivot.rotation.x = rig.baseEarRotX + bounce;
      rig.earRightPivot.rotation.x = rig.baseEarRotX + bounce;
      rig.earLeftPivot.rotation.z = rig.baseEarRotZ + bounce * 0.25;
      rig.earRightPivot.rotation.z = -rig.baseEarRotZ - bounce * 0.25;
    }

    const showHud = options?.showHud ?? true;
    rig.nameSprite.visible = showHud && snapshot.alive;
    if (rig.nameSprite.visible) {
      const barRatio = isKo
        ? 1 - Math.max(0, Math.min(1, snapshot.koTimer / Math.max(0.1, snapshot.maxKoTimer)))
        : Math.max(0, Math.min(1, snapshot.stamina / Math.max(1, snapshot.maxStamina)));
      const quantized = Math.round(barRatio * 24);
      const hudKey = `${snapshot.name}|${snapshot.color}|${isKo ? 1 : 0}|${quantized}`;
      if (hudKey !== rig.lastHudKey) {
        rig.lastHudKey = hudKey;
        this.redrawHudSprite(rig, snapshot.name, snapshot.color, barRatio, snapshot.hp, isKo);
      }
    }
  }

  public updateMenuPose(rig: AnimalRig, dt: number, time: number, celebrate: boolean): void {
    rig.dizzyRing.visible = false;
    rig.powerAura.visible = false;
    rig.crownMesh.visible = false;
    rig.nameSprite.visible = false;
    rig.awakeEyes.visible = true;
    rig.koEyes.visible = false;
    rig.bodyPivot.visible = true;
    this.syncEquippedWeapon(rig, null);

    if (rig.customMixer) {
      rig.customMixer.update(dt);
    }

    this.updateFacialExpressions(rig, time, celebrate ? 'celebrate' : 'idle', null);

    if (celebrate) {
      const jumpWave = Math.abs(Math.sin(time * 7.5));
      rig.bodyPivot.position.y = -0.06 + jumpWave * 0.34;
      rig.bodyPivot.rotation.set(0, Math.sin(time * 4.5) * 0.45, Math.sin(time * 6) * 0.08);
      rig.bodyPivot.scale.set(1 - jumpWave * 0.06, 1 + jumpWave * 0.1, 1 - jumpWave * 0.06);
      rig.leftArmPivot.rotation.set(-1.7, 0, 1.0 + Math.sin(time * 14) * 0.3);
      rig.rightArmPivot.rotation.set(-1.7, 0, -1.0 - Math.sin(time * 14) * 0.3);
      rig.leftLegPivot.rotation.set(Math.sin(time * 7.5) * 0.32, 0, 0);
      rig.rightLegPivot.rotation.set(-Math.sin(time * 7.5) * 0.32, 0, 0);
      rig.tailPivot.rotation.set(0.3, Math.sin(time * 16) * 0.65, 0);
      rig.scarfTailPivot.rotation.x = 0.45 + jumpWave * 0.35;
      rig.capePivot.rotation.x = 0.48 + jumpWave * 0.42;
      if (rig.earLeftPivot && rig.earRightPivot) {
        const earBounce = -jumpWave * 0.32;
        rig.earLeftPivot.rotation.x = rig.baseEarRotX + earBounce;
        rig.earRightPivot.rotation.x = rig.baseEarRotX + earBounce;
      }
    } else {
      const breathe = Math.sin(time * 2.8) * 0.025;
      rig.bodyPivot.position.y = -0.06 + breathe;
      rig.bodyPivot.rotation.set(0, Math.sin(time * 1.1) * 0.15, 0);
      rig.bodyPivot.scale.set(1, 1 + breathe * 0.4, 1);
      rig.headPivot.rotation.set(
        Math.sin(time * 1.9) * 0.06,
        Math.sin(time * 1.3) * 0.12,
        Math.sin(time * 1.5) * 0.05
      );
      rig.leftArmPivot.rotation.set(-0.15 + Math.sin(time * 2.5) * 0.08, 0, 0.25);
      rig.rightArmPivot.rotation.set(-0.35, 0, -0.35 - Math.abs(Math.sin(time * 3.1)) * 0.18);
      rig.leftLegPivot.rotation.set(0, 0, 0);
      rig.rightLegPivot.rotation.set(0, 0, 0);
      rig.tailPivot.rotation.set(0.25, Math.sin(time * 5.2) * 0.35, 0);
      rig.scarfTailPivot.rotation.x = 0.16 + Math.sin(time * 3.4) * 0.08;
      rig.capePivot.rotation.x = 0.12 + Math.sin(time * 2.8) * 0.07;
      if (rig.earLeftPivot && rig.earRightPivot) {
        const earIdle = Math.sin(time * 2.8) * 0.06;
        rig.earLeftPivot.rotation.x = rig.baseEarRotX + earIdle;
        rig.earRightPivot.rotation.x = rig.baseEarRotX + earIdle;
      }
    }
  }

  public updatePodiumPose(rig: AnimalRig, dt: number, time: number, rank: number): void {
    rig.dizzyRing.visible = false;
    rig.powerAura.visible = false;
    rig.nameSprite.visible = false;
    rig.awakeEyes.visible = true;
    rig.koEyes.visible = false;
    rig.bodyPivot.visible = true;
    rig.crownMesh.visible = !rig.hasCustomModel && rank === 0;
    this.syncEquippedWeapon(rig, null);

    if (rig.customMixer) {
      rig.customMixer.update(dt);
    }

    const phase = time + rank * 0.7;
    this.updateFacialExpressions(rig, phase, 'celebrate', null);

    if (rank === 0) {
      const hop = Math.abs(Math.sin(phase * 6.5));
      rig.bodyPivot.position.y = -0.06 + hop * 0.28;
      rig.bodyPivot.rotation.set(0, Math.sin(phase * 2.5) * 0.28, 0);
      rig.leftArmPivot.rotation.set(-1.6, 0, 1.0 + Math.sin(phase * 12) * 0.35);
      rig.rightArmPivot.rotation.set(-1.6, 0, -1.0 - Math.sin(phase * 12) * 0.35);
      rig.leftLegPivot.rotation.set(Math.sin(phase * 6.5) * 0.25, 0, 0);
      rig.rightLegPivot.rotation.set(-Math.sin(phase * 6.5) * 0.25, 0, 0);
      rig.capePivot.rotation.x = 0.35 + hop * 0.3;
      rig.scarfTailPivot.rotation.x = 0.35 + hop * 0.25;
    } else {
      const bounce = Math.abs(Math.sin(phase * 4.5));
      rig.bodyPivot.position.y = -0.06 + bounce * 0.12;
      rig.bodyPivot.rotation.set(0, Math.sin(phase * 1.8) * 0.15, 0);
      rig.leftArmPivot.rotation.set(-1.1, 0, 0.55 + Math.sin(phase * 9) * 0.2);
      rig.rightArmPivot.rotation.set(-1.1, 0, -0.55 - Math.sin(phase * 9) * 0.2);
      rig.leftLegPivot.rotation.set(0, 0, 0);
      rig.rightLegPivot.rotation.set(0, 0, 0);
      rig.capePivot.rotation.x = 0.2 + bounce * 0.15;
      rig.scarfTailPivot.rotation.x = 0.2 + bounce * 0.12;
    }
    rig.tailPivot.rotation.set(0.25, Math.sin(phase * 8) * 0.45, 0);
  }

  public disposeRig(rig: AnimalRig): void {
    if (rig.customMixer) {
      rig.customMixer.stopAllAction();
      rig.customMixer = null;
    }
    disposeHierarchy(rig.root);
    rig.nameTexture.dispose();
  }

  private updateFacialExpressions(
    rig: AnimalRig,
    time: number,
    action: FighterSnapshot['action'],
    emote: FighterSnapshot['emote']
  ): void {
    // Periodic natural blink (~every 3.1s)
    const cycle = (time + rig.blinkOffset) % 3.1;
    let blinkClose = 0;
    if (cycle < 0.16) {
      blinkClose = Math.sin((cycle / 0.16) * Math.PI);
    }
    const lidRot = THREE.MathUtils.lerp(-1.1, 0.55, blinkClose);
    rig.leftEyelid.rotation.x = lidRot;
    rig.rightEyelid.rotation.x = lidRot;

    // Expressive brows
    const fierce =
      action === 'punch' || action === 'headbutt' || action === 'dropkick' || emote === 'angry';
    const happy = action === 'celebrate' || emote === 'wave' || emote === 'dance';
    if (fierce) {
      rig.leftBrow.rotation.z = -0.38;
      rig.rightBrow.rotation.z = 0.38;
      rig.leftBrow.position.y = rig.leftBrow.userData.baseY - 0.015;
      rig.rightBrow.position.y = rig.rightBrow.userData.baseY - 0.015;
    } else if (happy) {
      rig.leftBrow.rotation.z = 0.18;
      rig.rightBrow.rotation.z = -0.18;
      rig.leftBrow.position.y = rig.leftBrow.userData.baseY + 0.02;
      rig.rightBrow.position.y = rig.rightBrow.userData.baseY + 0.02;
    } else {
      rig.leftBrow.rotation.z = 0.08;
      rig.rightBrow.rotation.z = -0.08;
      rig.leftBrow.position.y = rig.leftBrow.userData.baseY;
      rig.rightBrow.position.y = rig.rightBrow.userData.baseY;
    }
  }

  private syncEquippedWeapon(rig: AnimalRig, weaponType: WeaponType | null): void {
    if (rig.activeWeapon === weaponType) return;
    if (rig.activeWeapon) {
      const oldMesh = rig.weaponCache.get(rig.activeWeapon);
      if (oldMesh) oldMesh.visible = false;
    }
    rig.activeWeapon = weaponType;
    if (!weaponType) return;

    let cached = rig.weaponCache.get(weaponType);
    if (!cached) {
      const { group } = createWeaponModel(weaponType);
      group.scale.setScalar(0.74);
      cached = group;
      rig.weaponCache.set(weaponType, cached);
      rig.weaponMount.add(cached);
    }
    cached.visible = true;
  }

  private buildEyes(
    headPivot: THREE.Group,
    animal: AnimalId,
    lidMat: THREE.Material,
    browMat: THREE.Material
  ): {
    awakeEyes: THREE.Group;
    koEyes: THREE.Group;
    leftEyelid: THREE.Mesh;
    rightEyelid: THREE.Mesh;
    leftBrow: THREE.Mesh;
    rightBrow: THREE.Mesh;
  } {
    const awakeEyes = new THREE.Group();
    const koEyes = new THREE.Group();
    koEyes.visible = false;
    headPivot.add(awakeEyes);
    headPivot.add(koEyes);

    const eyeAcrylic = acrylicMat(0x13151b);
    const eyeSpec = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const koMat = new THREE.MeshBasicMaterial({ color: 0x1f2430 });

    const eyeX = animal === 'croc' ? 0.17 : 0.145;
    const eyeY = animal === 'croc' ? 0.08 : 0.04;
    const eyeZ = animal === 'croc' ? 0.315 : 0.33;

    if (animal === 'panda') {
      const patchMat = plushMat(ANIMALS.panda.secondaryColor);
      for (const side of [-1, 1]) {
        const patch = new THREE.Mesh(new THREE.SphereGeometry(0.118, 12, 12), patchMat);
        patch.scale.set(1.05, 1.32, 0.35);
        patch.position.set(side * 0.155, 0.045, 0.308);
        patch.rotation.z = side * -0.32;
        headPivot.add(patch);
      }
    }

    const eyelids: THREE.Mesh[] = [];
    const brows: THREE.Mesh[] = [];

    for (const side of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.058, 14, 14), eyeAcrylic);
      eye.position.set(side * eyeX, eyeY, eyeZ);
      awakeEyes.add(eye);

      // Double specular catchlights for soulful toy sparkle
      const glintMain = new THREE.Mesh(new THREE.SphereGeometry(0.02, 8, 8), eyeSpec);
      glintMain.position.set(side * eyeX + 0.019, eyeY + 0.023, eyeZ + 0.046);
      awakeEyes.add(glintMain);

      const glintSub = new THREE.Mesh(new THREE.SphereGeometry(0.01, 6, 6), eyeSpec);
      glintSub.position.set(side * eyeX - 0.018, eyeY - 0.015, eyeZ + 0.048);
      awakeEyes.add(glintSub);

      // Blinking upper eyelid hemisphere
      const lid = new THREE.Mesh(
        new THREE.SphereGeometry(0.063, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.54),
        lidMat
      );
      lid.position.set(side * eyeX, eyeY, eyeZ);
      lid.rotation.x = -1.1;
      awakeEyes.add(lid);
      eyelids.push(lid);

      // Expressive brow tuft
      const brow = new THREE.Mesh(new THREE.CapsuleGeometry(0.018, 0.055, 4, 8), browMat);
      brow.rotation.z = Math.PI / 2;
      const browY = eyeY + 0.088;
      brow.position.set(side * eyeX, browY, eyeZ + 0.012);
      brow.userData.baseY = browY;
      headPivot.add(brow);
      brows.push(brow);

      // Crossed X bars for KO state
      const xGroup = new THREE.Group();
      xGroup.position.set(side * eyeX, eyeY, eyeZ + 0.032);
      for (const rot of [Math.PI / 4, -Math.PI / 4]) {
        const bar = new THREE.Mesh(new THREE.BoxGeometry(0.115, 0.026, 0.02), koMat);
        bar.rotation.z = rot;
        xGroup.add(bar);
      }
      koEyes.add(xGroup);
    }

    return {
      awakeEyes,
      koEyes,
      leftEyelid: eyelids[0],
      rightEyelid: eyelids[1],
      leftBrow: brows[0],
      rightBrow: brows[1],
    };
  }

  private addStitchedSmile(
    headPivot: THREE.Group,
    y: number,
    z: number,
    scale = 1
  ): void {
    const stitchMat = new THREE.MeshBasicMaterial({ color: 0x3b2a2e });
    for (const side of [-1, 1]) {
      const arc = new THREE.Mesh(
        new THREE.TorusGeometry(0.032 * scale, 0.008 * scale, 6, 12, Math.PI),
        stitchMat
      );
      arc.rotation.z = Math.PI;
      arc.position.set(side * 0.031 * scale, y, z);
      headPivot.add(arc);
    }
  }

  private buildArms(
    bodyPivot: THREE.Group,
    animal: AnimalId,
    armMat: THREE.Material,
    pawMat: THREE.Material,
    pawPadMat: THREE.Material
  ): {
    leftArmPivot: THREE.Group;
    rightArmPivot: THREE.Group;
    weaponMount: THREE.Group;
  } {
    const leftArmPivot = new THREE.Group();
    leftArmPivot.position.set(-0.37, 0.12, 0.02);
    bodyPivot.add(leftArmPivot);

    const rightArmPivot = new THREE.Group();
    rightArmPivot.position.set(0.37, 0.12, 0.02);
    bodyPivot.add(rightArmPivot);

    const buildSingleArm = (pivot: THREE.Group, side: -1 | 1): void => {
      if (animal === 'duck') {
        const wing = new THREE.Mesh(new THREE.SphereGeometry(0.145, 14, 12), armMat);
        wing.scale.set(0.58, 1.38, 0.88);
        wing.position.set(side * 0.04, -0.13, 0);
        wing.castShadow = true;
        wing.receiveShadow = true;
        pivot.add(wing);
      } else {
        const arm = makeCapsule(0.108, 0.16, armMat);
        arm.position.set(side * 0.03, -0.12, 0);
        pivot.add(arm);

        const tipMat =
          animal === 'corgi' || animal === 'cat' || animal === 'bunny' ? pawMat : armMat;
        const paw = new THREE.Mesh(new THREE.SphereGeometry(0.108, 12, 10), tipMat);
        paw.position.set(side * 0.03, -0.22, 0.02);
        paw.castShadow = true;
        pivot.add(paw);

        // Cute pink toe-bean paw pad on inner/front palm
        const mainPad = new THREE.Mesh(new THREE.SphereGeometry(0.044, 8, 8), pawPadMat);
        mainPad.scale.set(0.65, 0.9, 0.9);
        mainPad.position.set(side * -0.022, -0.23, 0.065);
        pivot.add(mainPad);
      }
    };

    buildSingleArm(leftArmPivot, -1);
    buildSingleArm(rightArmPivot, 1);

    const weaponMount = new THREE.Group();
    weaponMount.position.set(0.04, -0.22, 0.1);
    weaponMount.rotation.x = 0.25;
    rightArmPivot.add(weaponMount);

    return { leftArmPivot, rightArmPivot, weaponMount };
  }

  private buildLegs(
    bodyPivot: THREE.Group,
    animal: AnimalId,
    legMat: THREE.Material,
    footMat: THREE.Material,
    pawPadMat: THREE.Material
  ): { leftLegPivot: THREE.Group; rightLegPivot: THREE.Group } {
    const leftLegPivot = new THREE.Group();
    leftLegPivot.position.set(-0.185, -0.22, 0.02);
    bodyPivot.add(leftLegPivot);

    const rightLegPivot = new THREE.Group();
    rightLegPivot.position.set(0.185, -0.22, 0.02);
    bodyPivot.add(rightLegPivot);

    for (const pivot of [leftLegPivot, rightLegPivot]) {
      const leg = makeCapsule(0.118, 0.11, legMat);
      leg.position.set(0, -0.12, 0);
      pivot.add(leg);

      const foot = new THREE.Mesh(new THREE.SphereGeometry(0.125, 14, 12), footMat);
      foot.scale.set(animal === 'duck' ? 1.28 : 1.02, 0.62, animal === 'duck' ? 1.52 : 1.28);
      foot.position.set(0, -0.22, animal === 'duck' ? 0.08 : 0.05);
      foot.castShadow = true;
      foot.receiveShadow = true;
      pivot.add(foot);

      // Cute pink toe-bean pads on foot soles (visible on jump/dropkick/KO!)
      if (animal !== 'duck') {
        const solePad = new THREE.Mesh(new THREE.SphereGeometry(0.052, 8, 8), pawPadMat);
        solePad.scale.set(1.0, 0.35, 1.05);
        solePad.position.set(0, -0.285, 0.04);
        pivot.add(solePad);

        for (const toeX of [-0.045, 0, 0.045]) {
          const toe = new THREE.Mesh(new THREE.SphereGeometry(0.022, 6, 6), pawPadMat);
          toe.scale.set(1, 0.4, 1);
          toe.position.set(toeX, -0.285, 0.12);
          pivot.add(toe);
        }
      }
    }

    return { leftLegPivot, rightLegPivot };
  }

  private addSpeciesDetails(
    animal: AnimalId,
    bodyPivot: THREE.Group,
    headPivot: THREE.Group,
    tailPivot: THREE.Group,
    primary: THREE.Material,
    secondary: THREE.Material,
    accent: THREE.Material
  ): {
    earLeftPivot: THREE.Group | null;
    earRightPivot: THREE.Group | null;
    baseEarRotX: number;
    baseEarRotZ: number;
    builtInCollar: THREE.Object3D | null;
  } {
    const noseAcrylic = acrylicMat(0x23252d);
    const pinkInner = plushMat(0xff9ebb);

    let earLeftPivot: THREE.Group | null = null;
    let earRightPivot: THREE.Group | null = null;
    let baseEarRotX = 0;
    let baseEarRotZ = 0;
    let builtInCollar: THREE.Object3D | null = null;

    switch (animal) {
      case 'corgi': {
        const muzzle = new THREE.Mesh(new THREE.SphereGeometry(0.155, 14, 12), secondary);
        muzzle.scale.set(1.16, 0.86, 0.96);
        muzzle.position.set(0, -0.09, 0.305);
        headPivot.add(muzzle);

        const nose = new THREE.Mesh(new THREE.SphereGeometry(0.052, 12, 10), noseAcrylic);
        nose.position.set(0, -0.04, 0.435);
        headPivot.add(nose);

        this.addStitchedSmile(headPivot, -0.105, 0.435, 1.0);

        const tongue = new THREE.Mesh(new THREE.SphereGeometry(0.042, 8, 8), plushMat('#ff5c8a'));
        tongue.scale.set(0.9, 1.15, 0.5);
        tongue.position.set(0, -0.16, 0.41);
        headPivot.add(tongue);

        // Red bandana collar group
        const bandanaGroup = new THREE.Group();
        const bandana = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.052, 8, 18), accent);
        bandana.rotation.x = Math.PI / 2 + 0.14;
        bandana.position.set(0, 0.25, 0.03);
        bandana.castShadow = true;
        bandanaGroup.add(bandana);

        const knot = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.18, 4), accent);
        knot.rotation.x = Math.PI;
        knot.rotation.y = Math.PI / 4;
        knot.position.set(0, 0.17, 0.32);
        bandanaGroup.add(knot);
        bodyPivot.add(bandanaGroup);
        builtInCollar = bandanaGroup;

        // Big perky Corgi ears
        earLeftPivot = new THREE.Group();
        earRightPivot = new THREE.Group();
        earLeftPivot.position.set(-0.22, 0.24, 0.0);
        earRightPivot.position.set(0.22, 0.24, 0.0);
        headPivot.add(earLeftPivot, earRightPivot);
        baseEarRotX = 0.08;
        baseEarRotZ = 0.28;

        for (const pivot of [earLeftPivot, earRightPivot]) {
          const outer = new THREE.Mesh(new THREE.ConeGeometry(0.142, 0.33, 12), primary);
          outer.scale.set(1.0, 1.0, 0.52);
          outer.position.set(0, 0.145, 0);
          outer.castShadow = true;
          pivot.add(outer);

          const inner = new THREE.Mesh(new THREE.ConeGeometry(0.085, 0.22, 10), pinkInner);
          inner.scale.set(1.0, 1.0, 0.45);
          inner.position.set(0, 0.12, 0.032);
          pivot.add(inner);
        }

        const nub = new THREE.Mesh(new THREE.SphereGeometry(0.13, 12, 10), secondary);
        nub.position.set(0, 0.03, -0.04);
        nub.castShadow = true;
        tailPivot.add(nub);
        break;
      }

      case 'cat': {
        const muzzle = new THREE.Mesh(new THREE.SphereGeometry(0.135, 12, 10), secondary);
        muzzle.scale.set(1.22, 0.82, 0.82);
        muzzle.position.set(0, -0.08, 0.315);
        headPivot.add(muzzle);

        const nose = new THREE.Mesh(new THREE.ConeGeometry(0.042, 0.04, 3), acrylicMat(0xff7aa2));
        nose.rotation.x = Math.PI / 2;
        nose.rotation.z = Math.PI;
        nose.position.set(0, -0.04, 0.415);
        headPivot.add(nose);

        this.addStitchedSmile(headPivot, -0.098, 0.415, 0.92);

        const stripeMat = plushMat(0xb56534);
        for (const offset of [-0.075, 0, 0.075]) {
          const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.11, 0.04), stripeMat);
          stripe.position.set(offset, 0.23, 0.27);
          stripe.rotation.x = -0.55;
          headPivot.add(stripe);
        }

        const calicoSpot = new THREE.Mesh(new THREE.SphereGeometry(0.15, 12, 10), accent);
        calicoSpot.scale.set(0.95, 0.85, 0.8);
        calicoSpot.position.set(0.17, 0.17, 0.1);
        headPivot.add(calicoSpot);

        const whiskerMat = new THREE.MeshBasicMaterial({ color: 0x3a2e39 });
        for (const side of [-1, 1]) {
          for (const wy of [-0.06, -0.1]) {
            const w = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.012, 0.012), whiskerMat);
            w.position.set(side * 0.24, wy, 0.31);
            w.rotation.z = side * (wy === -0.06 ? 0.1 : -0.12);
            headPivot.add(w);
          }
        }

        const collarGroup = new THREE.Group();
        const collar = new THREE.Mesh(new THREE.TorusGeometry(0.27, 0.042, 8, 18), accent);
        collar.rotation.x = Math.PI / 2 + 0.12;
        collar.position.set(0, 0.25, 0.02);
        collarGroup.add(collar);

        const bell = new THREE.Mesh(
          new THREE.SphereGeometry(0.065, 12, 10),
          new THREE.MeshStandardMaterial({ color: 0xffd166, roughness: 0.22, metalness: 0.8 })
        );
        bell.position.set(0, 0.2, 0.29);
        collarGroup.add(bell);
        bodyPivot.add(collarGroup);
        builtInCollar = collarGroup;

        earLeftPivot = new THREE.Group();
        earRightPivot = new THREE.Group();
        earLeftPivot.position.set(-0.22, 0.24, 0.0);
        earRightPivot.position.set(0.22, 0.24, 0.0);
        headPivot.add(earLeftPivot, earRightPivot);
        baseEarRotX = 0.05;
        baseEarRotZ = 0.34;

        for (const [idx, pivot] of [earLeftPivot, earRightPivot].entries()) {
          const outer = new THREE.Mesh(
            new THREE.ConeGeometry(0.122, 0.245, 4),
            idx === 1 ? accent : primary
          );
          outer.rotation.y = Math.PI / 4;
          outer.position.set(0, 0.11, 0);
          outer.castShadow = true;
          pivot.add(outer);

          const inner = new THREE.Mesh(new THREE.ConeGeometry(0.072, 0.16, 4), pinkInner);
          inner.rotation.y = Math.PI / 4;
          inner.position.set(0, 0.1, 0.032);
          pivot.add(inner);
        }

        const tailBase = makeCapsule(0.055, 0.36, primary);
        tailBase.rotation.x = -0.9;
        tailBase.position.set(0, 0.12, -0.14);
        tailPivot.add(tailBase);

        const tailTip = new THREE.Mesh(new THREE.SphereGeometry(0.07, 10, 10), secondary);
        tailTip.position.set(0, 0.28, -0.26);
        tailPivot.add(tailTip);
        break;
      }

      case 'duck': {
        const billMat = plushMat(ANIMALS.duck.accentColor, 0.52);
        const upperBill = new THREE.Mesh(new THREE.SphereGeometry(0.16, 16, 12), billMat);
        upperBill.scale.set(1.38, 0.45, 1.15);
        upperBill.position.set(0, -0.05, 0.355);
        upperBill.castShadow = true;
        headPivot.add(upperBill);

        const lowerBill = new THREE.Mesh(new THREE.SphereGeometry(0.13, 12, 10), billMat);
        lowerBill.scale.set(1.2, 0.35, 0.95);
        lowerBill.position.set(0, -0.11, 0.335);
        headPivot.add(lowerBill);

        for (const [tx, rz] of [
          [-0.04, 0.25],
          [0, 0],
          [0.04, -0.25],
        ]) {
          const feather = makeCapsule(0.038, 0.1, primary);
          feather.position.set(tx, 0.38, 0.02);
          feather.rotation.z = rz;
          headPivot.add(feather);
        }

        const tail = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.24, 8), primary);
        tail.rotation.x = -1.15;
        tail.position.set(0, 0.05, -0.05);
        tail.castShadow = true;
        tailPivot.add(tail);
        break;
      }

      case 'panda': {
        const muzzle = new THREE.Mesh(new THREE.SphereGeometry(0.14, 14, 12), primary);
        muzzle.scale.set(1.18, 0.85, 0.84);
        muzzle.position.set(0, -0.08, 0.315);
        headPivot.add(muzzle);

        const nose = new THREE.Mesh(new THREE.SphereGeometry(0.048, 12, 10), noseAcrylic);
        nose.scale.set(1.2, 0.85, 0.8);
        nose.position.set(0, -0.04, 0.425);
        headPivot.add(nose);

        this.addStitchedSmile(headPivot, -0.102, 0.42, 0.95);

        earLeftPivot = new THREE.Group();
        earRightPivot = new THREE.Group();
        earLeftPivot.position.set(-0.265, 0.255, 0.0);
        earRightPivot.position.set(0.265, 0.255, 0.0);
        headPivot.add(earLeftPivot, earRightPivot);
        baseEarRotX = 0;
        baseEarRotZ = 0.2;

        for (const pivot of [earLeftPivot, earRightPivot]) {
          const puff = new THREE.Mesh(new THREE.SphereGeometry(0.128, 14, 12), secondary);
          puff.scale.set(1.0, 1.0, 0.65);
          puff.position.set(0, 0.05, 0);
          puff.castShadow = true;
          pivot.add(puff);
        }

        const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.018, 0.14, 6), accent);
        stem.position.set(0, 0.4, 0);
        headPivot.add(stem);

        for (const side of [-1, 1]) {
          const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.068, 8, 8), accent);
          leaf.scale.set(1.45, 0.42, 0.65);
          leaf.position.set(side * 0.072, 0.46, 0);
          leaf.rotation.z = side * -0.45;
          headPivot.add(leaf);
        }

        const tail = new THREE.Mesh(new THREE.SphereGeometry(0.105, 10, 10), secondary);
        tail.position.set(0, 0.02, -0.02);
        tailPivot.add(tail);
        break;
      }

      case 'bunny': {
        const muzzle = new THREE.Mesh(new THREE.SphereGeometry(0.14, 14, 12), secondary);
        muzzle.scale.set(1.2, 0.85, 0.86);
        muzzle.position.set(0, -0.08, 0.315);
        headPivot.add(muzzle);

        const nose = new THREE.Mesh(new THREE.SphereGeometry(0.045, 12, 10), acrylicMat(ANIMALS.bunny.accentColor));
        nose.position.set(0, -0.04, 0.42);
        headPivot.add(nose);

        this.addStitchedSmile(headPivot, -0.1, 0.42, 0.92);

        earLeftPivot = new THREE.Group();
        earRightPivot = new THREE.Group();
        earLeftPivot.position.set(-0.2, 0.27, -0.02);
        earRightPivot.position.set(0.2, 0.27, -0.02);
        headPivot.add(earLeftPivot, earRightPivot);
        baseEarRotX = -0.18;
        baseEarRotZ = 0.28;

        for (const pivot of [earLeftPivot, earRightPivot]) {
          const outer = makeCapsule(0.086, 0.38, primary);
          outer.scale.set(1.0, 1.0, 0.56);
          outer.position.set(0, 0.25, 0);
          pivot.add(outer);

          const inner = makeCapsule(0.052, 0.28, secondary);
          inner.scale.set(1.0, 1.0, 0.4);
          inner.position.set(0, 0.24, 0.032);
          pivot.add(inner);
        }

        const cotton = new THREE.Mesh(new THREE.SphereGeometry(0.145, 12, 12), secondary);
        cotton.position.set(0, 0.02, -0.04);
        cotton.castShadow = true;
        tailPivot.add(cotton);
        break;
      }

      case 'croc': {
        const snout = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.16, 0.34), primary);
        snout.position.set(0, -0.07, 0.34);
        snout.castShadow = true;
        headPivot.add(snout);

        const snoutTip = new THREE.Mesh(new THREE.SphereGeometry(0.185, 14, 12), primary);
        snoutTip.scale.set(1.05, 0.44, 0.8);
        snoutTip.position.set(0, -0.07, 0.47);
        snoutTip.castShadow = true;
        headPivot.add(snoutTip);

        for (const side of [-1, 1]) {
          const nos = new THREE.Mesh(new THREE.SphereGeometry(0.028, 8, 8), plushMat(0x1f4d2e));
          nos.position.set(side * 0.08, 0.01, 0.52);
          headPivot.add(nos);
        }

        const toothMat = acrylicMat(0xffffff);
        for (const side of [-1, 1]) {
          const tooth = new THREE.Mesh(new THREE.ConeGeometry(0.036, 0.075, 8), toothMat);
          tooth.rotation.x = Math.PI;
          tooth.position.set(side * 0.11, -0.15, 0.48);
          headPivot.add(tooth);
        }

        // Ribbed belly plates
        for (let r = 0; r < 3; r++) {
          const rib = new THREE.Mesh(new THREE.BoxGeometry(0.32 - r * 0.04, 0.025, 0.06), accent);
          rib.position.set(0, 0.08 - r * 0.11, 0.385);
          bodyPivot.add(rib);
        }

        for (let i = 0; i < 3; i++) {
          const spike = new THREE.Mesh(new THREE.ConeGeometry(0.065, 0.13, 6), accent);
          spike.rotation.x = -0.8 - i * 0.2;
          spike.position.set(0, 0.16 - i * 0.14, -0.32 - i * 0.04);
          spike.castShadow = true;
          bodyPivot.add(spike);
        }

        const tailBody = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.52, 10), primary);
        tailBody.rotation.x = -Math.PI / 2 - 0.18;
        tailBody.position.set(0, 0.0, -0.18);
        tailBody.castShadow = true;
        tailPivot.add(tailBody);

        for (let i = 0; i < 2; i++) {
          const tSpike = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.11, 6), accent);
          tSpike.position.set(0, 0.12 - i * 0.03, -0.12 - i * 0.16);
          tailPivot.add(tSpike);
        }
        break;
      }
    }

    return { earLeftPivot, earRightPivot, baseEarRotX, baseEarRotZ, builtInCollar };
  }

  private buildAccessories(
    animal: AnimalId,
    headPivot: THREE.Group,
    bodyPivot: THREE.Group
  ): {
    accessoryNodes: Record<Exclude<AccessoryId, 'none'>, THREE.Object3D>;
    scarfTailPivot: THREE.Group;
    capePivot: THREE.Group;
  } {
    const leatherMat = new THREE.MeshStandardMaterial({ color: 0x5c3a21, roughness: 0.65, metalness: 0.08 });
    const brassMat = new THREE.MeshStandardMaterial({ color: 0xf4b942, roughness: 0.26, metalness: 0.78 });
    const cyanGlassMat = new THREE.MeshPhysicalMaterial({
      color: 0x56cfe1,
      roughness: 0.08,
      metalness: 0.15,
      clearcoat: 1.0,
      transparent: true,
      opacity: 0.85,
    });
    const darkShadesMat = acrylicMat(0x16181f);
    const frameMat = new THREE.MeshStandardMaterial({ color: 0x222630, roughness: 0.25, metalness: 0.35 });

    // 1. Pilot Goggles (resting cleanly on forehead so blinking eyes remain visible)
    const goggles = new THREE.Group();
    const strap = new THREE.Mesh(new THREE.TorusGeometry(0.365, 0.034, 8, 28), leatherMat);
    strap.rotation.x = Math.PI / 2 - 0.35;
    strap.position.set(0, 0.15, 0.0);
    goggles.add(strap);

    const goggleBridge = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.025, 0.03), leatherMat);
    goggleBridge.position.set(0, 0.21, 0.34);
    goggleBridge.rotation.x = -0.35;
    goggles.add(goggleBridge);

    for (const side of [-1, 1]) {
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.082, 0.02, 8, 18), brassMat);
      rim.position.set(side * 0.125, 0.21, 0.335);
      rim.rotation.x = -0.35;
      rim.rotation.y = side * 0.2;
      rim.castShadow = true;
      goggles.add(rim);

      const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.02, 16), cyanGlassMat);
      lens.rotation.x = Math.PI / 2 - 0.35;
      lens.rotation.z = side * -0.2;
      lens.position.set(side * 0.125, 0.21, 0.336);
      goggles.add(lens);
    }
    goggles.visible = false;
    headPivot.add(goggles);

    // 2. Cool Sunglasses (aligned to species eye height/depth)
    const sunglasses = new THREE.Group();
    const sgY = animal === 'croc' ? 0.08 : 0.042;
    const sgZ = animal === 'croc' ? 0.382 : 0.395;
    const sgHalfW = animal === 'croc' ? 0.16 : 0.142;

    const sgBridge = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.026, 0.024), frameMat);
    sgBridge.position.set(0, sgY + 0.02, sgZ);
    sunglasses.add(sgBridge);

    const browBar = new THREE.Mesh(new THREE.BoxGeometry(sgHalfW * 2 + 0.17, 0.024, 0.024), frameMat);
    browBar.position.set(0, sgY + 0.046, sgZ);
    sunglasses.add(browBar);

    for (const side of [-1, 1]) {
      const lens = new THREE.Mesh(new THREE.BoxGeometry(0.145, 0.105, 0.026), darkShadesMat);
      lens.position.set(side * sgHalfW, sgY, sgZ);
      lens.castShadow = true;
      sunglasses.add(lens);

      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.022, 0.34), frameMat);
      arm.position.set(side * (sgHalfW + 0.072), sgY + 0.02, sgZ - 0.16);
      sunglasses.add(arm);
    }
    sunglasses.visible = false;
    headPivot.add(sunglasses);

    // 3. Cozy Knit Beanie with fluffy pom-pom
    const beanie = new THREE.Group();
    beanie.position.set(0, 0.22, -0.02);
    beanie.rotation.x = -0.14;
    const knitRed = plushMat('#e63946', 0.94);
    const knitCream = plushMat('#fff3dc', 0.94);

    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(0.305, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.56),
      knitRed
    );
    dome.scale.set(1.04, 0.96, 1.0);
    dome.castShadow = true;
    beanie.add(dome);

    const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.295, 0.056, 10, 22), knitCream);
    cuff.rotation.x = Math.PI / 2;
    cuff.scale.set(1.04, 1.0, 1.0);
    cuff.position.y = 0.01;
    cuff.castShadow = true;
    beanie.add(cuff);

    const pom = new THREE.Mesh(new THREE.SphereGeometry(0.095, 12, 10), knitCream);
    pom.position.set(0, 0.31, -0.01);
    pom.castShadow = true;
    beanie.add(pom);

    beanie.visible = false;
    headPivot.add(beanie);

    // 4. Striped Cozy Scarf with trailing flutter tail
    const scarf = new THREE.Group();
    const scarfPrimary = plushMat('#ff4d6d', 0.9);
    const scarfStripe = plushMat('#ffd166', 0.9);

    const neckWrap = new THREE.Mesh(new THREE.TorusGeometry(0.295, 0.072, 10, 22), scarfPrimary);
    neckWrap.rotation.x = Math.PI / 2 + 0.14;
    neckWrap.position.set(0, 0.25, 0.02);
    neckWrap.castShadow = true;
    scarf.add(neckWrap);

    const scarfTailPivot = new THREE.Group();
    scarfTailPivot.position.set(0.15, 0.22, -0.28);
    scarf.add(scarfTailPivot);

    const tailStrip = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.34, 0.045), scarfPrimary);
    tailStrip.position.set(0, -0.15, -0.11);
    tailStrip.rotation.z = 0.16;
    tailStrip.castShadow = true;
    scarfTailPivot.add(tailStrip);

    const tailStripe = new THREE.Mesh(new THREE.BoxGeometry(0.145, 0.06, 0.05), scarfStripe);
    tailStripe.position.set(0.01, -0.24, -0.11);
    tailStripe.rotation.z = 0.16;
    scarfTailPivot.add(tailStripe);

    scarf.visible = false;
    bodyPivot.add(scarf);

    // 5. Superhero Cape with gold clasp
    const cape = new THREE.Group();
    const capeMat = new THREE.MeshPhysicalMaterial({
      color: 0xe63946,
      roughness: 0.72,
      metalness: 0.04,
      sheen: 0.65,
      sheenColor: new THREE.Color(0xff9eb5),
      side: THREE.DoubleSide,
    });
    const clasp = new THREE.Mesh(new THREE.TorusGeometry(0.285, 0.032, 8, 20, Math.PI * 1.4), brassMat);
    clasp.rotation.x = Math.PI / 2 + 0.15;
    clasp.rotation.z = Math.PI * 0.8;
    clasp.position.set(0, 0.25, 0.02);
    cape.add(clasp);

    for (const side of [-1, 1]) {
      const button = new THREE.Mesh(new THREE.SphereGeometry(0.042, 8, 8), brassMat);
      button.position.set(side * 0.18, 0.23, 0.22);
      cape.add(button);
    }

    const capePivot = new THREE.Group();
    capePivot.position.set(0, 0.24, -0.22);
    cape.add(capePivot);

    const cloak = new THREE.Mesh(
      new THREE.CylinderGeometry(0.28, 0.48, 0.64, 14, 1, true, Math.PI * 0.68, Math.PI * 0.64),
      capeMat
    );
    cloak.position.set(0, -0.32, 0.2);
    cloak.castShadow = true;
    cloak.receiveShadow = true;
    capePivot.add(cloak);

    const capeHem = new THREE.Mesh(
      new THREE.CylinderGeometry(0.47, 0.49, 0.055, 14, 1, true, Math.PI * 0.68, Math.PI * 0.64),
      brassMat
    );
    capeHem.position.set(0, -0.62, 0.2);
    capePivot.add(capeHem);

    cape.visible = false;
    bodyPivot.add(cape);

    return {
      accessoryNodes: {
        goggles,
        sunglasses,
        beanie,
        scarf,
        cape,
      },
      scarfTailPivot,
      capePivot,
    };
  }

  private buildCrown(): THREE.Group {
    const group = new THREE.Group();
    const goldMat = new THREE.MeshStandardMaterial({
      color: 0xffd13b,
      roughness: 0.25,
      metalness: 0.72,
      emissive: 0xaa6c00,
      emissiveIntensity: 0.2,
    });
    const gemMat = new THREE.MeshStandardMaterial({
      color: 0xff3b5c,
      roughness: 0.18,
      metalness: 0.25,
      emissive: 0x99112a,
      emissiveIntensity: 0.3,
    });

    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.14, 0.1, 12), goldMat);
    group.add(base);

    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      const point = new THREE.Mesh(new THREE.ConeGeometry(0.048, 0.11, 6), goldMat);
      point.position.set(Math.cos(a) * 0.12, 0.09, Math.sin(a) * 0.12);
      group.add(point);
    }

    const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.045, 0), gemMat);
    gem.position.set(0, 0.01, 0.155);
    group.add(gem);
    return group;
  }

  private buildDizzyRing(): THREE.Group {
    const group = new THREE.Group();
    const starMat = new THREE.MeshBasicMaterial({ color: 0xffde3b });

    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.36, 0.016, 6, 24),
      new THREE.MeshBasicMaterial({ color: 0xfff3b0, transparent: true, opacity: 0.55 })
    );
    ring.rotation.x = Math.PI / 2;
    group.add(ring);

    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2;
      const star = new THREE.Mesh(new THREE.OctahedronGeometry(0.075, 0), starMat);
      star.position.set(Math.cos(a) * 0.36, 0, Math.sin(a) * 0.36);
      group.add(star);
    }
    return group;
  }

  private buildPowerAura(): THREE.Group {
    const group = new THREE.Group();
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xffd13b,
      transparent: true,
      opacity: 0.78,
      side: THREE.DoubleSide,
    });
    const innerRing = new THREE.Mesh(new THREE.RingGeometry(0.54, 0.7, 24), ringMat);
    innerRing.rotation.x = -Math.PI / 2;
    group.add(innerRing);

    const sparkMat = new THREE.MeshBasicMaterial({ color: 0xfff07c });
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2;
      const spark = new THREE.Mesh(new THREE.OctahedronGeometry(0.08, 0), sparkMat);
      spark.position.set(Math.cos(a) * 0.68, 0.25 + (i % 2) * 0.3, Math.sin(a) * 0.68);
      group.add(spark);
    }
    return group;
  }

  private redrawHudSprite(
    rig: AnimalRig,
    name: string,
    color: string,
    barRatio: number,
    _hp: number,
    isKo: boolean
  ): void {
    const ctx = rig.nameCtx;
    const w = rig.nameCanvas.width;
    const h = rig.nameCanvas.height;
    ctx.clearRect(0, 0, w, h);

    ctx.fillStyle = 'rgba(18, 22, 34, 0.72)';
    this.roundRect(ctx, 18, 8, w - 36, 54, 22);
    ctx.fill();

    ctx.strokeStyle = isKo ? '#ffca3a' : 'rgba(255, 255, 255, 0.25)';
    ctx.lineWidth = 3;
    this.roundRect(ctx, 18, 8, w - 36, 54, 22);
    ctx.stroke();

    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(42, 29, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.font = 'bold 22px Nunito, system-ui, sans-serif';
    ctx.fillStyle = isKo ? '#ffd166' : '#ffffff';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    const label = isKo ? `💫 ${name}` : name;
    ctx.fillText(label, 59, 30, w - 88);

    const barX = 34;
    const barY = 47;
    const barW = w - 68;
    const barH = 8;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.18)';
    this.roundRect(ctx, barX, barY, barW, barH, 4);
    ctx.fill();

    const fillW = Math.max(0, barW * barRatio);
    if (fillW > 2) {
      ctx.fillStyle = isKo ? '#ffbe0b' : '#4cc9f0';
      this.roundRect(ctx, barX, barY, fillW, barH, 4);
      ctx.fill();
    }

    rig.nameTexture.needsUpdate = true;
  }

  private roundRect(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    r: number
  ): void {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }
}
