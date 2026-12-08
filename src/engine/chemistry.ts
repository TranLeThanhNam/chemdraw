import { ACS_1996 } from '../core/constants';
import {
  Atom,
  Bond,
  BondOrder,
  MolecularGraph,
  Point,
} from '../core/types';

export interface FragmentNodeSpec {
  dx: number;
  dy: number;
  element: string;
  explicitLabel?: boolean;
  charge?: number;
}

export interface FragmentEdgeSpec {
  fromIdx: number;
  toIdx: number;
  order: BondOrder;
}

export interface FragmentTemplate {
  nodes: FragmentNodeSpec[];
  edges: FragmentEdgeSpec[];
}

export interface NicknameDefinition {
  symbol: string;
  reversedSymbol: string;
  name: string;
  category: 'alkyl' | 'aryl' | 'acyl_protecting' | 'sulfonyl_silyl' | 'functional';
  anchorElement: string;
  maxAttachmentValence: number;
  formulaCounts: Record<string, number>;
  buildTemplate: (L: number) => FragmentTemplate;
}

function rotatePt(x: number, y: number, angleRad: number): Point {
  const c = Math.cos(angleRad);
  const s = Math.sin(angleRad);
  return {
    x: x * c - y * s,
    y: x * s + y * c,
  };
}

function buildPhenylAt(
  x0: number,
  y0: number,
  axisAngle: number,
  L: number,
  startNodeIndex: number
): {
  nodes: FragmentNodeSpec[];
  edges: FragmentEdgeSpec[];
  paraNodeIdx: number;
  paraOutPos: Point;
} {
  const c = Math.cos(axisAngle);
  const s = Math.sin(axisAngle);
  const cx = x0 + L * c;
  const cy = y0 + L * s;

  const nodes: FragmentNodeSpec[] = [];
  for (let k = 0; k < 6; k++) {
    const theta = axisAngle + Math.PI + (k * Math.PI) / 3;
    nodes.push({
      dx: cx + L * Math.cos(theta),
      dy: cy + L * Math.sin(theta),
      element: 'C',
    });
  }

  const orders: BondOrder[] = [2, 1, 2, 1, 2, 1];
  const edges: FragmentEdgeSpec[] = [];
  for (let k = 0; k < 6; k++) {
    edges.push({
      fromIdx: startNodeIndex + k,
      toIdx: startNodeIndex + ((k + 1) % 6),
      order: orders[k],
    });
  }

  const paraIdx = startNodeIndex + 3;
  const paraPos = {
    x: nodes[3].dx + L * c,
    y: nodes[3].dy + L * s,
  };

  return { nodes, edges, paraNodeIdx: paraIdx, paraOutPos: paraPos };
}

const COS30 = Math.cos(Math.PI / 6);
const SIN30 = 0.5;
const COS60 = 0.5;
const SIN60 = Math.sin(Math.PI / 3);

export const NICKNAME_DEFINITIONS: Record<string, NicknameDefinition> = {
  Me: {
    symbol: 'Me',
    reversedSymbol: 'Me',
    name: 'Methyl (-CH₃)',
    category: 'alkyl',
    anchorElement: 'C',
    maxAttachmentValence: 1,
    formulaCounts: { C: 1, H: 3 },
    buildTemplate: (L) => ({
      nodes: [
        { dx: 0, dy: 0, element: 'C' },
        { dx: 0, dy: -L, element: 'H', explicitLabel: true },
        { dx: L, dy: 0, element: 'H', explicitLabel: true },
        { dx: 0, dy: L, element: 'H', explicitLabel: true },
      ],
      edges: [
        { fromIdx: 0, toIdx: 1, order: 1 },
        { fromIdx: 0, toIdx: 2, order: 1 },
        { fromIdx: 0, toIdx: 3, order: 1 },
      ],
    }),
  },

  Et: {
    symbol: 'Et',
    reversedSymbol: 'Et',
    name: 'Ethyl (-CH₂CH₃)',
    category: 'alkyl',
    anchorElement: 'C',
    maxAttachmentValence: 1,
    formulaCounts: { C: 2, H: 5 },
    buildTemplate: (L) => ({
      nodes: [
        { dx: 0, dy: 0, element: 'C' },
        { dx: L * COS60, dy: -L * SIN60, element: 'C' },
      ],
      edges: [{ fromIdx: 0, toIdx: 1, order: 1 }],
    }),
  },

  Pr: {
    symbol: 'Pr',
    reversedSymbol: 'Pr',
    name: 'n-Propyl (-CH₂CH₂CH₃)',
    category: 'alkyl',
    anchorElement: 'C',
    maxAttachmentValence: 1,
    formulaCounts: { C: 3, H: 7 },
    buildTemplate: (L) => {
      const p1 = { x: L * COS60, y: -L * SIN60 };
      const p2 = { x: p1.x + L, y: p1.y };
      return {
        nodes: [
          { dx: 0, dy: 0, element: 'C' },
          { dx: p1.x, dy: p1.y, element: 'C' },
          { dx: p2.x, dy: p2.y, element: 'C' },
        ],
        edges: [
          { fromIdx: 0, toIdx: 1, order: 1 },
          { fromIdx: 1, toIdx: 2, order: 1 },
        ],
      };
    },
  },

  iPr: {
    symbol: 'iPr',
    reversedSymbol: 'iPr',
    name: 'Isopropyl (-CH(CH₃)₂)',
    category: 'alkyl',
    anchorElement: 'C',
    maxAttachmentValence: 1,
    formulaCounts: { C: 3, H: 7 },
    buildTemplate: (L) => ({
      nodes: [
        { dx: 0, dy: 0, element: 'C' },
        { dx: L * COS60, dy: -L * SIN60, element: 'C' },
        { dx: L * COS60, dy: L * SIN60, element: 'C' },
      ],
      edges: [
        { fromIdx: 0, toIdx: 1, order: 1 },
        { fromIdx: 0, toIdx: 2, order: 1 },
      ],
    }),
  },

  Bu: {
    symbol: 'Bu',
    reversedSymbol: 'Bu',
    name: 'n-Butyl (-(CH₂)₃CH₃)',
    category: 'alkyl',
    anchorElement: 'C',
    maxAttachmentValence: 1,
    formulaCounts: { C: 4, H: 9 },
    buildTemplate: (L) => {
      const p1 = { x: L * COS60, y: -L * SIN60 };
      const p2 = { x: p1.x + L, y: p1.y };
      const p3 = { x: p2.x + L * COS60, y: p2.y - L * SIN60 };
      return {
        nodes: [
          { dx: 0, dy: 0, element: 'C' },
          { dx: p1.x, dy: p1.y, element: 'C' },
          { dx: p2.x, dy: p2.y, element: 'C' },
          { dx: p3.x, dy: p3.y, element: 'C' },
        ],
        edges: [
          { fromIdx: 0, toIdx: 1, order: 1 },
          { fromIdx: 1, toIdx: 2, order: 1 },
          { fromIdx: 2, toIdx: 3, order: 1 },
        ],
      };
    },
  },

  tBu: {
    symbol: 'tBu',
    reversedSymbol: 'tBu',
    name: 'tert-Butyl (-C(CH₃)₃)',
    category: 'alkyl',
    anchorElement: 'C',
    maxAttachmentValence: 1,
    formulaCounts: { C: 4, H: 9 },
    buildTemplate: (L) => ({
      nodes: [
        { dx: 0, dy: 0, element: 'C' },
        { dx: 0, dy: -L, element: 'C' },
        { dx: L, dy: 0, element: 'C' },
        { dx: 0, dy: L, element: 'C' },
      ],
      edges: [
        { fromIdx: 0, toIdx: 1, order: 1 },
        { fromIdx: 0, toIdx: 2, order: 1 },
        { fromIdx: 0, toIdx: 3, order: 1 },
      ],
    }),
  },

  Ph: {
    symbol: 'Ph',
    reversedSymbol: 'Ph',
    name: 'Phenyl (-C₆H₅)',
    category: 'aryl',
    anchorElement: 'C',
    maxAttachmentValence: 1,
    formulaCounts: { C: 6, H: 5 },
    buildTemplate: (L) => {
      const ph = buildPhenylAt(0, 0, 0, L, 0);
      return { nodes: ph.nodes, edges: ph.edges };
    },
  },

  Bn: {
    symbol: 'Bn',
    reversedSymbol: 'Bn',
    name: 'Benzyl (-CH₂Ph)',
    category: 'aryl',
    anchorElement: 'C',
    maxAttachmentValence: 1,
    formulaCounts: { C: 7, H: 7 },
    buildTemplate: (L) => {
      const ipsoX = L * COS60;
      const ipsoY = -L * SIN60;
      const ph = buildPhenylAt(ipsoX, ipsoY, 0, L, 1);
      return {
        nodes: [{ dx: 0, dy: 0, element: 'C' }, ...ph.nodes],
        edges: [{ fromIdx: 0, toIdx: 1, order: 1 }, ...ph.edges],
      };
    },
  },

  Ac: {
    symbol: 'Ac',
    reversedSymbol: 'Ac',
    name: 'Acetyl (-C(=O)CH₃)',
    category: 'acyl_protecting',
    anchorElement: 'C',
    maxAttachmentValence: 1,
    formulaCounts: { C: 2, H: 3, O: 1 },
    buildTemplate: (L) => ({
      nodes: [
        { dx: 0, dy: 0, element: 'C' },
        { dx: L * COS60, dy: -L * SIN60, element: 'O', explicitLabel: true },
        { dx: L * COS60, dy: L * SIN60, element: 'C' },
      ],
      edges: [
        { fromIdx: 0, toIdx: 1, order: 2 },
        { fromIdx: 0, toIdx: 2, order: 1 },
      ],
    }),
  },

  Bz: {
    symbol: 'Bz',
    reversedSymbol: 'Bz',
    name: 'Benzoyl (-C(=O)Ph)',
    category: 'acyl_protecting',
    anchorElement: 'C',
    maxAttachmentValence: 1,
    formulaCounts: { C: 7, H: 5, O: 1 },
    buildTemplate: (L) => {
      const ipsoX = L * COS60;
      const ipsoY = L * SIN60;
      const ph = buildPhenylAt(ipsoX, ipsoY, Math.PI / 3, L, 2);
      return {
        nodes: [
          { dx: 0, dy: 0, element: 'C' },
          { dx: L * COS60, dy: -L * SIN60, element: 'O', explicitLabel: true },
          ...ph.nodes,
        ],
        edges: [
          { fromIdx: 0, toIdx: 1, order: 2 },
          { fromIdx: 0, toIdx: 2, order: 1 },
          ...ph.edges,
        ],
      };
    },
  },

  Boc: {
    symbol: 'Boc',
    reversedSymbol: 'Boc',
    name: 'tert-Butoxycarbonyl (-CO₂tBu)',
    category: 'acyl_protecting',
    anchorElement: 'C',
    maxAttachmentValence: 1,
    formulaCounts: { C: 5, H: 9, O: 2 },
    buildTemplate: (L) => {
      const ox = L * COS60;
      const oy = L * SIN60;
      const qx = ox + L;
      const qy = oy;
      return {
        nodes: [
          { dx: 0, dy: 0, element: 'C' },
          { dx: L * COS60, dy: -L * SIN60, element: 'O', explicitLabel: true },
          { dx: ox, dy: oy, element: 'O', explicitLabel: true },
          { dx: qx, dy: qy, element: 'C' },
          { dx: qx, dy: qy - L, element: 'C' },
          { dx: qx + L, dy: qy, element: 'C' },
          { dx: qx, dy: qy + L, element: 'C' },
        ],
        edges: [
          { fromIdx: 0, toIdx: 1, order: 2 },
          { fromIdx: 0, toIdx: 2, order: 1 },
          { fromIdx: 2, toIdx: 3, order: 1 },
          { fromIdx: 3, toIdx: 4, order: 1 },
          { fromIdx: 3, toIdx: 5, order: 1 },
          { fromIdx: 3, toIdx: 6, order: 1 },
        ],
      };
    },
  },

  Cbz: {
    symbol: 'Cbz',
    reversedSymbol: 'Cbz',
    name: 'Carboxybenzyl (-CO₂Bn)',
    category: 'acyl_protecting',
    anchorElement: 'C',
    maxAttachmentValence: 1,
    formulaCounts: { C: 8, H: 7, O: 2 },
    buildTemplate: (L) => {
      const ox = L * COS60;
      const oy = L * SIN60;
      const ch2x = ox + L;
      const ch2y = oy;
      const ipsoX = ch2x + L * COS60;
      const ipsoY = ch2y + L * SIN60;
      const ph = buildPhenylAt(ipsoX, ipsoY, 0, L, 4);
      return {
        nodes: [
          { dx: 0, dy: 0, element: 'C' },
          { dx: L * COS60, dy: -L * SIN60, element: 'O', explicitLabel: true },
          { dx: ox, dy: oy, element: 'O', explicitLabel: true },
          { dx: ch2x, dy: ch2y, element: 'C' },
          ...ph.nodes,
        ],
        edges: [
          { fromIdx: 0, toIdx: 1, order: 2 },
          { fromIdx: 0, toIdx: 2, order: 1 },
          { fromIdx: 2, toIdx: 3, order: 1 },
          { fromIdx: 3, toIdx: 4, order: 1 },
          ...ph.edges,
        ],
      };
    },
  },

  Ts: {
    symbol: 'Ts',
    reversedSymbol: 'Ts',
    name: 'Tosyl (-SO₂C₆H₄Me-p)',
    category: 'sulfonyl_silyl',
    anchorElement: 'S',
    maxAttachmentValence: 1,
    formulaCounts: { C: 7, H: 7, O: 2, S: 1 },
    buildTemplate: (L) => {
      const ph = buildPhenylAt(L, 0, 0, L, 3);
      return {
        nodes: [
          { dx: 0, dy: 0, element: 'S', explicitLabel: true },
          { dx: 0, dy: -L, element: 'O', explicitLabel: true },
          { dx: 0, dy: L, element: 'O', explicitLabel: true },
          ...ph.nodes,
          { dx: ph.paraOutPos.x, dy: ph.paraOutPos.y, element: 'C' },
        ],
        edges: [
          { fromIdx: 0, toIdx: 1, order: 2 },
          { fromIdx: 0, toIdx: 2, order: 2 },
          { fromIdx: 0, toIdx: 3, order: 1 },
          ...ph.edges,
          { fromIdx: ph.paraNodeIdx, toIdx: 9, order: 1 },
        ],
      };
    },
  },

  Ms: {
    symbol: 'Ms',
    reversedSymbol: 'Ms',
    name: 'Mesyl (-SO₂CH₃)',
    category: 'sulfonyl_silyl',
    anchorElement: 'S',
    maxAttachmentValence: 1,
    formulaCounts: { C: 1, H: 3, O: 2, S: 1 },
    buildTemplate: (L) => ({
      nodes: [
        { dx: 0, dy: 0, element: 'S', explicitLabel: true },
        { dx: 0, dy: -L, element: 'O', explicitLabel: true },
        { dx: 0, dy: L, element: 'O', explicitLabel: true },
        { dx: L, dy: 0, element: 'C' },
      ],
      edges: [
        { fromIdx: 0, toIdx: 1, order: 2 },
        { fromIdx: 0, toIdx: 2, order: 2 },
        { fromIdx: 0, toIdx: 3, order: 1 },
      ],
    }),
  },

  Tf: {
    symbol: 'Tf',
    reversedSymbol: 'Tf',
    name: 'Triflyl (-SO₂CF₃)',
    category: 'sulfonyl_silyl',
    anchorElement: 'S',
    maxAttachmentValence: 1,
    formulaCounts: { C: 1, F: 3, O: 2, S: 1 },
    buildTemplate: (L) => ({
      nodes: [
        { dx: 0, dy: 0, element: 'S', explicitLabel: true },
        { dx: 0, dy: -L, element: 'O', explicitLabel: true },
        { dx: 0, dy: L, element: 'O', explicitLabel: true },
        { dx: L, dy: 0, element: 'C' },
        { dx: L, dy: -L, element: 'F', explicitLabel: true },
        { dx: 2 * L, dy: 0, element: 'F', explicitLabel: true },
        { dx: L, dy: L, element: 'F', explicitLabel: true },
      ],
      edges: [
        { fromIdx: 0, toIdx: 1, order: 2 },
        { fromIdx: 0, toIdx: 2, order: 2 },
        { fromIdx: 0, toIdx: 3, order: 1 },
        { fromIdx: 3, toIdx: 4, order: 1 },
        { fromIdx: 3, toIdx: 5, order: 1 },
        { fromIdx: 3, toIdx: 6, order: 1 },
      ],
    }),
  },

  OTf: {
    symbol: 'OTf',
    reversedSymbol: 'TfO',
    name: 'Triflate (-OSO₂CF₃)',
    category: 'sulfonyl_silyl',
    anchorElement: 'O',
    maxAttachmentValence: 1,
    formulaCounts: { C: 1, F: 3, O: 3, S: 1 },
    buildTemplate: (L) => {
      const sx = L * COS60;
      const sy = -L * SIN60;
      const cx = sx + L;
      const cy = sy;
      return {
        nodes: [
          { dx: 0, dy: 0, element: 'O', explicitLabel: true },
          { dx: sx, dy: sy, element: 'S', explicitLabel: true },
          { dx: sx, dy: sy - L, element: 'O', explicitLabel: true },
          { dx: sx, dy: sy + L, element: 'O', explicitLabel: true },
          { dx: cx, dy: cy, element: 'C' },
          { dx: cx, dy: cy - L, element: 'F', explicitLabel: true },
          { dx: cx + L, dy: cy, element: 'F', explicitLabel: true },
          { dx: cx, dy: cy + L, element: 'F', explicitLabel: true },
        ],
        edges: [
          { fromIdx: 0, toIdx: 1, order: 1 },
          { fromIdx: 1, toIdx: 2, order: 2 },
          { fromIdx: 1, toIdx: 3, order: 2 },
          { fromIdx: 1, toIdx: 4, order: 1 },
          { fromIdx: 4, toIdx: 5, order: 1 },
          { fromIdx: 4, toIdx: 6, order: 1 },
          { fromIdx: 4, toIdx: 7, order: 1 },
        ],
      };
    },
  },

  TMS: {
    symbol: 'TMS',
    reversedSymbol: 'TMS',
    name: 'Trimethylsilyl (-Si(CH₃)₃)',
    category: 'sulfonyl_silyl',
    anchorElement: 'Si',
    maxAttachmentValence: 1,
    formulaCounts: { C: 3, H: 9, Si: 1 },
    buildTemplate: (L) => ({
      nodes: [
        { dx: 0, dy: 0, element: 'Si', explicitLabel: true },
        { dx: 0, dy: -L, element: 'C' },
        { dx: L, dy: 0, element: 'C' },
        { dx: 0, dy: L, element: 'C' },
      ],
      edges: [
        { fromIdx: 0, toIdx: 1, order: 1 },
        { fromIdx: 0, toIdx: 2, order: 1 },
        { fromIdx: 0, toIdx: 3, order: 1 },
      ],
    }),
  },

  TBS: {
    symbol: 'TBS',
    reversedSymbol: 'TBS',
    name: 'tert-Butyldimethylsilyl (-SiMe₂tBu)',
    category: 'sulfonyl_silyl',
    anchorElement: 'Si',
    maxAttachmentValence: 1,
    formulaCounts: { C: 6, H: 15, Si: 1 },
    buildTemplate: (L) => ({
      nodes: [
        { dx: 0, dy: 0, element: 'Si', explicitLabel: true },
        { dx: 0, dy: -L, element: 'C' },
        { dx: 0, dy: L, element: 'C' },
        { dx: L, dy: 0, element: 'C' },
        { dx: L, dy: -L, element: 'C' },
        { dx: 2 * L, dy: 0, element: 'C' },
        { dx: L, dy: L, element: 'C' },
      ],
      edges: [
        { fromIdx: 0, toIdx: 1, order: 1 },
        { fromIdx: 0, toIdx: 2, order: 1 },
        { fromIdx: 0, toIdx: 3, order: 1 },
        { fromIdx: 3, toIdx: 4, order: 1 },
        { fromIdx: 3, toIdx: 5, order: 1 },
        { fromIdx: 3, toIdx: 6, order: 1 },
      ],
    }),
  },

  OMe: {
    symbol: 'OMe',
    reversedSymbol: 'MeO',
    name: 'Methoxy (-OCH₃)',
    category: 'functional',
    anchorElement: 'O',
    maxAttachmentValence: 1,
    formulaCounts: { C: 1, H: 3, O: 1 },
    buildTemplate: (L) => ({
      nodes: [
        { dx: 0, dy: 0, element: 'O', explicitLabel: true },
        { dx: L * COS60, dy: -L * SIN60, element: 'C' },
      ],
      edges: [{ fromIdx: 0, toIdx: 1, order: 1 }],
    }),
  },

  OEt: {
    symbol: 'OEt',
    reversedSymbol: 'EtO',
    name: 'Ethoxy (-OCH₂CH₃)',
    category: 'functional',
    anchorElement: 'O',
    maxAttachmentValence: 1,
    formulaCounts: { C: 2, H: 5, O: 1 },
    buildTemplate: (L) => ({
      nodes: [
        { dx: 0, dy: 0, element: 'O', explicitLabel: true },
        { dx: L * COS60, dy: -L * SIN60, element: 'C' },
        { dx: L * COS60 + L, dy: -L * SIN60, element: 'C' },
      ],
      edges: [
        { fromIdx: 0, toIdx: 1, order: 1 },
        { fromIdx: 1, toIdx: 2, order: 1 },
      ],
    }),
  },

  OAc: {
    symbol: 'OAc',
    reversedSymbol: 'AcO',
    name: 'Acetoxy (-OC(=O)CH₃)',
    category: 'functional',
    anchorElement: 'O',
    maxAttachmentValence: 1,
    formulaCounts: { C: 2, H: 3, O: 2 },
    buildTemplate: (L) => {
      const cx = L * COS60;
      const cy = -L * SIN60;
      return {
        nodes: [
          { dx: 0, dy: 0, element: 'O', explicitLabel: true },
          { dx: cx, dy: cy, element: 'C' },
          { dx: cx + L * COS30, dy: cy - L * SIN30, element: 'C' },
          { dx: cx, dy: cy - L, element: 'O', explicitLabel: true },
        ],
        edges: [
          { fromIdx: 0, toIdx: 1, order: 1 },
          { fromIdx: 1, toIdx: 2, order: 1 },
          { fromIdx: 1, toIdx: 3, order: 2 },
        ],
      };
    },
  },

  COOH: {
    symbol: 'COOH',
    reversedSymbol: 'HOOC',
    name: 'Carboxyl (-CO₂H)',
    category: 'functional',
    anchorElement: 'C',
    maxAttachmentValence: 1,
    formulaCounts: { C: 1, H: 1, O: 2 },
    buildTemplate: (L) => ({
      nodes: [
        { dx: 0, dy: 0, element: 'C' },
        { dx: L * COS60, dy: -L * SIN60, element: 'O', explicitLabel: true },
        { dx: L * COS60, dy: L * SIN60, element: 'O', explicitLabel: true },
      ],
      edges: [
        { fromIdx: 0, toIdx: 1, order: 2 },
        { fromIdx: 0, toIdx: 2, order: 1 },
      ],
    }),
  },

  CO2Me: {
    symbol: 'CO2Me',
    reversedSymbol: 'MeO2C',
    name: 'Methoxycarbonyl (-CO₂CH₃)',
    category: 'functional',
    anchorElement: 'C',
    maxAttachmentValence: 1,
    formulaCounts: { C: 2, H: 3, O: 2 },
    buildTemplate: (L) => {
      const ox = L * COS60;
      const oy = L * SIN60;
      return {
        nodes: [
          { dx: 0, dy: 0, element: 'C' },
          { dx: L * COS60, dy: -L * SIN60, element: 'O', explicitLabel: true },
          { dx: ox, dy: oy, element: 'O', explicitLabel: true },
          { dx: ox + L, dy: oy, element: 'C' },
        ],
        edges: [
          { fromIdx: 0, toIdx: 1, order: 2 },
          { fromIdx: 0, toIdx: 2, order: 1 },
          { fromIdx: 2, toIdx: 3, order: 1 },
        ],
      };
    },
  },

  CO2Et: {
    symbol: 'CO2Et',
    reversedSymbol: 'EtO2C',
    name: 'Ethoxycarbonyl (-CO₂Et)',
    category: 'functional',
    anchorElement: 'C',
    maxAttachmentValence: 1,
    formulaCounts: { C: 3, H: 5, O: 2 },
    buildTemplate: (L) => {
      const ox = L * COS60;
      const oy = L * SIN60;
      const c1x = ox + L;
      const c1y = oy;
      return {
        nodes: [
          { dx: 0, dy: 0, element: 'C' },
          { dx: L * COS60, dy: -L * SIN60, element: 'O', explicitLabel: true },
          { dx: ox, dy: oy, element: 'O', explicitLabel: true },
          { dx: c1x, dy: c1y, element: 'C' },
          { dx: c1x + L * COS60, dy: c1y + L * SIN60, element: 'C' },
        ],
        edges: [
          { fromIdx: 0, toIdx: 1, order: 2 },
          { fromIdx: 0, toIdx: 2, order: 1 },
          { fromIdx: 2, toIdx: 3, order: 1 },
          { fromIdx: 3, toIdx: 4, order: 1 },
        ],
      };
    },
  },

  CHO: {
    symbol: 'CHO',
    reversedSymbol: 'OHC',
    name: 'Formyl (-CH=O)',
    category: 'functional',
    anchorElement: 'C',
    maxAttachmentValence: 1,
    formulaCounts: { C: 1, H: 1, O: 1 },
    buildTemplate: (L) => ({
      nodes: [
        { dx: 0, dy: 0, element: 'C' },
        { dx: L * COS60, dy: -L * SIN60, element: 'O', explicitLabel: true },
        { dx: L * COS60, dy: L * SIN60, element: 'H', explicitLabel: true },
      ],
      edges: [
        { fromIdx: 0, toIdx: 1, order: 2 },
        { fromIdx: 0, toIdx: 2, order: 1 },
      ],
    }),
  },

  NO2: {
    symbol: 'NO2',
    reversedSymbol: 'O2N',
    name: 'Nitro (-NO₂)',
    category: 'functional',
    anchorElement: 'N',
    maxAttachmentValence: 1,
    formulaCounts: { N: 1, O: 2 },
    buildTemplate: (L) => ({
      nodes: [
        { dx: 0, dy: 0, element: 'N', explicitLabel: true, charge: 1 },
        { dx: L * COS60, dy: -L * SIN60, element: 'O', explicitLabel: true },
        {
          dx: L * COS60,
          dy: L * SIN60,
          element: 'O',
          explicitLabel: true,
          charge: -1,
        },
      ],
      edges: [
        { fromIdx: 0, toIdx: 1, order: 2 },
        { fromIdx: 0, toIdx: 2, order: 1 },
      ],
    }),
  },

  CN: {
    symbol: 'CN',
    reversedSymbol: 'NC',
    name: 'Cyano (-C≡N)',
    category: 'functional',
    anchorElement: 'C',
    maxAttachmentValence: 1,
    formulaCounts: { C: 1, N: 1 },
    buildTemplate: (L) => ({
      nodes: [
        { dx: 0, dy: 0, element: 'C' },
        { dx: L, dy: 0, element: 'N', explicitLabel: true },
      ],
      edges: [{ fromIdx: 0, toIdx: 1, order: 3 }],
    }),
  },

  CF3: {
    symbol: 'CF3',
    reversedSymbol: 'F3C',
    name: 'Trifluoromethyl (-CF₃)',
    category: 'functional',
    anchorElement: 'C',
    maxAttachmentValence: 1,
    formulaCounts: { C: 1, F: 3 },
    buildTemplate: (L) => ({
      nodes: [
        { dx: 0, dy: 0, element: 'C' },
        { dx: 0, dy: -L, element: 'F', explicitLabel: true },
        { dx: L, dy: 0, element: 'F', explicitLabel: true },
        { dx: 0, dy: L, element: 'F', explicitLabel: true },
      ],
      edges: [
        { fromIdx: 0, toIdx: 1, order: 1 },
        { fromIdx: 0, toIdx: 2, order: 1 },
        { fromIdx: 0, toIdx: 3, order: 1 },
      ],
    }),
  },
};

const NICKNAME_ALIASES: Record<string, string> = {
  co2h: 'COOH',
  hooc: 'COOH',
  ho2c: 'COOH',
  coome: 'CO2Me',
  meo2c: 'CO2Me',
  cooet: 'CO2Et',
  eto2c: 'CO2Et',
  och3: 'OMe',
  h3co: 'OMe',
  meo: 'OMe',
  oet: 'OEt',
  eto: 'OEt',
  oac: 'OAc',
  aco: 'OAc',
  otf: 'OTf',
  tfo: 'OTf',
  tbdms: 'TBS',
  'n-pr': 'Pr',
  npr: 'Pr',
  'i-pr': 'iPr',
  ipr: 'iPr',
  'n-bu': 'Bu',
  nbu: 'Bu',
  't-bu': 'tBu',
  tbu: 'tBu',
  o2n: 'NO2',
  nc: 'CN',
  ohc: 'CHO',
  f3c: 'CF3',
};

for (const key of Object.keys(NICKNAME_DEFINITIONS)) {
  NICKNAME_ALIASES[key.toLowerCase()] = key;
}

export function lookupNickname(raw: string): NicknameDefinition | null {
  const trimmed = raw.trim();
  if (NICKNAME_DEFINITIONS[trimmed]) return NICKNAME_DEFINITIONS[trimmed];
  const mapped = NICKNAME_ALIASES[trimmed.toLowerCase()];
  return mapped ? NICKNAME_DEFINITIONS[mapped] : null;
}

const STANDARD_HYDRIDE_NORMALIZATION: Record<string, string> = {
  oh: 'O',
  ho: 'O',
  h2o: 'O',
  oh2: 'O',
  nh2: 'N',
  h2n: 'N',
  nh: 'N',
  hn: 'N',
  nh3: 'N',
  h3n: 'N',
  sh: 'S',
  hs: 'S',
  h2s: 'S',
  ph2: 'P',
  h2p: 'P',
  ch3: 'C',
  h3c: 'C',
  ch2: 'C',
  h2c: 'C',
  ch: 'C',
  hc: 'C',
  ch4: 'C',
};

const PERIODIC_ELEMENTS: Record<string, string> = {
  h: 'H',
  b: 'B',
  c: 'C',
  n: 'N',
  o: 'O',
  f: 'F',
  na: 'Na',
  mg: 'Mg',
  al: 'Al',
  si: 'Si',
  p: 'P',
  s: 'S',
  cl: 'Cl',
  k: 'K',
  ca: 'Ca',
  fe: 'Fe',
  cu: 'Cu',
  zn: 'Zn',
  se: 'Se',
  br: 'Br',
  ag: 'Ag',
  sn: 'Sn',
  i: 'I',
};

export function normalizeAtomInput(rawInput: string): {
  element: string;
  explicitLabel: boolean;
  charge?: number;
} {
  let s = rawInput.trim();
  if (!s) {
    return { element: 'C', explicitLabel: false, charge: 0 };
  }

  let charge: number | undefined;
  const chargeMatch = s.match(/^(.*?)(\d*)([+-])$/);
  if (chargeMatch && chargeMatch[1].length > 0) {
    const mag = chargeMatch[2] ? parseInt(chargeMatch[2], 10) : 1;
    charge = chargeMatch[3] === '+' ? mag : -mag;
    s = chargeMatch[1].trim();
  }

  const nick = lookupNickname(s);
  if (nick) {
    return { element: nick.symbol, explicitLabel: true, charge };
  }

  const lower = s.toLowerCase();
  if (STANDARD_HYDRIDE_NORMALIZATION[lower]) {
    return {
      element: STANDARD_HYDRIDE_NORMALIZATION[lower],
      explicitLabel: true,
      charge,
    };
  }

  if (PERIODIC_ELEMENTS[lower]) {
    return {
      element: PERIODIC_ELEMENTS[lower],
      explicitLabel: true,
      charge,
    };
  }

  return { element: s, explicitLabel: true, charge };
}

function getIncidentBonds(atomId: string, graph: MolecularGraph): Bond[] {
  const list: Bond[] = [];
  for (const b of Object.values(graph.bonds)) {
    if (b.from === atomId || b.to === atomId) {
      list.push(b);
    }
  }
  return list;
}

function getAnchoredSymbolEffects(
  atom: Atom,
  graph: MolecularGraph
): { effectiveCharge: number; radicalCount: number } {
  let symCharge = 0;
  let radicalCount = 0;
  for (const sym of Object.values(graph.symbols || {})) {
    if (sym.anchorAtomId === atom.id) {
      if (sym.kind === 'plus') symCharge += 1;
      else if (sym.kind === 'minus') symCharge -= 1;
      else if (sym.kind === 'radical') radicalCount += 1;
    }
  }
  return {
    effectiveCharge: (atom.charge || 0) + symCharge,
    radicalCount,
  };
}

export function getElementValenceRule(
  element: string,
  charge: number = 0
): { defaultValence: number; allowedValences: number[] } | null {
  switch (element) {
    case 'C': {
      const v = Math.max(0, 4 - Math.abs(charge));
      return { defaultValence: v, allowedValences: [v] };
    }
    case 'N': {
      if (charge === 1) return { defaultValence: 4, allowedValences: [4] };
      if (charge === -1) return { defaultValence: 2, allowedValences: [2] };
      if (charge !== 0) {
        const v = Math.max(0, 3 + charge);
        return { defaultValence: v, allowedValences: [v] };
      }
      return { defaultValence: 3, allowedValences: [3] };
    }
    case 'O': {
      if (charge === 1) return { defaultValence: 3, allowedValences: [3] };
      if (charge === -1) return { defaultValence: 1, allowedValences: [1] };
      if (charge !== 0) return { defaultValence: 0, allowedValences: [0] };
      return { defaultValence: 2, allowedValences: [2] };
    }
    case 'S': {
      if (charge === 1) return { defaultValence: 3, allowedValences: [3, 5] };
      if (charge === -1) return { defaultValence: 1, allowedValences: [1] };
      return { defaultValence: 2, allowedValences: [2, 4, 6] };
    }
    case 'P': {
      if (charge === 1) return { defaultValence: 4, allowedValences: [4] };
      if (charge === -1) return { defaultValence: 2, allowedValences: [2, 6] };
      return { defaultValence: 3, allowedValences: [3, 5] };
    }
    case 'B': {
      if (charge === -1) return { defaultValence: 4, allowedValences: [4] };
      return { defaultValence: 3, allowedValences: [3] };
    }
    case 'Si':
      return { defaultValence: 4, allowedValences: [4] };
    case 'F':
    case 'Cl':
    case 'Br':
    case 'I': {
      if (charge === -1) return { defaultValence: 0, allowedValences: [0] };
      return { defaultValence: 1, allowedValences: [1] };
    }
    case 'H': {
      if (charge !== 0) return { defaultValence: 0, allowedValences: [0] };
      return { defaultValence: 1, allowedValences: [1] };
    }
    case 'Na':
    case 'K':
      return {
        defaultValence: charge === 1 ? 0 : 1,
        allowedValences: [charge === 1 ? 0 : 1],
      };
    case 'Mg':
    case 'Ca':
      return { defaultValence: 2, allowedValences: [2] };
    default:
      return null;
  }
}

export function computeImplicitHydrogens(
  atom: Atom,
  graph: MolecularGraph
): number {
  const nick = lookupNickname(atom.element);
  if (nick) return 0;

  const { effectiveCharge, radicalCount } = getAnchoredSymbolEffects(atom, graph);
  const rule = getElementValenceRule(atom.element, effectiveCharge);
  if (!rule) return 0;

  const bonds = getIncidentBonds(atom.id, graph);
  const occupied = bonds.reduce((sum, b) => sum + b.order, 0) + radicalCount;

  for (const allowed of rule.allowedValences) {
    if (allowed >= occupied) {
      if (atom.element === 'S' || atom.element === 'P') {
        return occupied <= rule.defaultValence
          ? rule.defaultValence - occupied
          : 0;
      }
      return allowed - occupied;
    }
  }
  return 0;
}

export interface ValenceValidationResult {
  valid: boolean;
  bondOrderSum: number;
  maxAllowed: number;
  message?: string;
}

export function validateAtomValence(
  atom: Atom,
  graph: MolecularGraph
): ValenceValidationResult {
  const bonds = getIncidentBonds(atom.id, graph);
  const { effectiveCharge: charge, radicalCount } = getAnchoredSymbolEffects(
    atom,
    graph
  );
  const bondOrderSum = bonds.reduce((sum, b) => sum + b.order, 0) + radicalCount;

  const nick = lookupNickname(atom.element);
  if (nick) {
    if (bondOrderSum > nick.maxAttachmentValence) {
      return {
        valid: false,
        bondOrderSum,
        maxAllowed: nick.maxAttachmentValence,
        message: `Sai hóa trị: Nhóm ${nick.symbol} chỉ nhận tối đa ${nick.maxAttachmentValence} liên kết (hiện có ${bondOrderSum})`,
      };
    }
    return { valid: true, bondOrderSum, maxAllowed: nick.maxAttachmentValence };
  }

  const { effectiveCharge } = getAnchoredSymbolEffects(atom, graph);
  const rule = getElementValenceRule(atom.element, effectiveCharge);
  if (rule) {
    const maxAllowed = Math.max(...rule.allowedValences);
    if (bondOrderSum > maxAllowed) {
      return {
        valid: false,
        bondOrderSum,
        maxAllowed,
        message: `Sai hóa trị: ${atom.element}${charge ? (charge > 0 ? '+' : '−') : ''} có tổng bậc liên kết ${bondOrderSum} (tối đa ${maxAllowed})`,
      };
    }
    if (
      (atom.element === 'S' || atom.element === 'P') &&
      bondOrderSum > rule.defaultValence &&
      !rule.allowedValences.includes(bondOrderSum)
    ) {
      return {
        valid: false,
        bondOrderSum,
        maxAllowed,
        message: `Sai hóa trị: ${atom.element} có tổng bậc liên kết bất thường (${bondOrderSum})`,
      };
    }
    return { valid: true, bondOrderSum, maxAllowed };
  }

  const customHydrideMatch = atom.element.match(/^([A-Z][a-z]?)H(\d*)$/);
  if (customHydrideMatch) {
    const baseEl = customHydrideMatch[1];
    const hCount = customHydrideMatch[2]
      ? parseInt(customHydrideMatch[2], 10)
      : 1;
    const baseRule = getElementValenceRule(baseEl, charge);
    if (baseRule) {
      const maxAllowed = Math.max(...baseRule.allowedValences);
      if (bondOrderSum + hCount > maxAllowed) {
        return {
          valid: false,
          bondOrderSum: bondOrderSum + hCount,
          maxAllowed,
          message: `Sai hóa trị: ${atom.element} vượt quá hóa trị tối đa ${maxAllowed} của ${baseEl}`,
        };
      }
    }
  }

  return { valid: true, bondOrderSum, maxAllowed: 8 };
}

export function validateGraphValence(
  graph: MolecularGraph
): Record<string, string> {
  const errors: Record<string, string> = {};
  for (const atom of Object.values(graph.atoms)) {
    const res = validateAtomValence(atom, graph);
    if (!res.valid && res.message) {
      errors[atom.id] = res.message;
    }
  }
  return errors;
}

export function shouldReverseLabelToLeft(
  atom: Atom,
  graph: MolecularGraph
): boolean {
  const bonds = getIncidentBonds(atom.id, graph);
  if (bonds.length === 0) return false;

  let sumUnitDx = 0;
  for (const b of bonds) {
    const otherId = b.from === atom.id ? b.to : b.from;
    const other = graph.atoms[otherId];
    if (!other) continue;
    const dx = other.x - atom.x;
    const dy = other.y - atom.y;
    const len = Math.hypot(dx, dy) || 1;
    sumUnitDx += dx / len;
  }

  return sumUnitDx > 0.18;
}

export function formatChargeSuperscript(charge?: number): string {
  if (!charge) return '';
  const abs = Math.abs(charge);
  const sign = charge > 0 ? '+' : '-';
  return abs === 1 ? sign : `${abs}${sign}`;
}

export function getFormattedAtomDisplay(
  atom: Atom,
  graph: MolecularGraph,
  showTerminalMethyls: boolean = false
): { visible: boolean; display: string; alignRight: boolean } {
  const bonds = getIncidentBonds(atom.id, graph);
  const degree = bonds.length;
  const charge = atom.charge || 0;

  const isTerminalMethylCandidate =
    showTerminalMethyls &&
    atom.element === 'C' &&
    degree === 1 &&
    bonds[0].order === 1;

  const visible =
    atom.element !== 'C' ||
    Boolean(atom.explicitLabel) ||
    degree === 0 ||
    charge !== 0 ||
    isTerminalMethylCandidate;

  if (!visible) {
    return { visible: false, display: '', alignRight: false };
  }

  const reverseLeft = shouldReverseLabelToLeft(atom, graph);
  const chargeStr = formatChargeSuperscript(charge);

  const nick = lookupNickname(atom.element);
  if (nick) {
    const sym = reverseLeft ? nick.reversedSymbol : nick.symbol;
    return {
      visible: true,
      display: `${sym}${chargeStr}`,
      alignRight: reverseLeft && sym.length >= 2,
    };
  }

  const rule = getElementValenceRule(atom.element, charge);
  if (rule && atom.element !== 'H') {
    const hCount = computeImplicitHydrogens(atom, graph);
    const hPart = hCount === 0 ? '' : hCount === 1 ? 'H' : `H${hCount}`;

    if (hCount > 0 && reverseLeft) {
      return {
        visible: true,
        display: `${hPart}${atom.element}${chargeStr}`,
        alignRight: true,
      };
    }
    return {
      visible: true,
      display: `${atom.element}${hPart}${chargeStr}`,
      alignRight: hCount === 0 && reverseLeft && atom.element.length >= 2,
    };
  }

  const startsWithHPrefix =
    /^H\d?[A-Z]/.test(atom.element) &&
    !['He', 'Hf', 'Hg', 'Ho', 'Hs'].includes(atom.element);
  return {
    visible: true,
    display: `${atom.element}${chargeStr}`,
    alignRight: startsWithHPrefix || (reverseLeft && atom.element.length >= 2),
  };
}

let chemUidCounter = 1000;
function nextChemId(prefix: string): string {
  chemUidCounter += 1;
  return `${prefix}_${Date.now().toString(36)}_${chemUidCounter.toString(36)}`;
}

export function expandNicknameOnGraph(
  sourceGraph: MolecularGraph,
  atomId: string
): { graph: MolecularGraph; createdAtomIds: string[]; symbol: string } | null {
  const atom = sourceGraph.atoms[atomId];
  if (!atom) return null;
  const nick = lookupNickname(atom.element);
  if (!nick) return null;

  const incidents = getIncidentBonds(atomId, sourceGraph);
  if (incidents.length > 1) return null;

  let outAngle = -Math.PI / 6;
  if (incidents.length === 1) {
    const b = incidents[0];
    const nbId = b.from === atomId ? b.to : b.from;
    const nb = sourceGraph.atoms[nbId];
    if (nb) {
      outAngle = Math.atan2(atom.y - nb.y, atom.x - nb.x);
    }
  }

  const nextAtoms: Record<string, Atom> = {};
  const nextBonds: Record<string, Bond> = {};
  const nextTexts = { ...sourceGraph.texts };

  for (const [k, a] of Object.entries(sourceGraph.atoms)) {
    nextAtoms[k] = { ...a };
  }
  for (const [k, b] of Object.entries(sourceGraph.bonds)) {
    nextBonds[k] = { ...b };
  }

  const tpl = nick.buildTemplate(ACS_1996.BOND_LENGTH);
  const mappedIds: string[] = [];

  for (let i = 0; i < tpl.nodes.length; i++) {
    const spec = tpl.nodes[i];
    const rotated = rotatePt(spec.dx, spec.dy, outAngle);
    const wx = atom.x + rotated.x;
    const wy = atom.y + rotated.y;

    if (i === 0) {
      nextAtoms[atomId] = {
        id: atomId,
        x: atom.x,
        y: atom.y,
        element: spec.element,
        explicitLabel: spec.explicitLabel ?? spec.element !== 'C',
        charge: spec.charge,
      };
      mappedIds.push(atomId);
    } else {
      const nid = nextChemId('atom');
      nextAtoms[nid] = {
        id: nid,
        x: wx,
        y: wy,
        element: spec.element,
        explicitLabel: spec.explicitLabel ?? spec.element !== 'C',
        charge: spec.charge,
      };
      mappedIds.push(nid);
    }
  }

  for (const edge of tpl.edges) {
    const bid = nextChemId('bond');
    nextBonds[bid] = {
      id: bid,
      from: mappedIds[edge.fromIdx],
      to: mappedIds[edge.toIdx],
      order: edge.order,
      stereo: 'none',
      align: 'auto',
    };
  }

  return {
    graph: { ...sourceGraph, atoms: nextAtoms, bonds: nextBonds, texts: nextTexts },
    createdAtomIds: mappedIds,
    symbol: nick.symbol,
  };
}

function countsEqual(
  a: Record<string, number>,
  b: Record<string, number>
): boolean {
  const keysA = Object.keys(a).filter((k) => a[k] > 0);
  const keysB = Object.keys(b).filter((k) => b[k] > 0);
  if (keysA.length !== keysB.length) return false;
  for (const k of keysA) {
    if (a[k] !== b[k]) return false;
  }
  return true;
}

function formatCondensedFallbackFormula(counts: Record<string, number>): string {
  const order: string[] = [];
  if (counts['C']) {
    order.push('C');
    if (counts['H']) order.push('H');
  }
  for (const k of Object.keys(counts).sort()) {
    if (k !== 'C' && !(counts['C'] && k === 'H') && counts[k] > 0) {
      order.push(k);
    }
  }
  return order.map((el) => `${el}${counts[el] > 1 ? counts[el] : ''}`).join('');
}

export function contractSubgraphToNickname(
  sourceGraph: MolecularGraph,
  selectedAtomIds: string[],
  overrideSymbol?: string
): { graph: MolecularGraph; anchorId: string; symbol: string } | null {
  const selSet = new Set(
    selectedAtomIds.filter((id) => Boolean(sourceGraph.atoms[id]))
  );
  if (selSet.size < 2) return null;

  const boundaryBonds: Array<{
    bond: Bond;
    insideId: string;
    outsideId: string;
  }> = [];

  for (const bond of Object.values(sourceGraph.bonds)) {
    const inFrom = selSet.has(bond.from);
    const inTo = selSet.has(bond.to);
    if (inFrom && !inTo) {
      boundaryBonds.push({
        bond,
        insideId: bond.from,
        outsideId: bond.to,
      });
    } else if (!inFrom && inTo) {
      boundaryBonds.push({
        bond,
        insideId: bond.to,
        outsideId: bond.from,
      });
    }
  }

  if (boundaryBonds.length !== 1 || boundaryBonds[0].bond.order !== 1) {
    return null;
  }

  const anchorId = boundaryBonds[0].insideId;
  const anchorAtom = sourceGraph.atoms[anchorId];
  if (!anchorAtom) return null;

  const subCounts: Record<string, number> = {};
  const addCount = (el: string, qty: number) => {
    if (qty <= 0) return;
    subCounts[el] = (subCounts[el] || 0) + qty;
  };

  let internalDegreeOfAnchor = 0;
  for (const b of Object.values(sourceGraph.bonds)) {
    if (selSet.has(b.from) && selSet.has(b.to)) {
      if (b.from === anchorId || b.to === anchorId) {
        internalDegreeOfAnchor += 1;
      }
    }
  }

  for (const aid of selSet) {
    const a = sourceGraph.atoms[aid];
    const nick = lookupNickname(a.element);
    if (nick) {
      for (const [el, c] of Object.entries(nick.formulaCounts)) {
        addCount(el, c);
      }
    } else {
      addCount(a.element, 1);
      addCount('H', computeImplicitHydrogens(a, sourceGraph));
    }
  }

  let matchedSymbol = overrideSymbol?.trim() || '';

  if (!matchedSymbol) {
    if (countsEqual(subCounts, { C: 3, H: 7 }) && anchorAtom.element === 'C') {
      matchedSymbol = internalDegreeOfAnchor >= 2 ? 'iPr' : 'Pr';
    } else if (
      countsEqual(subCounts, { C: 4, H: 9 }) &&
      anchorAtom.element === 'C'
    ) {
      matchedSymbol = internalDegreeOfAnchor >= 3 ? 'tBu' : 'Bu';
    } else {
      for (const def of Object.values(NICKNAME_DEFINITIONS)) {
        if (
          def.anchorElement === anchorAtom.element &&
          countsEqual(subCounts, def.formulaCounts)
        ) {
          matchedSymbol = def.symbol;
          break;
        }
      }
    }
  }

  if (!matchedSymbol) {
    matchedSymbol = formatCondensedFallbackFormula(subCounts);
  }

  const nextAtoms: Record<string, Atom> = {};
  const nextBonds: Record<string, Bond> = {};
  const nextTexts = { ...sourceGraph.texts };

  for (const [aid, a] of Object.entries(sourceGraph.atoms)) {
    if (aid === anchorId) {
      nextAtoms[aid] = {
        ...a,
        element: matchedSymbol,
        explicitLabel: true,
        charge: 0,
      };
    } else if (!selSet.has(aid)) {
      nextAtoms[aid] = { ...a };
    }
  }

  for (const [bid, b] of Object.entries(sourceGraph.bonds)) {
    if (nextAtoms[b.from] && nextAtoms[b.to]) {
      nextBonds[bid] = { ...b };
    }
  }

  return {
    graph: { ...sourceGraph, atoms: nextAtoms, bonds: nextBonds, texts: nextTexts },
    anchorId,
    symbol: matchedSymbol,
  };
}

const ATOMIC_MASSES: Record<string, number> = {
  H: 1.008,
  B: 10.81,
  C: 12.011,
  N: 14.007,
  O: 15.999,
  F: 18.998,
  Na: 22.99,
  Mg: 24.305,
  Al: 26.982,
  Si: 28.085,
  P: 30.974,
  S: 32.06,
  Cl: 35.45,
  K: 39.098,
  Ca: 40.078,
  Fe: 55.845,
  Cu: 63.546,
  Zn: 65.38,
  Se: 78.971,
  Br: 79.904,
  Ag: 107.868,
  Sn: 118.71,
  I: 126.904,
};

function toUnicodeSubscript(n: number): string {
  const digits = ['₀', '₁', '₂', '₃', '₄', '₅', '₆', '₇', '₈', '₉'];
  return String(n)
    .split('')
    .map((ch) => digits[Number(ch)] ?? ch)
    .join('');
}

export function computeGraphHillFormula(graph: MolecularGraph): {
  formula: string;
  mw: string;
} {
  const atoms = Object.values(graph.atoms);
  if (atoms.length === 0) return { formula: '—', mw: '0.00' };

  const counts: Record<string, number> = {};
  const addCount = (el: string, n: number) => {
    if (n <= 0) return;
    counts[el] = (counts[el] || 0) + n;
  };

  for (const atom of atoms) {
    const nick = lookupNickname(atom.element);
    if (nick) {
      for (const [el, qty] of Object.entries(nick.formulaCounts)) {
        addCount(el, qty);
      }
      continue;
    }

    const rule = getElementValenceRule(atom.element, getAnchoredSymbolEffects(atom, graph).effectiveCharge);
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

  const ordered: string[] = [];
  if (counts['C']) {
    ordered.push('C');
    if (counts['H']) ordered.push('H');
  }
  for (const k of Object.keys(counts).sort()) {
    if (k !== 'C' && !(counts['C'] && k === 'H') && counts[k] > 0) {
      ordered.push(k);
    }
  }

  const formula = ordered
    .map((el) => `${el}${counts[el] > 1 ? toUnicodeSubscript(counts[el]) : ''}`)
    .join('');

  let mwNum = 0;
  let allKnown = true;
  for (const [el, qty] of Object.entries(counts)) {
    if (ATOMIC_MASSES[el] !== undefined) {
      mwNum += ATOMIC_MASSES[el] * qty;
    } else {
      allKnown = false;
    }
  }

  return {
    formula,
    mw: allKnown ? mwNum.toFixed(2) : '—',
  };
}
