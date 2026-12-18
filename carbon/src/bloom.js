import * as THREE from 'three';

// Автономный HDR Multi-Pass Bloom пайплайн на чистом Three.js (без зависимости от внешних файлов шейдеров)

const VERT_QUAD = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const FRAG_BRIGHT = /* glsl */ `
  uniform sampler2D tDiffuse;
  uniform float threshold;
  uniform float knee;
  varying vec2 vUv;

  void main() {
    vec4 texel = texture2D(tDiffuse, vUv);
    float lum = dot(texel.rgb, vec3(0.2126, 0.7152, 0.0722));
    float soft = clamp((lum - threshold + knee) / (2.0 * knee), 0.0, 1.0);
    float contrib = max(lum - threshold, 0.0) + soft * soft * knee * 0.5;
    vec3 bloomRgb = texel.rgb * (contrib / max(lum, 0.0001));
    gl_FragColor = vec4(min(bloomRgb, vec3(14.0)), 1.0);
  }
`;

const FRAG_BLUR = /* glsl */ `
  uniform sampler2D tDiffuse;
  uniform vec2 direction;
  varying vec2 vUv;

  void main() {
    vec3 sum = texture2D(tDiffuse, vUv).rgb * 0.227027;
    vec2 off1 = direction * 1.384615;
    vec2 off2 = direction * 3.230769;
    sum += texture2D(tDiffuse, vUv + off1).rgb * 0.316216;
    sum += texture2D(tDiffuse, vUv - off1).rgb * 0.316216;
    sum += texture2D(tDiffuse, vUv + off2).rgb * 0.070270;
    sum += texture2D(tDiffuse, vUv - off2).rgb * 0.070270;
    gl_FragColor = vec4(sum, 1.0);
  }
`;

const FRAG_COMPOSITE = /* glsl */ `
  uniform sampler2D tScene;
  uniform sampler2D tBloomNear;
  uniform sampler2D tBloomWide;
  uniform float strength;
  varying vec2 vUv;

  void main() {
    vec3 baseColor = texture2D(tScene, vUv).rgb;
    vec3 bloom = texture2D(tBloomNear, vUv).rgb * 0.72 + texture2D(tBloomWide, vUv).rgb * 0.88;
    vec3 hdr = baseColor + bloom * strength;

    // Лёгкая кинематографическая виньетка по краям экрана
    vec2 centered = vUv - 0.5;
    float vig = 1.0 - dot(centered, centered) * 0.18;
    gl_FragColor = vec4(hdr * vig, 1.0);

    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export class CyberBloomPipeline {
  constructor(renderer, scene, camera, { strength = 0.56, threshold = 0.76, knee = 0.25 } = {}) {
    this.renderer = renderer;
    this.scene = scene;
    this.camera = camera;

    this.orthoCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.quadScene = new THREE.Scene();
    this.quadMesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), null);
    this.quadMesh.frustumCulled = false;
    this.quadScene.add(this.quadMesh);

    const size = renderer.getSize(new THREE.Vector2());
    const pr = renderer.getPixelRatio();
    const pw = Math.max(2, Math.floor(size.x * pr));
    const ph = Math.max(2, Math.floor(size.y * pr));

    this.sceneRT = new THREE.WebGLRenderTarget(pw, ph, {
      type: THREE.HalfFloatType,
      samples: 4,
      depthBuffer: true,
    });

    const rtOpts = {
      type: THREE.HalfFloatType,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: false,
    };

    const w2 = Math.max(2, Math.floor(pw / 2));
    const h2 = Math.max(2, Math.floor(ph / 2));
    const w4 = Math.max(2, Math.floor(pw / 4));
    const h4 = Math.max(2, Math.floor(ph / 4));

    this.brightRT = new THREE.WebGLRenderTarget(w2, h2, rtOpts);
    this.pingNearRT = new THREE.WebGLRenderTarget(w2, h2, rtOpts);
    this.pongNearRT = new THREE.WebGLRenderTarget(w2, h2, rtOpts);
    this.pingWideRT = new THREE.WebGLRenderTarget(w4, h4, rtOpts);
    this.pongWideRT = new THREE.WebGLRenderTarget(w4, h4, rtOpts);

    this.brightMat = new THREE.ShaderMaterial({
      uniforms: {
        tDiffuse: { value: null },
        threshold: { value: threshold },
        knee: { value: knee },
      },
      vertexShader: VERT_QUAD,
      fragmentShader: FRAG_BRIGHT,
      depthTest: false,
      depthWrite: false,
    });

    this.blurMat = new THREE.ShaderMaterial({
      uniforms: {
        tDiffuse: { value: null },
        direction: { value: new THREE.Vector2(1 / w2, 0) },
      },
      vertexShader: VERT_QUAD,
      fragmentShader: FRAG_BLUR,
      depthTest: false,
      depthWrite: false,
    });

    this.compositeMat = new THREE.ShaderMaterial({
      uniforms: {
        tScene: { value: this.sceneRT.texture },
        tBloomNear: { value: this.pongNearRT.texture },
        tBloomWide: { value: this.pongWideRT.texture },
        strength: { value: strength },
      },
      vertexShader: VERT_QUAD,
      fragmentShader: FRAG_COMPOSITE,
      toneMapped: true,
      depthTest: false,
      depthWrite: false,
    });
  }

  setSize(width, height, pixelRatio = 1) {
    const pw = Math.max(2, Math.floor(width * pixelRatio));
    const ph = Math.max(2, Math.floor(height * pixelRatio));
    const w2 = Math.max(2, Math.floor(pw / 2));
    const h2 = Math.max(2, Math.floor(ph / 2));
    const w4 = Math.max(2, Math.floor(pw / 4));
    const h4 = Math.max(2, Math.floor(ph / 4));

    this.sceneRT.setSize(pw, ph);
    this.brightRT.setSize(w2, h2);
    this.pingNearRT.setSize(w2, h2);
    this.pongNearRT.setSize(w2, h2);
    this.pingWideRT.setSize(w4, h4);
    this.pongWideRT.setSize(w4, h4);
  }

  _runQuadPass(material, target) {
    this.quadMesh.material = material;
    this.renderer.setRenderTarget(target);
    this.renderer.render(this.quadScene, this.orthoCam);
  }

  render() {
    // 1. Основной HDR-рендер 3D-сцены с MSAA x4
    this.renderer.setRenderTarget(this.sceneRT);
    this.renderer.clear();
    this.renderer.render(this.scene, this.camera);

    // 2. Выделение ярких участков свечения
    this.brightMat.uniforms.tDiffuse.value = this.sceneRT.texture;
    this._runQuadPass(this.brightMat, this.brightRT);

    // 3. Ближний ореол (разрешение 1/2)
    this.blurMat.uniforms.tDiffuse.value = this.brightRT.texture;
    this.blurMat.uniforms.direction.value.set(1 / this.pingNearRT.width, 0);
    this._runQuadPass(this.blurMat, this.pingNearRT);

    this.blurMat.uniforms.tDiffuse.value = this.pingNearRT.texture;
    this.blurMat.uniforms.direction.value.set(0, 1 / this.pongNearRT.height);
    this._runQuadPass(this.blurMat, this.pongNearRT);

    // 4. Широкий мягкий ореол (разрешение 1/4)
    this.blurMat.uniforms.tDiffuse.value = this.pongNearRT.texture;
    this.blurMat.uniforms.direction.value.set(1.25 / this.pingWideRT.width, 0);
    this._runQuadPass(this.blurMat, this.pingWideRT);

    this.blurMat.uniforms.tDiffuse.value = this.pingWideRT.texture;
    this.blurMat.uniforms.direction.value.set(0, 1.25 / this.pongWideRT.height);
    this._runQuadPass(this.blurMat, this.pongWideRT);

    // 5. Финальная сборка с ACESFilmic тональной компрессией и sRGB выводом
    this.compositeMat.uniforms.tScene.value = this.sceneRT.texture;
    this.compositeMat.uniforms.tBloomNear.value = this.pongNearRT.texture;
    this.compositeMat.uniforms.tBloomWide.value = this.pongWideRT.texture;
    this._runQuadPass(this.compositeMat, null);
  }
}
