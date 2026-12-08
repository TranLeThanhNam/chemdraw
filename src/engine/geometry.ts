import { ACS_1996, INTERACTION } from '../core/constants';
import {
  AlignMode,
  Atom,
  Bond,
  BondOrder,
  ChemicalBracket,
  ChemicalSymbol,
  MechanismArrow,
  MolecularGraph,
  Point,
  ReactionArrow,
  RingToolType,
  SelectionState,
  TextBox,
  ViewportState,
} from '../core/types';
import { getFormattedAtomDisplay } from './chemistry';

let idCounter = 1;

export function createId(prefix: string): string {
  idCounter += 1;
  return `${prefix}_${Date.now().toString(36)}_${idCounter.toString(36)}`;
}

export function createEmptyGraph(): MolecularGraph {
  return {
    atoms: {},
    bonds: {},
    texts: {},
    reactionArrows: {},
    mechanismArrows: {},
    symbols: {},
    brackets: {},
  };
}

export function cloneGraph(graph: MolecularGraph): MolecularGraph {
  const atoms: Record<string, Atom> = {};
  const bonds: Record<string, Bond> = {};
  const texts: Record<string, TextBox> = {};
  const reactionArrows: Record<string, ReactionArrow> = {};
  const mechanismArrows: Record<string, MechanismArrow> = {};
  const symbols: Record<string, ChemicalSymbol> = {};
  const brackets: Record<string, ChemicalBracket> = {};

  for (const key of Object.keys(graph.atoms)) {
    atoms[key] = { ...graph.atoms[key] };
  }
  for (const key of Object.keys(graph.bonds)) {
    bonds[key] = { ...graph.bonds[key] };
  }
  for (const key of Object.keys(graph.texts)) {
    texts[key] = { ...graph.texts[key] };
  }
  for (const key of Object.keys(graph.reactionArrows || {})) {
    const a = graph.reactionArrows[key];
    reactionArrows[key] = {
      ...a,
      start: { ...a.start },
      end: { ...a.end },
    };
  }
  for (const key of Object.keys(graph.mechanismArrows || {})) {
    const m = graph.mechanismArrows[key];
    mechanismArrows[key] = {
      ...m,
      tail: { ...m.tail },
      head: { ...m.head },
      control: { ...m.control },
    };
  }
  for (const key of Object.keys(graph.symbols || {})) {
    symbols[key] = { ...graph.symbols[key] };
  }
  for (const key of Object.keys(graph.brackets || {})) {
    brackets[key] = { ...graph.brackets[key] };
  }

  return {
    atoms,
    bonds,
    texts,
    reactionArrows,
    mechanismArrows,
    symbols,
    brackets,
  };
}

export function screenToWorld(screenPt: Point, viewport: ViewportState): Point {
  return {
    x: (screenPt.x - viewport.panX) / viewport.zoom,
    y: (screenPt.y - viewport.panY) / viewport.zoom,
  };
}

export function worldToScreen(worldPt: Point, viewport: ViewportState): Point {
  return {
    x: worldPt.x * viewport.zoom + viewport.panX,
    y: worldPt.y * viewport.zoom + viewport.panY,
  };
}

export function distance(a: Point, b: Point): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

export function pointToSegmentDistance(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return distance(p, a);
  let t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

export function normalizeAngle(rad: number): number {
  let a = rad;
  while (a <= -Math.PI) a += 2 * Math.PI;
  while (a > Math.PI) a -= 2 * Math.PI;
  return a;
}

export function snapToAngle30(
  origin: Point,
  cursor: Point,
  bondLength: number = ACS_1996.BOND_LENGTH
): { point: Point; angleRad: number } {
  const dx = cursor.x - origin.x;
  const dy = cursor.y - origin.y;
  const rawAngle = dx === 0 && dy === 0 ? -Math.PI / 6 : Math.atan2(dy, dx);
  const step = INTERACTION.SNAP_ANGLE_RAD;
  const snappedAngle = Math.round(rawAngle / step) * step;
  return {
    point: {
      x: origin.x + Math.cos(snappedAngle) * bondLength,
      y: origin.y + Math.sin(snappedAngle) * bondLength,
    },
    angleRad: snappedAngle,
  };
}

/**
 * Bắt góc bội số 15° kèm độ dài tự do cho mũi tên phản ứng (giữ Shift để xoay tự do hoàn toàn).
 */
export function snapArrowEndpoint(
  origin: Point,
  cursor: Point,
  freeAngle: boolean = false
): Point {
  const dx = cursor.x - origin.x;
  const dy = cursor.y - origin.y;
  const len = Math.max(24, Math.hypot(dx, dy));
  if (freeAngle) {
    return { x: cursor.x, y: cursor.y };
  }
  const rawAngle = Math.atan2(dy, dx);
  const step = INTERACTION.ARROW_SNAP_ANGLE_RAD;
  const snapped = Math.round(rawAngle / step) * step;
  return {
    x: origin.x + Math.cos(snapped) * len,
    y: origin.y + Math.sin(snapped) * len,
  };
}

export function getAtomNeighbors(
  atomId: string,
  graph: MolecularGraph
): Array<{ atom: Atom; bond: Bond }> {
  const result: Array<{ atom: Atom; bond: Bond }> = [];
  for (const bond of Object.values(graph.bonds)) {
    if (bond.from === atomId && graph.atoms[bond.to]) {
      result.push({ atom: graph.atoms[bond.to], bond });
    } else if (bond.to === atomId && graph.atoms[bond.from]) {
      result.push({ atom: graph.atoms[bond.from], bond });
    }
  }
  return result;
}

export function findExistingBond(
  atomA: string,
  atomB: string,
  bonds: Record<string, Bond>
): Bond | null {
  for (const bond of Object.values(bonds)) {
    if (
      (bond.from === atomA && bond.to === atomB) ||
      (bond.from === atomB && bond.to === atomA)
    ) {
      return bond;
    }
  }
  return null;
}

export function computeDefaultSproutPoint(
  atomId: string,
  graph: MolecularGraph,
  bondLength: number = ACS_1996.BOND_LENGTH,
  newBondOrder: BondOrder = 1
): Point {
  const atom = graph.atoms[atomId];
  if (!atom) return { x: 0, y: 0 };

  const neighbors = getAtomNeighbors(atomId, graph);

  if (neighbors.length === 0) {
    const angle = -Math.PI / 6;
    return {
      x: atom.x + Math.cos(angle) * bondLength,
      y: atom.y + Math.sin(angle) * bondLength,
    };
  }

  if (neighbors.length === 1) {
    const nb = neighbors[0].atom;
    const existingOrder = neighbors[0].bond.order;
    const inAngle = Math.atan2(atom.y - nb.y, atom.x - nb.x);

    if (newBondOrder === 3 || existingOrder === 3) {
      return {
        x: atom.x + Math.cos(inAngle) * bondLength,
        y: atom.y + Math.sin(inAngle) * bondLength,
      };
    }

    const candA = inAngle + Math.PI / 3;
    const candB = inAngle - Math.PI / 3;
    const ptA: Point = {
      x: atom.x + Math.cos(candA) * bondLength,
      y: atom.y + Math.sin(candA) * bondLength,
    };
    const ptB: Point = {
      x: atom.x + Math.cos(candB) * bondLength,
      y: atom.y + Math.sin(candB) * bondLength,
    };

    const grandNeighbors = getAtomNeighbors(nb.id, graph).filter(
      (g) => g.atom.id !== atomId
    );
    if (grandNeighbors.length > 0) {
      const gp = grandNeighbors[0].atom;
      return distance(ptA, gp) >= distance(ptB, gp) ? ptA : ptB;
    }

    const horizScoreA = Math.abs(Math.sin(candA));
    const horizScoreB = Math.abs(Math.sin(candB));
    if (Math.abs(horizScoreA - horizScoreB) > 0.05) {
      return horizScoreA < horizScoreB ? ptA : ptB;
    }
    return ptA.x >= ptB.x ? ptA : ptB;
  }

  const outAngles = neighbors
    .map((n) => normalizeAngle(Math.atan2(n.atom.y - atom.y, n.atom.x - atom.x)))
    .sort((a, b) => a - b);

  let maxGap = -1;
  let bestBisector = -Math.PI / 6;
  for (let i = 0; i < outAngles.length; i++) {
    const a1 = outAngles[i];
    const a2 =
      i + 1 < outAngles.length ? outAngles[i + 1] : outAngles[0] + 2 * Math.PI;
    const gap = a2 - a1;
    if (gap > maxGap) {
      maxGap = gap;
      bestBisector = a1 + gap / 2;
    }
  }

  return {
    x: atom.x + Math.cos(bestBisector) * bondLength,
    y: atom.y + Math.sin(bestBisector) * bondLength,
  };
}

/**
 * Tìm góc trống rộng nhất quanh nguyên tử (tránh liên kết và các cặp e / điện tích đã đặt trước đó).
 */
export function computeBestSymbolAngleForAtom(
  atomId: string,
  graph: MolecularGraph
): number {
  const atom = graph.atoms[atomId];
  if (!atom) return -Math.PI / 2;

  const occupied: number[] = [];
  for (const nb of getAtomNeighbors(atomId, graph)) {
    occupied.push(
      normalizeAngle(Math.atan2(nb.atom.y - atom.y, nb.atom.x - atom.x))
    );
  }
  for (const sym of Object.values(graph.symbols || {})) {
    if (sym.anchorAtomId === atomId) {
      occupied.push(normalizeAngle(sym.angleRad));
    }
  }

  if (occupied.length === 0) return -Math.PI / 2;
  if (occupied.length === 1) {
    return normalizeAngle(occupied[0] + Math.PI);
  }

  occupied.sort((a, b) => a - b);
  let maxGap = -1;
  let bestAngle = -Math.PI / 2;
  for (let i = 0; i < occupied.length; i++) {
    const a1 = occupied[i];
    const a2 =
      i + 1 < occupied.length ? occupied[i + 1] : occupied[0] + 2 * Math.PI;
    const gap = a2 - a1;
    if (gap > maxGap) {
      maxGap = gap;
      bestAngle = a1 + gap / 2;
    }
  }
  return normalizeAngle(bestAngle);
}

export function computeSymbolWorldPosition(
  sym: ChemicalSymbol,
  graph: MolecularGraph
): Point {
  if (sym.anchorAtomId && graph.atoms[sym.anchorAtomId]) {
    const a = graph.atoms[sym.anchorAtomId];
    return {
      x: a.x + Math.cos(sym.angleRad) * sym.offsetDist,
      y: a.y + Math.sin(sym.angleRad) * sym.offsetDist,
    };
  }
  return { x: sym.x, y: sym.y };
}

export function findNearestAtom(
  pt: Point,
  atoms: Record<string, Atom>,
  radius: number = INTERACTION.MERGE_HIT_RADIUS,
  excludeId?: string
): Atom | null {
  let best: Atom | null = null;
  let bestDist = radius;
  for (const atom of Object.values(atoms)) {
    if (excludeId && atom.id === excludeId) continue;
    const d = distance(pt, atom);
    if (d <= bestDist) {
      bestDist = d;
      best = atom;
    }
  }
  return best;
}

export function findNearestBond(
  pt: Point,
  graph: MolecularGraph,
  tolerance: number = INTERACTION.BOND_HIT_TOLERANCE
): Bond | null {
  let best: Bond | null = null;
  let bestDist = tolerance;
  for (const bond of Object.values(graph.bonds)) {
    const a = graph.atoms[bond.from];
    const b = graph.atoms[bond.to];
    if (!a || !b) continue;
    if (
      distance(pt, a) < INTERACTION.MERGE_HIT_RADIUS * 0.85 ||
      distance(pt, b) < INTERACTION.MERGE_HIT_RADIUS * 0.85
    ) {
      continue;
    }
    const d = pointToSegmentDistance(pt, a, b);
    if (d <= bestDist) {
      bestDist = d;
      best = bond;
    }
  }
  return best;
}

export function estimateTextBoxBounds(tb: TextBox): {
  x: number;
  y: number;
  width: number;
  height: number;
} {
  const lines = (tb.text || ' ').split('\n');
  const maxChars = Math.max(2, ...lines.map((l) => l.length));
  const width = maxChars * (ACS_1996.FONT_SIZE * 0.62) + 10;
  const height = lines.length * (ACS_1996.FONT_SIZE * 1.35) + 6;
  return {
    x: tb.x - 4,
    y: tb.y - ACS_1996.FONT_SIZE,
    width,
    height,
  };
}

export function findNearestText(
  pt: Point,
  texts: Record<string, TextBox>
): TextBox | null {
  for (const tb of Object.values(texts)) {
    const b = estimateTextBoxBounds(tb);
    if (
      pt.x >= b.x - INTERACTION.TEXT_HIT_PADDING &&
      pt.x <= b.x + b.width + INTERACTION.TEXT_HIT_PADDING &&
      pt.y >= b.y - INTERACTION.TEXT_HIT_PADDING &&
      pt.y <= b.y + b.height + INTERACTION.TEXT_HIT_PADDING
    ) {
      return tb;
    }
  }
  return null;
}

export function findNearestReactionArrow(
  pt: Point,
  arrows: Record<string, ReactionArrow>,
  tolerance: number = 8
): ReactionArrow | null {
  let best: ReactionArrow | null = null;
  let bestDist = tolerance;
  for (const arr of Object.values(arrows || {})) {
    const d = pointToSegmentDistance(pt, arr.start, arr.end);
    if (d <= bestDist) {
      bestDist = d;
      best = arr;
    }
  }
  return best;
}

export function evaluateQuadraticBezier(
  p0: Point,
  p1: Point,
  p2: Point,
  t: number
): Point {
  const mt = 1 - t;
  return {
    x: mt * mt * p0.x + 2 * mt * t * p1.x + t * t * p2.x,
    y: mt * mt * p0.y + 2 * mt * t * p1.y + t * t * p2.y,
  };
}

/**
 * Điểm neo đỉnh cong thực tế trên đường Bézier tại t = 0.5 (B(0.5) = 0.25*P0 + 0.5*P1 + 0.25*P2).
 */
export function computeMechanismApex(arrow: {
  tail: Point;
  head: Point;
  control: Point;
}): Point {
  return evaluateQuadraticBezier(arrow.tail, arrow.control, arrow.head, 0.5);
}

/**
 * Quy đổi ngược từ vị trí điểm neo Apex người dùng kéo sang điểm Control Point P1 của đường Bézier bậc 2.
 */
export function computeControlFromApex(
  tail: Point,
  head: Point,
  apex: Point
): Point {
  return {
    x: 2 * apex.x - 0.5 * (tail.x + head.x),
    y: 2 * apex.y - 0.5 * (tail.y + head.y),
  };
}

export function computeDefaultMechanismControl(
  tail: Point,
  head: Point
): Point {
  const dx = head.x - tail.x;
  const dy = head.y - tail.y;
  const len = Math.hypot(dx, dy) || 1;
  const nx = dy / len;
  const ny = -dx / len;
  const sagitta = Math.max(18, Math.min(54, len * 0.34));
  const apex: Point = {
    x: (tail.x + head.x) / 2 + nx * sagitta,
    y: (tail.y + head.y) / 2 + ny * sagitta,
  };
  return computeControlFromApex(tail, head, apex);
}

/**
 * Bắt dính từ tính nhẹ cho đuôi/đầu mũi tên cơ chế vào Cặp e tự do / Điện tích, Trung điểm liên kết hoặc Nguyên tử.
 */
export function snapMechanismEndpoint(
  pt: Point,
  graph: MolecularGraph,
  isTail: boolean
): Point {
  if (isTail) {
    for (const sym of Object.values(graph.symbols || {})) {
      if (sym.kind === 'lone_pair' || sym.kind === 'minus' || sym.kind === 'radical') {
        const sp = computeSymbolWorldPosition(sym, graph);
        if (distance(pt, sp) <= 11) {
          return sp;
        }
      }
    }
  }

  for (const bond of Object.values(graph.bonds)) {
    const a1 = graph.atoms[bond.from];
    const a2 = graph.atoms[bond.to];
    if (!a1 || !a2) continue;
    const mid = { x: (a1.x + a2.x) / 2, y: (a1.y + a2.y) / 2 };
    if (distance(pt, mid) <= 9) {
      return mid;
    }
  }

  const nearAtom = findNearestAtom(pt, graph.atoms, 10);
  if (nearAtom) {
    return { x: nearAtom.x, y: nearAtom.y };
  }

  return pt;
}

export function findNearestMechanismArrow(
  pt: Point,
  arrows: Record<string, MechanismArrow>,
  tolerance: number = 8
): MechanismArrow | null {
  let best: MechanismArrow | null = null;
  let bestDist = tolerance;
  const steps = 16;

  for (const arr of Object.values(arrows || {})) {
    let prev = arr.tail;
    for (let i = 1; i <= steps; i++) {
      const curr = evaluateQuadraticBezier(
        arr.tail,
        arr.control,
        arr.head,
        i / steps
      );
      const d = pointToSegmentDistance(pt, prev, curr);
      if (d <= bestDist) {
        bestDist = d;
        best = arr;
      }
      prev = curr;
    }
  }
  return best;
}

export function findNearestSymbol(
  pt: Point,
  graph: MolecularGraph,
  radius: number = 9
): ChemicalSymbol | null {
  let best: ChemicalSymbol | null = null;
  let bestDist = radius;
  for (const sym of Object.values(graph.symbols || {})) {
    const pos = computeSymbolWorldPosition(sym, graph);
    const d = distance(pt, pos);
    if (d <= bestDist) {
      bestDist = d;
      best = sym;
    }
  }
  return best;
}

export function findNearestBracket(
  pt: Point,
  brackets: Record<string, ChemicalBracket>,
  tolerance: number = 8
): ChemicalBracket | null {
  for (const br of Object.values(brackets || {})) {
    const minX = Math.min(br.x1, br.x2);
    const maxX = Math.max(br.x1, br.x2);
    const minY = Math.min(br.y1, br.y2);
    const maxY = Math.max(br.y1, br.y2);
    const lip = ACS_1996.BRACKET_LIP;

    const dLeft = Math.min(
      pointToSegmentDistance(pt, { x: minX, y: minY }, { x: minX, y: maxY }),
      pointToSegmentDistance(pt, { x: minX, y: minY }, { x: minX + lip, y: minY }),
      pointToSegmentDistance(pt, { x: minX, y: maxY }, { x: minX + lip, y: maxY })
    );
    const dRight = Math.min(
      pointToSegmentDistance(pt, { x: maxX, y: minY }, { x: maxX, y: maxY }),
      pointToSegmentDistance(pt, { x: maxX, y: minY }, { x: maxX - lip, y: minY }),
      pointToSegmentDistance(pt, { x: maxX, y: maxY }, { x: maxX - lip, y: maxY })
    );
    const dLabel = distance(pt, { x: maxX + 8, y: maxY });

    if (Math.min(dLeft, dRight, dLabel) <= tolerance) {
      return br;
    }
  }
  return null;
}

/**
 * Xây dựng dữ liệu hình học SVG cho 4 loại mũi tên phản ứng chuẩn ACS 1996.
 */
export function buildStraightArrowGeometry(
  start: Point,
  end: Point
): { shaftEnd: Point; headPoints: string } {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len;
  const uy = dy / len;
  const nx = -uy;
  const ny = ux;

  const hl = Math.min(ACS_1996.ARROW_HEAD_LENGTH, len * 0.45);
  const hw = ACS_1996.ARROW_HEAD_HALF_WIDTH;
  const sw = Math.min(ACS_1996.ARROW_HEAD_SWEEP, hl * 0.25);

  const wing1 = { x: end.x - ux * hl - nx * hw, y: end.y - uy * hl - ny * hw };
  const notch = { x: end.x - ux * (hl - sw), y: end.y - uy * (hl - sw) };
  const wing2 = { x: end.x - ux * hl + nx * hw, y: end.y - uy * hl + ny * hw };

  const shaftEnd = {
    x: end.x - ux * (hl - sw - 0.6),
    y: end.y - uy * (hl - sw - 0.6),
  };

  return {
    shaftEnd,
    headPoints: [end, wing1, notch, wing2]
      .map((p) => `${p.x.toFixed(2)},${p.y.toFixed(2)}`)
      .join(' '),
  };
}

export function buildResonanceArrowGeometry(
  start: Point,
  end: Point
): {
  shaftStart: Point;
  shaftEnd: Point;
  startHeadPoints: string;
  endHeadPoints: string;
} {
  const fwd = buildStraightArrowGeometry(start, end);
  const rev = buildStraightArrowGeometry(end, start);
  return {
    shaftStart: rev.shaftEnd,
    shaftEnd: fwd.shaftEnd,
    startHeadPoints: rev.headPoints,
    endHeadPoints: fwd.headPoints,
  };
}

export function buildEquilibriumArrowGeometry(
  start: Point,
  end: Point
): {
  topLine: [Point, Point];
  topHarpoonPoints: string;
  bottomLine: [Point, Point];
  bottomHarpoonPoints: string;
} {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len;
  const uy = dy / len;
  const nx = -uy;
  const ny = ux;

  const halfGap = ACS_1996.EQUILIBRIUM_GAP / 2;
  const hl = Math.min(9.6, len * 0.4);
  const barbW = 3.6;

  const topStart = { x: start.x - nx * halfGap, y: start.y - ny * halfGap };
  const topTip = { x: end.x - nx * halfGap, y: end.y - ny * halfGap };
  const topLineEnd = {
    x: topTip.x - ux * (hl * 0.72),
    y: topTip.y - uy * (hl * 0.72),
  };
  const topWing = {
    x: topTip.x - ux * hl - nx * barbW,
    y: topTip.y - uy * hl - ny * barbW,
  };
  const topBase = {
    x: topTip.x - ux * (hl * 0.72) + nx * 0.5,
    y: topTip.y - uy * (hl * 0.72) + ny * 0.5,
  };

  const botEnd = { x: end.x + nx * halfGap, y: end.y + ny * halfGap };
  const botTip = { x: start.x + nx * halfGap, y: start.y + ny * halfGap };
  const botLineEnd = {
    x: botTip.x + ux * (hl * 0.72),
    y: botTip.y + uy * (hl * 0.72),
  };
  const botWing = {
    x: botTip.x + ux * hl + nx * barbW,
    y: botTip.y + uy * hl + ny * barbW,
  };
  const botBase = {
    x: botTip.x + ux * (hl * 0.72) - nx * 0.5,
    y: botTip.y + uy * (hl * 0.72) - ny * 0.5,
  };

  return {
    topLine: [topStart, topLineEnd],
    topHarpoonPoints: [topTip, topWing, topBase]
      .map((p) => `${p.x.toFixed(2)},${p.y.toFixed(2)}`)
      .join(' '),
    bottomLine: [botEnd, botLineEnd],
    bottomHarpoonPoints: [botTip, botWing, botBase]
      .map((p) => `${p.x.toFixed(2)},${p.y.toFixed(2)}`)
      .join(' '),
  };
}

export function buildRetrosynthesisArrowGeometry(
  start: Point,
  end: Point
): {
  line1: [Point, Point];
  line2: [Point, Point];
  chevronPath: string;
} {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len;
  const uy = dy / len;
  const nx = -uy;
  const ny = ux;

  const halfGap = ACS_1996.RETRO_GAP / 2;
  const chev = Math.min(ACS_1996.RETRO_CHEVRON_SIZE, len * 0.42);
  const joinInset = Math.min(halfGap, chev * 0.8);

  const line1: [Point, Point] = [
    { x: start.x - nx * halfGap, y: start.y - ny * halfGap },
    {
      x: end.x - ux * joinInset - nx * halfGap,
      y: end.y - uy * joinInset - ny * halfGap,
    },
  ];
  const line2: [Point, Point] = [
    { x: start.x + nx * halfGap, y: start.y + ny * halfGap },
    {
      x: end.x - ux * joinInset + nx * halfGap,
      y: end.y - uy * joinInset + ny * halfGap,
    },
  ];

  const wTop = {
    x: end.x - ux * chev - nx * chev,
    y: end.y - uy * chev - ny * chev,
  };
  const wBot = {
    x: end.x - ux * chev + nx * chev,
    y: end.y - uy * chev + ny * chev,
  };

  return {
    line1,
    line2,
    chevronPath: `M ${wTop.x.toFixed(2)} ${wTop.y.toFixed(2)} L ${end.x.toFixed(2)} ${end.y.toFixed(2)} L ${wBot.x.toFixed(2)} ${wBot.y.toFixed(2)}`,
  };
}

/**
 * Xây dựng đường cong Bézier chia đoạn De Casteljau chính xác và đầu mũi tên cơ chế 2e / 1e Fishhook.
 */
export function buildMechanismArrowGeometry(arrow: {
  tail: Point;
  head: Point;
  control: Point;
  electronCount: 2 | 1;
  barbSide?: 1 | -1;
}): {
  curvePath: string;
  headPoints: string;
  apex: Point;
} {
  const { tail, head, control, electronCount } = arrow;
  const apex = computeMechanismApex(arrow);

  let tx = head.x - control.x;
  let ty = head.y - control.y;
  let tLen = Math.hypot(tx, ty);
  if (tLen < 1e-3) {
    tx = head.x - tail.x;
    ty = head.y - tail.y;
    tLen = Math.hypot(tx, ty) || 1;
  }
  const ux = tx / tLen;
  const uy = ty / tLen;
  const nx = -uy;
  const ny = ux;

  const approxCurveLen =
    distance(tail, apex) + distance(apex, head) || 1;
  const hl = Math.min(ACS_1996.MECH_HEAD_LENGTH, approxCurveLen * 0.42);
  const hw = ACS_1996.MECH_HEAD_HALF_WIDTH;

  const trimDist = hl * 0.68;
  const s = Math.max(0.35, Math.min(0.96, 1 - trimDist / approxCurveLen));

  const q0 = {
    x: tail.x + (control.x - tail.x) * s,
    y: tail.y + (control.y - tail.y) * s,
  };
  const q1 = {
    x: control.x + (head.x - control.x) * s,
    y: control.y + (head.y - control.y) * s,
  };
  const curveEnd = {
    x: q0.x + (q1.x - q0.x) * s,
    y: q0.y + (q1.y - q0.y) * s,
  };

  const curvePath = `M ${tail.x.toFixed(2)} ${tail.y.toFixed(2)} Q ${q0.x.toFixed(2)} ${q0.y.toFixed(2)}, ${curveEnd.x.toFixed(2)} ${curveEnd.y.toFixed(2)}`;

  if (electronCount === 2) {
    const wing1 = { x: head.x - ux * hl - nx * hw, y: head.y - uy * hl - ny * hw };
    const notch = { x: head.x - ux * (hl * 0.72), y: head.y - uy * (hl * 0.72) };
    const wing2 = { x: head.x - ux * hl + nx * hw, y: head.y - uy * hl + ny * hw };
    return {
      curvePath,
      headPoints: [head, wing1, notch, wing2]
        .map((p) => `${p.x.toFixed(2)},${p.y.toFixed(2)}`)
        .join(' '),
      apex,
    };
  }

  const midChordX = (tail.x + head.x) / 2;
  const midChordY = (tail.y + head.y) / 2;
  const convexDot = (control.x - midChordX) * nx + (control.y - midChordY) * ny;
  const naturalSide: 1 | -1 = convexDot >= 0 ? 1 : -1;
  const side = naturalSide * (arrow.barbSide || 1);

  const fishWing = {
    x: head.x - ux * (hl * 1.05) + nx * (side * (hw * 1.25)),
    y: head.y - uy * (hl * 1.05) + ny * (side * (hw * 1.25)),
  };
  const fishNotch = {
    x: head.x - ux * (hl * 0.72) - nx * (side * 0.45),
    y: head.y - uy * (hl * 0.72) - ny * (side * 0.45),
  };

  return {
    curvePath,
    headPoints: [head, fishWing, fishNotch]
      .map((p) => `${p.x.toFixed(2)},${p.y.toFixed(2)}`)
      .join(' '),
    apex,
  };
}

export function buildBracketGeometry(br: ChemicalBracket): {
  leftPath: string;
  rightPath: string;
  labelPos: Point;
  isSuperscriptCharge: boolean;
} {
  const minX = Math.min(br.x1, br.x2);
  const maxX = Math.max(br.x1, br.x2);
  const minY = Math.min(br.y1, br.y2);
  const maxY = Math.max(br.y1, br.y2);
  const lip = Math.min(ACS_1996.BRACKET_LIP, Math.max(4, (maxX - minX) * 0.25));

  const isChargeOrTS = /^[+-−‡*]|^\d+[+-−]$/.test(br.label.trim());

  if (br.style === 'polymer') {
    const midY = (minY + maxY) / 2;
    const bow = Math.min(8, Math.max(4, (maxY - minY) * 0.12));
    return {
      leftPath: `M ${(minX + lip).toFixed(2)} ${minY.toFixed(2)} Q ${(minX - bow).toFixed(2)} ${midY.toFixed(2)}, ${(minX + lip).toFixed(2)} ${maxY.toFixed(2)}`,
      rightPath: `M ${(maxX - lip).toFixed(2)} ${minY.toFixed(2)} Q ${(maxX + bow).toFixed(2)} ${midY.toFixed(2)}, ${(maxX - lip).toFixed(2)} ${maxY.toFixed(2)}`,
      labelPos: isChargeOrTS
        ? { x: maxX + 5, y: minY + 7 }
        : { x: maxX + 5, y: maxY + 3 },
      isSuperscriptCharge: isChargeOrTS,
    };
  }

  return {
    leftPath: `M ${(minX + lip).toFixed(2)} ${minY.toFixed(2)} L ${minX.toFixed(2)} ${minY.toFixed(2)} L ${minX.toFixed(2)} ${maxY.toFixed(2)} L ${(minX + lip).toFixed(2)} ${maxY.toFixed(2)}`,
    rightPath: `M ${(maxX - lip).toFixed(2)} ${minY.toFixed(2)} L ${maxX.toFixed(2)} ${minY.toFixed(2)} L ${maxX.toFixed(2)} ${maxY.toFixed(2)} L ${(maxX - lip).toFixed(2)} ${maxY.toFixed(2)}`,
    labelPos: isChargeOrTS
      ? { x: maxX + 4.5, y: minY + 7 }
      : { x: maxX + 4.5, y: maxY + 3 },
    isSuperscriptCharge: isChargeOrTS,
  };
}

interface RigidGroup {
  atomIds: string[];
  textIds: string[];
  reactionArrowIds: string[];
  mechanismArrowIds: string[];
  symbolIds: string[];
  bracketIds: string[];
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  cx: number;
  cy: number;
}

/**
 * ALIGN & DISTRIBUTE ENGINE CHUẨN 1:1 CHEMDRAW:
 * - Gom các nguyên tử liên thông (Connected Components) thành từng phân tử cứng (Rigid Fragment) để bảo toàn 100% độ dài liên kết 40px & góc 120°.
 * - Đưa từng ReactionArrow, MechanismArrow, TextBox, Bracket và Symbol rời vào danh sách đối tượng độc lập để căn thẳng hàng sơ đồ phản ứng.
 */
export function alignGraphObjects(
  sourceGraph: MolecularGraph,
  selection: SelectionState,
  mode: AlignMode
): { graph: MolecularGraph; alignedGroupCount: number } {
  const graph = cloneGraph(sourceGraph);

  const selectedAtoms = new Set<string>(selection.atomIds);
  for (const bid of selection.bondIds) {
    const b = graph.bonds[bid];
    if (b) {
      selectedAtoms.add(b.from);
      selectedAtoms.add(b.to);
    }
  }

  const hasAnySelection =
    selectedAtoms.size > 0 ||
    selection.textIds.length > 0 ||
    selection.reactionArrowIds.length > 0 ||
    selection.mechanismArrowIds.length > 0 ||
    selection.symbolIds.length > 0 ||
    selection.bracketIds.length > 0;

  const targetAtomSet = hasAnySelection
    ? selectedAtoms
    : new Set(Object.keys(graph.atoms));
  const targetTextIds = hasAnySelection
    ? selection.textIds
    : Object.keys(graph.texts);
  const targetRxnArrowIds = hasAnySelection
    ? selection.reactionArrowIds
    : Object.keys(graph.reactionArrows);
  const targetMechArrowIds = hasAnySelection
    ? selection.mechanismArrowIds
    : Object.keys(graph.mechanismArrows);
  const targetSymbolIds = hasAnySelection
    ? selection.symbolIds
    : Object.keys(graph.symbols);
  const targetBracketIds = hasAnySelection
    ? selection.bracketIds
    : Object.keys(graph.brackets);

  const adj: Record<string, string[]> = {};
  for (const aid of targetAtomSet) {
    adj[aid] = [];
  }
  for (const b of Object.values(graph.bonds)) {
    if (targetAtomSet.has(b.from) && targetAtomSet.has(b.to)) {
      adj[b.from].push(b.to);
      adj[b.to].push(b.from);
    }
  }

  const visited = new Set<string>();
  const atomComponents: string[][] = [];
  for (const aid of targetAtomSet) {
    if (visited.has(aid) || !graph.atoms[aid]) continue;
    const comp: string[] = [];
    const q = [aid];
    visited.add(aid);
    while (q.length > 0) {
      const curr = q.shift()!;
      comp.push(curr);
      for (const nxt of adj[curr] || []) {
        if (!visited.has(nxt)) {
          visited.add(nxt);
          q.push(nxt);
        }
      }
    }
    atomComponents.push(comp);
  }

  const groups: RigidGroup[] = [];

  const nonAtomObjectCount =
    targetTextIds.length +
    targetRxnArrowIds.length +
    targetMechArrowIds.length +
    targetBracketIds.length +
    targetSymbolIds.filter(
      (sid) =>
        graph.symbols[sid] &&
        (!graph.symbols[sid].anchorAtomId ||
          !targetAtomSet.has(graph.symbols[sid].anchorAtomId!))
    ).length;

  if (
    atomComponents.length === 1 &&
    nonAtomObjectCount === 0 &&
    atomComponents[0].length >= 2 &&
    atomComponents[0].length < Object.keys(graph.atoms).length
  ) {
    for (const aid of atomComponents[0]) {
      const a = graph.atoms[aid];
      groups.push({
        atomIds: [aid],
        textIds: [],
        reactionArrowIds: [],
        mechanismArrowIds: [],
        symbolIds: [],
        bracketIds: [],
        minX: a.x,
        maxX: a.x,
        minY: a.y,
        maxY: a.y,
        cx: a.x,
        cy: a.y,
      });
    }
  } else {
    for (const comp of atomComponents) {
      let minX = Infinity;
      let maxX = -Infinity;
      let minY = Infinity;
      let maxY = -Infinity;
      for (const aid of comp) {
        const a = graph.atoms[aid];
        minX = Math.min(minX, a.x);
        maxX = Math.max(maxX, a.x);
        minY = Math.min(minY, a.y);
        maxY = Math.max(maxY, a.y);
      }
      groups.push({
        atomIds: comp,
        textIds: [],
        reactionArrowIds: [],
        mechanismArrowIds: [],
        symbolIds: [],
        bracketIds: [],
        minX,
        maxX,
        minY,
        maxY,
        cx: (minX + maxX) / 2,
        cy: (minY + maxY) / 2,
      });
    }
  }

  for (const tid of targetTextIds) {
    const tb = graph.texts[tid];
    if (!tb) continue;
    const b = estimateTextBoxBounds(tb);
    groups.push({
      atomIds: [],
      textIds: [tid],
      reactionArrowIds: [],
      mechanismArrowIds: [],
      symbolIds: [],
      bracketIds: [],
      minX: b.x,
      maxX: b.x + b.width,
      minY: b.y,
      maxY: b.y + b.height,
      cx: b.x + b.width / 2,
      cy: b.y + b.height / 2,
    });
  }

  for (const rid of targetRxnArrowIds) {
    const arr = graph.reactionArrows[rid];
    if (!arr) continue;
    const minX = Math.min(arr.start.x, arr.end.x);
    const maxX = Math.max(arr.start.x, arr.end.x);
    const minY = Math.min(arr.start.y, arr.end.y);
    const maxY = Math.max(arr.start.y, arr.end.y);
    groups.push({
      atomIds: [],
      textIds: [],
      reactionArrowIds: [rid],
      mechanismArrowIds: [],
      symbolIds: [],
      bracketIds: [],
      minX,
      maxX,
      minY,
      maxY,
      cx: (minX + maxX) / 2,
      cy: (minY + maxY) / 2,
    });
  }

  for (const mid of targetMechArrowIds) {
    const m = graph.mechanismArrows[mid];
    if (!m) continue;
    const apex = computeMechanismApex(m);
    const minX = Math.min(m.tail.x, m.head.x, apex.x);
    const maxX = Math.max(m.tail.x, m.head.x, apex.x);
    const minY = Math.min(m.tail.y, m.head.y, apex.y);
    const maxY = Math.max(m.tail.y, m.head.y, apex.y);
    groups.push({
      atomIds: [],
      textIds: [],
      reactionArrowIds: [],
      mechanismArrowIds: [mid],
      symbolIds: [],
      bracketIds: [],
      minX,
      maxX,
      minY,
      maxY,
      cx: (minX + maxX) / 2,
      cy: (minY + maxY) / 2,
    });
  }

  for (const sid of targetSymbolIds) {
    const sym = graph.symbols[sid];
    if (!sym) continue;
    if (sym.anchorAtomId && targetAtomSet.has(sym.anchorAtomId)) continue;
    const pos = computeSymbolWorldPosition(sym, graph);
    groups.push({
      atomIds: [],
      textIds: [],
      reactionArrowIds: [],
      mechanismArrowIds: [],
      symbolIds: [sid],
      bracketIds: [],
      minX: pos.x - 6,
      maxX: pos.x + 6,
      minY: pos.y - 6,
      maxY: pos.y + 6,
      cx: pos.x,
      cy: pos.y,
    });
  }

  for (const bid of targetBracketIds) {
    const br = graph.brackets[bid];
    if (!br) continue;
    const minX = Math.min(br.x1, br.x2);
    const maxX = Math.max(br.x1, br.x2);
    const minY = Math.min(br.y1, br.y2);
    const maxY = Math.max(br.y1, br.y2);
    groups.push({
      atomIds: [],
      textIds: [],
      reactionArrowIds: [],
      mechanismArrowIds: [],
      symbolIds: [],
      bracketIds: [bid],
      minX,
      maxX,
      minY,
      maxY,
      cx: (minX + maxX) / 2,
      cy: (minY + maxY) / 2,
    });
  }

  if (groups.length < 2) {
    return { graph, alignedGroupCount: groups.length };
  }

  const translateGroup = (g: RigidGroup, dx: number, dy: number) => {
    for (const aid of g.atomIds) {
      if (graph.atoms[aid]) {
        graph.atoms[aid].x += dx;
        graph.atoms[aid].y += dy;
      }
    }
    for (const tid of g.textIds) {
      if (graph.texts[tid]) {
        graph.texts[tid].x += dx;
        graph.texts[tid].y += dy;
      }
    }
    for (const rid of g.reactionArrowIds) {
      const arr = graph.reactionArrows[rid];
      if (arr) {
        arr.start.x += dx;
        arr.start.y += dy;
        arr.end.x += dx;
        arr.end.y += dy;
      }
    }
    for (const mid of g.mechanismArrowIds) {
      const m = graph.mechanismArrows[mid];
      if (m) {
        m.tail.x += dx;
        m.tail.y += dy;
        m.head.x += dx;
        m.head.y += dy;
        m.control.x += dx;
        m.control.y += dy;
      }
    }
    for (const sid of g.symbolIds) {
      const sym = graph.symbols[sid];
      if (sym && !sym.anchorAtomId) {
        sym.x += dx;
        sym.y += dy;
      }
    }
    for (const bid of g.bracketIds) {
      const br = graph.brackets[bid];
      if (br) {
        br.x1 += dx;
        br.x2 += dx;
        br.y1 += dy;
        br.y2 += dy;
      }
    }
  };

  if (mode === 'left') {
    const target = Math.min(...groups.map((g) => g.minX));
    for (const g of groups) translateGroup(g, target - g.minX, 0);
  } else if (mode === 'center_x') {
    const target = groups.reduce((s, g) => s + g.cx, 0) / groups.length;
    for (const g of groups) translateGroup(g, target - g.cx, 0);
  } else if (mode === 'right') {
    const target = Math.max(...groups.map((g) => g.maxX));
    for (const g of groups) translateGroup(g, target - g.maxX, 0);
  } else if (mode === 'top') {
    const target = Math.min(...groups.map((g) => g.minY));
    for (const g of groups) translateGroup(g, 0, target - g.minY);
  } else if (mode === 'center_y') {
    const target = groups.reduce((s, g) => s + g.cy, 0) / groups.length;
    for (const g of groups) translateGroup(g, 0, target - g.cy);
  } else if (mode === 'bottom') {
    const target = Math.max(...groups.map((g) => g.maxY));
    for (const g of groups) translateGroup(g, 0, target - g.maxY);
  } else if (mode === 'distribute_x' && groups.length >= 3) {
    const sorted = [...groups].sort((a, b) => a.cx - b.cx);
    const first = sorted[0];
    const last = sorted[sorted.length - 1];
    const totalSpan = last.maxX - first.minX;
    const sumWidths = sorted.reduce((s, g) => s + (g.maxX - g.minX), 0);
    const gap = (totalSpan - sumWidths) / (sorted.length - 1);
    let cursorX = first.minX;
    for (const g of sorted) {
      const w = g.maxX - g.minX;
      translateGroup(g, cursorX - g.minX, 0);
      cursorX += w + gap;
    }
  } else if (mode === 'distribute_y' && groups.length >= 3) {
    const sorted = [...groups].sort((a, b) => a.cy - b.cy);
    const first = sorted[0];
    const last = sorted[sorted.length - 1];
    const totalSpan = last.maxY - first.minY;
    const sumHeights = sorted.reduce((s, g) => s + (g.maxY - g.minY), 0);
    const gap = (totalSpan - sumHeights) / (sorted.length - 1);
    let cursorY = first.minY;
    for (const g of sorted) {
      const h = g.maxY - g.minY;
      translateGroup(g, 0, cursorY - g.minY);
      cursorY += h + gap;
    }
  }

  return { graph, alignedGroupCount: groups.length };
}

export function computeAcyclicChain(
  startPt: Point,
  cursorPt: Point,
  startAtomId: string | null,
  graph: MolecularGraph
): { points: Point[]; carbonCount: number } {
  const dx = cursorPt.x - startPt.x;
  const dy = cursorPt.y - startPt.y;
  const dist = Math.hypot(dx, dy);

  const rawAxis = dx === 0 && dy === 0 ? 0 : Math.atan2(dy, dx);
  const axisAngle =
    Math.round(rawAxis / INTERACTION.SNAP_ANGLE_RAD) * INTERACTION.SNAP_ANGLE_RAD;
  const stepAdvance = ACS_1996.BOND_LENGTH * Math.cos(Math.PI / 6);
  const numBonds = Math.max(1, Math.round(dist / stepAdvance));

  let flipSign = -1;
  if (startAtomId && graph.atoms[startAtomId]) {
    const neighbors = getAtomNeighbors(startAtomId, graph);
    if (neighbors.length > 0) {
      const nb = neighbors[0].atom;
      const candNeg: Point = {
        x: startPt.x + Math.cos(axisAngle - Math.PI / 6) * ACS_1996.BOND_LENGTH,
        y: startPt.y + Math.sin(axisAngle - Math.PI / 6) * ACS_1996.BOND_LENGTH,
      };
      const candPos: Point = {
        x: startPt.x + Math.cos(axisAngle + Math.PI / 6) * ACS_1996.BOND_LENGTH,
        y: startPt.y + Math.sin(axisAngle + Math.PI / 6) * ACS_1996.BOND_LENGTH,
      };
      flipSign = distance(candNeg, nb) >= distance(candPos, nb) ? -1 : 1;
    }
  }

  const points: Point[] = [{ ...startPt }];
  let curr = { ...startPt };
  for (let i = 0; i < numBonds; i++) {
    const dir = axisAngle + (i % 2 === 0 ? flipSign : -flipSign) * (Math.PI / 6);
    curr = {
      x: curr.x + Math.cos(dir) * ACS_1996.BOND_LENGTH,
      y: curr.y + Math.sin(dir) * ACS_1996.BOND_LENGTH,
    };
    points.push(curr);
  }

  return {
    points,
    carbonCount: points.length,
  };
}

export function findSmallestCycleForBond(
  bond: Bond,
  graph: MolecularGraph
): Atom[] | null {
  const startId = bond.from;
  const goalId = bond.to;
  if (!graph.atoms[startId] || !graph.atoms[goalId]) return null;

  const adj: Record<string, string[]> = {};
  for (const id of Object.keys(graph.atoms)) {
    adj[id] = [];
  }
  for (const b of Object.values(graph.bonds)) {
    if (b.id === bond.id) continue;
    if (adj[b.from] && adj[b.to]) {
      adj[b.from].push(b.to);
      adj[b.to].push(b.from);
    }
  }

  const queue: Array<{ id: string; path: string[] }> = [
    { id: startId, path: [startId] },
  ];
  const visitedDepth: Record<string, number> = { [startId]: 0 };

  while (queue.length > 0) {
    const curr = queue.shift()!;
    if (curr.path.length > 10) continue;

    for (const nextId of adj[curr.id] || []) {
      if (nextId === goalId) {
        const fullIds = [...curr.path, goalId];
        return fullIds.map((aid) => graph.atoms[aid]).filter(Boolean);
      }
      const nextDepth = curr.path.length;
      if (
        !curr.path.includes(nextId) &&
        (visitedDepth[nextId] === undefined || nextDepth < visitedDepth[nextId])
      ) {
        visitedDepth[nextId] = nextDepth;
        queue.push({ id: nextId, path: [...curr.path, nextId] });
      }
    }
  }

  return null;
}

export function shouldShowAtomLabel(
  atom: Atom,
  degree: number,
  showTerminalMethyls: boolean = false
): boolean {
  if (atom.element !== 'C') return true;
  if (atom.explicitLabel) return true;
  if (atom.charge) return true;
  if (degree === 0) return true;
  if (showTerminalMethyls && degree === 1) return true;
  return false;
}

export function trimBondSegment(
  p1: Point,
  p2: Point,
  trimStart: boolean,
  trimEnd: boolean,
  radius: number = ACS_1996.ATOM_LABEL_CLEAR_RADIUS
): [Point, Point] {
  const dx = p2.x - p1.x;
  const dy = p2.y - p1.y;
  const len = Math.hypot(dx, dy);
  if (len < radius * 2.1) {
    return [p1, p2];
  }
  const ux = dx / len;
  const uy = dy / len;
  const start = trimStart
    ? { x: p1.x + ux * radius, y: p1.y + uy * radius }
    : p1;
  const end = trimEnd
    ? { x: p2.x - ux * radius, y: p2.y - uy * radius }
    : p2;
  return [start, end];
}

export interface DoubleBondSegments {
  line1: [Point, Point];
  line2: [Point, Point];
}

export function computeDoubleBondSegments(
  bond: Bond,
  graph: MolecularGraph,
  showTerminalMethyls: boolean = false
): DoubleBondSegments {
  const a1 = graph.atoms[bond.from];
  const a2 = graph.atoms[bond.to];
  if (!a1 || !a2) {
    return {
      line1: [
        { x: 0, y: 0 },
        { x: 0, y: 0 },
      ],
      line2: [
        { x: 0, y: 0 },
        { x: 0, y: 0 },
      ],
    };
  }

  const nb1 = getAtomNeighbors(a1.id, graph);
  const nb2 = getAtomNeighbors(a2.id, graph);
  const show1 = getFormattedAtomDisplay(a1, graph, showTerminalMethyls).visible;
  const show2 = getFormattedAtomDisplay(a2, graph, showTerminalMethyls).visible;

  const [p1, p2] = trimBondSegment(a1, a2, show1, show2);
  const dx = p2.x - p1.x;
  const dy = p2.y - p1.y;
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len;
  const uy = dy / len;
  const nx = -uy;
  const ny = ux;

  const makeSymmetric = (): DoubleBondSegments => {
    const half = ACS_1996.BOND_SPACING / 2;
    return {
      line1: [
        { x: p1.x + nx * half, y: p1.y + ny * half },
        { x: p2.x + nx * half, y: p2.y + ny * half },
      ],
      line2: [
        { x: p1.x - nx * half, y: p1.y - ny * half },
        { x: p2.x - nx * half, y: p2.y - ny * half },
      ],
    };
  };

  const makeOffset = (side: 1 | -1): DoubleBondSegments => {
    const offset = side * ACS_1996.BOND_SPACING;
    const trim1 = show1 ? 0 : Math.min(ACS_1996.DOUBLE_BOND_RING_TRIM, len * 0.2);
    const trim2 = show2 ? 0 : Math.min(ACS_1996.DOUBLE_BOND_RING_TRIM, len * 0.2);
    return {
      line1: [p1, p2],
      line2: [
        {
          x: p1.x + nx * offset + ux * trim1,
          y: p1.y + ny * offset + uy * trim1,
        },
        {
          x: p2.x + nx * offset - ux * trim2,
          y: p2.y + ny * offset - uy * trim2,
        },
      ],
    };
  };

  if (bond.align === 'center') return makeSymmetric();
  if (bond.align === 'left') return makeOffset(1);
  if (bond.align === 'right') return makeOffset(-1);

  const cycle = findSmallestCycleForBond(bond, graph);
  if (cycle && cycle.length >= 3) {
    let cx = 0;
    let cy = 0;
    for (const atom of cycle) {
      cx += atom.x;
      cy += atom.y;
    }
    cx /= cycle.length;
    cy /= cycle.length;
    const midX = (a1.x + a2.x) / 2;
    const midY = (a1.y + a2.y) / 2;
    const dot = (cx - midX) * nx + (cy - midY) * ny;
    return makeOffset(dot >= 0 ? 1 : -1);
  }

  if (show1 || show2 || nb1.length <= 1 || nb2.length <= 1) {
    return makeSymmetric();
  }

  let sideScore = 0;
  for (const n of nb1) {
    if (n.atom.id === a2.id) continue;
    sideScore += (n.atom.x - a1.x) * nx + (n.atom.y - a1.y) * ny;
  }
  for (const n of nb2) {
    if (n.atom.id === a1.id) continue;
    sideScore += (n.atom.x - a2.x) * nx + (n.atom.y - a2.y) * ny;
  }

  if (Math.abs(sideScore) < 0.5) {
    return makeSymmetric();
  }
  return makeOffset(sideScore >= 0 ? 1 : -1);
}

export function buildWavyBondPath(p1: Point, p2: Point): string {
  const dx = p2.x - p1.x;
  const dy = p2.y - p1.y;
  const len = Math.hypot(dx, dy);
  if (len < 2) {
    return `M ${p1.x.toFixed(2)} ${p1.y.toFixed(2)} L ${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`;
  }
  const ux = dx / len;
  const uy = dy / len;
  const nx = -uy;
  const ny = ux;
  const segments = Math.max(4, Math.round(len / ACS_1996.WAVY_HALF_WAVELENGTH));
  const step = len / segments;
  const amp = ACS_1996.WAVY_AMPLITUDE;

  let d = `M ${p1.x.toFixed(2)} ${p1.y.toFixed(2)}`;
  for (let i = 0; i < segments; i++) {
    const midDist = (i + 0.5) * step;
    const endDist = (i + 1) * step;
    const sign = i % 2 === 0 ? 1 : -1;
    const cx = p1.x + ux * midDist + nx * amp * sign * 1.65;
    const cy = p1.y + uy * midDist + ny * amp * sign * 1.65;
    const ex = p1.x + ux * endDist;
    const ey = p1.y + uy * endDist;
    d += ` Q ${cx.toFixed(2)} ${cy.toFixed(2)}, ${ex.toFixed(2)} ${ey.toFixed(2)}`;
  }
  return d;
}

export function buildWedgePolygonPoints(p1: Point, p2: Point): string {
  const dx = p2.x - p1.x;
  const dy = p2.y - p1.y;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;
  const tipHalf = ACS_1996.LINE_WIDTH * 0.42;
  const baseHalf = ACS_1996.WEDGE_WIDTH / 2;

  const c1 = { x: p1.x + nx * tipHalf, y: p1.y + ny * tipHalf };
  const c2 = { x: p2.x + nx * baseHalf, y: p2.y + ny * baseHalf };
  const c3 = { x: p2.x - nx * baseHalf, y: p2.y - ny * baseHalf };
  const c4 = { x: p1.x - nx * tipHalf, y: p1.y - ny * tipHalf };

  return [c1, c2, c3, c4]
    .map((pt) => `${pt.x.toFixed(2)},${pt.y.toFixed(2)}`)
    .join(' ');
}

export function buildHashedWedgeLines(
  p1: Point,
  p2: Point
): Array<[Point, Point]> {
  const dx = p2.x - p1.x;
  const dy = p2.y - p1.y;
  const len = Math.hypot(dx, dy);
  if (len < 2) return [[p1, p2]];
  const ux = dx / len;
  const uy = dy / len;
  const nx = -uy;
  const ny = ux;

  const count = Math.max(4, Math.round(len / ACS_1996.HASH_SPACING));
  const tipHalf = 0.55;
  const baseHalf = ACS_1996.WEDGE_WIDTH / 2;
  const bars: Array<[Point, Point]> = [];

  for (let i = 0; i < count; i++) {
    const t = count === 1 ? 1 : i / (count - 1);
    const distAlong = len * (0.06 + 0.94 * t);
    const halfW = tipHalf + t * (baseHalf - tipHalf);
    const cx = p1.x + ux * distAlong;
    const cy = p1.y + uy * distAlong;
    bars.push([
      { x: cx + nx * halfW, y: cy + ny * halfW },
      { x: cx - nx * halfW, y: cy - ny * halfW },
    ]);
  }
  return bars;
}

interface RingSpec {
  vertices: Point[];
  bondOrders: BondOrder[];
}

function createCanonicalRingSpec(ringTool: RingToolType): RingSpec {
  const L = ACS_1996.BOND_LENGTH;

  if (ringTool === 'ring_chair' || ringTool === 'ring_chair_flip') {
    const deg50 = (50 * Math.PI) / 180;
    const deg18 = (18 * Math.PI) / 180;
    const sign = ringTool === 'ring_chair' ? 1 : -1;

    const u = { x: sign * L * Math.cos(deg50), y: -L * Math.sin(deg50) };
    const v = { x: sign * L * Math.cos(deg18), y: L * Math.sin(deg18) };
    const w = { x: sign * L * Math.cos(deg18), y: -L * Math.sin(deg18) };

    const p0 = { x: 0, y: 0 };
    const p1 = { x: p0.x + u.x, y: p0.y + u.y };
    const p2 = { x: p1.x + v.x, y: p1.y + v.y };
    const p3 = { x: p2.x + w.x, y: p2.y + w.y };
    const p4 = { x: p3.x - u.x, y: p3.y - u.y };
    const p5 = { x: p4.x - v.x, y: p4.y - v.y };
    const raw = [p0, p1, p2, p3, p4, p5];

    const cx = raw.reduce((s, p) => s + p.x, 0) / 6;
    const cy = raw.reduce((s, p) => s + p.y, 0) / 6;
    return {
      vertices: raw.map((p) => ({ x: p.x - cx, y: p.y - cy })),
      bondOrders: [1, 1, 1, 1, 1, 1],
    };
  }

  let n = 6;
  switch (ringTool) {
    case 'ring_3':
      n = 3;
      break;
    case 'ring_4':
      n = 4;
      break;
    case 'ring_5':
    case 'ring_cyclopentadiene':
      n = 5;
      break;
    case 'ring_6':
    case 'ring_benzene':
      n = 6;
      break;
    case 'ring_7':
      n = 7;
      break;
    case 'ring_8':
      n = 8;
      break;
  }

  const radius = L / (2 * Math.sin(Math.PI / n));
  let startAngle = -Math.PI / 2;
  if (n === 4) {
    startAngle = -Math.PI * 0.75;
  } else if (n === 6) {
    startAngle = -Math.PI / 2;
  } else if (n === 8) {
    startAngle = -Math.PI / 2 + Math.PI / 8;
  }

  const vertices: Point[] = [];
  for (let i = 0; i < n; i++) {
    const theta = startAngle + (i * 2 * Math.PI) / n;
    vertices.push({
      x: radius * Math.cos(theta),
      y: radius * Math.sin(theta),
    });
  }

  let bondOrders: BondOrder[] = new Array(n).fill(1);
  if (ringTool === 'ring_benzene') {
    bondOrders = [2, 1, 2, 1, 2, 1];
  } else if (ringTool === 'ring_cyclopentadiene') {
    bondOrders = [1, 2, 1, 2, 1];
  }

  return { vertices, bondOrders };
}

function atomHasDoubleOrTripleBond(
  atomId: string,
  graph: MolecularGraph,
  ignoreBondId?: string
): boolean {
  for (const b of Object.values(graph.bonds)) {
    if (ignoreBondId && b.id === ignoreBondId) continue;
    if ((b.from === atomId || b.to === atomId) && b.order >= 2) {
      return true;
    }
  }
  return false;
}

export type RingPlacementTarget =
  | { kind: 'empty'; point: Point }
  | { kind: 'atom'; atomId: string }
  | { kind: 'bond'; bondId: string; clickPoint: Point };

export function placeRingOnGraph(
  sourceGraph: MolecularGraph,
  ringTool: RingToolType,
  target: RingPlacementTarget
): MolecularGraph {
  const graph = cloneGraph(sourceGraph);
  const spec = createCanonicalRingSpec(ringTool);
  const n = spec.vertices.length;

  let worldVertices: Point[] = [];
  let edgeOrders: BondOrder[] = [...spec.bondOrders];

  if (target.kind === 'empty') {
    worldVertices = spec.vertices.map((v) => ({
      x: v.x + target.point.x,
      y: v.y + target.point.y,
    }));
  } else if (target.kind === 'atom') {
    const anchor = graph.atoms[target.atomId];
    if (!anchor) return graph;

    const neighbors = getAtomNeighbors(anchor.id, graph);
    let outDir = -Math.PI / 2;
    if (neighbors.length === 1) {
      outDir = Math.atan2(
        anchor.y - neighbors[0].atom.y,
        anchor.x - neighbors[0].atom.x
      );
    } else if (neighbors.length >= 2) {
      const angles = neighbors
        .map((nb) =>
          normalizeAngle(Math.atan2(nb.atom.y - anchor.y, nb.atom.x - anchor.x))
        )
        .sort((a, b) => a - b);
      let maxGap = -1;
      for (let i = 0; i < angles.length; i++) {
        const a1 = angles[i];
        const a2 =
          i + 1 < angles.length ? angles[i + 1] : angles[0] + 2 * Math.PI;
        if (a2 - a1 > maxGap) {
          maxGap = a2 - a1;
          outDir = a1 + (a2 - a1) / 2;
        }
      }
    }

    const v0 = spec.vertices[0];
    const templateAngleFromV0ToCenter = Math.atan2(-v0.y, -v0.x);
    const rot = outDir - templateAngleFromV0ToCenter;
    const cosR = Math.cos(rot);
    const sinR = Math.sin(rot);

    worldVertices = spec.vertices.map((v) => {
      const dx = v.x - v0.x;
      const dy = v.y - v0.y;
      return {
        x: anchor.x + dx * cosR - dy * sinR,
        y: anchor.y + dx * sinR + dy * cosR,
      };
    });

    if (
      ringTool === 'ring_benzene' &&
      atomHasDoubleOrTripleBond(anchor.id, graph)
    ) {
      edgeOrders = [1, 2, 1, 2, 1, 1];
    }
  } else if (target.kind === 'bond') {
    const bond = graph.bonds[target.bondId];
    if (!bond) return graph;
    const a = graph.atoms[bond.from];
    const b = graph.atoms[bond.to];
    if (!a || !b) return graph;

    const abx = b.x - a.x;
    const aby = b.y - a.y;
    const abLen = Math.hypot(abx, aby) || ACS_1996.BOND_LENGTH;
    const ux = abx / abLen;
    const uy = aby / abLen;
    const nx = -uy;
    const ny = ux;
    const midX = (a.x + b.x) / 2;
    const midY = (a.y + b.y) / 2;

    let neighborDotSum = 0;
    let neighborCount = 0;
    for (const nb of getAtomNeighbors(a.id, graph)) {
      if (nb.atom.id === b.id) continue;
      neighborDotSum += (nb.atom.x - midX) * nx + (nb.atom.y - midY) * ny;
      neighborCount += 1;
    }
    for (const nb of getAtomNeighbors(b.id, graph)) {
      if (nb.atom.id === a.id) continue;
      neighborDotSum += (nb.atom.x - midX) * nx + (nb.atom.y - midY) * ny;
      neighborCount += 1;
    }

    let side: 1 | -1 = 1;
    if (neighborCount > 0 && Math.abs(neighborDotSum) > 1) {
      side = neighborDotSum > 0 ? -1 : 1;
    } else {
      const clickDot =
        (target.clickPoint.x - midX) * nx + (target.clickPoint.y - midY) * ny;
      side = clickDot >= 0 ? 1 : -1;
    }

    if (ringTool === 'ring_chair' || ringTool === 'ring_chair_flip') {
      const tv0 = spec.vertices[0];
      const tv1 = spec.vertices[1];
      const tdx = tv1.x - tv0.x;
      const tdy = tv1.y - tv0.y;
      const tLen = Math.hypot(tdx, tdy) || 1;
      const scale = abLen / tLen;
      const tAngle = Math.atan2(tdy, tdx);
      const abAngle = Math.atan2(aby, abx);
      const rot = abAngle - tAngle;
      const cosR = Math.cos(rot);
      const sinR = Math.sin(rot);

      const candidatePos = spec.vertices.map((v) => {
        const lx = (v.x - tv0.x) * scale;
        const ly = (v.y - tv0.y) * scale;
        return {
          x: a.x + lx * cosR - ly * sinR,
          y: a.y + lx * sinR + ly * cosR,
        };
      });
      const candCenterDot =
        candidatePos.reduce(
          (acc, p) => acc + ((p.x - midX) * nx + (p.y - midY) * ny),
          0
        ) / n;

      if ((candCenterDot >= 0 ? 1 : -1) === side) {
        worldVertices = candidatePos;
      } else {
        worldVertices = spec.vertices.map((v) => {
          const lx = (v.x - tv0.x) * scale;
          const ly = -(v.y - tv0.y) * scale;
          return {
            x: a.x + lx * cosR - ly * sinR,
            y: a.y + lx * sinR + ly * cosR,
          };
        });
      }
    } else {
      const turnAngle = -side * ((2 * Math.PI) / n);
      let heading = Math.atan2(aby, abx);
      worldVertices = [{ x: a.x, y: a.y }, { x: b.x, y: b.y }];
      let curr = { x: b.x, y: b.y };
      for (let k = 1; k <= n - 2; k++) {
        heading -= turnAngle;
        curr = {
          x: curr.x + abLen * Math.cos(heading),
          y: curr.y + abLen * Math.sin(heading),
        };
        worldVertices.push(curr);
      }
    }

    if (ringTool === 'ring_benzene') {
      const aHasDouble = atomHasDoubleOrTripleBond(a.id, graph, bond.id);
      const bHasDouble = atomHasDoubleOrTripleBond(b.id, graph, bond.id);
      if (bond.order === 2) {
        edgeOrders = [2, 1, 2, 1, 2, 1];
      } else if (aHasDouble || bHasDouble) {
        edgeOrders = [1, 1, 2, 1, 2, 1];
      } else {
        bond.order = 2;
        edgeOrders = [2, 1, 2, 1, 2, 1];
      }
    } else if (ringTool === 'ring_cyclopentadiene') {
      const aHasDouble = atomHasDoubleOrTripleBond(a.id, graph, bond.id);
      const bHasDouble = atomHasDoubleOrTripleBond(b.id, graph, bond.id);
      if (bond.order === 2) {
        edgeOrders = [2, 1, 2, 1, 1];
      } else if (aHasDouble && bHasDouble) {
        edgeOrders = [1, 1, 2, 1, 1];
      } else {
        edgeOrders = [1, 1, 2, 1, 2];
        if (bHasDouble) edgeOrders = [1, 1, 2, 1, 1];
        if (aHasDouble) edgeOrders = [1, 2, 1, 1, 1];
      }
    }
  }

  const ringAtomIds: string[] = [];
  for (let i = 0; i < worldVertices.length; i++) {
    const pt = worldVertices[i];
    if (target.kind === 'atom' && i === 0) {
      ringAtomIds.push(target.atomId);
      continue;
    }
    if (target.kind === 'bond' && i === 0) {
      ringAtomIds.push(graph.bonds[target.bondId].from);
      continue;
    }
    if (target.kind === 'bond' && i === 1) {
      ringAtomIds.push(graph.bonds[target.bondId].to);
      continue;
    }

    const existing = findNearestAtom(pt, graph.atoms, INTERACTION.MERGE_HIT_RADIUS);
    if (existing && !ringAtomIds.includes(existing.id)) {
      ringAtomIds.push(existing.id);
    } else {
      const newId = createId('atom');
      graph.atoms[newId] = {
        id: newId,
        x: pt.x,
        y: pt.y,
        element: 'C',
      };
      ringAtomIds.push(newId);
    }
  }

  for (let i = 0; i < ringAtomIds.length; i++) {
    const u = ringAtomIds[i];
    const v = ringAtomIds[(i + 1) % ringAtomIds.length];
    if (u === v) continue;
    const existingBond = findExistingBond(u, v, graph.bonds);
    if (!existingBond) {
      const bid = createId('bond');
      graph.bonds[bid] = {
        id: bid,
        from: u,
        to: v,
        order: edgeOrders[i] || 1,
        stereo: 'none',
        align: 'auto',
      };
    }
  }

  return graph;
}

export interface FormulaToken {
  text: string;
  kind: 'normal' | 'sub' | 'sup';
}

export function resolveAtomDisplayLabel(
  atom: Atom,
  graph: MolecularGraph,
  showTerminalMethyls: boolean = false
): { visible: boolean; display: string; alignRight: boolean } {
  return getFormattedAtomDisplay(atom, graph, showTerminalMethyls);
}

export function tokenizeChemicalLabel(label: string): FormulaToken[] {
  if (!label) return [];
  const tokens: FormulaToken[] = [];
  let i = 0;

  while (i < label.length) {
    const ch = label[i];

    if (
      (ch === '+' || ch === '-') &&
      i === label.length - 1 &&
      label.length > 1
    ) {
      tokens.push({ text: ch === '-' ? '−' : '+', kind: 'sup' });
      i += 1;
      continue;
    }

    if (
      /\d/.test(ch) &&
      i + 1 === label.length - 1 &&
      (label[i + 1] === '+' || label[i + 1] === '-') &&
      i > 0 &&
      /[A-Za-z)\]]/.test(label[i - 1])
    ) {
      const sign = label[i + 1] === '-' ? '−' : '+';
      tokens.push({ text: `${ch}${sign}`, kind: 'sup' });
      i += 2;
      continue;
    }

    if (/\d/.test(ch) && i > 0 && /[A-Za-z)\]]/.test(label[i - 1])) {
      let numStr = ch;
      i += 1;
      while (i < label.length && /\d/.test(label[i])) {
        if (
          i + 1 === label.length - 1 &&
          (label[i + 1] === '+' || label[i + 1] === '-')
        ) {
          break;
        }
        numStr += label[i];
        i += 1;
      }
      tokens.push({ text: numStr, kind: 'sub' });
      continue;
    }

    let norm = ch;
    i += 1;
    while (i < label.length) {
      const c = label[i];
      if (/\d/.test(c) && /[A-Za-z)\]]/.test(label[i - 1])) break;
      if ((c === '+' || c === '-') && i === label.length - 1 && label.length > 1)
        break;
      norm += c;
      i += 1;
    }
    tokens.push({ text: norm, kind: 'normal' });
  }

  return tokens;
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function exportGraphToACSSvg(
  graph: MolecularGraph,
  showTerminalMethyls: boolean = false
): string {
  const atoms = Object.values(graph.atoms);
  const bonds = Object.values(graph.bonds);
  const texts = Object.values(graph.texts);
  const rxnArrows = Object.values(graph.reactionArrows || {});
  const mechArrows = Object.values(graph.mechanismArrows || {});
  const symbols = Object.values(graph.symbols || {});
  const brackets = Object.values(graph.brackets || {});

  if (
    atoms.length === 0 &&
    texts.length === 0 &&
    rxnArrows.length === 0 &&
    mechArrows.length === 0 &&
    symbols.length === 0 &&
    brackets.length === 0
  ) {
    return `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180" viewBox="0 0 320 180"><rect width="100%" height="100%" fill="${ACS_1996.BG_COLOR}"/></svg>`;
  }

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  const includePt = (x: number, y: number, pad: number = 12) => {
    minX = Math.min(minX, x - pad);
    minY = Math.min(minY, y - pad);
    maxX = Math.max(maxX, x + pad);
    maxY = Math.max(maxY, y + pad);
  };

  for (const a of atoms) {
    const info = resolveAtomDisplayLabel(a, graph, showTerminalMethyls);
    const pad = info.visible ? 28 : 8;
    minX = Math.min(minX, a.x - pad);
    minY = Math.min(minY, a.y - 18);
    maxX = Math.max(maxX, a.x + pad + info.display.length * 7);
    maxY = Math.max(maxY, a.y + 18);
  }

  for (const t of texts) {
    const b = estimateTextBoxBounds(t);
    minX = Math.min(minX, b.x);
    minY = Math.min(minY, b.y);
    maxX = Math.max(maxX, b.x + b.width);
    maxY = Math.max(maxY, b.y + b.height);
  }

  for (const arr of rxnArrows) {
    includePt(arr.start.x, arr.start.y, 12);
    includePt(arr.end.x, arr.end.y, 12);
  }

  for (const m of mechArrows) {
    const apex = computeMechanismApex(m);
    includePt(m.tail.x, m.tail.y, 12);
    includePt(m.head.x, m.head.y, 12);
    includePt(apex.x, apex.y, 14);
  }

  for (const sym of symbols) {
    const pos = computeSymbolWorldPosition(sym, graph);
    includePt(pos.x, pos.y, 10);
  }

  for (const br of brackets) {
    includePt(br.x1, br.y1, 14);
    includePt(br.x2, br.y2, 22);
  }

  const margin = 24;
  minX -= margin;
  minY -= margin;
  maxX += margin;
  maxY += margin;

  const width = Math.max(120, Math.ceil(maxX - minX));
  const height = Math.max(100, Math.ceil(maxY - minY));

  const bondSvgParts: string[] = [];
  for (const bond of bonds) {
    const a1 = graph.atoms[bond.from];
    const a2 = graph.atoms[bond.to];
    if (!a1 || !a2) continue;

    const show1 = resolveAtomDisplayLabel(a1, graph, showTerminalMethyls).visible;
    const show2 = resolveAtomDisplayLabel(a2, graph, showTerminalMethyls).visible;
    const [p1, p2] = trimBondSegment(a1, a2, show1, show2);

    if (bond.stereo === 'wedged') {
      const pts = buildWedgePolygonPoints(p1, p2);
      bondSvgParts.push(`<polygon points="${pts}" fill="${ACS_1996.STROKE_COLOR}" />`);
    } else if (bond.stereo === 'hashed') {
      const bars = buildHashedWedgeLines(p1, p2);
      for (const [b1, b2] of bars) {
        bondSvgParts.push(
          `<line x1="${b1.x.toFixed(2)}" y1="${b1.y.toFixed(2)}" x2="${b2.x.toFixed(2)}" y2="${b2.y.toFixed(2)}" stroke="${ACS_1996.STROKE_COLOR}" stroke-width="${ACS_1996.LINE_WIDTH}" stroke-linecap="butt" />`
        );
      }
    } else if (bond.stereo === 'wavy') {
      const d = buildWavyBondPath(p1, p2);
      bondSvgParts.push(
        `<path d="${d}" fill="none" stroke="${ACS_1996.STROKE_COLOR}" stroke-width="${ACS_1996.LINE_WIDTH}" stroke-linecap="round" stroke-linejoin="round" />`
      );
    } else if (bond.order === 2) {
      const segs = computeDoubleBondSegments(bond, graph, showTerminalMethyls);
      bondSvgParts.push(
        `<line x1="${segs.line1[0].x.toFixed(2)}" y1="${segs.line1[0].y.toFixed(2)}" x2="${segs.line1[1].x.toFixed(2)}" y2="${segs.line1[1].y.toFixed(2)}" stroke="${ACS_1996.STROKE_COLOR}" stroke-width="${ACS_1996.LINE_WIDTH}" stroke-linecap="round" />`,
        `<line x1="${segs.line2[0].x.toFixed(2)}" y1="${segs.line2[0].y.toFixed(2)}" x2="${segs.line2[1].x.toFixed(2)}" y2="${segs.line2[1].y.toFixed(2)}" stroke="${ACS_1996.STROKE_COLOR}" stroke-width="${ACS_1996.LINE_WIDTH}" stroke-linecap="round" />`
      );
    } else if (bond.order === 3) {
      const dx = p2.x - p1.x;
      const dy = p2.y - p1.y;
      const len = Math.hypot(dx, dy) || 1;
      const nx = (-dy / len) * ACS_1996.BOND_SPACING;
      const ny = (dx / len) * ACS_1996.BOND_SPACING;
      bondSvgParts.push(
        `<line x1="${p1.x.toFixed(2)}" y1="${p1.y.toFixed(2)}" x2="${p2.x.toFixed(2)}" y2="${p2.y.toFixed(2)}" stroke="${ACS_1996.STROKE_COLOR}" stroke-width="${ACS_1996.LINE_WIDTH}" stroke-linecap="round" />`,
        `<line x1="${(p1.x + nx).toFixed(2)}" y1="${(p1.y + ny).toFixed(2)}" x2="${(p2.x + nx).toFixed(2)}" y2="${(p2.y + ny).toFixed(2)}" stroke="${ACS_1996.STROKE_COLOR}" stroke-width="${ACS_1996.LINE_WIDTH}" stroke-linecap="round" />`,
        `<line x1="${(p1.x - nx).toFixed(2)}" y1="${(p1.y - ny).toFixed(2)}" x2="${(p2.x - nx).toFixed(2)}" y2="${(p2.y - ny).toFixed(2)}" stroke="${ACS_1996.STROKE_COLOR}" stroke-width="${ACS_1996.LINE_WIDTH}" stroke-linecap="round" />`
      );
    } else {
      bondSvgParts.push(
        `<line x1="${p1.x.toFixed(2)}" y1="${p1.y.toFixed(2)}" x2="${p2.x.toFixed(2)}" y2="${p2.y.toFixed(2)}" stroke="${ACS_1996.STROKE_COLOR}" stroke-width="${ACS_1996.LINE_WIDTH}" stroke-linecap="round" />`
      );
    }
  }

  const atomSvgParts: string[] = [];
  for (const atom of atoms) {
    const { visible, display, alignRight } = resolveAtomDisplayLabel(
      atom,
      graph,
      showTerminalMethyls
    );
    if (!visible) continue;
    const tokens = tokenizeChemicalLabel(display);
    const anchor = alignRight ? 'end' : 'start';
    const xOffset = alignRight ? 4.6 : -4.6;

    let currentShift = 0;
    const tspans = tokens
      .map((tok) => {
        const targetShift =
          tok.kind === 'sub'
            ? ACS_1996.SUBSCRIPT_OFFSET_Y
            : tok.kind === 'sup'
            ? ACS_1996.SUPERSCRIPT_OFFSET_Y
            : 0;
        const dy = targetShift - currentShift;
        currentShift = targetShift;
        const fSize =
          tok.kind === 'normal'
            ? ACS_1996.FONT_SIZE
            : ACS_1996.SUBSCRIPT_FONT_SIZE;
        const dyAttr = dy !== 0 ? ` dy="${dy.toFixed(1)}"` : '';
        return `<tspan font-size="${fSize}"${dyAttr}>${escapeXml(tok.text)}</tspan>`;
      })
      .join('');

    atomSvgParts.push(
      `<circle cx="${atom.x.toFixed(2)}" cy="${atom.y.toFixed(2)}" r="7.5" fill="${ACS_1996.BG_COLOR}" />`,
      `<text x="${(atom.x + xOffset).toFixed(2)}" y="${(atom.y + 4.5).toFixed(2)}" text-anchor="${anchor}" font-family="${ACS_1996.FONT_FAMILY}" font-size="${ACS_1996.FONT_SIZE}" fill="${ACS_1996.STROKE_COLOR}">${tspans}</text>`
    );
  }

  const symbolSvgParts: string[] = [];
  for (const sym of symbols) {
    const pos = computeSymbolWorldPosition(sym, graph);
    if (sym.kind === 'plus' || sym.kind === 'minus') {
      const r = ACS_1996.CHARGE_CIRCLE_RADIUS;
      symbolSvgParts.push(
        `<circle cx="${pos.x.toFixed(2)}" cy="${pos.y.toFixed(2)}" r="${r}" fill="${ACS_1996.BG_COLOR}" stroke="${ACS_1996.STROKE_COLOR}" stroke-width="1.25" />`,
        `<line x1="${(pos.x - 3.3).toFixed(2)}" y1="${pos.y.toFixed(2)}" x2="${(pos.x + 3.3).toFixed(2)}" y2="${pos.y.toFixed(2)}" stroke="${ACS_1996.STROKE_COLOR}" stroke-width="1.35" stroke-linecap="round" />`
      );
      if (sym.kind === 'plus') {
        symbolSvgParts.push(
          `<line x1="${pos.x.toFixed(2)}" y1="${(pos.y - 3.3).toFixed(2)}" x2="${pos.x.toFixed(2)}" y2="${(pos.y + 3.3).toFixed(2)}" stroke="${ACS_1996.STROKE_COLOR}" stroke-width="1.35" stroke-linecap="round" />`
        );
      }
    } else if (sym.kind === 'radical') {
      symbolSvgParts.push(
        `<circle cx="${pos.x.toFixed(2)}" cy="${pos.y.toFixed(2)}" r="${ACS_1996.RADICAL_DOT_RADIUS}" fill="${ACS_1996.STROKE_COLOR}" />`
      );
    } else if (sym.kind === 'lone_pair') {
      const half = ACS_1996.LONE_PAIR_SPACING / 2;
      const px = -Math.sin(sym.angleRad) * half;
      const py = Math.cos(sym.angleRad) * half;
      symbolSvgParts.push(
        `<circle cx="${(pos.x + px).toFixed(2)}" cy="${(pos.y + py).toFixed(2)}" r="${ACS_1996.LONE_PAIR_DOT_RADIUS}" fill="${ACS_1996.STROKE_COLOR}" />`,
        `<circle cx="${(pos.x - px).toFixed(2)}" cy="${(pos.y - py).toFixed(2)}" r="${ACS_1996.LONE_PAIR_DOT_RADIUS}" fill="${ACS_1996.STROKE_COLOR}" />`
      );
    }
  }

  const arrowSvgParts: string[] = [];
  for (const arr of rxnArrows) {
    if (arr.style === 'straight') {
      const g = buildStraightArrowGeometry(arr.start, arr.end);
      arrowSvgParts.push(
        `<line x1="${arr.start.x.toFixed(2)}" y1="${arr.start.y.toFixed(2)}" x2="${g.shaftEnd.x.toFixed(2)}" y2="${g.shaftEnd.y.toFixed(2)}" stroke="${ACS_1996.STROKE_COLOR}" stroke-width="${ACS_1996.LINE_WIDTH}" stroke-linecap="round" />`,
        `<polygon points="${g.headPoints}" fill="${ACS_1996.STROKE_COLOR}" />`
      );
    } else if (arr.style === 'resonance') {
      const g = buildResonanceArrowGeometry(arr.start, arr.end);
      arrowSvgParts.push(
        `<line x1="${g.shaftStart.x.toFixed(2)}" y1="${g.shaftStart.y.toFixed(2)}" x2="${g.shaftEnd.x.toFixed(2)}" y2="${g.shaftEnd.y.toFixed(2)}" stroke="${ACS_1996.STROKE_COLOR}" stroke-width="${ACS_1996.LINE_WIDTH}" stroke-linecap="round" />`,
        `<polygon points="${g.startHeadPoints}" fill="${ACS_1996.STROKE_COLOR}" />`,
        `<polygon points="${g.endHeadPoints}" fill="${ACS_1996.STROKE_COLOR}" />`
      );
    } else if (arr.style === 'equilibrium') {
      const g = buildEquilibriumArrowGeometry(arr.start, arr.end);
      arrowSvgParts.push(
        `<line x1="${g.topLine[0].x.toFixed(2)}" y1="${g.topLine[0].y.toFixed(2)}" x2="${g.topLine[1].x.toFixed(2)}" y2="${g.topLine[1].y.toFixed(2)}" stroke="${ACS_1996.STROKE_COLOR}" stroke-width="${ACS_1996.LINE_WIDTH}" stroke-linecap="round" />`,
        `<polygon points="${g.topHarpoonPoints}" fill="${ACS_1996.STROKE_COLOR}" />`,
        `<line x1="${g.bottomLine[0].x.toFixed(2)}" y1="${g.bottomLine[0].y.toFixed(2)}" x2="${g.bottomLine[1].x.toFixed(2)}" y2="${g.bottomLine[1].y.toFixed(2)}" stroke="${ACS_1996.STROKE_COLOR}" stroke-width="${ACS_1996.LINE_WIDTH}" stroke-linecap="round" />`,
        `<polygon points="${g.bottomHarpoonPoints}" fill="${ACS_1996.STROKE_COLOR}" />`
      );
    } else if (arr.style === 'retrosynthesis') {
      const g = buildRetrosynthesisArrowGeometry(arr.start, arr.end);
      arrowSvgParts.push(
        `<line x1="${g.line1[0].x.toFixed(2)}" y1="${g.line1[0].y.toFixed(2)}" x2="${g.line1[1].x.toFixed(2)}" y2="${g.line1[1].y.toFixed(2)}" stroke="${ACS_1996.STROKE_COLOR}" stroke-width="${ACS_1996.LINE_WIDTH}" stroke-linecap="round" />`,
        `<line x1="${g.line2[0].x.toFixed(2)}" y1="${g.line2[0].y.toFixed(2)}" x2="${g.line2[1].x.toFixed(2)}" y2="${g.line2[1].y.toFixed(2)}" stroke="${ACS_1996.STROKE_COLOR}" stroke-width="${ACS_1996.LINE_WIDTH}" stroke-linecap="round" />`,
        `<path d="${g.chevronPath}" fill="none" stroke="${ACS_1996.STROKE_COLOR}" stroke-width="${ACS_1996.LINE_WIDTH}" stroke-linecap="round" stroke-linejoin="round" />`
      );
    }
  }

  for (const m of mechArrows) {
    const col = m.color || ACS_1996.STROKE_COLOR;
    const g = buildMechanismArrowGeometry(m);
    arrowSvgParts.push(
      `<path d="${g.curvePath}" fill="none" stroke="${col}" stroke-width="${ACS_1996.LINE_WIDTH}" stroke-linecap="round" />`,
      `<polygon points="${g.headPoints}" fill="${col}" />`
    );
  }

  const bracketSvgParts: string[] = [];
  for (const br of brackets) {
    const g = buildBracketGeometry(br);
    bracketSvgParts.push(
      `<path d="${g.leftPath}" fill="none" stroke="${ACS_1996.STROKE_COLOR}" stroke-width="${ACS_1996.LINE_WIDTH}" stroke-linecap="round" stroke-linejoin="round" />`,
      `<path d="${g.rightPath}" fill="none" stroke="${ACS_1996.STROKE_COLOR}" stroke-width="${ACS_1996.LINE_WIDTH}" stroke-linecap="round" stroke-linejoin="round" />`
    );
    if (br.label.trim()) {
      bracketSvgParts.push(
        `<text x="${g.labelPos.x.toFixed(2)}" y="${g.labelPos.y.toFixed(2)}" font-family="${ACS_1996.FONT_FAMILY}" font-size="${ACS_1996.SUBSCRIPT_FONT_SIZE + 1}" font-style="${br.style === 'polymer' && /^[a-zA-Z]$/.test(br.label.trim()) ? 'italic' : 'normal'}" fill="${ACS_1996.STROKE_COLOR}">${escapeXml(br.label.trim())}</text>`
      );
    }
  }

  const textSvgParts: string[] = [];
  for (const tb of texts) {
    const tokens = tokenizeChemicalLabel(tb.text);
    let currentShift = 0;
    const tspans = tokens
      .map((tok) => {
        const targetShift =
          tok.kind === 'sub'
            ? ACS_1996.SUBSCRIPT_OFFSET_Y
            : tok.kind === 'sup'
            ? ACS_1996.SUPERSCRIPT_OFFSET_Y
            : 0;
        const dy = targetShift - currentShift;
        currentShift = targetShift;
        const fSize =
          tok.kind === 'normal'
            ? ACS_1996.FONT_SIZE
            : ACS_1996.SUBSCRIPT_FONT_SIZE;
        const dyAttr = dy !== 0 ? ` dy="${dy.toFixed(1)}"` : '';
        return `<tspan font-size="${fSize}"${dyAttr}>${escapeXml(tok.text)}</tspan>`;
      })
      .join('');
    textSvgParts.push(
      `<text x="${tb.x.toFixed(2)}" y="${tb.y.toFixed(2)}" font-family="${ACS_1996.FONT_FAMILY}" font-size="${ACS_1996.FONT_SIZE}" fill="${ACS_1996.STROKE_COLOR}">${tspans}</text>`
    );
  }

  return [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="${minX.toFixed(2)} ${minY.toFixed(2)} ${width} ${height}">`,
    `  <rect x="${minX.toFixed(2)}" y="${minY.toFixed(2)}" width="${width}" height="${height}" fill="${ACS_1996.BG_COLOR}" />`,
    `  <g id="bonds">`,
    ...bondSvgParts.map((s) => `    ${s}`),
    `  </g>`,
    `  <g id="atoms">`,
    ...atomSvgParts.map((s) => `    ${s}`),
    `  </g>`,
    `  <g id="symbols">`,
    ...symbolSvgParts.map((s) => `    ${s}`),
    `  </g>`,
    `  <g id="arrows">`,
    ...arrowSvgParts.map((s) => `    ${s}`),
    `  </g>`,
    `  <g id="brackets">`,
    ...bracketSvgParts.map((s) => `    ${s}`),
    `  </g>`,
    `  <g id="annotations">`,
    ...textSvgParts.map((s) => `    ${s}`),
    `  </g>`,
    `</svg>`,
  ].join('\n');
}

export function createSampleAspirin(): MolecularGraph {
  const cx = 420;
  const cy = 270;
  const L = ACS_1996.BOND_LENGTH;
  const cos30 = Math.cos(Math.PI / 6);

  const atoms: Record<string, Atom> = {
    a1: { id: 'a1', x: cx, y: cy - L, element: 'C' },
    a2: { id: 'a2', x: cx + L * cos30, y: cy - L / 2, element: 'C' },
    a3: { id: 'a3', x: cx + L * cos30, y: cy + L / 2, element: 'C' },
    a4: { id: 'a4', x: cx, y: cy + L, element: 'C' },
    a5: { id: 'a5', x: cx - L * cos30, y: cy + L / 2, element: 'C' },
    a6: { id: 'a6', x: cx - L * cos30, y: cy - L / 2, element: 'C' },
    a7: { id: 'a7', x: cx, y: cy - 2 * L, element: 'C' },
    a8: { id: 'a8', x: cx - L * cos30, y: cy - 2.5 * L, element: 'O', explicitLabel: true },
    a9: { id: 'a9', x: cx + L * cos30, y: cy - 2.5 * L, element: 'O', explicitLabel: true },
    a10: { id: 'a10', x: cx + 2 * L * cos30, y: cy - L, element: 'O', explicitLabel: true },
    a11: { id: 'a11', x: cx + 3 * L * cos30, y: cy - L / 2, element: 'C' },
    a12: { id: 'a12', x: cx + 3 * L * cos30, y: cy + L / 2, element: 'O', explicitLabel: true },
    a13: { id: 'a13', x: cx + 4 * L * cos30, y: cy - L, element: 'C' },
  };

  const bonds: Record<string, Bond> = {
    b1: { id: 'b1', from: 'a1', to: 'a2', order: 2, stereo: 'none', align: 'auto' },
    b2: { id: 'b2', from: 'a2', to: 'a3', order: 1, stereo: 'none', align: 'auto' },
    b3: { id: 'b3', from: 'a3', to: 'a4', order: 2, stereo: 'none', align: 'auto' },
    b4: { id: 'b4', from: 'a4', to: 'a5', order: 1, stereo: 'none', align: 'auto' },
    b5: { id: 'b5', from: 'a5', to: 'a6', order: 2, stereo: 'none', align: 'auto' },
    b6: { id: 'b6', from: 'a6', to: 'a1', order: 1, stereo: 'none', align: 'auto' },
    b7: { id: 'b7', from: 'a1', to: 'a7', order: 1, stereo: 'none', align: 'auto' },
    b8: { id: 'b8', from: 'a7', to: 'a8', order: 2, stereo: 'none', align: 'auto' },
    b9: { id: 'b9', from: 'a7', to: 'a9', order: 1, stereo: 'none', align: 'auto' },
    b10: { id: 'b10', from: 'a2', to: 'a10', order: 1, stereo: 'none', align: 'auto' },
    b11: { id: 'b11', from: 'a10', to: 'a11', order: 1, stereo: 'none', align: 'auto' },
    b12: { id: 'b12', from: 'a11', to: 'a12', order: 2, stereo: 'none', align: 'auto' },
    b13: { id: 'b13', from: 'a11', to: 'a13', order: 1, stereo: 'none', align: 'auto' },
  };

  const texts: Record<string, TextBox> = {
    t1: {
      id: 't1',
      x: cx - 35,
      y: cy + L + 42,
      text: 'Aspirin (C9H8O4)',
    },
  };

  return {
    ...createEmptyGraph(),
    atoms,
    bonds,
    texts,
  };
}

export function createSampleIbuprofen(): MolecularGraph {
  const cx = 420;
  const cy = 260;
  const L = ACS_1996.BOND_LENGTH;
  const cos30 = Math.cos(Math.PI / 6);

  const atoms: Record<string, Atom> = {
    c1: { id: 'c1', x: cx - L * cos30, y: cy - L / 2, element: 'C' },
    c2: { id: 'c2', x: cx, y: cy - L, element: 'C' },
    c3: { id: 'c3', x: cx + L * cos30, y: cy - L / 2, element: 'C' },
    c4: { id: 'c4', x: cx + L * cos30, y: cy + L / 2, element: 'C' },
    c5: { id: 'c5', x: cx, y: cy + L, element: 'C' },
    c6: { id: 'c6', x: cx - L * cos30, y: cy + L / 2, element: 'C' },
    c7: { id: 'c7', x: cx - 2 * L * cos30, y: cy + L, element: 'C' },
    c8: { id: 'c8', x: cx - 3 * L * cos30, y: cy + L / 2, element: 'C' },
    c9: { id: 'c9', x: cx - 4 * L * cos30, y: cy + L, element: 'C' },
    c10: { id: 'c10', x: cx - 3 * L * cos30, y: cy - L / 2, element: 'C' },
    c11: { id: 'c11', x: cx + 2 * L * cos30, y: cy - L, element: 'C' },
    c12: { id: 'c12', x: cx + 2 * L * cos30, y: cy - 2 * L, element: 'C', explicitLabel: true },
    c13: { id: 'c13', x: cx + 3 * L * cos30, y: cy - L / 2, element: 'C' },
    o14: { id: 'o14', x: cx + 3 * L * cos30, y: cy + L / 2, element: 'O', explicitLabel: true },
    o15: { id: 'o15', x: cx + 4 * L * cos30, y: cy - L, element: 'O', explicitLabel: true },
  };

  const bonds: Record<string, Bond> = {
    ib1: { id: 'ib1', from: 'c1', to: 'c2', order: 2, stereo: 'none', align: 'auto' },
    ib2: { id: 'ib2', from: 'c2', to: 'c3', order: 1, stereo: 'none', align: 'auto' },
    ib3: { id: 'ib3', from: 'c3', to: 'c4', order: 2, stereo: 'none', align: 'auto' },
    ib4: { id: 'ib4', from: 'c4', to: 'c5', order: 1, stereo: 'none', align: 'auto' },
    ib5: { id: 'ib5', from: 'c5', to: 'c6', order: 2, stereo: 'none', align: 'auto' },
    ib6: { id: 'ib6', from: 'c6', to: 'c1', order: 1, stereo: 'none', align: 'auto' },
    ib7: { id: 'ib7', from: 'c6', to: 'c7', order: 1, stereo: 'none', align: 'auto' },
    ib8: { id: 'ib8', from: 'c7', to: 'c8', order: 1, stereo: 'none', align: 'auto' },
    ib9: { id: 'ib9', from: 'c8', to: 'c9', order: 1, stereo: 'none', align: 'auto' },
    ib10: { id: 'ib10', from: 'c8', to: 'c10', order: 1, stereo: 'none', align: 'auto' },
    ib11: { id: 'ib11', from: 'c3', to: 'c11', order: 1, stereo: 'none', align: 'auto' },
    ib12: { id: 'ib12', from: 'c11', to: 'c12', order: 1, stereo: 'hashed', align: 'auto' },
    ib13: { id: 'ib13', from: 'c11', to: 'c13', order: 1, stereo: 'none', align: 'auto' },
    ib14: { id: 'ib14', from: 'c13', to: 'o14', order: 2, stereo: 'none', align: 'auto' },
    ib15: { id: 'ib15', from: 'c13', to: 'o15', order: 1, stereo: 'none', align: 'auto' },
  };

  const texts: Record<string, TextBox> = {
    it1: {
      id: 'it1',
      x: cx - 55,
      y: cy + L + 50,
      text: '(S)-Ibuprofen (C13H18O2)',
    },
  };

  return {
    ...createEmptyGraph(),
    atoms,
    bonds,
    texts,
  };
}

export function createSampleSteroidCore(): MolecularGraph {
  let g: MolecularGraph = createEmptyGraph();
  g = placeRingOnGraph(g, 'ring_6', { kind: 'empty', point: { x: 340, y: 290 } });

  const findRightmostBond = (graph: MolecularGraph): Bond | null => {
    let best: Bond | null = null;
    let bestX = -Infinity;
    for (const b of Object.values(graph.bonds)) {
      const a1 = graph.atoms[b.from];
      const a2 = graph.atoms[b.to];
      const mx = (a1.x + a2.x) / 2;
      if (mx > bestX) {
        bestX = mx;
        best = b;
      }
    }
    return best;
  };

  const bA = findRightmostBond(g);
  if (bA) {
    g = placeRingOnGraph(g, 'ring_6', {
      kind: 'bond',
      bondId: bA.id,
      clickPoint: { x: 420, y: 290 },
    });
  }

  let topRightBondB: Bond | null = null;
  let bestScore = -Infinity;
  for (const b of Object.values(g.bonds)) {
    const a1 = g.atoms[b.from];
    const a2 = g.atoms[b.to];
    const mx = (a1.x + a2.x) / 2;
    const my = (a1.y + a2.y) / 2;
    const score = mx - my * 0.9;
    if (score > bestScore) {
      bestScore = score;
      topRightBondB = b;
    }
  }
  if (topRightBondB) {
    g = placeRingOnGraph(g, 'ring_6', {
      kind: 'bond',
      bondId: topRightBondB.id,
      clickPoint: { x: 460, y: 220 },
    });
  }

  const bC = findRightmostBond(g);
  if (bC) {
    g = placeRingOnGraph(g, 'ring_5', {
      kind: 'bond',
      bondId: bC.id,
      clickPoint: { x: 540, y: 230 },
    });
  }

  g.texts['st1'] = {
    id: 'st1',
    x: 350,
    y: 365,
    text: 'Gonane Steroid Core (C17H28)',
  };

  return g;
}

export function createSampleBocPhenylalanine(): MolecularGraph {
  const cx = 420;
  const cy = 260;
  const L = ACS_1996.BOND_LENGTH;
  const cos30 = Math.cos(Math.PI / 6);

  const atoms: Record<string, Atom> = {
    p1: { id: 'p1', x: cx - 2 * L * cos30, y: cy, element: 'Boc', explicitLabel: true },
    p2: { id: 'p2', x: cx - L * cos30, y: cy - L / 2, element: 'N', explicitLabel: true },
    p3: { id: 'p3', x: cx, y: cy, element: 'C' },
    p4: { id: 'p4', x: cx + L * cos30, y: cy - L / 2, element: 'CO2Me', explicitLabel: true },
    p5: { id: 'p5', x: cx, y: cy + L, element: 'C' },
    p6: { id: 'p6', x: cx + L * cos30, y: cy + 1.5 * L, element: 'Ph', explicitLabel: true },
  };

  const bonds: Record<string, Bond> = {
    pb1: { id: 'pb1', from: 'p1', to: 'p2', order: 1, stereo: 'none', align: 'auto' },
    pb2: { id: 'pb2', from: 'p2', to: 'p3', order: 1, stereo: 'none', align: 'auto' },
    pb3: { id: 'pb3', from: 'p3', to: 'p4', order: 1, stereo: 'none', align: 'auto' },
    pb4: { id: 'pb4', from: 'p3', to: 'p5', order: 1, stereo: 'hashed', align: 'auto' },
    pb5: { id: 'pb5', from: 'p5', to: 'p6', order: 1, stereo: 'none', align: 'auto' },
  };

  const texts: Record<string, TextBox> = {
    pt1: {
      id: 'pt1',
      x: cx - 65,
      y: cy + 2.3 * L,
      text: 'Boc-Phe-OMe (C15H21NO4)',
    },
  };

  return {
    ...createEmptyGraph(),
    atoms,
    bonds,
    texts,
  };
}

/**
 * Mẫu Phase 3: Cơ chế thế thân hạch lưỡng phân tử SN2 (Mũi tên cơ chế Bezier 2e, cặp e tự do, điện tích âm ⊖, mũi tên phản ứng & ngoặc vuông).
 */
export function createSampleSN2Mechanism(): MolecularGraph {
  const y = 260;

  const atoms: Record<string, Atom> = {
    nu: { id: 'nu', x: 150, y, element: 'HO', explicitLabel: true, charge: 0 },
    subC: { id: 'subC', x: 255, y, element: 'C', explicitLabel: true },
    subBr: { id: 'subBr', x: 305, y, element: 'Br', explicitLabel: true },
    prodC: { id: 'prodC', x: 540, y, element: 'C', explicitLabel: true },
    prodO: { id: 'prodO', x: 495, y, element: 'O', explicitLabel: true },
    leaveBr: { id: 'leaveBr', x: 645, y, element: 'Br', explicitLabel: true, charge: 0 },
  };

  const bonds: Record<string, Bond> = {
    sb1: { id: 'sb1', from: 'subC', to: 'subBr', order: 1, stereo: 'none', align: 'auto' },
    pb1: { id: 'pb1', from: 'prodO', to: 'prodC', order: 1, stereo: 'none', align: 'auto' },
  };

  const symbols: Record<string, ChemicalSymbol> = {
    sym1: {
      id: 'sym1',
      x: 165,
      y,
      kind: 'lone_pair',
      anchorAtomId: 'nu',
      angleRad: 0,
      offsetDist: 14,
    },
    sym2: {
      id: 'sym2',
      x: 150,
      y: y - 17,
      kind: 'minus',
      anchorAtomId: 'nu',
      angleRad: -Math.PI / 2,
      offsetDist: 17,
    },
    sym3: {
      id: 'sym3',
      x: 645,
      y: y - 17,
      kind: 'minus',
      anchorAtomId: 'leaveBr',
      angleRad: -Math.PI / 2,
      offsetDist: 17,
    },
  };

  const tail1 = { x: 166, y: y - 4 };
  const head1 = { x: 247, y: y - 8 };
  const tail2 = { x: 280, y: y - 3 };
  const head2 = { x: 307, y: y - 10 };

  const mechanismArrows: Record<string, MechanismArrow> = {
    ma1: {
      id: 'ma1',
      tail: tail1,
      head: head1,
      control: computeControlFromApex(tail1, head1, { x: 206, y: y - 42 }),
      electronCount: 2,
      color: ACS_1996.MECHANISM_RED_COLOR,
    },
    ma2: {
      id: 'ma2',
      tail: tail2,
      head: head2,
      control: computeControlFromApex(tail2, head2, { x: 294, y: y - 28 }),
      electronCount: 2,
      color: ACS_1996.MECHANISM_RED_COLOR,
    },
  };

  const reactionArrows: Record<string, ReactionArrow> = {
    ra1: {
      id: 'ra1',
      start: { x: 348, y },
      end: { x: 452, y },
      style: 'straight',
    },
  };

  const brackets: Record<string, ChemicalBracket> = {
    br1: {
      id: 'br1',
      x1: 472,
      y1: y - 28,
      x2: 576,
      y2: y + 24,
      style: 'square',
      label: '',
    },
  };

  const texts: Record<string, TextBox> = {
    txPlus1: { id: 'txPlus1', x: 200, y: y + 5, text: '+' },
    txCond: { id: 'txCond', x: 365, y: y - 12, text: 'Acetone' },
    txSubCond: { id: 'txSubCond', x: 382, y: y + 18, text: 'SN2' },
    txPlus2: { id: 'txPlus2', x: 604, y: y + 5, text: '+' },
  };

  return {
    atoms,
    bonds,
    texts,
    reactionArrows,
    mechanismArrows,
    symbols,
    brackets,
  };
}


/**
 * Mẫu Phase 4 minh họa đồng thời tâm bất đối (S) và nối đôi lập thể (E):
 * (2S,3E)-2-Hydroxy-4-phenylbut-3-enoic acid
 */
export function createSampleStereoEZDemo(): MolecularGraph {
  const cx = 360;
  const cy = 270;
  const L = ACS_1996.BOND_LENGTH;
  const cos30 = Math.cos(Math.PI / 6);

  const atoms: Record<string, Atom> = {
    s1: { id: 's1', x: cx - 2 * L * cos30, y: cy - L / 2, element: 'O', explicitLabel: true },
    s2: { id: 's2', x: cx - L * cos30, y: cy, element: 'C' },
    s3: { id: 's3', x: cx - L * cos30, y: cy + L, element: 'O', explicitLabel: true },
    s4: { id: 's4', x: cx, y: cy - L / 2, element: 'C' },
    s5: { id: 's5', x: cx, y: cy - 1.5 * L, element: 'O', explicitLabel: true },
    s6: { id: 's6', x: cx + L * cos30, y: cy, element: 'C' },
    s7: { id: 's7', x: cx + 2 * L * cos30, y: cy - L / 2, element: 'C' },
    s8: { id: 's8', x: cx + 3 * L * cos30, y: cy, element: 'Ph', explicitLabel: true },
  };

  const bonds: Record<string, Bond> = {
    sb1: { id: 'sb1', from: 's2', to: 's1', order: 1, stereo: 'none', align: 'auto' },
    sb2: { id: 'sb2', from: 's2', to: 's3', order: 2, stereo: 'none', align: 'auto' },
    sb3: { id: 'sb3', from: 's2', to: 's4', order: 1, stereo: 'none', align: 'auto' },
    sb4: { id: 'sb4', from: 's4', to: 's5', order: 1, stereo: 'wedged', align: 'auto' },
    sb5: { id: 'sb5', from: 's4', to: 's6', order: 1, stereo: 'none', align: 'auto' },
    sb6: { id: 'sb6', from: 's6', to: 's7', order: 2, stereo: 'none', align: 'auto' },
    sb7: { id: 'sb7', from: 's7', to: 's8', order: 1, stereo: 'none', align: 'auto' },
  };

  const texts: Record<string, TextBox> = {
    stx1: {
      id: 'stx1',
      x: cx - 75,
      y: cy + L + 45,
      text: '(2S,3E)-2-Hydroxy-4-phenylbut-3-enoic acid',
    },
  };

  return {
    ...createEmptyGraph(),
    atoms,
    bonds,
    texts,
  };
}
