import React, { useMemo } from 'react';
import { INTERACTION, TOOL_METADATA } from '../core/constants';
import { useChemStore } from '../core/store';
import { ToolType } from '../core/types';
import {
  computeGraphHillFormula,
  validateGraphValence,
} from '../engine/chemistry';

interface StatusBarProps {
  canvasSize: { width: number; height: number };
}

function getToolHint(tool: ToolType, activeNickname: string | null): string {
  if (tool === 'text' && activeNickname) {
    return `Đang đóng dấu Nickname "${activeNickname}" • Click vào đỉnh để gán • Ctrl+Shift+E để Expand`;
  }
  const cat = TOOL_METADATA[tool].category;
  if (tool === 'marquee') {
    return 'Kéo điểm neo hình thoi để chỉnh độ cong mũi tên Bezier • Ctrl+Shift+A căn thẳng hàng sơ đồ phản ứng';
  }
  if (tool === 'eraser') {
    return 'Click xóa nguyên tử, liên kết, mũi tên phản ứng/cơ chế, điện tích hoặc dấu ngoặc';
  }
  if (cat === 'reaction_arrow') {
    return 'Click đặt mũi tên ngang 100px hoặc kéo bắt góc 15° (giữ Shift xoay tự do)';
  }
  if (cat === 'mechanism_arrow') {
    return 'Kéo từ nguồn electron (cặp e, liên kết, đỉnh) tới tâm nhận • Kéo điểm neo giữa để bẻ độ cong Bezier';
  }
  if (cat === 'symbol') {
    return 'Click vào đỉnh để tự đặt vào góc trống VSEPR • Giữ kéo quanh đỉnh để xoay hướng cặp e / điện tích';
  }
  if (cat === 'bracket') {
    return 'Kéo khung bao quanh phức chất, trạng thái chuyển tiếp hoặc mắt xích polymer • Nhấp đúp để sửa chỉ số n / ‡ / +';
  }
  if (tool === 'acyclic_chain') {
    return 'Kéo chuột vẽ nhanh mạch carbon zigzag 120° với bộ đếm số C trực tiếp';
  }
  if (tool === 'text') {
    return 'Click đỉnh nhập nhãn/Nickname • Click ngoặc vuông/polymer để đổi chỉ số (n, m, +, ‡)';
  }
  if (cat === 'ring') {
    return 'Click vùng trống đặt vòng • Click đỉnh gắn Spiro • Click liên kết ghép cạnh Fused Ring';
  }
  return 'Hover đỉnh nhấn c,o,n,s,f,p,l,b,1,2,3,a,6 • Hover cạnh nhấn 1,2,3,w,h,a,6 chuẩn 1:1 ChemDraw';
}

export const StatusBar: React.FC<StatusBarProps> = ({ canvasSize }) => {
  const activeTool = useChemStore((s) => s.activeTool);
  const activeNickname = useChemStore((s) => s.activeNickname);
  const graph = useChemStore((s) => s.graph);
  const zoom = useChemStore((s) => s.viewport.zoom);
  const selection = useChemStore((s) => s.selection);
  const showValenceWarnings = useChemStore((s) => s.showValenceWarnings);
  const zoomAtScreenPoint = useChemStore((s) => s.zoomAtScreenPoint);
  const resetZoom = useChemStore((s) => s.resetZoom);

  const atomCount = Object.keys(graph.atoms).length;
  const bondCount = Object.keys(graph.bonds).length;
  const arrowCount =
    Object.keys(graph.reactionArrows || {}).length +
    Object.keys(graph.mechanismArrows || {}).length;

  const { formula, mw } = useMemo(() => computeGraphHillFormula(graph), [graph]);
  const valenceErrors = useMemo(() => validateGraphValence(graph), [graph]);
  const errorCount = Object.keys(valenceErrors).length;

  const selectedCount =
    selection.atomIds.length +
    selection.reactionArrowIds.length +
    selection.mechanismArrowIds.length +
    selection.bracketIds.length;

  const cx = canvasSize.width / 2 || 450;
  const cy = canvasSize.height / 2 || 300;

  return (
    <footer className="flex h-7 w-full shrink-0 items-center justify-between border-t border-neutral-300 bg-[#F3F4F6] px-3 text-[11px] text-neutral-700 select-none z-20">
      <div className="flex items-center gap-2.5 overflow-hidden">
        <span className="font-semibold text-neutral-900 whitespace-nowrap">
          {TOOL_METADATA[activeTool].label}
        </span>
        <span className="hidden lg:inline text-neutral-400">|</span>
        <span className="hidden lg:inline truncate text-neutral-600">
          {getToolHint(activeTool, activeNickname)}
        </span>
      </div>

      <div className="flex items-center gap-2.5 whitespace-nowrap">
        {showValenceWarnings && atomCount > 0 && (
          errorCount > 0 ? (
            <span className="rounded bg-red-100 border border-red-300 px-1.5 py-0.5 font-semibold text-red-700">
              ⚠ {errorCount} lỗi hóa trị
            </span>
          ) : (
            <span className="hidden sm:inline rounded bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 font-medium text-emerald-700">
              ✓ Hóa trị chuẩn
            </span>
          )
        )}

        {selectedCount > 0 && (
          <span className="rounded bg-blue-100 px-1.5 py-0.5 font-medium text-blue-800">
            Chọn: {selectedCount}
          </span>
        )}

        <div className="hidden md:flex items-center gap-1.5 text-neutral-700">
          <span>
            CTPT: <strong className="font-semibold text-neutral-900">{formula}</strong>
          </span>
          {mw !== '—' && atomCount > 0 && (
            <span className="text-neutral-500">({mw} g/mol)</span>
          )}
        </div>

        <span className="text-neutral-300">|</span>

        <span>
          Atoms: <strong className="text-neutral-900">{atomCount}</strong>
        </span>
        <span>
          Bonds: <strong className="text-neutral-900">{bondCount}</strong>
        </span>
        {arrowCount > 0 && (
          <span className="hidden sm:inline">
            Arrows: <strong className="text-neutral-900">{arrowCount}</strong>
          </span>
        )}

        <span className="text-neutral-300">|</span>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => zoomAtScreenPoint(1 / INTERACTION.ZOOM_STEP, cx, cy)}
            className="flex h-4 w-4 items-center justify-center rounded hover:bg-neutral-300 font-bold"
            title="Zoom Out"
          >
            −
          </button>
          <button
            type="button"
            onClick={resetZoom}
            className="min-w-[40px] rounded px-1 text-center font-semibold text-neutral-900 hover:bg-neutral-200"
            title="Reset Zoom 100%"
          >
            {Math.round(zoom * 100)}%
          </button>
          <button
            type="button"
            onClick={() => zoomAtScreenPoint(INTERACTION.ZOOM_STEP, cx, cy)}
            className="flex h-4 w-4 items-center justify-center rounded hover:bg-neutral-300 font-bold"
            title="Zoom In"
          >
            +
          </button>
        </div>
      </div>
    </footer>
  );
};
