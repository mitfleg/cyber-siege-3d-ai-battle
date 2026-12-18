// Контроллер кинематографического Bullet-Time и ручного Тактического Slow-Mo

export class TimeScaleController {
  constructor({ onSlowMoStart, onSlowMoEnd } = {}) {
    this.onSlowMoStart = onSlowMoStart || (() => {});
    this.onSlowMoEnd = onSlowMoEnd || (() => {});

    this.scale = 1.0;

    // Автоматический кинематографический Bullet-Time (реакторы, щит и криты Босса)
    this.autoTimer = 0;
    this.autoDuration = 1.22;
    this.autoTargetScale = 0.22;

    // Ручной «Тактический Slow-Mo» (Shift / кнопка в HUD)
    this.tacticalActive = false;
    this.tacticalTimer = 0;
    this.tacticalMaxDuration = 2.4;
    this.tacticalTargetScale = 0.24;
    this.tacticalCooldown = 0;
    this.tacticalMaxCooldown = 5.5;

    this._wasSlow = false;
  }

  reset() {
    this.scale = 1.0;
    this.autoTimer = 0;
    this.tacticalActive = false;
    this.tacticalTimer = 0;
    this.tacticalCooldown = 0;
    this._wasSlow = false;
  }

  // Запуск кинематографического Bullet-Time (~0.22x на ~1.2 с с плавным возвратом)
  triggerAuto(targetScale = 0.22, duration = 1.22) {
    const wasIdle = this.autoTimer <= 0 && !this.tacticalActive;
    this.autoTargetScale = Math.min(this.autoTimer > 0 ? this.autoTargetScale : 1, targetScale);
    this.autoDuration = Math.max(0.5, duration);
    this.autoTimer = Math.max(this.autoTimer, this.autoDuration);
    if (wasIdle) {
      this.onSlowMoStart('auto');
    }
  }

  // Переключение ручного «Тактического Slow-Mo» по клавише Shift или кнопке HUD
  toggleTactical() {
    if (this.tacticalActive) {
      // Досрочное выключение сохраняет часть оставшегося заряда
      const usedFraction = 1 - this.tacticalTimer / this.tacticalMaxDuration;
      this.tacticalActive = false;
      this.tacticalTimer = 0;
      this.tacticalCooldown = Math.max(1.4, this.tacticalMaxCooldown * Math.min(1, usedFraction + 0.25));
      if (this.autoTimer <= 0) {
        this.onSlowMoEnd();
      }
      return false;
    }

    if (this.tacticalCooldown > 0) {
      return false;
    }

    const wasIdle = this.autoTimer <= 0;
    this.tacticalActive = true;
    this.tacticalTimer = this.tacticalMaxDuration;
    if (wasIdle) {
      this.onSlowMoStart('tactical');
    }
    return true;
  }

  // Обновление в реальном времени (rawDt не масштабируется!)
  update(rawDt) {
    // 1. Авто Bullet-Time с удержанием ~0.22x и плавным кубическим выходом к 1.0x
    let autoScale = 1.0;
    if (this.autoTimer > 0) {
      this.autoTimer = Math.max(0, this.autoTimer - rawDt);
      const elapsed = this.autoDuration - this.autoTimer;
      const rampIn = 0.07;
      const rampOut = 0.44;

      if (elapsed < rampIn) {
        const u = elapsed / rampIn;
        autoScale = 1.0 + (this.autoTargetScale - 1.0) * u;
      } else if (this.autoTimer < rampOut) {
        const u = 1 - this.autoTimer / rampOut;
        const ease = u * u * (3 - 2 * u);
        autoScale = this.autoTargetScale + (1.0 - this.autoTargetScale) * ease;
      } else {
        autoScale = this.autoTargetScale;
      }
    }

    // 2. Ручной Тактический Slow-Mo + перезарядка
    let manualScale = 1.0;
    if (this.tacticalActive) {
      this.tacticalTimer -= rawDt;
      if (this.tacticalTimer <= 0) {
        this.tacticalActive = false;
        this.tacticalTimer = 0;
        this.tacticalCooldown = this.tacticalMaxCooldown;
      } else if (this.tacticalTimer < 0.32) {
        const u = 1 - this.tacticalTimer / 0.32;
        manualScale = this.tacticalTargetScale + (1.0 - this.tacticalTargetScale) * (u * u);
      } else {
        manualScale = this.tacticalTargetScale;
      }
    } else if (this.tacticalCooldown > 0) {
      this.tacticalCooldown = Math.max(0, this.tacticalCooldown - rawDt);
    }

    this.scale = Math.max(0.16, Math.min(autoScale, manualScale));

    const isSlowNow = this.scale < 0.85;
    if (this._wasSlow && !isSlowNow && !this.tacticalActive && this.autoTimer <= 0) {
      this.onSlowMoEnd();
    }
    this._wasSlow = isSlowNow;

    return rawDt * this.scale;
  }

  getHudState() {
    let chargeFraction = 1.0;
    if (this.tacticalActive) {
      chargeFraction = Math.max(0, this.tacticalTimer / this.tacticalMaxDuration);
    } else if (this.tacticalCooldown > 0) {
      chargeFraction = 1 - this.tacticalCooldown / this.tacticalMaxCooldown;
    }

    return {
      scale: this.scale,
      isSlowMo: this.scale < 0.88,
      tacticalActive: this.tacticalActive,
      tacticalReady: !this.tacticalActive && this.tacticalCooldown <= 0,
      tacticalCooldownLeft: this.tacticalCooldown,
      chargeFraction,
    };
  }
}
