// Контроллер русскоязычного интерфейса HUD, панели Босса, Телеметрии Стресс-теста, Slow-Mo и экрана финала

export class HudController {
  constructor(callbacks) {
    this.cb = callbacks;

    this.elDestructionVal = document.getElementById('stat-destruction-val');
    this.elDestructionBar = document.getElementById('destruction-bar');
    this.elLabelReactorsKind = document.getElementById('label-reactors-kind');
    this.elReactorsVal = document.getElementById('stat-reactors-val');
    this.elReactorPips = document.getElementById('reactor-pips');
    this.elShotsVal = document.getElementById('stat-shots-val');

    this.levelBtns = Array.from(document.querySelectorAll('.level-btn'));
    this.btnStressMode = document.getElementById('btn-stress-mode');
    this.weaponCards = Array.from(document.querySelectorAll('.weapon-card'));

    this.btnToggleTelemetry = document.getElementById('btn-toggle-telemetry');
    this.btnResetLevel = document.getElementById('btn-reset-level');
    this.btnResetCamera = document.getElementById('btn-reset-camera');
    this.btnToggleSound = document.getElementById('btn-toggle-sound');
    this.iconSoundOn = document.getElementById('icon-sound-on');
    this.iconSoundOff = document.getElementById('icon-sound-off');

    // Живая панель «ТЕЛЕМЕТРИЯ СТРЕСС-ТЕСТА»
    this.elStressPanel = document.getElementById('stress-telemetry-panel');
    this.elStFpsVal = document.getElementById('st-fps-val');
    this.elStMsVal = document.getElementById('st-ms-val');
    this.elStGraph = document.getElementById('st-fps-graph');
    this.stGraphCtx = this.elStGraph ? this.elStGraph.getContext('2d') : null;
    this.elStBodiesTotal = document.getElementById('st-bodies-total');
    this.elStBodiesAwake = document.getElementById('st-bodies-awake');
    this.elStBodiesSleep = document.getElementById('st-bodies-sleep');
    this.elStDrawCalls = document.getElementById('st-draw-calls');
    this.btnSalvo10 = document.getElementById('btn-salvo-10');

    this.telemetryVisible = false;
    this._fpsHistory = new Array(56).fill(60);
    this._telemetryAccumSec = 0;
    this._telemetryFrames = 0;

    // Панель Босса Уровня 4
    this.elBossDuelHud = document.getElementById('boss-duel-hud');
    this.elBossShieldBadge = document.getElementById('boss-shield-badge');
    this.elBossHpText = document.getElementById('boss-hp-text');
    this.elBossHpBar = document.getElementById('boss-hp-bar');
    this.elBossShieldBar = document.getElementById('boss-shield-bar');
    this.elPlayerHullCard = document.getElementById('player-hull-card');
    this.elPlayerHpText = document.getElementById('player-hp-text');
    this.elPlayerHpBar = document.getElementById('player-hp-bar');

    // Элементы рельса и Тактического Slow-Mo
    this.btnRailLeft = document.getElementById('btn-rail-left');
    this.btnRailRight = document.getElementById('btn-rail-right');
    this.btnTacticalSlowMo = document.getElementById('btn-tactical-slowmo');
    this.elSlowMoChargeFill = document.getElementById('slowmo-charge-fill');
    this.elSlowMoBtnLabel = document.getElementById('slowmo-btn-label');
    this.elSlowMoVignette = document.getElementById('slowmo-vignette');
    this.elSlowMoBadge = document.getElementById('slowmo-badge');

    this.powerSlider = document.getElementById('power-slider');
    this.powerPercent = document.getElementById('power-percent');
    this.powerVelocity = document.getElementById('power-velocity');
    this.btnPowerDown = document.getElementById('btn-power-down');
    this.btnPowerUp = document.getElementById('btn-power-up');
    this.btnFireNow = document.getElementById('btn-fire-now');

    this.elEventFeed = document.getElementById('event-feed');
    this.elClusterHint = document.getElementById('cluster-flight-hint');

    // Модальное окно победы / поражения
    this.elVictoryOverlay = document.getElementById('victory-overlay');
    this.elVictoryModalCard = document.getElementById('victory-modal-card');
    this.elVictoryTitle = document.getElementById('victory-title');
    this.elVictoryReason = document.getElementById('victory-reason');
    this.elVictoryLevelName = document.getElementById('victory-level-name');
    this.elVLabelReactors = document.getElementById('v-label-reactors');
    this.elVStatDestruction = document.getElementById('v-stat-destruction');
    this.elVStatReactors = document.getElementById('v-stat-reactors');
    this.elVStatShots = document.getElementById('v-stat-shots');
    this.elVStatRank = document.getElementById('v-stat-rank');
    this.btnNextLevel = document.getElementById('btn-next-level');
    this.btnContinuePlay = document.getElementById('btn-continue-play');
    this.btnReplayLevel = document.getElementById('btn-replay-level');

    this._lastPct = -1;
    this._lastAliveReactors = -1;
    this._lastTotalReactors = -1;
    this._lastShots = -1;
    this._isDefeatScreen = false;

    this._bindEvents();
  }

  _bindRailButton(btn, dir) {
    let downTime = 0;
    const stopHold = () => {
      btn.classList.remove('holding');
      this.cb.onRailHold(0);
    };

    btn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      downTime = performance.now();
      btn.classList.add('holding');
      this.cb.onRailHold(dir);
    });

    btn.addEventListener('pointerup', () => {
      const heldMs = performance.now() - downTime;
      stopHold();
      if (heldMs < 140) {
        this.cb.onRailStep(dir);
      }
    });

    btn.addEventListener('pointerleave', stopHold);
    btn.addEventListener('pointercancel', stopHold);
  }

  _bindEvents() {
    this.levelBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.level);
        this.cb.onSelectLevel(idx);
      });
    });

    if (this.btnStressMode) {
      this.btnStressMode.addEventListener('click', () => {
        this.cb.onSelectLevel(Number(this.btnStressMode.dataset.level));
      });
    }

    if (this.btnToggleTelemetry) {
      this.btnToggleTelemetry.addEventListener('click', () => {
        this.cb.onToggleTelemetry();
      });
    }

    if (this.btnSalvo10) {
      this.btnSalvo10.addEventListener('click', () => {
        this.cb.onSalvo10();
      });
    }

    this.weaponCards.forEach((card) => {
      card.addEventListener('click', () => {
        this.cb.onSelectWeapon(card.dataset.weapon);
      });
    });

    this.btnResetLevel.addEventListener('click', () => this.cb.onResetLevel());
    this.btnResetCamera.addEventListener('click', () => this.cb.onResetCamera());
    this.btnToggleSound.addEventListener('click', () => this.cb.onToggleSound());

    this._bindRailButton(this.btnRailLeft, -1);
    this._bindRailButton(this.btnRailRight, 1);

    this.btnTacticalSlowMo.addEventListener('click', () => {
      this.cb.onToggleTacticalSlowMo();
    });

    this.powerSlider.addEventListener('input', () => {
      this.cb.onChangePower(Number(this.powerSlider.value));
    });
    this.btnPowerDown.addEventListener('click', () => {
      this.cb.onChangePower(Number(this.powerSlider.value) - 5);
    });
    this.btnPowerUp.addEventListener('click', () => {
      this.cb.onChangePower(Number(this.powerSlider.value) + 5);
    });

    this.btnFireNow.addEventListener('click', () => this.cb.onFireButton());

    this.btnNextLevel.addEventListener('click', () => {
      if (this._isDefeatScreen) {
        this.cb.onResetLevel();
      } else {
        this.cb.onNextLevel();
      }
    });
    this.btnContinuePlay.addEventListener('click', () => this.hideVictory());
    this.btnReplayLevel.addEventListener('click', () => this.cb.onResetLevel());
  }

  setActiveLevel(levelIndex, { hasBoss = false, isStressTest = false } = {}) {
    this.levelBtns.forEach((btn) => {
      btn.classList.toggle('active', Number(btn.dataset.level) === levelIndex);
    });
    if (this.btnStressMode) {
      this.btnStressMode.classList.toggle('active', isStressTest);
    }

    this.elBossDuelHud.classList.toggle('hidden', !hasBoss);
    this.elLabelReactorsKind.textContent = hasBoss ? 'ГЕН. ЩИТА' : 'РЕАКТОРЫ';
    this.elEventFeed.style.top = hasBoss ? '124px' : '72px';

    // В режиме «Стресс-тест: 500 блоков» автоматически открываем живую панель телеметрии
    this.setTelemetryVisible(isStressTest);
  }

  setTelemetryVisible(visible) {
    this.telemetryVisible = Boolean(visible);
    if (this.elStressPanel) {
      this.elStressPanel.classList.toggle('hidden', !this.telemetryVisible);
    }
    if (this.btnToggleTelemetry) {
      this.btnToggleTelemetry.classList.toggle('active-sound', this.telemetryVisible);
    }
    if (this.telemetryVisible) {
      this._drawFpsGraph();
    }
  }

  toggleTelemetryVisible() {
    this.setTelemetryVisible(!this.telemetryVisible);
    return this.telemetryVisible;
  }

  updatePerformanceTelemetry(realFrameSec, bodyStats, drawCalls) {
    if (realFrameSec > 0 && realFrameSec < 0.5) {
      this._telemetryAccumSec += realFrameSec;
      this._telemetryFrames++;
    }

    if (!this.telemetryVisible) return;

    // Обновляем цифры и график ~8 раз в секунду для чёткой читаемости tabular-nums без мерцания
    if (this._telemetryAccumSec < 0.12 && this._telemetryFrames > 1) {
      // Мгновенно синхронизируем счётчик активных/спящих тел при спавне и залпе
      this.elStBodiesTotal.textContent = String(bodyStats.totalBodies);
      this.elStBodiesAwake.textContent = String(bodyStats.awakeBodies);
      this.elStBodiesSleep.textContent = String(bodyStats.sleepingBodies);
      this.elStDrawCalls.textContent = String(drawCalls);
      return;
    }

    const avgSec =
      this._telemetryFrames > 0 ? this._telemetryAccumSec / this._telemetryFrames : 1 / 60;
    this._telemetryAccumSec = 0;
    this._telemetryFrames = 0;

    const fps = Math.min(144, Math.max(1, Math.round(1 / Math.max(0.001, avgSec))));
    const frameMs = (avgSec * 1000).toFixed(1);

    this.elStFpsVal.textContent = String(fps);
    this.elStFpsVal.classList.remove('fps-green', 'fps-yellow', 'fps-red');
    if (fps >= 55) {
      this.elStFpsVal.classList.add('fps-green');
    } else if (fps >= 35) {
      this.elStFpsVal.classList.add('fps-yellow');
    } else {
      this.elStFpsVal.classList.add('fps-red');
    }

    this.elStMsVal.textContent = `${frameMs} мс`;
    this.elStBodiesTotal.textContent = String(bodyStats.totalBodies);
    this.elStBodiesAwake.textContent = String(bodyStats.awakeBodies);
    this.elStBodiesSleep.textContent = String(bodyStats.sleepingBodies);
    this.elStDrawCalls.textContent = String(drawCalls);

    this._fpsHistory.push(fps);
    if (this._fpsHistory.length > 56) {
      this._fpsHistory.shift();
    }
    this._drawFpsGraph();
  }

  _drawFpsGraph() {
    const ctx = this.stGraphCtx;
    if (!ctx) return;
    const w = this.elStGraph.width;
    const h = this.elStGraph.height;

    ctx.clearRect(0, 0, w, h);

    // Опорные линии 55 FPS и 35 FPS
    const y55 = h - Math.min(1, 55 / 68) * (h - 6) - 3;
    const y35 = h - Math.min(1, 35 / 68) * (h - 6) - 3;
    ctx.strokeStyle = 'rgba(24, 242, 165, 0.2)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, y55);
    ctx.lineTo(w, y55);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(255, 176, 32, 0.18)';
    ctx.beginPath();
    ctx.moveTo(0, y35);
    ctx.lineTo(w, y35);
    ctx.stroke();

    const len = this._fpsHistory.length;
    const barStep = w / len;
    const barW = Math.max(2, barStep - 1.2);

    for (let i = 0; i < len; i++) {
      const val = this._fpsHistory[i];
      const norm = Math.min(1, Math.max(0.06, val / 68));
      const bh = norm * (h - 6);
      const bx = i * barStep;
      const by = h - bh - 2;

      if (val >= 55) ctx.fillStyle = '#18f2a5';
      else if (val >= 35) ctx.fillStyle = '#ffb020';
      else ctx.fillStyle = '#ff2a55';

      ctx.fillRect(bx, by, barW, bh);
    }
  }

  setActiveWeapon(weaponId) {
    this.weaponCards.forEach((card) => {
      card.classList.toggle('active', card.dataset.weapon === weaponId);
    });
  }

  setPowerDisplay(percent, speedMetersPerSec) {
    this.powerSlider.value = String(percent);
    this.powerPercent.textContent = `${percent}%`;
    this.powerVelocity.textContent = `${Math.round(speedMetersPerSec)} м/с`;
  }

  setSoundEnabled(enabled) {
    this.btnToggleSound.classList.toggle('active-sound', enabled);
    this.btnToggleSound.setAttribute('aria-pressed', String(enabled));
    this.iconSoundOn.classList.toggle('hidden', !enabled);
    this.iconSoundOff.classList.toggle('hidden', enabled);
  }

  setClusterFlightHint(visible) {
    this.elClusterHint.classList.toggle('hidden', !visible);
  }

  flashPlayerDamage() {
    this.elPlayerHullCard.classList.add('damaged-flash');
    setTimeout(() => {
      this.elPlayerHullCard.classList.remove('damaged-flash');
    }, 360);
  }

  updateBossDuelHud({ bossHp, bossMaxHp, shieldPercent, aliveGenerators, totalGenerators, playerHp }) {
    const hpPct = Math.max(0, Math.min(100, (bossHp / Math.max(1, bossMaxHp)) * 100));
    this.elBossHpText.textContent = `${bossHp} / ${bossMaxHp}`;
    this.elBossHpBar.style.width = `${hpPct}%`;
    this.elBossShieldBar.style.width = `${shieldPercent}%`;

    if (shieldPercent > 0) {
      this.elBossShieldBadge.textContent = `ЩИТ ${shieldPercent}% [${aliveGenerators}/${totalGenerators}]`;
      this.elBossShieldBadge.classList.remove('broken');
    } else {
      this.elBossShieldBadge.textContent = 'ЩИТ СНЯТ!';
      this.elBossShieldBadge.classList.add('broken');
    }

    const pPct = Math.max(0, Math.min(100, playerHp));
    this.elPlayerHpText.textContent = `${pPct}%`;
    this.elPlayerHpBar.style.width = `${pPct}%`;
    this.elPlayerHpBar.classList.toggle('low', pPct <= 40);
  }

  updateSlowMoHud(slowState) {
    const pct = Math.max(0, Math.min(100, Math.round(slowState.chargeFraction * 100)));
    this.elSlowMoChargeFill.style.width = `${pct}%`;

    this.btnTacticalSlowMo.classList.toggle('active', slowState.tacticalActive);
    this.btnTacticalSlowMo.classList.toggle('cooldown', !slowState.tacticalReady && !slowState.tacticalActive);

    if (slowState.tacticalActive) {
      this.elSlowMoBtnLabel.textContent = `SLOW-MO ${slowState.scale.toFixed(2)}×`;
    } else if (!slowState.tacticalReady) {
      this.elSlowMoBtnLabel.textContent = `ЗАРЯД ${slowState.tacticalCooldownLeft.toFixed(1)} С`;
    } else {
      this.elSlowMoBtnLabel.textContent = 'ТАКТ. SLOW-MO';
    }

    this.elSlowMoVignette.classList.toggle('hidden', !slowState.isSlowMo);
    if (slowState.isSlowMo) {
      this.elSlowMoBadge.textContent = `BULLET-TIME · ${slowState.scale.toFixed(2)}×`;
    }
  }

  updateTelemetry({ destructionPercent, aliveReactors, totalReactors, shots }) {
    if (destructionPercent !== this._lastPct) {
      this._lastPct = destructionPercent;
      this.elDestructionVal.textContent = `${destructionPercent}%`;
      this.elDestructionBar.style.width = `${destructionPercent}%`;
      this.elDestructionBar.classList.toggle('goal-reached', destructionPercent >= 85);
    }

    if (aliveReactors !== this._lastAliveReactors || totalReactors !== this._lastTotalReactors) {
      if (totalReactors !== this._lastTotalReactors) {
        this.elReactorPips.innerHTML = '';
        // Для уровней с <= 6 реакторами рисуем индикаторные точки, для 21 реактора Мега-Башни — компактный счётчик
        if (totalReactors <= 6) {
          for (let i = 0; i < totalReactors; i++) {
            const pip = document.createElement('span');
            pip.className = 'reactor-pip';
            this.elReactorPips.appendChild(pip);
          }
        }
      }
      this._lastAliveReactors = aliveReactors;
      this._lastTotalReactors = totalReactors;
      this.elReactorsVal.textContent = `${aliveReactors} / ${totalReactors}`;

      const pips = this.elReactorPips.children;
      for (let i = 0; i < pips.length; i++) {
        pips[i].classList.toggle('destroyed', i >= aliveReactors);
      }
    }

    if (shots !== this._lastShots) {
      this._lastShots = shots;
      this.elShotsVal.textContent = String(shots);
    }
  }

  clearToasts() {
    this.elEventFeed.innerHTML = '';
  }

  showToast(text, variant = 'crimson') {
    while (this.elEventFeed.children.length >= 2) {
      this.elEventFeed.removeChild(this.elEventFeed.firstChild);
    }
    const item = document.createElement('div');
    item.className = `event-toast ${variant}`;
    item.textContent = text;
    this.elEventFeed.appendChild(item);

    setTimeout(() => {
      if (item.parentNode === this.elEventFeed) {
        this.elEventFeed.removeChild(item);
      }
    }, 2400);
  }

  showVictory({
    levelBlueprint,
    isLastLevel,
    destructionPercent,
    destroyedReactors,
    totalReactors,
    shots,
    allReactorsDestroyed,
    isBossLevel = false,
    playerHp = 100,
  }) {
    this._isDefeatScreen = false;
    this.elVictoryModalCard.classList.remove('defeat-mode');

    if (isBossLevel) {
      this.elVictoryReason.textContent = '3D-БОСС «СТРАЖ-ТУРЕЛЬ» УНИЧТОЖЕН';
      this.elVictoryTitle.textContent = 'БАСТИОН ПОВЕРЖЕН';
      this.elVLabelReactors.textContent = 'БРОНЯ ОРУДИЯ';
      this.elVStatReactors.textContent = `${playerHp}%`;
    } else if (levelBlueprint.isStressTest) {
      this.elVictoryReason.textContent = 'КРАШ-ТЕСТ 500 БЛОКОВ ЗАВЕРШЁН';
      this.elVictoryTitle.textContent = 'МЕГА-БАШНЯ ОБРУШЕНА';
      this.elVLabelReactors.textContent = 'РЕАКТОРЫ';
      this.elVStatReactors.textContent = `${destroyedReactors} / ${totalReactors}`;
    } else {
      this.elVictoryReason.textContent = allReactorsDestroyed
        ? 'ВСЕ ЯДРА-РЕАКТОРЫ ДЕТОНИРОВАЛИ'
        : 'КРИТИЧЕСКОЕ РАЗРУШЕНИЕ КРЕПОСТИ (≥ 85%)';
      this.elVictoryTitle.textContent = 'СЕКТОР ЗАЧИЩЕН';
      this.elVLabelReactors.textContent = 'РЕАКТОРЫ';
      this.elVStatReactors.textContent = `${destroyedReactors} / ${totalReactors}`;
    }

    this.elVictoryLevelName.textContent = levelBlueprint.fullTitle;
    this.elVStatDestruction.textContent = `${destructionPercent}%`;
    this.elVStatShots.textContent = String(shots);

    let rank = 'B';
    const parShots = levelBlueprint.isStressTest ? 10 : isBossLevel ? 5 : totalReactors <= 2 ? 2 : 3;
    if (shots <= parShots && (!isBossLevel || playerHp >= 75)) {
      rank = 'S';
    } else if (shots <= parShots + 4) {
      rank = 'A';
    }
    this.elVStatRank.textContent = rank;

    this.btnContinuePlay.classList.remove('hidden');
    this.btnNextLevel.textContent = isLastLevel
      ? 'Вернуться на Уровень 1 →'
      : 'Следующий уровень →';
    this.btnReplayLevel.textContent = isBossLevel
      ? 'Мгновенный реванш (R)'
      : levelBlueprint.isStressTest
        ? 'Новый стресс-тест (R)'
        : 'Повторить (R)';

    this.elVictoryOverlay.classList.remove('hidden');
  }

  showDefeat({ levelBlueprint, destructionPercent, bossHp, bossMaxHp, shots }) {
    this._isDefeatScreen = true;
    this.elVictoryModalCard.classList.add('defeat-mode');

    this.elVictoryReason.textContent = 'ОСАДНОЕ ОРУДИЕ ВЫВЕДЕНО ИЗ СТРОЯ';
    this.elVictoryTitle.textContent = 'ДУЭЛЬ ПРОИГРАНА';
    this.elVictoryLevelName.textContent = levelBlueprint.fullTitle;

    this.elVStatDestruction.textContent = `${destructionPercent}%`;
    this.elVLabelReactors.textContent = 'HP БОССА';
    this.elVStatReactors.textContent = `${bossHp}/${bossMaxHp}`;
    this.elVStatShots.textContent = String(shots);
    this.elVStatRank.textContent = '—';

    this.btnNextLevel.textContent = 'Мгновенный реванш (R) →';
    this.btnContinuePlay.classList.add('hidden');
    this.btnReplayLevel.textContent = 'Сбросить уровень (R)';

    this.elVictoryOverlay.classList.remove('hidden');
  }

  hideVictory() {
    this.elVictoryOverlay.classList.add('hidden');
  }

  isVictoryVisible() {
    return !this.elVictoryOverlay.classList.contains('hidden');
  }

  isDefeatMode() {
    return this._isDefeatScreen;
  }
}
