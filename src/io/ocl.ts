import { ACS_1996 } from '../core/constants';
import {
  Atom,
  BondOrder,
  BondStereo,
  MolecularGraph,
  Point,
} from '../core/types';
import { lookupNickname } from '../engine/chemistry';
import {
  cloneGraph,
  createEmptyGraph,
  createId,
  findExistingBond,
  getAtomNeighbors,
  normalizeAngle,
} from '../engine/geometry';
import {
  exportGraphToMolfileV2000,
  parseMolfileV2000ToGraph,
} from './molfile';

interface OCLMoleculeInstance {
  inventCoordinates: () => void;
  toMolfile: () => string;
  toIsomericSmiles: () => string;
}

interface OCLNamespace {
  Molecule: {
    fromSmiles: (smiles: string) => OCLMoleculeInstance;
    fromMolfile: (molfile: string) => OCLMoleculeInstance;
  };
}

const OCL_CDN_URL =
  'https://cdn.jsdelivr.net/npm/openchemlib@8.18.0/dist/openchemlib-full.js';

let oclLoadPromise: Promise<OCLNamespace | null> | null = null;

function getGlobalOCL(): OCLNamespace | null {
  const g = globalThis as unknown as { OCL?: OCLNamespace };
  if (g.OCL && g.OCL.Molecule) {
    return g.OCL;
  }
  return null;
}

/**
 * Tự động nạp thư viện OpenChemLib (openchemlib-full 8.18.0) vào runtime trình duyệt.
 * Trong dự án Vite local, có thể gán trực tiếp window.OCL = OCL hoặc dùng chung hàm cầu nối này.
 */
export function ensureOpenChemLibLoaded(): Promise<OCLNamespace | null> {
  const existing = getGlobalOCL();
  if (existing) return Promise.resolve(existing);
  if (typeof document === 'undefined') return Promise.resolve(null);
  if (oclLoadPromise) return oclLoadPromise;

  oclLoadPromise = new Promise((resolve) => {
    try {
      const script = document.createElement('script');
      script.src = OCL_CDN_URL;
      script.async = true;
      script.onload = () => {
        resolve(getGlobalOCL());
      };
      script.onerror = () => {
        resolve(null);
      };
      document.head.appendChild(script);
    } catch {
      resolve(null);
    }
  });

  return oclLoadPromise;
}

export function isOpenChemLibReady(): boolean {
  return Boolean(getGlobalOCL());
}

/**
 * Thuật toán dàn trang tọa độ 2D cây & vòng phân tử thuần TypeScript (ACS 40px, góc 120°/180°/90°)
 * Đảm bảo Clean Up Structure và Import SMILES hoạt động tức thì 100% ngay cả khi ngoại tuyến hoặc có chứa Nicknames.
 */
export function layoutMolecularGraph2D(
  sourceGraph: MolecularGraph,
  targetCenter?: Point
): MolecularGraph {
  const graph = cloneGraph(sourceGraph);
  const atomIds = Object.keys(graph.atoms);
  if (atomIds.length <= 1) return graph;

  let origCx = 0;
  let origCy = 0;
  for (const id of atomIds) {
    origCx += graph.atoms[id].x;
    origCy += graph.atoms[id].y;
  }
  origCx /= atomIds.length;
  origCy /= atomIds.length;
  const finalCenter = targetCenter || { x: origCx, y: origCy };

  const adj: Record<string, Array<{ to: string; order: BondOrder }>> = {};
  for (const id of atomIds) adj[id] = [];
  for (const b of Object.values(graph.bonds)) {
    if (adj[b.from] && adj[b.to]) {
      adj[b.from].push({ to: b.to, order: b.order });
      adj[b.to].push({ to: b.from, order: b.order });
    }
  }

  const findShortestCycleThroughEdge = (u: string, v: string): string[] | null => {
    const q: Array<{ id: string; path: string[] }> = [{ id: u, path: [u] }];
    const seenDepth: Record<string, number> = { [u]: 0 };
    while (q.length > 0) {
      const curr = q.shift()!;
      if (curr.path.length > 8) continue;
      for (const edge of adj[curr.id]) {
        if (curr.id === u && edge.to === v) continue;
        if (edge.to === v) {
          return [...curr.path, v];
        }
        if (
          !curr.path.includes(edge.to) &&
          (seenDepth[edge.to] === undefined ||
            curr.path.length < seenDepth[edge.to])
        ) {
          seenDepth[edge.to] = curr.path.length;
          q.push({ id: edge.to, path: [...curr.path, edge.to] });
        }
      }
    }
    return null;
  };

  const cycles: string[][] = [];
  const cycleSignatureSet = new Set<string>();
  for (const b of Object.values(graph.bonds)) {
    const cyc = findShortestCycleThroughEdge(b.from, b.to);
    if (cyc && cyc.length >= 3) {
      const sig = [...cyc].sort().join('|');
      if (!cycleSignatureSet.has(sig)) {
        cycleSignatureSet.add(sig);
        cycles.push(cyc);
      }
    }
  }
  cycles.sort((a, b) => b.length - a.length);

  const placed = new Set<string>();
  const coords: Record<string, Point> = {};
  const L = ACS_1996.BOND_LENGTH;

  let compOffsetX = 0;

  const placeConnectedComponent = (seedId: string) => {
    const compVisited = new Set<string>([seedId]);
    const compQueue = [seedId];
    while (compQueue.length > 0) {
      const cur = compQueue.shift()!;
      for (const nb of adj[cur]) {
        if (!compVisited.has(nb.to)) {
          compVisited.add(nb.to);
          compQueue.push(nb.to);
        }
      }
    }

    const compCycles = cycles.filter((c) => compVisited.has(c[0]));

    if (compCycles.length > 0) {
      const firstRing = compCycles[0];
      const n = firstRing.length;
      const r = L / (2 * Math.sin(Math.PI / n));
      const startAng = n === 6 ? -Math.PI / 2 : -Math.PI / 2;
      for (let i = 0; i < n; i++) {
        const theta = startAng + (i * 2 * Math.PI) / n;
        coords[firstRing[i]] = {
          x: compOffsetX + r * Math.cos(theta),
          y: r * Math.sin(theta),
        };
        placed.add(firstRing[i]);
      }

      const remainingRings = compCycles.slice(1);
      for (let pass = 0; pass < remainingRings.length * 2; pass++) {
        for (const ring of remainingRings) {
          if (ring.every((id) => placed.has(id))) continue;
          const m = ring.length;
          let sharedIdxA = -1;
          let sharedIdxB = -1;
          for (let i = 0; i < m; i++) {
            const u = ring[i];
            const v = ring[(i + 1) % m];
            if (placed.has(u) && placed.has(v)) {
              sharedIdxA = i;
              sharedIdxB = (i + 1) % m;
              break;
            }
          }
          if (sharedIdxA !== -1) {
            const u = ring[sharedIdxA];
            const v = ring[sharedIdxB];
            const pu = coords[u];
            const pv = coords[v];
            const abx = pv.x - pu.x;
            const aby = pv.y - pu.y;
            const abLen = Math.hypot(abx, aby) || L;
            const nx = -aby / abLen;
            const ny = abx / abLen;
            const midX = (pu.x + pv.x) / 2;
            const midY = (pu.y + pv.y) / 2;

            let placedDot = 0;
            let cnt = 0;
            for (const pid of placed) {
              if (pid === u || pid === v || !compVisited.has(pid)) continue;
              placedDot +=
                (coords[pid].x - midX) * nx + (coords[pid].y - midY) * ny;
              cnt += 1;
            }
            const side: 1 | -1 = cnt > 0 && placedDot > 0 ? -1 : 1;
            const turn = -side * ((2 * Math.PI) / m);
            let heading = Math.atan2(aby, abx);
            let curr = { ...pv };
            for (let step = 1; step <= m - 2; step++) {
              heading -= turn;
              curr = {
                x: curr.x + abLen * Math.cos(heading),
                y: curr.y + abLen * Math.sin(heading),
              };
              const targetId = ring[(sharedIdxB + step) % m];
              if (!placed.has(targetId)) {
                coords[targetId] = curr;
                placed.add(targetId);
              }
            }
          }
        }
      }
    } else {
      coords[seedId] = { x: compOffsetX, y: 0 };
      placed.add(seedId);
    }

    const bfsTree = Array.from(placed).filter((id) => compVisited.has(id));
    let zigToggle = 1;

    while (bfsTree.length > 0) {
      const parentId = bfsTree.shift()!;
      const pCoord = coords[parentId];
      const unplacedNbs = adj[parentId].filter((e) => !placed.has(e.to));
      if (unplacedNbs.length === 0) continue;

      const placedNbs = adj[parentId].filter((e) => placed.has(e.to));

      if (placedNbs.length === 0) {
        const baseAngles = [-Math.PI / 6, Math.PI / 2, (5 * Math.PI) / 6, -Math.PI / 2];
        unplacedNbs.forEach((nb, idx) => {
          const ang = baseAngles[idx % baseAngles.length];
          coords[nb.to] = {
            x: pCoord.x + Math.cos(ang) * L,
            y: pCoord.y + Math.sin(ang) * L,
          };
          placed.add(nb.to);
          bfsTree.push(nb.to);
        });
      } else if (placedNbs.length === 1) {
        const prev = placedNbs[0];
        const prevPt = coords[prev.to];
        const inAngle = Math.atan2(pCoord.y - prevPt.y, pCoord.x - prevPt.x);

        if (unplacedNbs.length === 1) {
          const nb = unplacedNbs[0];
          let outAngle: number;
          if (nb.order === 3 || prev.order === 3) {
            outAngle = inAngle;
          } else {
            const candA = inAngle + Math.PI / 3;
            const candB = inAngle - Math.PI / 3;
            const grandPlaced = adj[prev.to].filter(
              (g) => g.to !== parentId && placed.has(g.to)
            );
            if (grandPlaced.length > 0) {
              const gp = coords[grandPlaced[0].to];
              const ptA = {
                x: pCoord.x + Math.cos(candA) * L,
                y: pCoord.y + Math.sin(candA) * L,
              };
              const ptB = {
                x: pCoord.x + Math.cos(candB) * L,
                y: pCoord.y + Math.sin(candB) * L,
              };
              const dA = Math.hypot(ptA.x - gp.x, ptA.y - gp.y);
              const dB = Math.hypot(ptB.x - gp.x, ptB.y - gp.y);
              outAngle = dA >= dB ? candA : candB;
            } else {
              outAngle = zigToggle > 0 ? candA : candB;
              zigToggle *= -1;
            }
          }
          coords[nb.to] = {
            x: pCoord.x + Math.cos(outAngle) * L,
            y: pCoord.y + Math.sin(outAngle) * L,
          };
          placed.add(nb.to);
          bfsTree.push(nb.to);
        } else if (unplacedNbs.length === 2) {
          const angs = [inAngle - Math.PI / 3, inAngle + Math.PI / 3];
          unplacedNbs.forEach((nb, idx) => {
            coords[nb.to] = {
              x: pCoord.x + Math.cos(angs[idx]) * L,
              y: pCoord.y + Math.sin(angs[idx]) * L,
            };
            placed.add(nb.to);
            bfsTree.push(nb.to);
          });
        } else {
          const angs = [inAngle - Math.PI / 2, inAngle, inAngle + Math.PI / 2];
          unplacedNbs.forEach((nb, idx) => {
            const a = angs[idx % angs.length];
            coords[nb.to] = {
              x: pCoord.x + Math.cos(a) * L,
              y: pCoord.y + Math.sin(a) * L,
            };
            placed.add(nb.to);
            bfsTree.push(nb.to);
          });
        }
      } else {
        const usedAngles = placedNbs
          .map((p) =>
            normalizeAngle(
              Math.atan2(coords[p.to].y - pCoord.y, coords[p.to].x - pCoord.x)
            )
          )
          .sort((a, b) => a - b);

        let maxGap = -1;
        let gapStart = 0;
        for (let i = 0; i < usedAngles.length; i++) {
          const a1 = usedAngles[i];
          const a2 =
            i + 1 < usedAngles.length
              ? usedAngles[i + 1]
              : usedAngles[0] + 2 * Math.PI;
          if (a2 - a1 > maxGap) {
            maxGap = a2 - a1;
            gapStart = a1;
          }
        }

        unplacedNbs.forEach((nb, idx) => {
          const frac = (idx + 1) / (unplacedNbs.length + 1);
          const ang = gapStart + maxGap * frac;
          coords[nb.to] = {
            x: pCoord.x + Math.cos(ang) * L,
            y: pCoord.y + Math.sin(ang) * L,
          };
          placed.add(nb.to);
          bfsTree.push(nb.to);
        });
      }
    }

    let maxCompX = compOffsetX;
    for (const id of compVisited) {
      if (coords[id]) {
        maxCompX = Math.max(maxCompX, coords[id].x);
      }
    }
    compOffsetX = maxCompX + L * 2.4;
  };

  for (const id of atomIds) {
    if (!placed.has(id)) {
      placeConnectedComponent(id);
    }
  }

  let newCx = 0;
  let newCy = 0;
  for (const id of atomIds) {
    newCx += coords[id].x;
    newCy += coords[id].y;
  }
  newCx /= atomIds.length;
  newCy /= atomIds.length;

  for (const id of atomIds) {
    graph.atoms[id] = {
      ...graph.atoms[id],
      x: finalCenter.x + (coords[id].x - newCx),
      y: finalCenter.y + (coords[id].y - newCy),
    };
  }

  return graph;
}

/**
 * Bộ phân tích cú pháp SMILES thuần TypeScript (hỗ trợ vòng thơm c1ccccc1, đóng vòng 1..9 & %10, nhánh (...), liên kết =/#, [N+]/[O-]/[C@H]).
 */
function parseSmilesFallback(
  smiles: string,
  targetCenter: Point
): MolecularGraph {
  const s = smiles.trim();
  if (!s) throw new Error('Chuỗi SMILES rỗng');

  const graph = createEmptyGraph();
  const aromaticAtomIds = new Set<string>();
  const ringClosures: Record<
    string,
    { atomId: string; order: BondOrder | null }
  > = {};
  const branchStack: string[] = [];

  let currentAtomId: string | null = null;
  let pendingOrder: BondOrder | null = null;
  let pendingStereo: BondStereo = 'none';
  let disconnectedNext = false;

  let i = 0;
  while (i < s.length) {
    const ch = s[i];

    if (ch === ' ' || ch === '\t') {
      break;
    }
    if (ch === '.') {
      disconnectedNext = true;
      currentAtomId = null;
      pendingOrder = null;
      pendingStereo = 'none';
      i += 1;
      continue;
    }
    if (ch === '(') {
      if (currentAtomId) branchStack.push(currentAtomId);
      i += 1;
      continue;
    }
    if (ch === ')') {
      currentAtomId = branchStack.pop() || currentAtomId;
      pendingOrder = null;
      i += 1;
      continue;
    }
    if (ch === '-') {
      pendingOrder = 1;
      i += 1;
      continue;
    }
    if (ch === '=') {
      pendingOrder = 2;
      i += 1;
      continue;
    }
    if (ch === '#') {
      pendingOrder = 3;
      i += 1;
      continue;
    }
    if (ch === '/' || ch === '\\') {
      pendingOrder = 1;
      i += 1;
      continue;
    }
    if (ch === ':') {
      pendingOrder = 1;
      i += 1;
      continue;
    }

    if (/\d/.test(ch) || ch === '%') {
      let ringKey = ch;
      if (ch === '%') {
        ringKey = s.slice(i + 1, i + 3);
        i += 3;
      } else {
        i += 1;
      }
      if (!currentAtomId) continue;

      const openEntry = ringClosures[ringKey];
      if (!openEntry) {
        ringClosures[ringKey] = {
          atomId: currentAtomId,
          order: pendingOrder,
        };
      } else {
        const ord: BondOrder = pendingOrder || openEntry.order || 1;
        if (
          openEntry.atomId !== currentAtomId &&
          !findExistingBond(openEntry.atomId, currentAtomId, graph.bonds)
        ) {
          const bid = createId('bond');
          graph.bonds[bid] = {
            id: bid,
            from: openEntry.atomId,
            to: currentAtomId,
            order: ord,
            stereo: 'none',
            align: 'auto',
          };
        }
        delete ringClosures[ringKey];
      }
      pendingOrder = null;
      continue;
    }

    let element = 'C';
    let charge = 0;
    let isAromatic = false;
    let chiralTag: '@' | '@@' | null = null;

    if (ch === '[') {
      const closeIdx = s.indexOf(']', i);
      if (closeIdx === -1) throw new Error('Thiếu dấu đóng ngoặc vuông ] trong SMILES');
      const inner = s.slice(i + 1, closeIdx);
      i = closeIdx + 1;

      const elMatch = inner.match(/^(?:\d+)?([A-Za-z][a-z]?)/);
      if (!elMatch) throw new Error(`Ký hiệu nguyên tử không hợp lệ: [${inner}]`);
      const rawSym = elMatch[1];
      if (/^[cnospb]$/.test(rawSym)) {
        isAromatic = true;
        element = rawSym.toUpperCase();
      } else {
        element = rawSym[0].toUpperCase() + (rawSym[1] ? rawSym[1].toLowerCase() : '');
      }

      if (inner.includes('@@')) chiralTag = '@@';
      else if (inner.includes('@')) chiralTag = '@';

      const plusMatch = inner.match(/\+(\d*)/);
      const minusMatch = inner.match(/-(\d*)/);
      if (plusMatch) {
        charge = plusMatch[1]
          ? parseInt(plusMatch[1], 10)
          : (inner.match(/\+/g) || []).length;
      } else if (minusMatch) {
        charge = -(minusMatch[1]
          ? parseInt(minusMatch[1], 10)
          : (inner.match(/-/g) || []).length);
      }
    } else if (ch === 'C' && s[i + 1] === 'l') {
      element = 'Cl';
      i += 2;
    } else if (ch === 'B' && s[i + 1] === 'r') {
      element = 'Br';
      i += 2;
    } else if (/^[BCNOPSFI]$/.test(ch)) {
      element = ch;
      i += 1;
    } else if (/^[bcnops]$/.test(ch)) {
      element = ch.toUpperCase();
      isAromatic = true;
      i += 1;
    } else {
      throw new Error(`Ký tự SMILES không nhận diện được: "${ch}" tại vị trí ${i + 1}`);
    }

    const newId = createId('atom');
    const atom: Atom = {
      id: newId,
      x: 0,
      y: 0,
      element,
      explicitLabel: element !== 'C',
      charge,
    };
    graph.atoms[newId] = atom;
    if (isAromatic) aromaticAtomIds.add(newId);

    if (currentAtomId && !disconnectedNext) {
      const bid = createId('bond');
      graph.bonds[bid] = {
        id: bid,
        from: currentAtomId,
        to: newId,
        order: pendingOrder || 1,
        stereo: pendingStereo,
        align: 'auto',
      };
    }

    if (chiralTag === '@') {
      pendingStereo = 'hashed';
    } else if (chiralTag === '@@') {
      pendingStereo = 'wedged';
    } else {
      pendingStereo = 'none';
    }

    disconnectedNext = false;
    pendingOrder = null;
    currentAtomId = newId;
  }

  if (aromaticAtomIds.size > 0) {
    const doubleSatisfied = new Set<string>();
    for (const b of Object.values(graph.bonds)) {
      if (b.order >= 2) {
        doubleSatisfied.add(b.from);
        doubleSatisfied.add(b.to);
      }
    }
    for (const aid of aromaticAtomIds) {
      const a = graph.atoms[aid];
      if (a && ['O', 'S'].includes(a.element)) {
        doubleSatisfied.add(aid);
      }
      if (a && a.element === 'N' && getAtomNeighbors(aid, graph).length >= 3) {
        doubleSatisfied.add(aid);
      }
    }
    for (const b of Object.values(graph.bonds)) {
      if (
        b.order === 1 &&
        aromaticAtomIds.has(b.from) &&
        aromaticAtomIds.has(b.to) &&
        !doubleSatisfied.has(b.from) &&
        !doubleSatisfied.has(b.to)
      ) {
        b.order = 2;
        doubleSatisfied.add(b.from);
        doubleSatisfied.add(b.to);
      }
    }
  }

  return layoutMolecularGraph2D(graph, targetCenter);
}

/**
 * Chuyển chuỗi SMILES sang đồ thị phân tử chuẩn ACS 1996 (ưu tiên OpenChemLib inventCoordinates, tự động fallback thuần TS).
 */
export function parseSmilesToGraph(
  smiles: string,
  targetCenter: Point = { x: 430, y: 270 }
): MolecularGraph {
  const ocl = getGlobalOCL();
  if (ocl) {
    const mol = ocl.Molecule.fromSmiles(smiles.trim());
    mol.inventCoordinates();
    const molblock = mol.toMolfile();
    return parseMolfileV2000ToGraph(molblock, targetCenter);
  }
  return parseSmilesFallback(smiles, targetCenter);
}

/**
 * Sinh chuỗi Isomeric SMILES từ đồ thị phân tử hiện tại (ưu tiên OpenChemLib toIsomericSmiles, fallback DFS chuẩn).
 */
export function exportGraphToSmiles(sourceGraph: MolecularGraph): string {
  if (Object.keys(sourceGraph.atoms).length === 0) return '';

  const molblock = exportGraphToMolfileV2000(sourceGraph);
  const ocl = getGlobalOCL();
  if (ocl) {
    try {
      const mol = ocl.Molecule.fromMolfile(molblock);
      return mol.toIsomericSmiles();
    } catch {
      // Fallback sang bộ sinh DFS SMILES thuần TypeScript bên dưới
    }
  }

  const expanded = parseMolfileV2000ToGraph(molblock);
  const visitedAtoms = new Set<string>();
  const visitedBonds = new Set<string>();
  const ringNumbers: Record<string, number[]> = {};
  const bondRingNum: Record<string, number> = {};
  let ringCounter = 0;

  const markBackEdges = (u: string, parentBondId: string | null) => {
    visitedAtoms.add(u);
    for (const { atom: nb, bond } of getAtomNeighbors(u, expanded)) {
      if (bond.id === parentBondId) continue;
      if (visitedBonds.has(bond.id)) continue;
      visitedBonds.add(bond.id);
      if (visitedAtoms.has(nb.id)) {
        ringCounter += 1;
        bondRingNum[bond.id] = ringCounter;
        if (!ringNumbers[u]) ringNumbers[u] = [];
        if (!ringNumbers[nb.id]) ringNumbers[nb.id] = [];
        ringNumbers[u].push(ringCounter);
        ringNumbers[nb.id].push(ringCounter);
      } else {
        markBackEdges(nb.id, bond.id);
      }
    }
  };

  const componentsSmiles: string[] = [];
  const emitted = new Set<string>();

  const formatAtomToken = (a: Atom): string => {
    const chg = a.charge || 0;
    const organic = ['B', 'C', 'N', 'O', 'P', 'S', 'F', 'Cl', 'Br', 'I'];
    if (chg === 0 && organic.includes(a.element)) {
      return a.element;
    }
    const chgStr =
      chg === 0
        ? ''
        : chg === 1
        ? '+'
        : chg === -1
        ? '-'
        : chg > 1
        ? `+${chg}`
        : `${chg}`;
    return `[${a.element}${chgStr}]`;
  };

  const buildDfsString = (u: string, inBondOrder: BondOrder | null): string => {
    emitted.add(u);
    const atom = expanded.atoms[u];
    const prefix =
      inBondOrder === 2 ? '=' : inBondOrder === 3 ? '#' : '';

    let ringStr = '';
    for (const b of Object.values(expanded.bonds)) {
      if ((b.from === u || b.to === u) && bondRingNum[b.id]) {
        const rn = bondRingNum[b.id];
        const ordChar = b.order === 2 ? '=' : b.order === 3 ? '#' : '';
        const numPart = rn >= 10 ? `%${rn}` : `${rn}`;
        ringStr += `${ordChar}${numPart}`;
      }
    }

    const children = getAtomNeighbors(u, expanded).filter(
      ({ atom: nb, bond }) => !emitted.has(nb.id) && !bondRingNum[bond.id]
    );

    let out = `${prefix}${formatAtomToken(atom)}${ringStr}`;
    if (children.length === 0) return out;

    for (let i = 0; i < children.length - 1; i++) {
      out += `(${buildDfsString(children[i].atom.id, children[i].bond.order)})`;
    }
    const last = children[children.length - 1];
    out += buildDfsString(last.atom.id, last.bond.order);
    return out;
  };

  for (const id of Object.keys(expanded.atoms)) {
    if (!visitedAtoms.has(id)) {
      markBackEdges(id, null);
    }
  }
  for (const id of Object.keys(expanded.atoms)) {
    if (!emitted.has(id)) {
      componentsSmiles.push(buildDfsString(id, null));
    }
  }

  return componentsSmiles.join('.');
}

/**
 * Clean Up Structure (Chuẩn hóa toàn diện hình học phân tử 2D về chuẩn ACS Document 1996: cạnh 40px, góc đa giác đều & zigzag 120°).
 * Nếu không có Nicknames và OpenChemLib đã sẵn sàng, sử dụng OCL inventCoordinates() kết hợp bảo toàn ID & đối tượng đồ họa Phase 3.
 */
export function cleanUpMolecularStructure(
  sourceGraph: MolecularGraph
): MolecularGraph {
  const atomList = Object.values(sourceGraph.atoms);
  if (atomList.length <= 1) return cloneGraph(sourceGraph);

  const hasNicknames = atomList.some((a) => Boolean(lookupNickname(a.element)));
  const ocl = getGlobalOCL();

  if (ocl && !hasNicknames) {
    try {
      let cx = 0;
      let cy = 0;
      for (const a of atomList) {
        cx += a.x;
        cy += a.y;
      }
      cx /= atomList.length;
      cy /= atomList.length;

      const molblock = exportGraphToMolfileV2000(sourceGraph);
      const mol = ocl.Molecule.fromMolfile(molblock);
      mol.inventCoordinates();
      const cleanedMolblock = mol.toMolfile();
      const parsed = parseMolfileV2000ToGraph(cleanedMolblock, { x: cx, y: cy });
      const parsedAtoms = Object.values(parsed.atoms);

      if (parsedAtoms.length === atomList.length) {
        const nextGraph = cloneGraph(sourceGraph);
        atomList.forEach((origAtom, idx) => {
          nextGraph.atoms[origAtom.id] = {
            ...origAtom,
            x: parsedAtoms[idx].x,
            y: parsedAtoms[idx].y,
          };
        });
        return nextGraph;
      }
    } catch {
      // Nếu OCL gặp cấu trúc đặc biệt, chuyển sang bộ dàn trang 2D nội bộ
    }
  }

  return layoutMolecularGraph2D(sourceGraph);
}
