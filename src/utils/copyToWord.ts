/**
 * Chuyển chuỗi SVG chuẩn ACS 1996 thành ảnh PNG độ phân giải cao (4x ~ 384 DPI)
 * và ghi trực tiếp vào Clipboard để dán (Ctrl + V) vào Microsoft Word.
 */
export async function copySvgStringToWord(
  svgString: string,
  scale = 4
): Promise<void> {
  if (!navigator.clipboard || typeof ClipboardItem === 'undefined') {
    throw new Error('Trình duyệt không hỗ trợ copy ảnh vào Clipboard.');
  }

  // Đảm bảo SVG có đủ xmlns để trình duyệt render thành Image
  const normalizedSvg = svgString.includes('xmlns=')
    ? svgString
    : svgString.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"');

  const svgBlob = new Blob([normalizedSvg], {
    type: 'image/svg+xml;charset=utf-8',
  });
  const url = URL.createObjectURL(svgBlob);

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error('Không thể render công thức sang ảnh.'));
      image.src = url;
    });

    const width = img.naturalWidth || 400;
    const height = img.naturalHeight || 300;

    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(width * scale);
    canvas.height = Math.ceil(height * scale);

    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Không khởi tạo được Canvas.');

    // Nền trắng sạch khi dán vào Word
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    ctx.scale(scale, scale);
    ctx.drawImage(img, 0, 0, width, height);

    const pngBlob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (blob) => (blob ? resolve(blob) : reject(new Error('Lỗi xuất ảnh PNG.'))),
        'image/png'
      );
    });

    await navigator.clipboard.write([
      new ClipboardItem({ 'image/png': pngBlob }),
    ]);
  } finally {
    URL.revokeObjectURL(url);
  }
}