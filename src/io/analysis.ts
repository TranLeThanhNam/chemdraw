import { Atom, Bond, MolecularGraph, Point } from '../core/types';
import {
  computeImplicitHydrogens,
  expandNicknameOnGraph,
  getElementValenceRule,
  lookupNickname,
} from '../engine/chemistry';
import {
  cloneGraph,
  findSmallestCycleForBond,
  getAtomNeighbors,
} from '../engine/geometry';

/**
 * Khối lượng nguyên tử trung bình chuẩn IUPAC (g/mol)
 */
const STANDARD_ATOMIC_WEIGHT: Record<string, number> = {
  H: 1.008,
  B: 10.81,
  C: 12.011,
  N: 14.007,
  O: 15.999,
  F: 18.9984,
  Na: 22.98977,
  Mg: 24.305,
  Al: 26.98154,
  Si: 28.085,
  P: 30.97376,
  S: 32.06,
  Cl: 35.45,
  K: 39.0983,
  Ca: 40.078,
  Fe: 55.845,
  Cu: 63.546,
  Zn: 65.38,
  Se: 78.971,
  Br: 79.904,
  Ag: 107.8682,
  Sn: 118.71,
  I: 126.90447,
};

/**
 * Khối lượng đồng vị đơn bền phổ biến nhất chuẩn NIST (Monoisotopic Exact Mass, Da)
 */
const MONOISOTOPIC_MASS: Record<string, number> = {
  H: 1.007825032,
  B: 11.00930536,
  C: 12.0,
  N: 14.003074004,
  O: 15.994914619,
  F: 18.998403163,
  Na: 22.989769282,
  Mg: 23.985041697,
  Al: 26.98153853,
  Si: 27.976926535,
  P: 30.973761998,
  S: 31.972071174,
  Cl: 34.968852682,
  K: 38.963706487,
  Ca: 39.962590863,
  Fe: 55.93493633,
  Cu: 62.92959772,
  Zn: 63.92914201,
  Se: 79.9165218,
  Br: 78.9183376,
  Ag: 106.9050916,
  Sn: 119.90220163,
  I: 126.9044719,
};

/**
 * Số hiệu nguyên tử Z phục vụ quy tắc ưu tiên Cahn-Ingold-Prelog (CIP)
 */
export const ATOMIC_NUMBER: Record<string, number> = {
  H: 1,
  B: 5,
  C: 6,
  N: 7,
  O: 8,
  F: 9,
  Na: 11,
  Mg: 12,
  Al: 13,
  Si: 14,
  P: 15,
  S: 16,
  Cl: 17,
  K: 19,
  Ca: 20,
  Fe: 26,
  Cu: 29,
  Zn: 30,
  Se: 34,
  Br: 35,
  Ag: 47,
  Sn: 50,
  I: 53,
};

export interface ElementPercentItem {
  element: string;
  count: number;
  massContribution: number;
  percentage: number;
}

export interface ChemicalAnalysisReport {
  hasAtoms: boolean;
  formulaPlain: string;
  formulaFormatted: string;
  molecularWeight: string;
  exactMass: string;
  dbe: string;
  heavyAtomCount: number;
  totalAtomCount: number;
  elements: ElementPercentItem[];
  acsSummaryText: string;
}

function toSubscriptUnicode(n: number): string {
  const map = ['₀', '₁', '₂', '₃', '₄', '₅', '₆', '₇', '₈', '₉'];
  return String(n)
    .split('')
    .map((c) => map[Number(c)] ?? c)
    .join('');
}

/**
 * Bung toàn bộ các nhóm viết tắt Nickname (Ph, Boc, Ts, OTf, TMS, CO2Me...) trên bản sao đồ thị
 * để phục vụ tính CIP lập thể (R/S, E/Z) và xuất Molfile V2000 chính xác.
 */
export function expandAllNicknamesForAnalysis(
  sourceGraph: MolecularGraph
): MolecularGraph {
  let working = cloneGraph(sourceGraph);
  for (let pass = 0; pass < 3; pass++) {
    const nickIds = Object.keys(working.atoms).filter((id) =>
      Boolean(lookupNickname(working.atoms[id].element))
    );
    if (nickIds.length === 0) break;
    let changed = false;
    for (const id of nickIds) {
      const res = expandNicknameOnGraph(working, id);
      if (res) {
        working = res.graph;
        changed = true;
      }
    }
    if (!changed) break;
  }
  return working;
}

/**
 * Tính toán Bảng Analysis chuẩn ChemDraw:
 * - Công thức phân tử theo hệ Hill (CTPT)
 * - Molecular Weight (MW, g/mol)
 * - Monoisotopic Exact Mass (5 chữ số thập phân, Da)
 * - Độ bất bão hòa DBE (Double Bond Equivalents)
 * - Thành phần % khối lượng từng nguyên tố + chuỗi chuẩn xuất bản ACS Anal. Calcd
 */
export function computeChemicalAnalysis(
  graph: MolecularGraph
): ChemicalAnalysisReport {
  const atoms = Object.values(graph.atoms);
  if (atoms.length === 0) {
    return {
      hasAtoms: false,
      formulaPlain: '—',
      formulaFormatted: '—',
      molecularWeight: '0.00',
      exactMass: '0.00000',
      dbe: '0',
      heavyAtomCount: 0,
      totalAtomCount: 0,
      elements: [],
      acsSummaryText: '',
    };
  }

  const counts: Record<string, number> = {};
  const addCount = (el: string, qty: number) => {
    if (qty <= 0) return;
    counts[el] = (counts[el] || 0) + qty;
  };

  for (const atom of atoms) {
    const nick = lookupNickname(atom.element);
    if (nick) {
      for (const [el, q] of Object.entries(nick.formulaCounts)) {
        addCount(el, q);
      }
      continue;
    }

    const rule = getElementValenceRule(atom.element, atom.charge || 0);
    if (rule) {
      addCount(atom.element, 1);
      addCount('H', computeImplicitHydrogens(atom, graph));
    } else {
      const rx = /([A-Z][a-z]?)(\d*)/g;
      let matched = false;
      let m: RegExpExecArray | null;
      while ((m = rx.exec(atom.element)) !== null) {
        matched = true;
        addCount(m[1], m[2] ? parseInt(m[2], 10) : 1);
      }
      if (!matched) addCount(atom.element, 1);
    }
  }

  const orderedEls: string[] = [];
  if (counts['C']) {
    orderedEls.push('C');
    if (counts['H']) orderedEls.push('H');
  }
  for (const k of Object.keys(counts).sort()) {
    if (k !== 'C' && !(counts['C'] && k === 'H') && counts[k] > 0) {
      orderedEls.push(k);
    }
  }

  const formulaPlain = orderedEls
    .map((el) => `${el}${counts[el] > 1 ? counts[el] : ''}`)
    .join('');
  const formulaFormatted = orderedEls
    .map((el) => `${el}${counts[el] > 1 ? toSubscriptUnicode(counts[el]) : ''}`)
    .join('');

  let mwTotal = 0;
  let exactTotal = 0;
  let allKnown = true;

  for (const el of orderedEls) {
    const qty = counts[el];
    if (
      STANDARD_ATOMIC_WEIGHT[el] !== undefined &&
      MONOISOTOPIC_MASS[el] !== undefined
    ) {
      mwTotal += STANDARD_ATOMIC_WEIGHT[el] * qty;
      exactTotal += MONOISOTOPIC_MASS[el] * qty;
    } else {
      allKnown = false;
    }
  }

  const elements: ElementPercentItem[] = orderedEls.map((el) => {
    const qty = counts[el];
    const mass = (STANDARD_ATOMIC_WEIGHT[el] || 0) * qty;
    const pct = mwTotal > 0 ? (mass / mwTotal) * 100 : 0;
    return {
      element: el,
      count: qty,
      massContribution: mass,
      percentage: pct,
    };
  });

  const cCount = (counts['C'] || 0) + (counts['Si'] || 0);
  const hCount =
    (counts['H'] || 0) +
    (counts['F'] || 0) +
    (counts['Cl'] || 0) +
    (counts['Br'] || 0) +
    (counts['I'] || 0);
  const nCount = (counts['N'] || 0) + (counts['P'] || 0) + (counts['B'] || 0);
  const dbeVal = Math.max(0, cCount - hCount / 2 + nCount / 2 + 1);

  let totalAtomCount = 0;
  let heavyAtomCount = 0;
  for (const [el, q] of Object.entries(counts)) {
    totalAtomCount += q;
    if (el !== 'H') heavyAtomCount += q;
  }

  const acsParts = elements.map(
    (item) => `${item.element}, ${item.percentage.toFixed(2)}`
  );
  const acsSummaryText = allKnown
    ? `Anal. Calcd for ${formulaPlain}: ${acsParts.join('; ')}.`
    : '';

  return {
    hasAtoms: true,
    formulaPlain,
    formulaFormatted,
    molecularWeight: allKnown ? mwTotal.toFixed(2) : '—',
    exactMass: allKnown ? exactTotal.toFixed(5) : '—',
    dbe: Number.isInteger(dbeVal) ? String(dbeVal) : dbeVal.toFixed(1),
    heavyAtomCount,
    totalAtomCount,
    elements,
    acsSummaryText,
  };
}

export interface AtomStereoLabel {
  atomId: string;
  descriptor: '(R)' | '(S)';
  position: Point;
}

export interface BondStereoLabel {
  bondId: string;
  descriptor: '(E)' | '(Z)';
  position: Point;
}

export interface StereochemistryPerception {
  atoms: Record<string, AtomStereoLabel>;
  bonds: Record<string, BondStereoLabel>;
}

/**
 * Tạo chữ ký cây phân nhánh theo quy tắc ưu tiên Cahn-Ingold-Prelog (CIP) độ sâu 6 lớp:
 * Liên kết đôi/ba tự động nhân bản nguyên tử ảo (duplicate phantom atoms) đúng chuẩn IUPAC CIP.
 */
function buildCIPSubstituentSignature(
  rootId: string,
  firstNeighborId: string | '__IMPLICIT_H__',
  firstBondOrder: number,
  graph: MolecularGraph
): number[][] {
  if (firstNeighborId === '__IMPLICIT_H__') {
    return [[1]];
  }

  const maxDepth = 6;
  const layers: number[][] = [];

  interface FrontierNode {
    atomId: string;
    parentId: string;
    isPhantom: boolean;
    atomicNum: number;
    visitedPath: Set<string>;
  }

  const firstAtom = graph.atoms[firstNeighborId];
  const firstZ = firstAtom ? ATOMIC_NUMBER[firstAtom.element] || 6 : 1;

  let frontier: FrontierNode[] = [
    {
      atomId: firstNeighborId,
      parentId: rootId,
      isPhantom: false,
      atomicNum: firstZ,
      visitedPath: new Set([rootId, firstNeighborId]),
    },
  ];

  for (let dup = 1; dup < firstBondOrder; dup++) {
    frontier.push({
      atomId: firstNeighborId,
      parentId: rootId,
      isPhantom: true,
      atomicNum: firstZ,
      visitedPath: new Set([rootId]),
    });
  }

  for (let depth = 0; depth < maxDepth; depth++) {
    if (frontier.length === 0) break;
    const layerZ = frontier
      .map((f) => f.atomicNum)
      .sort((a, b) => b - a);
    layers.push(layerZ);

    const nextFrontier: FrontierNode[] = [];
    for (const node of frontier) {
      if (node.isPhantom) continue;
      const atom = graph.atoms[node.atomId];
      if (!atom) continue;

      const nbs = getAtomNeighbors(atom.id, graph);
      for (const { atom: nbAtom, bond } of nbs) {
        if (nbAtom.id === node.parentId) {
          for (let dup = 1; dup < bond.order; dup++) {
            const pZ = ATOMIC_NUMBER[nbAtom.element] || 6;
            nextFrontier.push({
              atomId: nbAtom.id,
              parentId: atom.id,
              isPhantom: true,
              atomicNum: pZ,
              visitedPath: new Set(node.visitedPath),
            });
          }
          continue;
        }

        const nbZ = ATOMIC_NUMBER[nbAtom.element] || 6;
        if (node.visitedPath.has(nbAtom.id)) {
          for (let k = 0; k < bond.order; k++) {
            nextFrontier.push({
              atomId: nbAtom.id,
              parentId: atom.id,
              isPhantom: true,
              atomicNum: nbZ,
              visitedPath: new Set(node.visitedPath),
            });
          }
        } else {
          const nextVisited = new Set(node.visitedPath);
          nextVisited.add(nbAtom.id);
          nextFrontier.push({
            atomId: nbAtom.id,
            parentId: atom.id,
            isPhantom: false,
            atomicNum: nbZ,
            visitedPath: nextVisited,
          });
          for (let dup = 1; dup < bond.order; dup++) {
            nextFrontier.push({
              atomId: nbAtom.id,
              parentId: atom.id,
              isPhantom: true,
              atomicNum: nbZ,
              visitedPath: new Set(node.visitedPath),
            });
          }
        }
      }

      const impH = computeImplicitHydrogens(atom, graph);
      for (let h = 0; h < impH; h++) {
        nextFrontier.push({
          atomId: '__H__',
          parentId: atom.id,
          isPhantom: true,
          atomicNum: 1,
          visitedPath: new Set(node.visitedPath),
        });
      }
    }

    frontier = nextFrontier;
  }

  return layers;
}

/**
 * So sánh thứ tự ưu tiên CIP giữa 2 nhánh thế:
 * Trả về < 0 nếu A có độ ưu tiên CAO hơn B, > 0 nếu B cao hơn A, 0 nếu tương đương hoàn toàn (achiral).
 */
function compareCIPSignatures(sigA: number[][], sigB: number[][]): number {
  const len = Math.max(sigA.length, sigB.length);
  for (let i = 0; i < len; i++) {
    const la = sigA[i] || [];
    const lb = sigB[i] || [];
    const m = Math.max(la.length, lb.length);
    for (let j = 0; j < m; j++) {
      const za = la[j] ?? 0;
      const zb = lb[j] ?? 0;
      if (za !== zb) {
        return zb - za;
      }
    }
  }
  return 0;
}

function det3x3(
  a: [number, number, number],
  b: [number, number, number],
  c: [number, number, number]
): number {
  return (
    a[0] * (b[1] * c[2] - b[2] * c[1]) -
    a[1] * (b[0] * c[2] - b[2] * c[0]) +
    a[2] * (b[0] * c[1] - b[1] * c[0])
  );
}

/**
 * Nhận diện tự động nhãn hóa học lập thể chuẩn IUPAC CIP:
 * - Tâm bất đối tứ diện (R) / (S) thông qua định thức thể tích có dấu 3D từ liên kết Wedge/Hash.
 * - Liên kết đôi lập thể (E) / (Z) thông qua vị trí hình học tương đối của hai nhóm ưu tiên cao nhất.
 */
export function perceiveStereochemistry(
  sourceGraph: MolecularGraph
): StereochemistryPerception {
  const expanded = expandAllNicknamesForAnalysis(sourceGraph);
  const atomLabels: Record<string, AtomStereoLabel> = {};
  const bondLabels: Record<string, BondStereoLabel> = {};

  for (const atomId of Object.keys(sourceGraph.atoms)) {
    const atom = expanded.atoms[atomId];
    if (!atom) continue;
    if (!['C', 'Si', 'N', 'S', 'P'].includes(atom.element)) continue;

    const nbs = getAtomNeighbors(atomId, expanded);
    if (nbs.some((n) => n.bond.order !== 1 || n.bond.stereo === 'wavy')) {
      continue;
    }

    const impH = computeImplicitHydrogens(atom, expanded);
    if (nbs.length + impH !== 4 || nbs.length < 3 || impH > 1) {
      continue;
    }

    let hasStereoWedgeOrHash = false;
    for (const { bond } of nbs) {
      if (bond.stereo === 'wedged' || bond.stereo === 'hashed') {
        hasStereoWedgeOrHash = true;
      }
    }
    if (!hasStereoWedgeOrHash) continue;

    interface Substituent3D {
      id: string;
      sig: number[][];
      vec: [number, number, number];
    }

    const subs: Substituent3D[] = [];
    let inPlaneSumX = 0;
    let inPlaneSumY = 0;
    let stereoZSum = 0;

    for (const { atom: nbAtom, bond } of nbs) {
      const dxSvg = nbAtom.x - atom.x;
      const dySvg = nbAtom.y - atom.y;
      const len2D = Math.hypot(dxSvg, dySvg) || 1;
      const xChem = dxSvg / len2D;
      const yChem = -dySvg / len2D;

      let zChem = 0;
      if (bond.stereo === 'wedged') {
        zChem = bond.from === atomId ? 1.0 : -1.0;
      } else if (bond.stereo === 'hashed') {
        zChem = bond.from === atomId ? -1.0 : 1.0;
      }

      if (zChem === 0) {
        inPlaneSumX += xChem;
        inPlaneSumY += yChem;
      }
      stereoZSum += zChem;

      subs.push({
        id: nbAtom.id,
        sig: buildCIPSubstituentSignature(atomId, nbAtom.id, 1, expanded),
        vec: [xChem, yChem, zChem],
      });
    }

    if (impH === 1) {
      const bisLen = Math.hypot(inPlaneSumX, inPlaneSumY);
      const hx = bisLen > 0.05 ? -inPlaneSumX / bisLen : 0;
      const hy = bisLen > 0.05 ? -inPlaneSumY / bisLen : 0;
      const hz = stereoZSum >= 0 ? -1.0 : 1.0;
      subs.push({
        id: '__IMPLICIT_H__',
        sig: buildCIPSubstituentSignature(atomId, '__IMPLICIT_H__', 1, expanded),
        vec: [hx, hy, hz],
      });
    }

    if (subs.length !== 4) continue;

    subs.sort((a, b) => compareCIPSignatures(a.sig, b.sig));

    let allDistinct = true;
    for (let i = 0; i < 3; i++) {
      if (compareCIPSignatures(subs[i].sig, subs[i + 1].sig) === 0) {
        allDistinct = false;
        break;
      }
    }
    if (!allDistinct) continue;

    const v1 = subs[0].vec;
    const v2 = subs[1].vec;
    const v3 = subs[2].vec;
    const v4 = subs[3].vec;

    const u1: [number, number, number] = [
      v1[0] - v4[0],
      v1[1] - v4[1],
      v1[2] - v4[2],
    ];
    const u2: [number, number, number] = [
      v2[0] - v4[0],
      v2[1] - v4[1],
      v2[2] - v4[2],
    ];
    const u3: [number, number, number] = [
      v3[0] - v4[0],
      v3[1] - v4[1],
      v3[2] - v4[2],
    ];

    const signedVol = det3x3(u1, u2, u3);
    if (Math.abs(signedVol) < 0.04) continue;

    const descriptor: '(R)' | '(S)' = signedVol < 0 ? '(R)' : '(S)';

    let avgNbDx = 0;
    let avgNbDy = 0;
    for (const { atom: nb } of getAtomNeighbors(atomId, sourceGraph)) {
      const d = Math.hypot(nb.x - atom.x, nb.y - atom.y) || 1;
      avgNbDx += (nb.x - atom.x) / d;
      avgNbDy += (nb.y - atom.y) / d;
    }
    const normLen = Math.hypot(avgNbDx, avgNbDy);
    const offX = normLen > 0.1 ? (-avgNbDx / normLen) * 14 : 0;
    const offY = normLen > 0.1 ? (-avgNbDy / normLen) * 14 : 14;

    atomLabels[atomId] = {
      atomId,
      descriptor,
      position: {
        x: sourceGraph.atoms[atomId].x + offX,
        y: sourceGraph.atoms[atomId].y + offY,
      },
    };
  }

  for (const bondId of Object.keys(sourceGraph.bonds)) {
    const bond = expanded.bonds[bondId];
    if (!bond || bond.order !== 2 || bond.stereo === 'wavy') continue;

    const a1 = expanded.atoms[bond.from];
    const a2 = expanded.atoms[bond.to];
    if (!a1 || !a2) continue;
    if (!['C', 'N'].includes(a1.element) || !['C', 'N'].includes(a2.element)) {
      continue;
    }

    const cycle = findSmallestCycleForBond(bond, expanded);
    if (cycle && cycle.length <= 7) continue;

    const subs1 = getAtomNeighbors(a1.id, expanded).filter(
      (n) => n.atom.id !== a2.id
    );
    const subs2 = getAtomNeighbors(a2.id, expanded).filter(
      (n) => n.atom.id !== a1.id
    );
    if (subs1.length === 0 || subs1.length > 2) continue;
    if (subs2.length === 0 || subs2.length > 2) continue;

    const dx = a2.x - a1.x;
    const dy = a2.y - a1.y;
    const bLen = Math.hypot(dx, dy) || 1;
    const nx = -dy / bLen;
    const ny = dx / bLen;

    const evalEndSide = (
      center: Atom,
      attached: Array<{ atom: Atom; bond: Bond }>
    ): number | null => {
      if (attached.length === 1) {
        const sub = attached[0];
        const sigSub = buildCIPSubstituentSignature(
          center.id,
          sub.atom.id,
          sub.bond.order,
          expanded
        );
        const sigH = buildCIPSubstituentSignature(
          center.id,
          '__IMPLICIT_H__',
          1,
          expanded
        );
        if (compareCIPSignatures(sigSub, sigH) === 0) return null;
        const proj =
          (sub.atom.x - center.x) * nx + (sub.atom.y - center.y) * ny;
        if (Math.abs(proj) < 3) return null;
        return proj > 0 ? 1 : -1;
      }

      const sA = attached[0];
      const sB = attached[1];
      const sigA = buildCIPSubstituentSignature(
        center.id,
        sA.atom.id,
        sA.bond.order,
        expanded
      );
      const sigB = buildCIPSubstituentSignature(
        center.id,
        sB.atom.id,
        sB.bond.order,
        expanded
      );
      const cmp = compareCIPSignatures(sigA, sigB);
      if (cmp === 0) return null;
      const highAtom = cmp < 0 ? sA.atom : sB.atom;
      const proj =
        (highAtom.x - center.x) * nx + (highAtom.y - center.y) * ny;
      if (Math.abs(proj) < 3) return null;
      return proj > 0 ? 1 : -1;
    };

    const side1 = evalEndSide(a1, subs1);
    const side2 = evalEndSide(a2, subs2);
    if (side1 === null || side2 === null) continue;

    const descriptor: '(E)' | '(Z)' = side1 * side2 > 0 ? '(Z)' : '(E)';
    const midX = (a1.x + a2.x) / 2;
    const midY = (a1.y + a2.y) / 2;

    bondLabels[bondId] = {
      bondId,
      descriptor,
      position: {
        x: midX - nx * 13,
        y: midY - ny * 13,
      },
    };
  }

  return { atoms: atomLabels, bonds: bondLabels };
}
