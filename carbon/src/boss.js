import * as THREE from 'three';
import * as CANNON from 'cannon-es';

// Живой 3D-Босс «Страж-Турель» для Уровня 4 («Бастион Стража»)

export class BossSentinel {
  constructor({ sceneManager, physics, materials, fx, audio, timeScale, onEventToast, onPlayerDamage, onBossDefeated }) {
    this.sceneManager = sceneManager;
    this.scene = sceneManager.scene;
    this.physics = physics;
    this.materials = materials;
    this.fx = fx;
    this.audio = audio;
    this.timeScale = timeScale;
    this.onEventToast = onEventToast || (() => {});
    this.onPlayerDamage = onPlayerDamage || (() => {});
    this.onBossDefeated = onBossDefeated || (() => {});

    this.active = false;
    this.destroyed = false;

    this.maxHp = 1000;
    this.hp = 1000;
    this.shieldRatio = 1.0; // 0..1 от числа живых генераторов щита
    this.shieldCollapsedByFall = false;
    this.shieldBrokenAnnounced = false;
    this.collapseBonusApplied = false;

    this.body = null;
    this.rootGroup = null;
    this.initialY = 8.55;

    // Состояния атаки Босса: 'cooldown' -> 'telegraph' -> выстрел
    this.attackState = 'cooldown';
    this.attackTimer = 2.5;
    this.telegraphDuration = 1.45;
    this.cooldownDuration = 3.35;
    this.trackedTarget = new THREE.Vector3(0, 1.3, 25.8);
    this.muzzleWorld = new THREE.Vector3(0, 9.1, 1.2);
    this.recoilOffset = 0;
    this.shieldFlash = 0;
    this.hitFlash = 0;

    // Визуалы телеграфа, связей с генераторами и летящих снарядов Босса
    this.telegraphBeam = null;
    this.telegraphReticle = null;
    this.tetherLines = [];
    this.bossBolts = [];
  }

  // Полная очистка всех мешей, лучей, снарядов и физического тела Босса без утечек
  clear() {
    this.active = false;
    this.destroyed = false;

    if (this.rootGroup) {
      this.scene.remove(this.rootGroup);
      this.rootGroup = null;
    }
    if (this.body) {
      this.physics.world.removeBody(this.body);
      this.body = null;
    }
    if (this.telegraphBeam) {
      this.scene.remove(this.telegraphBeam);
      this.telegraphBeam.geometry.dispose();
      this.telegraphBeam.material.dispose();
      this.telegraphBeam = null;
    }
    if (this.telegraphReticle) {
      this.scene.remove(this.telegraphReticle);
      this.telegraphReticle = null;
    }
    for (const line of this.tetherLines) {
      this.scene.remove(line);
      line.geometry.dispose();
      line.material.dispose();
    }
    this.tetherLines.length = 0;

    for (const bolt of this.bossBolts) {
      this.scene.remove(bolt.mesh);
    }
    this.bossBolts.length = 0;
  }

  spawn(bossMount, generatorCount = 4) {
    this.clear();

    this.active = true;
    this.destroyed = false;
    this.maxHp = 1000;
    this.hp = 1000;
    this.shieldRatio = generatorCount > 0 ? 1.0 : 0.0;
    this.shieldCollapsedByFall = false;
    this.shieldBrokenAnnounced = generatorCount === 0;
    this.collapseBonusApplied = false;

    this.attackState = 'cooldown';
    this.attackTimer = 2.4;
    this.recoilOffset = 0;
    this.shieldFlash = 0;
    this.hitFlash = 0;

    const { cx, bottomY, cz, sx, sy, sz } = bossMount;
    const cy = bottomY + sy / 2;
    this.initialY = cy;

    this._buildBossModel(sx, sy, sz);
    this.rootGroup.position.set(cx, cy, cz);
    this.scene.add(this.rootGroup);

    // Честное твёрдое физическое тело Босса (стоит на вершине цитадели, падает при обрушении опор!)
    this.body = new CANNON.Body({
      mass: 38,
      material: this.materials.phys.metal,
      linearDamping: 0.06,
      angularDamping: 0.14,
      sleepSpeedLimit: 0.18,
      sleepTimeLimit: 0.32,
    });
    this.body.addShape(new CANNON.Box(new CANNON.Vec3(sx / 2, sy / 2, sz / 2)));
    this.body.position.set(cx, cy, cz);
    this.body.userData = { kind: 'boss', boss: this };

    this.body.addEventListener('collide', (event) => {
      this._onCollide(event);
    });

    this.physics.world.addBody(this.body);

    this._buildTelegraphVisuals();
    this._buildGeneratorTethers(generatorCount);
  }

  settleAndSleep() {
    if (!this.active || !this.body) return;
    this.body.velocity.set(0, 0, 0);
    this.body.angularVelocity.set(0, 0, 0);
    this.initialY = this.body.position.y;
    this.rootGroup.position.set(this.body.position.x, this.body.position.y, this.body.position.z);
    this.rootGroup.quaternion.set(
      this.body.quaternion.x,
      this.body.quaternion.y,
      this.body.quaternion.z,
      this.body.quaternion.w
    );
    this.body.sleep();
  }

  _buildBossModel(sx, sy, sz) {
    this.rootGroup = new THREE.Group();
    this.rootGroup.userData.isBoss = true;

    this.armorMat = new THREE.MeshStandardMaterial({
      color: 0x1c2538,
      roughness: 0.32,
      metalness: 0.86,
    });
    const darkTrimMat = new THREE.MeshStandardMaterial({
      color: 0x0e1320,
      roughness: 0.45,
      metalness: 0.8,
    });
    this.coreMat = new THREE.MeshStandardMaterial({
      color: 0xff2a55,
      emissive: 0xff1444,
      emissiveIntensity: 2.5,
      roughness: 0.15,
    });
    const cyanEmitMat = new THREE.MeshBasicMaterial({
      color: 0x00f0ff,
    });

    // 1. Нижний восьмигранный бронецоколь с опорными лапами
    const baseH = 0.62;
    const baseMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.15, baseH, 8), this.armorMat);
    baseMesh.position.y = -sy / 2 + baseH / 2;
    baseMesh.castShadow = true;
    baseMesh.receiveShadow = true;
    this.rootGroup.add(baseMesh);

    for (let i = 0; i < 4; i++) {
      const ang = (i * Math.PI) / 2 + Math.PI / 4;
      const claw = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.46, 0.72), darkTrimMat);
      claw.position.set(Math.cos(ang) * 0.96, -sy / 2 + 0.24, Math.sin(ang) * 0.96);
      claw.rotation.y = -ang;
      claw.castShadow = true;
      this.rootGroup.add(claw);
    }

    // 2. Открытое плазменное ядро Босса в центральной шахте
    this.coreMesh = new THREE.Mesh(new THREE.IcosahedronGeometry(0.52, 1), this.coreMat);
    this.coreMesh.position.y = -0.08;
    this.rootGroup.add(this.coreMesh);

    const coreBelt = new THREE.Mesh(new THREE.TorusGeometry(0.68, 0.06, 8, 24), darkTrimMat);
    coreBelt.rotation.x = Math.PI / 2;
    coreBelt.position.y = -0.08;
    this.rootGroup.add(coreBelt);

    // 3. Поворотная боевая башня Стража (наводится на игрока)
    this.turretHeadYaw = new THREE.Group();
    this.turretHeadYaw.position.y = 0.46;
    this.rootGroup.add(this.turretHeadYaw);

    const headHood = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.76, 1.38), this.armorMat);
    headHood.castShadow = true;
    this.turretHeadYaw.add(headHood);

    // Бронированные нащёчники и гребень
    const crest = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.34, 1.18), darkTrimMat);
    crest.position.set(0, 0.48, -0.06);
    this.turretHeadYaw.add(crest);

    // Светящийся визор-глаз Стража
    this.visorMat = new THREE.MeshBasicMaterial({ color: 0xff2a55 });
    const visor = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.18, 0.12), this.visorMat);
    visor.position.set(0, 0.08, 0.68);
    this.turretHeadYaw.add(visor);

    // Качающийся блок спаренных плазменных стволов
    this.turretHeadPitch = new THREE.Group();
    this.turretHeadPitch.position.set(0, -0.06, 0.55);
    this.turretHeadYaw.add(this.turretHeadPitch);

    this.barrelsRecoilGroup = new THREE.Group();
    this.turretHeadPitch.add(this.barrelsRecoilGroup);

    for (const side of [-1, 1]) {
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.17, 1.35, 10), darkTrimMat);
      barrel.rotation.x = Math.PI / 2;
      barrel.position.set(side * 0.42, 0, 0.55);
      barrel.castShadow = true;
      this.barrelsRecoilGroup.add(barrel);

      const muzzleTip = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.045, 8, 16), this.coreMat);
      muzzleTip.position.set(side * 0.42, 0, 1.18);
      this.barrelsRecoilGroup.add(muzzleTip);
    }

    // 4. Вращающиеся энергетические кольца-щиты и силовой купол вокруг Босса
    this.shieldGroup = new THREE.Group();
    this.rootGroup.add(this.shieldGroup);

    this.shieldRingMat = new THREE.MeshBasicMaterial({
      color: 0x00f0ff,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
    });

    this.shieldRing1 = new THREE.Mesh(new THREE.TorusGeometry(1.75, 0.055, 10, 48), this.shieldRingMat);
    this.shieldRing2 = new THREE.Mesh(new THREE.TorusGeometry(1.92, 0.045, 10, 48), this.shieldRingMat);
    this.shieldRing2.rotation.x = Math.PI / 2;
    this.shieldRing3 = new THREE.Mesh(new THREE.TorusGeometry(2.06, 0.04, 10, 48), cyanEmitMat);
    this.shieldRing3.rotation.y = Math.PI / 3;
    this.shieldGroup.add(this.shieldRing1, this.shieldRing2, this.shieldRing3);

    this.shieldDomeMat = new THREE.MeshBasicMaterial({
      color: 0x00e5ff,
      wireframe: true,
      transparent: true,
      opacity: 0.22,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.shieldDome = new THREE.Mesh(new THREE.IcosahedronGeometry(1.98, 1), this.shieldDomeMat);
    this.shieldGroup.add(this.shieldDome);
  }

  _buildTelegraphVisuals() {
    // Яркий лазерный луч-телеграф предупреждения от Босса к орудию игрока
    const beamGeo = new THREE.CylinderGeometry(0.055, 0.09, 1, 8, 1, true);
    beamGeo.translate(0, 0.5, 0);
    beamGeo.rotateX(Math.PI / 2);

    this.telegraphBeamMat = new THREE.MeshBasicMaterial({
      color: 0xff2244,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.telegraphBeam = new THREE.Mesh(beamGeo, this.telegraphBeamMat);
    this.telegraphBeam.visible = false;
    this.telegraphBeam.frustumCulled = false;
    this.scene.add(this.telegraphBeam);

    // Опасная зона-прицел на рельсе игрока
    this.telegraphReticle = new THREE.Group();
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xff2448,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const outer = new THREE.Mesh(new THREE.RingGeometry(1.75, 2.15, 36), ringMat);
    outer.rotation.x = -Math.PI / 2;
    const inner = new THREE.Mesh(new THREE.RingGeometry(0.55, 0.82, 24), ringMat);
    inner.rotation.x = -Math.PI / 2;
    this.telegraphReticle.add(outer, inner);
    this.telegraphReticle.visible = false;
    this.scene.add(this.telegraphReticle);
  }

  _buildGeneratorTethers(count) {
    for (let i = 0; i < count; i++) {
      const geo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(),
        new THREE.Vector3(),
      ]);
      const mat = new THREE.LineBasicMaterial({
        color: 0x00f0ff,
        transparent: true,
        opacity: 0.72,
      });
      const line = new THREE.Line(geo, mat);
      line.frustumCulled = false;
      this.scene.add(line);
      this.tetherLines.push(line);
    }
  }

  getRaycastMesh() {
    return this.active && !this.destroyed && this.rootGroup ? this.rootGroup : null;
  }

  getShieldPercent() {
    if (!this.active || this.destroyed || this.shieldCollapsedByFall) return 0;
    return Math.round(this.shieldRatio * 100);
  }

  _onCollide(event) {
    if (!this.active || this.destroyed || !this.physics.damageArmed) return;

    const otherBody = event.body;
    const otherData = otherBody.userData || {};
    const impactSpeed = Math.abs(event.contact.getImpactVelocityAlongNormal());

    // 1. Прямое попадание снаряда игрока по Боссу
    if (otherData.kind === 'projectile') {
      const proj = otherData.projectile;
      if (!proj) return;
      if (proj.type === 'kinetic') {
        const speed = proj.lastVelocity ? proj.lastVelocity.length() : otherBody.velocity.length();
        const rawDmg = 210 + speed * 4.2;
        this.physics.postStepQueue.push(() => {
          this.applyDamage(rawDmg, 'direct');
        });
      }
      return;
    }

    // 2. Урон Боссу от падения с разрушенной башни или удара тяжёлыми балками
    if (impactSpeed > 4.2) {
      const otherMass = otherBody.mass > 0 ? Math.min(45, otherBody.mass) : 48;
      const crushDmg = (impactSpeed - 3.6) * (16 + Math.sqrt(otherMass) * 7.5);
      this.physics.postStepQueue.push(() => {
        this.applyDamage(crushDmg, 'crush');
      });
    }
  }

  // Вызывается при детонации генератора щита (реактора) на Уровне 4
  onShieldGeneratorDestroyed(aliveReactors, totalReactors) {
    if (!this.active || this.destroyed) return;

    this.shieldRatio = totalReactors > 0 ? aliveReactors / totalReactors : 0;

    // Обратный энергетический импульс по Боссу при взрыве генератора
    this.applyDamage(115, 'generator_feedback', true);

    if (aliveReactors === 0 && !this.shieldBrokenAnnounced) {
      this._triggerShieldBreak('ВСЕ ГЕНЕРАТОРЫ УНИЧТОЖЕНЫ — ЩИТ СТРАЖА СНЯТ!');
    }
  }

  _triggerShieldBreak(toastMessage) {
    if (this.shieldBrokenAnnounced) return;
    this.shieldBrokenAnnounced = true;
    this.shieldRatio = 0;

    const pos = this.rootGroup ? this.rootGroup.position : new THREE.Vector3(0, 8, 0);
    this.audio.playShieldBreak();
    this.fx.spawn3DShockwaveRing(pos, 0x00f0ff, 0xff2a55, 13.5, 0.58);
    this.fx.spawnHotSparks(pos, 0x00f0ff, 0xffffff, 34, 8, 24);
    this.sceneManager.addShake(0.46);
    this.timeScale.triggerAuto(0.22, 1.22);
    this.onEventToast(toastMessage, 'cyan');
  }

  applyDamage(rawDamage, source = 'direct', bypassShield = false) {
    if (!this.active || this.destroyed || rawDamage <= 0) return;

    let finalDamage = rawDamage;
    const effectiveShield = this.shieldCollapsedByFall ? 0 : this.shieldRatio;

    if (!bypassShield && effectiveShield > 0.01 && source !== 'crush') {
      // Энергетический щит поглощает до 78% прямого урона, пока целы все 4 генератора
      const absorbFraction = 0.22 + 0.56 * effectiveShield;
      finalDamage = rawDamage * (1 - absorbFraction);
      this.shieldFlash = 1.0;
      this.audio.playShieldAbsorb();
      if (this.rootGroup) {
        this.fx.spawnSparks(this.rootGroup.position, 0x00f0ff, 14, 5, 14);
      }
    } else {
      this.hitFlash = 1.0;
      if (rawDamage >= 170) {
        // Критическое попадание по открытому Боссу включает Bullet-Time!
        this.timeScale.triggerAuto(0.23, 1.12);
        if (this.rootGroup) {
          this.fx.spawn3DShockwaveRing(this.rootGroup.position, 0xff3b5c, 0xffb020, 9.5, 0.45);
        }
      }
    }

    this.hp = Math.max(0, Math.round(this.hp - finalDamage));

    if (this.hp <= 0) {
      this._destroyBoss();
    }
  }

  _destroyBoss() {
    if (this.destroyed) return;
    this.destroyed = true;

    const pos = this.body
      ? new THREE.Vector3(this.body.position.x, this.body.position.y, this.body.position.z)
      : new THREE.Vector3(0, 6, 0);

    // Убираем телеграф и все летящие заряды Босса
    if (this.telegraphBeam) this.telegraphBeam.visible = false;
    if (this.telegraphReticle) this.telegraphReticle.visible = false;
    for (const bolt of this.bossBolts) {
      this.scene.remove(bolt.mesh);
    }
    this.bossBolts.length = 0;

    if (this.rootGroup) {
      this.scene.remove(this.rootGroup);
    }
    if (this.body) {
      this.physics.world.removeBody(this.body);
      this.body = null;
    }
    for (const line of this.tetherLines) {
      line.visible = false;
    }

    // Финальный взрыв Босса + 3D-ударная волна + Bullet-Time Slow-Mo
    this.audio.playReactorExplosion(3);
    this.fx.spawnBossDestructionFX(pos);
    this.sceneManager.addShake(0.92);
    this.timeScale.triggerAuto(0.2, 1.3);
    this.onEventToast('СТРАЖ-ТУРЕЛЬ УНИЧТОЖЕН!', 'cyan');

    // Разбрасываем остатки цитадели вокруг Босса
    this.physics.applyExplosionImpulse({
      center: new CANNON.Vec3(pos.x, pos.y, pos.z),
      radius: 13.0,
      maxImpulse: 220,
      maxDamage: 240,
      reactorChainRadius: 7.5,
      nextChainDepth: 1,
    });

    this.onBossDefeated();
  }

  _firePlasmaBolt() {
    const startPos = this.muzzleWorld.clone();
    const targetPos = this.trackedTarget.clone();
    targetPos.y = 1.05;

    const dir = targetPos.clone().sub(startPos);
    const dist = Math.max(1, dir.length());
    dir.normalize();

    const speed = 28.5;
    const velocity = dir.multiplyScalar(speed);

    // Составной светящийся 3D-плазмоид Босса
    const boltGroup = new THREE.Group();
    const inner = new THREE.Mesh(
      new THREE.IcosahedronGeometry(0.44, 1),
      new THREE.MeshBasicMaterial({ color: 0xffffff })
    );
    const shell = new THREE.Mesh(
      new THREE.SphereGeometry(0.66, 14, 12),
      new THREE.MeshBasicMaterial({
        color: 0xff2248,
        transparent: true,
        opacity: 0.65,
        blending: THREE.AdditiveBlending,
      })
    );
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.76, 0.07, 8, 20),
      new THREE.MeshBasicMaterial({ color: 0xff9e2c })
    );
    boltGroup.add(inner, shell, ring);
    boltGroup.position.copy(startPos);
    this.scene.add(boltGroup);

    this.recoilOffset = 0.36;
    this.audio.playBossFire();
    this.fx.spawnFlashLight(startPos, 0xff2448, 36, 20, 0.22);
    this.fx.spawnSparks(startPos, 0xff3b5c, 16, 6, 16);

    this.bossBolts.push({
      mesh: boltGroup,
      ring,
      pos: startPos,
      vel: velocity,
      targetPos,
      age: 0,
      maxAge: (dist / speed) + 1.2,
      trailTimer: 0,
    });
  }

  update(dt, elapsed, { playerTurretPos, playerProjectiles, activeVortices, duelEnded }) {
    if (!this.active || this.destroyed || !this.body || !this.rootGroup) return;

    // 1. Синхронизация с физическим телом Cannon-ES
    this.rootGroup.position.set(this.body.position.x, this.body.position.y, this.body.position.z);
    this.rootGroup.quaternion.set(
      this.body.quaternion.x,
      this.body.quaternion.y,
      this.body.quaternion.z,
      this.body.quaternion.w
    );

    // Проверка обрушения башни под Боссом (падение > 2.6 м срывает щит и наносит критический урон!)
    const dropDist = this.initialY - this.body.position.y;
    if (dropDist > 2.6 && !this.collapseBonusApplied && this.physics.damageArmed) {
      this.collapseBonusApplied = true;
      this.shieldCollapsedByFall = true;
      if (!this.shieldBrokenAnnounced) {
        this._triggerShieldBreak('ОПОРЫ РАЗРУШЕНЫ — ЩИТ БОССА ДЕСТАБИЛИЗИРОВАН!');
      }
      this.applyDamage(310, 'collapse_crit', true);
      if (this.destroyed) return;
      this.onEventToast('КРИТИЧЕСКИЙ УРОН БОССУ ОТ ПАДЕНИЯ ЦИТАДЕЛИ!', 'amber');
    }

    // Если Босс упал за край арены
    if (this.body.position.y < -3.5) {
      this._destroyBoss();
      return;
    }

    // 2. Анимация ядра, колец щита и энергетических лучей от живых реакторов
    const aliveGeneratorBlocks = this.physics.blocks.filter((b) => b.type === 'reactor' && !b.destroyed && !b.removed);
    const totalGens = Math.max(1, this.physics.totalReactors);
    this.shieldRatio = this.shieldCollapsedByFall ? 0 : aliveGeneratorBlocks.length / totalGens;

    const hasShield = this.shieldRatio > 0.01;
    this.shieldGroup.visible = hasShield;
    if (hasShield) {
      this.shieldRing1.rotation.y += dt * (1.8 + this.shieldRatio * 1.4);
      this.shieldRing1.rotation.x += dt * 0.9;
      this.shieldRing2.rotation.z -= dt * 2.2;
      this.shieldRing3.rotation.x -= dt * 1.7;
      this.shieldDome.rotation.y -= dt * 0.65;

      this.shieldFlash = Math.max(0, this.shieldFlash - dt * 3.5);
      this.shieldDomeMat.opacity = 0.12 + this.shieldRatio * 0.16 + this.shieldFlash * 0.42;
      this.shieldRingMat.opacity = 0.45 + this.shieldRatio * 0.5;
    }

    this.hitFlash = Math.max(0, this.hitFlash - dt * 4.0);
    const lowHpBoost = this.hp < 350 ? Math.sin(elapsed * 22) * 0.8 : 0;
    this.coreMat.emissiveIntensity = 2.2 + Math.sin(elapsed * 6) * 0.45 + this.hitFlash * 2.5 + lowHpBoost;
    this.coreMesh.rotation.y += dt * 2.1;
    this.coreMesh.rotation.x += dt * 1.3;

    // Обновляем энергетические лучи-связи от живых генераторов к Боссу
    const bossCenter = this.rootGroup.position;
    for (let i = 0; i < this.tetherLines.length; i++) {
      const line = this.tetherLines[i];
      if (i < aliveGeneratorBlocks.length && !this.shieldCollapsedByFall) {
        const genPos = aliveGeneratorBlocks[i].mesh.position;
        const attr = line.geometry.getAttribute('position');
        attr.setXYZ(0, genPos.x, genPos.y, genPos.z);
        attr.setXYZ(1, bossCenter.x, bossCenter.y, bossCenter.z);
        attr.needsUpdate = true;
        line.material.opacity = 0.45 + Math.sin(elapsed * 9 + i) * 0.25;
        line.visible = true;
      } else {
        line.visible = false;
      }
    }

    // 3. Наведение поворотной башни Босса на рельсотрон игрока (в локальном пространстве Босса)
    const invQuat = this.rootGroup.quaternion.clone().invert();
    const targetForAim = this.attackState === 'telegraph' ? this.trackedTarget : playerTurretPos;
    const localTarget = targetForAim.clone().sub(this.rootGroup.position).applyQuaternion(invQuat);
    localTarget.y -= 0.46;

    const desiredYaw = Math.atan2(localTarget.x, localTarget.z);
    const horiz = Math.max(0.5, Math.hypot(localTarget.x, localTarget.z));
    const desiredPitch = -Math.atan2(localTarget.y, horiz);

    this.turretHeadYaw.rotation.y = desiredYaw;
    this.turretHeadPitch.rotation.x = THREE.MathUtils.clamp(desiredPitch, -0.55, 0.72);

    if (this.recoilOffset > 0.001) {
      this.recoilOffset = Math.max(0, this.recoilOffset - dt * 2.2);
      this.barrelsRecoilGroup.position.z = -this.recoilOffset;
    } else {
      this.barrelsRecoilGroup.position.z = 0;
    }

    // Вычисляем мировую точку среза стволов Босса
    this.rootGroup.updateMatrixWorld(true);
    this.muzzleWorld.set(0, 0, 1.22).applyMatrix4(this.turretHeadPitch.matrixWorld);

    // 4. Цикл телеграфа и ответного огня Босса
    if (!duelEnded) {
      this.attackTimer -= dt;

      if (this.attackState === 'cooldown') {
        this.telegraphBeam.visible = false;
        this.telegraphReticle.visible = false;

        if (this.attackTimer <= 0) {
          this.attackState = 'telegraph';
          this.attackTimer = this.telegraphDuration;
          this.trackedTarget.copy(playerTurretPos);
          this.audio.playBossTelegraphCharge(this.telegraphDuration);
          this.onEventToast('ВНИМАНИЕ: СТРАЖ НАВОДИТ ОРУДИЕ! МАНЕВРИРУЙТЕ [A / D]', 'crimson');
        }
      } else if (this.attackState === 'telegraph') {
        const progress = 1 - this.attackTimer / this.telegraphDuration;

        // Первые 55% времени луч плавно ведёт игрока, последние 45% — фиксирует точку для честного уклонения
        if (progress < 0.55) {
          this.trackedTarget.lerp(playerTurretPos, Math.min(1, dt * 7.5));
        }

        const groundSpot = new THREE.Vector3(this.trackedTarget.x, 0.08, this.trackedTarget.z);
        const beamTarget = new THREE.Vector3(this.trackedTarget.x, 1.05, this.trackedTarget.z);
        const dist = this.muzzleWorld.distanceTo(beamTarget);

        this.telegraphBeam.visible = true;
        this.telegraphBeam.position.copy(this.muzzleWorld);
        this.telegraphBeam.lookAt(beamTarget);
        const pulseScale = progress > 0.58 ? (Math.sin(elapsed * 45) > 0 ? 1.55 : 0.65) : 0.75 + progress * 0.6;
        this.telegraphBeam.scale.set(pulseScale, pulseScale, dist);
        this.telegraphBeamMat.opacity = 0.45 + progress * 0.5;

        this.telegraphReticle.visible = true;
        this.telegraphReticle.position.copy(groundSpot);
        this.telegraphReticle.rotation.y += dt * 5.5;
        const rScale = 1.18 - progress * 0.25;
        this.telegraphReticle.scale.setScalar(rScale);

        if (this.attackTimer <= 0) {
          this.telegraphBeam.visible = false;
          this.telegraphReticle.visible = false;
          this._firePlasmaBolt();
          this.attackState = 'cooldown';
          this.attackTimer = this.cooldownDuration;
        }
      }
    } else {
      this.telegraphBeam.visible = false;
      this.telegraphReticle.visible = false;
    }

    // 5. Полёт плазменных зарядов Босса, перехват в воздухе и попадание по рельсотрону игрока
    for (let i = this.bossBolts.length - 1; i >= 0; i--) {
      const bolt = this.bossBolts[i];
      bolt.age += dt;
      bolt.pos.addScaledVector(bolt.vel, dt);
      bolt.mesh.position.copy(bolt.pos);
      bolt.ring.rotation.x += dt * 14;
      bolt.ring.rotation.y += dt * 18;

      bolt.trailTimer -= dt;
      if (bolt.trailTimer <= 0) {
        bolt.trailTimer = 0.022;
        this.fx.spawnTrailNode(bolt.pos, 0xff2a55, 0.28);
      }

      // A) Проверка перехвата встречным снарядом игрока или Грави-воронкой!
      let intercepted = false;
      for (const proj of playerProjectiles) {
        if (proj.removed) continue;
        const hitRad = proj.type === 'cluster_sub' ? 2.6 : 2.45;
        if (bolt.pos.distanceTo(proj.mesh.position) <= hitRad) {
          intercepted = true;
          break;
        }
      }
      if (!intercepted && activeVortices) {
        for (const v of activeVortices) {
          const d = Math.hypot(bolt.pos.x - v.center.x, bolt.pos.y - v.center.y, bolt.pos.z - v.center.z);
          if (d <= 5.2) {
            intercepted = true;
            break;
          }
        }
      }

      if (intercepted) {
        this.scene.remove(bolt.mesh);
        this.bossBolts.splice(i, 1);
        this.audio.playIntercept();
        this.fx.spawn3DShockwaveRing(bolt.pos, 0x00f0ff, 0xff2a55, 7.2, 0.4);
        this.fx.spawnHotSparks(bolt.pos, 0x00f0ff, 0xffae2b, 26, 7, 20);
        this.sceneManager.addShake(0.24);
        this.onEventToast('ВЫСТРЕЛ БОССА СБИТ В ВОЗДУХЕ!', 'cyan');
        continue;
      }

      // B) Проверка прилёта к рельсу игрока или удара об арену
      const distToPlayer = bolt.pos.distanceTo(playerTurretPos);
      if (distToPlayer <= 2.25 && !duelEnded) {
        this.scene.remove(bolt.mesh);
        this.bossBolts.splice(i, 1);
        this.audio.playPlayerHit();
        this.fx.spawn3DShockwaveRing(playerTurretPos, 0xff2448, 0xff9e2c, 6.8, 0.42);
        this.fx.spawnHotSparks(playerTurretPos, 0xff3b5c, 0xffcf5c, 28, 6, 18);
        this.sceneManager.addShake(0.56);
        this.onPlayerDamage(25);
        continue;
      }

      if (bolt.pos.y <= 0.22 || bolt.pos.z > 30.5 || bolt.age >= bolt.maxAge) {
        const impactPos = bolt.pos.clone();
        impactPos.y = Math.max(0.15, impactPos.y);
        this.scene.remove(bolt.mesh);
        this.bossBolts.splice(i, 1);
        this.audio.playClusterExplosion();
        this.fx.spawnShockwave(impactPos, 0xff2a55, 4.6, 0.3, true);
        this.fx.spawnSparks(impactPos, 0xff4d6d, 16, 5, 14);
        this.sceneManager.addShake(0.18);
        if (!duelEnded && distToPlayer < 8.5) {
          this.onEventToast('ПРОМАХ СТРАЖА — УСПЕШНЫЙ МАНЁВР!', 'cyan');
        }
      }
    }
  }
}
