/**
 * Chuyển chuỗi SVG chuẩn ACS 1996 thành ảnh PNG nền trong suốt,
 * tự động cắt sát viền phân tử, độ phân giải cao (5x ~ 480 DPI)
 * để dán vào Word hòa thẳng vào trang giấy như vẽ trực tiếp.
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

    // Xóa nền trắng nếu SVG có gắn sẵn background hoặc rect nền toàn trang
    svgEl.style.background = 'transparent';
    svgEl.style.backgroundColor = 'transparent';
    const firstRect = svgEl.querySelector(':scope > rect');
    if (firstRect) {
      const fill = (firstRect.getAttribute('fill') || '').toLowerCase();
      const w = firstRect.getAttribute('width') || '';
      if (
        (fill === '#fff' || fill === '#ffffff' || fill === 'white') &&
        (w === '100%' || w === svgEl.getAttribute('width'))
      ) {
        firstRect.remove();
      }
    }

    // Lấy kích thước thực từ viewBox
    let vbW = Number(svgEl.getAttribute('width')) || 400;
    let vbH = Number(svgEl.getAttribute('height')) || 300;
    const vb = svgEl.getAttribute('viewBox');
    if (vb) {
      const parts = vb.trim().split(/[\s,]+/).map(Number);
      if (parts.length === 4 && parts[2] > 0 && parts[3] > 0) {
        vbW = parts[2];
        vbH = parts[3];
      }
    }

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

      // 1. Vẽ lên canvas nền trong suốt (không tô trắng)
      const rawCanvas = document.createElement('canvas');
      rawCanvas.width = Math.ceil(width * scale);
      rawCanvas.height = Math.ceil(height * scale);

      const rawCtx = rawCanvas.getContext('2d', { willReadFrequently: true });
      if (!rawCtx) throw new Error('Không khởi tạo được Canvas.');

      rawCtx.scale(scale, scale);
      rawCtx.drawImage(img, 0, 0, width, height);

      // 2. Quét pixel để tự động cắt sát viền nét vẽ (bỏ hết khoảng trống thừa)
      const { data, width: cw, height: ch } = rawCtx.getImageData(
        0,
        0,
        rawCanvas.width,
        rawCanvas.height
      );

      let minX = cw;
      let minY = ch;
      let maxX = -1;
      let maxY = -1;

      for (let y = 0; y < ch; y++) {
        for (let x = 0; x < cw; x++) {
          const alpha = data[(y * cw + x) * 4 + 3];
          if (alpha > 10) {
            if (x < minX) minX = x;
            if (x > maxX) maxX = x;
            if (y < minY) minY = y;
            if (y > maxY) maxY = y;
          }
        }
      }

      if (maxX < minX || maxY < minY) {
        throw new Error('Không có công thức nào trên bảng vẽ để copy.');
      }

      // Thêm lề mỏng 4px để nét ngoài cùng không bị cụt
      const pad = Math.ceil(4 * scale);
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

      return await new Promise<Blob>((resolve, reject) => {
        finalCanvas.toBlob(
          (blob) =>
            blob ? resolve(blob) : reject(new Error('Lỗi xuất ảnh PNG.')),
          'image/png'
        );
      });
    } finally {
      URL.revokeObjectURL(url);
    }
  };

  await navigator.clipboard.write([
    new ClipboardItem({ 'image/png': createPngBlob() }),
  ]);
}
