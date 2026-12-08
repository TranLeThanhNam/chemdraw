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
 * hiển thị đúng kích thước vật lý 1:1 chuẩn ACS 1996 thay vì phóng to.
 */
async function injectPngDpi(pngBlob: Blob, dpi: number): Promise<Blob> {
  const buf = await pngBlob.arrayBuffer();
  const src = new Uint8Array(buf);

  // Kiểm tra chữ ký PNG hợp lệ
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
  const insertPos = 8 + 4 + 4 + ihdrLen + 4; // Ngay sau chunk IHDR

  const ppm = Math.round(dpi / 0.0254); // pixels per meter
  const typeAndData = new Uint8Array(13);
  typeAndData.set([0x70, 0x48, 0x59, 0x73], 0); // "pHYs"
  const tdView = new DataView(typeAndData.buffer);
  tdView.setUint32(4, ppm, false);
  tdView.setUint32(8, ppm, false);
  typeAndData[12] = 1; // đơn vị: mét

  const physChunk = new Uint8Array(21);
  const chunkView = new DataView(physChunk.buffer);
  chunkView.setUint32(0, 9, false); // độ dài data = 9 byte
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

    // Lấy kích thước chuẩn từ viewBox và gắn tường minh width/height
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

      // 1. Vẽ lên canvas nền trắng đồng nhất để khử nền + khử ô trắng che chữ cùng lúc
      const rawCanvas = document.createElement('canvas');
      rawCanvas.width = Math.ceil(width * scale);
      rawCanvas.height = Math.ceil(height * scale);

      const rawCtx = rawCanvas.getContext('2d', { willReadFrequently: true });
      if (!rawCtx) throw new Error('Không khởi tạo được Canvas.');

      rawCtx.fillStyle = '#ffffff';
      rawCtx.fillRect(0, 0, rawCanvas.width, rawCanvas.height);
      rawCtx.scale(scale, scale);
      rawCtx.drawImage(img, 0, 0, width, height);

      // 2. Chuyển màu trắng thành trong suốt (White-to-Alpha) & tìm khung ôm sát nét vẽ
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
        throw new Error('Không có công thức nào trên bảng vẽ để copy.');
      }

      // Ghi lại dữ liệu đã tách nền trong suốt vào rawCanvas
      rawCtx.putImageData(imageData, 0, 0);

      // 3. Cắt sát viền nét vẽ (chừa lề mỏng 3px)
      const pad = Math.ceil(3 * scale);
      const cropX = Math.max(0, minX - pad);
