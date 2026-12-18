import * as THREE from 'three';
import * as CANNON from 'cannon-es';

// Оптимизированный менеджер 3D-эффектов с InstancedMesh-батчингом частиц (2 Draw Call на сотни искр и клубов дыма!)

export class EffectsManager {
  constructor(scene, world, materialRegistry) {
    this.scene = scene;
    this.world = world;
    this.materials = materialRegistry;

    this.sparks = [];
    this.smokes = [];
    this.shockwaves = [];
    this.flashLights = [];
    this.physicalDebris = [];
    this.vortexVisuals = [];

    this.maxSparks = 540;
    this.maxSmokes = 200;
    this.maxPhysicalDebris = 96;

    // Геометрии ударных волн
    this.sparkGeo = new THREE.BoxGeometry(0.12, 0.12, 0.34);
    this.smokeGeo = new THREE.DodecahedronGeometry(0.46, 0);
    this.ringGeo = new THREE.RingGeometry(0.72, 1.0, 36);
    this.torusWaveGeo = new THREE.TorusGeometry(1.0, 0.052, 12, 56);
    this.sphereGeo = new THREE.SphereGeometry(1, 24, 18);

    // 1. Батч всех искр, раскалённых углей и шлейфов снарядов (1 Draw Call!)
    this.sparkBatchMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.sparkBatch = new THREE.InstancedMesh(this.sparkGeo, this.sparkBatchMat, this.maxSparks);
    this.sparkBatch.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.sparkBatch.frustumCulled = false;
    this.sparkBatch.count = 0;
    this._initBatchColors(this.sparkBatch, this.maxSparks);
    this.scene.add(this.sparkBatch);

    // 2. Батч всех объёмных клубов дыма (1 Draw Call!)
    this.smokeBatchMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.95,
      metalness: 0.05,
      transparent: true,
      opacity: 0.56,
      depthWrite: false,
    });
    this.smokeBatch = new THREE.InstancedMesh(this.smokeGeo, this.smokeBatchMat, this.maxSmokes);
    this.smokeBatch.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.smokeBatch.frustumCulled = false;
    this.smokeBatch.count = 0;
    this._initBatchColors(this.smokeBatch, this.maxSmokes);
    this.scene.add(this.smokeBatch);

    // Постоянный пул из 3 PointLight (intensity=0 в покое), чтобы NUM_POINT_LIGHTS в шейдерах Three.js НИКОГДА не менялся и не вызывал фриз перекомпиляции шейдеров при первом взрыве!
    this.lightPool = [];
    for (let i = 0; i < 3; i++) {
      const pl = new THREE.PointLight(0xff3355, 0, 30, 1.6);
      pl.position.set(0, -50, 0);
      this.scene.add(pl);
      this.lightPool.push({
        light: pl,
        active: false,
        maxIntensity: 0,
        age: 0,
        duration: 0.3,
      });
    }
    this._lightCursor = 0;

    // Предкомпилированный базовый ShaderMaterial для 3D-купола ударной волны (clone() переиспользует WebGL программу!)
    this.baseFresnelWaveMat = new THREE.ShaderMaterial({
      uniforms: {
        uColorA: { value: new THREE.Color(0xff2a55) },
        uColorB: { value: new THREE.Color(0x00f0ff) },
        uOpacity: { value: 0.92 },
        uProgress: { value: 0.0 },
      },
      vertexShader: /* glsl */ `
        uniform float uProgress;
        varying vec3 vNormalView;
        varying vec3 vViewDir;
        varying float vWave;
        void main() {
          float ripple = sin(position.y * 14.0 - uProgress * 22.0) * 0.035 * (1.0 - uProgress);
          vec3 displaced = position + normal * ripple;
          vec4 mvPos = modelViewMatrix * vec4(displaced, 1.0);
          vNormalView = normalize(normalMatrix * normal);
          vViewDir = normalize(-mvPos.xyz);
          vWave = ripple;
          gl_Position = projectionMatrix * mvPos;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uColorA;
        uniform vec3 uColorB;
        uniform float uOpacity;
        varying vec3 vNormalView;
        varying vec3 vViewDir;
        varying float vWave;
        void main() {
          float ndv = abs(dot(normalize(vNormalView), normalize(vViewDir)));
          float rim = pow(clamp(1.0 - ndv, 0.0, 1.0), 2.6);
          float band = smoothstep(0.62, 0.96, 1.0 - ndv);
          vec3 col = mix(uColorA, uColorB, clamp(band * 0.65 + vWave * 8.0, 0.0, 1.0));
          float alpha = (rim * 1.15 + band * 0.45) * uOpacity;
          gl_FragColor = vec4(col * 1.6, clamp(alpha, 0.0, 1.0));
        }
      `,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    // Временные объекты для матриц без аллокаций в цикле кадра
    this._tmpMat = new THREE.Matrix4();
    this._tmpPos = new THREE.Vector3();
    this._tmpQuat = new THREE.Quaternion();
    this._tmpScale = new THREE.Vector3();
    this._tmpColor = new THREE.Color();
    this._tmpLookMat = new THREE.Matrix4();
    this._upVec = new THREE.Vector3(0, 1, 0);
  }

  _initBatchColors(instMesh, capacity) {
    const c = new THREE.Color(0xffffff);
    for (let i = 0; i < capacity; i++) {
      instMesh.setColorAt(i, c);
    }
  }

  clearAll() {
    this.sparks.length = 0;
    this.smokes.length = 0;
    this.sparkBatch.count = 0;
    this.smokeBatch.count = 0;

    for (const s of this.shockwaves) {
      this.scene.remove(s.mesh);
      s.mesh.material.dispose();
    }
    this.shockwaves.length = 0;

    for (const slot of this.lightPool) {
      slot.active = false;
      slot.light.intensity = 0;
    }
    this.flashLights.length = 0;

    for (const d of this.physicalDebris) {
      this.scene.remove(d.mesh);
      this.world.removeBody(d.body);
      d.mesh.geometry.dispose();
      if (d.disposeMat) d.mesh.material.dispose();
    }
    this.physicalDebris.length = 0;

    for (const v of this.vortexVisuals) {
      this.scene.remove(v.group);
    }
    this.vortexVisuals.length = 0;
  }

  _pushSpark(item) {
    if (this.sparks.length >= this.maxSparks) {
      this.sparks.shift();
    }
    this.sparks.push(item);
  }

  _pushSmoke(item) {
    if (this.smokes.length >= this.maxSmokes) {
      this.smokes.shift();
    }
    this.smokes.push(item);
  }

  _trimPhysicalDebrisIfNeeded() {
    const limit = this.world.bodies.length > 260 ? 36 : this.maxPhysicalDebris;
    while (this.physicalDebris.length > limit) {
      const old = this.physicalDebris.shift();
      this.scene.remove(old.mesh);
      this.world.removeBody(old.body);
      old.mesh.geometry.dispose();
      if (old.disposeMat) old.mesh.material.dispose();
    }
  }

  spawnFlashLight(pos, color = 0xff3355, intensity = 38, distance = 26, duration = 0.34) {
    const slot = this.lightPool[this._lightCursor % this.lightPool.length];
    this._lightCursor++;
    slot.light.color.setHex(color);
    slot.light.intensity = intensity;
    slot.light.distance = distance;
    slot.light.position.set(pos.x, pos.y, pos.z);
    slot.maxIntensity = intensity;
    slot.age = 0;
    slot.duration = duration;
    slot.active = true;
  }

  spawnShockwave(pos, color = 0xff2a55, maxRadius = 11, duration = 0.42, withGroundRing = true) {
    if (this.shockwaves.length > 22) return;

    const shellMat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.65,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const shell = new THREE.Mesh(this.sphereGeo, shellMat);
    shell.position.set(pos.x, pos.y, pos.z);
    shell.scale.setScalar(0.3);
    this.scene.add(shell);
    this.shockwaves.push({
      mesh: shell,
      startScale: 0.3,
      endScale: maxRadius,
      startOpacity: 0.58,
      age: 0,
      duration,
    });

    if (withGroundRing) {
      const ringMat = new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0.85,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const ring = new THREE.Mesh(this.ringGeo, ringMat);
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(pos.x, Math.max(0.06, pos.y * 0.25), pos.z);
      ring.scale.setScalar(0.4);
      this.scene.add(ring);
      this.shockwaves.push({
        mesh: ring,
        startScale: 0.4,
        endScale: maxRadius * 1.25,
        startOpacity: 0.85,
        age: 0,
        duration: duration * 1.15,
      });
    }
  }

  spawnSparks(pos, color = 0x00f0ff, count = 18, speedMin = 5, speedMax = 18) {
    const actualCount = this.world.bodies.length > 260 ? Math.ceil(count * 0.55) : count;
    for (let i = 0; i < actualCount; i++) {
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      const speed = speedMin + Math.random() * (speedMax - speedMin);
      this._pushSpark({
        kind: 'spark',
        pos: new THREE.Vector3(pos.x, pos.y, pos.z),
        vel: new THREE.Vector3(
          Math.sin(phi) * Math.cos(theta) * speed,
          Math.abs(Math.cos(phi)) * speed * 0.85 + 2.2,
          Math.sin(phi) * Math.sin(theta) * speed
        ),
        colorHex: color,
        baseScale: 0.75 + Math.random() * 1.0,
        elongation: 1.0,
        gravity: -20,
        age: 0,
        duration: 0.42 + Math.random() * 0.45,
      });
    }
  }

  spawnHotSparks(pos, primaryColor = 0xfff0a8, secondaryColor = 0xff2e55, count = 36, speedMin = 9, speedMax = 28) {
    const actualCount = this.world.bodies.length > 260 ? Math.ceil(count * 0.55) : count;
    for (let i = 0; i < actualCount; i++) {
      const col = i % 3 === 0 ? primaryColor : secondaryColor;
      const theta = Math.random() * Math.PI * 2;
      const elev = (Math.random() - 0.32) * Math.PI * 0.78;
      const speed = speedMin + Math.random() * (speedMax - speedMin);
      this._pushSpark({
        kind: 'spark',
        pos: new THREE.Vector3(pos.x, pos.y, pos.z),
        vel: new THREE.Vector3(
          Math.cos(elev) * Math.cos(theta) * speed,
          Math.sin(elev) * speed + 3.5,
          Math.cos(elev) * Math.sin(theta) * speed
        ),
        colorHex: col,
        baseScale: 0.8 + Math.random() * 0.85,
        elongation: 1.85,
        gravity: -18,
        age: 0,
        duration: 0.52 + Math.random() * 0.5,
      });
    }
  }

  spawnSmoke(pos, count = 12, spread = 1.6, tint = 0x222c3d) {
    const actualCount = this.world.bodies.length > 260 ? Math.ceil(count * 0.5) : count;
    for (let i = 0; i < actualCount; i++) {
      const s = 0.6 + Math.random() * 0.9;
      this._pushSmoke({
        pos: new THREE.Vector3(
          pos.x + (Math.random() - 0.5) * spread,
          pos.y + (Math.random() - 0.3) * spread,
          pos.z + (Math.random() - 0.5) * spread
        ),
        vel: new THREE.Vector3(
          (Math.random() - 0.5) * 4.5,
          2.4 + Math.random() * 4.2,
          (Math.random() - 0.5) * 4.5
        ),
        rot: new THREE.Euler(Math.random() * 3, Math.random() * 3, Math.random() * 3),
        colorHex: tint,
        startScale: s,
        endScale: s * (2.3 + Math.random() * 1.1),
        age: 0,
        duration: 0.82 + Math.random() * 0.6,
      });
    }
  }

  spawnTrailNode(pos, color = 0x00f0ff, size = 0.22) {
    this._pushSpark({
      kind: 'trail',
      pos: new THREE.Vector3(pos.x, pos.y, pos.z),
      vel: new THREE.Vector3(
        (Math.random() - 0.5) * 0.6,
        (Math.random() - 0.5) * 0.6,
        (Math.random() - 0.5) * 0.6
      ),
      colorHex: color,
      baseScale: size * 2.2,
      elongation: 0.8,
      age: 0,
      duration: 0.26,
    });
  }

  spawn3DShockwaveRing(pos, primaryColor = 0xff2a55, accentColor = 0x00f0ff, maxRadius = 14.5, duration = 0.62) {
    if (this.shockwaves.length > 15) return;
    const p = new THREE.Vector3(pos.x, pos.y, pos.z);

    const fresnelMat = this.baseFresnelWaveMat.clone();
    fresnelMat.uniforms.uColorA.value.setHex(primaryColor);
    fresnelMat.uniforms.uColorB.value.setHex(accentColor);
    fresnelMat.uniforms.uOpacity.value = 0.92;
    fresnelMat.uniforms.uProgress.value = 0.0;

    const dome = new THREE.Mesh(this.sphereGeo, fresnelMat);
    dome.position.copy(p);
    dome.scale.setScalar(0.45);
    this.scene.add(dome);
    this.shockwaves.push({
      mesh: dome,
      isShaderWave: true,
      startScale: 0.45,
      endScale: maxRadius * 0.92,
      startOpacity: 0.92,
      age: 0,
      duration,
    });

    const torusMat = new THREE.MeshBasicMaterial({
      color: primaryColor,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const torusMain = new THREE.Mesh(this.torusWaveGeo, torusMat);
    torusMain.rotation.x = Math.PI / 2;
    torusMain.position.copy(p);
    torusMain.scale.setScalar(0.4);
    this.scene.add(torusMain);
    this.shockwaves.push({
      mesh: torusMain,
      startScale: 0.4,
      endScale: maxRadius,
      startOpacity: 0.95,
      age: 0,
      duration: duration * 1.05,
    });

    const subTorusMat = new THREE.MeshBasicMaterial({
      color: accentColor,
      transparent: true,
      opacity: 0.78,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const torusTilt = new THREE.Mesh(this.torusWaveGeo, subTorusMat);
    torusTilt.rotation.set(Math.PI * 0.36, Math.random() * Math.PI, Math.PI * 0.14);
    torusTilt.position.copy(p);
    torusTilt.scale.setScalar(0.35);
    this.scene.add(torusTilt);
    this.shockwaves.push({
      mesh: torusTilt,
      startScale: 0.35,
      endScale: maxRadius * 0.82,
      startOpacity: 0.78,
      age: 0,
      duration: duration * 0.88,
    });
  }

  // Физические 3D-осколки неонового стекла (с умным лимитом при 500+ активных телах)
  spawnPhysicalGlassShards(block, impactPoint, burstImpulse = 9) {
    const { sx, sy, sz } = block;
    const pos = block.body.position;
    const quat = block.body.quaternion;
    const baseVel = block.body.velocity;
    const glassColor =
      block.mesh && block.mesh.userData && block.mesh.userData.glassColor
        ? block.mesh.userData.glassColor
        : block.variant === 'magenta'
          ? 0xff38d4
          : 0x00f0ff;

    const qThree = new THREE.Quaternion(quat.x, quat.y, quat.z, quat.w);
    const centerThree = new THREE.Vector3(pos.x, pos.y, pos.z);

    // В режиме стресс-теста на 500 блоков уже есть 500 честных rigid-body — избегаем создания лишних отдельных Mesh осколков, используя батчированные 3D-искры
    const heavyLoad = this.world.bodies.length > 180;
    if (heavyLoad) {
      this.spawnHotSparks(centerThree, glassColor, 0xffffff, 14, 5, 17);
      return;
    }

    const nx = heavyLoad ? 1 : sx >= sz ? 3 : 1;
    const ny = heavyLoad ? 2 : 3;
    const nz = heavyLoad ? 1 : sx >= sz ? 1 : 3;

    const cellX = sx / nx;
    const cellY = sy / ny;
    const cellZ = sz / nz;

    const shardMat = new THREE.MeshPhysicalMaterial({
      color: glassColor,
      emissive: glassColor,
      emissiveIntensity: 0.85,
      roughness: 0.12,
      transparent: true,
      opacity: 0.78,
    });

    const origin = impactPoint
      ? new THREE.Vector3(impactPoint.x, impactPoint.y, impactPoint.z)
      : centerThree;

    for (let ix = 0; ix < nx; ix++) {
      for (let iy = 0; iy < ny; iy++) {
        for (let iz = 0; iz < nz; iz++) {
          const w = Math.max(0.14, cellX * (0.68 + Math.random() * 0.26));
          const h = Math.max(0.14, cellY * (0.68 + Math.random() * 0.26));
          const d = Math.max(0.12, cellZ * (0.72 + Math.random() * 0.25));

          const localOffset = new THREE.Vector3(
            (ix - (nx - 1) / 2) * cellX,
            (iy - (ny - 1) / 2) * cellY,
            (iz - (nz - 1) / 2) * cellZ
          ).applyQuaternion(qThree);
          const worldPos = centerThree.clone().add(localOffset);

          const geo = new THREE.BoxGeometry(w, h, d);
          const mesh = new THREE.Mesh(geo, shardMat.clone());
          mesh.position.copy(worldPos);
          mesh.quaternion.copy(qThree);
          this.scene.add(mesh);

          const body = new CANNON.Body({
            mass: 0.35,
            material: this.materials.phys.shard,
            linearDamping: 0.06,
            angularDamping: 0.1,
          });
          body.addShape(new CANNON.Box(new CANNON.Vec3(w / 2, h / 2, d / 2)));
          body.position.set(worldPos.x, Math.max(h / 2 + 0.02, worldPos.y), worldPos.z);
          body.quaternion.set(quat.x, quat.y, quat.z, quat.w);

          const pushDir = worldPos.clone().sub(origin);
          if (pushDir.lengthSq() < 0.001) {
            pushDir.set(Math.random() - 0.5, 0.4, Math.random() - 0.5);
          }
          pushDir.normalize();

          const speed = burstImpulse * (0.55 + Math.random() * 0.75);
          body.velocity.set(
            baseVel.x + pushDir.x * speed + (Math.random() - 0.5) * 4,
            baseVel.y + pushDir.y * speed + 1.8 + Math.random() * 3,
            baseVel.z + pushDir.z * speed + (Math.random() - 0.5) * 4
          );
          body.angularVelocity.set(
            (Math.random() - 0.5) * 18,
            (Math.random() - 0.5) * 18,
            (Math.random() - 0.5) * 18
          );

          this.world.addBody(body);
          this.physicalDebris.push({
            mesh,
            body,
            age: 0,
            duration: heavyLoad ? 3.2 : 5.5 + Math.random() * 1.5,
            disposeMat: true,
          });
        }
      }
    }

    this.spawnSparks(centerThree, glassColor, 14, 4, 14);
    this._trimPhysicalDebrisIfNeeded();
  }

  spawnPhysicalRubble(block, pieces = 3, burstSpeed = 7) {
    const pos = block.body.position;
    const center = new THREE.Vector3(pos.x, pos.y, pos.z);

    if (this.world.bodies.length > 180) {
      this.spawnSmoke(center, 5, 1.0, 0x384357);
      this.spawnSparks(center, block.type === 'metal' ? 0xffb84d : 0x99d6ff, 9, 4, 12);
      return;
    }

    const { sx, sy, sz, type } = block;
    const quat = block.body.quaternion;
    const baseVel = block.body.velocity;
    const qThree = new THREE.Quaternion(quat.x, quat.y, quat.z, quat.w);

    let axis = 'y';
    if (sx >= sy && sx >= sz) axis = 'x';
    else if (sz >= sx && sz >= sy) axis = 'z';

    const count = this.world.bodies.length > 240 ? 2 : pieces;
    for (let i = 0; i < count; i++) {
      const cw = axis === 'x' ? (sx / count) * 0.86 : sx * 0.84;
      const ch = axis === 'y' ? (sy / count) * 0.86 : sy * 0.84;
      const cd = axis === 'z' ? (sz / count) * 0.86 : sz * 0.84;

      const offsetScalar = (i - (count - 1) / 2) * ((axis === 'x' ? sx : axis === 'y' ? sy : sz) / count);
      const localOffset = new THREE.Vector3(
        axis === 'x' ? offsetScalar : 0,
        axis === 'y' ? offsetScalar : 0,
        axis === 'z' ? offsetScalar : 0
      ).applyQuaternion(qThree);

      const worldPos = center.clone().add(localOffset);
      const geo = new THREE.BoxGeometry(cw, ch, cd);
      const mat =
        type === 'metal'
          ? this.materials.visual.metal.clone()
          : this.materials.visual.concreteDark.clone();
      mat.transparent = true;

      const mesh = new THREE.Mesh(geo, mat);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.position.copy(worldPos);
      mesh.quaternion.copy(qThree);
      this.scene.add(mesh);

      const body = new CANNON.Body({
        mass: type === 'metal' ? 2.4 : 3.2,
        material: this.materials.phys.shard,
        linearDamping: 0.08,
        angularDamping: 0.12,
      });
      body.addShape(new CANNON.Box(new CANNON.Vec3(cw / 2, ch / 2, cd / 2)));
      body.position.set(worldPos.x, Math.max(ch / 2 + 0.02, worldPos.y), worldPos.z);
      body.quaternion.set(quat.x, quat.y, quat.z, quat.w);

      body.velocity.set(
        baseVel.x + (Math.random() - 0.5) * burstSpeed * 1.4,
        baseVel.y + 1.5 + Math.random() * burstSpeed * 0.9,
        baseVel.z + (Math.random() - 0.5) * burstSpeed * 1.4
      );
      body.angularVelocity.set(
        (Math.random() - 0.5) * 9,
        (Math.random() - 0.5) * 9,
        (Math.random() - 0.5) * 9
      );

      this.world.addBody(body);
      this.physicalDebris.push({
        mesh,
        body,
        age: 0,
        duration: 5.5 + Math.random() * 1.5,
        disposeMat: true,
      });
    }

    this.spawnSmoke(center, 6, 1.1, 0x384357);
    this.spawnSparks(center, type === 'metal' ? 0xffb84d : 0x99d6ff, 9, 4, 11);
    this._trimPhysicalDebrisIfNeeded();
  }

  spawnReactorDetonationFX(pos) {
    const p = new THREE.Vector3(pos.x, pos.y, pos.z);
    this.spawnFlashLight(p, 0xff2244, 72, 36, 0.52);
    this.spawn3DShockwaveRing(p, 0xff2452, 0xffae2b, 14.2, 0.58);
    this.spawnShockwave(p, 0xff2652, 12.0, 0.46, true);
    this.spawnHotSparks(p, 0xfff2b0, 0xff2e55, 38, 10, 30);
    this.spawnSmoke(p, 14, 2.2, 0x1c2130);
  }

  spawnBossDestructionFX(pos) {
    const p = new THREE.Vector3(pos.x, pos.y, pos.z);
    this.spawnFlashLight(p, 0xff2a55, 110, 48, 0.78);
    this.spawn3DShockwaveRing(p, 0xff1e4d, 0x00f0ff, 19.5, 0.78);
    this.spawn3DShockwaveRing(p, 0xffb020, 0xd466ff, 13.5, 0.56);
    this.spawnHotSparks(p, 0xffffff, 0xff2a55, 60, 12, 34);
    this.spawnHotSparks(p, 0x00f0ff, 0xffb020, 32, 8, 26);
    this.spawnSmoke(p, 22, 3.0, 0x181e2c);
  }

  spawnClusterBlastFX(pos) {
    const p = new THREE.Vector3(pos.x, pos.y, pos.z);
    this.spawnFlashLight(p, 0xffa620, 32, 20, 0.3);
    this.spawnShockwave(p, 0xffaa22, 6.8, 0.34, true);
    this.spawnSparks(p, 0xffc44d, 18, 6, 18);
    this.spawnSmoke(p, 8, 1.3, 0x262836);
  }

  createGravVortexVisual(pos, duration = 1.2, pullRadius = 11.5) {
    const group = new THREE.Group();
    group.position.set(pos.x, pos.y, pos.z);

    const core = new THREE.Mesh(
      new THREE.SphereGeometry(0.95, 24, 18),
      new THREE.MeshBasicMaterial({ color: 0x030008 })
    );
    group.add(core);

    const haloMat = new THREE.MeshBasicMaterial({
      color: 0xb84dff,
      transparent: true,
      opacity: 0.55,
      blending: THREE.AdditiveBlending,
      side: THREE.BackSide,
    });
    const halo = new THREE.Mesh(new THREE.SphereGeometry(1.42, 24, 18), haloMat);
    group.add(halo);

    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xd978ff,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
    });
    const ring1 = new THREE.Mesh(new THREE.TorusGeometry(2.3, 0.08, 10, 42), ringMat);
    const ring2 = new THREE.Mesh(new THREE.TorusGeometry(3.4, 0.06, 10, 48), ringMat);
    ring2.rotation.x = Math.PI * 0.35;
    group.add(ring1, ring2);

    const fieldMat = new THREE.MeshBasicMaterial({
      color: 0x7b1fa2,
      transparent: true,
      opacity: 0.13,
      wireframe: true,
    });
    const field = new THREE.Mesh(new THREE.IcosahedronGeometry(pullRadius * 0.72, 1), fieldMat);
    group.add(field);

    const light = new THREE.PointLight(0xb84dff, 26, 24, 1.5);
    group.add(light);

    this.scene.add(group);
    const vObj = {
      group,
      core,
      halo,
      ring1,
      ring2,
      field,
      light,
      age: 0,
      duration,
      pullRadius,
      nextInwardParticle: 0,
    };
    this.vortexVisuals.push(vObj);
    return vObj;
  }

  spawnGravDetonationFX(pos) {
    const p = new THREE.Vector3(pos.x, pos.y, pos.z);
    this.spawnFlashLight(p, 0xd066ff, 58, 32, 0.42);
    this.spawn3DShockwaveRing(p, 0xc44dff, 0x00f0ff, 14.0, 0.52);
    this.spawnHotSparks(p, 0xd98aff, 0x00f0ff, 34, 8, 24);
  }

  update(dt) {
    // 1. Обновление всех искр, углей и шлейфов в единый InstancedMesh
    let sparkIdx = 0;
    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const p = this.sparks[i];
      p.age += dt;
      const t = p.age / p.duration;
      if (t >= 1) {
        this.sparks.splice(i, 1);
        continue;
      }

      if (p.kind === 'spark') {
        p.vel.y += p.gravity * dt;
        p.pos.addScaledVector(p.vel, dt);
        if (p.pos.y < 0.07) {
          p.pos.y = 0.07;
          p.vel.y = Math.abs(p.vel.y) * 0.42;
          p.vel.x *= 0.75;
          p.vel.z *= 0.75;
        }
        const target = this._tmpPos.copy(p.pos).add(p.vel);
        this._tmpLookMat.lookAt(target, p.pos, this._upVec);
        this._tmpQuat.setFromRotationMatrix(this._tmpLookMat);
        const fade = Math.max(0.05, 1 - t * t);
        const s = p.baseScale * fade;
        this._tmpScale.set(s, s, s * p.elongation);
      } else if (p.kind === 'trail') {
        p.pos.addScaledVector(p.vel, dt);
        this._tmpQuat.identity();
        const sc = p.baseScale * (1 - t * 0.88);
        this._tmpScale.set(sc, sc, sc);
      } else {
        // Втягивание в грави-воронку
        p.pos.lerpVectors(p.startPos, p.targetPos, t * t);
        this._tmpLookMat.lookAt(p.targetPos, p.pos, this._upVec);
        this._tmpQuat.setFromRotationMatrix(this._tmpLookMat);
        const sc = (1 - t * 0.6) * 1.05;
        this._tmpScale.set(sc, sc, sc * 1.4);
      }

      this._tmpMat.compose(p.pos, this._tmpQuat, this._tmpScale);
      this.sparkBatch.setMatrixAt(sparkIdx, this._tmpMat);
      this._tmpColor.setHex(p.colorHex).multiplyScalar(1 - t * 0.65);
      this.sparkBatch.setColorAt(sparkIdx, this._tmpColor);
      sparkIdx++;
    }
    this.sparkBatch.count = sparkIdx;
    if (sparkIdx > 0) {
      this.sparkBatch.instanceMatrix.needsUpdate = true;
      if (this.sparkBatch.instanceColor) this.sparkBatch.instanceColor.needsUpdate = true;
    }

    // 2. Обновление всех клубов дыма в единый InstancedMesh
    let smokeIdx = 0;
    for (let i = this.smokes.length - 1; i >= 0; i--) {
      const sm = this.smokes[i];
      sm.age += dt;
      const t = sm.age / sm.duration;
      if (t >= 1) {
        this.smokes.splice(i, 1);
        continue;
      }
      sm.vel.multiplyScalar(1 - dt * 1.4);
      sm.pos.addScaledVector(sm.vel, dt);
      sm.rot.x += dt * 0.8;
      sm.rot.y += dt * 0.6;
      this._tmpQuat.setFromEuler(sm.rot);
      const sc = THREE.MathUtils.lerp(sm.startScale, sm.endScale, t) * (1 - t * 0.45);
      this._tmpScale.set(sc, sc, sc);
      this._tmpMat.compose(sm.pos, this._tmpQuat, this._tmpScale);
      this.smokeBatch.setMatrixAt(smokeIdx, this._tmpMat);
      this._tmpColor.setHex(sm.colorHex);
      this.smokeBatch.setColorAt(smokeIdx, this._tmpColor);
      smokeIdx++;
    }
    this.smokeBatch.count = smokeIdx;
    if (smokeIdx > 0) {
      this.smokeBatch.instanceMatrix.needsUpdate = true;
      if (this.smokeBatch.instanceColor) this.smokeBatch.instanceColor.needsUpdate = true;
    }

    // 3. Ударные волны
    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const s = this.shockwaves[i];
      s.age += dt;
      const t = s.age / s.duration;
      if (t >= 1) {
        this.scene.remove(s.mesh);
        s.mesh.material.dispose();
        this.shockwaves.splice(i, 1);
        continue;
      }
      const ease = 1 - Math.pow(1 - t, 3);
      s.mesh.scale.setScalar(THREE.MathUtils.lerp(s.startScale, s.endScale, ease));
      if (s.isShaderWave && s.mesh.material.uniforms) {
        s.mesh.material.uniforms.uOpacity.value = s.startOpacity * (1 - ease);
        s.mesh.material.uniforms.uProgress.value = t;
      } else {
        s.mesh.material.opacity = s.startOpacity * (1 - ease);
      }
    }

    // 4. Вспышки света из постоянного пула (без перекомпиляции шейдеров!)
    for (let i = 0; i < this.lightPool.length; i++) {
      const slot = this.lightPool[i];
      if (!slot.active) continue;
      slot.age += dt;
      const t = slot.age / slot.duration;
      if (t >= 1) {
        slot.active = false;
        slot.light.intensity = 0;
      } else {
        slot.light.intensity = slot.maxIntensity * Math.pow(1 - t, 2);
      }
    }

    // 5. Гравитационные воронки
    for (let i = this.vortexVisuals.length - 1; i >= 0; i--) {
      const v = this.vortexVisuals[i];
      v.age += dt;
      const t = Math.min(1, v.age / v.duration);
      if (v.age >= v.duration) {
        this.scene.remove(v.group);
        this.vortexVisuals.splice(i, 1);
        continue;
      }

      const spin = 5 + t * 18;
      v.ring1.rotation.z += dt * spin;
      v.ring1.rotation.x += dt * spin * 0.6;
      v.ring2.rotation.y -= dt * spin * 1.2;
      v.field.rotation.y += dt * 2.5;

      const compress = t > 0.84 ? 1 - ((t - 0.84) / 0.16) * 0.65 : 1 + Math.sin(v.age * 16) * 0.08;
      v.core.scale.setScalar(compress);
      v.halo.scale.setScalar(compress * 1.15);
      v.field.scale.setScalar(1 - t * 0.45);
      v.light.intensity = 22 + t * 28;

      v.nextInwardParticle -= dt;
      if (v.nextInwardParticle <= 0) {
        v.nextInwardParticle = 0.035;
        for (let k = 0; k < 2; k++) {
          const ang = Math.random() * Math.PI * 2;
          const elev = (Math.random() - 0.5) * Math.PI * 0.8;
          const rad = 4.5 + Math.random() * 5.0;
          const startPos = v.group.position.clone().add(
            new THREE.Vector3(
              Math.cos(ang) * Math.cos(elev) * rad,
              Math.sin(elev) * rad,
              Math.sin(ang) * Math.cos(elev) * rad
            )
          );
          this._pushSpark({
            kind: 'inward',
            pos: startPos.clone(),
            startPos,
            targetPos: v.group.position.clone(),
            colorHex: k === 0 ? 0xd580ff : 0x00f0ff,
            age: 0,
            duration: 0.28,
          });
        }
      }
    }

    // 6. Синхронизация физических осколков стекла и обломков
    for (let i = this.physicalDebris.length - 1; i >= 0; i--) {
      const d = this.physicalDebris[i];
      d.age += dt;
      if (d.age >= d.duration || d.body.position.y < -15) {
        this.scene.remove(d.mesh);
        this.world.removeBody(d.body);
        d.mesh.geometry.dispose();
        if (d.disposeMat) d.mesh.material.dispose();
        this.physicalDebris.splice(i, 1);
        continue;
      }
      if (Math.abs(d.body.position.x) < 25 && Math.abs(d.body.position.z - 3) < 31 && d.body.position.y < 0.08) {
        d.body.position.y = 0.08;
        if (d.body.velocity.y < 0) d.body.velocity.y = 0;
      }
      d.mesh.position.copy(d.body.position);
      d.mesh.quaternion.copy(d.body.quaternion);

      if (d.age > d.duration - 1.1) {
        const fade = Math.max(0, (d.duration - d.age) / 1.1);
        d.mesh.material.opacity = fade * 0.78;
      }
    }
  }
}
