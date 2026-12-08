import { ToolType } from './types';

/**
 * Chuẩn hiển thị ACS Document 1996 (American Chemical Society)
 * Quy đổi chuẩn xác sang hệ tọa độ SVG World Pixels (14.4pt -> 40px).
 */
export const ACS_1996 = {
  BOND_LENGTH: 40,
  LINE_WIDTH: 1.5,
  WEDGE_WIDTH: 4.5,
  BOND_SPACING: 5,
  HASH_SPACING: 5.2,
  WAVY_AMPLITUDE: 2.2,
  WAVY_HALF_WAVELENGTH: 5.5,
  FONT_FAMILY: 'Arial, Helvetica, sans-serif',
  FONT_SIZE: 13,
  SUBSCRIPT_FONT_SIZE: 10,
  SUBSCRIPT_OFFSET_Y: 3.5,
  SUPERSCRIPT_OFFSET_Y: -4.2,
  BG_COLOR: '#FFFFFF',
  STROKE_COLOR: '#000000',
  MECHANISM_RED_COLOR: '#CC0000',
  ATOM_LABEL_CLEAR_RADIUS: 8.5,
  DOUBLE_BOND_RING_TRIM: 3.6,
  VALENCE_ERROR_FILL: 'rgba(220, 38, 38, 0.18)',
  VALENCE_ERROR_STROKE: '#DC2626',
  DEFAULT_REACTION_ARROW_LENGTH: 100,
  ARROW_HEAD_LENGTH: 10,
  ARROW_HEAD_HALF_WIDTH: 3.3,
  ARROW_HEAD_SWEEP: 2.2,
  EQUILIBRIUM_GAP: 4.4,
  RETRO_GAP: 5.6,
  RETRO_CHEVRON_SIZE: 7.4,
  MECH_HEAD_LENGTH: 8.6,
  MECH_HEAD_HALF_WIDTH: 3.1,
  CHARGE_CIRCLE_RADIUS: 6.4,
  RADICAL_DOT_RADIUS: 2.3,
  LONE_PAIR_DOT_RADIUS: 1.75,
  LONE_PAIR_SPACING: 5.4,
  SYMBOL_ORBIT_RADIUS: 16,
  BRACKET_LIP: 7,
} as const;

export const INTERACTION = {
  SNAP_ANGLE_DEG: 30,
  SNAP_ANGLE_RAD: Math.PI / 6,
  ARROW_SNAP_ANGLE_RAD: Math.PI / 12,
  DEFAULT_BOND_ANGLE_DEG: 120,
  DEFAULT_BOND_ANGLE_RAD: (2 * Math.PI) / 3,
  MERGE_HIT_RADIUS: 10,
  BOND_HIT_TOLERANCE: 7,
  TEXT_HIT_PADDING: 6,
  HANDLE_HIT_RADIUS: 9,
  MIN_ZOOM: 0.25,
  MAX_ZOOM: 4.0,
  ZOOM_STEP: 1.15,
  MAX_HISTORY: 80,
} as const;

export type ToolCategory =
  | 'general'
  | 'bond'
  | 'ring'
  | 'reaction_arrow'
  | 'mechanism_arrow'
  | 'symbol'
  | 'bracket';

export const TOOL_METADATA: Record<
  ToolType,
  { label: string; shortcut: string; category: ToolCategory }
> = {
  marquee: { label: 'Marquee (Chọn, Di chuyển & Sửa điểm neo)', shortcut: 'M / 1', category: 'general' },
  eraser: { label: 'Eraser (Tẩy xóa)', shortcut: 'X / 2', category: 'general' },
  bond_single: { label: 'Solid Bond (Liên kết đơn)', shortcut: '3', category: 'bond' },
  bond_double: { label: 'Double Bond (Liên kết đôi)', shortcut: '4', category: 'bond' },
  bond_triple: { label: 'Triple Bond (Liên kết ba)', shortcut: '5', category: 'bond' },
  bond_wedged: { label: 'Wedged Bond (Nêm đậm lập thể)', shortcut: '6', category: 'bond' },
  bond_hashed: { label: 'Hashed Wedged Bond (Nêm đứt lập thể)', shortcut: '7', category: 'bond' },
  bond_wavy: { label: 'Wavy Bond (Lượn sóng lập thể)', shortcut: '8', category: 'bond' },
  acyclic_chain: { label: 'Acyclic Chain (Mạch carbon zigzag)', shortcut: '9', category: 'general' },
  text: { label: 'Text / Atom Label (Nhãn & Nicknames)', shortcut: 'T / 0', category: 'general' },
  ring_3: { label: 'Cyclopropane (Vòng 3 cạnh)', shortcut: 'Alt+3', category: 'ring' },
  ring_4: { label: 'Cyclobutane (Vòng 4 cạnh)', shortcut: 'Alt+4', category: 'ring' },
  ring_5: { label: 'Cyclopentane (Vòng 5 cạnh)', shortcut: 'Alt+5', category: 'ring' },
  ring_6: { label: 'Cyclohexane (Vòng 6 cạnh)', shortcut: 'Alt+6', category: 'ring' },
  ring_7: { label: 'Cycloheptane (Vòng 7 cạnh)', shortcut: 'Alt+7', category: 'ring' },
  ring_8: { label: 'Cyclooctane (Vòng 8 cạnh)', shortcut: 'Alt+8', category: 'ring' },
  ring_cyclopentadiene: { label: 'Cyclopentadiene (5 cạnh liên hợp)', shortcut: 'Alt+D', category: 'ring' },
  ring_benzene: { label: 'Benzene (Vòng thơm 6 cạnh)', shortcut: 'Alt+B', category: 'ring' },
  ring_chair: { label: 'Chair Cyclohexane (Ghế thuận)', shortcut: 'Alt+C', category: 'ring' },
  ring_chair_flip: { label: 'Chair Cyclohexane Flip (Ghế nghịch)', shortcut: 'Alt+F', category: 'ring' },
  arrow_straight: { label: 'Reaction Arrow (Mũi tên phản ứng thẳng →)', shortcut: 'Alt+R', category: 'reaction_arrow' },
  arrow_equilibrium: { label: 'Equilibrium Arrow (Mũi tên thuận nghịch ⇌)', shortcut: 'Alt+E', category: 'reaction_arrow' },
  arrow_resonance: { label: 'Resonance Arrow (Mũi tên cộng hưởng ↔)', shortcut: 'Alt+S', category: 'reaction_arrow' },
  arrow_retrosynthesis: { label: 'Retrosynthetic Arrow (Tổng hợp ngược ⇒)', shortcut: 'Alt+Y', category: 'reaction_arrow' },
  mech_2e: { label: 'Curved Arrow 2e (Mũi tên cơ chế Bezier đầu đầy)', shortcut: 'Alt+M', category: 'mechanism_arrow' },
  mech_1e: { label: 'Fishhook Arrow 1e (Mũi tên cơ chế 1e móc câu)', shortcut: 'Alt+H', category: 'mechanism_arrow' },
  sym_plus: { label: 'Formal Charge ⊕ (Điện tích dương)', shortcut: 'Alt+=', category: 'symbol' },
  sym_minus: { label: 'Formal Charge ⊖ (Điện tích âm)', shortcut: 'Alt+-', category: 'symbol' },
  sym_radical: { label: 'Radical Dot • (Gốc tự do)', shortcut: 'Alt+.', category: 'symbol' },
  sym_lone_pair: { label: 'Lone Pair •• (Cặp electron tự do)', shortcut: 'Alt+L', category: 'symbol' },
  bracket_square: { label: 'Square Brackets [ ] (Ngoặc vuông phức/TS)', shortcut: 'Alt+[', category: 'bracket' },
  bracket_polymer: { label: 'Polymer Brackets ( )ₙ (Ngoặc polymer)', shortcut: 'Alt+]', category: 'bracket' },
};
