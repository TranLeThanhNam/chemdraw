import { MolecularGraph, SelectionState } from '../core/types';

/**
 * Lọc lấy đúng phần phân tử / mũi tên / chữ đang được bôi đen bằng Marquee.
 * Nếu chưa bôi đen gì thì tự động trả về toàn bộ bảng vẽ.
 */
export function extractSelectedGraph(
  graph: MolecularGraph,
  selection: SelectionState
): { graph: MolecularGraph; isPartial: boolean } {
  const hasSelection =
    selection.atomIds.length > 0 ||
    selection.bondIds.length > 0 ||
    selection.textIds.length > 0 ||
    selection.reactionArrowIds.length > 0 ||
    selection.mechanismArrowIds.length > 0 ||
    selection.symbolIds.length > 0 ||
    selection.bracketIds.length > 0;

  if (!hasSelection) {
    return { graph, isPartial: false };
  }

  const selectedAtomIds = new Set<string>(selection.atomIds);
  const selectedBondIds = new Set<string>(selection.bondIds);

  // Nếu chọn liên kết thì giữ luôn 2 nguyên tử ở hai đầu liên kết
  for (const bid of selectedBondIds) {
    const b = graph.bonds[bid];
    if (b) {
      selectedAtomIds.add(b.from);
      selectedAtomIds.add(b.to);
    }
  }

  const atoms: MolecularGraph['atoms'] = {};
  for (const aid of selectedAtomIds) {
    if (graph.atoms[aid]) {
      atoms[aid] = graph.atoms[aid];
    }
  }

  const bonds: MolecularGraph['bonds'] = {};
  for (const [bid, bond] of Object.entries(graph.bonds)) {
    if (
      selectedBondIds.has(bid) ||
      (selectedAtomIds.has(bond.from) && selectedAtomIds.has(bond.to))
    ) {
      bonds[bid] = bond;
    }
  }

  const texts: MolecularGraph['texts'] = {};
  for (const tid of selection.textIds) {
    if (graph.texts[tid]) {
      texts[tid] = graph.texts[tid];
    }
  }

  const reactionArrows: MolecularGraph['reactionArrows'] = {};
  for (const rid of selection.reactionArrowIds) {
    if (graph.reactionArrows[rid]) {
      reactionArrows[rid] = graph.reactionArrows[rid];
    }
  }

  const mechanismArrows: MolecularGraph['mechanismArrows'] = {};
  for (const mid of selection.mechanismArrowIds) {
    if (graph.mechanismArrows[mid]) {
      mechanismArrows[mid] = graph.mechanismArrows[mid];
    }
  }

  const selectedSymbolIds = new Set<string>(selection.symbolIds);
  const symbols: MolecularGraph['symbols'] = {};
  for (const [sid, sym] of Object.entries(graph.symbols || {})) {
    if (sym.anchorAtomId) {
      // Giữ kèm điện tích, cặp e, gốc tự do neo vào nguyên tử đang chọn
      if (selectedAtomIds.has(sym.anchorAtomId)) {
        symbols[sid] = sym;
      }
    } else if (selectedSymbolIds.has(sid)) {
      symbols[sid] = sym;
    }
  }

  const brackets: MolecularGraph['brackets'] = {};
  for (const brkId of selection.bracketIds) {
    if (graph.brackets[brkId]) {
      brackets[brkId] = graph.brackets[brkId];
    }
  }

  return {
    graph: {
      ...graph,
      atoms,
      bonds,
      texts,
      reactionArrows,
      mechanismArrows,
      symbols,
      brackets,
    },
    isPartial: true,
  };
}

/**
 * Tính mã kiểm tra CRC-32 chuẩn IEEE 802.3 cho chunk PNG.
 */
function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    crc ^= bytes[i];
    for (let j = 0; j < 8; j++) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

/**
 * Gắn chunk pHYs (mật độ DPI) vào file PNG để Microsoft Word
 * hiển thị đúng kích thước vật lý 1:1 chuẩn ACS 1996.
 */
async function injectPngDpi(pngBlob: Blob, dpi: number): Promise<Blob> {
  const buf = await pngBlob.arrayBuffer();
  const src = new Uint8Array(buf);

  if (
    src.length < 33 ||
    src[0] !== 0x89 ||
    src[1] !== 0x50 ||
    src[2] !== 0x4e ||
    src[3] !== 0x47
  ) {
    return pngBlob;
  }

  const ihdrLen = new DataView(buf).getUint32(8, false);
  const insertPos = 8 + 4 + 4 + ihdrLen + 4;

  const ppm = Math.round(dpi / 0.0254);
  const typeAndData = new Uint8Array(13);
  typeAndData.set([0x70, 0x48, 0x59, 0x73], 0); // "pHYs"
  const tdView = new DataView(typeAndData.buffer);
  tdView.setUint32(4, ppm, false);
  tdView.setUint32(8, ppm, false);
  typeAndData[12] = 1;

  const physChunk = new Uint8Array(21);
  const chunkView = new DataView(physChunk.buffer);
  chunkView.setUint32(0, 9, false);
  physChunk.set(typeAndData, 4);
  chunkView.setUint32(17, crc32(typeAndData), false);

  const out = new Uint8Array(src.length + physChunk.length);
  out.set(src.subarray(0, insertPos), 0);
  out.set(physChunk, insertPos);
  out.set(src.subarray(insertPos), insertPos + physChunk.length);

  return new Blob([out], { type: 'image/png' });
}

/**
 * Chuyển chuỗi SVG chuẩn ACS 1996 thành ảnh PNG nền trong suốt hoàn toàn,
 * tự cắt sát viền nét vẽ và gắn DPI chuẩn 1:1 khi dán vào Microsoft Word.
 */
export async function copySvgStringToWord(
  svgString: string,
  scale = 5
): Promise<void> {
  if (!navigator.clipboard || typeof ClipboardItem === 'undefined') {
    throw new Error('Trình duyệt không hỗ trợ copy ảnh vào Clipboard.');
  }

  const createPngBlob = async (): Promise<Blob> => {
    const parser = new DOMParser();
    const doc = parser.parseFromString(svgString, 'image/svg+xml');
    const svgEl = doc.documentElement;

    if (!svgEl.getAttribute('xmlns')) {
      svgEl.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    }

    let vbW = parseFloat(svgEl.getAttribute('width') || '') || 400;
    let vbH = parseFloat(svgEl.getAttribute('height') || '') || 300;
    const vb = svgEl.getAttribute('viewBox');
    if (vb) {
      const parts = vb.trim().split(/[\s,]+/).map(Number);
      if (parts.length === 4 && parts[2] > 0 && parts[3] > 0) {
        vbW = parts[2];
        vbH = parts[3];
      }
    }
    svgEl.setAttribute('width', String(vbW));
    svgEl.setAttribute('height', String(vbH));

    const cleanedSvg = new XMLSerializer().serializeToString(svgEl);
    const svgBlob = new Blob([cleanedSvg], {
      type: 'image/svg+xml;charset=utf-8',
    });
    const url = URL.createObjectURL(svgBlob);

    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const image = new Image();
        image.onload = () => resolve(image);
        image.onerror = () =>
          reject(new Error('Không thể render công thức sang ảnh.'));
        image.src = url;
      });

      const width = img.naturalWidth || vbW;
      const height = img.naturalHeight || vbH;

      // 1. Render trên nền trắng đồng nhất để khử cả nền trang lẫn ô trắng che nét dưới chữ
      const rawCanvas = document.createElement('canvas');
      rawCanvas.width = Math.ceil(width * scale);
      rawCanvas.height = Math.ceil(height * scale);

      const rawCtx = rawCanvas.getContext('2d', { willReadFrequently: true });
      if (!rawCtx) throw new Error('Không khởi tạo được Canvas.');

      rawCtx.fillStyle = '#ffffff';
      rawCtx.fillRect(0, 0, rawCanvas.width, rawCanvas.height);
      rawCtx.scale(scale, scale);
      rawCtx.drawImage(img, 0, 0, width, height);

      // 2. White-to-Alpha: chuyển nền trắng thành trong suốt & tìm khung ôm sát nét vẽ
      const imageData = rawCtx.getImageData(
        0,
        0,
        rawCanvas.width,
        rawCanvas.height
      );
      const { data, width: cw, height: ch } = imageData;

      let minX = cw;
      let minY = ch;
      let maxX = -1;
      let maxY = -1;

      for (let y = 0; y < ch; y++) {
        for (let x = 0; x < cw; x++) {
          const idx = (y * cw + x) * 4;
          const dr = 255 - data[idx];
          const dg = 255 - data[idx + 1];
          const db = 255 - data[idx + 2];
          const alphaByte = Math.max(dr, dg, db);

          if (alphaByte <= 6) {
            data[idx + 3] = 0;
          } else {
            const a = alphaByte / 255;
            data[idx] = Math.max(0, Math.min(255, Math.round(255 - dr / a)));
            data[idx + 1] = Math.max(0, Math.min(255, Math.round(255 - dg / a)));
            data[idx + 2] = Math.max(0, Math.min(255, Math.round(255 - db / a)));
            data[idx + 3] = alphaByte;

            if (x < minX) minX = x;
            if (x > maxX) maxX = x;
            if (y < minY) minY = y;
            if (y > maxY) maxY = y;
          }
        }
      }

      if (maxX < minX || maxY < minY) {
        throw new Error('Không có công thức nào trong vùng chọn để copy.');
      }

      rawCtx.putImageData(imageData, 0, 0);

      // 3. Cắt sát viền nét vẽ (chừa lề mỏng 3px)
      const pad = Math.ceil(3 * scale);
      const cropX = Math.max(0, minX - pad);
      const cropY = Math.max(0, minY - pad);
      const cropW = Math.min(cw - cropX, maxX - minX + 1 + pad * 2);
      const cropH = Math.min(ch - cropY, maxY - minY + 1 + pad * 2);

      const finalCanvas = document.createElement('canvas');
      finalCanvas.width = cropW;
      finalCanvas.height = cropH;

      const finalCtx = finalCanvas.getContext('2d');
      if (!finalCtx) throw new Error('Không khởi tạo được Canvas xuất.');

      finalCtx.drawImage(
        rawCanvas,
        cropX,
        cropY,
        cropW,
        cropH,
        0,
        0,
        cropW,
        cropH
      );

      const rawBlob = await new Promise<Blob>((resolve, reject) => {
        finalCanvas.toBlob(
          (blob) =>
            blob ? resolve(blob) : reject(new Error('Lỗi xuất ảnh PNG.')),
          'image/png'
        );
      });

      // 4. Chuẩn ACS 1996: 40px = 14.40pt (0.2 inch) => 200 DPI ở tỷ lệ 1x
      const BASE_SVG_DPI = 200;
      return await injectPngDpi(rawBlob, BASE_SVG_DPI * scale);
    } finally {
      URL.revokeObjectURL(url);
    }
  };

  await navigator.clipboard.write([
    new ClipboardItem({ 'image/png': createPngBlob() }),
  ]);
}
