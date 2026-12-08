import React, { useMemo } from 'react';
import { Copy, FlaskConical, X } from 'lucide-react';
import { useChemStore } from '../core/store';
import {
  computeChemicalAnalysis,
  perceiveStereochemistry,
} from '../io/analysis';

export const AnalysisPanel: React.FC = () => {
  const graph = useChemStore((s) => s.graph);
  const showAnalysisPanel = useChemStore((s) => s.showAnalysisPanel);
  const toggleAnalysisPanel = useChemStore((s) => s.toggleAnalysisPanel);
  const showToast = useChemStore((s) => s.showToast);

  const report = useMemo(() => computeChemicalAnalysis(graph), [graph]);
  const stereo = useMemo(() => perceiveStereochemistry(graph), [graph]);

  if (!showAnalysisPanel) return null;

  const atomStereoList = Object.values(stereo.atoms).map((a) => a.descriptor);
  const bondStereoList = Object.values(stereo.bonds).map((b) => b.descriptor);
  const allStereo = [...atomStereoList, ...bondStereoList];

  const handleCopyAnalCalcd = () => {
    if (!report.acsSummaryText) return;
    const fallback = () => {
      const ta = document.createElement('textarea');
      ta.value = report.acsSummaryText;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand('copy');
        showToast('Đã sao chép chuỗi Elemental Analysis chuẩn ACS');
      } catch {
        showToast('Không thể sao chép vào Clipboard');
      }
      document.body.removeChild(ta);
    };

    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(report.acsSummaryText).then(
        () => showToast('Đã sao chép chuỗi Elemental Analysis chuẩn ACS'),
        () => fallback()
      );
    } else {
      fallback();
    }
  };

  return (
    <div className="absolute right-3 top-3 w-64 rounded-lg border border-neutral-300 bg-white/95 shadow-lg backdrop-blur-sm select-none z-20 text-xs">
      <div className="flex items-center justify-between border-b border-neutral-200 bg-[#F3F4F6] px-2.5 py-1.5 rounded-t-lg">
        <div className="flex items-center gap-1.5 font-bold text-neutral-800">
          <FlaskConical className="h-3.5 w-3.5 text-blue-700" />
          <span>Analysis</span>
        </div>
        <button
          type="button"
          onClick={toggleAnalysisPanel}
          title="Đóng bảng Analysis"
          className="rounded p-0.5 text-neutral-500 hover:bg-neutral-200 hover:text-neutral-900"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      {!report.hasAtoms ? (
        <div className="p-3 text-center text-[11px] text-neutral-400">
          Chưa có cấu trúc phân tử trên trang vẽ
        </div>
      ) : (
        <div className="p-2.5 space-y-2">
          <div className="grid grid-cols-2 gap-y-1 text-[11px]">
            <span className="text-neutral-500">Formula:</span>
            <span className="text-right font-bold text-neutral-900">
              {report.formulaFormatted}
            </span>

            <span className="text-neutral-500">Mol. Weight:</span>
            <span className="text-right font-semibold text-neutral-900">
              {report.molecularWeight} g/mol
            </span>

            <span className="text-neutral-500">Exact Mass:</span>
            <span className="text-right font-mono font-semibold text-blue-900">
              {report.exactMass} Da
            </span>

            <span className="text-neutral-500">Unsaturation (DBE):</span>
            <span className="text-right font-semibold text-neutral-800">
              {report.dbe}
            </span>

            {allStereo.length > 0 && (
              <>
                <span className="text-neutral-500">Stereocenters:</span>
                <span className="text-right font-italic font-semibold text-indigo-800">
                  {allStereo.join(', ')}
                </span>
              </>
            )}
          </div>

          <div className="border-t border-neutral-200 pt-1.5">
            <div className="mb-1 flex items-center justify-between">
              <span className="text-[10px] font-bold uppercase tracking-wider text-neutral-500">
                Elemental Analysis (%)
              </span>
              {report.acsSummaryText && (
                <button
                  type="button"
                  onClick={handleCopyAnalCalcd}
                  title="Copy chuẩn ACS: Anal. Calcd for..."
                  className="flex items-center gap-1 rounded border border-neutral-200 bg-neutral-50 px-1.5 py-0.5 text-[10px] font-semibold text-neutral-700 hover:border-blue-400 hover:bg-blue-50 hover:text-blue-800"
                >
                  <Copy className="h-2.5 w-2.5" />
                  <span>Copy ACS</span>
                </button>
              )}
            </div>

            <div className="space-y-1">
              {report.elements.map((item) => (
                <div key={item.element} className="text-[11px]">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-neutral-800">
                      {item.element}{' '}
                      <span className="font-normal text-neutral-400">
                        (×{item.count})
                      </span>
                    </span>
                    <span className="font-mono font-medium text-neutral-900">
                      {item.percentage.toFixed(2)}%
                    </span>
                  </div>
                  <div className="mt-0.5 h-1 w-full overflow-hidden rounded-full bg-neutral-100">
                    <div
                      className="h-full rounded-full bg-neutral-800"
                      style={{
                        width: `${Math.min(100, Math.max(2, item.percentage))}%`,
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
