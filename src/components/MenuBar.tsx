import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  AlignCenterVertical,
  Download,
  FileCode2,
  FilePlus2,
  FlaskConical,
  Grid,
  HelpCircle,
  Maximize2,
  Minimize2,
  Redo2,
  RotateCcw,
  Sparkles,
  Tag,
  Undo2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { INTERACTION } from '../core/constants';
import { useChemStore } from '../core/store';
import { AlignMode } from '../core/types';
import { NICKNAME_DEFINITIONS, NicknameDefinition } from '../engine/chemistry';
import {
  createSampleAspirin,
  createSampleBocPhenylalanine,
  createSampleIbuprofen,
  createSampleSN2Mechanism,
  createSampleStereoEZDemo,
  createSampleSteroidCore,
  exportGraphToACSSvg,
} from '../engine/geometry';
import { exportGraphToCDXML } from '../io/cdxml';
import { exportGraphToMolfileV2000 } from '../io/molfile';
import { exportGraphToSmiles } from '../io/ocl';

interface MenuBarProps {
  onOpenHelp: () => void;
  onOpenNicknamesModal: () => void;
  onOpenChemIO: (tab: 'smiles' | 'molfile' | 'cdxml') => void;
  canvasSize: { width: number; height: number };
}

type MenuKey =
  | 'file'
  | 'edit'
  | 'view'
  | 'object'
  | 'structure'
  | 'text'
  | 'help'
  | 'nicknames_quick'
  | 'align_quick'
  | null;

interface DropdownItem {
  label: string;
  shortcut?: string;
  disabled?: boolean;
  checked?: boolean;
  dividerAbove?: boolean;
  action: () => void;
}

const NICKNAME_CATEGORY_LABELS: Record<NicknameDefinition['category'], string> = {
  alkyl: 'Alkyl (Me, Et, iPr, tBu...)',
  aryl: 'Aryl (Ph, Bn)',
  acyl_protecting: 'Acyl & Bảo vệ N (Ac, Bz, Boc, Cbz)',
  sulfonyl_silyl: 'Sulfonyl & Silyl (Ts, Ms, Tf, OTf, TMS, TBS)',
  functional: 'Nhóm chức (OMe, OAc, COOH, CO2Et, NO2, CN, CF3)',
};

const ALIGN_OPTIONS: Array<{ mode: AlignMode; label: string; shortcut?: string }> = [
  {
    mode: 'center_y',
    label: 'Align Vertical Centers (Căn ngang sơ đồ phản ứng)',
    shortcut: 'Ctrl+Shift+A',
  },
  {
    mode: 'center_x',
    label: 'Align Horizontal Centers (Căn trục dọc giữa)',
  },
  { mode: 'left', label: 'Align Left Edges (Căn lề trái)' },
  { mode: 'right', label: 'Align Right Edges (Căn lề phải)' },
  { mode: 'top', label: 'Align Top Edges (Căn mép trên)' },
  { mode: 'bottom', label: 'Align Bottom Edges (Căn mép dưới)' },
  {
    mode: 'distribute_x',
    label: 'Distribute Horizontally (Chia đều khoảng cách ngang)',
    shortcut: 'Ctrl+Shift+D',
  },
  {
    mode: 'distribute_y',
    label: 'Distribute Vertically (Chia đều khoảng cách dọc)',
  },
];

export const MenuBar: React.FC<MenuBarProps> = ({
  onOpenHelp,
  onOpenNicknamesModal,
  onOpenChemIO,
  canvasSize,
}) => {
  const [openMenu, setOpenMenu] = useState<MenuKey>(null);
  const barRef = useRef<HTMLDivElement>(null);

  const graph = useChemStore((s) => s.graph);
  const pastCount = useChemStore((s) => s.past.length);
  const futureCount = useChemStore((s) => s.future.length);
  const selection = useChemStore((s) => s.selection);
  const zoom = useChemStore((s) => s.viewport.zoom);
  const showGrid = useChemStore((s) => s.showGrid);
  const showValenceWarnings = useChemStore((s) => s.showValenceWarnings);
  const showTerminalMethyls = useChemStore((s) => s.showTerminalMethyls);
  const showStereoLabels = useChemStore((s) => s.showStereoLabels);
  const showAnalysisPanel = useChemStore((s) => s.showAnalysisPanel);
  const activeNickname = useChemStore((s) => s.activeNickname);
  const mechanismArrowColor = useChemStore((s) => s.mechanismArrowColor);

  const newDocument = useChemStore((s) => s.newDocument);
  const undo = useChemStore((s) => s.undo);
  const redo = useChemStore((s) => s.redo);
  const selectAll = useChemStore((s) => s.selectAll);
  const deleteSelection = useChemStore((s) => s.deleteSelection);
  const clearCanvas = useChemStore((s) => s.clearCanvas);
  const cleanUpStructure = useChemStore((s) => s.cleanUpStructure);
  const zoomAtScreenPoint = useChemStore((s) => s.zoomAtScreenPoint);
  const resetZoom = useChemStore((s) => s.resetZoom);
  const centerStructure = useChemStore((s) => s.centerStructure);
  const toggleGrid = useChemStore((s) => s.toggleGrid);
  const toggleValenceWarnings = useChemStore((s) => s.toggleValenceWarnings);
  const toggleTerminalMethyls = useChemStore((s) => s.toggleTerminalMethyls);
  const toggleStereoLabels = useChemStore((s) => s.toggleStereoLabels);
  const toggleAnalysisPanel = useChemStore((s) => s.toggleAnalysisPanel);
  const toggleMechanismArrowColor = useChemStore(
    (s) => s.toggleMechanismArrowColor
  );
  const setActiveNickname = useChemStore((s) => s.setActiveNickname);
  const expandLabels = useChemStore((s) => s.expandLabels);
  const contractSelectionToLabel = useChemStore(
    (s) => s.contractSelectionToLabel
  );
  const alignSelection = useChemStore((s) => s.alignSelection);
  const flipStructure = useChemStore((s) => s.flipStructure);
  const rotateStructure = useChemStore((s) => s.rotateStructure);
  const loadGraph = useChemStore((s) => s.loadGraph);
  const setActiveTool = useChemStore((s) => s.setActiveTool);
  const labelSelectedAtoms = useChemStore((s) => s.labelSelectedAtoms);
  const showToast = useChemStore((s) => s.showToast);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (barRef.current && !barRef.current.contains(e.target as Node)) {
        setOpenMenu(null);
      }
    };
    window.addEventListener('mousedown', handleOutside);
    return () => window.removeEventListener('mousedown', handleOutside);
  }, []);

  const copyToClipboardSafe = (content: string, toastMsg: string) => {
    const fallback = () => {
      const ta = document.createElement('textarea');
      ta.value = content;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand('copy');
        showToast(toastMsg);
      } catch {
        showToast('Không thể truy cập Clipboard trong môi trường hiện tại');
      }
      document.body.removeChild(ta);
    };

    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(content).then(
        () => showToast(toastMsg),
        () => fallback()
      );
    } else {
      fallback();
    }
  };

  const handleExportSvg = () => {
    const svgContent = exportGraphToACSSvg(graph, showTerminalMethyls);
    const blob = new Blob([svgContent], {
      type: 'image/svg+xml;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'chemdraw-acs1996.svg';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    showToast('Đã xuất file Vector SVG chuẩn ACS Document 1996');
  };

  const handleExportCdxml = () => {
    const cdxml = exportGraphToCDXML(graph, showStereoLabels);
    const blob = new Blob([cdxml], {
      type: 'application/xml;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'chemdraw-acs1996.cdxml';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    showToast('Đã xuất file ChemDraw .cdxml chuẩn ACS Document 1996');
  };

  const handleCopySmiles = () => {
    const smi = exportGraphToSmiles(graph);
    if (!smi) {
      showToast('Chưa có phân tử để xuất SMILES');
      return;
    }
    copyToClipboardSafe(smi, `Đã sao chép SMILES: ${smi}`);
  };

  const handleCopyMolfile = () => {
    const mol = exportGraphToMolfileV2000(graph);
    copyToClipboardSafe(mol, 'Đã sao chép MDL Molfile V2000 vào Clipboard');
  };

  const hasSelection =
    selection.atomIds.length > 0 ||
    selection.bondIds.length > 0 ||
    selection.textIds.length > 0 ||
    selection.reactionArrowIds.length > 0 ||
    selection.mechanismArrowIds.length > 0 ||
    selection.symbolIds.length > 0 ||
    selection.bracketIds.length > 0;

  const cx = canvasSize.width / 2 || 450;
  const cy = canvasSize.height / 2 || 300;

  const menus: Array<{
    key: Exclude<MenuKey, null | 'nicknames_quick' | 'align_quick'>;
    title: string;
    items: DropdownItem[];
  }> = [
    {
      key: 'file',
      title: 'File',
      items: [
        { label: 'New Document', shortcut: 'Ctrl+N', action: newDocument },
        {
          label: 'Import / Paste SMILES...',
          shortcut: 'Ctrl+Shift+M',
          dividerAbove: true,
          action: () => onOpenChemIO('smiles'),
        },
        {
          label: 'Import / Export Molfile V2000 (.mol)...',
          action: () => onOpenChemIO('molfile'),
        },
        {
          label: 'Export ChemDraw (.cdxml)...',
          shortcut: 'Ctrl+D',
          dividerAbove: true,
          action: handleExportCdxml,
        },
        {
          label: 'Preview / Copy CDXML Code...',
          action: () => onOpenChemIO('cdxml'),
        },
        {
          label: 'Export SVG (ACS 1996)...',
          shortcut: 'Ctrl+E',
          dividerAbove: true,
          action: handleExportSvg,
        },
        {
          label: 'Copy SVG Code to Clipboard',
          action: () =>
            copyToClipboardSafe(
              exportGraphToACSSvg(graph, showTerminalMethyls),
              'Đã sao chép mã nguồn SVG chuẩn ACS 1996 vào Clipboard'
            ),
        },
      ],
    },
    {
      key: 'edit',
      title: 'Edit',
      items: [
        {
          label: 'Undo',
          shortcut: 'Ctrl+Z',
          disabled: pastCount === 0,
          action: undo,
        },
        {
          label: 'Redo',
          shortcut: 'Ctrl+Y',
          disabled: futureCount === 0,
          action: redo,
        },
        {
          label: 'Copy As SMILES',
          shortcut: 'Ctrl+Shift+S',
          dividerAbove: true,
          action: handleCopySmiles,
        },
        {
          label: 'Copy As Molfile V2000',
          action: handleCopyMolfile,
        },
        {
          label: 'Paste SMILES or Molfile V2000...',
          shortcut: 'Ctrl+V',
          action: () => onOpenChemIO('smiles'),
        },
        {
          label: 'Select All',
          shortcut: 'Ctrl+A',
          dividerAbove: true,
          action: selectAll,
        },
        {
          label: 'Delete Selection',
          shortcut: 'Del',
          disabled: !hasSelection,
          action: deleteSelection,
        },
        {
          label: 'Clear All',
          dividerAbove: true,
          action: clearCanvas,
        },
      ],
    },
    {
      key: 'view',
      title: 'View',
      items: [
        {
          label: 'Show Analysis Window (MW, Exact Mass, %)',
          checked: showAnalysisPanel,
          action: toggleAnalysisPanel,
        },
        {
          label: 'Show Stereochemistry Labels (R/S, E/Z)',
          checked: showStereoLabels,
          action: toggleStereoLabels,
        },
        {
          label: 'Show Chemical Valence Warnings (Red)',
          checked: showValenceWarnings,
          action: toggleValenceWarnings,
        },
        {
          label: 'Auto-Show Terminal Methyls (CH₃ / H₃C)',
          checked: showTerminalMethyls,
          action: toggleTerminalMethyls,
        },
        {
          label: 'Show Construction Grid',
          checked: showGrid,
          action: toggleGrid,
        },
        {
          label: 'Zoom In',
          shortcut: 'Ctrl++',
          dividerAbove: true,
          action: () => zoomAtScreenPoint(INTERACTION.ZOOM_STEP, cx, cy),
        },
        {
          label: 'Zoom Out',
          shortcut: 'Ctrl+-',
          action: () => zoomAtScreenPoint(1 / INTERACTION.ZOOM_STEP, cx, cy),
        },
        {
          label: 'Actual Size (100%)',
          shortcut: 'Ctrl+0',
          action: resetZoom,
        },
        {
          label: 'Center Structure on Sheet',
          action: () => centerStructure(canvasSize.width, canvasSize.height),
        },
      ],
    },
    {
      key: 'object',
      title: 'Object',
      items: [
        ...ALIGN_OPTIONS.map((opt, i) => ({
          label: opt.label,
          shortcut: opt.shortcut,
          dividerAbove: i === 6,
          action: () => alignSelection(opt.mode),
        })),
        {
          label: 'Mechanism Arrow Color: Red (#CC0000)',
          checked: mechanismArrowColor === '#CC0000',
          dividerAbove: true,
          action: toggleMechanismArrowColor,
        },
        {
          label: 'Flip Horizontal (Invert Wedge ↔ Hash)',
          dividerAbove: true,
          action: () => flipStructure('horizontal'),
        },
        {
          label: 'Flip Vertical (Invert Wedge ↔ Hash)',
          action: () => flipStructure('vertical'),
        },
        {
          label: 'Rotate +30° Clockwise',
          action: () => rotateStructure(30),
        },
        {
          label: 'Rotate −30° Counter-Clockwise',
          action: () => rotateStructure(-30),
        },
      ],
    },
    {
      key: 'structure',
      title: 'Structure',
      items: [
        {
          label: 'Clean Up Structure (2D ACS 40px)',
          shortcut: 'Ctrl+Shift+K',
          action: cleanUpStructure,
        },
        {
          label: 'Expand Label (Ph, Boc, Ts, OTf, TMS...)',
          shortcut: 'Ctrl+Shift+E',
          dividerAbove: true,
          action: () => expandLabels(),
        },
        {
          label: 'Contract Selection to Nickname Label',
          shortcut: 'Ctrl+Shift+C',
          action: () => contractSelectionToLabel(),
        },
        {
          label: 'Nicknames Table Reference...',
          action: onOpenNicknamesModal,
        },
        {
          label: 'Load Sample: (2S,3E)-Chiral & Alkene Stereo Demo',
          dividerAbove: true,
          action: () =>
            loadGraph(
              createSampleStereoEZDemo(),
              '(2S,3E)-2-Hydroxy-4-phenylbut-3-enoic acid'
            ),
        },
        {
          label: 'Load Sample: (S)-Ibuprofen (Chiral R/S Demo)',
          action: () => loadGraph(createSampleIbuprofen(), '(S)-Ibuprofen'),
        },
        {
          label: 'Load Sample: SN2 Mechanism (Phase 3 Demo)',
          action: () =>
            loadGraph(
              createSampleSN2Mechanism(),
              'Cơ chế SN2 (Mũi tên Bezier, Điện tích & Ngoặc)'
            ),
        },
        {
          label: 'Load Sample: Boc-Phe-OMe (Nicknames & (S) Demo)',
          action: () =>
            loadGraph(
              createSampleBocPhenylalanine(),
              'Boc-L-Phe-OMe (Nicknames + CIP (S))'
            ),
        },
        {
          label: 'Load Sample: Aspirin (C₉H₈O₄)',
          action: () => loadGraph(createSampleAspirin(), 'Aspirin (ACS 1996)'),
        },
        {
          label: 'Load Sample: Steroid Core (4 Fused Rings)',
          action: () =>
            loadGraph(createSampleSteroidCore(), 'Gonane Steroid Core'),
        },
      ],
    },
    {
      key: 'text',
      title: 'Text',
      items: [
        {
          label: 'Activate Text / Atom Label Tool',
          shortcut: 'T',
          action: () => setActiveTool('text'),
        },
        {
          label: 'Open Nicknames Palette (Ph, Ts, Boc, OTf...)',
          action: onOpenNicknamesModal,
        },
        {
          label: 'Label Selection → O (Auto OH / HO)',
          dividerAbove: true,
          action: () => labelSelectedAtoms('O'),
        },
        {
          label: 'Label Selection → N (Auto NH₂ / H₂N)',
          action: () => labelSelectedAtoms('N'),
        },
        {
          label: 'Label Selection → C Explicit (Auto CH₃ / H₃C)',
          action: () => labelSelectedAtoms('C', true),
        },
        {
          label: 'Label Selection → Ph (Phenyl)',
          dividerAbove: true,
          action: () => labelSelectedAtoms('Ph'),
        },
        {
          label: 'Label Selection → Boc',
          action: () => labelSelectedAtoms('Boc'),
        },
        {
          label: 'Label Selection → Ts (Tosyl)',
          action: () => labelSelectedAtoms('Ts'),
        },
        {
          label: 'Label Selection → OTf (Triflate)',
          action: () => labelSelectedAtoms('OTf'),
        },
        {
          label: 'Label Selection → TMS (Trimethylsilyl)',
          action: () => labelSelectedAtoms('TMS'),
        },
        {
          label: 'Reset Selection → Carbon (Skeletal)',
          dividerAbove: true,
          action: () => labelSelectedAtoms('C', false),
        },
      ],
    },
    {
      key: 'help',
      title: 'Help',
      items: [
        {
          label: 'ChemDraw Web Complete Guide (Phases 1–4)...',
          action: onOpenHelp,
        },
        {
          label: 'Nicknames Dictionary (Expand / Contract)...',
          action: onOpenNicknamesModal,
        },
      ],
    },
  ];

  const groupedNicknames = (
    Object.keys(NICKNAME_CATEGORY_LABELS) as Array<
      NicknameDefinition['category']
    >
  ).map((cat) => ({
    cat,
    title: NICKNAME_CATEGORY_LABELS[cat],
    items: Object.values(NICKNAME_DEFINITIONS).filter(
      (d) => d.category === cat
    ),
  }));

  return (
    <header
      ref={barRef}
      className="flex h-9 w-full shrink-0 items-center justify-between border-b border-neutral-300 bg-[#F3F4F6] px-2 text-xs text-neutral-800 select-none z-30"
    >
      <div className="flex items-center gap-0.5">
        <div className="mr-1.5 flex items-center gap-1.5 border-r border-neutral-300 pr-2">
          <div className="flex h-5 w-5 items-center justify-center rounded bg-neutral-900 text-[10px] font-bold tracking-tighter text-white">
            CD
          </div>
          <span className="font-semibold tracking-tight text-neutral-900">
            ChemDraw
          </span>
          <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-800">
            Phase 4
          </span>
        </div>

        {menus.map((menu) => {
          const isOpen = openMenu === menu.key;
          return (
            <div key={menu.key} className="relative">
              <button
                type="button"
                onClick={() => setOpenMenu(isOpen ? null : menu.key)}
                onMouseEnter={() => {
                  if (
                    openMenu !== null &&
                    openMenu !== 'nicknames_quick' &&
                    openMenu !== 'align_quick'
                  ) {
                    setOpenMenu(menu.key);
                  }
                }}
                className={`rounded px-2 py-1 text-xs font-medium transition-colors ${
                  isOpen
                    ? 'bg-blue-600 text-white'
                    : 'text-neutral-700 hover:bg-neutral-200'
                }`}
              >
                {menu.title}
              </button>

              {isOpen && (
                <div className="absolute left-0 top-full mt-0.5 min-w-[290px] rounded-md border border-neutral-300 bg-white py-1 shadow-lg z-50">
                  {menu.items.map((item, idx) => (
                    <React.Fragment key={idx}>
                      {item.dividerAbove && (
                        <div className="my-1 border-t border-neutral-200" />
                      )}
                      <button
                        type="button"
                        disabled={item.disabled}
                        onClick={() => {
                          if (item.disabled) return;
                          item.action();
                          setOpenMenu(null);
                        }}
                        className={`flex w-full items-center justify-between px-3 py-1.5 text-left text-xs ${
                          item.disabled
                            ? 'cursor-not-allowed text-neutral-400'
                            : 'text-neutral-800 hover:bg-blue-600 hover:text-white'
                        }`}
                      >
                        <span className="flex items-center gap-2">
                          <span className="inline-block w-3 text-center font-bold">
                            {item.checked ? '✓' : ''}
                          </span>
                          <span>{item.label}</span>
                        </span>
                        {item.shortcut && (
                          <span className="ml-4 text-[11px] opacity-70">
                            {item.shortcut}
                          </span>
                        )}
                      </button>
                    </React.Fragment>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>

      <div className="hidden md:flex items-center gap-1">
        {/* Phase 4 Quick Controls: Clean Up, SMILES/Mol, Analysis, R/S */}
        <button
          type="button"
          onClick={cleanUpStructure}
          title="Clean Up Structure (Ctrl+Shift+K)"
          className="flex items-center gap-1 rounded border border-blue-300 bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-blue-900 hover:bg-blue-100"
        >
          <Sparkles className="h-3 w-3 text-blue-700" />
          <span>Clean Up</span>
        </button>

        <button
          type="button"
          onClick={() => onOpenChemIO('smiles')}
          title="Copy/Paste SMILES, Molfile V2000 & CDXML (Ctrl+Shift+M)"
          className="flex items-center gap-1 rounded border border-neutral-300 bg-white px-2 py-0.5 text-[11px] font-semibold text-neutral-800 hover:bg-neutral-100"
        >
          <FileCode2 className="h-3 w-3 text-emerald-700" />
          <span>SMILES/Mol</span>
        </button>

        <button
          type="button"
          onClick={toggleStereoLabels}
          title="Bật/Tắt tự gắn nhãn lập thể CIP (R)/(S) & (E)/(Z)"
          className={`rounded border px-1.5 py-0.5 text-[11px] font-bold italic transition-colors ${
            showStereoLabels
              ? 'border-indigo-400 bg-indigo-50 text-indigo-900'
              : 'border-neutral-300 bg-white text-neutral-500 hover:bg-neutral-100'
          }`}
        >
          R/S
        </button>

        <button
          type="button"
          onClick={toggleAnalysisPanel}
          title="Hiện/Ẩn bảng Analysis (CTPT, MW, Exact Mass, % nguyên tố)"
          className={`flex h-6 w-6 items-center justify-center rounded ${
            showAnalysisPanel
              ? 'bg-blue-100 text-blue-800'
              : 'text-neutral-700 hover:bg-neutral-200'
          }`}
        >
          <FlaskConical className="h-3.5 w-3.5" />
        </button>

        {/* Align + Mechanism Color + Nicknames */}
        <div className="relative flex items-center gap-1">
          <button
            type="button"
            onClick={() =>
              setOpenMenu(openMenu === 'align_quick' ? null : 'align_quick')
            }
            title="Công cụ căn chỉnh Align & Distribute sơ đồ phản ứng"
            className="flex items-center gap-1 rounded border border-neutral-300 bg-white px-1.5 py-0.5 text-[11px] font-semibold text-neutral-800 hover:bg-neutral-100"
          >
            <AlignCenterVertical className="h-3 w-3 text-indigo-700" />
            <span className="hidden xl:inline">Align</span>
          </button>

          {openMenu === 'align_quick' && (
            <div className="absolute right-0 top-full mt-1 w-72 rounded-lg border border-neutral-300 bg-white py-1.5 shadow-xl z-50">
              <div className="px-3 pb-1 text-[10px] font-bold uppercase tracking-wider text-neutral-500 border-b border-neutral-200 mb-1">
                Căn chỉnh phân tử & mũi tên phản ứng
              </div>
              {ALIGN_OPTIONS.map((opt) => (
                <button
                  key={opt.mode}
                  type="button"
                  onClick={() => {
                    alignSelection(opt.mode);
                    setOpenMenu(null);
                  }}
                  className="flex w-full items-center justify-between px-3 py-1.5 text-left text-xs text-neutral-800 hover:bg-blue-600 hover:text-white"
                >
                  <span>{opt.label}</span>
                </button>
              ))}
            </div>
          )}

          <button
            type="button"
            onClick={toggleMechanismArrowColor}
            title="Đổi màu mũi tên cơ chế: Đen ACS (#000000) / Đỏ cơ chế (#CC0000)"
            className="flex h-6 items-center gap-1 rounded border border-neutral-300 bg-white px-1.5 text-[10px] font-semibold text-neutral-700 hover:bg-neutral-100"
          >
            <span
              className="inline-block h-2.5 w-2.5 rounded-full border border-black/20"
              style={{ backgroundColor: mechanismArrowColor }}
            />
            <span>2e/1e</span>
          </button>
        </div>

        <div className="relative flex items-center gap-1">
          <button
            type="button"
            onClick={() =>
              setOpenMenu(
                openMenu === 'nicknames_quick' ? null : 'nicknames_quick'
              )
            }
            title="Bảng Nicknames hữu cơ (Ph, Ts, Boc, OTf, TMS...)"
            className={`flex items-center gap-1 rounded border px-1.5 py-0.5 text-[11px] font-semibold transition-colors ${
              activeNickname
                ? 'border-blue-600 bg-blue-100 text-blue-900'
                : 'border-neutral-300 bg-white text-neutral-800 hover:bg-neutral-100'
            }`}
          >
            <Tag className="h-3 w-3" />
            <span className="hidden lg:inline">
              {activeNickname ? `Stamp: ${activeNickname}` : 'Nicknames'}
            </span>
          </button>

          {openMenu === 'nicknames_quick' && (
            <div className="absolute right-0 top-full mt-1 w-80 rounded-lg border border-neutral-300 bg-white p-3 shadow-xl z-50">
              <div className="mb-2 flex items-center justify-between border-b border-neutral-200 pb-1.5">
                <span className="text-xs font-bold text-neutral-900">
                  Bảng Nicknames Chuẩn ChemDraw
                </span>
                {activeNickname && (
                  <button
                    type="button"
                    onClick={() => {
                      setActiveNickname(null);
                      setOpenMenu(null);
                    }}
                    className="text-[10px] font-semibold text-blue-600 hover:underline"
                  >
                    Bỏ chọn ({activeNickname})
                  </button>
                )}
              </div>
              <div className="max-h-72 space-y-2.5 overflow-y-auto pr-1">
                {groupedNicknames.map((grp) => (
                  <div key={grp.cat}>
                    <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-neutral-500">
                      {grp.title}
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {grp.items.map((def) => (
                        <button
                          key={def.symbol}
                          type="button"
                          title={def.name}
                          onClick={() => {
                            setActiveNickname(def.symbol);
                            setOpenMenu(null);
                          }}
                          className={`rounded border px-2 py-0.5 text-[11px] font-bold transition-colors ${
                            activeNickname === def.symbol
                              ? 'border-blue-600 bg-blue-600 text-white'
                              : 'border-neutral-200 bg-neutral-50 text-neutral-800 hover:border-blue-400 hover:bg-blue-50 hover:text-blue-800'
                          }`}
                        >
                          {def.symbol}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          <button
            type="button"
            onClick={() => expandLabels()}
            title="Expand Label (Ctrl+Shift+E)"
            className="flex items-center gap-1 rounded border border-neutral-300 bg-white px-1.5 py-0.5 text-[11px] font-medium text-neutral-800 hover:bg-neutral-100"
          >
            <Maximize2 className="h-3 w-3 text-blue-700" />
            <span className="hidden 2xl:inline">Expand</span>
          </button>

          <button
            type="button"
            onClick={() => contractSelectionToLabel()}
            title="Contract Label (Ctrl+Shift+C)"
            className="flex items-center gap-1 rounded border border-neutral-300 bg-white px-1.5 py-0.5 text-[11px] font-medium text-neutral-800 hover:bg-neutral-100"
          >
            <Minimize2 className="h-3 w-3 text-emerald-700" />
            <span className="hidden 2xl:inline">Contract</span>
          </button>
        </div>

        <div className="mx-0.5 h-4 w-px bg-neutral-300" />

        <button
          type="button"
          onClick={newDocument}
          title="New Document (Ctrl+N)"
          className="hidden xl:flex h-6 w-6 items-center justify-center rounded hover:bg-neutral-200 text-neutral-700"
        >
          <FilePlus2 className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={undo}
          disabled={pastCount === 0}
          title="Undo (Ctrl+Z)"
          className="flex h-6 w-6 items-center justify-center rounded hover:bg-neutral-200 text-neutral-700 disabled:opacity-35 disabled:hover:bg-transparent"
        >
          <Undo2 className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={redo}
          disabled={futureCount === 0}
          title="Redo (Ctrl+Y)"
          className="flex h-6 w-6 items-center justify-center rounded hover:bg-neutral-200 text-neutral-700 disabled:opacity-35 disabled:hover:bg-transparent"
        >
          <Redo2 className="h-3.5 w-3.5" />
        </button>

        <button
          type="button"
          onClick={() => zoomAtScreenPoint(1 / INTERACTION.ZOOM_STEP, cx, cy)}
          title="Zoom Out"
          className="hidden xl:flex h-6 w-6 items-center justify-center rounded hover:bg-neutral-200 text-neutral-700"
        >
          <ZoomOut className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={resetZoom}
          title="Reset Zoom 100%"
          className="hidden xl:block min-w-[40px] rounded px-1 py-0.5 text-center text-[11px] font-medium text-neutral-700 hover:bg-neutral-200"
        >
          {Math.round(zoom * 100)}%
        </button>
        <button
          type="button"
          onClick={() => zoomAtScreenPoint(INTERACTION.ZOOM_STEP, cx, cy)}
          title="Zoom In"
          className="hidden xl:flex h-6 w-6 items-center justify-center rounded hover:bg-neutral-200 text-neutral-700"
        >
          <ZoomIn className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={toggleValenceWarnings}
          title="Bật/Tắt cảnh báo đỏ khi sai hóa trị"
          className={`flex h-6 w-6 items-center justify-center rounded ${
            showValenceWarnings
              ? 'bg-red-100 text-red-700'
              : 'text-neutral-600 hover:bg-neutral-200'
          }`}
        >
          <AlertTriangle className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={toggleGrid}
          title="Toggle Construction Grid"
          className={`hidden lg:flex h-6 w-6 items-center justify-center rounded ${
            showGrid
              ? 'bg-blue-100 text-blue-700'
              : 'text-neutral-700 hover:bg-neutral-200'
          }`}
        >
          <Grid className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={() => centerStructure(canvasSize.width, canvasSize.height)}
          title="Center Structure"
          className="hidden lg:flex h-6 w-6 items-center justify-center rounded hover:bg-neutral-200 text-neutral-700"
        >
          <RotateCcw className="h-3.5 w-3.5" />
        </button>

        <div className="mx-0.5 h-4 w-px bg-neutral-300" />

        <button
          type="button"
          onClick={handleExportCdxml}
          title="Xuất file .cdxml chuẩn ChemDraw (Ctrl+D)"
          className="flex items-center gap-1 rounded bg-blue-700 px-2 py-1 text-[11px] font-semibold text-white hover:bg-blue-800 transition-colors"
        >
          <Download className="h-3 w-3" />
          <span>.cdxml</span>
        </button>

        <button
          type="button"
          onClick={handleExportSvg}
          title="Export ACS 1996 SVG (Ctrl+E)"
          className="flex items-center gap-1 rounded bg-neutral-900 px-2 py-1 text-[11px] font-medium text-white hover:bg-neutral-700 transition-colors"
        >
          <Download className="h-3 w-3" />
          <span>Export SVG</span>
        </button>
        <button
          type="button"
          onClick={onOpenHelp}
          title="ChemDraw Web Complete Guide"
          className="flex h-6 w-6 items-center justify-center rounded hover:bg-neutral-200 text-neutral-700"
        >
          <HelpCircle className="h-3.5 w-3.5" />
        </button>
      </div>
    </header>
  );
};
