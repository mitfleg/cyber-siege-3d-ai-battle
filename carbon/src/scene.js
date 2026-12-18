import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { CyberBloomPipeline } from './bloom.js';

export class CyberScene {
  constructor(container, materialRegistry) {
    this.container = container;
    this.materials = materialRegistry;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x050914);
    this.scene.fog = new THREE.FogExp2(0x050914, 0.0078);

    const w = window.innerWidth;
    const h = window.innerHeight;
    const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);

    this.camera = new THREE.PerspectiveCamera(46, w / h, 0.25, 280);
    this.defaultCamPos = new THREE.Vector3(17, 16.5, 36.5);
    this.defaultTarget = new THREE.Vector3(0, 5.8, 1.5);
    this.camera.position.copy(this.defaultCamPos);

    this.renderer = new THREE.WebGLRenderer({
      powerPreference: 'high-performance',
      antialias: true,
    });
    this.renderer.setPixelRatio(pixelRatio);
    this.renderer.setSize(w, h);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.info.autoReset = false;
    this.lastDrawCalls = 0;
    this.container.appendChild(this.renderer.domElement);

    // Автономный HDR Multi-Pass Bloom со сглаживанием MSAA x4
    this.composer = new CyberBloomPipeline(this.renderer, this.scene, this.camera, {
      strength: 0.56,
      threshold: 0.78,
      knee: 0.24,
    });

    // Свободная орбитальная камера (вращение ПКМ или перетаскиванием ЛКМ, зум колесом)
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.075;
    this.controls.rotateSpeed = 0.78;
    this.controls.zoomSpeed = 0.95;
    this.controls.panSpeed = 0.75;
    this.controls.minDistance = 14;
    this.controls.maxDistance = 72;
    this.controls.maxPolarAngle = Math.PI * 0.482;
    this.controls.minPolarAngle = 0.14;
    this.controls.target.copy(this.defaultTarget);
    this.controls.mouseButtons = {
      LEFT: THREE.MOUSE.ROTATE,
      MIDDLE: THREE.MOUSE.PAN,
      RIGHT: THREE.MOUSE.ROTATE,
    };
    this.controls.update();

    // Тряска камеры (camera shake) и плавный возврат ракурса
    this.shakeTrauma = 0;
    this.shakeTime = 0;
    this._savedCamPos = new THREE.Vector3();
    this._resetAnim = null;

    // Объекты арены для рейкаста прицела
    this.arenaFloorMesh = null;
    this.ambientDust = null;
    this.arenaPulseMats = [];

    this._setupLights();
    this._buildCyberArena();

    this._onResize = this.onResize.bind(this);
    window.addEventListener('resize', this._onResize);
  }

  _setupLights() {
    const hemi = new THREE.HemisphereLight(0x7cc4ff, 0x11192e, 0.92);
    this.scene.add(hemi);

    const dirLight = new THREE.DirectionalLight(0xf3f8ff, 2.35);
    dirLight.position.set(24, 38, 26);
    dirLight.castShadow = true;
    dirLight.shadow.mapSize.width = 2048;
    dirLight.shadow.mapSize.height = 2048;
    dirLight.shadow.camera.near = 6;
    dirLight.shadow.camera.far = 105;
    const d = 27;
    dirLight.shadow.camera.left = -d;
    dirLight.shadow.camera.right = d;
    dirLight.shadow.camera.top = d;
    dirLight.shadow.camera.bottom = -d;
    dirLight.shadow.bias = -0.00045;
    dirLight.shadow.normalBias = 0.02;
    dirLight.shadow.radius = 2.4;
    this.scene.add(dirLight);

    // Холодный кибер-контровой свет
    const rimCyan = new THREE.DirectionalLight(0x00e5ff, 0.85);
    rimCyan.position.set(-28, 18, -24);
    this.scene.add(rimCyan);

    // Тёплый пурпурный подсвет сзади арены
    const rimMagenta = new THREE.DirectionalLight(0xff2a7a, 0.52);
    rimMagenta.position.set(18, 10, -28);
    this.scene.add(rimMagenta);
  }

  _buildCyberArena() {
    const arenaGroup = new THREE.Group();

    // Основная тактическая плита арены (верхняя грань строго y = 0)
    const slabW = 50;
    const slabD = 62;
    const slabH = 1.6;
    const floorMat = new THREE.MeshStandardMaterial({
      map: this.materials.arenaGridTex,
      color: 0xbdd8f7,
      roughness: 0.62,
      metalness: 0.36,
    });
    const slabMesh = new THREE.Mesh(new THREE.BoxGeometry(slabW, slabH, slabD), floorMat);
    slabMesh.position.set(0, -slabH / 2, 3);
    slabMesh.receiveShadow = true;
    arenaGroup.add(slabMesh);
    this.arenaFloorMesh = slabMesh;

    // Нижний бронированный постамент платформы
    const subBase = new THREE.Mesh(
      new THREE.BoxGeometry(slabW + 2.4, 2.4, slabD + 2.4),
      new THREE.MeshStandardMaterial({
        color: 0x0d1526,
        roughness: 0.5,
        metalness: 0.72,
      })
    );
    subBase.position.set(0, -slabH - 1.1, 3);
    arenaGroup.add(subBase);

    // Светящийся неоновый контур по периметру арены
    const neonCyanMat = new THREE.MeshBasicMaterial({ color: 0x00f0ff });
    const neonCrimsonMat = new THREE.MeshBasicMaterial({ color: 0xff2a55 });
    this.arenaPulseMats.push(neonCyanMat, neonCrimsonMat);

    const railThickness = 0.14;
    const northRail = new THREE.Mesh(new THREE.BoxGeometry(slabW, railThickness, railThickness), neonCyanMat);
    northRail.position.set(0, 0.03, 3 - slabD / 2);
    const southRail = new THREE.Mesh(new THREE.BoxGeometry(slabW, railThickness, railThickness), neonCyanMat);
    southRail.position.set(0, 0.03, 3 + slabD / 2);
    const westRail = new THREE.Mesh(new THREE.BoxGeometry(railThickness, railThickness, slabD), neonCyanMat);
    westRail.position.set(-slabW / 2, 0.03, 3);
    const eastRail = new THREE.Mesh(new THREE.BoxGeometry(railThickness, railThickness, slabD), neonCyanMat);
    eastRail.position.set(slabW / 2, 0.03, 3);
    arenaGroup.add(northRail, southRail, westRail, eastRail);

    // Голографические кольца зоны осады вокруг крепости (z = 0)
    const siegeRingOuter = new THREE.Mesh(
      new THREE.RingGeometry(15.2, 15.42, 64),
      new THREE.MeshBasicMaterial({
        color: 0x00f0ff,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.42,
      })
    );
    siegeRingOuter.rotation.x = -Math.PI / 2;
    siegeRingOuter.position.set(0, 0.018, 0);
    arenaGroup.add(siegeRingOuter);

    const siegeRingInner = new THREE.Mesh(
      new THREE.RingGeometry(10.6, 10.74, 48),
      new THREE.MeshBasicMaterial({
        color: 0xff2a55,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.34,
      })
    );
    siegeRingInner.rotation.x = -Math.PI / 2;
    siegeRingInner.position.set(0, 0.018, 0);
    arenaGroup.add(siegeRingInner);

    // Угловые кибер-пилоны арены
    const pylonMat = new THREE.MeshStandardMaterial({
      color: 0x162238,
      roughness: 0.38,
      metalness: 0.78,
    });
    const corners = [
      [-slabW / 2 + 1.2, 3 - slabD / 2 + 1.2],
      [slabW / 2 - 1.2, 3 - slabD / 2 + 1.2],
      [-slabW / 2 + 1.2, 3 + slabD / 2 - 1.2],
      [slabW / 2 - 1.2, 3 + slabD / 2 - 1.2],
    ];
    for (const [cx, cz] of corners) {
      const pylon = new THREE.Mesh(new THREE.BoxGeometry(1.3, 3.6, 1.3), pylonMat);
      pylon.position.set(cx, 1.8, cz);
      pylon.castShadow = true;
      pylon.receiveShadow = true;

      const beacon = new THREE.Mesh(new THREE.BoxGeometry(0.32, 2.8, 0.32), neonCyanMat);
      beacon.position.set(0, 0.2, 0);
      pylon.add(beacon);
      arenaGroup.add(pylon);
    }

    // Силуэты дальнего кибер-мегаполиса вокруг арены — 2 InstancedMesh (2 Draw Call вместо 48!)
    const cityMat = new THREE.MeshStandardMaterial({
      color: 0x091020,
      roughness: 0.75,
      metalness: 0.5,
    });
    const stripColors = [0x00e5ff, 0xff2a6d, 0x8a3ffc, 0x00ffa6];
    const towerCount = 24;
    const towersInst = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), cityMat, towerCount);
    const stripsInst = new THREE.InstancedMesh(
      new THREE.BoxGeometry(1, 1, 1),
      new THREE.MeshBasicMaterial({ color: 0xffffff }),
      towerCount
    );
    const tmpM = new THREE.Matrix4();
    const tmpP = new THREE.Vector3();
    const tmpQ = new THREE.Quaternion();
    const tmpS = new THREE.Vector3();
    const tmpC = new THREE.Color();

    for (let i = 0; i < towerCount; i++) {
      const angle = (i / towerCount) * Math.PI * 2 + 0.13;
      const dist = 76 + (i % 4) * 14;
      const tx = Math.cos(angle) * dist;
      const tz = Math.sin(angle) * dist;
      const tw = 6 + (i % 5) * 2.4;
      const td = 6 + ((i + 2) % 4) * 2.2;
      const th = 22 + ((i * 7) % 28);
      const ty = th * 0.32 - 14;

      tmpP.set(tx, ty, tz);
      tmpS.set(tw, th, td);
      tmpM.compose(tmpP, tmpQ, tmpS);
      towersInst.setMatrixAt(i, tmpM);

      tmpP.set(tx - Math.sign(tx) * (tw * 0.51), ty + th * 0.08, tz - Math.sign(tz) * (td * 0.51));
      tmpS.set(0.28, th * 0.72, 0.28);
      tmpM.compose(tmpP, tmpQ, tmpS);
      stripsInst.setMatrixAt(i, tmpM);
      tmpC.setHex(stripColors[i % stripColors.length]);
      stripsInst.setColorAt(i, tmpC);
    }
    towersInst.instanceMatrix.needsUpdate = true;
    stripsInst.instanceMatrix.needsUpdate = true;
    if (stripsInst.instanceColor) stripsInst.instanceColor.needsUpdate = true;
    arenaGroup.add(towersInst, stripsInst);

    // Парящие атмосферные частицы кибер-пыли
    const dustCount = 200;
    const dustPos = new Float32Array(dustCount * 3);
    for (let i = 0; i < dustCount; i++) {
      dustPos[i * 3] = (Math.random() - 0.5) * 58;
      dustPos[i * 3 + 1] = 0.8 + Math.random() * 24;
      dustPos[i * 3 + 2] = (Math.random() - 0.5) * 64;
    }
    const dustGeo = new THREE.BufferGeometry();
    dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
    const dustMat = new THREE.PointsMaterial({
      color: 0x58e8ff,
      size: 0.16,
      transparent: true,
      opacity: 0.45,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.ambientDust = new THREE.Points(dustGeo, dustMat);
    this.scene.add(this.ambientDust);

    this.scene.add(arenaGroup);
  }

  setCameraPresetForLevel(levelIndex, immediate = false) {
    if (levelIndex === 0) {
      this.defaultCamPos.set(16.5, 15.5, 35.5);
      this.defaultTarget.set(0, 5.2, 1.5);
    } else if (levelIndex === 1) {
      this.defaultCamPos.set(18.5, 18.5, 38.5);
      this.defaultTarget.set(0, 7.2, 1.2);
    } else if (levelIndex === 2) {
      this.defaultCamPos.set(21.0, 18.8, 40.5);
      this.defaultTarget.set(0, 6.4, 1.0);
    } else if (levelIndex === 3) {
      // Уровень 4 · «Бастион Стража» — широкий обзор всей дуги рельса игрока и цитадели с Боссом
      this.defaultCamPos.set(18.0, 19.2, 42.0);
      this.defaultTarget.set(0, 6.2, 3.0);
    } else {
      // Уровень 5 · «Стресс-тест: 500 блоков» — панорамный ракурс на 9-этажную мега-башню
      this.defaultCamPos.set(23.5, 21.8, 47.0);
      this.defaultTarget.set(0, 8.8, 1.0);
    }

    if (immediate) {
      this.camera.position.copy(this.defaultCamPos);
      this.controls.target.copy(this.defaultTarget);
      this.controls.update();
      this._resetAnim = null;
    } else {
      this.resetCamera();
    }
  }

  resetCamera() {
    this._resetAnim = {
      elapsed: 0,
      duration: 0.46,
      startPos: this.camera.position.clone(),
      startTarget: this.controls.target.clone(),
      endPos: this.defaultCamPos.clone(),
      endTarget: this.defaultTarget.clone(),
    };
  }

  addShake(amount) {
    this.shakeTrauma = Math.min(1.25, this.shakeTrauma + amount);
  }

  onResize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);

    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();

    this.renderer.setPixelRatio(pixelRatio);
    this.renderer.setSize(w, h);
    this.composer.setSize(w, h, pixelRatio);
  }

  updateAndRender(dt, elapsed) {
    // Плавный возврат камеры
    if (this._resetAnim) {
      this._resetAnim.elapsed += dt;
      const t = Math.min(1, this._resetAnim.elapsed / this._resetAnim.duration);
      const ease = 1 - Math.pow(1 - t, 3);
      this.camera.position.lerpVectors(this._resetAnim.startPos, this._resetAnim.endPos, ease);
      this.controls.target.lerpVectors(this._resetAnim.startTarget, this._resetAnim.endTarget, ease);
      if (t >= 1) {
        this._resetAnim = null;
      }
    }

    this.controls.update();

    // Атмосферное движение частиц воздуха
    if (this.ambientDust) {
      this.ambientDust.rotation.y = elapsed * 0.02;
      this.ambientDust.position.y = Math.sin(elapsed * 0.6) * 0.25;
    }

    // Применяем некумулятивную тряску камеры на время рендера кадра
    let appliedShake = false;
    if (this.shakeTrauma > 0.001) {
      appliedShake = true;
      this._savedCamPos.copy(this.camera.position);
      this.shakeTime += dt * 42;
      const mag = this.shakeTrauma * this.shakeTrauma * 0.72;
      const ox = (Math.sin(this.shakeTime * 1.7) + (Math.random() - 0.5) * 0.8) * mag;
      const oy = (Math.cos(this.shakeTime * 2.3) + (Math.random() - 0.5) * 0.8) * mag;
      const oz = Math.sin(this.shakeTime * 1.3) * mag * 0.6;
      this.camera.position.add(new THREE.Vector3(ox, oy, oz));
      this.shakeTrauma = Math.max(0, this.shakeTrauma - dt * 2.1);
    }

    this.renderer.info.reset();
    this.composer.render();
    this.lastDrawCalls = this.renderer.info.render.calls;

    if (appliedShake) {
      this.camera.position.copy(this._savedCamPos);
    }
  }
}
