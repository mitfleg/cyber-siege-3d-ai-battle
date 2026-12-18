// Архитектурные чертежи 3 уровней-крепостей с математически точным опиранием без пересечений

class BlueprintBuilder {
  constructor(meta) {
    this.meta = meta;
    this.blocks = [];
  }

  add({ type, cx, bottomY, cz, sx, sy, sz, variant = 'default' }) {
    this.blocks.push({
      type,
      cx,
      cy: bottomY + sy / 2,
      cz,
      bottomY,
      sx,
      sy,
      sz,
      variant,
    });
    return bottomY + sy;
  }

  build() {
    const eps = 0.002;
    for (let i = 0; i < this.blocks.length; i++) {
      const a = this.blocks[i];
      for (let j = i + 1; j < this.blocks.length; j++) {
        const b = this.blocks[j];
        const ox = Math.min(a.cx + a.sx / 2, b.cx + b.sx / 2) - Math.max(a.cx - a.sx / 2, b.cx - b.sx / 2);
        const oy = Math.min(a.cy + a.sy / 2, b.cy + b.sy / 2) - Math.max(a.cy - a.sy / 2, b.cy - b.sy / 2);
        const oz = Math.min(a.cz + a.sz / 2, b.cz + b.sz / 2) - Math.max(a.cz - a.sz / 2, b.cz - b.sz / 2);
        if (ox > eps && oy > eps && oz > eps) {
          console.error(`Overlap detected in ${this.meta.fullTitle} between block #${i} and #${j}`, { a, b, ox, oy, oz });
        }
      }
    }
    return {
      ...this.meta,
      blocks: this.blocks,
    };
  }
}

// ============================================================================
// УРОВЕНЬ 1 · «Аванпост»
// Двухъярусная крепость с опорными колоннами, балками, стеклянными витражами и 2 реакторами
// ============================================================================
function buildLevel1() {
  const b = new BlueprintBuilder({
    id: 0,
    code: '01',
    name: 'Аванпост',
    fullTitle: 'Уровень 1 · «Аванпост»',
    description: 'Двухъярусный кибер-бастион с бетонными опорами, витражами и 2 реакторами',
  });

  // --- ЯРУС 1 (y = 0 .. 3.2) ---
  const pillarXs = [-5.4, -1.8, 1.8, 5.4];
  for (const x of pillarXs) {
    b.add({ type: 'concrete', cx: x, bottomY: 0, cz: 0, sx: 1.25, sy: 3.2, sz: 1.8 });
  }

  // Тыльные стабилизирующие контрфорсы
  for (const x of [-5.4, 5.4]) {
    b.add({ type: 'concrete', cx: x, bottomY: 0, cz: -2.3, sx: 1.2, sy: 3.2, sz: 1.2, variant: 'dark' });
  }
  b.add({ type: 'metal', cx: 0, bottomY: 0, cz: -2.3, sx: 8.8, sy: 0.6, sz: 1.1 });
  b.add({ type: 'glass', cx: -2.4, bottomY: 0.6, cz: -2.3, sx: 3.4, sy: 2.5, sz: 0.24, variant: 'cyan' });
  b.add({ type: 'glass', cx: 2.4, bottomY: 0.6, cz: -2.3, sx: 3.4, sy: 2.5, sz: 0.24, variant: 'cyan' });

  // Передние низкие бронеблоки бруствера
  for (const x of [-3.6, 3.6]) {
    b.add({ type: 'concrete', cx: x, bottomY: 0, cz: 2.1, sx: 1.7, sy: 1.15, sz: 0.9, variant: 'dark' });
  }

  // 3 больших неоновых стеклянных витража между колоннами 1-го яруса
  b.add({ type: 'glass', cx: -3.6, bottomY: 0, cz: 0, sx: 2.15, sy: 3.12, sz: 0.28, variant: 'cyan' });
  b.add({ type: 'glass', cx: 0.0, bottomY: 0, cz: 0, sx: 2.15, sy: 3.12, sz: 0.28, variant: 'magenta' });
  b.add({ type: 'glass', cx: 3.6, bottomY: 0, cz: 0, sx: 2.15, sy: 3.12, sz: 0.28, variant: 'cyan' });

  // Металлические балки перекрытия 1-го яруса (y = 3.2 .. 3.8)
  b.add({ type: 'metal', cx: -3.6, bottomY: 3.2, cz: 0, sx: 4.95, sy: 0.6, sz: 1.9 });
  b.add({ type: 'metal', cx: 3.6, bottomY: 3.2, cz: 0, sx: 4.95, sy: 0.6, sz: 1.9 });
  b.add({ type: 'metal', cx: 0, bottomY: 3.2, cz: -2.3, sx: 12.0, sy: 0.6, sz: 1.15 });

  // --- ЯРУС 2 (y = 3.8 .. 6.5) ---
  // 2 Красных ядра-реактора в левом и правом отсеках 2-го яруса
  b.add({ type: 'reactor', cx: -3.6, bottomY: 3.8, cz: -0.05, sx: 1.25, sy: 1.4, sz: 1.25 });
  b.add({ type: 'reactor', cx: 3.6, bottomY: 3.8, cz: -0.05, sx: 1.25, sy: 1.4, sz: 1.25 });

  // Опорные колонны 2-го яруса
  for (const x of [-5.35, -1.85, 1.85, 5.35]) {
    b.add({ type: 'concrete', cx: x, bottomY: 3.8, cz: 0, sx: 1.05, sy: 2.7, sz: 1.5 });
  }

  // Передние витражи-экраны перед реакторами
  b.add({ type: 'glass', cx: -3.6, bottomY: 3.8, cz: 0.78, sx: 2.1, sy: 2.62, sz: 0.2, variant: 'magenta' });
  b.add({ type: 'glass', cx: 3.6, bottomY: 3.8, cz: 0.78, sx: 2.1, sy: 2.62, sz: 0.2, variant: 'magenta' });

  // Металлические балки крыши 2-го яруса (y = 6.5 .. 7.05)
  b.add({ type: 'metal', cx: -3.6, bottomY: 6.5, cz: 0, sx: 4.7, sy: 0.55, sz: 1.55 });
  b.add({ type: 'metal', cx: 3.6, bottomY: 6.5, cz: 0, sx: 4.7, sy: 0.55, sz: 1.55 });

  // Верхний центральный мостик-парапет и витражная корона (y = 7.05 .. 9.7)
  b.add({ type: 'metal', cx: 0, bottomY: 7.05, cz: 0, sx: 5.4, sy: 0.5, sz: 1.35 });
  b.add({ type: 'concrete', cx: -1.85, bottomY: 7.55, cz: 0, sx: 0.95, sy: 1.7, sz: 1.15, variant: 'dark' });
  b.add({ type: 'concrete', cx: 1.85, bottomY: 7.55, cz: 0, sx: 0.95, sy: 1.7, sz: 1.15, variant: 'dark' });
  b.add({ type: 'glass', cx: 0, bottomY: 7.55, cz: 0, sx: 2.4, sy: 1.62, sz: 0.26, variant: 'cyan' });
  b.add({ type: 'metal', cx: 0, bottomY: 9.25, cz: 0, sx: 4.8, sy: 0.45, sz: 1.2 });

  return b.build();
}

// ============================================================================
// УРОВЕНЬ 2 · «Кристальный купол»
// Высокая башня со стеклянными галереями, навесными мостами и 3 защищёнными реакторами
// ============================================================================
function buildLevel2() {
  const b = new BlueprintBuilder({
    id: 1,
    code: '02',
    name: 'Кристальный купол',
    fullTitle: 'Уровень 2 · «Кристальный купол»',
    description: 'Высокая башня со стеклянными галереями, навесными мостами и 3 реакторами',
  });

  // --- ЦЕНТРАЛЬНЫЙ АТРИУМ БАШНИ: ЯРУС 1 (y = 0 .. 3.8) ---
  const cCols1 = [
    [-2.3, -1.45], [2.3, -1.45],
    [-2.3, 1.45], [2.3, 1.45],
  ];
  for (const [cx, cz] of cCols1) {
    b.add({ type: 'concrete', cx, bottomY: 0, cz, sx: 1.25, sy: 3.8, sz: 1.25 });
  }

  // Защищённый центральный Реактор #1 внутри кристального атриума
  b.add({ type: 'concrete', cx: 0, bottomY: 0, cz: 0, sx: 1.8, sy: 0.6, sz: 1.8, variant: 'dark' });
  b.add({ type: 'reactor', cx: 0, bottomY: 0.6, cz: 0, sx: 1.35, sy: 1.5, sz: 1.35 });

  // Стеклянные галереи вокруг центрального реактора
  b.add({ type: 'glass', cx: 0, bottomY: 0, cz: 1.48, sx: 3.0, sy: 3.72, sz: 0.24, variant: 'cyan' });
  b.add({ type: 'glass', cx: 0, bottomY: 0, cz: -1.48, sx: 3.0, sy: 3.72, sz: 0.24, variant: 'cyan' });
  b.add({ type: 'glass', cx: -2.3, bottomY: 0, cz: 0, sx: 0.24, sy: 3.72, sz: 1.4, variant: 'magenta' });
  b.add({ type: 'glass', cx: 2.3, bottomY: 0, cz: 0, sx: 0.24, sy: 3.72, sz: 1.4, variant: 'magenta' });

  // Монолитное стальное перекрытие центрального яруса 1 (y = 3.8 .. 4.4, x ∈ [-3.1, 3.1])
  b.add({ type: 'metal', cx: 0, bottomY: 3.8, cz: 0, sx: 6.2, sy: 0.6, sz: 4.15 });

  // --- БОКОВЫЕ ПИЛОНЫ И НАВЕСНЫЕ МОСТЫ (x = ±7.7) ---
  for (const side of [-1, 1]) {
    const px = side * 7.7;
    // Две высокие бетонные опоры пилона (y = 0 .. 4.4)
    b.add({ type: 'concrete', cx: px, bottomY: 0, cz: -1.1, sx: 1.25, sy: 4.4, sz: 1.25, variant: 'dark' });
    b.add({ type: 'concrete', cx: px, bottomY: 0, cz: 1.1, sx: 1.25, sy: 4.4, sz: 1.25, variant: 'dark' });
    b.add({ type: 'glass', cx: px, bottomY: 0, cz: 0, sx: 0.26, sy: 4.32, sz: 0.82, variant: 'cyan' });

    // НАВЕСНОЙ МОСТ (y = 4.4 .. 4.95): опирается внутренним краем на центральную плиту (x = ±2.65..3.1) и внешним на пилон (x = ±7.7..8.25)
    // По оси Z мост имеет sz = 1.5, чтобы проходить чисто между колоннами яруса 2 (cz = ±1.4)
    const bridgeX = side * 5.45;
    b.add({ type: 'metal', cx: bridgeX, bottomY: 4.4, cz: 0, sx: 5.6, sy: 0.55, sz: 1.52 });

    // Защищённые Реакторы #2 и #3 на навесных мостах (y = 4.95)
    b.add({ type: 'reactor', cx: bridgeX, bottomY: 4.95, cz: 0, sx: 1.2, sy: 1.35, sz: 1.04 });

    // Симметричные арочные стойки навесного моста + стеклянные экраны + верхняя балка моста
    b.add({ type: 'concrete', cx: side * 3.3, bottomY: 4.95, cz: 0, sx: 0.85, sy: 2.25, sz: 1.35 });
    b.add({ type: 'concrete', cx: side * 7.6, bottomY: 4.95, cz: 0, sx: 0.95, sy: 2.25, sz: 1.35 });
    b.add({ type: 'glass', cx: bridgeX, bottomY: 4.95, cz: 0.66, sx: 2.8, sy: 2.16, sz: 0.16, variant: 'magenta' });
    b.add({ type: 'glass', cx: bridgeX, bottomY: 4.95, cz: -0.66, sx: 2.8, sy: 2.16, sz: 0.16, variant: 'cyan' });
    b.add({ type: 'metal', cx: bridgeX, bottomY: 7.2, cz: 0, sx: 5.3, sy: 0.45, sz: 1.4 });
  }

  // --- ЦЕНТРАЛЬНАЯ БАШНЯ: ЯРУС 2 — СТЕКЛЯННАЯ ГАЛЕРЕЯ (y = 4.4 .. 7.7) ---
  for (const [cx, cz] of [[-2.0, -1.4], [2.0, -1.4], [-2.0, 1.4], [2.0, 1.4]]) {
    b.add({ type: 'concrete', cx, bottomY: 4.4, cz, sx: 1.0, sy: 3.3, sz: 1.0 });
  }
  b.add({ type: 'glass', cx: 0, bottomY: 4.4, cz: 1.4, sx: 2.75, sy: 3.22, sz: 0.22, variant: 'cyan' });
  b.add({ type: 'glass', cx: 0, bottomY: 4.4, cz: -1.4, sx: 2.75, sy: 3.22, sz: 0.22, variant: 'cyan' });
  b.add({ type: 'glass', cx: 0, bottomY: 4.4, cz: 0, sx: 2.6, sy: 3.22, sz: 0.24, variant: 'magenta' });

  // Перекрытие яруса 2 (y = 7.7 .. 8.25)
  b.add({ type: 'metal', cx: 0, bottomY: 7.7, cz: 0, sx: 5.1, sy: 0.55, sz: 3.85 });

  // --- ЯРУС 3 — ВЕРХНЯЯ КРИСТАЛЬНАЯ ГАЛЕРЕЯ (y = 8.25 .. 11.05) ---
  for (const [cx, cz] of [[-1.65, -1.05], [1.65, -1.05], [-1.65, 1.05], [1.65, 1.05]]) {
    b.add({ type: 'concrete', cx, bottomY: 8.25, cz, sx: 0.9, sy: 2.8, sz: 0.9 });
  }
  b.add({ type: 'glass', cx: 0, bottomY: 8.25, cz: 1.05, sx: 2.15, sy: 2.72, sz: 0.22, variant: 'magenta' });
  b.add({ type: 'glass', cx: 0, bottomY: 8.25, cz: -1.05, sx: 2.15, sy: 2.72, sz: 0.22, variant: 'magenta' });
  b.add({ type: 'glass', cx: -1.65, bottomY: 8.25, cz: 0, sx: 0.22, sy: 2.72, sz: 1.0, variant: 'cyan' });
  b.add({ type: 'glass', cx: 1.65, bottomY: 8.25, cz: 0, sx: 0.22, sy: 2.72, sz: 1.0, variant: 'cyan' });

  // --- КРИСТАЛЬНЫЙ КУПОЛ (y = 11.05 .. 14.75) ---
  b.add({ type: 'metal', cx: 0, bottomY: 11.05, cz: 0, sx: 4.3, sy: 0.5, sz: 3.1 });
  b.add({ type: 'concrete', cx: -1.25, bottomY: 11.55, cz: 0, sx: 0.75, sy: 1.6, sz: 1.6, variant: 'dark' });
  b.add({ type: 'concrete', cx: 1.25, bottomY: 11.55, cz: 0, sx: 0.75, sy: 1.6, sz: 1.6, variant: 'dark' });
  b.add({ type: 'glass', cx: 0, bottomY: 11.55, cz: 0.62, sx: 1.55, sy: 1.52, sz: 0.36, variant: 'cyan' });
  b.add({ type: 'glass', cx: 0, bottomY: 11.55, cz: -0.62, sx: 1.55, sy: 1.52, sz: 0.36, variant: 'cyan' });
  b.add({ type: 'metal', cx: 0, bottomY: 13.15, cz: 0, sx: 3.3, sy: 0.45, sz: 1.8 });
  b.add({ type: 'glass', cx: 0, bottomY: 13.6, cz: 0, sx: 1.5, sy: 1.15, sz: 0.85, variant: 'magenta' });

  return b.build();
}

// ============================================================================
// УРОВЕНЬ 3 · «Цитадель Реакторов»
// Массивный многосекционный комплекс с каскадной цепью из 5 реакторов для цепной детонации
// ============================================================================
function buildLevel3() {
  const b = new BlueprintBuilder({
    id: 2,
    code: '03',
    name: 'Цитадель Реакторов',
    fullTitle: 'Уровень 3 · «Цитадель Реакторов»',
    description: 'Массивный многосекционный комплекс с каскадной цепью из 5 реакторов',
  });

  // --- 1. ЦЕНТРАЛЬНАЯ ЦИТАДЕЛЬ (x ∈ [-2.75, 2.75]) ---
  for (const [cx, cz] of [[-2.0, -1.4], [2.0, -1.4], [-2.0, 1.4], [2.0, 1.4]]) {
    b.add({ type: 'concrete', cx, bottomY: 0, cz, sx: 1.3, sy: 3.2, sz: 1.3 });
  }
  b.add({ type: 'concrete', cx: 0, bottomY: 0, cz: -1.4, sx: 2.5, sy: 3.2, sz: 1.1, variant: 'dark' });
  b.add({ type: 'glass', cx: 0, bottomY: 0, cz: 1.4, sx: 2.5, sy: 3.12, sz: 0.26, variant: 'cyan' });

  // Монолитное перекрытие яруса 1 центральной секции (y = 3.2 .. 3.8, x ∈ [-2.85, 2.85])
  b.add({ type: 'metal', cx: 0, bottomY: 3.2, cz: 0, sx: 5.7, sy: 0.6, sz: 4.1 });

  // Ярус 2 центральной секции (y = 3.8 .. 5.6)
  for (const [cx, cz] of [[-1.9, -1.25], [1.9, -1.25], [-1.9, 1.25], [1.9, 1.25]]) {
    b.add({ type: 'concrete', cx, bottomY: 3.8, cz, sx: 1.05, sy: 1.8, sz: 1.05 });
  }
  b.add({ type: 'glass', cx: 0, bottomY: 3.8, cz: 1.25, sx: 2.55, sy: 1.72, sz: 0.24, variant: 'magenta' });
  b.add({ type: 'glass', cx: 0, bottomY: 3.8, cz: -1.25, sx: 2.55, sy: 1.72, sz: 0.24, variant: 'cyan' });

  // Платформа Главного Реактора #3 (y = 5.6 .. 6.15)
  b.add({ type: 'metal', cx: 0, bottomY: 5.6, cz: 0, sx: 4.9, sy: 0.55, sz: 3.5 });

  // ГЛАВНЫЙ ЦЕНТРАЛЬНЫЙ РЕАКТОР #3 (y = 6.15)
  b.add({ type: 'reactor', cx: 0, bottomY: 6.15, cz: 0, sx: 1.4, sy: 1.55, sz: 1.4 });

  // Купол-бастион над центральным реактором (y = 6.15 .. 11.55)
  for (const [cx, cz] of [[-1.85, -1.1], [1.85, -1.1], [-1.85, 1.1], [1.85, 1.1]]) {
    b.add({ type: 'concrete', cx, bottomY: 6.15, cz, sx: 0.95, sy: 2.7, sz: 0.95 });
  }
  b.add({ type: 'glass', cx: 0, bottomY: 6.15, cz: 1.15, sx: 2.55, sy: 2.62, sz: 0.22, variant: 'magenta' });
  b.add({ type: 'metal', cx: 0, bottomY: 8.85, cz: 0, sx: 4.7, sy: 0.55, sz: 3.2 });
  b.add({ type: 'concrete', cx: -1.5, bottomY: 9.4, cz: 0, sx: 0.9, sy: 1.7, sz: 1.4, variant: 'dark' });
  b.add({ type: 'concrete', cx: 1.5, bottomY: 9.4, cz: 0, sx: 0.9, sy: 1.7, sz: 1.4, variant: 'dark' });
  b.add({ type: 'glass', cx: 0, bottomY: 9.4, cz: 0, sx: 1.9, sy: 1.62, sz: 0.28, variant: 'cyan' });
  b.add({ type: 'metal', cx: 0, bottomY: 11.1, cz: 0, sx: 4.0, sy: 0.45, sz: 1.6 });

  // --- 2. ВНУТРЕННИЕ ПРОМЕЖУТОЧНЫЕ СЕКЦИИ КАСКАДА (x = ±4.1, Реакторы #2 и #4) ---
  for (const side of [-1, 1]) {
    // Опоры промежуточной галереи (y = 0 .. 3.8)
    b.add({ type: 'concrete', cx: side * 5.3, bottomY: 0, cz: -0.9, sx: 1.2, sy: 3.8, sz: 1.2 });
    b.add({ type: 'concrete', cx: side * 5.3, bottomY: 0, cz: 1.3, sx: 1.2, sy: 3.8, sz: 1.2 });
    b.add({ type: 'glass', cx: side * 4.0, bottomY: 0, cz: 1.3, sx: 1.15, sy: 3.1, sz: 0.24, variant: 'cyan' });

    // Мостовой настил промежуточной секции (y = 3.8 .. 4.35), опирающийся на x=±2.55..2.85 и x=±5.3..5.9
    const midX = side * 4.22;
    b.add({ type: 'metal', cx: midX, bottomY: 3.8, cz: 0.2, sx: 3.35, sy: 0.55, sz: 3.3 });

    // РЕАКТОРЫ #2 и #4 КАСКАДА (x = ±4.1, y = 4.35, z = 0.2)
    b.add({ type: 'reactor', cx: side * 4.1, bottomY: 4.35, cz: 0.2, sx: 1.28, sy: 1.45, sz: 1.28 });

    // Двухстоечный портал каскадного отсека + крыша (симметричная опора центра тяжести)
    b.add({ type: 'concrete', cx: side * 2.95, bottomY: 4.35, cz: 0.2, sx: 0.72, sy: 2.4, sz: 1.65, variant: 'dark' });
    b.add({ type: 'concrete', cx: side * 5.4, bottomY: 4.35, cz: 0.2, sx: 0.88, sy: 2.4, sz: 1.65, variant: 'dark' });
    b.add({ type: 'glass', cx: side * 4.15, bottomY: 4.35, cz: 1.42, sx: 1.55, sy: 2.32, sz: 0.2, variant: 'magenta' });
    b.add({ type: 'metal', cx: side * 4.18, bottomY: 6.75, cz: 0.2, sx: 3.25, sy: 0.48, sz: 2.2 });
  }

  // --- 3. ФЛАНГОВЫЕ БАСТИОНЫ (x = ±7.8, Реакторы #1 и #5) ---
  for (const side of [-1, 1]) {
    const wx = side * 7.8;
    // Тяжёлый бетонный постамент фланга (y = 0 .. 2.0)
    b.add({ type: 'concrete', cx: side * 6.7, bottomY: 0, cz: 0.55, sx: 1.15, sy: 2.0, sz: 2.6, variant: 'dark' });
    b.add({ type: 'concrete', cx: side * 8.9, bottomY: 0, cz: 0.55, sx: 1.15, sy: 2.0, sz: 2.6, variant: 'dark' });
    b.add({ type: 'glass', cx: wx, bottomY: 0, cz: 1.52, sx: 0.85, sy: 1.92, sz: 0.22, variant: 'cyan' });

    // Металлическая плита фланга (y = 2.0 .. 2.55)
    b.add({ type: 'metal', cx: wx, bottomY: 2.0, cz: 0.55, sx: 3.45, sy: 0.55, sz: 2.7 });

    // ФЛАНГОВЫЕ РЕАКТОРЫ #1 и #5 КАСКАДА (x = ±7.75, y = 2.55, z = 0.55)
    b.add({ type: 'reactor', cx: side * 7.75, bottomY: 2.55, cz: 0.55, sx: 1.28, sy: 1.45, sz: 1.28 });

    // Двухстоечный бронекожух флангового бастиона + крыша
    b.add({ type: 'concrete', cx: side * 6.55, bottomY: 2.55, cz: 0.55, sx: 0.72, sy: 2.35, sz: 2.0, variant: 'dark' });
    b.add({ type: 'concrete', cx: side * 9.0, bottomY: 2.55, cz: 0.55, sx: 0.88, sy: 2.35, sz: 2.0, variant: 'dark' });
    b.add({ type: 'glass', cx: side * 7.75, bottomY: 2.55, cz: 1.65, sx: 1.55, sy: 2.26, sz: 0.2, variant: 'cyan' });
    b.add({ type: 'metal', cx: wx, bottomY: 4.9, cz: 0.55, sx: 3.3, sy: 0.48, sz: 2.25 });
  }

  return b.build();
}

// ============================================================================
// УРОВЕНЬ 4 · «Бастион Стража»
// Укреплённая многоярусная цитадель с 4 генераторами щита (реакторами) и живым 3D-Боссом на вершине
// ============================================================================
function buildLevel4() {
  const b = new BlueprintBuilder({
    id: 3,
    code: '04',
    name: 'Бастион Стража',
    fullTitle: 'Уровень 4 · «Бастион Стража»',
    description: 'Многоярусная цитадель с 4 генераторами щита и боевым 3D-Боссом «Страж-Турель»',
    hasBoss: true,
    bossMount: {
      cx: 0,
      bottomY: 7.45,
      cz: 0,
      sx: 2.3,
      sy: 2.2,
      sz: 2.1,
    },
  });

  // --- 1. ЦЕНТРАЛЬНЫЙ ПЬЕДЕСТАЛ СТРАЖА (x ∈ [-2.8, 2.8]) ---
  // Ярус 1 (y = 0 .. 3.4)
  for (const [cx, cz] of [[-2.05, -1.4], [2.05, -1.4], [-2.05, 1.4], [2.05, 1.4]]) {
    b.add({ type: 'concrete', cx, bottomY: 0, cz, sx: 1.3, sy: 3.4, sz: 1.3 });
  }
  b.add({ type: 'concrete', cx: 0, bottomY: 0, cz: -1.4, sx: 2.6, sy: 3.4, sz: 1.1, variant: 'dark' });
  b.add({ type: 'glass', cx: 0, bottomY: 0, cz: 1.4, sx: 2.6, sy: 3.32, sz: 0.28, variant: 'cyan' });

  // Стальное перекрытие 1-го яруса (y = 3.4 .. 4.0)
  b.add({ type: 'metal', cx: 0, bottomY: 3.4, cz: 0, sx: 5.6, sy: 0.6, sz: 4.1 });

  // Ярус 2 центральной башни (y = 4.0 .. 6.8)
  for (const [cx, cz] of [[-1.9, -1.25], [1.9, -1.25], [-1.9, 1.25], [1.9, 1.25]]) {
    b.add({ type: 'concrete', cx, bottomY: 4.0, cz, sx: 1.1, sy: 2.8, sz: 1.1 });
  }
  b.add({ type: 'glass', cx: 0, bottomY: 4.0, cz: 1.25, sx: 2.5, sy: 2.72, sz: 0.24, variant: 'magenta' });
  b.add({ type: 'glass', cx: 0, bottomY: 4.0, cz: -1.25, sx: 2.5, sy: 2.72, sz: 0.24, variant: 'cyan' });

  // Верхняя бронеплатформа трона Босса (y = 6.8 .. 7.45)
  b.add({ type: 'metal', cx: 0, bottomY: 6.8, cz: 0, sx: 5.0, sy: 0.65, sz: 3.7 });

  // Угловые зубцы-парапеты вокруг платформы Босса (оставляют свободным центр 2.3x2.1)
  for (const [cx, cz] of [[-2.05, -1.42], [2.05, -1.42], [-2.05, 1.42], [2.05, 1.42]]) {
    b.add({ type: 'concrete', cx, bottomY: 7.45, cz, sx: 0.72, sy: 0.85, sz: 0.72, variant: 'dark' });
  }

  // --- 2. ВЕРХНИЕ ПЛЕЧЕВЫЕ ОТСЕКИ ГЕНЕРАТОРОВ ЩИТА (x = ±4.2, Генераторы #1 и #2) ---
  for (const side of [-1, 1]) {
    b.add({ type: 'concrete', cx: side * 5.3, bottomY: 0, cz: -0.9, sx: 1.2, sy: 4.0, sz: 1.2 });
    b.add({ type: 'concrete', cx: side * 5.3, bottomY: 0, cz: 1.15, sx: 1.2, sy: 4.0, sz: 1.2 });
    b.add({ type: 'glass', cx: side * 4.0, bottomY: 0, cz: 1.15, sx: 1.15, sy: 3.3, sz: 0.24, variant: 'cyan' });

    // Настил плечевого отсека (y = 4.0 .. 4.55)
    b.add({ type: 'metal', cx: side * 4.22, bottomY: 4.0, cz: 0.12, sx: 3.35, sy: 0.55, sz: 3.2 });

    // ГЕНЕРАТОРЫ ЩИТА #1 и #2 (Реакторы 2-го яруса)
    b.add({ type: 'reactor', cx: side * 4.15, bottomY: 4.55, cz: 0.12, sx: 1.28, sy: 1.45, sz: 1.28 });

    // Защитный портал плечевого генератора
    b.add({ type: 'concrete', cx: side * 2.98, bottomY: 4.55, cz: 0.12, sx: 0.72, sy: 2.35, sz: 1.6, variant: 'dark' });
    b.add({ type: 'concrete', cx: side * 5.42, bottomY: 4.55, cz: 0.12, sx: 0.86, sy: 2.35, sz: 1.6, variant: 'dark' });
    b.add({ type: 'glass', cx: side * 4.18, bottomY: 4.55, cz: 1.32, sx: 1.5, sy: 2.26, sz: 0.2, variant: 'magenta' });
    b.add({ type: 'metal', cx: side * 4.2, bottomY: 6.9, cz: 0.12, sx: 3.25, sy: 0.48, sz: 2.1 });
  }

  // --- 3. НИЖНИЕ БАСТИОНЫ ОСНОВАНИЯ (x = ±7.85, Генераторы #3 и #4) ---
  for (const side of [-1, 1]) {
    const wx = side * 7.85;
    b.add({ type: 'concrete', cx: side * 6.75, bottomY: 0, cz: 0.5, sx: 1.15, sy: 2.1, sz: 2.5, variant: 'dark' });
    b.add({ type: 'concrete', cx: side * 8.95, bottomY: 0, cz: 0.5, sx: 1.15, sy: 2.1, sz: 2.5, variant: 'dark' });
    b.add({ type: 'glass', cx: wx, bottomY: 0, cz: 1.46, sx: 0.85, sy: 2.02, sz: 0.22, variant: 'cyan' });

    // Плита флангового бункера (y = 2.1 .. 2.65)
    b.add({ type: 'metal', cx: wx, bottomY: 2.1, cz: 0.5, sx: 3.4, sy: 0.55, sz: 2.6 });

    // ГЕНЕРАТОРЫ ЩИТА #3 и #4 (Реакторы основания)
    b.add({ type: 'reactor', cx: side * 7.82, bottomY: 2.65, cz: 0.5, sx: 1.28, sy: 1.45, sz: 1.28 });

    // Бронекожух нижнего генератора щита
    b.add({ type: 'concrete', cx: side * 6.62, bottomY: 2.65, cz: 0.5, sx: 0.72, sy: 2.3, sz: 1.95, variant: 'dark' });
    b.add({ type: 'concrete', cx: side * 9.05, bottomY: 2.65, cz: 0.5, sx: 0.86, sy: 2.3, sz: 1.95, variant: 'dark' });
    b.add({ type: 'glass', cx: side * 7.82, bottomY: 2.65, cz: 1.58, sx: 1.5, sy: 2.22, sz: 0.2, variant: 'cyan' });
    b.add({ type: 'metal', cx: wx, bottomY: 4.95, cz: 0.5, sx: 3.3, sy: 0.48, sz: 2.2 });
  }

  return b.build();
}

// ============================================================================
// СТРЕСС-ТЕСТ · «Мега-Башня: 500 блоков»
// 9-ярусная мега-цитадель ровно из 500 отдельных активных физических 3D-блоков
// с несущими бетонными колоннами, межэтажными балками, стеклянными фасадами и вертикальной цепью из 21 реактора
// ============================================================================
function buildStressTest500() {
  const b = new BlueprintBuilder({
    id: 4,
    code: '500',
    name: 'Стресс-тест: 500',
    fullTitle: 'Стресс-тест · «Мега-Башня: 500 блоков»',
    description: '9-ярусная мега-башня ровно из 500 физических твёрдых тел с цепью из 21 реактора',
    isStressTest: true,
    useInstancedRendering: true,
  });

  const colH = 1.85;
  const beamH = 0.45;
  const storyH = colH + beamH; // 2.30 м на этаж
  const zLines = [-2.6, 0.0, 2.6];

  // --- 1. ШИРОКИЙ БАЗОВЫЙ КОРПУС: ЭТАЖИ 1..6 (6 этажей × 66 блоков = 396 блоков) ---
  const wideColXs = [-10.5, -7.5, -4.5, -1.5, 1.5, 4.5, 7.5, 10.5];
  const wideBayXs = [-9.0, -6.0, -3.0, 0.0, 3.0, 6.0, 9.0];

  for (let f = 0; f < 6; f++) {
    const y0 = f * storyH;
    // Плавное облегчение толщины верхних колонн для идеального равновесия многоэтажной конструкции
    const colW = f < 3 ? 0.96 : 0.92;

    // 24 несущие бетонные колонны (8 × 3)
    for (const cx of wideColXs) {
      for (const cz of zLines) {
        b.add({
          type: 'concrete',
          cx,
          bottomY: y0,
          cz,
          sx: colW,
          sy: colH,
          sz: colW,
          variant: (f + Math.round(Math.abs(cx))) % 2 === 0 ? 'default' : 'dark',
        });
      }
    }

    // 14 фасадных панелей неонового стекла (7 спереди + 7 сзади)
    for (const cz of [-2.6, 2.6]) {
      for (let bi = 0; bi < wideBayXs.length; bi++) {
        b.add({
          type: 'glass',
          cx: wideBayXs[bi],
          bottomY: y0,
          cz,
          sx: 1.84,
          sy: colH - 0.08,
          sz: 0.22,
          variant: (f + bi) % 2 === 0 ? 'cyan' : 'magenta',
        });
      }
    }

    // 7 внутренних блоков ядра вдоль оси z = 0 (вертикальная и боковая сеть реакторов)
    b.add({ type: 'glass', cx: -9.0, bottomY: y0, cz: 0, sx: 1.78, sy: colH - 0.08, sz: 0.24, variant: 'cyan' });
    b.add({ type: 'glass', cx: 9.0, bottomY: y0, cz: 0, sx: 1.78, sy: colH - 0.08, sz: 0.24, variant: 'cyan' });

    if (f % 2 === 0) {
      b.add({ type: 'reactor', cx: -6.0, bottomY: y0, cz: 0, sx: 1.15, sy: 1.32, sz: 0.9 });
      b.add({ type: 'glass', cx: -3.0, bottomY: y0, cz: 0, sx: 1.76, sy: colH - 0.08, sz: 0.24, variant: 'magenta' });
      b.add({ type: 'glass', cx: 3.0, bottomY: y0, cz: 0, sx: 1.76, sy: colH - 0.08, sz: 0.24, variant: 'magenta' });
      b.add({ type: 'reactor', cx: 6.0, bottomY: y0, cz: 0, sx: 1.15, sy: 1.32, sz: 0.9 });
    } else {
      b.add({ type: 'concrete', cx: -6.0, bottomY: y0, cz: 0, sx: 1.28, sy: colH - 0.08, sz: 0.88, variant: 'dark' });
      b.add({ type: 'reactor', cx: -3.0, bottomY: y0, cz: 0, sx: 1.15, sy: 1.32, sz: 0.9 });
      b.add({ type: 'reactor', cx: 3.0, bottomY: y0, cz: 0, sx: 1.15, sy: 1.32, sz: 0.9 });
      b.add({ type: 'concrete', cx: 6.0, bottomY: y0, cz: 0, sx: 1.28, sy: colH - 0.08, sz: 0.88, variant: 'dark' });
    }
    // Центральный реактор вертикального ствола на каждом этаже
    b.add({ type: 'reactor', cx: 0.0, bottomY: y0, cz: 0, sx: 1.18, sy: 1.35, sz: 0.92 });

    // 21 строго симметричная межэтажная металлическая балка (7 пролётов × 3 линии Z)
    const beamY = y0 + colH;
    for (const cz of zLines) {
      for (const bx of wideBayXs) {
        b.add({
          type: 'metal',
          cx: bx,
          bottomY: beamY,
          cz,
          sx: 2.92,
          sy: beamH,
          sz: 1.0,
        });
      }
    }
  }

  // --- 2. ВЕРХНИЙ ЯРУС: ЭТАЖИ 7..8 (2 этажа × 46 блоков = 92 блока) ---
  const midColXs = [-7.5, -4.5, -1.5, 1.5, 4.5, 7.5];
  const midBayXs = [-6.0, -3.0, 0.0, 3.0, 6.0];

  for (let f = 6; f < 8; f++) {
    const y0 = f * storyH;

    // 18 бетонных колонн (6 × 3)
    for (const cx of midColXs) {
      for (const cz of zLines) {
        b.add({
          type: 'concrete',
          cx,
          bottomY: y0,
          cz,
          sx: 0.9,
          sy: colH,
          sz: 0.9,
          variant: f % 2 === 0 ? 'default' : 'dark',
        });
      }
    }

    // 10 фасадных стеклянных панелей (5 спереди + 5 сзади)
    for (const cz of [-2.6, 2.6]) {
      for (let bi = 0; bi < midBayXs.length; bi++) {
        b.add({
          type: 'glass',
          cx: midBayXs[bi],
          bottomY: y0,
          cz,
          sx: 1.84,
          sy: colH - 0.08,
          sz: 0.22,
          variant: (f + bi) % 2 === 0 ? 'magenta' : 'cyan',
        });
      }
    }

    // 3 блока ядра (центральный реактор + 2 витража)
    b.add({ type: 'glass', cx: -3.0, bottomY: y0, cz: 0, sx: 1.75, sy: colH - 0.08, sz: 0.24, variant: 'magenta' });
    b.add({ type: 'reactor', cx: 0.0, bottomY: y0, cz: 0, sx: 1.16, sy: 1.34, sz: 0.9 });
    b.add({ type: 'glass', cx: 3.0, bottomY: y0, cz: 0, sx: 1.75, sy: colH - 0.08, sz: 0.24, variant: 'magenta' });

    // 15 межэтажных металлических балок (5 пролётов × 3 линии Z)
    const beamY = y0 + colH;
    for (const cz of zLines) {
      for (const bx of midBayXs) {
        b.add({
          type: 'metal',
          cx: bx,
          bottomY: beamY,
          cz,
          sx: 2.92,
          sy: beamH,
          sz: 0.98,
        });
      }
    }
  }

  // --- 3. ЦЕНТРАЛЬНАЯ КОРОНА 9-ГО ЭТАЖА (12 блоков -> ИТОГО РОВНО 500 БЛОКОВ) ---
  const topY = 8 * storyH; // 18.40 м
  for (const cx of [-1.5, 1.5]) {
    for (const cz of zLines) {
      b.add({ type: 'concrete', cx, bottomY: topY, cz, sx: 0.88, sy: colH, sz: 0.88, variant: 'dark' });
    }
  }
  b.add({ type: 'glass', cx: 0, bottomY: topY, cz: 2.6, sx: 1.8, sy: colH - 0.08, sz: 0.22, variant: 'cyan' });
  b.add({ type: 'glass', cx: 0, bottomY: topY, cz: -2.6, sx: 1.8, sy: colH - 0.08, sz: 0.22, variant: 'cyan' });
  b.add({ type: 'reactor', cx: 0, bottomY: topY, cz: 0, sx: 1.18, sy: 1.36, sz: 0.9 });

  const crownBeamY = topY + colH;
  for (const cz of zLines) {
    b.add({ type: 'metal', cx: 0, bottomY: crownBeamY, cz, sx: 2.92, sy: beamH, sz: 0.96 });
  }

  const built = b.build();
  if (built.blocks.length !== 500) {
    console.error(`Expected exactly 500 blocks in Stress Test, got ${built.blocks.length}`);
  }
  return built;
}

export const LEVELS = [buildLevel1(), buildLevel2(), buildLevel3(), buildLevel4(), buildStressTest500()];
