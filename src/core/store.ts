import { create } from 'zustand';
import { ACS_1996, INTERACTION } from './constants';
import {
  AlignMode,
  BondOrder,
  BondStereo,
  BracketStyle,
  ChemicalSymbolKind,
  DocumentState,
  MolecularGraph,
  Point,
  ReactionArrowStyle,
  RingToolType,
  SelectionState,
  ToolType,
} from './types';
import {
  alignGraphObjects,
  cloneGraph,
  computeBestSymbolAngleForAtom,
  computeDefaultMechanismControl,
  computeDefaultSproutPoint,
  createEmptyGraph,
  createId,
  createSampleAspirin,
  distance,
  findExistingBond,
  findNearestAtom,
  getAtomNeighbors,
  placeRingOnGraph,
  RingPlacementTarget,
} from '../engine/geometry';
import {
  contractSubgraphToNickname,
  expandNicknameOnGraph,
  lookupNickname,
  normalizeAtomInput,
} from '../engine/chemistry';
import { parseMolfileV2000ToGraph } from '../io/molfile';
import {
  cleanUpMolecularStructure,
  parseSmilesToGraph,
} from '../io/ocl';

export interface ChemStoreActions {
  setActiveTool: (tool: ToolType) => void;
  setSelection: (selection: SelectionState) => void;
  clearSelection: () => void;
  selectAll: () => void;
  setViewport: (panX: number, panY: number, zoom: number) => void;
  panBy: (dx: number, dy: number) => void;
  zoomAtScreenPoint: (factor: number, screenX: number, screenY: number) => void;
  resetZoom: () => void;
  centerStructure: (canvasWidth: number, canvasHeight: number) => void;
  toggleGrid: () => void;
  toggleValenceWarnings: () => void;
  toggleTerminalMethyls: () => void;
  toggleStereoLabels: () => void;
  toggleAnalysisPanel: () => void;
  toggleMechanismArrowColor: () => void;
  setActiveNickname: (symbol: string | null) => void;
  showToast: (msg: string | null) => void;

  undo: () => void;
  redo: () => void;
  newDocument: () => void;
  clearCanvas: () => void;
  loadGraph: (graph: MolecularGraph, label?: string) => void;

  cleanUpStructure: () => void;
  importFromSmiles: (smiles: string) => boolean;
  importFromMolfile: (molblock: string) => boolean;

  commitBondDraw: (
    startPt: Point,
    endPt: Point,
    startAtomId: string | null,
    order: BondOrder,
    stereo: BondStereo
  ) => void;
  interactExistingBond: (bondId: string, tool: ToolType) => void;
  commitAcyclicChain: (points: Point[], startAtomId: string | null) => void;
  commitRingPlacement: (ringTool: RingToolType, target: RingPlacementTarget) => void;

  commitReactionArrow: (start: Point, end: Point, style: ReactionArrowStyle) => string;
  updateReactionArrowEndpoints: (id: string, start: Point, end: Point) => void;

  commitMechanismArrow: (
    tail: Point,
    head: Point,
    control: Point | null,
    electronCount: 2 | 1
  ) => string;
  updateMechanismArrowPoints: (
    id: string,
    tail: Point,
    head: Point,
    control: Point
  ) => void;
  flipMechanismBarbSide: (id: string) => void;

  commitChemicalSymbol: (
    kind: ChemicalSymbolKind,
    worldPt: Point,
    anchorAtomId: string | null,
    customAngleRad?: number
  ) => void;

  commitBracket: (
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    style: BracketStyle
  ) => void;
  updateBracketLabel: (id: string, label: string) => void;

  alignSelection: (mode: AlignMode) => void;

  eraseAtom: (atomId: string) => void;
  eraseBond: (bondId: string) => void;
  eraseText: (textId: string) => void;
  eraseReactionArrow: (id: string) => void;
  eraseMechanismArrow: (id: string) => void;
  eraseSymbol: (id: string) => void;
  eraseBracket: (id: string) => void;
  deleteSelection: () => void;
  moveSelection: (dx: number, dy: number) => void;

  setAtomElement: (atomId: string, element: string) => void;
  upsertTextBox: (id: string | null, x: number, y: number, text: string) => void;

  applyAtomHoverHotkey: (atomId: string, key: string, shiftKey: boolean) => boolean;
  applyBondHoverHotkey: (bondId: string, key: string, hoverWorldPt: Point) => boolean;
  expandLabels: (targetAtomIds?: string[]) => void;
  contractSelectionToLabel: (overrideSymbol?: string) => void;

  flipStructure: (axis: 'horizontal' | 'vertical') => void;
  rotateStructure: (angleDeg: number) => void;
  normalizeBondLengths: () => void;
  labelSelectedAtoms: (element: string, explicit?: boolean) => void;
}

export type ChemStore = DocumentState & ChemStoreActions;

export const EMPTY_SELECTION: SelectionState = {
  atomIds: [],
  bondIds: [],
  textIds: [],
  reactionArrowIds: [],
  mechanismArrowIds: [],
  symbolIds: [],
  bracketIds: [],
};

function pushHistorySnapshot(state: DocumentState): {
  past: MolecularGraph[];
  future: MolecularGraph[];
} {
  const nextPast = [...state.past, cloneGraph(state.graph)];
  if (nextPast.length > INTERACTION.MAX_HISTORY) {
    nextPast.shift();
  }
  return {
    past: nextPast,
    future: [],
  };
}

function pruneOrphanedImplicitCarbons(graph: MolecularGraph): void {
  for (const atom of Object.values(graph.atoms)) {
    if (atom.element === 'C' && !atom.explicitLabel && !atom.charge) {
      const nbs = getAtomNeighbors(atom.id, graph);
      if (nbs.length === 0) {
        delete graph.atoms[atom.id];
      }
    }
  }
  for (const [sid, sym] of Object.entries(graph.symbols || {})) {
    if (sym.anchorAtomId && !graph.atoms[sym.anchorAtomId]) {
      delete graph.symbols[sid];
    }
  }
}

export const useChemStore = create<ChemStore>((set, get) => ({
  graph: createSampleAspirin(),
  past: [],
  future: [],
  activeTool: 'bond_single',
  selection: EMPTY_SELECTION,
  viewport: {
    panX: 0,
    panY: 0,
    zoom: 1,
  },
  showGrid: true,
  showValenceWarnings: true,
  showTerminalMethyls: false,
  showStereoLabels: true,
  showAnalysisPanel: true,
  activeNickname: null,
  mechanismArrowColor: ACS_1996.STROKE_COLOR,
  toastMessage: null,

  setActiveTool: (tool) =>
    set((state) => ({
      activeTool: tool,
      activeNickname: tool === 'text' ? state.activeNickname : null,
      selection: tool === 'marquee' ? state.selection : EMPTY_SELECTION,
    })),

  setSelection: (selection) => set({ selection }),

  clearSelection: () => set({ selection: EMPTY_SELECTION }),

  selectAll: () =>
    set((state) => ({
      activeTool: 'marquee',
      selection: {
        atomIds: Object.keys(state.graph.atoms),
        bondIds: Object.keys(state.graph.bonds),
        textIds: Object.keys(state.graph.texts),
        reactionArrowIds: Object.keys(state.graph.reactionArrows),
        mechanismArrowIds: Object.keys(state.graph.mechanismArrows),
        symbolIds: Object.keys(state.graph.symbols),
        bracketIds: Object.keys(state.graph.brackets),
      },
    })),

  setViewport: (panX, panY, zoom) =>
    set({
      viewport: {
        panX,
        panY,
        zoom: Math.max(
          INTERACTION.MIN_ZOOM,
          Math.min(INTERACTION.MAX_ZOOM, zoom)
        ),
      },
    }),

  panBy: (dx, dy) =>
    set((state) => ({
      viewport: {
        ...state.viewport,
        panX: state.viewport.panX + dx,
        panY: state.viewport.panY + dy,
      },
    })),

  zoomAtScreenPoint: (factor, screenX, screenY) =>
    set((state) => {
      const oldZoom = state.viewport.zoom;
      const newZoom = Math.max(
        INTERACTION.MIN_ZOOM,
        Math.min(INTERACTION.MAX_ZOOM, oldZoom * factor)
      );
      const worldX = (screenX - state.viewport.panX) / oldZoom;
      const worldY = (screenY - state.viewport.panY) / oldZoom;
      return {
        viewport: {
          zoom: newZoom,
          panX: screenX - worldX * newZoom,
          panY: screenY - worldY * newZoom,
        },
      };
    }),

  resetZoom: () =>
    set({
      viewport: { panX: 0, panY: 0, zoom: 1 },
    }),

  centerStructure: (canvasWidth, canvasHeight) =>
    set((state) => {
      const pts: Point[] = [];
      for (const a of Object.values(state.graph.atoms)) pts.push(a);
      for (const t of Object.values(state.graph.texts)) pts.push(t);
      for (const r of Object.values(state.graph.reactionArrows)) {
        pts.push(r.start, r.end);
      }
      for (const m of Object.values(state.graph.mechanismArrows)) {
        pts.push(m.tail, m.head);
      }
      if (pts.length === 0) {
        return { viewport: { panX: 0, panY: 0, zoom: 1 } };
      }
      let minX = Infinity;
      let minY = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;
      for (const p of pts) {
        minX = Math.min(minX, p.x);
        minY = Math.min(minY, p.y);
        maxX = Math.max(maxX, p.x);
        maxY = Math.max(maxY, p.y);
      }
      const cx = (minX + maxX) / 2;
      const cy = (minY + maxY) / 2;
      const z = state.viewport.zoom;
      return {
        viewport: {
          zoom: z,
          panX: canvasWidth / 2 - cx * z,
          panY: canvasHeight / 2 - cy * z,
        },
      };
    }),

  toggleGrid: () => set((state) => ({ showGrid: !state.showGrid })),

  toggleValenceWarnings: () =>
    set((state) => ({
      showValenceWarnings: !state.showValenceWarnings,
      toastMessage: !state.showValenceWarnings
        ? 'Đã bật cảnh báo đỏ sai hóa trị (Chemical Warnings)'
        : 'Đã ẩn cảnh báo hóa trị',
    })),

  toggleTerminalMethyls: () =>
    set((state) => ({
      showTerminalMethyls: !state.showTerminalMethyls,
      toastMessage: !state.showTerminalMethyls
        ? 'Đã bật tự động hiển thị nhóm CH₃ / H₃C đầu mạch'
        : 'Đã chuyển về chế độ mạch khung Skeletal chuẩn',
    })),

  toggleStereoLabels: () =>
    set((state) => ({
      showStereoLabels: !state.showStereoLabels,
      toastMessage: !state.showStereoLabels
        ? 'Đã bật tự gắn nhãn lập thể CIP (R)/(S) & (E)/(Z)'
        : 'Đã ẩn nhãn lập thể (R)/(S), (E)/(Z)',
    })),

  toggleAnalysisPanel: () =>
    set((state) => ({
      showAnalysisPanel: !state.showAnalysisPanel,
    })),

  toggleMechanismArrowColor: () =>
    set((state) => {
      const nextColor =
        state.mechanismArrowColor === '#000000' ? '#CC0000' : '#000000';
      return {
        mechanismArrowColor: nextColor,
        toastMessage:
          nextColor === '#CC0000'
            ? 'Màu mũi tên cơ chế: Đỏ chuẩn bài giảng (#CC0000)'
            : 'Màu mũi tên cơ chế: Đen chuẩn ACS 1996 (#000000)',
      };
    }),

  setActiveNickname: (symbol) =>
    set((state) => {
      if (!symbol) {
        return { activeNickname: null };
      }
      const selectedIds = new Set(state.selection.atomIds);
      for (const bid of state.selection.bondIds) {
        const b = state.graph.bonds[bid];
        if (b) {
          selectedIds.add(b.from);
          selectedIds.add(b.to);
        }
      }
      if (selectedIds.size > 0) {
        const hist = pushHistorySnapshot(state);
        const nextGraph = cloneGraph(state.graph);
        for (const id of selectedIds) {
          if (nextGraph.atoms[id]) {
            nextGraph.atoms[id] = {
              ...nextGraph.atoms[id],
              element: symbol,
              explicitLabel: true,
              charge: 0,
            };
          }
        }
        return {
          ...hist,
          graph: nextGraph,
          activeNickname: symbol,
          toastMessage: `Đã gán Nickname "${symbol}" cho ${selectedIds.size} đỉnh`,
        };
      }
      return {
        activeTool: 'text',
        activeNickname: symbol,
        toastMessage: `Đã chọn Nickname "${symbol}" — click vào đỉnh bất kỳ để gắn nhãn`,
      };
    }),

  showToast: (msg) => set({ toastMessage: msg }),

  undo: () =>
    set((state) => {
      if (state.past.length === 0) return state;
      const previous = state.past[state.past.length - 1];
      const nextPast = state.past.slice(0, -1);
      return {
        graph: cloneGraph(previous),
        past: nextPast,
        future: [cloneGraph(state.graph), ...state.future],
        selection: EMPTY_SELECTION,
      };
    }),

  redo: () =>
    set((state) => {
      if (state.future.length === 0) return state;
      const next = state.future[0];
      const nextFuture = state.future.slice(1);
      return {
        graph: cloneGraph(next),
        past: [...state.past, cloneGraph(state.graph)],
        future: nextFuture,
        selection: EMPTY_SELECTION,
      };
    }),

  newDocument: () =>
    set((state) => {
      const hasContent =
        Object.keys(state.graph.atoms).length > 0 ||
        Object.keys(state.graph.texts).length > 0 ||
        Object.keys(state.graph.reactionArrows).length > 0 ||
        Object.keys(state.graph.mechanismArrows).length > 0 ||
        Object.keys(state.graph.symbols).length > 0 ||
        Object.keys(state.graph.brackets).length > 0;
      const hist = hasContent
        ? pushHistorySnapshot(state)
        : { past: state.past, future: state.future };
      return {
        ...hist,
        graph: createEmptyGraph(),
        selection: EMPTY_SELECTION,
        viewport: { panX: 0, panY: 0, zoom: 1 },
        toastMessage: 'Đã tạo trang vẽ mới (ACS Document 1996)',
      };
    }),

  clearCanvas: () =>
    set((state) => {
      const hist = pushHistorySnapshot(state);
      return {
        ...hist,
        graph: createEmptyGraph(),
        selection: EMPTY_SELECTION,
      };
    }),

  loadGraph: (nextGraph, label) =>
    set((state) => {
      const hist = pushHistorySnapshot(state);
      return {
        ...hist,
        graph: cloneGraph(nextGraph),
        selection: EMPTY_SELECTION,
        viewport: { panX: 0, panY: 0, zoom: 1 },
        toastMessage: label ? `Đã nạp cấu trúc: ${label}` : state.toastMessage,
      };
    }),

  cleanUpStructure: () => {
    const state = get();
    if (Object.keys(state.graph.atoms).length <= 1) {
      set({ toastMessage: 'Chưa có đủ nguyên tử để Clean Up Structure' });
      return;
    }
    const hist = pushHistorySnapshot(state);
    const cleaned = cleanUpMolecularStructure(state.graph);
    set({
      ...hist,
      graph: cleaned,
      toastMessage:
        'Clean Up Structure hoàn tất (Chuẩn hóa góc 120° & cạnh 40px ACS 1996)',
    });
  },

  importFromSmiles: (smiles) => {
    const trimmed = smiles.trim();
    if (!trimmed) return false;
    try {
      const parsedGraph = parseSmilesToGraph(trimmed, { x: 390, y: 270 });
      if (Object.keys(parsedGraph.atoms).length === 0) return false;
      set((state) => {
        const hist = pushHistorySnapshot(state);
        return {
          ...hist,
          graph: parsedGraph,
          selection: EMPTY_SELECTION,
          viewport: { panX: 0, panY: 0, zoom: 1 },
          toastMessage: `Đã dựng cấu trúc 2D từ SMILES (${Object.keys(parsedGraph.atoms).length} nguyên tử)`,
        };
      });
      return true;
    } catch {
      return false;
    }
  },

  importFromMolfile: (molblock) => {
    if (!molblock.includes('V2000')) return false;
    try {
      const parsedGraph = parseMolfileV2000ToGraph(molblock, { x: 390, y: 270 });
      if (Object.keys(parsedGraph.atoms).length === 0) return false;
      set((state) => {
        const hist = pushHistorySnapshot(state);
        return {
          ...hist,
          graph: parsedGraph,
          selection: EMPTY_SELECTION,
          viewport: { panX: 0, panY: 0, zoom: 1 },
          toastMessage: `Đã nạp Molfile V2000 (${Object.keys(parsedGraph.atoms).length} nguyên tử)`,
        };
      });
      return true;
    } catch {
      return false;
    }
  },

  commitBondDraw: (startPt, endPt, startAtomId, order, stereo) =>
    set((state) => {
      if (distance(startPt, endPt) < 4) return state;
      const hist = pushHistorySnapshot(state);
      const nextGraph = cloneGraph(state.graph);

      let fromId = startAtomId;
      if (!fromId || !nextGraph.atoms[fromId]) {
        const hitStart = findNearestAtom(
          startPt,
          nextGraph.atoms,
          INTERACTION.MERGE_HIT_RADIUS
        );
        if (hitStart) {
          fromId = hitStart.id;
        } else {
          fromId = createId('atom');
          nextGraph.atoms[fromId] = {
            id: fromId,
            x: startPt.x,
            y: startPt.y,
            element: 'C',
          };
        }
      }

      const hitEnd = findNearestAtom(
        endPt,
        nextGraph.atoms,
        INTERACTION.MERGE_HIT_RADIUS,
        fromId
      );
      let toId: string;
      if (hitEnd) {
        toId = hitEnd.id;
      } else {
        toId = createId('atom');
        nextGraph.atoms[toId] = {
          id: toId,
          x: endPt.x,
          y: endPt.y,
          element: 'C',
        };
      }

      if (fromId === toId) return state;

      const existing = findExistingBond(fromId, toId, nextGraph.bonds);
      if (existing) {
        if (stereo !== 'none') {
          if (existing.stereo === stereo) {
            const tmp = existing.from;
            existing.from = existing.to;
            existing.to = tmp;
          } else {
            existing.order = 1;
            existing.stereo = stereo;
          }
        } else {
          existing.stereo = 'none';
          existing.order = order;
        }
      } else {
        const bondId = createId('bond');
        nextGraph.bonds[bondId] = {
          id: bondId,
          from: fromId,
          to: toId,
          order,
          stereo,
          align: 'auto',
        };
      }

      return {
        ...hist,
        graph: nextGraph,
      };
    }),

  interactExistingBond: (bondId, tool) =>
    set((state) => {
      const bond = state.graph.bonds[bondId];
      if (!bond) return state;
      const hist = pushHistorySnapshot(state);
      const nextGraph = cloneGraph(state.graph);
      const b = nextGraph.bonds[bondId];

      if (tool === 'bond_single') {
        if (b.stereo !== 'none') {
          b.stereo = 'none';
          b.order = 1;
        } else {
          b.order = b.order === 1 ? 2 : b.order === 2 ? 3 : 1;
        }
      } else if (tool === 'bond_double') {
        if (b.order === 2 && b.stereo === 'none') {
          const cycleOrder: Array<'auto' | 'center' | 'left' | 'right'> = [
            'auto',
            'left',
            'right',
            'center',
          ];
          const idx = cycleOrder.indexOf(b.align || 'auto');
          b.align = cycleOrder[(idx + 1) % cycleOrder.length];
        } else {
          b.stereo = 'none';
          b.order = 2;
          b.align = 'auto';
        }
      } else if (tool === 'bond_triple') {
        b.stereo = 'none';
        b.order = b.order === 3 ? 1 : 3;
      } else if (tool === 'bond_wedged') {
        if (b.stereo === 'wedged') {
          const tmp = b.from;
          b.from = b.to;
          b.to = tmp;
        } else {
          b.order = 1;
          b.stereo = 'wedged';
        }
      } else if (tool === 'bond_hashed') {
        if (b.stereo === 'hashed') {
          const tmp = b.from;
          b.from = b.to;
          b.to = tmp;
        } else {
          b.order = 1;
          b.stereo = 'hashed';
        }
      } else if (tool === 'bond_wavy') {
        b.order = 1;
        b.stereo = b.stereo === 'wavy' ? 'none' : 'wavy';
      }

      return {
        ...hist,
        graph: nextGraph,
      };
    }),

  commitAcyclicChain: (points, startAtomId) =>
    set((state) => {
      if (points.length < 2) return state;
      const hist = pushHistorySnapshot(state);
      const nextGraph = cloneGraph(state.graph);

      const chainAtomIds: string[] = [];
      for (let i = 0; i < points.length; i++) {
        const pt = points[i];
        if (i === 0 && startAtomId && nextGraph.atoms[startAtomId]) {
          chainAtomIds.push(startAtomId);
          continue;
        }
        const existing = findNearestAtom(
          pt,
          nextGraph.atoms,
          INTERACTION.MERGE_HIT_RADIUS
        );
        if (existing) {
          chainAtomIds.push(existing.id);
        } else {
          const id = createId('atom');
          nextGraph.atoms[id] = {
            id,
            x: pt.x,
            y: pt.y,
            element: 'C',
          };
          chainAtomIds.push(id);
        }
      }

      for (let i = 0; i < chainAtomIds.length - 1; i++) {
        const u = chainAtomIds[i];
        const v = chainAtomIds[i + 1];
        if (u === v) continue;
        if (!findExistingBond(u, v, nextGraph.bonds)) {
          const bid = createId('bond');
          nextGraph.bonds[bid] = {
            id: bid,
            from: u,
            to: v,
            order: 1,
            stereo: 'none',
            align: 'auto',
          };
        }
      }

      return {
        ...hist,
        graph: nextGraph,
      };
    }),

  commitRingPlacement: (ringTool, target) =>
    set((state) => {
      const hist = pushHistorySnapshot(state);
      const nextGraph = placeRingOnGraph(state.graph, ringTool, target);
      return {
        ...hist,
        graph: nextGraph,
      };
    }),

  commitReactionArrow: (start, end, style) => {
    const id = createId('rxn');
    set((state) => {
      const hist = pushHistorySnapshot(state);
      const nextGraph = cloneGraph(state.graph);
      nextGraph.reactionArrows[id] = {
        id,
        start: { ...start },
        end: { ...end },
        style,
      };
      return {
        ...hist,
        graph: nextGraph,
        selection: {
          ...EMPTY_SELECTION,
          reactionArrowIds: [id],
        },
      };
    });
    return id;
  },

  updateReactionArrowEndpoints: (id, start, end) =>
    set((state) => {
      if (!state.graph.reactionArrows[id]) return state;
      const hist = pushHistorySnapshot(state);
      const nextGraph = cloneGraph(state.graph);
      nextGraph.reactionArrows[id] = {
        ...nextGraph.reactionArrows[id],
        start: { ...start },
        end: { ...end },
      };
      return { ...hist, graph: nextGraph };
    }),

  commitMechanismArrow: (tail, head, control, electronCount) => {
    const id = createId('mech');
    set((state) => {
      const hist = pushHistorySnapshot(state);
      const nextGraph = cloneGraph(state.graph);
      const ctrl = control || computeDefaultMechanismControl(tail, head);
      nextGraph.mechanismArrows[id] = {
        id,
        tail: { ...tail },
        head: { ...head },
        control: { ...ctrl },
        electronCount,
        barbSide: 1,
        color: state.mechanismArrowColor,
      };
      return {
        ...hist,
        graph: nextGraph,
        selection: {
          ...EMPTY_SELECTION,
          mechanismArrowIds: [id],
        },
      };
    });
    return id;
  },

  updateMechanismArrowPoints: (id, tail, head, control) =>
    set((state) => {
      if (!state.graph.mechanismArrows[id]) return state;
      const hist = pushHistorySnapshot(state);
      const nextGraph = cloneGraph(state.graph);
      nextGraph.mechanismArrows[id] = {
        ...nextGraph.mechanismArrows[id],
        tail: { ...tail },
        head: { ...head },
        control: { ...control },
      };
      return { ...hist, graph: nextGraph };
    }),

  flipMechanismBarbSide: (id) =>
    set((state) => {
      const m = state.graph.mechanismArrows[id];
      if (!m) return state;
      const hist = pushHistorySnapshot(state);
      const nextGraph = cloneGraph(state.graph);
      nextGraph.mechanismArrows[id] = {
        ...m,
        barbSide: m.barbSide === -1 ? 1 : -1,
      };
      return { ...hist, graph: nextGraph };
    }),

  commitChemicalSymbol: (kind, worldPt, anchorAtomId, customAngleRad) =>
    set((state) => {
      const hist = pushHistorySnapshot(state);
      const nextGraph = cloneGraph(state.graph);
      const id = createId('sym');

      let angleRad = customAngleRad ?? -Math.PI / 2;
      if (anchorAtomId && nextGraph.atoms[anchorAtomId]) {
        if (customAngleRad === undefined) {
          angleRad = computeBestSymbolAngleForAtom(anchorAtomId, nextGraph);
        }
      }

      const offsetDist =
        kind === 'lone_pair' || kind === 'radical'
          ? 14
          : ACS_1996.SYMBOL_ORBIT_RADIUS + 1.5;

      nextGraph.symbols[id] = {
        id,
        x: worldPt.x,
        y: worldPt.y,
        kind,
        anchorAtomId: anchorAtomId || undefined,
        angleRad,
        offsetDist,
      };

      return {
        ...hist,
        graph: nextGraph,
      };
    }),

  commitBracket: (x1, y1, x2, y2, style) =>
    set((state) => {
      const hist = pushHistorySnapshot(state);
      const nextGraph = cloneGraph(state.graph);
      const id = createId('brk');
      nextGraph.brackets[id] = {
        id,
        x1: Math.min(x1, x2),
        y1: Math.min(y1, y2),
        x2: Math.max(x1, x2),
        y2: Math.max(y1, y2),
        style,
        label: style === 'polymer' ? 'n' : '',
      };
      return {
        ...hist,
        graph: nextGraph,
        selection: {
          ...EMPTY_SELECTION,
          bracketIds: [id],
        },
      };
    }),

  updateBracketLabel: (id, label) =>
    set((state) => {
      if (!state.graph.brackets[id]) return state;
      const hist = pushHistorySnapshot(state);
      const nextGraph = cloneGraph(state.graph);
      nextGraph.brackets[id] = {
        ...nextGraph.brackets[id],
        label: label.trim(),
      };
      return { ...hist, graph: nextGraph };
    }),

  alignSelection: (mode) =>
    set((state) => {
      const res = alignGraphObjects(state.graph, state.selection, mode);
      if (res.alignedGroupCount < 2) {
        return {
          toastMessage:
            'Cần chọn ít nhất 2 phân tử/mũi tên/đối tượng độc lập (hoặc để trống chọn tất cả) để căn chỉnh Align',
        };
      }
      if (
        (mode === 'distribute_x' || mode === 'distribute_y') &&
        res.alignedGroupCount < 3
      ) {
        return {
          toastMessage: 'Cần ít nhất 3 đối tượng độc lập để phân bố đều (Distribute)',
        };
      }
      const hist = pushHistorySnapshot(state);
      return {
        ...hist,
        graph: res.graph,
        toastMessage: `Đã căn chỉnh ${res.alignedGroupCount} đối tượng thành công`,
      };
    }),

  eraseAtom: (atomId) =>
    set((state) => {
      if (!state.graph.atoms[atomId]) return state;
      const hist = pushHistorySnapshot(state);
      const nextGraph = cloneGraph(state.graph);
      delete nextGraph.atoms[atomId];
      for (const [bid, bond] of Object.entries(nextGraph.bonds)) {
        if (bond.from === atomId || bond.to === atomId) {
          delete nextGraph.bonds[bid];
        }
      }
      pruneOrphanedImplicitCarbons(nextGraph);
      return {
        ...hist,
        graph: nextGraph,
        selection: EMPTY_SELECTION,
      };
    }),

  eraseBond: (bondId) =>
    set((state) => {
      if (!state.graph.bonds[bondId]) return state;
      const hist = pushHistorySnapshot(state);
      const nextGraph = cloneGraph(state.graph);
      delete nextGraph.bonds[bondId];
      pruneOrphanedImplicitCarbons(nextGraph);
      return {
        ...hist,
        graph: nextGraph,
        selection: EMPTY_SELECTION,
      };
    }),

  eraseText: (textId) =>
    set((state) => {
      if (!state.graph.texts[textId]) return state;
      const hist = pushHistorySnapshot(state);
      const nextGraph = cloneGraph(state.graph);
      delete nextGraph.texts[textId];
      return {
        ...hist,
        graph: nextGraph,
        selection: EMPTY_SELECTION,
      };
    }),

  eraseReactionArrow: (id) =>
    set((state) => {
      if (!state.graph.reactionArrows[id]) return state;
      const hist = pushHistorySnapshot(state);
      const nextGraph = cloneGraph(state.graph);
      delete nextGraph.reactionArrows[id];
      return { ...hist, graph: nextGraph, selection: EMPTY_SELECTION };
    }),

  eraseMechanismArrow: (id) =>
    set((state) => {
      if (!state.graph.mechanismArrows[id]) return state;
      const hist = pushHistorySnapshot(state);
      const nextGraph = cloneGraph(state.graph);
      delete nextGraph.mechanismArrows[id];
      return { ...hist, graph: nextGraph, selection: EMPTY_SELECTION };
    }),

  eraseSymbol: (id) =>
    set((state) => {
      if (!state.graph.symbols[id]) return state;
      const hist = pushHistorySnapshot(state);
      const nextGraph = cloneGraph(state.graph);
      delete nextGraph.symbols[id];
      return { ...hist, graph: nextGraph, selection: EMPTY_SELECTION };
    }),

  eraseBracket: (id) =>
    set((state) => {
      if (!state.graph.brackets[id]) return state;
      const hist = pushHistorySnapshot(state);
      const nextGraph = cloneGraph(state.graph);
      delete nextGraph.brackets[id];
      return { ...hist, graph: nextGraph, selection: EMPTY_SELECTION };
    }),

  deleteSelection: () =>
    set((state) => {
      const {
        atomIds,
        bondIds,
        textIds,
        reactionArrowIds,
        mechanismArrowIds,
        symbolIds,
        bracketIds,
      } = state.selection;
      if (
        atomIds.length === 0 &&
        bondIds.length === 0 &&
        textIds.length === 0 &&
        reactionArrowIds.length === 0 &&
        mechanismArrowIds.length === 0 &&
        symbolIds.length === 0 &&
        bracketIds.length === 0
      ) {
        return state;
      }
      const hist = pushHistorySnapshot(state);
      const nextGraph = cloneGraph(state.graph);
      const atomSet = new Set(atomIds);

      for (const aid of atomIds) delete nextGraph.atoms[aid];
      for (const bid of bondIds) delete nextGraph.bonds[bid];
      for (const [bid, bond] of Object.entries(nextGraph.bonds)) {
        if (atomSet.has(bond.from) || atomSet.has(bond.to)) {
          delete nextGraph.bonds[bid];
        }
      }
      for (const tid of textIds) delete nextGraph.texts[tid];
      for (const rid of reactionArrowIds) delete nextGraph.reactionArrows[rid];
      for (const mid of mechanismArrowIds) delete nextGraph.mechanismArrows[mid];
      for (const sid of symbolIds) delete nextGraph.symbols[sid];
      for (const k of bracketIds) delete nextGraph.brackets[k];

      pruneOrphanedImplicitCarbons(nextGraph);

      return {
        ...hist,
        graph: nextGraph,
        selection: EMPTY_SELECTION,
      };
    }),

  moveSelection: (dx, dy) =>
    set((state) => {
      if (Math.abs(dx) < 0.1 && Math.abs(dy) < 0.1) return state;
      const {
        atomIds,
        bondIds,
        textIds,
        reactionArrowIds,
        mechanismArrowIds,
        symbolIds,
        bracketIds,
      } = state.selection;

      const atomsToMove = new Set<string>(atomIds);
      for (const bid of bondIds) {
        const b = state.graph.bonds[bid];
        if (b) {
          atomsToMove.add(b.from);
          atomsToMove.add(b.to);
        }
      }

      if (
        atomsToMove.size === 0 &&
        textIds.length === 0 &&
        reactionArrowIds.length === 0 &&
        mechanismArrowIds.length === 0 &&
        symbolIds.length === 0 &&
        bracketIds.length === 0
      ) {
        return state;
      }

      const hist = pushHistorySnapshot(state);
      const nextGraph = cloneGraph(state.graph);

      for (const aid of atomsToMove) {
        if (nextGraph.atoms[aid]) {
          nextGraph.atoms[aid].x += dx;
          nextGraph.atoms[aid].y += dy;
        }
      }
      for (const tid of textIds) {
        if (nextGraph.texts[tid]) {
          nextGraph.texts[tid].x += dx;
          nextGraph.texts[tid].y += dy;
        }
      }
      for (const rid of reactionArrowIds) {
        const arr = nextGraph.reactionArrows[rid];
        if (arr) {
          arr.start.x += dx;
          arr.start.y += dy;
          arr.end.x += dx;
          arr.end.y += dy;
        }
      }
      for (const mid of mechanismArrowIds) {
        const m = nextGraph.mechanismArrows[mid];
        if (m) {
          m.tail.x += dx;
          m.tail.y += dy;
          m.head.x += dx;
          m.head.y += dy;
          m.control.x += dx;
          m.control.y += dy;
        }
      }
      for (const sid of symbolIds) {
        const sym = nextGraph.symbols[sid];
        if (sym && !sym.anchorAtomId) {
          sym.x += dx;
          sym.y += dy;
        }
      }
      for (const bid of bracketIds) {
        const br = nextGraph.brackets[bid];
        if (br) {
          br.x1 += dx;
          br.x2 += dx;
          br.y1 += dy;
          br.y2 += dy;
        }
      }

      return {
        ...hist,
        graph: nextGraph,
      };
    }),

  setAtomElement: (atomId, rawElement) =>
    set((state) => {
      const atom = state.graph.atoms[atomId];
      if (!atom) return state;
      const parsed = normalizeAtomInput(rawElement);
      const hist = pushHistorySnapshot(state);
      const nextGraph = cloneGraph(state.graph);
      nextGraph.atoms[atomId] = {
        ...atom,
        element: parsed.element,
        explicitLabel: parsed.explicitLabel,
        charge: parsed.charge ?? 0,
      };
      return {
        ...hist,
        graph: nextGraph,
      };
    }),

  upsertTextBox: (id, x, y, rawText) =>
    set((state) => {
      const trimmed = rawText.trim();
      if (!trimmed && !id) return state;
      const hist = pushHistorySnapshot(state);
      const nextGraph = cloneGraph(state.graph);

      if (!trimmed && id) {
        delete nextGraph.texts[id];
      } else if (id && nextGraph.texts[id]) {
        nextGraph.texts[id] = {
          ...nextGraph.texts[id],
          text: trimmed,
        };
      } else {
        const newId = createId('txt');
        nextGraph.texts[newId] = {
          id: newId,
          x,
          y,
          text: trimmed,
        };
      }
      return {
        ...hist,
        graph: nextGraph,
      };
    }),

  applyAtomHoverHotkey: (atomId, key, shiftKey) => {
    const state = get();
    const atom = state.graph.atoms[atomId];
    if (!atom) return false;

    const lower = key.toLowerCase();

    if (lower === 'c' && !shiftKey) {
      const hist = pushHistorySnapshot(state);
      const nextGraph = cloneGraph(state.graph);
      if (atom.element !== 'C') {
        nextGraph.atoms[atomId] = {
          ...atom,
          element: 'C',
          explicitLabel: false,
          charge: 0,
        };
      } else {
        nextGraph.atoms[atomId] = {
          ...atom,
          element: 'C',
          explicitLabel: !atom.explicitLabel,
        };
      }
      set({ ...hist, graph: nextGraph });
      return true;
    }

    const elementShortcutMap: Record<string, string> = {
      o: shiftKey ? 'OTf' : 'O',
      n: shiftKey ? 'NO2' : 'N',
      s: shiftKey ? 'Si' : 'S',
      p: shiftKey ? 'Ph' : 'P',
      f: shiftKey ? 'CF3' : 'F',
      l: 'Cl',
      b: shiftKey ? 'Boc' : 'Br',
      i: shiftKey ? 'iPr' : 'I',
      h: 'H',
      k: 'K',
      m: shiftKey ? 'Ms' : 'Me',
      e: 'Et',
      t: shiftKey ? 'TMS' : 'Ts',
    };

    if (elementShortcutMap[lower]) {
      const targetSym = elementShortcutMap[lower];
      const hist = pushHistorySnapshot(state);
      const nextGraph = cloneGraph(state.graph);
      nextGraph.atoms[atomId] = {
        ...atom,
        element: targetSym,
        explicitLabel: true,
        charge: 0,
      };
      set({ ...hist, graph: nextGraph });
      return true;
    }

    if (key === '+' || (key === '=' && shiftKey)) {
      const hist = pushHistorySnapshot(state);
      const nextGraph = cloneGraph(state.graph);
      const nextCharge = Math.min(3, (atom.charge || 0) + 1);
      nextGraph.atoms[atomId] = { ...atom, charge: nextCharge };
      set({ ...hist, graph: nextGraph });
      return true;
    }

    if (key === '-' || key === '_') {
      const hist = pushHistorySnapshot(state);
      const nextGraph = cloneGraph(state.graph);
      const nextCharge = Math.max(-3, (atom.charge || 0) - 1);
      nextGraph.atoms[atomId] = { ...atom, charge: nextCharge };
      set({ ...hist, graph: nextGraph });
      return true;
    }

    if (
      lower === '1' ||
      lower === '2' ||
      key === '=' ||
      lower === '3' ||
      lower === 'w' ||
      lower === 'd'
    ) {
      const order: BondOrder =
        lower === '3' ? 3 : lower === '2' || key === '=' ? 2 : 1;
      const stereo: BondStereo =
        lower === 'w' ? 'wedged' : lower === 'd' ? 'hashed' : 'none';
      const endPt = computeDefaultSproutPoint(
        atomId,
        state.graph,
        ACS_1996.BOND_LENGTH,
        order
      );
      state.commitBondDraw({ x: atom.x, y: atom.y }, endPt, atomId, order, stereo);
      return true;
    }

    const ringHotkeyMap: Record<string, RingToolType> = {
      a: 'ring_benzene',
      '4': 'ring_4',
      '5': 'ring_5',
      '6': 'ring_6',
      '7': 'ring_7',
      '8': 'ring_8',
    };

    if (ringHotkeyMap[lower]) {
      state.commitRingPlacement(ringHotkeyMap[lower], {
        kind: 'atom',
        atomId,
      });
      return true;
    }

    return false;
  },

  applyBondHoverHotkey: (bondId, key, hoverWorldPt) => {
    const state = get();
    const bond = state.graph.bonds[bondId];
    if (!bond) return false;
    const lower = key.toLowerCase();

    if (lower === '1') {
      const hist = pushHistorySnapshot(state);
      const nextGraph = cloneGraph(state.graph);
      nextGraph.bonds[bondId] = { ...bond, order: 1, stereo: 'none' };
      set({ ...hist, graph: nextGraph });
      return true;
    }
    if (lower === '2' || key === '=') {
      state.interactExistingBond(bondId, 'bond_double');
      return true;
    }
    if (lower === '3') {
      state.interactExistingBond(bondId, 'bond_triple');
      return true;
    }
    if (lower === 'w') {
      state.interactExistingBond(bondId, 'bond_wedged');
      return true;
    }
    if (lower === 'h' || lower === 'd') {
      state.interactExistingBond(bondId, 'bond_hashed');
      return true;
    }
    if (lower === 'y') {
      state.interactExistingBond(bondId, 'bond_wavy');
      return true;
    }

    const ringHotkeyMap: Record<string, RingToolType> = {
      a: 'ring_benzene',
      '4': 'ring_4',
      '5': 'ring_5',
      '6': 'ring_6',
      '7': 'ring_7',
      '8': 'ring_8',
    };
    if (ringHotkeyMap[lower]) {
      state.commitRingPlacement(ringHotkeyMap[lower], {
        kind: 'bond',
        bondId,
        clickPoint: hoverWorldPt,
      });
      return true;
    }

    return false;
  },

  expandLabels: (targetAtomIds) => {
    const state = get();
    let candidateIds: string[] = [];

    if (targetAtomIds && targetAtomIds.length > 0) {
      candidateIds = targetAtomIds;
    } else if (state.selection.atomIds.length > 0) {
      candidateIds = state.selection.atomIds;
    } else {
      candidateIds = Object.keys(state.graph.atoms).filter((id) =>
        Boolean(lookupNickname(state.graph.atoms[id].element))
      );
    }

    const expandable = candidateIds.filter(
      (id) =>
        state.graph.atoms[id] &&
        Boolean(lookupNickname(state.graph.atoms[id].element))
    );

    if (expandable.length === 0) {
      set({
        toastMessage:
          'Không tìm thấy nhãn Nickname (Ph, Boc, Ts, OTf, TMS...) nào để Expand',
      });
      return;
    }

    let workingGraph = cloneGraph(state.graph);
    const newlyCreated: string[] = [];
    const expandedSymbols: string[] = [];

    for (const id of expandable) {
      const res = expandNicknameOnGraph(workingGraph, id);
      if (res) {
        workingGraph = res.graph;
        newlyCreated.push(...res.createdAtomIds);
        expandedSymbols.push(res.symbol);
      }
    }

    if (expandedSymbols.length === 0) {
      set({
        toastMessage:
          'Chỉ có thể Expand nhóm Nickname đang có tối đa 1 liên kết nối với khung chính',
      });
      return;
    }

    const hist = pushHistorySnapshot(state);
    set({
      ...hist,
      graph: workingGraph,
      activeTool: 'marquee',
      selection: {
        ...EMPTY_SELECTION,
        atomIds: newlyCreated,
      },
      toastMessage: `Expand Label thành công: ${expandedSymbols.join(', ')}`,
    });
  },

  contractSelectionToLabel: (overrideSymbol) => {
    const state = get();
    const selSet = new Set(state.selection.atomIds);
    for (const bid of state.selection.bondIds) {
      const b = state.graph.bonds[bid];
      if (b) {
        selSet.add(b.from);
        selSet.add(b.to);
      }
    }

    const res = contractSubgraphToNickname(
      state.graph,
      Array.from(selSet),
      overrideSymbol
    );
    if (!res) {
      set({
        toastMessage:
          'Để Contract Label: Dùng Marquee quét chọn 1 nhóm thế nối ra ngoài qua đúng 1 liên kết đơn',
      });
      return;
    }

    const hist = pushHistorySnapshot(state);
    set({
      ...hist,
      graph: res.graph,
      activeTool: 'marquee',
      selection: {
        ...EMPTY_SELECTION,
        atomIds: [res.anchorId],
      },
      toastMessage: `Contract Label thành công → ${res.symbol}`,
    });
  },

  flipStructure: (axis) =>
    set((state) => {
      const selectedAtoms = new Set(state.selection.atomIds);
      for (const bid of state.selection.bondIds) {
        const b = state.graph.bonds[bid];
        if (b) {
          selectedAtoms.add(b.from);
          selectedAtoms.add(b.to);
        }
      }
      const targetIds =
        selectedAtoms.size > 0
          ? Array.from(selectedAtoms)
          : Object.keys(state.graph.atoms);
      if (targetIds.length === 0) return state;

      const hist = pushHistorySnapshot(state);
      const nextGraph = cloneGraph(state.graph);

      let cx = 0;
      let cy = 0;
      for (const id of targetIds) {
        cx += nextGraph.atoms[id].x;
        cy += nextGraph.atoms[id].y;
      }
      cx /= targetIds.length;
      cy /= targetIds.length;

      const targetSet = new Set(targetIds);
      for (const id of targetIds) {
        const a = nextGraph.atoms[id];
        if (axis === 'horizontal') {
          a.x = 2 * cx - a.x;
        } else {
          a.y = 2 * cy - a.y;
        }
      }
      for (const b of Object.values(nextGraph.bonds)) {
        if (targetSet.has(b.from) && targetSet.has(b.to)) {
          if (b.stereo === 'wedged') b.stereo = 'hashed';
          else if (b.stereo === 'hashed') b.stereo = 'wedged';
        }
      }
      for (const sym of Object.values(nextGraph.symbols)) {
        if (sym.anchorAtomId && targetSet.has(sym.anchorAtomId)) {
          sym.angleRad =
            axis === 'horizontal'
              ? Math.PI - sym.angleRad
              : -sym.angleRad;
        }
      }

      return { ...hist, graph: nextGraph };
    }),

  rotateStructure: (angleDeg) =>
    set((state) => {
      const selectedAtoms = new Set(state.selection.atomIds);
      for (const bid of state.selection.bondIds) {
        const b = state.graph.bonds[bid];
        if (b) {
          selectedAtoms.add(b.from);
          selectedAtoms.add(b.to);
        }
      }
      const targetIds =
        selectedAtoms.size > 0
          ? Array.from(selectedAtoms)
          : Object.keys(state.graph.atoms);
      if (targetIds.length === 0) return state;

      const hist = pushHistorySnapshot(state);
      const nextGraph = cloneGraph(state.graph);
      let cx = 0;
      let cy = 0;
      for (const id of targetIds) {
        cx += nextGraph.atoms[id].x;
        cy += nextGraph.atoms[id].y;
      }
      cx /= targetIds.length;
      cy /= targetIds.length;

      const rad = (angleDeg * Math.PI) / 180;
      const cosA = Math.cos(rad);
      const sinA = Math.sin(rad);
      const targetSet = new Set(targetIds);
      for (const id of targetIds) {
        const a = nextGraph.atoms[id];
        const dx = a.x - cx;
        const dy = a.y - cy;
        a.x = cx + dx * cosA - dy * sinA;
        a.y = cy + dx * sinA + dy * cosA;
      }
      for (const sym of Object.values(nextGraph.symbols)) {
        if (sym.anchorAtomId && targetSet.has(sym.anchorAtomId)) {
          sym.angleRad += rad;
        }
      }
      return { ...hist, graph: nextGraph };
    }),

  normalizeBondLengths: () => {
    get().cleanUpStructure();
  },

  labelSelectedAtoms: (rawElement, explicit = true) =>
    set((state) => {
      const ids = new Set(state.selection.atomIds);
      for (const bid of state.selection.bondIds) {
        const b = state.graph.bonds[bid];
        if (b) {
          ids.add(b.from);
          ids.add(b.to);
        }
      }
      if (ids.size === 0) {
        return {
          toastMessage: 'Hãy chọn nguyên tử bằng Marquee trước khi đổi nhãn hàng loạt',
        };
      }
      const parsed = explicit
        ? normalizeAtomInput(rawElement)
        : { element: 'C', explicitLabel: false, charge: 0 };
      const hist = pushHistorySnapshot(state);
      const nextGraph = cloneGraph(state.graph);
      for (const id of ids) {
        if (nextGraph.atoms[id]) {
          nextGraph.atoms[id] = {
            ...nextGraph.atoms[id],
            element: parsed.element,
            explicitLabel: parsed.explicitLabel,
            charge: parsed.charge ?? 0,
          };
        }
      }
      return { ...hist, graph: nextGraph };
    }),
}));
