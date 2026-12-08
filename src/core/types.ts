export interface Point {
  x: number;
  y: number;
}

export type BondOrder = 1 | 2 | 3;

export type BondStereo = 'none' | 'wedged' | 'hashed' | 'wavy';

export type DoubleBondAlign = 'auto' | 'center' | 'left' | 'right';

export interface Atom {
  id: string;
  x: number;
  y: number;
  element: string;
  explicitLabel?: boolean;
  charge?: number;
}

export interface Bond {
  id: string;
  from: string;
  to: string;
  order: BondOrder;
  stereo: BondStereo;
  align?: DoubleBondAlign;
}

export interface TextBox {
  id: string;
  x: number;
  y: number;
  text: string;
}

export type ReactionArrowStyle =
  | 'straight'
  | 'equilibrium'
  | 'resonance'
  | 'retrosynthesis';

export interface ReactionArrow {
  id: string;
  start: Point;
  end: Point;
  style: ReactionArrowStyle;
}

export interface MechanismArrow {
  id: string;
  tail: Point;
  head: Point;
  control: Point;
  electronCount: 2 | 1;
  barbSide?: 1 | -1;
  color?: string;
}

export type ChemicalSymbolKind = 'plus' | 'minus' | 'radical' | 'lone_pair';

export interface ChemicalSymbol {
  id: string;
  x: number;
  y: number;
  kind: ChemicalSymbolKind;
  anchorAtomId?: string;
  angleRad: number;
  offsetDist: number;
}

export type BracketStyle = 'square' | 'polymer';

export interface ChemicalBracket {
  id: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  style: BracketStyle;
  label: string;
}

export interface MolecularGraph {
  atoms: Record<string, Atom>;
  bonds: Record<string, Bond>;
  texts: Record<string, TextBox>;
  reactionArrows: Record<string, ReactionArrow>;
  mechanismArrows: Record<string, MechanismArrow>;
  symbols: Record<string, ChemicalSymbol>;
  brackets: Record<string, ChemicalBracket>;
}

export type RingToolType =
  | 'ring_3'
  | 'ring_4'
  | 'ring_5'
  | 'ring_6'
  | 'ring_7'
  | 'ring_8'
  | 'ring_cyclopentadiene'
  | 'ring_benzene'
  | 'ring_chair'
  | 'ring_chair_flip';

export type BondToolType =
  | 'bond_single'
  | 'bond_double'
  | 'bond_triple'
  | 'bond_wedged'
  | 'bond_hashed'
  | 'bond_wavy';

export type ReactionArrowToolType =
  | 'arrow_straight'
  | 'arrow_equilibrium'
  | 'arrow_resonance'
  | 'arrow_retrosynthesis';

export type MechanismArrowToolType = 'mech_2e' | 'mech_1e';

export type SymbolToolType =
  | 'sym_plus'
  | 'sym_minus'
  | 'sym_radical'
  | 'sym_lone_pair';

export type BracketToolType = 'bracket_square' | 'bracket_polymer';

export type ToolType =
  | 'marquee'
  | 'eraser'
  | 'acyclic_chain'
  | 'text'
  | BondToolType
  | RingToolType
  | ReactionArrowToolType
  | MechanismArrowToolType
  | SymbolToolType
  | BracketToolType;

export type AlignMode =
  | 'left'
  | 'center_x'
  | 'right'
  | 'top'
  | 'center_y'
  | 'bottom'
  | 'distribute_x'
  | 'distribute_y';

export interface ViewportState {
  panX: number;
  panY: number;
  zoom: number;
}

export interface SelectionState {
  atomIds: string[];
  bondIds: string[];
  textIds: string[];
  reactionArrowIds: string[];
  mechanismArrowIds: string[];
  symbolIds: string[];
  bracketIds: string[];
}

export interface DocumentState {
  graph: MolecularGraph;
  past: MolecularGraph[];
  future: MolecularGraph[];
  activeTool: ToolType;
  selection: SelectionState;
  viewport: ViewportState;
  showGrid: boolean;
  showValenceWarnings: boolean;
  showTerminalMethyls: boolean;
  showStereoLabels: boolean;
  showAnalysisPanel: boolean;
  activeNickname: string | null;
  mechanismArrowColor: '#000000' | '#CC0000';
  toastMessage: string | null;
}
