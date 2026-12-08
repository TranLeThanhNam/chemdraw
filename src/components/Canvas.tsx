import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ACS_1996, INTERACTION, TOOL_METADATA } from '../core/constants';
import { EMPTY_SELECTION, useChemStore } from '../core/store';
import {
  Atom,
  Bond,
  BondOrder,
  BondStereo,
  BracketStyle,
  ChemicalBracket,
  ChemicalSymbol,
  ChemicalSymbolKind,
  MechanismArrow,
  MolecularGraph,
  Point,
  ReactionArrow,
  ReactionArrowStyle,
  RingToolType,
  ToolType,
} from '../core/types';
import {
  lookupNickname,
  validateGraphValence,
} from '../engine/chemistry';
import { perceiveStereochemistry } from '../io/analysis';
import { AnalysisPanel } from './AnalysisPanel';
import {
  buildBracketGeometry,
  buildEquilibriumArrowGeometry,
  buildHashedWedgeLines,
  buildMechanismArrowGeometry,
  buildResonanceArrowGeometry,
  buildRetrosynthesisArrowGeometry,
  buildStraightArrowGeometry,
  buildWavyBondPath,
  buildWedgePolygonPoints,
  computeAcyclicChain,
  computeBestSymbolAngleForAtom,
  computeControlFromApex,
  computeDefaultMechanismControl,
  computeDefaultSproutPoint,
  computeDoubleBondSegments,
  computeMechanismApex,
  computeSymbolWorldPosition,
  distance,
  estimateTextBoxBounds,
  findNearestAtom,
  findNearestBond,
  findNearestBracket,
  findNearestMechanismArrow,
  findNearestReactionArrow,
  findNearestSymbol,
  findNearestText,
  placeRingOnGraph,
  resolveAtomDisplayLabel,
  screenToWorld,
  snapArrowEndpoint,
  snapMechanismEndpoint,
  snapToAngle30,
  tokenizeChemicalLabel,
  trimBondSegment,
  worldToScreen,
} from '../engine/geometry';

interface CanvasProps {
  onResizeCanvas?: (size: { width: number; height: number }) => void;
}

type DragState =
  | { kind: 'none' }
  | {
      kind: 'pan';
      startScreen: Point;
      initialPanX: number;
      initialPanY: number;
    }
  | {
      kind: 'marquee_box';
      startWorld: Point;
      currentWorld: Point;
    }
  | {
      kind: 'move_selection';
      startWorld: Point;
      deltaWorld: Point;
    }
  | {
      kind: 'bond_drag';
      originWorld: Point;
      currentEndWorld: Point;
      startAtomId: string | null;
      snapTargetAtomId: string | null;
      hasMoved: boolean;
      order: BondOrder;
      stereo: BondStereo;
    }
  | {
      kind: 'chain_drag';
      originWorld: Point;
      startAtomId: string | null;
      points: Point[];
      carbonCount: number;
      cursorScreen: Point;
    }
  | {
      kind: 'rxn_arrow_draw';
      startWorld: Point;
      endWorld: Point;
      style: ReactionArrowStyle;
      hasMoved: boolean;
    }
  | {
      kind: 'rxn_arrow_handle';
      arrowId: string;
      which: 'start' | 'end';
      currentStart: Point;
      currentEnd: Point;
    }
  | {
      kind: 'mech_arrow_draw';
      tailWorld: Point;
      headWorld: Point;
      controlWorld: Point;
      electronCount: 2 | 1;
      hasMoved: boolean;
    }
  | {
      kind: 'mech_arrow_handle';
      arrowId: string;
      which: 'tail' | 'apex' | 'head';
      currentTail: Point;
      currentHead: Point;
      currentControl: Point;
    }
  | {
      kind: 'symbol_drag';
      kindSym: ChemicalSymbolKind;
      anchorAtomId: string | null;
      worldPt: Point;
      angleRad: number;
      hasMoved: boolean;
    }
  | {
      kind: 'bracket_draw';
      startWorld: Point;
      currentWorld: Point;
      style: BracketStyle;
      hasMoved: boolean;
    };

interface InlineEditorState {
  mode: 'atom' | 'text' | 'bracket';
  targetId: string | null;
  worldPt: Point;
  value: string;
}

const QUICK_ELEMENTS = ['O', 'N', 'S', 'P', 'F', 'Cl', 'Br', 'I', 'Si', 'B', 'C'];

const QUICK_NICKNAMES = [
  'Ph',
  'Ts',
  'Boc',
  'OTf',
  'TMS',
  'TBS',
  'Me',
  'Et',
  'iPr',
  'tBu',
  'Ac',
  'Bz',
  'Bn',
  'Cbz',
  'Ms',
  'Tf',
  'OMe',
  'OAc',
  'COOH',
  'CO2Et',
  'NO2',
  'CN',
  'CF3',
];

function getBondToolParams(tool: ToolType): {
  order: BondOrder;
  stereo: BondStereo;
} {
  switch (tool) {
    case 'bond_double':
      return { order: 2, stereo: 'none' };
    case 'bond_triple':
      return { order: 3, stereo: 'none' };
    case 'bond_wedged':
      return { order: 1, stereo: 'wedged' };
    case 'bond_hashed':
      return { order: 1, stereo: 'hashed' };
    case 'bond_wavy':
      return { order: 1, stereo: 'wavy' };
    default:
      return { order: 1, stereo: 'none' };
  }
}

function getReactionArrowStyle(tool: ToolType): ReactionArrowStyle {
  switch (tool) {
    case 'arrow_equilibrium':
      return 'equilibrium';
    case 'arrow_resonance':
      return 'resonance';
    case 'arrow_retrosynthesis':
      return 'retrosynthesis';
    default:
      return 'straight';
  }
}

function getSymbolKindFromTool(tool: ToolType): ChemicalSymbolKind {
  switch (tool) {
    case 'sym_plus':
      return 'plus';
    case 'sym_minus':
      return 'minus';
    case 'sym_radical':
      return 'radical';
    default:
      return 'lone_pair';
  }
}

function renderFormattedSvgTokens(label: string): React.ReactNode {
  const tokens = tokenizeChemicalLabel(label);
  let currentShift = 0;
  return tokens.map((tok, idx) => {
    const targetShift =
      tok.kind === 'sub'
        ? ACS_1996.SUBSCRIPT_OFFSET_Y
        : tok.kind === 'sup'
        ? ACS_1996.SUPERSCRIPT_OFFSET_Y
        : 0;
    const dy = targetShift - currentShift;
    currentShift = targetShift;
    const fontSize =
      tok.kind === 'normal' ? ACS_1996.FONT_SIZE : ACS_1996.SUBSCRIPT_FONT_SIZE;
    return (
      <tspan key={idx} fontSize={fontSize} dy={dy !== 0 ? dy : undefined}>
        {tok.text}
      </tspan>
    );
  });
}

export const Canvas: React.FC<CanvasProps> = ({ onResizeCanvas }) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const editorInputRef = useRef<HTMLInputElement>(null);

  const graph = useChemStore((s) => s.graph);
  const activeTool = useChemStore((s) => s.activeTool);
  const selection = useChemStore((s) => s.selection);
  const viewport = useChemStore((s) => s.viewport);
  const showGrid = useChemStore((s) => s.showGrid);
  const showValenceWarnings = useChemStore((s) => s.showValenceWarnings);
  const showTerminalMethyls = useChemStore((s) => s.showTerminalMethyls);
  const showStereoLabels = useChemStore((s) => s.showStereoLabels);
  const activeNickname = useChemStore((s) => s.activeNickname);
  const mechanismArrowColor = useChemStore((s) => s.mechanismArrowColor);

  const setSelection = useChemStore((s) => s.setSelection);
  const setViewport = useChemStore((s) => s.setViewport);
  const panBy = useChemStore((s) => s.panBy);
  const zoomAtScreenPoint = useChemStore((s) => s.zoomAtScreenPoint);
  const commitBondDraw = useChemStore((s) => s.commitBondDraw);
  const interactExistingBond = useChemStore((s) => s.interactExistingBond);
  const commitAcyclicChain = useChemStore((s) => s.commitAcyclicChain);
  const commitRingPlacement = useChemStore((s) => s.commitRingPlacement);
  const commitReactionArrow = useChemStore((s) => s.commitReactionArrow);
  const updateReactionArrowEndpoints = useChemStore(
    (s) => s.updateReactionArrowEndpoints
  );
  const commitMechanismArrow = useChemStore((s) => s.commitMechanismArrow);
  const updateMechanismArrowPoints = useChemStore(
    (s) => s.updateMechanismArrowPoints
  );
  const flipMechanismBarbSide = useChemStore((s) => s.flipMechanismBarbSide);
  const commitChemicalSymbol = useChemStore((s) => s.commitChemicalSymbol);
  const commitBracket = useChemStore((s) => s.commitBracket);
  const updateBracketLabel = useChemStore((s) => s.updateBracketLabel);
  const alignSelection = useChemStore((s) => s.alignSelection);

  const eraseAtom = useChemStore((s) => s.eraseAtom);
  const eraseBond = useChemStore((s) => s.eraseBond);
  const eraseText = useChemStore((s) => s.eraseText);
  const eraseReactionArrow = useChemStore((s) => s.eraseReactionArrow);
  const eraseMechanismArrow = useChemStore((s) => s.eraseMechanismArrow);
  const eraseSymbol = useChemStore((s) => s.eraseSymbol);
  const eraseBracket = useChemStore((s) => s.eraseBracket);

  const moveSelection = useChemStore((s) => s.moveSelection);
  const setAtomElement = useChemStore((s) => s.setAtomElement);
  const upsertTextBox = useChemStore((s) => s.upsertTextBox);
  const applyAtomHoverHotkey = useChemStore((s) => s.applyAtomHoverHotkey);
  const applyBondHoverHotkey = useChemStore((s) => s.applyBondHoverHotkey);
  const expandLabels = useChemStore((s) => s.expandLabels);

  const [dragState, setDragState] = useState<DragState>({ kind: 'none' });
  const [spacePressed, setSpacePressed] = useState(false);
  const [hoveredAtomId, setHoveredAtomId] = useState<string | null>(null);
  const [hoveredBondId, setHoveredBondId] = useState<string | null>(null);
  const [hoveredTextId, setHoveredTextId] = useState<string | null>(null);
  const [hoveredRxnArrowId, setHoveredRxnArrowId] = useState<string | null>(
    null
  );
  const [hoveredMechArrowId, setHoveredMechArrowId] = useState<string | null>(
    null
  );
  const [hoveredSymbolId, setHoveredSymbolId] = useState<string | null>(null);
  const [hoveredBracketId, setHoveredBracketId] = useState<string | null>(null);
  const [hoverWorldPt, setHoverWorldPt] = useState<Point | null>(null);
  const [hoverScreenPt, setHoverScreenPt] = useState<Point | null>(null);
  const [inlineEditor, setInlineEditor] = useState<InlineEditorState | null>(
    null
  );

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const updateSize = () => {
      onResizeCanvas?.({ width: el.clientWidth, height: el.clientHeight });
    };
    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(el);
    return () => ro.disconnect();
  }, [onResizeCanvas]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const handleWheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = el.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;
      if (e.ctrlKey || e.metaKey) {
        const factor = e.deltaY < 0 ? 1.1 : 1 / 1.1;
        zoomAtScreenPoint(factor, sx, sy);
      } else {
        panBy(-e.deltaX, -e.deltaY);
      }
    };
    el.addEventListener('wheel', handleWheel, { passive: false });
    return () => el.removeEventListener('wheel', handleWheel);
  }, [panBy, zoomAtScreenPoint]);

  useEffect(() => {
    const onKeyDownCapture = (e: KeyboardEvent) => {
      if (inlineEditor) return;
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;

      if (e.code === 'Space') {
        e.preventDefault();
        setSpacePressed(true);
        return;
      }

      if (
        (e.ctrlKey || e.metaKey) &&
        e.shiftKey &&
        e.key.toLowerCase() === 'e' &&
        hoveredAtomId &&
        selection.atomIds.length === 0
      ) {
        e.preventDefault();
        expandLabels([hoveredAtomId]);
        return;
      }

      if (e.ctrlKey || e.metaKey || e.altKey || dragState.kind !== 'none') {
        return;
      }

      if (hoveredAtomId && graph.atoms[hoveredAtomId]) {
        const ha = graph.atoms[hoveredAtomId];

        if (e.key === 'Enter') {
          e.preventDefault();
          setInlineEditor({
            mode: 'atom',
            targetId: ha.id,
            worldPt: { x: ha.x, y: ha.y },
            value: ha.element !== 'C' || ha.explicitLabel ? ha.element : '',
          });
          return;
        }

        if (
          (e.key === 'Delete' || e.key === 'Backspace') &&
          selection.atomIds.length === 0 &&
          selection.bondIds.length === 0
        ) {
          e.preventDefault();
          eraseAtom(hoveredAtomId);
          setHoveredAtomId(null);
          return;
        }

        const handled = applyAtomHoverHotkey(hoveredAtomId, e.key, e.shiftKey);
        if (handled) {
          e.preventDefault();
          return;
        }
      }

      if (!hoveredAtomId && hoveredBondId && graph.bonds[hoveredBondId]) {
        if (
          (e.key === 'Delete' || e.key === 'Backspace') &&
          selection.atomIds.length === 0 &&
          selection.bondIds.length === 0
        ) {
          e.preventDefault();
          eraseBond(hoveredBondId);
          setHoveredBondId(null);
          return;
        }

        const pt = hoverWorldPt || { x: 0, y: 0 };
        const handled = applyBondHoverHotkey(hoveredBondId, e.key, pt);
        if (handled) {
          e.preventDefault();
          return;
        }
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        setSpacePressed(false);
      }
    };

    window.addEventListener('keydown', onKeyDownCapture, true);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDownCapture, true);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [
    applyAtomHoverHotkey,
    applyBondHoverHotkey,
    dragState.kind,
    eraseAtom,
    eraseBond,
    expandLabels,
    graph.atoms,
    graph.bonds,
    hoverWorldPt,
    hoveredAtomId,
    hoveredBondId,
    inlineEditor,
    selection.atomIds.length,
    selection.bondIds.length,
  ]);

  useEffect(() => {
    if (inlineEditor) {
      const id = window.setTimeout(() => {
        editorInputRef.current?.focus();
        editorInputRef.current?.select();
      }, 10);
      return () => window.clearTimeout(id);
    }
  }, [inlineEditor]);

  const commitInlineEditor = useCallback(
    (overrideVal?: string) => {
      if (!inlineEditor) return;
      const val = overrideVal !== undefined ? overrideVal : inlineEditor.value;
      if (inlineEditor.mode === 'atom' && inlineEditor.targetId) {
        setAtomElement(inlineEditor.targetId, val);
      } else if (inlineEditor.mode === 'bracket' && inlineEditor.targetId) {
        updateBracketLabel(inlineEditor.targetId, val);
      } else {
        upsertTextBox(
          inlineEditor.targetId,
          inlineEditor.worldPt.x,
          inlineEditor.worldPt.y,
          val
        );
      }
      setInlineEditor(null);
    },
    [inlineEditor, setAtomElement, updateBracketLabel, upsertTextBox]
  );

  const selectedAtomSet = useMemo(() => {
    const set = new Set<string>(selection.atomIds);
    for (const bid of selection.bondIds) {
      const b = graph.bonds[bid];
      if (b) {
        set.add(b.from);
        set.add(b.to);
      }
    }
    return set;
  }, [graph.bonds, selection.atomIds, selection.bondIds]);

  const selectedBondSet = useMemo(
    () => new Set<string>(selection.bondIds),
    [selection.bondIds]
  );
  const selectedTextSet = useMemo(
    () => new Set<string>(selection.textIds),
    [selection.textIds]
  );
  const selectedRxnSet = useMemo(
    () => new Set<string>(selection.reactionArrowIds),
    [selection.reactionArrowIds]
  );
  const selectedMechSet = useMemo(
    () => new Set<string>(selection.mechanismArrowIds),
    [selection.mechanismArrowIds]
  );
  const selectedSymSet = useMemo(
    () => new Set<string>(selection.symbolIds),
    [selection.symbolIds]
  );
  const selectedBracketSet = useMemo(
    () => new Set<string>(selection.bracketIds),
    [selection.bracketIds]
  );

  const displayGraph: MolecularGraph = useMemo(() => {
    if (dragState.kind === 'rxn_arrow_handle') {
      const rxn = { ...graph.reactionArrows };
      if (rxn[dragState.arrowId]) {
        rxn[dragState.arrowId] = {
          ...rxn[dragState.arrowId],
          start: dragState.currentStart,
          end: dragState.currentEnd,
        };
      }
      return { ...graph, reactionArrows: rxn };
    }

    if (dragState.kind === 'mech_arrow_handle') {
      const mech = { ...graph.mechanismArrows };
      if (mech[dragState.arrowId]) {
        mech[dragState.arrowId] = {
          ...mech[dragState.arrowId],
          tail: dragState.currentTail,
          head: dragState.currentHead,
          control: dragState.currentControl,
        };
      }
      return { ...graph, mechanismArrows: mech };
    }

    if (dragState.kind !== 'move_selection') return graph;
    const dx = dragState.deltaWorld.x;
    const dy = dragState.deltaWorld.y;
    if (dx === 0 && dy === 0) return graph;

    const atoms: Record<string, Atom> = { ...graph.atoms };
    for (const aid of selectedAtomSet) {
      if (atoms[aid]) {
        atoms[aid] = {
          ...atoms[aid],
          x: atoms[aid].x + dx,
          y: atoms[aid].y + dy,
        };
      }
    }
    const texts = { ...graph.texts };
    for (const tid of selectedTextSet) {
      if (texts[tid]) {
        texts[tid] = {
          ...texts[tid],
          x: texts[tid].x + dx,
          y: texts[tid].y + dy,
        };
      }
    }
    const reactionArrows: Record<string, ReactionArrow> = {
      ...graph.reactionArrows,
    };
    for (const rid of selectedRxnSet) {
      if (reactionArrows[rid]) {
        const r = reactionArrows[rid];
        reactionArrows[rid] = {
          ...r,
          start: { x: r.start.x + dx, y: r.start.y + dy },
          end: { x: r.end.x + dx, y: r.end.y + dy },
        };
      }
    }
    const mechanismArrows: Record<string, MechanismArrow> = {
      ...graph.mechanismArrows,
    };
    for (const mid of selectedMechSet) {
      if (mechanismArrows[mid]) {
        const m = mechanismArrows[mid];
        mechanismArrows[mid] = {
          ...m,
          tail: { x: m.tail.x + dx, y: m.tail.y + dy },
          head: { x: m.head.x + dx, y: m.head.y + dy },
          control: { x: m.control.x + dx, y: m.control.y + dy },
        };
      }
    }
    const symbols: Record<string, ChemicalSymbol> = { ...graph.symbols };
    for (const sid of selectedSymSet) {
      if (symbols[sid] && !symbols[sid].anchorAtomId) {
        symbols[sid] = {
          ...symbols[sid],
          x: symbols[sid].x + dx,
          y: symbols[sid].y + dy,
        };
      }
    }
    const brackets: Record<string, ChemicalBracket> = { ...graph.brackets };
    for (const bid of selectedBracketSet) {
      if (brackets[bid]) {
        const br = brackets[bid];
        brackets[bid] = {
          ...br,
          x1: br.x1 + dx,
          x2: br.x2 + dx,
          y1: br.y1 + dy,
          y2: br.y2 + dy,
        };
      }
    }

    return {
      atoms,
      bonds: graph.bonds,
      texts,
      reactionArrows,
      mechanismArrows,
      symbols,
      brackets,
    };
  }, [
    dragState,
    graph,
    selectedAtomSet,
    selectedBracketSet,
    selectedMechSet,
    selectedRxnSet,
    selectedSymSet,
    selectedTextSet,
  ]);

  const valenceErrors = useMemo(
    () => (showValenceWarnings ? validateGraphValence(displayGraph) : {}),
    [displayGraph, showValenceWarnings]
  );

  const stereoLabels = useMemo(
    () =>
      showStereoLabels
        ? perceiveStereochemistry(displayGraph)
        : { atoms: {}, bonds: {} },
    [displayGraph, showStereoLabels]
  );

  const ringGhostBonds = useMemo(() => {
    if (
      TOOL_METADATA[activeTool].category !== 'ring' ||
      dragState.kind !== 'none' ||
      !hoverWorldPt
    ) {
      return null;
    }
    const ringTool = activeTool as RingToolType;
    let previewGraph: MolecularGraph;
    if (hoveredAtomId && graph.atoms[hoveredAtomId]) {
      previewGraph = placeRingOnGraph(graph, ringTool, {
        kind: 'atom',
        atomId: hoveredAtomId,
      });
    } else if (hoveredBondId && graph.bonds[hoveredBondId]) {
      previewGraph = placeRingOnGraph(graph, ringTool, {
        kind: 'bond',
        bondId: hoveredBondId,
        clickPoint: hoverWorldPt,
      });
    } else {
      previewGraph = placeRingOnGraph(graph, ringTool, {
        kind: 'empty',
        point: hoverWorldPt,
      });
    }

    const newSegments: Array<{ a: Point; b: Point; order: BondOrder }> = [];
    for (const [bid, bond] of Object.entries(previewGraph.bonds)) {
      if (!graph.bonds[bid]) {
        const a1 = previewGraph.atoms[bond.from];
        const a2 = previewGraph.atoms[bond.to];
        if (a1 && a2) {
          newSegments.push({ a: a1, b: a2, order: bond.order });
        }
      }
    }
    return newSegments;
  }, [
    activeTool,
    dragState.kind,
    graph,
    hoverWorldPt,
    hoveredAtomId,
    hoveredBondId,
  ]);

  const getLocalCoordinates = (
    e: React.PointerEvent<SVGSVGElement> | React.MouseEvent<SVGSVGElement>
  ): { screenPt: Point; worldPt: Point } => {
    const rect = svgRef.current?.getBoundingClientRect();
    const screenPt = {
      x: e.clientX - (rect?.left ?? 0),
      y: e.clientY - (rect?.top ?? 0),
    };
    const worldPt = screenToWorld(screenPt, viewport);
    return { screenPt, worldPt };
  };

  /**
   * Kiểm tra xem người dùng có đang bấm trực tiếp lên điểm neo Bézier (tail / apex / head)
   * hoặc điểm mút mũi tên phản ứng để ưu tiên kéo chỉnh độ cong mượt 60fps hay không.
   */
  const findHitControlHandle = (
    worldPt: Point
  ):
    | {
        kind: 'mech';
        arrow: MechanismArrow;
        which: 'tail' | 'apex' | 'head';
      }
    | {
        kind: 'rxn';
        arrow: ReactionArrow;
        which: 'start' | 'end';
      }
    | null => {
    const r = INTERACTION.HANDLE_HIT_RADIUS / viewport.zoom;
    const canEditHandles =
      activeTool === 'marquee' ||
      TOOL_METADATA[activeTool].category === 'mechanism_arrow' ||
      TOOL_METADATA[activeTool].category === 'reaction_arrow';

    if (!canEditHandles) return null;

    for (const mid of selection.mechanismArrowIds) {
      const m = graph.mechanismArrows[mid];
      if (!m) continue;
      const apex = computeMechanismApex(m);
      if (distance(worldPt, apex) <= r * 1.25) {
        return { kind: 'mech', arrow: m, which: 'apex' };
      }
      if (distance(worldPt, m.head) <= r) {
        return { kind: 'mech', arrow: m, which: 'head' };
      }
      if (distance(worldPt, m.tail) <= r) {
        return { kind: 'mech', arrow: m, which: 'tail' };
      }
    }

    for (const rid of selection.reactionArrowIds) {
      const arr = graph.reactionArrows[rid];
      if (!arr) continue;
      if (distance(worldPt, arr.end) <= r) {
        return { kind: 'rxn', arrow: arr, which: 'end' };
      }
      if (distance(worldPt, arr.start) <= r) {
        return { kind: 'rxn', arrow: arr, which: 'start' };
      }
    }

    return null;
  };

  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (inlineEditor) {
      commitInlineEditor();
      return;
    }

    const { screenPt, worldPt } = getLocalCoordinates(e);

    if (e.button === 1 || (e.button === 0 && spacePressed)) {
      e.preventDefault();
      svgRef.current?.setPointerCapture(e.pointerId);
      setDragState({
        kind: 'pan',
        startScreen: screenPt,
        initialPanX: viewport.panX,
        initialPanY: viewport.panY,
      });
      return;
    }

    if (e.button !== 0) return;
    svgRef.current?.setPointerCapture(e.pointerId);

    const handleHit = findHitControlHandle(worldPt);
    if (handleHit) {
      if (handleHit.kind === 'mech') {
        setDragState({
          kind: 'mech_arrow_handle',
          arrowId: handleHit.arrow.id,
          which: handleHit.which,
          currentTail: { ...handleHit.arrow.tail },
          currentHead: { ...handleHit.arrow.head },
          currentControl: { ...handleHit.arrow.control },
        });
      } else {
        setDragState({
          kind: 'rxn_arrow_handle',
          arrowId: handleHit.arrow.id,
          which: handleHit.which,
          currentStart: { ...handleHit.arrow.start },
          currentEnd: { ...handleHit.arrow.end },
        });
      }
      return;
    }

    const hitSymbol = findNearestSymbol(worldPt, graph);
    const hitAtom = !hitSymbol
      ? findNearestAtom(worldPt, graph.atoms, INTERACTION.MERGE_HIT_RADIUS)
      : null;
    const hitBond = !hitSymbol && !hitAtom ? findNearestBond(worldPt, graph) : null;
    const hitMechArrow =
      !hitSymbol && !hitAtom && !hitBond
        ? findNearestMechanismArrow(worldPt, graph.mechanismArrows)
        : null;
    const hitRxnArrow =
      !hitSymbol && !hitAtom && !hitBond && !hitMechArrow
        ? findNearestReactionArrow(worldPt, graph.reactionArrows)
        : null;
    const hitBracket =
      !hitSymbol && !hitAtom && !hitBond && !hitMechArrow && !hitRxnArrow
        ? findNearestBracket(worldPt, graph.brackets)
        : null;
    const hitText =
      !hitSymbol &&
      !hitAtom &&
      !hitBond &&
      !hitMechArrow &&
      !hitRxnArrow &&
      !hitBracket
        ? findNearestText(worldPt, graph.texts)
        : null;

    if (activeTool === 'marquee') {
      if (hitAtom) {
        if (!selectedAtomSet.has(hitAtom.id)) {
          setSelection(
            e.shiftKey
              ? { ...selection, atomIds: [...selection.atomIds, hitAtom.id] }
              : { ...EMPTY_SELECTION, atomIds: [hitAtom.id] }
          );
        }
        setDragState({
          kind: 'move_selection',
          startWorld: worldPt,
          deltaWorld: { x: 0, y: 0 },
        });
        return;
      }

      if (hitBond) {
        if (!selectedBondSet.has(hitBond.id)) {
          setSelection(
            e.shiftKey
              ? {
                  ...selection,
                  atomIds: Array.from(
                    new Set([...selection.atomIds, hitBond.from, hitBond.to])
                  ),
                  bondIds: [...selection.bondIds, hitBond.id],
                }
              : {
                  ...EMPTY_SELECTION,
                  atomIds: [hitBond.from, hitBond.to],
                  bondIds: [hitBond.id],
                }
          );
        }
        setDragState({
          kind: 'move_selection',
          startWorld: worldPt,
          deltaWorld: { x: 0, y: 0 },
        });
        return;
      }

      if (hitMechArrow) {
        if (!selectedMechSet.has(hitMechArrow.id)) {
          setSelection(
            e.shiftKey
              ? {
                  ...selection,
                  mechanismArrowIds: [
                    ...selection.mechanismArrowIds,
                    hitMechArrow.id,
                  ],
                }
              : { ...EMPTY_SELECTION, mechanismArrowIds: [hitMechArrow.id] }
          );
        }
        setDragState({
          kind: 'move_selection',
          startWorld: worldPt,
          deltaWorld: { x: 0, y: 0 },
        });
        return;
      }

      if (hitRxnArrow) {
        if (!selectedRxnSet.has(hitRxnArrow.id)) {
          setSelection(
            e.shiftKey
              ? {
                  ...selection,
                  reactionArrowIds: [
                    ...selection.reactionArrowIds,
                    hitRxnArrow.id,
                  ],
                }
              : { ...EMPTY_SELECTION, reactionArrowIds: [hitRxnArrow.id] }
          );
        }
        setDragState({
          kind: 'move_selection',
          startWorld: worldPt,
          deltaWorld: { x: 0, y: 0 },
        });
        return;
      }

      if (hitBracket) {
        if (!selectedBracketSet.has(hitBracket.id)) {
          setSelection(
            e.shiftKey
              ? {
                  ...selection,
                  bracketIds: [...selection.bracketIds, hitBracket.id],
                }
              : { ...EMPTY_SELECTION, bracketIds: [hitBracket.id] }
          );
        }
        setDragState({
          kind: 'move_selection',
          startWorld: worldPt,
          deltaWorld: { x: 0, y: 0 },
        });
        return;
      }

      if (hitSymbol) {
        if (hitSymbol.anchorAtomId) {
          setSelection({
            ...EMPTY_SELECTION,
            symbolIds: [hitSymbol.id],
          });
          setDragState({
            kind: 'symbol_drag',
            kindSym: hitSymbol.kind,
            anchorAtomId: hitSymbol.anchorAtomId,
            worldPt,
            angleRad: hitSymbol.angleRad,
            hasMoved: true,
          });
          eraseSymbol(hitSymbol.id);
          return;
        }
        if (!selectedSymSet.has(hitSymbol.id)) {
          setSelection(
            e.shiftKey
              ? { ...selection, symbolIds: [...selection.symbolIds, hitSymbol.id] }
              : { ...EMPTY_SELECTION, symbolIds: [hitSymbol.id] }
          );
        }
        setDragState({
          kind: 'move_selection',
          startWorld: worldPt,
          deltaWorld: { x: 0, y: 0 },
        });
        return;
      }

      if (hitText) {
        if (!selectedTextSet.has(hitText.id)) {
          setSelection(
            e.shiftKey
              ? { ...selection, textIds: [...selection.textIds, hitText.id] }
              : { ...EMPTY_SELECTION, textIds: [hitText.id] }
          );
        }
        setDragState({
          kind: 'move_selection',
          startWorld: worldPt,
          deltaWorld: { x: 0, y: 0 },
        });
        return;
      }

      if (!e.shiftKey) {
        setSelection(EMPTY_SELECTION);
      }
      setDragState({
        kind: 'marquee_box',
        startWorld: worldPt,
        currentWorld: worldPt,
      });
      return;
    }

    if (activeTool === 'eraser') {
      if (hitSymbol) eraseSymbol(hitSymbol.id);
      else if (hitAtom) eraseAtom(hitAtom.id);
      else if (hitBond) eraseBond(hitBond.id);
      else if (hitMechArrow) eraseMechanismArrow(hitMechArrow.id);
      else if (hitRxnArrow) eraseReactionArrow(hitRxnArrow.id);
      else if (hitBracket) eraseBracket(hitBracket.id);
      else if (hitText) eraseText(hitText.id);
      return;
    }

    if (activeTool === 'text') {
      const atomTarget = findNearestAtom(
        worldPt,
        graph.atoms,
        INTERACTION.MERGE_HIT_RADIUS
      );
      if (atomTarget) {
        if (activeNickname && !e.shiftKey) {
          setAtomElement(atomTarget.id, activeNickname);
          return;
        }
        setInlineEditor({
          mode: 'atom',
          targetId: atomTarget.id,
          worldPt: { x: atomTarget.x, y: atomTarget.y },
          value:
            atomTarget.element !== 'C' || atomTarget.explicitLabel
              ? atomTarget.element
              : '',
        });
      } else if (hitBracket) {
        setInlineEditor({
          mode: 'bracket',
          targetId: hitBracket.id,
          worldPt: {
            x: Math.max(hitBracket.x1, hitBracket.x2),
            y: Math.max(hitBracket.y1, hitBracket.y2),
          },
          value: hitBracket.label,
        });
      } else if (hitText) {
        setInlineEditor({
          mode: 'text',
          targetId: hitText.id,
          worldPt: { x: hitText.x, y: hitText.y },
          value: hitText.text,
        });
      } else {
        setInlineEditor({
          mode: 'text',
          targetId: null,
          worldPt,
          value: activeNickname || '',
        });
      }
      return;
    }

    const toolCategory = TOOL_METADATA[activeTool].category;

    if (toolCategory === 'reaction_arrow') {
      const style = getReactionArrowStyle(activeTool);
      setDragState({
        kind: 'rxn_arrow_draw',
        startWorld: worldPt,
        endWorld: {
          x: worldPt.x + ACS_1996.DEFAULT_REACTION_ARROW_LENGTH,
          y: worldPt.y,
        },
        style,
        hasMoved: false,
      });
      return;
    }

    if (toolCategory === 'mechanism_arrow') {
      const existingMech = findNearestMechanismArrow(
        worldPt,
        graph.mechanismArrows
      );
      if (existingMech) {
        setSelection({
          ...EMPTY_SELECTION,
          mechanismArrowIds: [existingMech.id],
        });
        if (activeTool === 'mech_1e' && existingMech.electronCount === 1) {
          flipMechanismBarbSide(existingMech.id);
        }
        return;
      }

      const snappedTail = snapMechanismEndpoint(worldPt, graph, true);
      const defaultHead = { x: snappedTail.x + 65, y: snappedTail.y };
      setDragState({
        kind: 'mech_arrow_draw',
        tailWorld: snappedTail,
        headWorld: defaultHead,
        controlWorld: computeDefaultMechanismControl(snappedTail, defaultHead),
        electronCount: activeTool === 'mech_1e' ? 1 : 2,
        hasMoved: false,
      });
      return;
    }

    if (toolCategory === 'symbol') {
      const kindSym = getSymbolKindFromTool(activeTool);
      const nearAtom = findNearestAtom(worldPt, graph.atoms, 16);
      const defaultAngle = nearAtom
        ? computeBestSymbolAngleForAtom(nearAtom.id, graph)
        : -Math.PI / 2;
      setDragState({
        kind: 'symbol_drag',
        kindSym,
        anchorAtomId: nearAtom ? nearAtom.id : null,
        worldPt,
        angleRad: defaultAngle,
        hasMoved: false,
      });
      return;
    }

    if (toolCategory === 'bracket') {
      const style: BracketStyle =
        activeTool === 'bracket_polymer' ? 'polymer' : 'square';
      setDragState({
        kind: 'bracket_draw',
        startWorld: worldPt,
        currentWorld: { x: worldPt.x + 76, y: worldPt.y + 52 },
        style,
        hasMoved: false,
      });
      return;
    }

    if (toolCategory === 'ring') {
      const ringTool = activeTool as RingToolType;
      const atomTarget = findNearestAtom(
        worldPt,
        graph.atoms,
        INTERACTION.MERGE_HIT_RADIUS
      );
      const bondTarget = !atomTarget ? findNearestBond(worldPt, graph) : null;
      if (atomTarget) {
        commitRingPlacement(ringTool, { kind: 'atom', atomId: atomTarget.id });
      } else if (bondTarget) {
        commitRingPlacement(ringTool, {
          kind: 'bond',
          bondId: bondTarget.id,
          clickPoint: worldPt,
        });
      } else {
        commitRingPlacement(ringTool, { kind: 'empty', point: worldPt });
      }
      return;
    }

    if (activeTool === 'acyclic_chain') {
      const atomTarget = findNearestAtom(
        worldPt,
        graph.atoms,
        INTERACTION.MERGE_HIT_RADIUS
      );
      const origin = atomTarget
        ? { x: atomTarget.x, y: atomTarget.y }
        : worldPt;
      const startAtomId = atomTarget ? atomTarget.id : null;
      const initial = computeAcyclicChain(
        origin,
        { x: origin.x + ACS_1996.BOND_LENGTH, y: origin.y },
        startAtomId,
        graph
      );
      setDragState({
        kind: 'chain_drag',
        originWorld: origin,
        startAtomId,
        points: initial.points,
        carbonCount: initial.carbonCount,
        cursorScreen: screenPt,
      });
      return;
    }

    if (toolCategory === 'bond') {
      const atomTarget = findNearestAtom(
        worldPt,
        graph.atoms,
        INTERACTION.MERGE_HIT_RADIUS
      );
      const bondTarget = !atomTarget ? findNearestBond(worldPt, graph) : null;
      if (!atomTarget && bondTarget) {
        interactExistingBond(bondTarget.id, activeTool);
        return;
      }
      const origin = atomTarget
        ? { x: atomTarget.x, y: atomTarget.y }
        : worldPt;
      const startAtomId = atomTarget ? atomTarget.id : null;
      const { order, stereo } = getBondToolParams(activeTool);
      const defaultEnd = startAtomId
        ? computeDefaultSproutPoint(
            startAtomId,
            graph,
            ACS_1996.BOND_LENGTH,
            order
          )
        : {
            x: origin.x + Math.cos(-Math.PI / 6) * ACS_1996.BOND_LENGTH,
            y: origin.y + Math.sin(-Math.PI / 6) * ACS_1996.BOND_LENGTH,
          };

      setDragState({
        kind: 'bond_drag',
        originWorld: origin,
        currentEndWorld: defaultEnd,
        startAtomId,
        snapTargetAtomId: null,
        hasMoved: false,
        order,
        stereo,
      });
    }
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const { screenPt, worldPt } = getLocalCoordinates(e);
    setHoverWorldPt(worldPt);
    setHoverScreenPt(screenPt);

    if (dragState.kind === 'none') {
      const hitAtom = findNearestAtom(
        worldPt,
        graph.atoms,
        INTERACTION.MERGE_HIT_RADIUS
      );
      const hitBond = !hitAtom ? findNearestBond(worldPt, graph) : null;
      const hitSym = !hitAtom && !hitBond ? findNearestSymbol(worldPt, graph) : null;
      const hitMech =
        !hitAtom && !hitBond && !hitSym
          ? findNearestMechanismArrow(worldPt, graph.mechanismArrows)
          : null;
      const hitRxn =
        !hitAtom && !hitBond && !hitSym && !hitMech
          ? findNearestReactionArrow(worldPt, graph.reactionArrows)
          : null;
      const hitBrk =
        !hitAtom && !hitBond && !hitSym && !hitMech && !hitRxn
          ? findNearestBracket(worldPt, graph.brackets)
          : null;
      const hitText =
        !hitAtom && !hitBond && !hitSym && !hitMech && !hitRxn && !hitBrk
          ? findNearestText(worldPt, graph.texts)
          : null;

      setHoveredAtomId(hitAtom ? hitAtom.id : null);
      setHoveredBondId(hitBond ? hitBond.id : null);
      setHoveredSymbolId(hitSym ? hitSym.id : null);
      setHoveredMechArrowId(hitMech ? hitMech.id : null);
      setHoveredRxnArrowId(hitRxn ? hitRxn.id : null);
      setHoveredBracketId(hitBrk ? hitBrk.id : null);
      setHoveredTextId(hitText ? hitText.id : null);
      return;
    }

    if (dragState.kind === 'pan') {
      const dx = screenPt.x - dragState.startScreen.x;
      const dy = screenPt.y - dragState.startScreen.y;
      setViewport(
        dragState.initialPanX + dx,
        dragState.initialPanY + dy,
        viewport.zoom
      );
      return;
    }

    if (dragState.kind === 'move_selection') {
      setDragState({
        ...dragState,
        deltaWorld: {
          x: worldPt.x - dragState.startWorld.x,
          y: worldPt.y - dragState.startWorld.y,
        },
      });
      return;
    }

    if (dragState.kind === 'marquee_box') {
      setDragState({
        ...dragState,
        currentWorld: worldPt,
      });

      const minX = Math.min(dragState.startWorld.x, worldPt.x);
      const maxX = Math.max(dragState.startWorld.x, worldPt.x);
      const minY = Math.min(dragState.startWorld.y, worldPt.y);
      const maxY = Math.max(dragState.startWorld.y, worldPt.y);

      const inBox = (p: Point) =>
        p.x >= minX && p.x <= maxX && p.y >= minY && p.y <= maxY;

      const atomIds = Object.values(graph.atoms)
        .filter(inBox)
        .map((a) => a.id);
      const atomSet = new Set(atomIds);
      const bondIds = Object.values(graph.bonds)
        .filter((b) => atomSet.has(b.from) && atomSet.has(b.to))
        .map((b) => b.id);
      const textIds = Object.values(graph.texts)
        .filter(inBox)
        .map((t) => t.id);
      const reactionArrowIds = Object.values(graph.reactionArrows)
        .filter((r) => inBox(r.start) || inBox(r.end))
        .map((r) => r.id);
      const mechanismArrowIds = Object.values(graph.mechanismArrows)
        .filter((m) => inBox(m.tail) || inBox(m.head) || inBox(computeMechanismApex(m)))
        .map((m) => m.id);
      const symbolIds = Object.values(graph.symbols)
        .filter((s) => !s.anchorAtomId && inBox(s))
        .map((s) => s.id);
      const bracketIds = Object.values(graph.brackets)
        .filter(
          (br) =>
            inBox({ x: br.x1, y: br.y1 }) && inBox({ x: br.x2, y: br.y2 })
        )
        .map((br) => br.id);

      setSelection({
        atomIds,
        bondIds,
        textIds,
        reactionArrowIds,
        mechanismArrowIds,
        symbolIds,
        bracketIds,
      });
      return;
    }

    if (dragState.kind === 'bond_drag') {
      const movedDist = distance(worldPt, dragState.originWorld);
      if (!dragState.hasMoved && movedDist < 6) return;

      const mergeTarget = findNearestAtom(
        worldPt,
        graph.atoms,
        INTERACTION.MERGE_HIT_RADIUS,
        dragState.startAtomId || undefined
      );
      if (mergeTarget) {
        setDragState({
          ...dragState,
          hasMoved: true,
          currentEndWorld: { x: mergeTarget.x, y: mergeTarget.y },
          snapTargetAtomId: mergeTarget.id,
        });
      } else {
        const snapped = snapToAngle30(
          dragState.originWorld,
          worldPt,
          ACS_1996.BOND_LENGTH
        );
        setDragState({
          ...dragState,
          hasMoved: true,
          currentEndWorld: snapped.point,
          snapTargetAtomId: null,
        });
      }
      return;
    }

    if (dragState.kind === 'chain_drag') {
      const chain = computeAcyclicChain(
        dragState.originWorld,
        worldPt,
        dragState.startAtomId,
        graph
      );
      setDragState({
        ...dragState,
        points: chain.points,
        carbonCount: chain.carbonCount,
        cursorScreen: screenPt,
      });
      return;
    }

    if (dragState.kind === 'rxn_arrow_draw') {
      if (!dragState.hasMoved && distance(worldPt, dragState.startWorld) < 6) {
        return;
      }
      setDragState({
        ...dragState,
        hasMoved: true,
        endWorld: snapArrowEndpoint(dragState.startWorld, worldPt, e.shiftKey),
      });
      return;
    }

    if (dragState.kind === 'rxn_arrow_handle') {
      if (dragState.which === 'start') {
        setDragState({
          ...dragState,
          currentStart: snapArrowEndpoint(
            dragState.currentEnd,
            worldPt,
            e.shiftKey
          ),
        });
      } else {
        setDragState({
          ...dragState,
          currentEnd: snapArrowEndpoint(
            dragState.currentStart,
            worldPt,
            e.shiftKey
          ),
        });
      }
      return;
    }

    if (dragState.kind === 'mech_arrow_draw') {
      if (!dragState.hasMoved && distance(worldPt, dragState.tailWorld) < 6) {
        return;
      }
      const snappedHead = snapMechanismEndpoint(worldPt, graph, false);
      setDragState({
        ...dragState,
        hasMoved: true,
        headWorld: snappedHead,
        controlWorld: computeDefaultMechanismControl(
          dragState.tailWorld,
          snappedHead
        ),
      });
      return;
    }

    if (dragState.kind === 'mech_arrow_handle') {
      if (dragState.which === 'apex') {
        const nextCtrl = computeControlFromApex(
          dragState.currentTail,
          dragState.currentHead,
          worldPt
        );
        setDragState({
          ...dragState,
          currentControl: nextCtrl,
        });
      } else if (dragState.which === 'tail') {
        const oldApex = computeMechanismApex({
          tail: dragState.currentTail,
          head: dragState.currentHead,
          control: dragState.currentControl,
        });
        const nextTail = snapMechanismEndpoint(worldPt, graph, true);
        setDragState({
          ...dragState,
          currentTail: nextTail,
          currentControl: computeControlFromApex(
            nextTail,
            dragState.currentHead,
            oldApex
          ),
        });
      } else {
        const oldApex = computeMechanismApex({
          tail: dragState.currentTail,
          head: dragState.currentHead,
          control: dragState.currentControl,
        });
        const nextHead = snapMechanismEndpoint(worldPt, graph, false);
        setDragState({
          ...dragState,
          currentHead: nextHead,
          currentControl: computeControlFromApex(
            dragState.currentTail,
            nextHead,
            oldApex
          ),
        });
      }
      return;
    }

    if (dragState.kind === 'symbol_drag') {
      if (dragState.anchorAtomId && graph.atoms[dragState.anchorAtomId]) {
        const a = graph.atoms[dragState.anchorAtomId];
        if (distance(worldPt, a) > 5) {
          setDragState({
            ...dragState,
            hasMoved: true,
            angleRad: Math.atan2(worldPt.y - a.y, worldPt.x - a.x),
          });
        }
      } else if (distance(worldPt, dragState.worldPt) > 5) {
        setDragState({
          ...dragState,
          hasMoved: true,
          angleRad: Math.atan2(
            worldPt.y - dragState.worldPt.y,
            worldPt.x - dragState.worldPt.x
          ),
        });
      }
      return;
    }

    if (dragState.kind === 'bracket_draw') {
      if (!dragState.hasMoved && distance(worldPt, dragState.startWorld) < 6) {
        return;
      }
      setDragState({
        ...dragState,
        hasMoved: true,
        currentWorld: worldPt,
      });
    }
  };

  const handlePointerUp = (e: React.PointerEvent<SVGSVGElement>) => {
    if (svgRef.current?.hasPointerCapture(e.pointerId)) {
      svgRef.current.releasePointerCapture(e.pointerId);
    }

    if (dragState.kind === 'move_selection') {
      moveSelection(dragState.deltaWorld.x, dragState.deltaWorld.y);
    } else if (dragState.kind === 'bond_drag') {
      commitBondDraw(
        dragState.originWorld,
        dragState.currentEndWorld,
        dragState.startAtomId,
        dragState.order,
        dragState.stereo
      );
    } else if (dragState.kind === 'chain_drag') {
      commitAcyclicChain(dragState.points, dragState.startAtomId);
    } else if (dragState.kind === 'rxn_arrow_draw') {
      commitReactionArrow(
        dragState.startWorld,
        dragState.endWorld,
        dragState.style
      );
    } else if (dragState.kind === 'rxn_arrow_handle') {
      updateReactionArrowEndpoints(
        dragState.arrowId,
        dragState.currentStart,
        dragState.currentEnd
      );
    } else if (dragState.kind === 'mech_arrow_draw') {
      if (distance(dragState.tailWorld, dragState.headWorld) >= 10) {
        commitMechanismArrow(
          dragState.tailWorld,
          dragState.headWorld,
          dragState.controlWorld,
          dragState.electronCount
        );
      }
    } else if (dragState.kind === 'mech_arrow_handle') {
      updateMechanismArrowPoints(
        dragState.arrowId,
        dragState.currentTail,
        dragState.currentHead,
        dragState.currentControl
      );
    } else if (dragState.kind === 'symbol_drag') {
      commitChemicalSymbol(
        dragState.kindSym,
        dragState.worldPt,
        dragState.anchorAtomId,
        dragState.hasMoved ? dragState.angleRad : undefined
      );
    } else if (dragState.kind === 'bracket_draw') {
      if (dragState.hasMoved) {
        commitBracket(
          dragState.startWorld.x,
          dragState.startWorld.y,
          dragState.currentWorld.x,
          dragState.currentWorld.y,
          dragState.style
        );
      } else {
        commitBracket(
          dragState.startWorld.x - 42,
          dragState.startWorld.y - 28,
          dragState.startWorld.x + 42,
          dragState.startWorld.y + 28,
          dragState.style
        );
      }
    }

    setDragState({ kind: 'none' });
  };

  const handleDoubleClick = (e: React.MouseEvent<SVGSVGElement>) => {
    const { worldPt } = getLocalCoordinates(e);
    const hitAtom = findNearestAtom(
      worldPt,
      graph.atoms,
      INTERACTION.MERGE_HIT_RADIUS
    );
    if (hitAtom) {
      setInlineEditor({
        mode: 'atom',
        targetId: hitAtom.id,
        worldPt: { x: hitAtom.x, y: hitAtom.y },
        value:
          hitAtom.element !== 'C' || hitAtom.explicitLabel
            ? hitAtom.element
            : '',
      });
      return;
    }
    const hitBracket = findNearestBracket(worldPt, graph.brackets);
    if (hitBracket) {
      setInlineEditor({
        mode: 'bracket',
        targetId: hitBracket.id,
        worldPt: {
          x: Math.max(hitBracket.x1, hitBracket.x2),
          y: Math.max(hitBracket.y1, hitBracket.y2),
        },
        value: hitBracket.label,
      });
      return;
    }
    const hitText = findNearestText(worldPt, graph.texts);
    if (hitText) {
      setInlineEditor({
        mode: 'text',
        targetId: hitText.id,
        worldPt: { x: hitText.x, y: hitText.y },
        value: hitText.text,
      });
    }
  };

  const renderBondElement = (bond: Bond) => {
    const a1 = displayGraph.atoms[bond.from];
    const a2 = displayGraph.atoms[bond.to];
    if (!a1 || !a2) return null;

    const show1 = resolveAtomDisplayLabel(
      a1,
      displayGraph,
      showTerminalMethyls
    ).visible;
    const show2 = resolveAtomDisplayLabel(
      a2,
      displayGraph,
      showTerminalMethyls
    ).visible;
    const [p1, p2] = trimBondSegment(a1, a2, show1, show2);

    if (bond.stereo === 'wedged') {
      return (
        <polygon
          key={bond.id}
          points={buildWedgePolygonPoints(p1, p2)}
          fill={ACS_1996.STROKE_COLOR}
        />
      );
    }

    if (bond.stereo === 'hashed') {
      const bars = buildHashedWedgeLines(p1, p2);
      return (
        <g key={bond.id}>
          {bars.map(([b1, b2], idx) => (
            <line
              key={idx}
              x1={b1.x}
              y1={b1.y}
              x2={b2.x}
              y2={b2.y}
              stroke={ACS_1996.STROKE_COLOR}
              strokeWidth={ACS_1996.LINE_WIDTH}
              strokeLinecap="butt"
            />
          ))}
        </g>
      );
    }

    if (bond.stereo === 'wavy') {
      return (
        <path
          key={bond.id}
          d={buildWavyBondPath(p1, p2)}
          fill="none"
          stroke={ACS_1996.STROKE_COLOR}
          strokeWidth={ACS_1996.LINE_WIDTH}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      );
    }

    if (bond.order === 2) {
      const segs = computeDoubleBondSegments(
        bond,
        displayGraph,
        showTerminalMethyls
      );
      return (
        <g key={bond.id}>
          <line
            x1={segs.line1[0].x}
            y1={segs.line1[0].y}
            x2={segs.line1[1].x}
            y2={segs.line1[1].y}
            stroke={ACS_1996.STROKE_COLOR}
            strokeWidth={ACS_1996.LINE_WIDTH}
            strokeLinecap="round"
          />
          <line
            x1={segs.line2[0].x}
            y1={segs.line2[0].y}
            x2={segs.line2[1].x}
            y2={segs.line2[1].y}
            stroke={ACS_1996.STROKE_COLOR}
            strokeWidth={ACS_1996.LINE_WIDTH}
            strokeLinecap="round"
          />
        </g>
      );
    }

    if (bond.order === 3) {
      const dx = p2.x - p1.x;
      const dy = p2.y - p1.y;
      const len = Math.hypot(dx, dy) || 1;
      const nx = (-dy / len) * ACS_1996.BOND_SPACING;
      const ny = (dx / len) * ACS_1996.BOND_SPACING;
      return (
        <g key={bond.id}>
          <line
            x1={p1.x}
            y1={p1.y}
            x2={p2.x}
            y2={p2.y}
            stroke={ACS_1996.STROKE_COLOR}
            strokeWidth={ACS_1996.LINE_WIDTH}
            strokeLinecap="round"
          />
          <line
            x1={p1.x + nx}
            y1={p1.y + ny}
            x2={p2.x + nx}
            y2={p2.y + ny}
            stroke={ACS_1996.STROKE_COLOR}
            strokeWidth={ACS_1996.LINE_WIDTH}
            strokeLinecap="round"
          />
          <line
            x1={p1.x - nx}
            y1={p1.y - ny}
            x2={p2.x - nx}
            y2={p2.y - ny}
            stroke={ACS_1996.STROKE_COLOR}
            strokeWidth={ACS_1996.LINE_WIDTH}
            strokeLinecap="round"
          />
        </g>
      );
    }

    return (
      <line
        key={bond.id}
        x1={p1.x}
        y1={p1.y}
        x2={p2.x}
        y2={p2.y}
        stroke={ACS_1996.STROKE_COLOR}
        strokeWidth={ACS_1996.LINE_WIDTH}
        strokeLinecap="round"
      />
    );
  };

  const renderReactionArrowSvg = (
    start: Point,
    end: Point,
    style: ReactionArrowStyle,
    color: string,
    key?: string
  ) => {
    if (style === 'straight') {
      const g = buildStraightArrowGeometry(start, end);
      return (
        <g key={key}>
          <line
            x1={start.x}
            y1={start.y}
            x2={g.shaftEnd.x}
            y2={g.shaftEnd.y}
            stroke={color}
            strokeWidth={ACS_1996.LINE_WIDTH}
            strokeLinecap="round"
          />
          <polygon points={g.headPoints} fill={color} />
        </g>
      );
    }
    if (style === 'resonance') {
      const g = buildResonanceArrowGeometry(start, end);
      return (
        <g key={key}>
          <line
            x1={g.shaftStart.x}
            y1={g.shaftStart.y}
            x2={g.shaftEnd.x}
            y2={g.shaftEnd.y}
            stroke={color}
            strokeWidth={ACS_1996.LINE_WIDTH}
            strokeLinecap="round"
          />
          <polygon points={g.startHeadPoints} fill={color} />
          <polygon points={g.endHeadPoints} fill={color} />
        </g>
      );
    }
    if (style === 'equilibrium') {
      const g = buildEquilibriumArrowGeometry(start, end);
      return (
        <g key={key}>
          <line
            x1={g.topLine[0].x}
            y1={g.topLine[0].y}
            x2={g.topLine[1].x}
            y2={g.topLine[1].y}
            stroke={color}
            strokeWidth={ACS_1996.LINE_WIDTH}
            strokeLinecap="round"
          />
          <polygon points={g.topHarpoonPoints} fill={color} />
          <line
            x1={g.bottomLine[0].x}
            y1={g.bottomLine[0].y}
            x2={g.bottomLine[1].x}
            y2={g.bottomLine[1].y}
            stroke={color}
            strokeWidth={ACS_1996.LINE_WIDTH}
            strokeLinecap="round"
          />
          <polygon points={g.bottomHarpoonPoints} fill={color} />
        </g>
      );
    }
    const g = buildRetrosynthesisArrowGeometry(start, end);
    return (
      <g key={key}>
        <line
          x1={g.line1[0].x}
          y1={g.line1[0].y}
          x2={g.line1[1].x}
          y2={g.line1[1].y}
          stroke={color}
          strokeWidth={ACS_1996.LINE_WIDTH}
          strokeLinecap="round"
        />
        <line
          x1={g.line2[0].x}
          y1={g.line2[0].y}
          x2={g.line2[1].x}
          y2={g.line2[1].y}
          stroke={color}
          strokeWidth={ACS_1996.LINE_WIDTH}
          strokeLinecap="round"
        />
        <path
          d={g.chevronPath}
          fill="none"
          stroke={color}
          strokeWidth={ACS_1996.LINE_WIDTH}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </g>
    );
  };

  const renderSymbolSvg = (
    pos: Point,
    kind: ChemicalSymbolKind,
    angleRad: number,
    color: string,
    key?: string
  ) => {
    if (kind === 'plus' || kind === 'minus') {
      return (
        <g key={key}>
          <circle
            cx={pos.x}
            cy={pos.y}
            r={ACS_1996.CHARGE_CIRCLE_RADIUS}
            fill={ACS_1996.BG_COLOR}
            stroke={color}
            strokeWidth={1.25}
          />
          <line
            x1={pos.x - 3.3}
            y1={pos.y}
            x2={pos.x + 3.3}
            y2={pos.y}
            stroke={color}
            strokeWidth={1.35}
            strokeLinecap="round"
          />
          {kind === 'plus' && (
            <line
              x1={pos.x}
              y1={pos.y - 3.3}
              x2={pos.x}
              y2={pos.y + 3.3}
              stroke={color}
              strokeWidth={1.35}
              strokeLinecap="round"
            />
          )}
        </g>
      );
    }
    if (kind === 'radical') {
      return (
        <circle
          key={key}
          cx={pos.x}
          cy={pos.y}
          r={ACS_1996.RADICAL_DOT_RADIUS}
          fill={color}
        />
      );
    }
    const half = ACS_1996.LONE_PAIR_SPACING / 2;
    const px = -Math.sin(angleRad) * half;
    const py = Math.cos(angleRad) * half;
    return (
      <g key={key}>
        <circle
          cx={pos.x + px}
          cy={pos.y + py}
          r={ACS_1996.LONE_PAIR_DOT_RADIUS}
          fill={color}
        />
        <circle
          cx={pos.x - px}
          cy={pos.y - py}
          r={ACS_1996.LONE_PAIR_DOT_RADIUS}
          fill={color}
        />
      </g>
    );
  };

  const renderBondDragPreview = () => {
    if (dragState.kind !== 'bond_drag') return null;
    const p1 = dragState.originWorld;
    const p2 = dragState.currentEndWorld;
    const color = '#2563EB';

    if (dragState.stereo === 'wedged') {
      return (
        <polygon
          points={buildWedgePolygonPoints(p1, p2)}
          fill={color}
          fillOpacity={0.75}
        />
      );
    }
    if (dragState.stereo === 'hashed') {
      return (
        <g>
          {buildHashedWedgeLines(p1, p2).map(([b1, b2], i) => (
            <line
              key={i}
              x1={b1.x}
              y1={b1.y}
              x2={b2.x}
              y2={b2.y}
              stroke={color}
              strokeWidth={ACS_1996.LINE_WIDTH}
            />
          ))}
        </g>
      );
    }
    if (dragState.stereo === 'wavy') {
      return (
        <path
          d={buildWavyBondPath(p1, p2)}
          fill="none"
          stroke={color}
          strokeWidth={ACS_1996.LINE_WIDTH}
        />
      );
    }
    if (dragState.order === 2) {
      const dx = p2.x - p1.x;
      const dy = p2.y - p1.y;
      const len = Math.hypot(dx, dy) || 1;
      const nx = (-dy / len) * (ACS_1996.BOND_SPACING / 2);
      const ny = (dx / len) * (ACS_1996.BOND_SPACING / 2);
      return (
        <g>
          <line
            x1={p1.x + nx}
            y1={p1.y + ny}
            x2={p2.x + nx}
            y2={p2.y + ny}
            stroke={color}
            strokeWidth={ACS_1996.LINE_WIDTH}
          />
          <line
            x1={p1.x - nx}
            y1={p1.y - ny}
            x2={p2.x - nx}
            y2={p2.y - ny}
            stroke={color}
            strokeWidth={ACS_1996.LINE_WIDTH}
          />
        </g>
      );
    }
    if (dragState.order === 3) {
      const dx = p2.x - p1.x;
      const dy = p2.y - p1.y;
      const len = Math.hypot(dx, dy) || 1;
      const nx = (-dy / len) * ACS_1996.BOND_SPACING;
      const ny = (dx / len) * ACS_1996.BOND_SPACING;
      return (
        <g>
          <line x1={p1.x} y1={p1.y} x2={p2.x} y2={p2.y} stroke={color} strokeWidth={ACS_1996.LINE_WIDTH} />
          <line x1={p1.x + nx} y1={p1.y + ny} x2={p2.x + nx} y2={p2.y + ny} stroke={color} strokeWidth={ACS_1996.LINE_WIDTH} />
          <line x1={p1.x - nx} y1={p1.y - ny} x2={p2.x - nx} y2={p2.y - ny} stroke={color} strokeWidth={ACS_1996.LINE_WIDTH} />
        </g>
      );
    }

    return (
      <line
        x1={p1.x}
        y1={p1.y}
        x2={p2.x}
        y2={p2.y}
        stroke={color}
        strokeWidth={ACS_1996.LINE_WIDTH}
        strokeDasharray={dragState.hasMoved ? undefined : '4 2'}
        strokeLinecap="round"
      />
    );
  };

  let cursorClass = 'cursor-crosshair';
  if (dragState.kind === 'pan') {
    cursorClass = 'cursor-grabbing';
  } else if (spacePressed) {
    cursorClass = 'cursor-grab';
  } else if (
    dragState.kind === 'mech_arrow_handle' ||
    dragState.kind === 'rxn_arrow_handle'
  ) {
    cursorClass = 'cursor-grabbing';
  } else if (activeTool === 'marquee') {
    cursorClass =
      dragState.kind === 'move_selection'
        ? 'cursor-move'
        : hoveredAtomId ||
          hoveredBondId ||
          hoveredTextId ||
          hoveredMechArrowId ||
          hoveredRxnArrowId ||
          hoveredBracketId ||
          hoveredSymbolId
        ? 'cursor-move'
        : 'cursor-default';
  } else if (activeTool === 'text') {
    cursorClass = activeNickname ? 'cursor-pointer' : 'cursor-text';
  } else if (activeTool === 'eraser') {
    cursorClass = 'cursor-pointer';
  }

  const editorScreenPt = inlineEditor
    ? worldToScreen(inlineEditor.worldPt, viewport)
    : null;

  const isEraser = activeTool === 'eraser';
  const hoverColorFill = isEraser
    ? 'rgba(239, 68, 68, 0.22)'
    : 'rgba(37, 99, 235, 0.16)';
  const hoverColorStroke = isEraser ? '#DC2626' : '#2563EB';

  const hoveredValenceError =
    hoveredAtomId && valenceErrors[hoveredAtomId]
      ? valenceErrors[hoveredAtomId]
      : null;

  const editingAtomIsNickname =
    inlineEditor?.mode === 'atom' &&
    inlineEditor.targetId &&
    graph.atoms[inlineEditor.targetId] &&
    Boolean(lookupNickname(graph.atoms[inlineEditor.targetId].element));

  const showFloatingAlignBar =
    activeTool === 'marquee' &&
    dragState.kind === 'none' &&
    selection.atomIds.length +
      selection.reactionArrowIds.length +
      selection.mechanismArrowIds.length +
      selection.textIds.length +
      selection.bracketIds.length >=
      2;

  return (
    <div
      ref={containerRef}
      className="relative flex-1 overflow-hidden bg-[#FFFFFF]"
    >
      {/* Floating Context Quick-Align Bar when multiple objects/fragments are selected */}
      {showFloatingAlignBar && (
        <div className="absolute left-1/2 top-2.5 -translate-x-1/2 flex items-center gap-1 rounded-lg border border-neutral-300 bg-white/95 px-2.5 py-1 text-[11px] shadow-md z-30">
          <span className="mr-1 font-bold text-neutral-600">Align:</span>
          <button
            type="button"
            onClick={() => alignSelection('center_y')}
            className="rounded bg-indigo-50 px-2 py-0.5 font-semibold text-indigo-900 hover:bg-indigo-100"
            title="Căn thẳng hàng ngang sơ đồ phản ứng (Ctrl+Shift+A)"
          >
            Giữa ngang (PƯ)
          </button>
          <button
            type="button"
            onClick={() => alignSelection('center_x')}
            className="rounded px-1.5 py-0.5 font-medium text-neutral-700 hover:bg-neutral-100"
          >
            Giữa dọc
          </button>
          <button
            type="button"
            onClick={() => alignSelection('left')}
            className="rounded px-1.5 py-0.5 font-medium text-neutral-700 hover:bg-neutral-100"
          >
            Trái
          </button>
          <button
            type="button"
            onClick={() => alignSelection('right')}
            className="rounded px-1.5 py-0.5 font-medium text-neutral-700 hover:bg-neutral-100"
          >
            Phải
          </button>
          <button
            type="button"
            onClick={() => alignSelection('top')}
            className="rounded px-1.5 py-0.5 font-medium text-neutral-700 hover:bg-neutral-100"
          >
            Trên
          </button>
          <button
            type="button"
            onClick={() => alignSelection('bottom')}
            className="rounded px-1.5 py-0.5 font-medium text-neutral-700 hover:bg-neutral-100"
          >
            Dưới
          </button>
          <div className="mx-0.5 h-3.5 w-px bg-neutral-300" />
          <button
            type="button"
            onClick={() => alignSelection('distribute_x')}
            className="rounded bg-emerald-50 px-2 py-0.5 font-semibold text-emerald-900 hover:bg-emerald-100"
            title="Phân bố đều khoảng cách ngang (Ctrl+Shift+D)"
          >
            Chia đều ngang
          </button>
        </div>
      )}

      <svg
        ref={svgRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerLeave={() => {
          if (dragState.kind === 'none') {
            setHoveredAtomId(null);
            setHoveredBondId(null);
            setHoveredTextId(null);
            setHoveredMechArrowId(null);
            setHoveredRxnArrowId(null);
            setHoveredSymbolId(null);
            setHoveredBracketId(null);
            setHoverWorldPt(null);
            setHoverScreenPt(null);
          }
        }}
        onDoubleClick={handleDoubleClick}
        className={`h-full w-full touch-none ${cursorClass}`}
        style={{ backgroundColor: ACS_1996.BG_COLOR }}
      >
        {showGrid && (
          <defs>
            <pattern
              id="acs-grid-pattern"
              width={ACS_1996.BOND_LENGTH * viewport.zoom}
              height={ACS_1996.BOND_LENGTH * viewport.zoom}
              patternUnits="userSpaceOnUse"
              x={viewport.panX}
              y={viewport.panY}
            >
              <circle
                cx={0}
                cy={0}
                r={Math.max(0.8, 1 * Math.min(1.4, viewport.zoom))}
                fill="#CBD5E1"
              />
            </pattern>
          </defs>
        )}

        {showGrid && (
          <rect
            x="0"
            y="0"
            width="100%"
            height="100%"
            fill="url(#acs-grid-pattern)"
            pointerEvents="none"
          />
        )}

        <g
          transform={`translate(${viewport.panX}, ${viewport.panY}) scale(${viewport.zoom})`}
        >
          {/* Layer 1: Selection, Valence Errors & Hover Halos */}
          <g id="selection-halos">
            {Array.from(selectedBondSet).map((bid) => {
              const b = displayGraph.bonds[bid];
              if (!b) return null;
              const a1 = displayGraph.atoms[b.from];
              const a2 = displayGraph.atoms[b.to];
              if (!a1 || !a2) return null;
              return (
                <line
                  key={`sel-b-${bid}`}
                  x1={a1.x}
                  y1={a1.y}
                  x2={a2.x}
                  y2={a2.y}
                  stroke="#BAE6FD"
                  strokeWidth={11}
                  strokeLinecap="round"
                />
              );
            })}

            {Array.from(selectedAtomSet).map((aid) => {
              const a = displayGraph.atoms[aid];
              if (!a) return null;
              return (
                <circle
                  key={`sel-a-${aid}`}
                  cx={a.x}
                  cy={a.y}
                  r={9}
                  fill="#BAE6FD"
                  stroke="#0284C7"
                  strokeWidth={1}
                />
              );
            })}

            {Array.from(selectedTextSet).map((tid) => {
              const tb = displayGraph.texts[tid];
              if (!tb) return null;
              const box = estimateTextBoxBounds(tb);
              return (
                <rect
                  key={`sel-t-${tid}`}
                  x={box.x}
                  y={box.y}
                  width={box.width}
                  height={box.height}
                  rx={3}
                  fill="#E0F2FE"
                  stroke="#0284C7"
                  strokeWidth={1}
                />
              );
            })}

            {Array.from(selectedRxnSet).map((rid) => {
              const arr = displayGraph.reactionArrows[rid];
              if (!arr) return null;
              return (
                <line
                  key={`sel-rxn-${rid}`}
                  x1={arr.start.x}
                  y1={arr.start.y}
                  x2={arr.end.x}
                  y2={arr.end.y}
                  stroke="#BAE6FD"
                  strokeWidth={11}
                  strokeLinecap="round"
                />
              );
            })}

            {Array.from(selectedMechSet).map((mid) => {
              const m = displayGraph.mechanismArrows[mid];
              if (!m) return null;
              const g = buildMechanismArrowGeometry(m);
              return (
                <path
                  key={`sel-mech-${mid}`}
                  d={g.curvePath}
                  fill="none"
                  stroke="#BAE6FD"
                  strokeWidth={9}
                  strokeLinecap="round"
                />
              );
            })}

            {Array.from(selectedSymSet).map((sid) => {
              const sym = displayGraph.symbols[sid];
              if (!sym) return null;
              const pos = computeSymbolWorldPosition(sym, displayGraph);
              return (
                <circle
                  key={`sel-sym-${sid}`}
                  cx={pos.x}
                  cy={pos.y}
                  r={9}
                  fill="#BAE6FD"
                  stroke="#0284C7"
                  strokeWidth={1}
                />
              );
            })}

            {Array.from(selectedBracketSet).map((bid) => {
              const br = displayGraph.brackets[bid];
              if (!br) return null;
              const g = buildBracketGeometry(br);
              return (
                <g key={`sel-brk-${bid}`}>
                  <path
                    d={g.leftPath}
                    fill="none"
                    stroke="#BAE6FD"
                    strokeWidth={8}
                    strokeLinecap="round"
                  />
                  <path
                    d={g.rightPath}
                    fill="none"
                    stroke="#BAE6FD"
                    strokeWidth={8}
                    strokeLinecap="round"
                  />
                </g>
              );
            })}

            {/* ChemDraw Red Chemical Valence Error Highlights */}
            {Object.keys(valenceErrors).map((aid) => {
              const a = displayGraph.atoms[aid];
              if (!a) return null;
              const info = resolveAtomDisplayLabel(
                a,
                displayGraph,
                showTerminalMethyls
              );
              if (!info.visible) {
                return (
                  <g key={`val-err-${aid}`}>
                    <rect
                      x={a.x - 10}
                      y={a.y - 10}
                      width={20}
                      height={20}
                      rx={4}
                      fill={ACS_1996.VALENCE_ERROR_FILL}
                      stroke={ACS_1996.VALENCE_ERROR_STROKE}
                      strokeWidth={1.3}
                    />
                    <circle
                      cx={a.x}
                      cy={a.y}
                      r={3.2}
                      fill={ACS_1996.VALENCE_ERROR_STROKE}
                    />
                  </g>
                );
              }

              const approxW = Math.max(18, info.display.length * 7.8 + 8);
              const rectX = info.alignRight ? a.x + 6 - approxW : a.x - 7;
              return (
                <rect
                  key={`val-err-${aid}`}
                  x={rectX}
                  y={a.y - 10.5}
                  width={approxW}
                  height={21}
                  rx={4}
                  fill={ACS_1996.VALENCE_ERROR_FILL}
                  stroke={ACS_1996.VALENCE_ERROR_STROKE}
                  strokeWidth={1.3}
                />
              );
            })}

            {hoveredBondId &&
              dragState.kind === 'none' &&
              displayGraph.bonds[hoveredBondId] &&
              (() => {
                const hb = displayGraph.bonds[hoveredBondId];
                const a1 = displayGraph.atoms[hb.from];
                const a2 = displayGraph.atoms[hb.to];
                if (!a1 || !a2) return null;
                return (
                  <line
                    x1={a1.x}
                    y1={a1.y}
                    x2={a2.x}
                    y2={a2.y}
                    stroke={hoverColorFill}
                    strokeWidth={10}
                    strokeLinecap="round"
                  />
                );
              })()}

            {hoveredAtomId &&
              dragState.kind === 'none' &&
              displayGraph.atoms[hoveredAtomId] &&
              (() => {
                const ha = displayGraph.atoms[hoveredAtomId];
                return (
                  <circle
                    cx={ha.x}
                    cy={ha.y}
                    r={8.5}
                    fill={hoverColorFill}
                    stroke={hoverColorStroke}
                    strokeWidth={1.1}
                  />
                );
              })()}

            {hoveredSymbolId &&
              dragState.kind === 'none' &&
              displayGraph.symbols[hoveredSymbolId] &&
              (() => {
                const hs = displayGraph.symbols[hoveredSymbolId];
                const pos = computeSymbolWorldPosition(hs, displayGraph);
                return (
                  <circle
                    cx={pos.x}
                    cy={pos.y}
                    r={8.5}
                    fill={hoverColorFill}
                    stroke={hoverColorStroke}
                    strokeWidth={1}
                  />
                );
              })()}

            {hoveredMechArrowId &&
              dragState.kind === 'none' &&
              displayGraph.mechanismArrows[hoveredMechArrowId] &&
              (() => {
                const hm = displayGraph.mechanismArrows[hoveredMechArrowId];
                const g = buildMechanismArrowGeometry(hm);
                return (
                  <path
                    d={g.curvePath}
                    fill="none"
                    stroke={hoverColorFill}
                    strokeWidth={9}
                    strokeLinecap="round"
                  />
                );
              })()}

            {hoveredRxnArrowId &&
              dragState.kind === 'none' &&
              displayGraph.reactionArrows[hoveredRxnArrowId] &&
              (() => {
                const hr = displayGraph.reactionArrows[hoveredRxnArrowId];
                return (
                  <line
                    x1={hr.start.x}
                    y1={hr.start.y}
                    x2={hr.end.x}
                    y2={hr.end.y}
                    stroke={hoverColorFill}
                    strokeWidth={10}
                    strokeLinecap="round"
                  />
                );
              })()}

            {hoveredBracketId &&
              dragState.kind === 'none' &&
              displayGraph.brackets[hoveredBracketId] &&
              (() => {
                const hbr = displayGraph.brackets[hoveredBracketId];
                const g = buildBracketGeometry(hbr);
                return (
                  <g>
                    <path
                      d={g.leftPath}
                      fill="none"
                      stroke={hoverColorFill}
                      strokeWidth={8}
                      strokeLinecap="round"
                    />
                    <path
                      d={g.rightPath}
                      fill="none"
                      stroke={hoverColorFill}
                      strokeWidth={8}
                      strokeLinecap="round"
                    />
                  </g>
                );
              })()}

            {hoveredTextId &&
              dragState.kind === 'none' &&
              displayGraph.texts[hoveredTextId] &&
              (() => {
                const ht = displayGraph.texts[hoveredTextId];
                const box = estimateTextBoxBounds(ht);
                return (
                  <rect
                    x={box.x}
                    y={box.y}
                    width={box.width}
                    height={box.height}
                    rx={3}
                    fill={hoverColorFill}
                    stroke={hoverColorStroke}
                    strokeWidth={1}
                  />
                );
              })()}
          </g>

          {/* Layer 2: Ring Ghost Preview */}
          {ringGhostBonds && ringGhostBonds.length > 0 && (
            <g id="ring-ghost-preview" pointerEvents="none">
              {ringGhostBonds.map((seg, idx) => (
                <line
                  key={idx}
                  x1={seg.a.x}
                  y1={seg.a.y}
                  x2={seg.b.x}
                  y2={seg.b.y}
                  stroke="#2563EB"
                  strokeOpacity={0.35}
                  strokeWidth={seg.order === 2 ? 2.4 : 1.4}
                  strokeDasharray="3.5 2.5"
                  strokeLinecap="round"
                />
              ))}
            </g>
          )}

          {/* Layer 3: ACS 1996 Bonds */}
          <g id="acs-bonds">
            {Object.values(displayGraph.bonds).map(renderBondElement)}
          </g>

          {/* Layer 4: ACS 1996 Atom Labels */}
          <g id="acs-atoms">
            {Object.values(displayGraph.atoms).map((atom) => {
              const { visible, display, alignRight } = resolveAtomDisplayLabel(
                atom,
                displayGraph,
                showTerminalMethyls
              );
              if (!visible) return null;
              const anchor = alignRight ? 'end' : 'start';
              const xOffset = alignRight ? 4.6 : -4.6;
              const hasError = Boolean(valenceErrors[atom.id]);

              return (
                <g key={atom.id}>
                  {!hasError && (
                    <circle
                      cx={atom.x}
                      cy={atom.y}
                      r={7.5}
                      fill={ACS_1996.BG_COLOR}
                    />
                  )}
                  <text
                    x={atom.x + xOffset}
                    y={atom.y + 4.5}
                    textAnchor={anchor}
                    fontFamily={ACS_1996.FONT_FAMILY}
                    fontSize={ACS_1996.FONT_SIZE}
                    fontWeight={hasError ? 700 : 400}
                    fill={
                      hasError
                        ? ACS_1996.VALENCE_ERROR_STROKE
                        : ACS_1996.STROKE_COLOR
                    }
                    style={{ userSelect: 'none' }}
                  >
                    {renderFormattedSvgTokens(display)}
                  </text>
                </g>
              );
            })}
          </g>

          {/* Layer 4.5: Phase 3 Chemical Symbols (Charges, Radicals, Lone Pairs) */}
          <g id="acs-symbols">
            {Object.values(displayGraph.symbols || {}).map((sym) => {
              const pos = computeSymbolWorldPosition(sym, displayGraph);
              return renderSymbolSvg(
                pos,
                sym.kind,
                sym.angleRad,
                ACS_1996.STROKE_COLOR,
                sym.id
              );
            })}
          </g>

          {/* Layer 4.7: Phase 3 Square & Polymer Brackets */}
          <g id="acs-brackets">
            {Object.values(displayGraph.brackets || {}).map((br) => {
              const g = buildBracketGeometry(br);
              const trimmed = br.label.trim();
              return (
                <g key={br.id}>
                  <path
                    d={g.leftPath}
                    fill="none"
                    stroke={ACS_1996.STROKE_COLOR}
                    strokeWidth={ACS_1996.LINE_WIDTH}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  <path
                    d={g.rightPath}
                    fill="none"
                    stroke={ACS_1996.STROKE_COLOR}
                    strokeWidth={ACS_1996.LINE_WIDTH}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  {trimmed && (
                    <text
                      x={g.labelPos.x}
                      y={g.labelPos.y}
                      fontFamily={ACS_1996.FONT_FAMILY}
                      fontSize={ACS_1996.SUBSCRIPT_FONT_SIZE + 1}
                      fontStyle={
                        br.style === 'polymer' && /^[a-zA-Z]$/.test(trimmed)
                          ? 'italic'
                          : 'normal'
                      }
                      fill={ACS_1996.STROKE_COLOR}
                      style={{ userSelect: 'none' }}
                    >
                      {trimmed}
                    </text>
                  )}
                </g>
              );
            })}
          </g>

          {/* Layer 4.8: Phase 3 Reaction Arrows & Curved Mechanism Arrows */}
          <g id="acs-arrows">
            {Object.values(displayGraph.reactionArrows || {}).map((arr) =>
              renderReactionArrowSvg(
                arr.start,
                arr.end,
                arr.style,
                ACS_1996.STROKE_COLOR,
                arr.id
              )
            )}

            {Object.values(displayGraph.mechanismArrows || {}).map((m) => {
              const col = m.color || ACS_1996.STROKE_COLOR;
              const g = buildMechanismArrowGeometry(m);
              return (
                <g key={m.id}>
                  <path
                    d={g.curvePath}
                    fill="none"
                    stroke={col}
                    strokeWidth={ACS_1996.LINE_WIDTH}
                    strokeLinecap="round"
                  />
                  <polygon points={g.headPoints} fill={col} />
                </g>
              );
            })}
          </g>

          {/* Layer 4.9: Phase 4 Automatic CIP (R)/(S) & (E)/(Z) Stereochemistry Labels */}
          {showStereoLabels && (
            <g id="acs-stereo-labels" pointerEvents="none">
              {Object.values(stereoLabels.atoms).map((st) => (
                <text
                  key={`st-a-${st.atomId}`}
                  x={st.position.x}
                  y={st.position.y + 3.5}
                  textAnchor="middle"
                  fontFamily={ACS_1996.FONT_FAMILY}
                  fontSize={10.5}
                  fontStyle="italic"
                  fontWeight={600}
                  fill="#1E3A8A"
                  style={{ userSelect: 'none' }}
                >
                  {st.descriptor}
                </text>
              ))}
              {Object.values(stereoLabels.bonds).map((st) => (
                <text
                  key={`st-b-${st.bondId}`}
                  x={st.position.x}
                  y={st.position.y + 3.5}
                  textAnchor="middle"
                  fontFamily={ACS_1996.FONT_FAMILY}
                  fontSize={10.5}
                  fontStyle="italic"
                  fontWeight={600}
                  fill="#1E3A8A"
                  style={{ userSelect: 'none' }}
                >
                  {st.descriptor}
                </text>
              ))}
            </g>
          )}

          {/* Layer 5: Free Text Annotations */}
          <g id="acs-texts">
            {Object.values(displayGraph.texts).map((tb) => (
              <text
                key={tb.id}
                x={tb.x}
                y={tb.y}
                fontFamily={ACS_1996.FONT_FAMILY}
                fontSize={ACS_1996.FONT_SIZE}
                fill={ACS_1996.STROKE_COLOR}
                style={{ userSelect: 'none' }}
              >
                {renderFormattedSvgTokens(tb.text)}
              </text>
            ))}
          </g>

          {/* Layer 5.5: Interactive Bézier Curvature & Arrow Endpoint Control Handles */}
          {(activeTool === 'marquee' ||
            TOOL_METADATA[activeTool].category === 'mechanism_arrow' ||
            TOOL_METADATA[activeTool].category === 'reaction_arrow') && (
            <g id="bezier-control-handles">
              {Array.from(selectedMechSet).map((mid) => {
                const m = displayGraph.mechanismArrows[mid];
                if (!m) return null;
                const apex = computeMechanismApex(m);
                const hs = 4.2 / Math.sqrt(viewport.zoom);
                return (
                  <g key={`ctrl-m-${mid}`}>
                    <line
                      x1={m.tail.x}
                      y1={m.tail.y}
                      x2={apex.x}
                      y2={apex.y}
                      stroke="#3B82F6"
                      strokeOpacity={0.45}
                      strokeWidth={1 / viewport.zoom}
                      strokeDasharray="3 2"
                    />
                    <line
                      x1={m.head.x}
                      y1={m.head.y}
                      x2={apex.x}
                      y2={apex.y}
                      stroke="#3B82F6"
                      strokeOpacity={0.45}
                      strokeWidth={1 / viewport.zoom}
                      strokeDasharray="3 2"
                    />
                    <circle
                      cx={m.tail.x}
                      cy={m.tail.y}
                      r={hs}
                      fill="#FFFFFF"
                      stroke="#2563EB"
                      strokeWidth={1.4 / viewport.zoom}
                    />
                    <circle
                      cx={m.head.x}
                      cy={m.head.y}
                      r={hs}
                      fill="#FFFFFF"
                      stroke="#2563EB"
                      strokeWidth={1.4 / viewport.zoom}
                    />
                    {/* Diamond Apex Handle right on the Bézier peak for intuitive curvature dragging */}
                    <polygon
                      points={`${apex.x},${apex.y - hs * 1.45} ${apex.x + hs * 1.45},${apex.y} ${apex.x},${apex.y + hs * 1.45} ${apex.x - hs * 1.45},${apex.y}`}
                      fill="#F59E0B"
                      stroke="#1D4ED8"
                      strokeWidth={1.4 / viewport.zoom}
                    />
                  </g>
                );
              })}

              {Array.from(selectedRxnSet).map((rid) => {
                const arr = displayGraph.reactionArrows[rid];
                if (!arr) return null;
                const hs = 4.2 / Math.sqrt(viewport.zoom);
                return (
                  <g key={`ctrl-r-${rid}`}>
                    <circle
                      cx={arr.start.x}
                      cy={arr.start.y}
                      r={hs}
                      fill="#FFFFFF"
                      stroke="#2563EB"
                      strokeWidth={1.4 / viewport.zoom}
                    />
                    <circle
                      cx={arr.end.x}
                      cy={arr.end.y}
                      r={hs}
                      fill="#FFFFFF"
                      stroke="#2563EB"
                      strokeWidth={1.4 / viewport.zoom}
                    />
                  </g>
                );
              })}
            </g>
          )}

          {/* Layer 6: Active Drag Previews */}
          <g id="drag-previews" pointerEvents="none">
            {renderBondDragPreview()}

            {dragState.kind === 'bond_drag' && (
              <>
                <circle
                  cx={dragState.originWorld.x}
                  cy={dragState.originWorld.y}
                  r={3}
                  fill="#2563EB"
                />
                {dragState.snapTargetAtomId ? (
                  <circle
                    cx={dragState.currentEndWorld.x}
                    cy={dragState.currentEndWorld.y}
                    r={INTERACTION.MERGE_HIT_RADIUS}
                    fill="rgba(22, 163, 74, 0.16)"
                    stroke="#16A34A"
                    strokeWidth={1.6}
                  />
                ) : (
                  <circle
                    cx={dragState.currentEndWorld.x}
                    cy={dragState.currentEndWorld.y}
                    r={3}
                    fill="#2563EB"
                  />
                )}
              </>
            )}

            {dragState.kind === 'chain_drag' && dragState.points.length >= 2 && (
              <g>
                <polyline
                  points={dragState.points
                    .map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`)
                    .join(' ')}
                  fill="none"
                  stroke="#2563EB"
                  strokeWidth={ACS_1996.LINE_WIDTH}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                {dragState.points.map((pt, idx) => (
                  <circle key={idx} cx={pt.x} cy={pt.y} r={2.6} fill="#2563EB" />
                ))}
              </g>
            )}

            {dragState.kind === 'rxn_arrow_draw' &&
              renderReactionArrowSvg(
                dragState.startWorld,
                dragState.endWorld,
                dragState.style,
                '#2563EB'
              )}

            {dragState.kind === 'mech_arrow_draw' &&
              (() => {
                const g = buildMechanismArrowGeometry({
                  tail: dragState.tailWorld,
                  head: dragState.headWorld,
                  control: dragState.controlWorld,
                  electronCount: dragState.electronCount,
                });
                const previewCol =
                  mechanismArrowColor === '#CC0000' ? '#CC0000' : '#2563EB';
                return (
                  <g>
                    <path
                      d={g.curvePath}
                      fill="none"
                      stroke={previewCol}
                      strokeWidth={ACS_1996.LINE_WIDTH}
                      strokeLinecap="round"
                    />
                    <polygon points={g.headPoints} fill={previewCol} />
                    <circle
                      cx={g.apex.x}
                      cy={g.apex.y}
                      r={3.5}
                      fill="#F59E0B"
                    />
                  </g>
                );
              })()}

            {dragState.kind === 'symbol_drag' &&
              (() => {
                const offsetDist =
                  dragState.kindSym === 'lone_pair' ||
                  dragState.kindSym === 'radical'
                    ? 14
                    : ACS_1996.SYMBOL_ORBIT_RADIUS + 1.5;
                const pos =
                  dragState.anchorAtomId && graph.atoms[dragState.anchorAtomId]
                    ? {
                        x:
                          graph.atoms[dragState.anchorAtomId].x +
                          Math.cos(dragState.angleRad) * offsetDist,
                        y:
                          graph.atoms[dragState.anchorAtomId].y +
                          Math.sin(dragState.angleRad) * offsetDist,
                      }
                    : dragState.worldPt;
                return renderSymbolSvg(
                  pos,
                  dragState.kindSym,
                  dragState.angleRad,
                  '#2563EB'
                );
              })()}

            {dragState.kind === 'bracket_draw' &&
              (() => {
                const g = buildBracketGeometry({
                  id: 'preview',
                  x1: dragState.startWorld.x,
                  y1: dragState.startWorld.y,
                  x2: dragState.currentWorld.x,
                  y2: dragState.currentWorld.y,
                  style: dragState.style,
                  label: dragState.style === 'polymer' ? 'n' : '',
                });
                return (
                  <g>
                    <path
                      d={g.leftPath}
                      fill="none"
                      stroke="#2563EB"
                      strokeWidth={ACS_1996.LINE_WIDTH}
                    />
                    <path
                      d={g.rightPath}
                      fill="none"
                      stroke="#2563EB"
                      strokeWidth={ACS_1996.LINE_WIDTH}
                    />
                    {dragState.style === 'polymer' && (
                      <text
                        x={g.labelPos.x}
                        y={g.labelPos.y}
                        fontFamily={ACS_1996.FONT_FAMILY}
                        fontSize={ACS_1996.SUBSCRIPT_FONT_SIZE + 1}
                        fontStyle="italic"
                        fill="#2563EB"
                      >
                        n
                      </text>
                    )}
                  </g>
                );
              })()}

            {dragState.kind === 'marquee_box' && (
              <rect
                x={Math.min(
                  dragState.startWorld.x,
                  dragState.currentWorld.x
                )}
                y={Math.min(
                  dragState.startWorld.y,
                  dragState.currentWorld.y
                )}
                width={Math.abs(
                  dragState.currentWorld.x - dragState.startWorld.x
                )}
                height={Math.abs(
                  dragState.currentWorld.y - dragState.startWorld.y
                )}
                fill="rgba(37, 99, 235, 0.08)"
                stroke="#2563EB"
                strokeWidth={1 / viewport.zoom}
                strokeDasharray={`${4 / viewport.zoom} ${3 / viewport.zoom}`}
              />
            )}
          </g>
        </g>
      </svg>

      {/* Phase 4 Floating Chemical Properties & Elemental Analysis Window */}
      <AnalysisPanel />

      {/* Screen-space Live Valence Error Tooltip */}
      {hoveredValenceError &&
        hoverScreenPt &&
        dragState.kind === 'none' &&
        !inlineEditor && (
          <div
            style={{
              left: Math.min(
                hoverScreenPt.x + 14,
                (containerRef.current?.clientWidth || 700) - 290
              ),
              top: Math.max(10, hoverScreenPt.y - 36),
            }}
            className="pointer-events-none absolute rounded-md border border-red-600 bg-red-700 px-2.5 py-1 text-[11px] font-semibold text-white shadow-lg z-30"
          >
            ⚠ {hoveredValenceError}
          </div>
        )}

      {/* Screen-space Live Acyclic Chain Carbon Count Badge */}
      {dragState.kind === 'chain_drag' && (
        <div
          style={{
            left: dragState.cursorScreen.x + 14,
            top: dragState.cursorScreen.y - 26,
          }}
          className="pointer-events-none absolute rounded bg-neutral-900 px-2 py-0.5 text-xs font-bold text-white shadow-md z-30"
        >
          C{dragState.carbonCount} ({dragState.carbonCount} C)
        </div>
      )}

      {/* Screen-space Inline Atom Label, Bracket Index & Text Editor */}
      {inlineEditor && editorScreenPt && (
        <div
          style={{
            left: Math.max(
              12,
              Math.min(
                editorScreenPt.x - 16,
                (containerRef.current?.clientWidth || 700) - 310
              )
            ),
            top: Math.max(
              12,
              Math.min(
                editorScreenPt.y - 18,
                (containerRef.current?.clientHeight || 500) - 220
              )
            ),
          }}
          onPointerDown={(e) => e.stopPropagation()}
          className="absolute w-72 rounded-lg border border-blue-500 bg-white p-2.5 shadow-xl z-40"
        >
          <div className="mb-1.5 flex items-center justify-between text-[11px] font-medium text-neutral-600">
            <span>
              {inlineEditor.mode === 'atom'
                ? 'Nguyên tố / Nhóm Nickname'
                : inlineEditor.mode === 'bracket'
                ? 'Chỉ số Ngoặc Polymer / Phức chất'
                : 'Chú thích văn bản / Điều kiện PƯ'}
            </span>
            {editingAtomIsNickname && inlineEditor.targetId ? (
              <button
                type="button"
                onClick={() => {
                  const tid = inlineEditor.targetId!;
                  setInlineEditor(null);
                  expandLabels([tid]);
                }}
                className="rounded bg-blue-50 px-1.5 py-0.5 text-[10px] font-bold text-blue-700 hover:bg-blue-100"
              >
                Expand Label ↗
              </button>
            ) : (
              <span className="text-[10px] text-neutral-400">Enter để lưu</span>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            <input
              ref={editorInputRef}
              type="text"
              value={inlineEditor.value}
              placeholder={
                inlineEditor.mode === 'atom'
                  ? 'VD: O, N, Ph, Ts, Boc, OTf, TMS...'
                  : inlineEditor.mode === 'bracket'
                  ? 'VD: n, m, ‡, +, 2-, *...'
                  : 'VD: EtOH, H2SO4, 80 °C...'
              }
              onChange={(e) =>
                setInlineEditor({ ...inlineEditor, value: e.target.value })
              }
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  commitInlineEditor();
                } else if (e.key === 'Escape') {
                  e.preventDefault();
                  setInlineEditor(null);
                }
              }}
              className="w-full rounded border border-neutral-300 px-2 py-1 text-xs font-medium text-neutral-900 focus:border-blue-600 focus:outline-none"
            />
            <button
              type="button"
              onClick={() => commitInlineEditor()}
              className="rounded bg-blue-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-blue-700"
            >
              OK
            </button>
          </div>

          {inlineEditor.mode === 'bracket' && (
            <div className="mt-2 flex flex-wrap gap-1">
              {['n', 'm', 'x', '‡', '+', '−', '2+', '2−'].map((sym) => (
                <button
                  key={sym}
                  type="button"
                  onClick={() => commitInlineEditor(sym)}
                  className="rounded border border-neutral-200 bg-neutral-50 px-2 py-0.5 text-[11px] font-bold text-neutral-800 hover:border-blue-400 hover:bg-blue-50"
                >
                  {sym}
                </button>
              ))}
            </div>
          )}

          {inlineEditor.mode === 'atom' && (
            <>
              <div className="mt-2 text-[10px] font-semibold text-neutral-400">
                Nguyên tố (Tự tính Hydro ẩn & đảo chiều):
              </div>
              <div className="mt-0.5 flex flex-wrap gap-1">
                {QUICK_ELEMENTS.map((el) => (
                  <button
                    key={el}
                    type="button"
                    onClick={() => commitInlineEditor(el)}
                    className="rounded border border-neutral-200 bg-neutral-50 px-1.5 py-0.5 text-[10px] font-bold text-neutral-800 hover:border-blue-400 hover:bg-blue-50 hover:text-blue-800"
                  >
                    {el}
                  </button>
                ))}
              </div>

              <div className="mt-2 text-[10px] font-semibold text-neutral-400">
                Nicknames (Hỗ trợ Expand / Contract):
              </div>
              <div className="mt-0.5 flex max-h-24 flex-wrap gap-1 overflow-y-auto pr-0.5">
                {QUICK_NICKNAMES.map((grp) => (
                  <button
                    key={grp}
                    type="button"
                    onClick={() => commitInlineEditor(grp)}
                    className="rounded border border-blue-200 bg-blue-50/60 px-1.5 py-0.5 text-[10px] font-bold text-blue-900 hover:border-blue-500 hover:bg-blue-100"
                  >
                    {grp}
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
};
