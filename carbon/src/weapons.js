import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { GRAVITY_Y, FIXED_DT } from './physics.js';

export const WEAPON_CONFIGS = {
  kinetic: {
    id: 'kinetic',
    nameRu: 'Кинетическое ядро',
    colorHex: 0x00f0ff,
    previewRadius: 1.1,
  },
  cluster: {
    id: 'cluster',
    nameRu: 'Кассетный залп ×3',
    colorHex: 0xffb020,
    previewRadius: 3.4,
  },
  grav: {
    id: 'grav',
    nameRu: 'Грави-бомба',
    colorHex: 0xc44dff,
    previewRadius: 5.2,
  },
};

export class WeaponsManager {
  constructor({ sceneManager, physics, materials, fx, audio, onShotFired, onClusterStateChange, onEventToast }) {
    this.sceneManager = sceneManager;
    this.scene = sceneManager.scene;
    this.camera = sceneManager.camera;
    this.physics = physics;
    this.materials = materials;
    this.fx = fx;
    this.audio = audio;
    this.onShotFired = onShotFired || (() => {});
    this.onClusterStateChange = onClusterStateChange || (() => {});
    this.onEventToast = onEventToast || (() => {});

    this.currentWeapon = 'kinetic';
    this.powerPercent = 82; // 40..100

    // Параметры дугового магнитного рельса орудия вокруг арены
    this.railRadius = 25.8;
    this.railMaxAngle = 0.56; // ±32° по дуге (x ∈ [-13.7, +13.7] м)
    this.railAngle = 0;
    this.railAngularVel = 0;
    this.railMoveInput = 0; // -1 влево, 0 стоп, +1 вправо
    this._railSparkTimer = 0;

    // Позиция осадного орудия на дуговом рельсе
    this.turretPivotPos = new THREE.Vector3(0, 1.45, this.railRadius);
    this.barrelLength = 2.15;

    this.aimPoint = new THREE.Vector3(0, 4.2, 0);
    this.muzzlePos = new THREE.Vector3(0, 2.1, 23.8);
    this.launchVelocity = new THREE.Vector3(0, 8, -36);
    this.predictedImpactPos = new THREE.Vector3(0, 4.2, 0);
    this.predictedImpactNormal = new THREE.Vector3(0, 1, 0);

    this.raycaster = new THREE.Raycaster();
    this.segRaycaster = new THREE.Raycaster();
    this.fallbackPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);

    this.projectiles = [];
    this.queuedSalvo = [];
    this.recoilAmount = 0;
    this.fireCooldown = 0;

    this._buildCurvedRailTrack();
    this._buildTurret();
    this._buildTrajectoryPreview();
    this._recomputeBallistics(0);
  }

  setRailMoveInput(dir) {
    this.railMoveInput = Math.sign(dir);
  }

  nudgeRail(deltaAngle) {
    this.railAngle = THREE.MathUtils.clamp(
      this.railAngle + deltaAngle,
      -this.railMaxAngle,
      this.railMaxAngle
    );
    this._syncTurretToRail();
  }

  resetRailPosition() {
    this.railAngle = 0;
    this.railAngularVel = 0;
    this.railMoveInput = 0;
    this._syncTurretToRail();
  }

  _syncTurretToRail() {
    const x = Math.sin(this.railAngle) * this.railRadius;
    const z = Math.cos(this.railAngle) * this.railRadius;
    this.turretPivotPos.set(x, 1.45, z);
    if (this.turretGroup) {
      this.turretGroup.position.set(x, 0, z);
    }
    if (this.baseSled) {
      this.baseSled.rotation.y = this.railAngle;
    }
  }

  _buildCurvedRailTrack() {
    const railGroup = new THREE.Group();
    const steelMat = new THREE.MeshStandardMaterial({
      color: 0x1a263b,
      roughness: 0.38,
      metalness: 0.84,
    });
    const neonRailMat = new THREE.MeshBasicMaterial({
      color: 0x00e5ff,
      transparent: true,
      opacity: 0.72,
    });

    const arcLimit = this.railMaxAngle + 0.05;
    const sampleCount = 34;

    // Внутренний и внешний дуговые рельсы + центральная магнитная шина
    const offsets = [
      { dr: -1.15, rTube: 0.09, y: 0.09, mat: steelMat },
      { dr: 1.15, rTube: 0.09, y: 0.09, mat: steelMat },
      { dr: 0.0, rTube: 0.045, y: 0.06, mat: neonRailMat },
    ];

    for (const cfg of offsets) {
      const pts = [];
      const rad = this.railRadius + cfg.dr;
      for (let i = 0; i <= sampleCount; i++) {
        const a = -arcLimit + (i / sampleCount) * (arcLimit * 2);
        pts.push(new THREE.Vector3(Math.sin(a) * rad, cfg.y, Math.cos(a) * rad));
      }
      const curve = new THREE.CatmullRomCurve3(pts);
      const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 44, cfg.rTube, 8, false), cfg.mat);
      tube.receiveShadow = true;
      railGroup.add(tube);
    }

    // Поперечные шпалы-кронштейны вдоль дуги — единый InstancedMesh (1 Draw Call вместо 17!)
    const sleeperCount = 17;
    const sleeperInst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.36, 0.07, 2.75), steelMat, sleeperCount);
    sleeperInst.receiveShadow = true;
    const slMat = new THREE.Matrix4();
    const slPos = new THREE.Vector3();
    const slQuat = new THREE.Quaternion();
    const slScale = new THREE.Vector3(1, 1, 1);
    const yAxis = new THREE.Vector3(0, 1, 0);
    for (let i = 0; i < sleeperCount; i++) {
      const a = -arcLimit + (i / (sleeperCount - 1)) * (arcLimit * 2);
      slPos.set(Math.sin(a) * this.railRadius, 0.035, Math.cos(a) * this.railRadius);
      slQuat.setFromAxisAngle(yAxis, a);
      slMat.compose(slPos, slQuat, slScale);
      sleeperInst.setMatrixAt(i, slMat);
    }
    sleeperInst.instanceMatrix.needsUpdate = true;
    railGroup.add(sleeperInst);

    // Крайние светящиеся отбойники дугового рельса
    const bumperMat = new THREE.MeshBasicMaterial({ color: 0xff2a55 });
    for (const sign of [-1, 1]) {
      const a = sign * (arcLimit + 0.015);
      const bumper = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.55, 2.7), steelMat);
      bumper.position.set(Math.sin(a) * this.railRadius, 0.28, Math.cos(a) * this.railRadius);
      bumper.rotation.y = a;
      const strip = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.16, 2.5), bumperMat);
      strip.position.y = 0.14;
      bumper.add(strip);
      railGroup.add(bumper);
    }

    this.scene.add(railGroup);
  }

  getLaunchSpeed() {
    // 40% -> 26 м/с (навесная мортира), 100% -> 56 м/с (скоростной рельсотрон)
    return 26 + ((this.powerPercent - 40) / 60) * 30;
  }

  setPowerPercent(val) {
    this.powerPercent = Math.max(40, Math.min(100, Math.round(val)));
    return this.powerPercent;
  }

  setWeapon(weaponId) {
    if (!WEAPON_CONFIGS[weaponId]) return;
    this.currentWeapon = weaponId;
    const hex = WEAPON_CONFIGS[weaponId].colorHex;

    this.turretGlowMat.color.setHex(hex);
    this.arcLineMat.color.setHex(hex);
    this.arcDotMat.color.setHex(hex);
    this.reticleRingMat.color.setHex(hex);
    this.reticleAreaMat.color.setHex(hex);
    const r = WEAPON_CONFIGS[weaponId].previewRadius;
    this.reticleAreaMesh.scale.set(r, r, 1);
  }

  clearProjectiles() {
    this.queuedSalvo.length = 0;
    for (const p of this.projectiles) {
      if (!p.removed) {
        this.scene.remove(p.mesh);
        this.physics.world.removeBody(p.body);
      }
    }
    this.projectiles.length = 0;
    this.onClusterStateChange(false);
  }

  hasActiveUnsplitCluster() {
    return this.projectiles.some((p) => p.type === 'cluster' && !p.splitDone && !p.removed);
  }

  _buildTurret() {
    this.turretGroup = new THREE.Group();
    this.turretGroup.position.set(this.turretPivotPos.x, 0, this.turretPivotPos.z);

    const armorMat = new THREE.MeshStandardMaterial({
      color: 0x1b273d,
      roughness: 0.36,
      metalness: 0.82,
    });
    const darkSteelMat = new THREE.MeshStandardMaterial({
      color: 0x0f1626,
      roughness: 0.45,
      metalness: 0.78,
    });
    this.turretGlowMat = new THREE.MeshBasicMaterial({
      color: WEAPON_CONFIGS[this.currentWeapon].colorHex,
    });

    // Бронированный пьедестал-салазки орудия (ориентируется по касательной к дуговому рельсу)
    this.baseSled = new THREE.Group();
    this.turretGroup.add(this.baseSled);

    const basePlate = new THREE.Mesh(new THREE.CylinderGeometry(2.15, 2.65, 0.55, 8), darkSteelMat);
    basePlate.position.y = 0.275;
    basePlate.castShadow = true;
    basePlate.receiveShadow = true;
    this.baseSled.add(basePlate);

    const baseRing = new THREE.Mesh(new THREE.TorusGeometry(2.2, 0.07, 8, 24), this.turretGlowMat);
    baseRing.rotation.x = Math.PI / 2;
    baseRing.position.y = 0.56;
    this.baseSled.add(baseRing);

    // Поворотная башня (рыскание)
    this.turretYaw = new THREE.Group();
    this.turretYaw.position.y = this.turretPivotPos.y;
    this.turretGroup.add(this.turretYaw);

    const cheekL = new THREE.Mesh(new THREE.BoxGeometry(0.45, 1.15, 1.5), armorMat);
    cheekL.position.set(-0.78, -0.25, 0.1);
    cheekL.castShadow = true;
    const cheekR = cheekL.clone();
    cheekR.position.x = 0.78;
    const centerMount = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.25, 0.9, 8), armorMat);
    centerMount.position.y = -0.55;
    this.turretYaw.add(cheekL, cheekR, centerMount);

    // Качающаяся люлька ствола рельсотрона (тангаж)
    this.turretPitch = new THREE.Group();
    this.turretYaw.add(this.turretPitch);

    // Подвижная откатная сборка двух направляющих рельсов (вдоль +Z локальной оси lookAt)
    this.barrelAssembly = new THREE.Group();
    this.turretPitch.add(this.barrelAssembly);

    const breech = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.76, 1.2), darkSteelMat);
    breech.position.z = -0.2;
    breech.castShadow = true;
    this.barrelAssembly.add(breech);

    const railGeo = new THREE.BoxGeometry(0.22, 0.34, 2.35);
    const railL = new THREE.Mesh(railGeo, armorMat);
    railL.position.set(-0.32, 0, 1.0);
    railL.castShadow = true;
    const railR = railL.clone();
    railR.position.x = 0.32;
    this.barrelAssembly.add(railL, railR);

    // Светящийся плазменный канал между рельсами
    const coreStrip = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.14, 2.15), this.turretGlowMat);
    coreStrip.position.set(0, 0, 1.02);
    this.barrelAssembly.add(coreStrip);

    // Дульные кольца-ускорители
    for (const zOff of [0.85, 1.45, 2.02]) {
      const coil = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.5, 0.1), this.turretGlowMat);
      coil.position.set(0, 0, zOff);
      this.barrelAssembly.add(coil);
    }

    this.scene.add(this.turretGroup);
  }

  _buildTrajectoryPreview() {
    // 1. Непрерывная светящаяся линия 3D-дуги траектории
    this.maxArcSamples = 135;
    const linePositions = new Float32Array(this.maxArcSamples * 3);
    this.arcLineGeo = new THREE.BufferGeometry();
    this.arcLineGeo.setAttribute('position', new THREE.BufferAttribute(linePositions, 3));
    this.arcLineGeo.setDrawRange(0, 2);

    this.arcLineMat = new THREE.LineBasicMaterial({
      color: WEAPON_CONFIGS[this.currentWeapon].colorHex,
      transparent: true,
      opacity: 0.48,
    });
    this.arcLine = new THREE.Line(this.arcLineGeo, this.arcLineMat);
    this.arcLine.frustumCulled = false;
    this.scene.add(this.arcLine);

    // 2. Бегущие вдоль траектории светящиеся энергетические узлы — единый InstancedMesh (1 Draw Call вместо 24!)
    this.arcDotCount = 24;
    const dotGeo = new THREE.SphereGeometry(0.13, 8, 8);
    this.arcDotMat = new THREE.MeshBasicMaterial({
      color: WEAPON_CONFIGS[this.currentWeapon].colorHex,
      transparent: true,
      opacity: 0.9,
    });
    this.arcDotsInst = new THREE.InstancedMesh(dotGeo, this.arcDotMat, this.arcDotCount);
    this.arcDotsInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.arcDotsInst.frustumCulled = false;
    this.scene.add(this.arcDotsInst);
    this._dotMat = new THREE.Matrix4();
    this._dotPos = new THREE.Vector3();
    this._dotQuat = new THREE.Quaternion();
    this._dotScale = new THREE.Vector3();

    // 3. 3D-маркер точки попадания + зона поражения снаряда
    this.impactMarker = new THREE.Group();

    this.reticleRingMat = new THREE.MeshBasicMaterial({
      color: WEAPON_CONFIGS[this.currentWeapon].colorHex,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.95,
    });
    const innerRing = new THREE.Mesh(new THREE.RingGeometry(0.38, 0.54, 32), this.reticleRingMat);
    this.impactMarker.add(innerRing);

    const centerDot = new THREE.Mesh(new THREE.CircleGeometry(0.14, 16), this.reticleRingMat);
    this.impactMarker.add(centerDot);

    // Прицельные деления крестика
    for (let i = 0; i < 4; i++) {
      const tick = new THREE.Mesh(new THREE.PlaneGeometry(0.1, 0.34), this.reticleRingMat);
      const ang = (i * Math.PI) / 2;
      tick.position.set(Math.cos(ang) * 0.72, Math.sin(ang) * 0.72, 0.005);
      tick.rotation.z = ang - Math.PI / 2;
      this.impactMarker.add(tick);
    }

    // Полупрозрачный круг радиуса действия выбранного снаряда
    this.reticleAreaMat = new THREE.MeshBasicMaterial({
      color: WEAPON_CONFIGS[this.currentWeapon].colorHex,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.2,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.reticleAreaMesh = new THREE.Mesh(new THREE.RingGeometry(0.84, 1.0, 48), this.reticleAreaMat);
    const r0 = WEAPON_CONFIGS[this.currentWeapon].previewRadius;
    this.reticleAreaMesh.scale.set(r0, r0, 1);
    this.impactMarker.add(this.reticleAreaMesh);

    // Луч-маячок вдоль нормали поверхности попадания
    const spike = new THREE.Mesh(
      new THREE.CylinderGeometry(0.02, 0.06, 1.15, 8),
      this.reticleRingMat
    );
    spike.rotation.x = Math.PI / 2;
    spike.position.z = 0.58;
    this.impactMarker.add(spike);

    this.scene.add(this.impactMarker);
  }

  // Обновление 3D-точки прицеливания по экранным координатам курсора мыши
  updateAimFromMouse(ndcX, ndcY) {
    this.raycaster.setFromCamera(new THREE.Vector2(ndcX, ndcY), this.camera);
    const ray = this.raycaster.ray;

    // 1. Быстрый аналитический рейкаст по всем физическим блокам (работает и для 500 InstancedMesh блоков!)
    const structHit = this.physics.raycastStructure(ray.origin, ray.direction, 180);

    // 2. Пересечение с полом арены y = 0
    let floorPoint = null;
    let floorDist = Infinity;
    if (ray.direction.y < -0.0001) {
      const tFloor = -ray.origin.y / ray.direction.y;
      if (tFloor > 0) {
        const fx = ray.origin.x + ray.direction.x * tFloor;
        const fz = ray.origin.z + ray.direction.z * tFloor;
        if (Math.abs(fx) <= 25 && Math.abs(fz - 3) <= 31) {
          floorDist = tFloor;
          floorPoint = new THREE.Vector3(fx, 0.05, fz);
        }
      }
    }

    if (structHit && structHit.distance <= floorDist) {
      this.aimPoint.copy(structHit.point);
    } else if (floorPoint) {
      this.aimPoint.copy(floorPoint);
    } else {
      const planeHit = new THREE.Vector3();
      if (ray.intersectPlane(this.fallbackPlane, planeHit)) {
        this.aimPoint.copy(planeHit);
      }
    }

    this.aimPoint.x = THREE.MathUtils.clamp(this.aimPoint.x, -21, 21);
    this.aimPoint.y = THREE.MathUtils.clamp(this.aimPoint.y, 0.08, 25);
    this.aimPoint.z = THREE.MathUtils.clamp(this.aimPoint.z, -22, 19.5);
  }

  _solveVelocityFrom(startPos, targetPos, speed) {
    const g = Math.abs(GRAVITY_Y);
    const dx = targetPos.x - startPos.x;
    const dz = targetPos.z - startPos.z;
    const dy = targetPos.y - startPos.y;
    const horizDist = Math.max(0.6, Math.hypot(dx, dz));

    const v2 = speed * speed;
    const v4 = v2 * v2;
    const disc = v4 - g * (g * horizDist * horizDist + 2 * dy * v2);

    let tanTheta;
    if (disc >= 0) {
      // Настильная точная баллистическая траектория
      tanTheta = (v2 - Math.sqrt(disc)) / (g * horizDist);
    } else {
      // Предельный угол максимальной дальности при малой мощности
      tanTheta = v2 / (g * horizDist);
    }

    const theta = THREE.MathUtils.clamp(Math.atan(tanTheta), -0.24, 1.3);
    const vh = speed * Math.cos(theta);
    const vy = speed * Math.sin(theta);

    return new THREE.Vector3((dx / horizDist) * vh, vy, (dz / horizDist) * vh);
  }

  _recomputeBallistics(elapsed = 0) {
    const speed = this.getLaunchSpeed();

    // Двухшаговое уточнение с учётом выноса дульного среза ствола
    let v0 = this._solveVelocityFrom(this.turretPivotPos, this.aimPoint, speed);
    const dir = v0.clone().normalize();
    this.muzzlePos.copy(this.turretPivotPos).addScaledVector(dir, this.barrelLength);
    v0 = this._solveVelocityFrom(this.muzzlePos, this.aimPoint, speed);
    dir.copy(v0).normalize();
    this.muzzlePos.copy(this.turretPivotPos).addScaledVector(dir, this.barrelLength);
    this.launchVelocity.copy(v0);

    // Поворот башни и возвышение ствола точно вдоль вектора выстрела
    const yawAngle = Math.atan2(dir.x, dir.z);
    const pitchAngle = -Math.asin(THREE.MathUtils.clamp(dir.y, -0.98, 0.98));
    this.turretYaw.rotation.y = yawAngle;
    this.turretPitch.rotation.x = pitchAngle;

    // Дискретное моделирование полёта с быстрым OBB-рейкастом (0.12 мс даже на 500 блоках!)
    const arcPts = [this.muzzlePos.clone()];
    const simPos = this.muzzlePos.clone();
    const simVel = this.launchVelocity.clone();
    const segDir = new THREE.Vector3();

    let hitFound = false;
    let impactPos = this.aimPoint.clone();
    let impactNormal = new THREE.Vector3(0, 1, 0);

    for (let step = 0; step < this.maxArcSamples - 1; step++) {
      const prevPos = simPos.clone();
      simVel.y += GRAVITY_Y * FIXED_DT;
      simPos.addScaledVector(simVel, FIXED_DT);

      segDir.copy(simPos).sub(prevPos);
      const segLen = segDir.length();
      if (segLen > 0.0001) {
        segDir.divideScalar(segLen);
        const obbHit = this.physics.raycastStructure(prevPos, segDir, segLen);
        if (obbHit) {
          impactPos.copy(obbHit.point);
          impactNormal.copy(obbHit.normal);
          arcPts.push(impactPos.clone());
          hitFound = true;
          break;
        }
      }

      if (simPos.y <= 0.03) {
        const t = prevPos.y / Math.max(0.0001, prevPos.y - simPos.y);
        impactPos.lerpVectors(prevPos, simPos, THREE.MathUtils.clamp(t, 0, 1));
        impactPos.y = 0.03;
        impactNormal.set(0, 1, 0);
        arcPts.push(impactPos.clone());
        hitFound = true;
        break;
      }

      arcPts.push(simPos.clone());
    }

    if (!hitFound && arcPts.length > 0) {
      impactPos.copy(arcPts[arcPts.length - 1]);
    }

    this.predictedImpactPos.copy(impactPos);
    this.predictedImpactNormal.copy(impactNormal);

    // Обновляем геометрию линии 3D-дуги
    const posAttr = this.arcLineGeo.getAttribute('position');
    for (let i = 0; i < arcPts.length; i++) {
      posAttr.setXYZ(i, arcPts[i].x, arcPts[i].y, arcPts[i].z);
    }
    posAttr.needsUpdate = true;
    this.arcLineGeo.setDrawRange(0, arcPts.length);

    // Размещаем анимированные бегущие импульсные точки вдоль дуги (1 InstancedMesh)
    const totalSegs = Math.max(1, arcPts.length - 1);
    const safeElapsed = Math.max(0, Number.isFinite(elapsed) ? elapsed : 0);
    const flowPhase = ((safeElapsed * 1.35) % 1 + 1) % 1;
    if (arcPts.length >= 2) {
      this.arcDotsInst.visible = true;
      for (let i = 0; i < this.arcDotCount; i++) {
        const u = THREE.MathUtils.clamp(((i + flowPhase) / this.arcDotCount) * totalSegs, 0, totalSegs - 0.0001);
        const idx = THREE.MathUtils.clamp(Math.floor(u), 0, arcPts.length - 2);
        const frac = THREE.MathUtils.clamp(u - idx, 0, 1);
        this._dotPos.lerpVectors(arcPts[idx], arcPts[idx + 1], frac);
        const edgeFade = Math.sin(Math.min(1, u / totalSegs) * Math.PI);
        const sc = 0.55 + edgeFade * 0.7;
        this._dotScale.set(sc, sc, sc);
        this._dotMat.compose(this._dotPos, this._dotQuat, this._dotScale);
        this.arcDotsInst.setMatrixAt(i, this._dotMat);
      }
      this.arcDotsInst.instanceMatrix.needsUpdate = true;
    } else {
      this.arcDotsInst.visible = false;
    }

    // Ориентируем 3D-маркер попадания по нормали поверхности цели
    this.impactMarker.position.copy(impactPos).addScaledVector(impactNormal, 0.04);
    const lookTarget = this.impactMarker.position.clone().add(impactNormal);
    this.impactMarker.up.set(0, 1, 0);
    if (Math.abs(impactNormal.y) > 0.96) {
      this.impactMarker.up.set(0, 0, -1);
    }
    this.impactMarker.lookAt(lookTarget);
    this.impactMarker.rotation.z += elapsed * 1.4;
  }

  // Действие при нажатии ЛКМ или Пробела: либо разделение летящей кассеты, либо новый залп
  triggerFireOrSplit() {
    // 1. Если в воздухе уже летит неразделённый кассетный снаряд — разделяем его ×3!
    const activeCluster = this.projectiles.find(
      (p) => p.type === 'cluster' && !p.splitDone && !p.removed
    );
    if (activeCluster) {
      this._splitClusterProjectile(activeCluster);
      return 'split';
    }

    // 2. Иначе производим выстрел выбранным снарядом
    if (this.fireCooldown > 0) return null;
    this.fireCooldown = 0.24;

    this._recomputeBallistics(performance.now() * 0.001);
    this.physics.armDamage();

    const type = this.currentWeapon;
    const powerRatio = (this.powerPercent - 40) / 60;

    this._spawnProjectile({
      type,
      position: this.muzzlePos,
      velocity: this.launchVelocity,
      plannedImpact: this.predictedImpactPos.clone(),
    });

    // Эффект дульной вспышки, отдачи ствола и звука выстрела
    this.recoilAmount = 0.55;
    const hex = WEAPON_CONFIGS[type].colorHex;
    this.fx.spawnFlashLight(this.muzzlePos, hex, 28, 16, 0.16);
    this.fx.spawnSparks(this.muzzlePos, hex, 12, 4, 13);
    this.sceneManager.addShake(0.14 + powerRatio * 0.08);
    this.audio.playCannonFire(type, powerRatio);

    this.onShotFired(type);
    if (type === 'cluster') {
      this.onClusterStateChange(true);
    }
    return 'fired';
  }

  // Координированный веерный «Залп ×10 (Краш-тест)» (клавиша F / кнопка HUD) по всем этажам конструкции
  triggerSalvo10() {
    if (this.queuedSalvo.length > 0) return false;

    this.physics.armDamage();
    const { maxX, maxY } = this.physics.getStructureBounds();
    const wSpan = Math.min(10.2, Math.max(4.5, maxX * 0.84));
    const hSpan = Math.max(6.5, maxY * 0.86);

    // 10 мощных снарядов: 5 кинетических ядер по несущим опорам, 3 кассетных залпа ×3 по фасадам, 2 грави-бомбы в центр
    const plan = [
      { type: 'kinetic', x: -wSpan * 0.88, y: 1.4, z: 1.6, speed: 53 },
      { type: 'cluster', x: -wSpan * 0.52, y: hSpan * 0.48, z: 1.8, speed: 46 },
      { type: 'kinetic', x: -wSpan * 0.28, y: 2.2, z: 0.4, speed: 54 },
      { type: 'grav',    x: -wSpan * 0.34, y: hSpan * 0.56, z: 0.6, speed: 45 },
      { type: 'kinetic', x: 0.0,           y: 1.8, z: 0.0, speed: 55 },
      { type: 'cluster', x: 0.0,           y: hSpan * 0.78, z: 1.4, speed: 47 },
      { type: 'grav',    x: wSpan * 0.34,  y: hSpan * 0.62, z: 0.6, speed: 45 },
      { type: 'kinetic', x: wSpan * 0.28,  y: 2.2, z: 0.4, speed: 54 },
      { type: 'cluster', x: wSpan * 0.52,  y: hSpan * 0.5, z: 1.8, speed: 46 },
      { type: 'kinetic', x: wSpan * 0.88,  y: 1.4, z: 1.6, speed: 53 },
    ];

    plan.forEach((shot, idx) => {
      this.queuedSalvo.push({
        delay: idx * 0.032,
        type: shot.type,
        target: new THREE.Vector3(shot.x, shot.y, shot.z),
        speed: shot.speed,
      });
    });

    this.onEventToast('ЗАЛП ×10 (КРАШ-ТЕСТ): ПОЛНОЕ КАСКАДНОЕ ОБРУШЕНИЕ!', 'amber');
    return true;
  }

  _fireQueuedSalvoItem(item) {
    let v0 = this._solveVelocityFrom(this.turretPivotPos, item.target, item.speed);
    const dir = v0.clone().normalize();
    const muzzle = this.turretPivotPos.clone().addScaledVector(dir, this.barrelLength);
    v0 = this._solveVelocityFrom(muzzle, item.target, item.speed);

    this._spawnProjectile({
      type: item.type,
      position: muzzle,
      velocity: v0,
      plannedImpact: item.target.clone(),
    });

    this.recoilAmount = 0.52;
    const hex = WEAPON_CONFIGS[item.type].colorHex;
    this.fx.spawnFlashLight(muzzle, hex, 24, 15, 0.14);
    this.fx.spawnSparks(muzzle, hex, 8, 4, 12);
    this.sceneManager.addShake(0.14);
    this.audio.playCannonFire(item.type, 0.9);
    this.onShotFired(item.type);

    if (item.type === 'cluster') {
      this.onClusterStateChange(true);
    }
  }

  _createProjectileVisual(type) {
    const group = new THREE.Group();

    if (type === 'kinetic') {
      const core = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.42, 1),
        new THREE.MeshStandardMaterial({
          color: 0xffffff,
          emissive: 0x00e5ff,
          emissiveIntensity: 2.2,
          roughness: 0.15,
          metalness: 0.7,
        })
      );
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(0.5, 0.06, 8, 20),
        new THREE.MeshBasicMaterial({ color: 0x00f0ff })
      );
      group.add(core, ring);
      group.userData.spinRing = ring;
      return group;
    }

    if (type === 'cluster' || type === 'cluster_sub') {
      const r = type === 'cluster' ? 0.45 : 0.31;
      const core = new THREE.Mesh(
        new THREE.DodecahedronGeometry(r, 0),
        new THREE.MeshStandardMaterial({
          color: 0xffe0a3,
          emissive: 0xff9d14,
          emissiveIntensity: 2.0,
          roughness: 0.25,
        })
      );
      group.add(core);
      if (type === 'cluster') {
        // Три видимых суббоеприпаса вокруг корпуса кассеты
        for (let i = 0; i < 3; i++) {
          const ang = (i / 3) * Math.PI * 2;
          const pod = new THREE.Mesh(
            new THREE.SphereGeometry(0.17, 10, 8),
            new THREE.MeshBasicMaterial({ color: 0xffc94d })
          );
          pod.position.set(Math.cos(ang) * 0.36, Math.sin(ang) * 0.36, 0);
          group.add(pod);
        }
      }
      return group;
    }

    // Грави-бомба
    const darkCore = new THREE.Mesh(
      new THREE.SphereGeometry(0.38, 16, 12),
      new THREE.MeshBasicMaterial({ color: 0x090014 })
    );
    const aura = new THREE.Mesh(
      new THREE.IcosahedronGeometry(0.5, 1),
      new THREE.MeshBasicMaterial({
        color: 0xc44dff,
        wireframe: true,
      })
    );
    group.add(darkCore, aura);
    group.userData.spinRing = aura;
    return group;
  }

  _spawnProjectile({ type, position, velocity, plannedImpact = null }) {
    const radius = type === 'cluster_sub' ? 0.3 : type === 'kinetic' ? 0.42 : 0.45;
    const mass = type === 'kinetic' ? 28 : type === 'cluster_sub' ? 7 : 11;

    const mesh = this._createProjectileVisual(type);
    mesh.position.copy(position);
    this.scene.add(mesh);

    const body = new CANNON.Body({
      mass,
      material: this.materials.phys.projectile,
      linearDamping: 0,
      angularDamping: 0.02,
    });
    body.addShape(new CANNON.Sphere(radius));
    body.position.set(position.x, position.y, position.z);
    body.velocity.set(velocity.x, velocity.y, velocity.z);

    const proj = {
      type,
      mesh,
      body,
      age: 0,
      maxAge: type === 'kinetic' ? 5.5 : 6.0,
      removed: false,
      splitDone: false,
      pierceCount: 0,
      trailTimer: 0,
      plannedImpact,
      lastVelocity: new CANNON.Vec3(velocity.x, velocity.y, velocity.z),
    };

    body.userData = { kind: 'projectile', projectile: proj };

    body.addEventListener('collide', () => {
      if (proj.removed) return;

      if (proj.type === 'grav') {
        // Грави-бомба активирует 1.2-секундную воронку в точке попадания
        const hitPos = new THREE.Vector3(body.position.x, body.position.y, body.position.z);
        this.physics.postStepQueue.push(() => {
          if (proj.removed) return;
          this._removeProjectile(proj);
          this.physics.spawnGravVortex(hitPos);
        });
      } else if (proj.type === 'cluster') {
        // Если кассета долетела до преграды не разделившись — взрывается тройным кассетным разрывом
        this.physics.postStepQueue.push(() => {
          if (proj.removed) return;
          this._splitClusterProjectile(proj, true);
        });
      } else if (proj.type === 'cluster_sub') {
        // Взрыв каждого из 3 суббоеприпасов кассеты
        const hitPos = new CANNON.Vec3(body.position.x, body.position.y, body.position.z);
        this.physics.postStepQueue.push(() => {
          if (proj.removed) return;
          this._removeProjectile(proj);
          this.audio.playClusterExplosion();
          this.fx.spawnClusterBlastFX(hitPos);
          this.sceneManager.addShake(0.32);
          this.physics.applyExplosionImpulse({
            center: hitPos,
            radius: 6.4,
            maxImpulse: 125,
            maxDamage: 155,
            reactorChainRadius: 4.8,
            nextChainDepth: 0,
          });
        });
      }
    });

    this.physics.world.addBody(body);
    this.projectiles.push(proj);
    return proj;
  }

  _splitClusterProjectile(proj, immediateContact = false) {
    if (proj.removed || proj.splitDone) return;
    proj.splitDone = true;

    const pos = new THREE.Vector3(proj.body.position.x, proj.body.position.y, proj.body.position.z);
    const vel = new THREE.Vector3(proj.body.velocity.x, proj.body.velocity.y, proj.body.velocity.z);

    this._removeProjectile(proj);
    this.onClusterStateChange(this.hasActiveUnsplitCluster());

    this.audio.playClusterSplit();
    this.fx.spawnFlashLight(pos, 0xffb020, 26, 16, 0.2);
    this.fx.spawnShockwave(pos, 0xffb833, 3.2, 0.22, false);
    this.fx.spawnSparks(pos, 0xffcf5c, 18, 5, 14);
    this.onEventToast('КАССЕТНЫЙ ЗАЛП РАЗДЕЛЁН ×3', 'amber');

    if (immediateContact) {
      // Мгновенный веерный подрыв на близком контакте
      const offsets = [
        new CANNON.Vec3(-1.5, 0.4, 0),
        new CANNON.Vec3(0, 0.9, -0.5),
        new CANNON.Vec3(1.5, 0.4, 0),
      ];
      for (const off of offsets) {
        const c = new CANNON.Vec3(pos.x + off.x, Math.max(0.4, pos.y + off.y), pos.z + off.z);
        this.fx.spawnClusterBlastFX(c);
        this.physics.applyExplosionImpulse({
          center: c,
          radius: 6.2,
          maxImpulse: 120,
          maxDamage: 150,
          reactorChainRadius: 4.8,
          nextChainDepth: 0,
        });
      }
      this.audio.playClusterExplosion();
      this.sceneManager.addShake(0.48);
      return;
    }

    // Формируем ортогональный базис к вектору скорости для веерного разведения 3 боеголовок
    const forward = vel.clone().normalize();
    const worldUp = new THREE.Vector3(0, 1, 0);
    const right = new THREE.Vector3().crossVectors(forward, worldUp);
    if (right.lengthSq() < 0.001) right.set(1, 0, 0);
    right.normalize();
    const up = new THREE.Vector3().crossVectors(right, forward).normalize();

    const spreadConfigs = [
      { r: -5.4, u: 1.4, posR: -0.42, posU: 0.12 },
      { r: 0.0, u: 3.1, posR: 0.0, posU: 0.35 },
      { r: 5.4, u: -1.1, posR: 0.42, posU: -0.12 },
    ];

    for (const cfg of spreadConfigs) {
      const subPos = pos
        .clone()
        .addScaledVector(right, cfg.posR)
        .addScaledVector(up, cfg.posU);
      const subVel = vel
        .clone()
        .addScaledVector(right, cfg.r)
        .addScaledVector(up, cfg.u);
      this._spawnProjectile({
        type: 'cluster_sub',
        position: subPos,
        velocity: subVel,
      });
    }
  }

  _removeProjectile(proj) {
    if (proj.removed) return;
    proj.removed = true;
    this.scene.remove(proj.mesh);
    this.physics.world.removeBody(proj.body);
    if (proj.type === 'cluster') {
      this.onClusterStateChange(this.hasActiveUnsplitCluster());
    }
  }

  update(dt, elapsed, rawDt = dt) {
    if (this.fireCooldown > 0) {
      // Перезарядка орудия игрока идёт в реальном времени, чтобы в Тактическом Slow-Mo можно было быстро перехватить снаряд Босса
      this.fireCooldown = Math.max(0, this.fireCooldown - rawDt);
    }

    // Очередь веерного «Залпа ×10 (Краш-тест)»
    if (this.queuedSalvo.length > 0) {
      for (let i = this.queuedSalvo.length - 1; i >= 0; i--) {
        this.queuedSalvo[i].delay -= rawDt;
        if (this.queuedSalvo[i].delay <= 0) {
          const shot = this.queuedSalvo.splice(i, 1)[0];
          this._fireQueuedSalvoItem(shot);
        }
      }
    }

    // Движение орудия игрока влево/вправо по дуговому рельсу (сохраняет отзывчивость даже в Slow-Mo)
    const railDt = rawDt * 0.72 + dt * 0.28;
    const targetAngVel = this.railMoveInput * 0.78;
    this.railAngularVel += (targetAngVel - this.railAngularVel) * Math.min(1, railDt * 13);
    if (Math.abs(this.railAngularVel) > 0.0005) {
      this.railAngle = THREE.MathUtils.clamp(
        this.railAngle + this.railAngularVel * railDt,
        -this.railMaxAngle,
        this.railMaxAngle
      );
      if (Math.abs(this.railAngle) >= this.railMaxAngle - 0.0001) {
        this.railAngularVel = 0;
      }
      this._syncTurretToRail();

      // Лёгкие магнитные искры из-под салазок при быстром манёвре по рельсу
      this._railSparkTimer -= railDt;
      if (Math.abs(this.railAngularVel) > 0.25 && this._railSparkTimer <= 0) {
        this._railSparkTimer = 0.055;
        const sparkOrigin = new THREE.Vector3(this.turretPivotPos.x, 0.14, this.turretPivotPos.z);
        this.fx.spawnSparks(sparkOrigin, 0x00f0ff, 2, 2, 5);
      }
    }

    // Возврат откатного ствола после выстрела
    if (this.recoilAmount > 0.001) {
      this.recoilAmount = Math.max(0, this.recoilAmount - dt * 2.6);
      this.barrelAssembly.position.z = -this.recoilAmount;
    } else {
      this.barrelAssembly.position.z = 0;
    }

    // Живой расчёт 3D-прицела и дуги траектории
    this._recomputeBallistics(elapsed);

    // Обновление активных снарядов в полёте
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      if (p.removed) {
        this.projectiles.splice(i, 1);
        continue;
      }

      p.age += dt;
      p.lastVelocity.copy(p.body.velocity);

      p.mesh.position.set(p.body.position.x, p.body.position.y, p.body.position.z);
      p.mesh.quaternion.set(
        p.body.quaternion.x,
        p.body.quaternion.y,
        p.body.quaternion.z,
        p.body.quaternion.w
      );

      if (p.mesh.userData.spinRing) {
        p.mesh.userData.spinRing.rotation.x += dt * 11;
        p.mesh.userData.spinRing.rotation.y += dt * 14;
      }

      // Шлейф за летящим снарядом
      p.trailTimer -= dt;
      if (p.trailTimer <= 0 && p.body.velocity.lengthSquared() > 12) {
        p.trailTimer = p.type === 'kinetic' ? 0.016 : 0.024;
        const trailColor =
          p.type === 'kinetic'
            ? 0x00f0ff
            : p.type === 'grav'
              ? 0xc44dff
              : 0xffb020;
        const trailSize = p.type === 'cluster_sub' ? 0.16 : 0.24;
        this.fx.spawnTrailNode(p.mesh.position, trailColor, trailSize);
      }

      // Автоматическое разделение кассетного залпа при подлёте к цели, если игрок не нажал раньше
      if (p.type === 'cluster' && !p.splitDone && p.age > 0.18 && p.plannedImpact) {
        const distToTarget = p.mesh.position.distanceTo(p.plannedImpact);
        if (distToTarget <= 9.2) {
          this._splitClusterProjectile(p, false);
          continue;
        }
      }

      if (p.age >= p.maxAge || p.body.position.y < -16) {
        this._removeProjectile(p);
        this.projectiles.splice(i, 1);
      }
    }
  }
}
