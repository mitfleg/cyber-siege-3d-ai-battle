import * as THREE from 'three';
import * as CANNON from 'cannon-es';

// Параметры 4 физических материалов крепости
export const MATERIAL_SPECS = {
  concrete: {
    id: 'concrete',
    nameRu: 'Армированный бетон',
    density: 3.4,
    friction: 0.84,
    restitution: 0.02,
    hp: 155,
    impactThreshold: 4.5,
    scoreWeight: 3.0,
  },
  metal: {
    id: 'metal',
    nameRu: 'Металлическая балка',
    density: 2.35,
    friction: 0.72,
    restitution: 0.08,
    hp: 265,
    impactThreshold: 6.2,
    scoreWeight: 2.6,
  },
  glass: {
    id: 'glass',
    nameRu: 'Неоновое стекло',
    density: 0.85,
    friction: 0.38,
    restitution: 0.24,
    hp: 18,
    impactThreshold: 1.95,
    scoreWeight: 1.4,
  },
  reactor: {
    id: 'reactor',
    nameRu: 'Ядро-реактор',
    density: 2.1,
    friction: 0.76,
    restitution: 0.06,
    hp: 68,
    impactThreshold: 2.85,
    scoreWeight: 6.0,
  },
};

function makeConcreteTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#485468';
  ctx.fillRect(0, 0, 256, 256);

  // Зернистая фактура армированного бетона
  for (let i = 0; i < 3600; i++) {
    const x = Math.random() * 256;
    const y = Math.random() * 256;
    const v = 55 + Math.floor(Math.random() * 55);
    ctx.fillStyle = `rgba(${v}, ${v + 10}, ${v + 24}, 0.32)`;
    ctx.fillRect(x, y, 2, 2);
  }

  // Технологические швы и фаски плит
  ctx.strokeStyle = 'rgba(20, 27, 40, 0.75)';
  ctx.lineWidth = 4;
  ctx.strokeRect(4, 4, 248, 248);

  ctx.strokeStyle = 'rgba(138, 164, 198, 0.25)';
  ctx.lineWidth = 2;
  ctx.strokeRect(10, 10, 236, 236);

  // Внутренние ребра жёсткости
  ctx.strokeStyle = 'rgba(24, 32, 48, 0.45)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, 128);
  ctx.lineTo(256, 128);
  ctx.moveTo(128, 0);
  ctx.lineTo(128, 256);
  ctx.stroke();

  // Заклёпки по углам
  const rivets = [
    [22, 22], [234, 22], [22, 234], [234, 234],
    [114, 22], [142, 22], [114, 234], [142, 234],
  ];
  ctx.fillStyle = 'rgba(165, 190, 220, 0.42)';
  for (const [rx, ry] of rivets) {
    ctx.beginPath();
    ctx.arc(rx, ry, 3.2, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function makeMetalTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');

  // Металлическая основа балки
  const grad = ctx.createLinearGradient(0, 0, 0, 128);
  grad.addColorStop(0, '#3a4659');
  grad.addColorStop(0.5, '#596982');
  grad.addColorStop(1, '#2d3748');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 128);

  // Диагональные фермы жесткости
  ctx.strokeStyle = 'rgba(18, 24, 36, 0.68)';
  ctx.lineWidth = 6;
  ctx.beginPath();
  for (let x = -64; x < 320; x += 64) {
    ctx.moveTo(x, 12);
    ctx.lineTo(x + 64, 116);
    ctx.moveTo(x + 64, 12);
    ctx.lineTo(x, 116);
  }
  ctx.stroke();

  // Предупреждающие янтарные полосы по краям
  ctx.fillStyle = '#e89624';
  ctx.fillRect(0, 0, 256, 13);
  ctx.fillRect(0, 115, 256, 13);

  ctx.fillStyle = '#1b2230';
  for (let x = -32; x < 288; x += 28) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + 14, 0);
    ctx.lineTo(x + 6, 13);
    ctx.lineTo(x - 8, 13);
    ctx.closePath();
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(x, 115);
    ctx.lineTo(x + 14, 115);
    ctx.lineTo(x + 6, 128);
    ctx.lineTo(x - 8, 128);
    ctx.closePath();
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function makeArenaGridTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#070d1a';
  ctx.fillRect(0, 0, 512, 512);

  // Мелкая тактическая сетка
  ctx.strokeStyle = 'rgba(0, 224, 255, 0.08)';
  ctx.lineWidth = 1;
  const step = 32;
  ctx.beginPath();
  for (let i = 0; i <= 512; i += step) {
    ctx.moveTo(i, 0);
    ctx.lineTo(i, 512);
    ctx.moveTo(0, i);
    ctx.lineTo(512, i);
  }
  ctx.stroke();

  // Крупные секционные линии
  ctx.strokeStyle = 'rgba(0, 240, 255, 0.24)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  for (let i = 0; i <= 512; i += 128) {
    ctx.moveTo(i, 0);
    ctx.lineTo(i, 512);
    ctx.moveTo(0, i);
    ctx.lineTo(512, i);
  }
  ctx.stroke();

  // Угловые крестики-маркеры
  ctx.strokeStyle = 'rgba(0, 240, 255, 0.45)';
  ctx.lineWidth = 2;
  for (let x = 128; x < 512; x += 128) {
    for (let y = 128; y < 512; y += 128) {
      ctx.beginPath();
      ctx.moveTo(x - 8, y);
      ctx.lineTo(x + 8, y);
      ctx.moveTo(x, y - 8);
      ctx.lineTo(x, y + 8);
      ctx.stroke();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(14, 14);
  tex.anisotropy = 8;
  return tex;
}

export class MaterialRegistry {
  constructor() {
    // Физические материалы Cannon-ES
    this.phys = {
      ground: new CANNON.Material('ground'),
      concrete: new CANNON.Material('concrete'),
      metal: new CANNON.Material('metal'),
      glass: new CANNON.Material('glass'),
      reactor: new CANNON.Material('reactor'),
      projectile: new CANNON.Material('projectile'),
      shard: new CANNON.Material('shard'),
    };

    // Визуальные текстуры и материалы Three.js
    this.concreteTex = makeConcreteTexture();
    this.metalTex = makeMetalTexture();
    this.arenaGridTex = makeArenaGridTexture();

    this.visual = {
      concrete: new THREE.MeshStandardMaterial({
        map: this.concreteTex,
        color: 0xa6b6cc,
        roughness: 0.82,
        metalness: 0.16,
      }),
      concreteDark: new THREE.MeshStandardMaterial({
        map: this.concreteTex,
        color: 0x7c8ca3,
        roughness: 0.86,
        metalness: 0.2,
      }),
      metal: new THREE.MeshStandardMaterial({
        map: this.metalTex,
        color: 0xd9e4f5,
        roughness: 0.34,
        metalness: 0.78,
      }),
      glassCyan: new THREE.MeshPhysicalMaterial({
        color: 0x16f4ff,
        emissive: 0x00c8ff,
        emissiveIntensity: 0.55,
        roughness: 0.1,
        metalness: 0.08,
        transparent: true,
        opacity: 0.52,
        side: THREE.DoubleSide,
      }),
      glassMagenta: new THREE.MeshPhysicalMaterial({
        color: 0xff42d6,
        emissive: 0xe600a8,
        emissiveIntensity: 0.55,
        roughness: 0.1,
        metalness: 0.08,
        transparent: true,
        opacity: 0.52,
        side: THREE.DoubleSide,
      }),
      glassEdgeCyan: new THREE.LineBasicMaterial({
        color: 0x6ffbff,
        transparent: true,
        opacity: 0.9,
      }),
      glassEdgeMagenta: new THREE.LineBasicMaterial({
        color: 0xff85e8,
        transparent: true,
        opacity: 0.9,
      }),
      concreteEdge: new THREE.LineBasicMaterial({
        color: 0x263449,
        transparent: true,
        opacity: 0.55,
      }),
      reactorFrame: new THREE.MeshStandardMaterial({
        color: 0x1e2433,
        roughness: 0.36,
        metalness: 0.84,
      }),
      reactorCore: new THREE.MeshStandardMaterial({
        color: 0xff3b5c,
        emissive: 0xff1644,
        emissiveIntensity: 2.1,
        roughness: 0.18,
        metalness: 0.1,
      }),
      reactorRing: new THREE.MeshBasicMaterial({
        color: 0xff708c,
      }),
    };
  }

  registerContacts(world) {
    const p = this.phys;
    const pairs = [
      // Сцепление с ареной: высокий коэффициент трения и минимальный отскок для полной устойчивости
      [p.ground, p.concrete, 0.88, 0.01],
      [p.ground, p.metal, 0.78, 0.04],
      [p.ground, p.glass, 0.5, 0.16],
      [p.ground, p.reactor, 0.82, 0.03],
      [p.ground, p.shard, 0.45, 0.28],
      [p.ground, p.projectile, 0.55, 0.22],

      // Межблочные контакты крепости — нулевой отскок для монолитного покоя до выстрела
      [p.concrete, p.concrete, 0.86, 0.0],
      [p.concrete, p.metal, 0.8, 0.01],
      [p.concrete, p.glass, 0.55, 0.02],
      [p.concrete, p.reactor, 0.8, 0.01],

      [p.metal, p.metal, 0.74, 0.02],
      [p.metal, p.glass, 0.5, 0.03],
      [p.metal, p.reactor, 0.76, 0.02],

      [p.glass, p.glass, 0.42, 0.04],
      [p.glass, p.reactor, 0.52, 0.02],
      [p.reactor, p.reactor, 0.78, 0.02],

      // Снаряды передают мощный импульс
      [p.projectile, p.concrete, 0.4, 0.18],
      [p.projectile, p.metal, 0.38, 0.24],
      [p.projectile, p.glass, 0.2, 0.05],
      [p.projectile, p.reactor, 0.4, 0.15],
    ];

    for (const [m1, m2, friction, restitution] of pairs) {
      world.addContactMaterial(
        new CANNON.ContactMaterial(m1, m2, {
          friction,
          restitution,
          contactEquationStiffness: 1e8,
          contactEquationRelaxation: 3,
        })
      );
    }
  }

  // Создание выразительного 3D-объекта блока по его материалу и размерам
  createBlockMesh(type, sx, sy, sz, variant = 'default') {
    if (type === 'reactor') {
      const group = new THREE.Group();

      // Бронированный внешний каркас реактора
      const cageGeo = new THREE.BoxGeometry(sx, sy, sz);
      const cageMesh = new THREE.Mesh(cageGeo, this.visual.reactorFrame);
      cageMesh.castShadow = true;
      cageMesh.receiveShadow = true;
      group.add(cageMesh);

      // Светящееся плазменное ядро внутри (выступает через окна каркаса)
      const coreRadius = Math.min(sx, sy, sz) * 0.46;
      const coreGeo = new THREE.IcosahedronGeometry(coreRadius, 1);
      const coreMat = this.visual.reactorCore.clone();
      const coreMesh = new THREE.Mesh(coreGeo, coreMat);
      group.add(coreMesh);

      // Вертикальные энергетические щели на всех 4 гранях
      const slitW = sx * 0.42;
      const slitH = sy * 0.68;
      const slitD = sz + 0.03;
      const slit1 = new THREE.Mesh(new THREE.BoxGeometry(slitW, slitH, slitD), coreMat);
      const slit2 = new THREE.Mesh(new THREE.BoxGeometry(sx + 0.03, slitH, sz * 0.42), coreMat);
      group.add(slit1, slit2);

      // Экваториальное кольцо стабилизации
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(Math.min(sx, sz) * 0.48, 0.055, 8, 20),
        this.visual.reactorRing
      );
      ring.rotation.x = Math.PI / 2;
      group.add(ring);

      group.userData.coreMat = coreMat;
      group.userData.pulseRing = ring;
      return group;
    }

    const geo = new THREE.BoxGeometry(sx, sy, sz);

    if (type === 'glass') {
      const isMagenta = variant === 'magenta';
      const mat = isMagenta ? this.visual.glassMagenta : this.visual.glassCyan;
      const mesh = new THREE.Mesh(geo, mat);
      mesh.castShadow = false;
      mesh.receiveShadow = true;

      const edges = new THREE.EdgesGeometry(geo);
      const line = new THREE.LineSegments(
        edges,
        isMagenta ? this.visual.glassEdgeMagenta : this.visual.glassEdgeCyan
      );
      mesh.add(line);
      mesh.userData.glassColor = isMagenta ? 0xff38d4 : 0x00f0ff;
      return mesh;
    }

    if (type === 'metal') {
      // Настраиваем повтор текстуры вдоль длинной стороны балки
      const mat = this.visual.metal.clone();
      const longest = Math.max(sx, sy, sz);
      mat.map = this.metalTex.clone();
      mat.map.needsUpdate = true;
      mat.map.repeat.set(Math.max(1, Math.round(longest / 2.2)), 1);

      const mesh = new THREE.Mesh(geo, mat);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      return mesh;
    }

    // Армированный бетон (индивидуальный материал для отображения трещин/нагрева от урона)
    const baseMat = variant === 'dark' ? this.visual.concreteDark : this.visual.concrete;
    const mat = baseMat.clone();
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;

    const edges = new THREE.EdgesGeometry(geo);
    const line = new THREE.LineSegments(edges, this.visual.concreteEdge);
    mesh.add(line);
    return mesh;
  }

  // Высокопроизводительный батчер на THREE.InstancedMesh для режима «Стресс-тест: 500 блоков» (6 Draw Calls на все 500 тел!)
  createInstancedBatcher(scene, blockDefs) {
    const counts = {
      concrete: 0,
      metal: 0,
      glassCyan: 0,
      glassMagenta: 0,
      reactor: 0,
    };

    for (const b of blockDefs) {
      if (b.type === 'glass') {
        if (b.variant === 'magenta') counts.glassMagenta++;
        else counts.glassCyan++;
      } else {
        counts[b.type]++;
      }
    }

    const unitBox = new THREE.BoxGeometry(1, 1, 1);
    const unitCore = new THREE.IcosahedronGeometry(0.56, 1);

    const concreteMat = new THREE.MeshStandardMaterial({
      map: this.concreteTex,
      color: 0xffffff,
      roughness: 0.82,
      metalness: 0.18,
    });
    const metalMat = new THREE.MeshStandardMaterial({
      map: this.metalTex,
      color: 0xd9e4f5,
      roughness: 0.34,
      metalness: 0.78,
    });
    const reactorCoreMat = this.visual.reactorCore.clone();

    const makeBatch = (geo, mat, count, castShadow, receiveShadow, withColor = false) => {
      if (count <= 0) return null;
      const im = new THREE.InstancedMesh(geo, mat, count);
      im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      im.castShadow = castShadow;
      im.receiveShadow = receiveShadow;
      im.frustumCulled = false;
      if (withColor) {
        const c = new THREE.Color(0xffffff);
        for (let i = 0; i < count; i++) im.setColorAt(i, c);
      }
      scene.add(im);
      return im;
    };

    const meshes = {
      concrete: makeBatch(unitBox, concreteMat, counts.concrete, true, true, true),
      metal: makeBatch(unitBox, metalMat, counts.metal, true, true, false),
      glassCyan: makeBatch(unitBox, this.visual.glassCyan, counts.glassCyan, false, true, false),
      glassMagenta: makeBatch(unitBox, this.visual.glassMagenta, counts.glassMagenta, false, true, false),
      reactorFrame: makeBatch(unitBox, this.visual.reactorFrame, counts.reactor, true, true, false),
      reactorCore: makeBatch(unitCore, reactorCoreMat, counts.reactor, false, false, false),
    };

    const cursors = {
      concrete: 0,
      metal: 0,
      glassCyan: 0,
      glassMagenta: 0,
      reactor: 0,
    };

    const tmpMat = new THREE.Matrix4();
    const tmpPos = new THREE.Vector3();
    const tmpQuat = new THREE.Quaternion();
    const tmpScale = new THREE.Vector3();
    const tmpColor = new THREE.Color();
    const zeroMatrix = new THREE.Matrix4().makeScale(0, 0, 0);

    const dirtyFlags = {
      concrete: false,
      metal: false,
      glassCyan: false,
      glassMagenta: false,
      reactor: false,
      concreteColor: false,
    };

    return {
      meshes,
      reactorCoreMat,

      allocate(bDef) {
        let key = bDef.type;
        if (bDef.type === 'glass') {
          key = bDef.variant === 'magenta' ? 'glassMagenta' : 'glassCyan';
        }
        const index = cursors[key]++;
        if (key === 'concrete' && meshes.concrete) {
          tmpColor.setHex(bDef.variant === 'dark' ? 0x7c8ca3 : 0xa6b6cc);
          meshes.concrete.setColorAt(index, tmpColor);
          dirtyFlags.concreteColor = true;
        }
        return { key, index };
      },

      setBlockTransform(handle, pos, quat, sx, sy, sz) {
        tmpPos.set(pos.x, pos.y, pos.z);
        tmpQuat.set(quat.x, quat.y, quat.z, quat.w);
        tmpScale.set(sx, sy, sz);
        tmpMat.compose(tmpPos, tmpQuat, tmpScale);

        if (handle.key === 'reactor') {
          meshes.reactorFrame.setMatrixAt(handle.index, tmpMat);
          // Выступающее светящееся ядро реактора
          tmpScale.set(sx * 1.06, sy * 0.92, sz * 1.06);
          tmpMat.compose(tmpPos, tmpQuat, tmpScale);
          meshes.reactorCore.setMatrixAt(handle.index, tmpMat);
          dirtyFlags.reactor = true;
        } else {
          const im = meshes[handle.key];
          if (im) {
            im.setMatrixAt(handle.index, tmpMat);
            dirtyFlags[handle.key] = true;
          }
        }
      },

      tintConcreteDamage(handle, hpRatio, isDark) {
        if (handle.key !== 'concrete' || !meshes.concrete) return;
        const base = isDark ? 0.44 : 0.54;
        tmpColor.setRGB(
          base + hpRatio * 0.16,
          base + 0.03 + hpRatio * 0.18,
          base + 0.08 + hpRatio * 0.22
        );
        meshes.concrete.setColorAt(handle.index, tmpColor);
        dirtyFlags.concreteColor = true;
      },

      hideBlock(handle) {
        if (handle.key === 'reactor') {
          meshes.reactorFrame.setMatrixAt(handle.index, zeroMatrix);
          meshes.reactorCore.setMatrixAt(handle.index, zeroMatrix);
          dirtyFlags.reactor = true;
        } else {
          const im = meshes[handle.key];
          if (im) {
            im.setMatrixAt(handle.index, zeroMatrix);
            dirtyFlags[handle.key] = true;
          }
        }
      },

      pulseReactors(elapsed) {
        reactorCoreMat.emissiveIntensity = 2.0 + Math.sin(elapsed * 5.4) * 0.45;
      },

      commitUpdates() {
        for (const key of ['concrete', 'metal', 'glassCyan', 'glassMagenta']) {
          if (dirtyFlags[key] && meshes[key]) {
            meshes[key].instanceMatrix.needsUpdate = true;
            dirtyFlags[key] = false;
          }
        }
        if (dirtyFlags.reactor && meshes.reactorFrame && meshes.reactorCore) {
          meshes.reactorFrame.instanceMatrix.needsUpdate = true;
          meshes.reactorCore.instanceMatrix.needsUpdate = true;
          dirtyFlags.reactor = false;
        }
        if (dirtyFlags.concreteColor && meshes.concrete && meshes.concrete.instanceColor) {
          meshes.concrete.instanceColor.needsUpdate = true;
          dirtyFlags.concreteColor = false;
        }
      },

      dispose() {
        for (const im of Object.values(meshes)) {
          if (im) {
            scene.remove(im);
            im.dispose();
          }
        }
        unitBox.dispose();
        unitCore.dispose();
        concreteMat.dispose();
        metalMat.dispose();
        reactorCoreMat.dispose();
      },
    };
  }
}
