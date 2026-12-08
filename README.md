# ChemDraw Web (Revvity Signals 1:1) — Complete Suite (Phases 1–4, ACS Document 1996)

Ứng dụng vẽ cấu trúc hóa học, cơ chế phản ứng và hóa tin học chuẩn xuất bản **ACS Document 1996** chạy trên nền web với **Vite + React 18 + TypeScript + Tailwind CSS + Zustand + OpenChemLib + Pure SVG**.

## Khởi chạy dự án tại máy cục bộ

```bash
npm install
npm run dev
```

Kiểm tra kiểu TypeScript nghiêm ngặt (`strict: true`):

```bash
npm run typecheck
```

## Kiến trúc thư mục tách biệt hoàn chỉnh

- `src/core/`:
  - `types.ts`: Mô hình đồ thị phân tử, mũi tên cơ chế, ký hiệu điện tích, dấu ngoặc và trạng thái tài liệu.
  - `constants.ts`: Bộ hằng số chuẩn **ACS Document 1996** (`40px` / `14.40pt` bond length, `1.5px` / `0.60pt` stroke, `4.5px` / `2.00pt` wedge).
  - `store.ts`: Quản lý trạng thái Zustand kèm Undo/Redo stack toàn cục.
- `src/engine/`:
  - `geometry.ts`: Thuật toán lượng giác `30°`/`120°`/`180°`, khép vòng `<10px`, Spiro/Fused Ring, mũi tên phản ứng, Bézier De Casteljau 2e/1e fishhook, Align & Distribute và xuất SVG.
  - `chemistry.ts`: Tự động tính Hydro ẩn theo hóa trị & điện tích, đảo chiều `CH₃ ↔ H₃C`, từ điển 28+ Nicknames (`Ph, Ts, Boc, OTf, TMS...`), Expand/Contract Label và cảnh báo đỏ sai hóa trị.
- `src/io/` *(Phase 4)*:
  - `ocl.ts`: Cầu nối **OpenChemLib (`openchemlib/full`)** kèm bộ phân tích/sinh **SMILES** và thuật toán dàn trang **Clean Up Structure 2D** dự phòng thuần TypeScript.
  - `molfile.ts`: Đọc & ghi hai chiều chuẩn **MDL Molfile V2000** bảo toàn cấu hình lập thể Wedge/Hash và điện tích `M  CHG`.
  - `analysis.ts`: Bảng phân tích **Formula (Hill), Molecular Weight, Monoisotopic Exact Mass (5 chữ số thập phân), DBE, % nguyên tố (`Anal. Calcd`)** và bộ nhận diện lập thể tự động **CIP `(R)/(S)` & `(E)/(Z)`**.
  - `cdxml.ts`: Xuất file **`.cdxml` chuẩn ChemDraw 22.0 / ACS Document 1996** (`BondLength="14.40"`, `LineWidth="0.60"`, `BoldWidth="2.00"`, `face="32/64"` chỉ số chuẩn, `CirclePlus/CircleMinus`, mũi tên cơ chế `#CC0000`).
- `src/components/`: `MenuBar.tsx`, `Toolbar.tsx`, `Canvas.tsx`, `StatusBar.tsx`, `AnalysisPanel.tsx`, `ChemIOModal.tsx`.
