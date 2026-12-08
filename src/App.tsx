import { useEffect, useState } from 'react';
import { Maximize2, Minimize2, X } from 'lucide-react';
import { ACS_1996, INTERACTION } from './core/constants';
import { useChemStore } from './core/store';
import { ToolType } from './core/types';
import { NICKNAME_DEFINITIONS } from './engine/chemistry';
import { exportGraphToACSSvg } from './engine/geometry';
import {
  copySvgStringToWord,
  downloadPngForWord,
  extractSelectedGraph,
} from './utils/copyToWord';
import { exportGraphToCDXML } from './io/cdxml';
import {
  ensureOpenChemLibLoaded,
  exportGraphToSmiles,
} from './io/ocl';
import { Canvas } from './components/Canvas';
import { ChemIOModal } from './components/ChemIOModal';
import { MenuBar } from './components/MenuBar';
import { StatusBar } from './components/StatusBar';
import { Toolbar } from './components/Toolbar';

export function App() {
  const [helpOpen, setHelpOpen] = useState(false);
  const [nicknamesModalOpen, setNicknamesModalOpen] = useState(false);
  const [chemIOState, setChemIOState] = useState<{
    open: boolean;
    tab: 'smiles' | 'molfile' | 'cdxml';
  }>({ open: false, tab: 'smiles' });
  const [canvasSize, setCanvasSize] = useState({ width: 960, height: 640 });

  const graph = useChemStore((s) => s.graph);
  const showTerminalMethyls = useChemStore((s) => s.showTerminalMethyls);
  const showStereoLabels = useChemStore((s) => s.showStereoLabels);
  const toastMessage = useChemStore((s) => s.toastMessage);
  const showToast = useChemStore((s) => s.showToast);

  const undo = useChemStore((s) => s.undo);
  const redo = useChemStore((s) => s.redo);
  const selectAll = useChemStore((s) => s.selectAll);
  const deleteSelection = useChemStore((s) => s.deleteSelection);
  const clearSelection = useChemStore((s) => s.clearSelection);
  const newDocument = useChemStore((s) => s.newDocument);
  const cleanUpStructure = useChemStore((s) => s.cleanUpStructure);
  const importFromSmiles = useChemStore((s) => s.importFromSmiles);
  const importFromMolfile = useChemStore((s) => s.importFromMolfile);
  const setActiveTool = useChemStore((s) => s.setActiveTool);
  const setActiveNickname = useChemStore((s) => s.setActiveNickname);
  const expandLabels = useChemStore((s) => s.expandLabels);
  const contractSelectionToLabel = useChemStore(
    (s) => s.contractSelectionToLabel
  );
  const alignSelection = useChemStore((s) => s.alignSelection);
  const zoomAtScreenPoint = useChemStore((s) => s.zoomAtScreenPoint);
  const resetZoom = useChemStore((s) => s.resetZoom);

  useEffect(() => {
    ensureOpenChemLibLoaded();
  }, []);

  useEffect(() => {
    if (!toastMessage) return;
    const timer = window.setTimeout(() => showToast(null), 3000);
    return () => window.clearTimeout(timer);
  }, [toastMessage, showToast]);

  /**
   * Hỗ trợ Ctrl+V dán trực tiếp chuỗi SMILES hoặc khối MDL Molfile V2000 ngay trên khung vẽ.
   */
  useEffect(() => {
    const handleGlobalPaste = (e: ClipboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      const pasted = e.clipboardData?.getData('text/plain')?.trim();
      if (!pasted) return;

      if (pasted.includes('V2000')) {
        if (importFromMolfile(pasted)) {
          e.preventDefault();
        }
        return;
      }

      if (!/\s/.test(pasted) && pasted.length >= 2 && pasted.length <= 400) {
        if (importFromSmiles(pasted)) {
          e.preventDefault();
        }
      }
    };

    window.addEventListener('paste', handleGlobalPaste);
    return () => window.removeEventListener('paste', handleGlobalPaste);
  }, [importFromMolfile, importFromSmiles]);

  useEffect(() => {
    const handleGlobalShortcuts = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;

      const isMod = e.ctrlKey || e.metaKey;

      if (isMod && e.shiftKey && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        cleanUpStructure();
        return;
      }

      if (isMod && e.shiftKey && e.key.toLowerCase() === 'm') {
        e.preventDefault();
        setChemIOState({ open: true, tab: 'smiles' });
        return;
      }

      if (isMod && e.shiftKey && e.key.toLowerCase() === 's') {
        e.preventDefault();
        const smi = exportGraphToSmiles(graph);
        if (smi && navigator.clipboard?.writeText) {
          navigator.clipboard.writeText(smi).then(
            () => showToast(`Đã sao chép SMILES: ${smi}`),
            () => setChemIOState({ open: true, tab: 'smiles' })
          );
        } else {
          setChemIOState({ open: true, tab: 'smiles' });
        }
        return;
      }

      if (isMod && !e.shiftKey && e.key.toLowerCase() === 'd') {
        e.preventDefault();
        const cdxml = exportGraphToCDXML(graph, showStereoLabels);
        const blob = new Blob([cdxml], { type: 'application/xml;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'chemdraw-acs1996.cdxml';
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
        showToast('Đã xuất file ChemDraw .cdxml chuẩn ACS Document 1996');
        return;
      }

      if (isMod && e.shiftKey && e.key.toLowerCase() === 'e') {
        e.preventDefault();
        expandLabels();
        return;
      }

      if (isMod && e.shiftKey && e.key.toLowerCase() === 'c') {
        e.preventDefault();
        contractSelectionToLabel();
        return;
      }

      if (isMod && e.shiftKey && e.key.toLowerCase() === 'a') {
        e.preventDefault();
        alignSelection('center_y');
        return;
      }

      if (isMod && e.shiftKey && e.key.toLowerCase() === 'd') {
        e.preventDefault();
        alignSelection('distribute_x');
        return;
      }

      if (isMod && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) {
          redo();
        } else {
          undo();
        }
        return;
      }

      if (isMod && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        redo();
        return;
      }

      if (isMod && !e.shiftKey && e.key.toLowerCase() === 'a') {
        e.preventDefault();
        selectAll();
        return;
      }

      if (isMod && e.key.toLowerCase() === 'n') {
        e.preventDefault();
        newDocument();
        return;
      }

      if (isMod && !e.shiftKey && e.key.toLowerCase() === 'c') {
        e.preventDefault();
        const {
          graph: latestGraph,
          selection: latestSelection,
          showTerminalMethyls: latestShowMethyls,
        } = useChemStore.getState();
        const { graph: targetGraph, isPartial } = extractSelectedGraph(
          latestGraph,
          latestSelection
        );
        const svgContent = exportGraphToACSSvg(targetGraph, latestShowMethyls);
        copySvgStringToWord(svgContent, 5).then(
          () =>
            showToast(
              isPartial
                ? 'Đã copy vùng đang chọn (ACS 1996) — nhấn Ctrl+V vào Word'
                : 'Đã copy toàn bộ bảng vẽ (ACS 1996) — nhấn Ctrl+V vào Word'
            ),
          (err) => showToast(err instanceof Error ? err.message : 'Lỗi copy ảnh')
        );
        return;
      }
if (isMod && !e.shiftKey && e.key.toLowerCase() === 's') {
        e.preventDefault();
        const {
          graph: latestGraph,
          selection: latestSelection,
          showTerminalMethyls: latestShowMethyls,
        } = useChemStore.getState();
        const { graph: targetGraph, isPartial } = extractSelectedGraph(
          latestGraph,
          latestSelection
        );
        const svgContent = exportGraphToACSSvg(targetGraph, latestShowMethyls);
        downloadPngForWord(svgContent, 600).then(
          () =>
            showToast(
              isPartial
                ? 'Đã tải PNG 600 DPI vùng chọn — kéo thẳng vào Word 1:1 siêu nét'
                : 'Đã tải PNG 600 DPI — kéo thẳng vào Word 1:1 siêu nét'
            ),
          (err) => showToast(err instanceof Error ? err.message : 'Lỗi tải PNG')
        );
        return;
      }
      if (isMod && !e.shiftKey && e.key.toLowerCase() === 'e') {
        e.preventDefault();
        const svgContent = exportGraphToACSSvg(graph, showTerminalMethyls);
        const blob = new Blob([svgContent], {
          type: 'image/svg+xml;charset=utf-8',
        });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'chemdraw-acs1996.svg';
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
        showToast('Đã xuất file Vector SVG chuẩn ACS Document 1996');
        return;
      }

      if (isMod && (e.key === '=' || e.key === '+')) {
        e.preventDefault();
        zoomAtScreenPoint(
          INTERACTION.ZOOM_STEP,
          canvasSize.width / 2,
          canvasSize.height / 2
        );
        return;
      }

      if (isMod && e.key === '-') {
        e.preventDefault();
        zoomAtScreenPoint(
          1 / INTERACTION.ZOOM_STEP,
          canvasSize.width / 2,
          canvasSize.height / 2
        );
        return;
      }

      if (isMod && e.key === '0') {
        e.preventDefault();
        resetZoom();
        return;
      }

      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        deleteSelection();
        return;
      }

      if (e.key === 'Escape') {
        if (helpOpen) {
          setHelpOpen(false);
        } else if (nicknamesModalOpen) {
          setNicknamesModalOpen(false);
        } else if (chemIOState.open) {
          setChemIOState({ ...chemIOState, open: false });
        } else {
          setActiveNickname(null);
          clearSelection();
          setActiveTool('marquee');
        }
        return;
      }

      if (e.altKey && !isMod) {
        const altToolMap: Record<string, ToolType> = {
          '3': 'ring_3',
          '4': 'ring_4',
          '5': 'ring_5',
          '6': 'ring_6',
          '7': 'ring_7',
          '8': 'ring_8',
          d: 'ring_cyclopentadiene',
          b: 'ring_benzene',
          c: 'ring_chair',
          f: 'ring_chair_flip',
          r: 'arrow_straight',
          e: 'arrow_equilibrium',
          s: 'arrow_resonance',
          y: 'arrow_retrosynthesis',
          m: 'mech_2e',
          h: 'mech_1e',
          '=': 'sym_plus',
          '-': 'sym_minus',
          '.': 'sym_radical',
          l: 'sym_lone_pair',
          '[': 'bracket_square',
          ']': 'bracket_polymer',
        };
        const mapped = altToolMap[e.key.toLowerCase()];
        if (mapped) {
          e.preventDefault();
          setActiveTool(mapped);
          return;
        }
      }

      if (!isMod && !e.altKey) {
        const keyMap: Record<string, ToolType> = {
          '1': 'marquee',
          m: 'marquee',
          '2': 'eraser',
          x: 'eraser',
          '3': 'bond_single',
          '4': 'bond_double',
          '5': 'bond_triple',
          '6': 'bond_wedged',
          '7': 'bond_hashed',
          '8': 'bond_wavy',
          '9': 'acyclic_chain',
          '0': 'text',
          t: 'text',
        };
        const mappedTool = keyMap[e.key.toLowerCase()];
        if (mappedTool) {
          setActiveTool(mappedTool);
        }
      }
    };

    window.addEventListener('keydown', handleGlobalShortcuts);
    return () => window.removeEventListener('keydown', handleGlobalShortcuts);
  }, [
    alignSelection,
    canvasSize.height,
    canvasSize.width,
    chemIOState,
    cleanUpStructure,
    clearSelection,
    contractSelectionToLabel,
    deleteSelection,
    expandLabels,
    graph,
    helpOpen,
    newDocument,
    nicknamesModalOpen,
    redo,
    resetZoom,
    selectAll,
    setActiveNickname,
    setActiveTool,
    showStereoLabels,
    showTerminalMethyls,
    showToast,
    undo,
    zoomAtScreenPoint,
  ]);

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-neutral-100 text-neutral-900 font-sans">
      <MenuBar
        onOpenHelp={() => setHelpOpen(true)}
        onOpenNicknamesModal={() => setNicknamesModalOpen(true)}
        onOpenChemIO={(tab) => setChemIOState({ open: true, tab })}
        canvasSize={canvasSize}
      />

      <div className="relative flex flex-1 overflow-hidden">
        <Toolbar />
        <Canvas onResizeCanvas={setCanvasSize} />

        {toastMessage && (
          <div className="pointer-events-none absolute bottom-4 right-4 rounded-md border border-neutral-800 bg-neutral-900/95 px-3.5 py-2 text-xs font-medium text-white shadow-lg z-40">
            {toastMessage}
          </div>
        )}
      </div>

      <StatusBar canvasSize={canvasSize} />

      <ChemIOModal
        isOpen={chemIOState.open}
        initialTab={chemIOState.tab}
        onClose={() => setChemIOState({ ...chemIOState, open: false })}
      />

      {/* Modal 1: Complete Guide Phases 1–4 */}
      {helpOpen && (
        <div
          onClick={() => setHelpOpen(false)}
          className="fixed inset-0 flex items-center justify-center bg-black/40 p-4 z-50"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="max-h-[88vh] w-full max-w-2xl overflow-y-auto rounded-xl border border-neutral-300 bg-white p-5 shadow-2xl"
          >
            <div className="mb-3 flex items-center justify-between border-b border-neutral-200 pb-2.5">
              <div>
                <h2 className="text-sm font-bold text-neutral-900">
                  ChemDraw Web (Phases 1–4) — Chuẩn ACS Document 1996 & OpenChemLib
                </h2>
                <p className="text-xs text-neutral-500">
                  Độ dài liên kết {ACS_1996.BOND_LENGTH}px (14.40pt CDXML) • Nét {ACS_1996.LINE_WIDTH}px (0.60pt) • Wedge {ACS_1996.WEDGE_WIDTH}px (2.00pt)
                </p>
              </div>
              <button
                type="button"
                onClick={() => setHelpOpen(false)}
                className="rounded p-1 text-neutral-500 hover:bg-neutral-100 hover:text-neutral-900"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-xs">
              <div className="rounded-lg border border-blue-200 bg-blue-50/50 p-3">
                <div className="mb-1.5 font-bold text-blue-950">
                  Phase 1–2: Hotkeys 1:1 & Nicknames
                </div>
                <ul className="space-y-1 text-neutral-800">
                  <li>• <strong>Hover đỉnh + c,o,n,s,p,f,l,b,i:</strong> Gán dị tố & tự tính H ẩn</li>
                  <li>• <strong>Hover đỉnh + m,e,t / Shift+P,B,O,T:</strong> Me, Et, Ts / Ph, Boc, OTf, TMS</li>
                  <li>• <strong>Hover đỉnh/cạnh + 1,2,3,w,d,a,6:</strong> Sprout liên kết & ghép vòng</li>
                  <li>• <strong>Ctrl+Shift+E / C:</strong> Expand / Contract Nickname Label</li>
                </ul>
              </div>

              <div className="rounded-lg border border-emerald-200 bg-emerald-50/40 p-3">
                <div className="mb-1.5 font-bold text-emerald-950">
                  Phase 3–4: Cơ chế, SMILES/V2000, CIP & CDXML
                </div>
                <ul className="space-y-1 text-neutral-800">
                  <li>• <strong>Ctrl+C:</strong> Copy ảnh nét cao (ACS 1996) dán trực tiếp vào Word</li>
                  <li>• <strong>Ctrl+V / Ctrl+Shift+M:</strong> Dán trực tiếp SMILES hoặc Molfile V2000</li>
                  <li>• <strong>Ctrl+Shift+K:</strong> <strong>Clean Up Structure</strong> (OpenChemLib / 2D)</li>
                  <li>• <strong>Nhãn CIP R/S & E/Z:</strong> Tự nhận diện tâm bất đối & anken</li>
                  <li>• <strong>Ctrl+D / .cdxml:</strong> Xuất file <strong>.cdxml</strong> chuẩn ChemDraw 22.0</li>
                  <li>• <strong>Ctrl+Shift+A / D:</strong> Align & Distribute sơ đồ phản ứng</li>
                </ul>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal 2: Nicknames Dictionary */}
      {nicknamesModalOpen && (
        <div
          onClick={() => setNicknamesModalOpen(false)}
          className="fixed inset-0 flex items-center justify-center bg-black/40 p-4 z-50"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="max-h-[88vh] w-full max-w-2xl overflow-y-auto rounded-xl border border-neutral-300 bg-white p-5 shadow-2xl"
          >
            <div className="mb-3 flex items-center justify-between border-b border-neutral-200 pb-2.5">
              <div>
                <h2 className="text-sm font-bold text-neutral-900">
                  Bảng Nicknames Nhóm Chức & Nhóm Bảo Vệ Chuẩn ChemDraw
                </h2>
                <p className="text-xs text-neutral-500">
                  Click một Nickname để đóng dấu lên đỉnh (hoặc áp dụng cho vùng chọn), hỗ trợ Expand & Contract hai chiều
                </p>
              </div>
              <button
                type="button"
                onClick={() => setNicknamesModalOpen(false)}
                className="rounded p-1 text-neutral-500 hover:bg-neutral-100 hover:text-neutral-900"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mb-3 flex flex-wrap items-center gap-2 rounded-lg border border-neutral-200 bg-neutral-50 p-2.5 text-xs">
              <button
                type="button"
                onClick={() => {
                  expandLabels();
                  setNicknamesModalOpen(false);
                }}
                className="flex items-center gap-1.5 rounded bg-blue-600 px-3 py-1.5 font-semibold text-white hover:bg-blue-700"
              >
                <Maximize2 className="h-3.5 w-3.5" />
                <span>Expand Label (Ctrl+Shift+E)</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  contractSelectionToLabel();
                  setNicknamesModalOpen(false);
                }}
                className="flex items-center gap-1.5 rounded bg-emerald-600 px-3 py-1.5 font-semibold text-white hover:bg-emerald-700"
              >
                <Minimize2 className="h-3.5 w-3.5" />
                <span>Contract Selection (Ctrl+Shift+C)</span>
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
              {Object.values(NICKNAME_DEFINITIONS).map((def) => (
                <button
                  key={def.symbol}
                  type="button"
                  onClick={() => {
                    setActiveNickname(def.symbol);
                    setNicknamesModalOpen(false);
                  }}
                  className="flex flex-col items-start rounded-lg border border-neutral-200 p-2 text-left hover:border-blue-500 hover:bg-blue-50 transition-colors"
                >
                  <div className="flex w-full items-center justify-between">
                    <span className="font-bold text-blue-900 text-sm">
                      {def.symbol}
                    </span>
                    {def.reversedSymbol !== def.symbol && (
                      <span className="rounded bg-neutral-100 px-1.5 py-0.5 text-[10px] text-neutral-600">
                        ↔ {def.reversedSymbol}
                      </span>
                    )}
                  </div>
                  <span className="mt-0.5 text-[11px] text-neutral-600">
                    {def.name}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default App;
