import * as THREE from 'three';
import { SoundEngine } from './audio.js';
import { MaterialRegistry } from './materials.js';
import { CyberScene } from './scene.js';
import { EffectsManager } from './fx.js';
import { DestructionPhysics } from './physics.js';
import { WeaponsManager } from './weapons.js';
import { BossSentinel } from './boss.js';
import { TimeScaleController } from './timescale.js';
import { LEVELS } from './levels.js';
import { HudController } from './ui.js';

class CyberSiegeGame {
  constructor() {
    this.container = document.getElementById('canvas-container');
    this.audio = new SoundEngine();
    this.materials = new MaterialRegistry();
    this.sceneManager = new CyberScene(this.container, this.materials);

    this.currentLevelIndex = 0;
    this.shotsFired = 0;
    this.playerHp = 100;
    this.levelEnded = false;
    this.victoryDelayTimer = -1;
    this.defeatDelayTimer = -1;

    this._keyLeft = false;
    this._keyRight = false;
    this._hudRailDir = 0;

    this.timeScale = new TimeScaleController({
      onSlowMoStart: () => {
        this.audio.playSlowMoEnter();
      },
      onSlowMoEnd: () => {
        this.audio.playSlowMoExit();
      },
    });

    this.hud = new HudController({
      onSelectLevel: (idx) => {
        this.audio.playUiClick(660);
        this.loadLevel(idx, false);
      },
      onSelectWeapon: (weaponId) => {
        this.audio.playUiClick(720);
        this.selectWeapon(weaponId);
      },
      onResetLevel: () => {
        this.audio.playUiClick(540);
        this.loadLevel(this.currentLevelIndex, true);
      },
      onResetCamera: () => {
        this.audio.playUiClick(600);
        this.sceneManager.resetCamera();
      },
      onToggleSound: () => {
        const enabled = this.audio.toggle();
        this.hud.setSoundEnabled(enabled);
      },
      onToggleTelemetry: () => {
        this.audio.playUiClick(640);
        this.hud.toggleTelemetryVisible();
      },
      onSalvo10: () => {
        this.audio.init();
        if (!this.hud.isVictoryVisible()) {
          this.weapons.triggerSalvo10();
        }
      },
      onRailHold: (dir) => {
        this.audio.init();
        this._hudRailDir = dir;
        this._syncRailInput();
      },
      onRailStep: (dir) => {
        this.weapons.nudgeRail(dir * 0.11);
      },
      onToggleTacticalSlowMo: () => {
        this.audio.init();
        this.triggerTacticalSlowMo();
      },
      onChangePower: (newPercent) => {
        this.setPower(newPercent);
      },
      onFireButton: () => {
        this.weapons.triggerFireOrSplit();
      },
      onNextLevel: () => {
        this.audio.playUiClick(780);
        const nextIdx = (this.currentLevelIndex + 1) % LEVELS.length;
        this.loadLevel(nextIdx, false);
      },
    });

    this.physics = new DestructionPhysics({
      sceneManager: this.sceneManager,
      materials: this.materials,
      fx: {
        clearAll: () => {},
        physicalDebris: [],
      },
      audio: this.audio,
      onEventToast: (msg, variant) => this.hud.showToast(msg, variant),
    });

    this.fx = new EffectsManager(this.sceneManager.scene, this.physics.world, this.materials);
    this.physics.fx = this.fx;
    this.physics.setTimeScale(this.timeScale);

    this.boss = new BossSentinel({
      sceneManager: this.sceneManager,
      physics: this.physics,
      materials: this.materials,
      fx: this.fx,
      audio: this.audio,
      timeScale: this.timeScale,
      onEventToast: (msg, variant) => this.hud.showToast(msg, variant),
      onPlayerDamage: (amount) => this._handlePlayerDamaged(amount),
      onBossDefeated: () => this._handleBossDefeated(),
    });
    this.physics.setBoss(this.boss);

    this.weapons = new WeaponsManager({
      sceneManager: this.sceneManager,
      physics: this.physics,
      materials: this.materials,
      fx: this.fx,
      audio: this.audio,
      onShotFired: () => {
        this.shotsFired++;
      },
      onClusterStateChange: (inFlight) => {
        this.hud.setClusterFlightHint(inFlight);
      },
      onEventToast: (msg, variant) => this.hud.showToast(msg, variant),
    });

    this.hud.setPowerDisplay(this.weapons.powerPercent, this.weapons.getLaunchSpeed());
    this.hud.setSoundEnabled(this.audio.enabled);

    this._bindCanvasAndKeyboard();
    this.loadLevel(0, true, true);

    this.timer = new THREE.Timer();
    this.timer.connect(document);
    this._lastWallMs = performance.now();
    this._animate = this._animate.bind(this);
    requestAnimationFrame(this._animate);
  }

  _syncRailInput() {
    if (this._hudRailDir !== 0) {
      this.weapons.setRailMoveInput(this._hudRailDir);
      return;
    }
    const dir = (this._keyRight ? 1 : 0) - (this._keyLeft ? 1 : 0);
    this.weapons.setRailMoveInput(dir);
  }

  triggerTacticalSlowMo() {
    if (this.hud.isVictoryVisible()) return false;
    const activated = this.timeScale.toggleTactical();
    if (activated) {
      this.hud.showToast('ТАКТИЧЕСКИЙ SLOW-MO АКТИВИРОВАН', 'cyan');
    } else if (this.timeScale.tacticalCooldown > 0 && !this.timeScale.tacticalActive) {
      this.audio.playUiClick(340);
    }
    return activated;
  }

  _handlePlayerDamaged(amount) {
    if (this.levelEnded) return;
    this.playerHp = Math.max(0, this.playerHp - amount);
    this.hud.flashPlayerDamage();

    if (this.playerHp <= 0) {
      this.levelEnded = true;
      this.defeatDelayTimer = 0.65;
      this.hud.showToast('ОРУДИЕ КРИТИЧЕСКИ ПОВРЕЖДЕНО!', 'crimson');
    } else {
      this.hud.showToast(`ПОПАДАНИЕ СТРАЖА! ПРОЧНОСТЬ ОРУДИЯ: ${this.playerHp}%`, 'crimson');
    }
  }

  _handleBossDefeated() {
    if (this.levelEnded) return;
    this.levelEnded = true;
    this.victoryDelayTimer = 1.35;
  }

  selectWeapon(weaponId) {
    this.weapons.setWeapon(weaponId);
    this.hud.setActiveWeapon(weaponId);
  }

  setPower(val) {
    const clamped = this.weapons.setPowerPercent(val);
    this.hud.setPowerDisplay(clamped, this.weapons.getLaunchSpeed());
  }

  loadLevel(levelIndex, keepCamera = false, immediateCamera = false) {
    const idx = Math.max(0, Math.min(LEVELS.length - 1, levelIndex));
    this.currentLevelIndex = idx;
    const blueprint = LEVELS[idx];
    const hasBoss = Boolean(blueprint.hasBoss);
    const isStressTest = Boolean(blueprint.isStressTest);

    this.timeScale.reset();
    this.audio.setTimeScale(1.0);

    this.hud.hideVictory();
    this.hud.clearToasts();
    this.hud.setActiveLevel(idx, { hasBoss, isStressTest });
    this.hud.setClusterFlightHint(false);

    this._keyLeft = false;
    this._keyRight = false;
    this._hudRailDir = 0;

    this.weapons.clearProjectiles();
    this.weapons.resetRailPosition();
    this.physics.loadLevel(blueprint);

    this.shotsFired = 0;
    this.playerHp = 100;
    this.levelEnded = false;
    this.victoryDelayTimer = -1;
    this.defeatDelayTimer = -1;

    if (!keepCamera) {
      this.sceneManager.setCameraPresetForLevel(idx, immediateCamera);
    } else if (immediateCamera) {
      this.sceneManager.setCameraPresetForLevel(idx, true);
    }

    // Начальная точка прицела
    this.weapons.aimPoint.set(0, isStressTest ? 7.5 : hasBoss ? 8.2 : idx === 1 ? 4.8 : 3.6, 0.5);

    this.hud.updateTelemetry({
      destructionPercent: 0,
      aliveReactors: this.physics.aliveReactors,
      totalReactors: this.physics.totalReactors,
      shots: 0,
    });

    if (hasBoss) {
      this.hud.updateBossDuelHud({
        bossHp: this.boss.hp,
        bossMaxHp: this.boss.maxHp,
        shieldPercent: this.boss.getShieldPercent(),
        aliveGenerators: this.physics.aliveReactors,
        totalGenerators: this.physics.totalReactors,
        playerHp: this.playerHp,
      });
    }
    // Предкомпиляция шейдеров текущей сцены, чтобы при первом взрыве не было ни малейшего статтера
    this.sceneManager.renderer.compile(this.sceneManager.scene, this.sceneManager.camera);
  }

  _bindCanvasAndKeyboard() {
    const dom = this.sceneManager.renderer.domElement;
    let pointerDown = false;
    let downX = 0;
    let downY = 0;
    let downButton = -1;
    let dragged = false;

    const toNdc = (clientX, clientY) => {
      const rect = dom.getBoundingClientRect();
      return {
        x: ((clientX - rect.left) / rect.width) * 2 - 1,
        y: -((clientY - rect.top) / rect.height) * 2 + 1,
      };
    };

    dom.addEventListener('contextmenu', (e) => e.preventDefault());

    dom.addEventListener('pointerdown', (e) => {
      this.audio.init();
      pointerDown = true;
      downX = e.clientX;
      downY = e.clientY;
      downButton = e.button;
      dragged = false;
      if (e.button === 2 || e.button === 1) {
        this.container.classList.add('orbiting');
      }
    });

    window.addEventListener('pointermove', (e) => {
      if (pointerDown) {
        const dist = Math.hypot(e.clientX - downX, e.clientY - downY);
        if (dist > 6) {
          dragged = true;
          this.container.classList.add('orbiting');
        }
      }
      if (!dragged && !this.hud.isVictoryVisible()) {
        const ndc = toNdc(e.clientX, e.clientY);
        this.weapons.updateAimFromMouse(ndc.x, ndc.y);
      }
    });

    window.addEventListener('pointerup', (e) => {
      if (!pointerDown) return;
      const wasDragged = dragged;
      const btn = downButton;
      pointerDown = false;
      dragged = false;
      this.container.classList.remove('orbiting');

      if (btn === 0 && !wasDragged && e.target === dom && !this.hud.isVictoryVisible()) {
        const ndc = toNdc(e.clientX, e.clientY);
        this.weapons.updateAimFromMouse(ndc.x, ndc.y);
        this.weapons.triggerFireOrSplit();
      }
    });

    window.addEventListener('blur', () => {
      this._keyLeft = false;
      this._keyRight = false;
      this._hudRailDir = 0;
      this._syncRailInput();
    });

    window.addEventListener('keydown', (e) => {
      if (e.target && e.target.tagName === 'INPUT' && e.target.type !== 'range') return;
      this.audio.init();

      switch (e.code) {
        case 'Digit1':
        case 'Numpad1':
          this.audio.playUiClick(720);
          this.selectWeapon('kinetic');
          break;
        case 'Digit2':
        case 'Numpad2':
          this.audio.playUiClick(720);
          this.selectWeapon('cluster');
          break;
        case 'Digit3':
        case 'Numpad3':
          this.audio.playUiClick(720);
          this.selectWeapon('grav');
          break;
        case 'KeyA':
        case 'ArrowLeft':
          e.preventDefault();
          this._keyLeft = true;
          this._syncRailInput();
          break;
        case 'KeyD':
        case 'ArrowRight':
          e.preventDefault();
          this._keyRight = true;
          this._syncRailInput();
          break;
        case 'ShiftLeft':
        case 'ShiftRight':
          if (!e.repeat) {
            e.preventDefault();
            this.triggerTacticalSlowMo();
          }
          break;
        case 'KeyF':
          if (!e.repeat && !this.hud.isVictoryVisible()) {
            e.preventDefault();
            this.weapons.triggerSalvo10();
          }
          break;
        case 'KeyT':
          if (!e.repeat) {
            this.audio.playUiClick(640);
            this.hud.toggleTelemetryVisible();
          }
          break;
        case 'Space':
          e.preventDefault();
          if (this.hud.isVictoryVisible()) {
            if (this.hud.isDefeatMode()) {
              this.loadLevel(this.currentLevelIndex, true);
            } else {
              const nextIdx = (this.currentLevelIndex + 1) % LEVELS.length;
              this.loadLevel(nextIdx, false);
            }
          } else {
            this.weapons.triggerFireOrSplit();
          }
          break;
        case 'KeyR':
          this.audio.playUiClick(540);
          this.loadLevel(this.currentLevelIndex, true);
          break;
        case 'KeyC':
          this.audio.playUiClick(600);
          this.sceneManager.resetCamera();
          break;
        case 'KeyM': {
          const enabled = this.audio.toggle();
          this.hud.setSoundEnabled(enabled);
          break;
        }
        case 'KeyW':
        case 'ArrowUp':
        case 'Equal':
          e.preventDefault();
          this.setPower(this.weapons.powerPercent + 4);
          break;
        case 'KeyS':
        case 'ArrowDown':
        case 'Minus':
          e.preventDefault();
          this.setPower(this.weapons.powerPercent - 4);
          break;
        default:
          break;
      }
    });

    window.addEventListener('keyup', (e) => {
      switch (e.code) {
        case 'KeyA':
        case 'ArrowLeft':
          this._keyLeft = false;
          this._syncRailInput();
          break;
        case 'KeyD':
        case 'ArrowRight':
          this._keyRight = false;
          this._syncRailInput();
          break;
        default:
          break;
      }
    });
  }

  _checkEndConditions(rawDt) {
    const blueprint = LEVELS[this.currentLevelIndex];
    const hasBoss = Boolean(blueprint.hasBoss);

    if (!hasBoss && !this.levelEnded && this.shotsFired > 0) {
      const allReactorsDown = this.physics.totalReactors > 0 && this.physics.aliveReactors === 0;
      const structureCrushed = this.physics.destructionPercent >= 85;
      if (allReactorsDown || structureCrushed) {
        this.levelEnded = true;
        this.victoryDelayTimer = blueprint.isStressTest ? 2.6 : 1.25;
      }
    }

    // Таймеры показа финального окна отсчитываются в реальном времени
    if (this.victoryDelayTimer > 0) {
      this.victoryDelayTimer -= rawDt;
      if (this.victoryDelayTimer <= 0) {
        this.victoryDelayTimer = -1;
        this.audio.playVictory();
        this.hud.showVictory({
          levelBlueprint: blueprint,
          isLastLevel: this.currentLevelIndex === LEVELS.length - 1,
          destructionPercent: this.physics.destructionPercent,
          destroyedReactors: this.physics.totalReactors - this.physics.aliveReactors,
          totalReactors: this.physics.totalReactors,
          shots: this.shotsFired,
          allReactorsDestroyed: this.physics.aliveReactors === 0,
          isBossLevel: hasBoss,
          playerHp: this.playerHp,
        });
      }
    }

    if (this.defeatDelayTimer > 0) {
      this.defeatDelayTimer -= rawDt;
      if (this.defeatDelayTimer <= 0) {
        this.defeatDelayTimer = -1;
        this.audio.playDefeat();
        this.hud.showDefeat({
          levelBlueprint: blueprint,
          destructionPercent: this.physics.destructionPercent,
          bossHp: this.boss.hp,
          bossMaxHp: this.boss.maxHp,
          shots: this.shotsFired,
        });
      }
    }
  }

  _animate(timestamp) {
    requestAnimationFrame(this._animate);

    const nowWallMs = performance.now();
    const realFrameSec = Math.max(0.001, (nowWallMs - this._lastWallMs) * 0.001);
    this._lastWallMs = nowWallMs;

    this.timer.update(timestamp);
    const rawDt = THREE.MathUtils.clamp(this.timer.getDelta(), 0, 0.05);
    const elapsed = Math.max(0, this.timer.getElapsed());

    // Масштабированный шаг времени для Bullet-Time Slow-Mo
    const scaledDt = this.timeScale.update(rawDt);
    this.audio.setTimeScale(this.timeScale.scale);
    this.hud.updateSlowMoHud(this.timeScale.getHudState());

    this.physics.step(scaledDt, elapsed, rawDt);
    this.weapons.update(scaledDt, elapsed, rawDt);

    if (this.boss.active) {
      this.boss.update(scaledDt, elapsed, {
        playerTurretPos: this.weapons.turretPivotPos,
        playerProjectiles: this.weapons.projectiles,
        activeVortices: this.physics.activeVortices,
        duelEnded: this.levelEnded,
      });

      this.hud.updateBossDuelHud({
        bossHp: this.boss.hp,
        bossMaxHp: this.boss.maxHp,
        shieldPercent: this.boss.getShieldPercent(),
        aliveGenerators: this.physics.aliveReactors,
        totalGenerators: this.physics.totalReactors,
        playerHp: this.playerHp,
      });
    }

    this.fx.update(scaledDt);

    this.hud.updateTelemetry({
      destructionPercent: this.physics.destructionPercent,
      aliveReactors: this.physics.aliveReactors,
      totalReactors: this.physics.totalReactors,
      shots: this.shotsFired,
    });

    this._checkEndConditions(rawDt);
    // Камера и отдача обновляются в реальном времени для отзывчивого вращения при Slow-Mo
    this.sceneManager.updateAndRender(rawDt, elapsed);
    this.hud.updatePerformanceTelemetry(
      realFrameSec,
      this.physics.telemetry,
      this.sceneManager.lastDrawCalls
    );
  }
}

window.addEventListener('DOMContentLoaded', () => {
  window.__CYBER_SIEGE__ = new CyberSiegeGame();
});
