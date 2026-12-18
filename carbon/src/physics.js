import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { MATERIAL_SPECS } from './materials.js';

export const GRAVITY_Y = -18;
export const FIXED_DT = 1 / 60;

export class DestructionPhysics {
  constructor({ sceneManager, materials, fx, audio, onEventToast }) {
    this.sceneManager = sceneManager;
    this.scene = sceneManager.scene;
    this.materials = materials;
    this.fx = fx;
    this.audio = audio;
    this.onEventToast = onEventToast || (() => {});

    this.world = new CANNON.World({
      gravity: new CANNON.Vec3(0, GRAVITY_Y, 0),
    });
    this.world.broadphase = new CANNON.SAPBroadphase(this.world);
    this.world.allowSleep = true;
    this.world.quatNormalizeFast = true;
    this.world.quatNormalizeSkip = 2;
    this.world.solver.iterations = 26;
    this.world.solver.tolerance = 0.0006;

    this.materials.registerContacts(this.world);

    // Сверхтолстая монолитная плита арены (толщина 12 м, верх строго y = 0) — исключает проваливание (туннелирование) блоков
    this.groundBody = new CANNON.Body({
      mass: 0,
      material: this.materials.phys.ground,
    });
    this.groundBody.addShape(
      new CANNON.Box(new CANNON.Vec3(26, 6.0, 32)),
      new CANNON.Vec3(0, -6.0, 3)
    );
    this.groundBody.userData = { kind: 'ground' };
    this.world.addBody(this.groundBody);

    this.blocks = [];
    this.instancedBatcher = null;
    this.isStressTest = false;
    this.postStepQueue = [];
    this.scheduledDetonations = [];
    this.activeVortices = [];

    this.damageArmed = false;
    this.totalScoreWeight = 1;
    this.destructionPercent = 0;
    this.totalReactors = 0;
    this.aliveReactors = 0;
    this.chainComboCount = 0;
    this.chainComboTimer = 0;
    this._stressSlowMoCooldown = 0;
    this._stepCounter = 0;

    // Кэш живой телеметрии физических тел
    this.telemetry = {
      totalBodies: 0,
      awakeBodies: 0,
      sleepingBodies: 0,
    };

    this.boss = null;
    this.timeScale = null;

    // Временные векторы для быстрого аналитического рейкаста по OBB без аллокаций
    this._tmpQuat = new THREE.Quaternion();
    this._tmpInvQuat = new THREE.Quaternion();
    this._tmpLocalOrig = new THREE.Vector3();
    this._tmpLocalDir = new THREE.Vector3();
    this._tmpNormal = new THREE.Vector3();
  }

  setBoss(bossInstance) {
    this.boss = bossInstance;
  }

  setTimeScale(timeScaleController) {
    this.timeScale = timeScaleController;
  }

  clearLevel() {
    for (const b of this.blocks) {
      if (!b.removed) {
        if (b.mesh) this.scene.remove(b.mesh);
        this.world.removeBody(b.body);
      }
    }
    this.blocks.length = 0;

    if (this.instancedBatcher) {
      this.instancedBatcher.dispose();
      this.instancedBatcher = null;
    }

    this.postStepQueue.length = 0;
    this.scheduledDetonations.length = 0;
    this.activeVortices.length = 0;
    if (this.boss) {
      this.boss.clear();
    }
    this.fx.clearAll();

    this.isStressTest = false;
    this.damageArmed = false;
    this.destructionPercent = 0;
    this.totalReactors = 0;
    this.aliveReactors = 0;
    this.chainComboCount = 0;
    this.chainComboTimer = 0;
    this._stressSlowMoCooldown = 0;
  }

  loadLevel(levelBlueprint) {
    this.clearLevel();

    this.isStressTest = Boolean(levelBlueprint.isStressTest);
    const useInstanced = Boolean(levelBlueprint.useInstancedRendering);
    if (useInstanced) {
      this.instancedBatcher = this.materials.createInstancedBatcher(this.scene, levelBlueprint.blocks);
    }

    let weightSum = 0;
    let reactorCount = 0;

    levelBlueprint.blocks.forEach((bDef, index) => {
      const spec = MATERIAL_SPECS[bDef.type];
      const { sx, sy, sz } = bDef;
      const volume = sx * sy * sz;
      const mass = Math.max(0.45, volume * spec.density);

      let mesh = null;
      let instHandle = null;
      if (useInstanced && this.instancedBatcher) {
        instHandle = this.instancedBatcher.allocate(bDef);
      } else {
        mesh = this.materials.createBlockMesh(bDef.type, sx, sy, sz, bDef.variant);
        mesh.position.set(bDef.cx, bDef.cy, bDef.cz);
        this.scene.add(mesh);
      }

      const body = new CANNON.Body({
        mass,
        material: this.materials.phys[bDef.type],
        linearDamping: this.isStressTest ? 0.065 : 0.05,
        angularDamping: this.isStressTest ? 0.11 : 0.09,
        sleepSpeedLimit: this.isStressTest ? 0.28 : 0.2,
        sleepTimeLimit: this.isStressTest ? 0.25 : 0.32,
      });
      body.addShape(new CANNON.Box(new CANNON.Vec3(sx / 2, sy / 2, sz / 2)));
      body.position.set(bDef.cx, bDef.cy, bDef.cz);

      const scoreWeight = spec.scoreWeight * Math.pow(Math.max(0.5, volume), 0.35);
      weightSum += scoreWeight;
      if (bDef.type === 'reactor') reactorCount++;

      // В режиме 500 блоков повышаем порог дробления бетона/балок, чтобы все 500 тел эффектно падали реальными глыбами
      const hpMultiplier =
        this.isStressTest && (bDef.type === 'concrete' || bDef.type === 'metal') ? 1.85 : 1.0;

      const block = {
        id: index,
        type: bDef.type,
        variant: bDef.variant,
        spec,
        sx,
        sy,
        sz,
        halfMin: Math.min(sx, sy, sz) * 0.5,
        boundRadiusSq: (sx * sx + sy * sy + sz * sz) * 0.28,
        mass,
        mesh,
        instHandle,
        body,
        hp: spec.hp * hpMultiplier,
        maxHp: spec.hp * hpMultiplier,
        destroyed: false,
        removed: false,
        detonating: false,
        scoreWeight,
        maxDamageScore: 0,
        curPos: new THREE.Vector3(bDef.cx, bDef.cy, bDef.cz),
        curQuat: new THREE.Quaternion(0, 0, 0, 1),
        initialPos: new THREE.Vector3(bDef.cx, bDef.cy, bDef.cz),
        initialQuat: new THREE.Quaternion(0, 0, 0, 1),
      };

      body.userData = { kind: 'block', block };
      if (mesh) mesh.userData.block = block;

      body.addEventListener('collide', (event) => {
        this._onBlockCollide(block, event);
      });

      this.world.addBody(body);
      this.blocks.push(block);
    });

    this.totalScoreWeight = Math.max(1, weightSum);
    this.totalReactors = reactorCount;
    this.aliveReactors = reactorCount;

    if (levelBlueprint.hasBoss && levelBlueprint.bossMount && this.boss) {
      this.boss.spawn(levelBlueprint.bossMount, reactorCount);
    }

    this.world.broadphase.autoDetectAxis();

    // Пред-усадка контактов и перевод всей конструкции (включая 500 блоков) в абсолютно устойчивый сон
    this.damageArmed = false;
    this.world.solver.iterations = this.isStressTest ? 22 : 28;
    const settleSteps = this.isStressTest ? 10 : 16;
    for (let i = 0; i < settleSteps; i++) {
      this.world.step(FIXED_DT);
    }

    for (const block of this.blocks) {
      block.body.velocity.set(0, 0, 0);
      block.body.angularVelocity.set(0, 0, 0);
      block.initialPos.set(block.body.position.x, block.body.position.y, block.body.position.z);
      block.initialQuat.set(
        block.body.quaternion.x,
        block.body.quaternion.y,
        block.body.quaternion.z,
        block.body.quaternion.w
      );
      block.curPos.copy(block.initialPos);
      block.curQuat.copy(block.initialQuat);

      if (block.instHandle && this.instancedBatcher) {
        this.instancedBatcher.setBlockTransform(
          block.instHandle,
          block.body.position,
          block.body.quaternion,
          block.sx,
          block.sy,
          block.sz
        );
      } else if (block.mesh) {
        block.mesh.position.copy(block.initialPos);
        block.mesh.quaternion.copy(block.initialQuat);
      }

      block.maxDamageScore = 0;
      block.body.sleep();
    }

    if (this.instancedBatcher) {
      this.instancedBatcher.commitUpdates();
    }

    if (this.boss && this.boss.active) {
      this.boss.settleAndSleep();
    }

    this.postStepQueue.length = 0;
    this.destructionPercent = 0;
    this._refreshBodyTelemetry();
  }

  armDamage() {
    this.damageArmed = true;
  }

  getStructureBounds() {
    let maxX = 6;
    let maxY = 8;
    for (const b of this.blocks) {
      if (b.removed) continue;
      maxX = Math.max(maxX, Math.abs(b.body.position.x) + b.sx * 0.5);
      maxY = Math.max(maxY, b.body.position.y + b.sy * 0.5);
    }
    return { maxX, maxY };
  }

  // Сверхбыстрый аналитический рейкаст луча/отрезка по всем активным OBB блокам и Боссу (<0.12 мс на 500 блоков!)
  raycastStructure(origin, dir, maxDist = 200) {
    let bestDist = maxDist;
    let hitFound = false;
    const bestNormal = new THREE.Vector3(0, 1, 0);

    const testObb = (pos, quat, hx, hy, hz, radiusSq) => {
      // Быстрое отсечение по ограничивающей сфере
      const vx = pos.x - origin.x;
      const vy = pos.y - origin.y;
      const vz = pos.z - origin.z;
      const proj = vx * dir.x + vy * dir.y + vz * dir.z;
      if (proj < -3.0 || proj - 3.0 > bestDist) return;
      const perpSq = vx * vx + vy * vy + vz * vz - proj * proj;
      if (perpSq > radiusSq) return;

      // Перевод луча в локальное пространство ориентированного блока
      this._tmpQuat.set(quat.x, quat.y, quat.z, quat.w);
      this._tmpInvQuat.copy(this._tmpQuat).invert();

      this._tmpLocalOrig.set(-vx, -vy, -vz).applyQuaternion(this._tmpInvQuat);
      this._tmpLocalDir.copy(dir).applyQuaternion(this._tmpInvQuat);

      let tMin = 0;
      let tMax = bestDist;
      let hitAxis = 0;
      let hitSign = 1;

      const extents = [hx, hy, hz];
      const origArr = [this._tmpLocalOrig.x, this._tmpLocalOrig.y, this._tmpLocalOrig.z];
      const dirArr = [this._tmpLocalDir.x, this._tmpLocalDir.y, this._tmpLocalDir.z];

      for (let a = 0; a < 3; a++) {
        const d = dirArr[a];
        const o = origArr[a];
        const e = extents[a];
        if (Math.abs(d) < 1e-6) {
          if (o < -e || o > e) return;
        } else {
          const invD = 1 / d;
          let t1 = (-e - o) * invD;
          let t2 = (e - o) * invD;
          let sign = -1;
          if (t1 > t2) {
            const tmp = t1;
            t1 = t2;
            t2 = tmp;
            sign = 1;
          }
          if (t1 > tMin) {
            tMin = t1;
            hitAxis = a;
            hitSign = sign;
          }
          if (t2 < tMax) {
            tMax = t2;
          }
          if (tMin > tMax) return;
        }
      }

      if (tMin >= 0 && tMin < bestDist) {
        bestDist = tMin;
        hitFound = true;
        this._tmpNormal.set(
          hitAxis === 0 ? hitSign : 0,
          hitAxis === 1 ? hitSign : 0,
          hitAxis === 2 ? hitSign : 0
        );
        bestNormal.copy(this._tmpNormal).applyQuaternion(this._tmpQuat).normalize();
      }
    };

    for (let i = 0; i < this.blocks.length; i++) {
      const b = this.blocks[i];
      if (b.removed) continue;
      testObb(b.body.position, b.body.quaternion, b.sx * 0.5, b.sy * 0.5, b.sz * 0.5, b.boundRadiusSq);
    }

    if (this.boss && this.boss.active && !this.boss.destroyed && this.boss.body) {
      testObb(this.boss.body.position, this.boss.body.quaternion, 1.2, 1.15, 1.1, 6.0);
    }

    if (!hitFound) return null;
    return {
      distance: bestDist,
      point: new THREE.Vector3(
        origin.x + dir.x * bestDist,
        origin.y + dir.y * bestDist,
        origin.z + dir.z * bestDist
      ),
      normal: bestNormal,
    };
  }

  wakeBlocksNear(pos, radius = 9.0) {
    const rSq = radius * radius;
    for (const b of this.blocks) {
      if (b.removed) continue;
      const dx = b.body.position.x - pos.x;
      const dy = b.body.position.y - pos.y;
      const dz = b.body.position.z - pos.z;
      if (dx * dx + dy * dy + dz * dz <= rSq) {
        b.body.wakeUp();
      }
    }
    if (this.boss && this.boss.active && this.boss.body) {
      const dx = this.boss.body.position.x - pos.x;
      const dy = this.boss.body.position.y - pos.y;
      const dz = this.boss.body.position.z - pos.z;
      if (dx * dx + dy * dy + dz * dz <= rSq) {
        this.boss.body.wakeUp();
      }
    }
  }

  _onBlockCollide(block, event) {
    if (!this.damageArmed || block.destroyed || block.removed) return;

    const contact = event.contact;
    const otherBody = event.body;
    const otherData = otherBody.userData || {};
    const impactSpeed = Math.abs(contact.getImpactVelocityAlongNormal());

    if (otherData.kind === 'projectile') {
      const proj = otherData.projectile;
      if (!proj) return;

      const hitPoint = {
        x: block.body.position.x,
        y: block.body.position.y,
        z: block.body.position.z,
      };

      if (proj.type === 'kinetic') {
        const preVel = proj.lastVelocity ? proj.lastVelocity.clone() : otherBody.velocity.clone();
        const speed = preVel.length();
        const kineticDmg = 190 + speed * 4.8;

        this.postStepQueue.push(() => {
          this.wakeBlocksNear(hitPoint, 8.5);
          this.applyDamageToBlock(block, kineticDmg, hitPoint, 11);

          if (block.destroyed && !proj.removed && proj.pierceCount < 4) {
            proj.pierceCount++;
            const keep = block.type === 'glass' ? 0.92 : 0.74;
            otherBody.velocity.set(preVel.x * keep, preVel.y * keep, preVel.z * keep);
          } else {
            this.sceneManager.addShake(0.22);
          }
          this.fx.spawnSparks(new THREE.Vector3(hitPoint.x, hitPoint.y, hitPoint.z), 0x00f0ff, 14, 5, 16);
        });
      }
      return;
    }

    if (impactSpeed < block.spec.impactThreshold) {
      if (!this.isStressTest && impactSpeed > 2.6) {
        if (block.type === 'concrete') this.audio.playConcreteImpact(0.22);
        else if (block.type === 'metal') this.audio.playMetalImpact(0.22);
      }
      return;
    }

    // Ограничиваем число вторичных коллизионных замыканий за шаг при лавинообразном обрушении 500 блоков
    if (this.isStressTest && this.postStepQueue.length > 48 && block.type !== 'reactor' && block.type !== 'glass') {
      return;
    }

    const otherMass = otherBody.mass > 0 ? Math.min(45, otherBody.mass) : block.mass * 1.35;
    const massFactor = Math.sqrt(Math.max(1, (otherMass + block.mass) * 0.5));
    const excessSpeed = impactSpeed - block.spec.impactThreshold;
    const damage = excessSpeed * (4.2 + massFactor * 2.5);

    const hitPos = {
      x: block.body.position.x,
      y: block.body.position.y,
      z: block.body.position.z,
    };

    this.postStepQueue.push(() => {
      if (block.destroyed || block.removed) return;

      const soundIntensity = Math.min(1, impactSpeed / 12);
      if (block.type === 'concrete') {
        this.audio.playConcreteImpact(soundIntensity);
      } else if (block.type === 'metal') {
        this.audio.playMetalImpact(soundIntensity);
      }

      if (block.type === 'reactor' && impactSpeed >= 5.6) {
        this.applyDamageToBlock(block, block.hp + 20, hitPos, 10);
        return;
      }

      this.applyDamageToBlock(block, damage, hitPos, Math.min(12, impactSpeed * 0.85));
    });
  }

  applyDamageToBlock(block, damage, impactPoint = null, burstSpeed = 8, chainDepth = 0) {
    if (block.destroyed || block.removed || damage <= 0) return;

    block.hp -= damage;

    if (block.type === 'concrete' && block.hp > 0) {
      const ratio = Math.max(0, block.hp / block.maxHp);
      if (block.instHandle && this.instancedBatcher) {
        this.instancedBatcher.tintConcreteDamage(block.instHandle, ratio, block.variant === 'dark');
      } else if (block.mesh && block.mesh.material) {
        block.mesh.material.color.setRGB(
          0.48 + ratio * 0.18,
          0.52 + ratio * 0.2,
          0.58 + ratio * 0.22
        );
      }
    }

    if (block.hp <= 0) {
      this._destroyBlock(block, impactPoint, burstSpeed, chainDepth);
    }
  }

  _removeBlockEntity(block) {
    if (block.removed) return;
    block.removed = true;
    block.destroyed = true;
    block.maxDamageScore = 1;
    if (block.instHandle && this.instancedBatcher) {
      this.instancedBatcher.hideBlock(block.instHandle);
    } else if (block.mesh) {
      this.scene.remove(block.mesh);
    }
    this.world.removeBody(block.body);
  }

  _destroyBlock(block, impactPoint, burstSpeed = 8, chainDepth = 0) {
    if (block.destroyed) return;
    block.destroyed = true;

    const pos = {
      x: block.body.position.x,
      y: block.body.position.y,
      z: block.body.position.z,
    };

    if (block.type === 'glass') {
      this._removeBlockEntity(block);
      this.audio.playGlassShatter(0.95);
      this.fx.spawnPhysicalGlassShards(block, impactPoint || pos, burstSpeed);
      this.wakeBlocksNear(pos, 4.5);
      return;
    }

    if (block.type === 'reactor') {
      this._detonateReactor(block, chainDepth);
      return;
    }

    if (block.type === 'concrete') {
      this._removeBlockEntity(block);
      this.audio.playConcreteImpact(0.95);
      this.fx.spawnPhysicalRubble(block, 3, burstSpeed);
      this.wakeBlocksNear(pos, 7.5);
      return;
    }

    if (block.type === 'metal') {
      this._removeBlockEntity(block);
      this.audio.playMetalImpact(0.95);
      this.fx.spawnPhysicalRubble(block, 2, burstSpeed);
      this.wakeBlocksNear(pos, 7.5);
    }
  }

  _detonateReactor(block, chainDepth = 0) {
    if (block.detonating) return;
    block.detonating = true;

    const pos = new CANNON.Vec3(
      block.body.position.x,
      block.body.position.y,
      block.body.position.z
    );

    this._removeBlockEntity(block);
    this.aliveReactors = Math.max(0, this.blocks.filter((b) => b.type === 'reactor' && !b.destroyed).length);

    this.chainComboCount++;
    this.chainComboTimer = 1.6;

    this.audio.playReactorExplosion(chainDepth);
    this.fx.spawnReactorDetonationFX(pos);
    this.sceneManager.addShake(0.52 + Math.min(0.35, chainDepth * 0.08));

    // В обычных уровнях 1-4 — полный Bullet-Time ~0.22x на ~1.2 с;
    // в Стресс-тесте (21 реактор!) — короткий импульс на первом взрыве серии, чтобы не тормозить показ реального FPS обрушения
    if (this.timeScale) {
      if (!this.isStressTest) {
        this.timeScale.triggerAuto(0.22, 1.2);
      } else if (this._stressSlowMoCooldown <= 0) {
        this._stressSlowMoCooldown = 6.0;
        this.timeScale.triggerAuto(0.34, 0.72);
      }
    }

    if (this.boss && this.boss.active) {
      this.boss.onShieldGeneratorDestroyed(this.aliveReactors, this.totalReactors);
    }

    if (this.chainComboCount >= 2) {
      this.onEventToast(`ЦЕПНАЯ ДЕТОНАЦИЯ РЕАКТОРОВ ×${this.chainComboCount}!`, 'crimson');
    } else {
      this.onEventToast('ЯДРО-РЕАКТОР ДЕТОНИРОВАЛО!', 'crimson');
    }

    this.applyExplosionImpulse({
      center: pos,
      radius: 9.6,
      maxImpulse: 185,
      maxDamage: 225,
      reactorChainRadius: 6.8,
      nextChainDepth: chainDepth + 1,
    });
  }

  applyExplosionImpulse({
    center,
    radius = 8.0,
    maxImpulse = 135,
    maxDamage = 160,
    reactorChainRadius = 5.4,
    nextChainDepth = 1,
  }) {
    this.wakeBlocksNear(center, radius + 4.5);

    for (const b of this.blocks) {
      if (b.removed || b.destroyed) continue;

      const dx = b.body.position.x - center.x;
      const dy = b.body.position.y - center.y;
      const dz = b.body.position.z - center.z;
      const dist = Math.hypot(dx, dy, dz);

      if (dist > radius) continue;

      const t = 1 - dist / radius;
      const falloff = Math.pow(t, 1.3);

      let nx = dx;
      let ny = dy + 0.9;
      let nz = dz;
      const nLen = Math.hypot(nx, ny, nz) || 1;
      nx /= nLen;
      ny /= nLen;
      nz /= nLen;

      const impulseMag = maxImpulse * falloff;
      b.body.wakeUp();
      b.body.applyImpulse(
        new CANNON.Vec3(nx * impulseMag, ny * impulseMag, nz * impulseMag),
        new CANNON.Vec3(
          (Math.random() - 0.5) * 0.25,
          (Math.random() - 0.5) * 0.25,
          (Math.random() - 0.5) * 0.25
        )
      );

      if (b.type === 'reactor' && dist <= reactorChainRadius) {
        this._scheduleReactorChain(b, 0.085 + Math.random() * 0.035, nextChainDepth);
        continue;
      }

      if (b.type === 'glass' && dist <= radius * 0.92) {
        this.applyDamageToBlock(b, b.hp + 15, center, 10 + 6 * falloff, nextChainDepth);
        continue;
      }

      if (dist <= radius * 0.54) {
        this.applyDamageToBlock(b, maxDamage * falloff, center, 9, nextChainDepth);
      }
    }

    if (this.boss && this.boss.active && !this.boss.destroyed && this.boss.body) {
      const bBody = this.boss.body;
      const dx = bBody.position.x - center.x;
      const dy = bBody.position.y - center.y;
      const dz = bBody.position.z - center.z;
      const dist = Math.hypot(dx, dy, dz);
      if (dist <= radius + 1.2) {
        const t = Math.max(0, 1 - dist / (radius + 1.2));
        const falloff = Math.pow(t, 1.15);
        const nLen = Math.hypot(dx, dy + 0.8, dz) || 1;
        const imp = maxImpulse * 1.1 * falloff;
        bBody.wakeUp();
        bBody.applyImpulse(
          new CANNON.Vec3((dx / nLen) * imp, ((dy + 0.8) / nLen) * imp, (dz / nLen) * imp)
        );
        this.boss.applyDamage(maxDamage * 1.25 * falloff, 'explosion');
      }
    }

    for (const d of this.fx.physicalDebris) {
      const dx = d.body.position.x - center.x;
      const dy = d.body.position.y - center.y;
      const dz = d.body.position.z - center.z;
      const dist = Math.hypot(dx, dy, dz);
      if (dist < radius && dist > 0.01) {
        const s = ((1 - dist / radius) * 14) / dist;
        d.body.wakeUp();
        d.body.velocity.x += dx * s;
        d.body.velocity.y += Math.abs(dy * s) + 3.5;
        d.body.velocity.z += dz * s;
      }
    }
  }

  _scheduleReactorChain(reactorBlock, delaySeconds, chainDepth) {
    if (reactorBlock.destroyed || reactorBlock.detonating || reactorBlock.chainScheduled) return;
    reactorBlock.chainScheduled = true;
    this.scheduledDetonations.push({
      block: reactorBlock,
      timer: delaySeconds,
      chainDepth,
    });
  }

  spawnGravVortex(pos) {
    const center = new CANNON.Vec3(pos.x, Math.max(1.1, pos.y), pos.z);
    const duration = 1.2;
    const pullRadius = 11.8;

    this.wakeBlocksNear(center, pullRadius + 3);
    this.audio.playGravVortexStart(duration);
    this.fx.createGravVortexVisual(center, duration, pullRadius);
    this.sceneManager.addShake(0.18);
    this.onEventToast('ГРАВИ-ВОРОНКА: СТЯГИВАНИЕ ОБЪЕКТОВ (1.2 С)', 'violet');

    this.activeVortices.push({
      center,
      age: 0,
      duration,
      pullRadius,
    });
  }

  _updateVortices(dt) {
    for (let i = this.activeVortices.length - 1; i >= 0; i--) {
      const v = this.activeVortices[i];
      v.age += dt;

      for (const b of this.blocks) {
        if (b.removed || b.destroyed) continue;
        const dx = v.center.x - b.body.position.x;
        const dy = v.center.y - b.body.position.y;
        const dz = v.center.z - b.body.position.z;
        const dist = Math.hypot(dx, dy, dz);

        if (dist > v.pullRadius || dist < 0.15) continue;

        b.body.wakeUp();

        if (b.type === 'glass' && dist < 3.4 && v.age > 0.2) {
          this.postStepQueue.push(() => {
            this.applyDamageToBlock(b, b.hp + 10, v.center, 6);
          });
          continue;
        }

        const nx = dx / dist;
        const ny = dy / dist;
        const nz = dz / dist;
        const swirlX = -nz * 0.32;
        const swirlZ = nx * 0.32;

        const pullFactor = (0.45 + 0.75 * (1 - dist / v.pullRadius)) * 52;
        const accel = pullFactor * dt;

        b.body.velocity.scale(0.955, b.body.velocity);
        b.body.velocity.x += (nx + swirlX) * accel;
        b.body.velocity.y += (ny * 1.15 + 0.26) * accel;
        b.body.velocity.z += (nz + swirlZ) * accel;
      }

      if (this.boss && this.boss.active && !this.boss.destroyed && this.boss.body) {
        const bb = this.boss.body;
        const dx = v.center.x - bb.position.x;
        const dy = v.center.y - bb.position.y;
        const dz = v.center.z - bb.position.z;
        const dist = Math.hypot(dx, dy, dz);
        if (dist < v.pullRadius && dist > 0.25) {
          bb.wakeUp();
          const accel = (0.5 + 0.6 * (1 - dist / v.pullRadius)) * 38 * dt;
          bb.velocity.x += (dx / dist) * accel;
          bb.velocity.y += (dy / dist) * accel;
          bb.velocity.z += (dz / dist) * accel;
        }
      }

      for (const d of this.fx.physicalDebris) {
        const dx = v.center.x - d.body.position.x;
        const dy = v.center.y - d.body.position.y;
        const dz = v.center.z - d.body.position.z;
        const dist = Math.hypot(dx, dy, dz);
        if (dist < v.pullRadius && dist > 0.25) {
          d.body.wakeUp();
          const s = (44 * dt) / dist;
          d.body.velocity.x += (dx - dz * 0.35) * s;
          d.body.velocity.y += dy * s * 1.1;
          d.body.velocity.z += (dz + dx * 0.35) * s;
        }
      }

      if (v.age >= v.duration) {
        this.activeVortices.splice(i, 1);
        this.audio.playGravDetonate();
        this.fx.spawnGravDetonationFX(v.center);
        this.sceneManager.addShake(0.64);

        this.applyExplosionImpulse({
          center: v.center,
          radius: 12.2,
          maxImpulse: 215,
          maxDamage: 205,
          reactorChainRadius: 6.4,
          nextChainDepth: 0,
        });
      }
    }
  }

  _refreshBodyTelemetry() {
    let total = 0;
    let awake = 0;
    let sleeping = 0;
    const bodies = this.world.bodies;
    for (let i = 0; i < bodies.length; i++) {
      const body = bodies[i];
      if (body.type === CANNON.Body.STATIC || body.mass <= 0) continue;
      total++;
      if (body.sleepState === CANNON.Body.SLEEPING) {
        sleeping++;
      } else {
        awake++;
      }
    }
    this.telemetry.totalBodies = total;
    this.telemetry.awakeBodies = awake;
    this.telemetry.sleepingBodies = sleeping;
  }

  _updateDestructionMetrics(elapsed) {
    let damagedSum = 0;
    let aliveReactorCount = 0;

    if (this.instancedBatcher) {
      this.instancedBatcher.pulseReactors(elapsed);
    }

    for (const b of this.blocks) {
      if (!b.removed) {
        const pos = b.body.position;

        // Защита от малейшего проваливания сквозь платформу при экстремальных взрывах
        if (Math.abs(pos.x) < 24.8 && Math.abs(pos.z - 3) < 30.8 && pos.y < b.halfMin * 0.65 && pos.y > -3.5) {
          pos.y = b.halfMin * 0.65;
          if (b.body.velocity.y < 0) b.body.velocity.y = 0;
        }

        if (pos.y < -4.0 || Math.abs(pos.x) > 30 || Math.abs(pos.z) > 36) {
          if (b.type === 'reactor' && !b.destroyed) {
            this._detonateReactor(b, 0);
          } else {
            this._removeBlockEntity(b);
          }
        }
      }

      if (b.destroyed || b.removed) {
        b.maxDamageScore = 1.0;
        damagedSum += b.scoreWeight;
        continue;
      }

      if (b.type === 'reactor') {
        aliveReactorCount++;
        if (b.mesh && b.mesh.userData.coreMat) {
          const pulse = 1.85 + Math.sin(elapsed * 5.2 + b.id) * 0.45;
          b.mesh.userData.coreMat.emissiveIntensity = pulse;
        }
        if (b.mesh && b.mesh.userData.pulseRing) {
          b.mesh.userData.pulseRing.rotation.z = elapsed * 1.8 + b.id;
        }
      }

      const isSleeping = b.body.sleepState === CANNON.Body.SLEEPING;
      if (!isSleeping) {
        b.curPos.set(b.body.position.x, b.body.position.y, b.body.position.z);
        b.curQuat.set(
          b.body.quaternion.x,
          b.body.quaternion.y,
          b.body.quaternion.z,
          b.body.quaternion.w
        );

        if (b.instHandle && this.instancedBatcher) {
          this.instancedBatcher.setBlockTransform(
            b.instHandle,
            b.body.position,
            b.body.quaternion,
            b.sx,
            b.sy,
            b.sz
          );
        } else if (b.mesh) {
          b.mesh.position.copy(b.curPos);
          b.mesh.quaternion.copy(b.curQuat);
        }
      }

      if (this.damageArmed && !isSleeping) {
        const disp = b.curPos.distanceTo(b.initialPos);
        const dot = Math.min(1, Math.abs(b.curQuat.dot(b.initialQuat)));
        const angle = 2 * Math.acos(dot);

        const dispScore = disp > 0.22 ? Math.min(1, (disp - 0.22) / 2.35) : 0;
        const rotScore = angle > 0.12 ? Math.min(1, (angle - 0.12) / 0.85) : 0;
        const hpScore = (1 - Math.max(0, b.hp) / b.maxHp) * 0.65;

        const currentScore = Math.min(1, Math.max(dispScore, rotScore, hpScore));
        if (currentScore > b.maxDamageScore) {
          b.maxDamageScore = currentScore;
        }
      }

      damagedSum += b.scoreWeight * b.maxDamageScore;
    }

    if (this.instancedBatcher) {
      this.instancedBatcher.commitUpdates();
    }

    this.aliveReactors = aliveReactorCount;
    this.destructionPercent = this.damageArmed
      ? Math.min(100, Math.round((damagedSum / this.totalScoreWeight) * 100))
      : 0;
  }

  step(dt, elapsed, rawDt = dt) {
    if (this._stressSlowMoCooldown > 0) {
      this._stressSlowMoCooldown = Math.max(0, this._stressSlowMoCooldown - rawDt);
    }

    if (this.chainComboTimer > 0) {
      this.chainComboTimer -= dt;
      if (this.chainComboTimer <= 0) {
        this.chainComboCount = 0;
      }
    }

    for (let i = this.scheduledDetonations.length - 1; i >= 0; i--) {
      const item = this.scheduledDetonations[i];
      item.timer -= dt;
      if (item.timer <= 0) {
        this.scheduledDetonations.splice(i, 1);
        if (!item.block.destroyed && !item.block.removed) {
          this._detonateReactor(item.block, item.chainDepth);
        }
      }
    }

    this._updateVortices(dt);

    // Адаптивная настройка итераций солвера и оси SAP-broadphase для удержания ~60 FPS при 500 активных блоках
    const awakeNow = this.telemetry.awakeBodies;
    if (this.isStressTest) {
      this.world.solver.iterations = awakeNow > 260 ? 9 : awakeNow > 120 ? 13 : 20;
      this.world.solver.tolerance = awakeNow > 200 ? 0.0025 : 0.001;
    } else {
      this.world.solver.iterations = 26;
      this.world.solver.tolerance = 0.0006;
    }

    this._stepCounter++;
    if (awakeNow > 120 && this._stepCounter % 24 === 0) {
      this.world.broadphase.autoDetectAxis();
    }

    const clampedDt = Math.min(dt, 0.05);
    if (clampedDt > 0.00001) {
      const maxSubs = awakeNow > 250 ? 2 : 4;
      const subSteps = Math.max(1, Math.min(maxSubs, Math.ceil(clampedDt / FIXED_DT)));
      const subDt = clampedDt / subSteps;
      for (let s = 0; s < subSteps; s++) {
        this.world.step(subDt);
      }
    }

    while (this.postStepQueue.length > 0) {
      const fn = this.postStepQueue.shift();
      fn();
    }

    this._updateDestructionMetrics(elapsed);
    this._refreshBodyTelemetry();
  }
}
