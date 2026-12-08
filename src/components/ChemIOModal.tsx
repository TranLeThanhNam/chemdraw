import React, { useEffect, useMemo, useState } from 'react';
import { Check, Copy, Download, FileCode2, Upload, X } from 'lucide-react';
import { useChemStore } from '../core/store';
import { exportGraphToCDXML } from '../io/cdxml';
import { exportGraphToMolfileV2000 } from '../io/molfile';
import { exportGraphToSmiles, isOpenChemLibReady } from '../io/ocl';

interface ChemIOModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialTab?: 'smiles' | 'molfile' | 'cdxml';
}

const SMILES_PRESETS: Array<{ name: string; smiles: string }> = [
  { name: 'Caffeine', smiles: 'Cn1cnc2c1c(=O)n(C)c(=O)n2C' },
  { name: 'Paracetamol', smiles: 'CC(=O)Nc1ccc(O)cc1' },
  { name: '(E)-Cinnamic acid', smiles: 'O=C(O)C=Cc1ccccc1' },
  { name: 'Salicylic acid', smiles: 'O=C(O)c1ccccc1O' },
  { name: 'Penicillin Core', smiles: 'CC1(C)SC2C(NC(=O)Cc3ccccc3)C(=O)N2C1C(=O)O' },
];

export const ChemIOModal: React.FC<ChemIOModalProps> = ({
  isOpen,
  onClose,
  initialTab = 'smiles',
}) => {
  const [tab, setTab] = useState<'smiles' | 'molfile' | 'cdxml'>(initialTab);
  const [smilesInput, setSmilesInput] = useState('');
  const [molfileInput, setMolfileInput] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedFlag, setCopiedFlag] = useState(false);

  const graph = useChemStore((s) => s.graph);
  const showStereoLabels = useChemStore((s) => s.showStereoLabels);
  const importFromSmiles = useChemStore((s) => s.importFromSmiles);
  const importFromMolfile = useChemStore((s) => s.importFromMolfile);
  const showToast = useChemStore((s) => s.showToast);

  useEffect(() => {
    if (isOpen) {
      setTab(initialTab);
      setErrorMsg(null);
    }
  }, [initialTab, isOpen]);

  const currentSmiles = useMemo(
    () => (isOpen ? exportGraphToSmiles(graph) : ''),
    [graph, isOpen]
  );
  const currentMolfile = useMemo(
    () => (isOpen ? exportGraphToMolfileV2000(graph) : ''),
    [graph, isOpen]
  );
  const currentCdxml = useMemo(
    () => (isOpen ? exportGraphToCDXML(graph, showStereoLabels) : ''),
    [graph, isOpen, showStereoLabels]
  );

  useEffect(() => {
    if (isOpen) {
      setSmilesInput(currentSmiles);
      setMolfileInput(currentMolfile);
    }
  }, [currentMolfile, currentSmiles, isOpen]);

  if (!isOpen) return null;

  const copyText = (text: string, label: string) => {
    const fallback = () => {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand('copy');
        setCopiedFlag(true);
        window.setTimeout(() => setCopiedFlag(false), 1600);
        showToast(`Đã sao chép ${label} vào Clipboard`);
      } catch {
        showToast('Không thể truy cập Clipboard');
      }
      document.body.removeChild(ta);
    };

    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(
        () => {
          setCopiedFlag(true);
          window.setTimeout(() => setCopiedFlag(false), 1600);
          showToast(`Đã sao chép ${label} vào Clipboard`);
        },
        () => fallback()
      );
    } else {
      fallback();
    }
  };

  const downloadFile = (content: string, filename: string, mime: string) => {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    showToast(`Đã tải xuống tệp ${filename}`);
  };

  const handleLoadSmiles = () => {
    setErrorMsg(null);
    const ok = importFromSmiles(smilesInput);
    if (ok) {
      onClose();
    } else {
      setErrorMsg('Chuỗi SMILES không hợp lệ. Vui lòng kiểm tra cú pháp.');
    }
  };

  const handleLoadMolfile = () => {
    setErrorMsg(null);
    const ok = importFromMolfile(molfileInput);
    if (ok) {
      onClose();
    } else {
      setErrorMsg('Molfile V2000 không đúng định dạng chuẩn MDL V2000.');
    }
  };

  const oclReady = isOpenChemLibReady();

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 flex items-center justify-center bg-black/40 p-4 z-50"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-neutral-300 bg-white shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-neutral-200 bg-[#F3F4F6] px-4 py-3">
          <div className="flex items-center gap-2">
            <FileCode2 className="h-4 w-4 text-blue-700" />
            <div>
              <h2 className="text-sm font-bold text-neutral-900">
                Chemical Exchange — SMILES • Molfile V2000 • ChemDraw .cdxml
              </h2>
              <p className="text-[11px] text-neutral-500">
                Hỗ trợ dán trực tiếp <kbd className="rounded bg-neutral-200 px-1">Ctrl+V</kbd> chuỗi SMILES hoặc khối V2000 ngay trên khung vẽ
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span
              className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                oclReady
                  ? 'bg-emerald-100 text-emerald-800'
                  : 'bg-blue-100 text-blue-800'
              }`}
            >
              {oclReady ? 'OpenChemLib 8.18 Active' : 'Native Cheminformatics'}
            </span>
            <button
              type="button"
              onClick={onClose}
              className="rounded p-1 text-neutral-500 hover:bg-neutral-200 hover:text-neutral-900"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="flex border-b border-neutral-200 bg-neutral-50 px-4 pt-2 gap-1 text-xs">
          <button
            type="button"
            onClick={() => {
              setTab('smiles');
              setErrorMsg(null);
            }}
            className={`rounded-t-md border border-b-0 px-3.5 py-1.5 font-semibold transition-colors ${
              tab === 'smiles'
                ? 'border-neutral-300 bg-white text-blue-700'
                : 'border-transparent text-neutral-600 hover:text-neutral-900'
            }`}
          >
            SMILES (Copy / Paste)
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('molfile');
              setErrorMsg(null);
            }}
            className={`rounded-t-md border border-b-0 px-3.5 py-1.5 font-semibold transition-colors ${
              tab === 'molfile'
                ? 'border-neutral-300 bg-white text-blue-700'
                : 'border-transparent text-neutral-600 hover:text-neutral-900'
            }`}
          >
            MDL Molfile V2000
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('cdxml');
              setErrorMsg(null);
            }}
            className={`rounded-t-md border border-b-0 px-3.5 py-1.5 font-semibold transition-colors ${
              tab === 'cdxml'
                ? 'border-neutral-300 bg-white text-blue-700'
                : 'border-transparent text-neutral-600 hover:text-neutral-900'
            }`}
          >
            ChemDraw (.cdxml)
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 text-xs space-y-3">
          {errorMsg && (
            <div className="rounded-md border border-red-300 bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
              ⚠ {errorMsg}
            </div>
          )}

          {tab === 'smiles' && (
            <div className="space-y-3">
              <div>
                <label className="mb-1 block font-semibold text-neutral-700">
                  Chuỗi SMILES hiện tại / Nhập SMILES mới để dựng cấu trúc 2D:
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={smilesInput}
                    onChange={(e) => setSmilesInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleLoadSmiles();
                    }}
                    placeholder="VD: CC(=O)Oc1ccccc1C(=O)O"
                    className="flex-1 rounded-md border border-neutral-300 px-3 py-2 font-mono text-xs text-neutral-900 focus:border-blue-600 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => copyText(currentSmiles, 'SMILES')}
                    className="flex items-center gap-1.5 rounded-md border border-neutral-300 bg-neutral-50 px-3 py-2 font-semibold text-neutral-800 hover:bg-neutral-100"
                  >
                    {copiedFlag ? (
                      <Check className="h-3.5 w-3.5 text-emerald-600" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    <span>Copy SMILES</span>
                  </button>
                </div>
              </div>

              <div>
                <div className="mb-1.5 text-[11px] font-semibold text-neutral-500">
                  Mẫu SMILES thử nhanh:
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {SMILES_PRESETS.map((preset) => (
                    <button
                      key={preset.name}
                      type="button"
                      onClick={() => setSmilesInput(preset.smiles)}
                      className="rounded-md border border-neutral-200 bg-neutral-50 px-2.5 py-1 text-[11px] font-medium text-neutral-800 hover:border-blue-400 hover:bg-blue-50 hover:text-blue-800"
                    >
                      {preset.name}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex justify-end pt-2">
                <button
                  type="button"
                  onClick={handleLoadSmiles}
                  className="flex items-center gap-1.5 rounded-md bg-blue-600 px-4 py-2 font-semibold text-white hover:bg-blue-700"
                >
                  <Upload className="h-3.5 w-3.5" />
                  <span>Dựng cấu trúc từ SMILES lên Canvas</span>
                </button>
              </div>
            </div>
          )}

          {tab === 'molfile' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-neutral-700">
                  Khối dữ liệu MDL Molfile V2000 (Tương thích ChemDraw / SciFinder / RDKit):
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => copyText(molfileInput, 'Molfile V2000')}
                    className="flex items-center gap-1 rounded border border-neutral-300 bg-neutral-50 px-2.5 py-1 font-semibold text-neutral-800 hover:bg-neutral-100"
                  >
                    <Copy className="h-3 w-3" />
                    <span>Copy V2000</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      downloadFile(
                        currentMolfile,
                        'chemdraw-structure.mol',
                        'chemical/x-mdl-molfile;charset=utf-8'
                      )
                    }
                    className="flex items-center gap-1 rounded border border-neutral-300 bg-neutral-50 px-2.5 py-1 font-semibold text-neutral-800 hover:bg-neutral-100"
                  >
                    <Download className="h-3 w-3" />
                    <span>Tải file .mol</span>
                  </button>
                </div>
              </div>

              <textarea
                rows={11}
                value={molfileInput}
                onChange={(e) => setMolfileInput(e.target.value)}
                spellCheck={false}
                className="w-full rounded-md border border-neutral-300 bg-neutral-950 p-3 font-mono text-[11px] leading-relaxed text-emerald-300 focus:border-blue-600 focus:outline-none"
              />

              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={handleLoadMolfile}
                  className="flex items-center gap-1.5 rounded-md bg-blue-600 px-4 py-2 font-semibold text-white hover:bg-blue-700"
                >
                  <Upload className="h-3.5 w-3.5" />
                  <span>Nạp Molfile V2000 lên Canvas</span>
                </button>
              </div>
            </div>
          )}

          {tab === 'cdxml' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-neutral-700">
                  Mã nguồn ChemDraw XML (.cdxml — Chuẩn ACS Document 1996, BondLength 14.40pt):
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => copyText(currentCdxml, 'ChemDraw CDXML')}
                    className="flex items-center gap-1 rounded border border-neutral-300 bg-neutral-50 px-2.5 py-1 font-semibold text-neutral-800 hover:bg-neutral-100"
                  >
                    <Copy className="h-3 w-3" />
                    <span>Copy .cdxml</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      downloadFile(
                        currentCdxml,
                        'chemdraw-acs1996.cdxml',
                        'application/xml;charset=utf-8'
                      )
                    }
                    className="flex items-center gap-1.5 rounded bg-neutral-900 px-3 py-1 font-semibold text-white hover:bg-neutral-700"
                  >
                    <Download className="h-3 w-3" />
                    <span>Tải file .cdxml</span>
                  </button>
                </div>
              </div>

              <textarea
                rows={12}
                readOnly
                value={currentCdxml}
                spellCheck={false}
                className="w-full rounded-md border border-neutral-300 bg-neutral-950 p-3 font-mono text-[11px] leading-relaxed text-sky-300 focus:outline-none"
              />
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
