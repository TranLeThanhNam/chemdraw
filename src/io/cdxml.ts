import { ACS_1996 } from '../core/constants';
import {
  Atom,
  Bond,
  MolecularGraph,
  Point,
} from '../core/types';
import { computeImplicitHydrogens, lookupNickname } from '../engine/chemistry';
import {
  computeMechanismApex,
  computeSymbolWorldPosition,
  distance,
  resolveAtomDisplayLabel,
  tokenizeChemicalLabel,
} from '../engine/geometry';
import { ATOMIC_NUMBER, perceiveStereochemistry } from './analysis';

const PX_TO_PT = 14.4 / ACS_1996.BOND_LENGTH;

function xmlEscape(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Chuyển nhãn hóa học sang chuỗi các thẻ <s font="3" size="10" face="0/32/64"> chuẩn ChemDraw CDXML:
 * Tuyệt đối không dùng ký tự Unicode chỉ số cứng, giữ nguyên size="10" và dùng face="32" (subscript) / face="64" (superscript).
 */
function buildCDXMLStyleRuns(label: string, colorAttr: string = ' color="3"'): string {
  const tokens = tokenizeChemicalLabel(label);
  if (tokens.length === 0) return '';
  return tokens
    .map((tok) => {
      const face =
        tok.kind === 'sub' ? '32' : tok.kind === 'sup' ? '64' : '0';
      const cleanText = tok.text.replace(/−/g, '-');
      return `<s font="3" size="10"${colorAttr} face="${face}">${xmlEscape(cleanText)}</s>`;
    })
    .join('');
}

function segmentsStrictlyIntersect(
  a: Point,
  b: Point,
  c: Point,
  d: Point
): boolean {
  const ccw = (p1: Point, p2: Point, p3: Point) =>
    (p3.y - p1.y) * (p2.x - p1.x) - (p2.y - p1.y) * (p3.x - p1.x);
  const d1 = ccw(c, d, a);
  const d2 = ccw(c, d, b);
  const d3 = ccw(a, b, c);
  const d4 = ccw(a, b, d);
  return (
    ((d1 > 1e-3 && d2 < -1e-3) || (d1 < -1e-3 && d2 > 1e-3)) &&
    ((d3 > 1e-3 && d4 < -1e-3) || (d3 < -1e-3 && d4 > 1e-3))
  );
}

/**
 * Khớp cung tròn đi qua 3 điểm (tail -> apex -> head) phục vụ thẻ <arrow> cong chuẩn CDXML (Center3D, MajorAxisEnd3D, MinorAxisEnd3D, AngularSize).
 */
function fitCircularArcForCDXML(
  p1: Point,
  pMid: Point,
  p2: Point
): {
  center: Point;
  majorEnd: Point;
  minorEnd: Point;
  angularSizeDeg: number;
} | null {
  const ax = p1.x;
  const ay = p1.y;
  const bx = pMid.x;
  const by = pMid.y;
  const cx = p2.x;
  const cy = p2.y;

  const d = 2 * (ax * (by - cy) + bx * (cy - ay) + cx * (ay - by));
  if (Math.abs(d) < 1e-3) return null;

  const ux =
    ((ax * ax + ay * ay) * (by - cy) +
      (bx * bx + by * by) * (cy - ay) +
      (cx * cx + cy * cy) * (ay - by)) /
    d;
  const uy =
    ((ax * ax + ay * ay) * (cx - bx) +
      (bx * bx + by * by) * (ax - cx) +
      (cx * cx + cy * cy) * (bx - ax)) /
    d;

  const r = Math.hypot(ax - ux, ay - uy);
  if (r < 2 || r > 5000) return null;

  const angHead = Math.atan2(cy - uy, cx - ux);
  const angMid = Math.atan2(by - uy, bx - ux);
  const angTail = Math.atan2(ay - uy, ax - ux);

  const normPos = (rad: number) => ((rad % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
  const ccwFromHeadToTail = normPos(angTail - angHead);
  const ccwFromHeadToMid = normPos(angMid - angHead);

  let signedRad: number;
  if (ccwFromHeadToMid < ccwFromHeadToTail) {
    signedRad = -ccwFromHeadToTail;
  } else {
    signedRad = 2 * Math.PI - ccwFromHeadToTail;
  }

  const angularSizeDeg = (signedRad * 180) / Math.PI;
  return {
    center: { x: ux, y: uy },
    majorEnd: { x: ux + r, y: uy },
    minorEnd: { x: ux, y: uy + r },
    angularSizeDeg,
  };
}

/**
 * Xuất toàn bộ tài liệu (Phân tử, Nicknames, Mũi tên phản ứng, Mũi tên cơ chế #CC0000, Điện tích CirclePlus/CircleMinus, Cặp e, Ngoặc vuông & Nhãn R/S, E/Z)
 * sang định dạng chuẩn ChemDraw .cdxml (ACS Document 1996: BondLength=14.40pt, LineWidth=0.60pt, BoldWidth=2.00pt, Arial 10pt).
 */
export function exportGraphToCDXML(
  graph: MolecularGraph,
  includeStereoLabels: boolean = true
): string {
  let nextXmlId = 10;
  const allocId = () => {
    nextXmlId += 1;
    return nextXmlId;
  };

  const toPt = (px: number) => (px * PX_TO_PT).toFixed(2);
  const toPtNum = (px: number) => px * PX_TO_PT;

  let minX = Infinity;
  let minY = Infinity;
  for (const a of Object.values(graph.atoms)) {
    minX = Math.min(minX, a.x);
    minY = Math.min(minY, a.y);
  }
  for (const t of Object.values(graph.texts)) {
    minX = Math.min(minX, t.x);
    minY = Math.min(minY, t.y);
  }
  for (const r of Object.values(graph.reactionArrows || {})) {
    minX = Math.min(minX, r.start.x, r.end.x);
    minY = Math.min(minY, r.start.y, r.end.y);
  }
  if (!Number.isFinite(minX)) minX = 0;
  if (!Number.isFinite(minY)) minY = 0;

  const shiftX = (x: number) => x - minX + 120;
  const shiftY = (y: number) => y - minY + 120;

  const atomXmlId: Record<string, number> = {};
  for (const aid of Object.keys(graph.atoms)) {
    atomXmlId[aid] = allocId();
  }
  const bondXmlId: Record<string, number> = {};
  for (const bid of Object.keys(graph.bonds)) {
    bondXmlId[bid] = allocId();
  }

  const adj: Record<string, string[]> = {};
  for (const aid of Object.keys(graph.atoms)) adj[aid] = [];
  for (const b of Object.values(graph.bonds)) {
    if (adj[b.from] && adj[b.to]) {
      adj[b.from].push(b.to);
      adj[b.to].push(b.from);
    }
  }

  const visited = new Set<string>();
  const components: string[][] = [];
  for (const aid of Object.keys(graph.atoms)) {
    if (visited.has(aid)) continue;
    const comp: string[] = [];
    const q = [aid];
    visited.add(aid);
    while (q.length > 0) {
      const curr = q.shift()!;
      comp.push(curr);
      for (const nxt of adj[curr] || []) {
        if (!visited.has(nxt)) {
          visited.add(nxt);
          q.push(nxt);
        }
      }
    }
    components.push(comp);
  }

  const fragmentXmlBlocks: string[] = [];

  for (const comp of components) {
    const fragId = allocId();
    const compSet = new Set(comp);
    const nodeLines: string[] = [];

    for (const aid of comp) {
      const atom: Atom = graph.atoms[aid];
      const nid = atomXmlId[aid];
      const px = toPt(shiftX(atom.x));
      const py = toPt(shiftY(atom.y));

      let anchoredCharge = 0;
      for (const sym of Object.values(graph.symbols || {})) {
        if (sym.anchorAtomId === aid) {
          if (sym.kind === 'plus') anchoredCharge += 1;
          else if (sym.kind === 'minus') anchoredCharge -= 1;
        }
      }
      const netCharge = (atom.charge || 0) + anchoredCharge;
      const chargeAttr = netCharge !== 0 ? ` Charge="${netCharge}"` : '';

      const dispInfo = resolveAtomDisplayLabel(atom, graph, false);
      const isNickname = Boolean(lookupNickname(atom.element));
      const zNum = ATOMIC_NUMBER[atom.element];

      if (!dispInfo.visible && atom.element === 'C') {
        nodeLines.push(`      <n id="${nid}" p="${px} ${py}"${chargeAttr}/>`);
      } else if (isNickname || !zNum || (atom.element === 'C' && atom.explicitLabel)) {
        const alignAttrs = dispInfo.alignRight
          ? ' LabelDisplay="Right"'
          : '';
        const tAlignAttr = dispInfo.alignRight
          ? ' LabelAlignment="Right" LabelJustification="Right"'
          : '';
        const runs = buildCDXMLStyleRuns(dispInfo.display);
        nodeLines.push(
          `      <n id="${nid}" NodeType="Unspecified" p="${px} ${py}"${chargeAttr}${alignAttrs}>`,
          `        <t p="${px} ${py}"${tAlignAttr}>${runs}</t>`,
          `      </n>`
        );
      } else {
        const numH = computeImplicitHydrogens(atom, graph);
        const alignAttrs = dispInfo.alignRight
          ? ' LabelDisplay="Right"'
          : '';
        const tAlignAttr = dispInfo.alignRight
          ? ' LabelAlignment="Right" LabelJustification="Right"'
          : '';
        const runs = buildCDXMLStyleRuns(dispInfo.display);
        nodeLines.push(
          `      <n id="${nid}" Element="${zNum}" NumHydrogens="${numH}" p="${px} ${py}"${chargeAttr}${alignAttrs}>`,
          `        <t p="${px} ${py}"${tAlignAttr}>${runs}</t>`,
          `      </n>`
        );
      }
    }

    const compBonds: Bond[] = Object.values(graph.bonds).filter(
      (b) => compSet.has(b.from) && compSet.has(b.to)
    );

    const crossingMap: Record<string, number[]> = {};
    for (let i = 0; i < compBonds.length; i++) {
      for (let j = 0; j < i; j++) {
        const bi = compBonds[i];
        const bj = compBonds[j];
        if (
          bi.from === bj.from ||
          bi.from === bj.to ||
          bi.to === bj.from ||
          bi.to === bj.to
        ) {
          continue;
        }
        const a1 = graph.atoms[bi.from];
        const a2 = graph.atoms[bi.to];
        const b1 = graph.atoms[bj.from];
        const b2 = graph.atoms[bj.to];
        if (a1 && a2 && b1 && b2 && segmentsStrictlyIntersect(a1, a2, b1, b2)) {
          if (!crossingMap[bi.id]) crossingMap[bi.id] = [];
          crossingMap[bi.id].push(bondXmlId[bj.id]);
        }
      }
    }

    const bondLines: string[] = [];
    for (const b of compBonds) {
      const xid = bondXmlId[b.id];
      const u = atomXmlId[b.from];
      const v = atomXmlId[b.to];
      const orderAttr = b.order > 1 ? ` Order="${b.order}"` : '';
      let dispAttr = '';
      if (b.stereo === 'wedged') dispAttr = ' Display="WedgeBegin"';
      else if (b.stereo === 'hashed') dispAttr = ' Display="WedgedHashBegin"';
      else if (b.stereo === 'wavy') dispAttr = ' Display="Wavy"';
      const crossAttr = crossingMap[b.id]
        ? ` CrossingBonds="${crossingMap[b.id].join(' ')}"`
        : '';

      bondLines.push(
        `      <b id="${xid}" B="${u}" E="${v}"${orderAttr}${dispAttr}${crossAttr}/>`
      );
    }

    const fragSymbols: string[] = [];
    for (const sym of Object.values(graph.symbols || {})) {
      if (
        sym.anchorAtomId &&
        compSet.has(sym.anchorAtomId) &&
        (sym.kind === 'plus' || sym.kind === 'minus')
      ) {
        const pos = computeSymbolWorldPosition(sym, graph);
        const sx = toPtNum(shiftX(pos.x));
        const sy = toPtNum(shiftY(pos.y));
        const symType = sym.kind === 'plus' ? 'CirclePlus' : 'CircleMinus';
        fragSymbols.push(
          `      <graphic id="${allocId()}" BoundingBox="${sx.toFixed(2)} ${sy.toFixed(2)} ${(sx + 7.5).toFixed(2)} ${sy.toFixed(2)}" GraphicType="Symbol" SymbolType="${symType}">`,
          `        <represent attribute="Charge" object="${atomXmlId[sym.anchorAtomId]}"/>`,
          `      </graphic>`
        );
      }
    }

    fragmentXmlBlocks.push(
      `    <fragment id="${fragId}">`,
      ...nodeLines,
      ...bondLines,
      ...fragSymbols,
      `    </fragment>`
    );
  }

  const pageElements: string[] = [];

  for (const sym of Object.values(graph.symbols || {})) {
    const pos = computeSymbolWorldPosition(sym, graph);
    const sx = toPtNum(shiftX(pos.x));
    const sy = toPtNum(shiftY(pos.y));

    if (!sym.anchorAtomId && (sym.kind === 'plus' || sym.kind === 'minus')) {
      const symType = sym.kind === 'plus' ? 'CirclePlus' : 'CircleMinus';
      pageElements.push(
        `    <graphic id="${allocId()}" BoundingBox="${sx.toFixed(2)} ${sy.toFixed(2)} ${(sx + 7.5).toFixed(2)} ${sy.toFixed(2)}" GraphicType="Symbol" SymbolType="${symType}"/>`
      );
    } else if (sym.kind === 'radical') {
      pageElements.push(
        `    <t id="${allocId()}" p="${sx.toFixed(2)} ${(sy + 2.5).toFixed(2)}" Justification="Center"><s font="3" size="10" color="3" face="1">•</s></t>`
      );
    } else if (sym.kind === 'lone_pair') {
      pageElements.push(
        `    <t id="${allocId()}" p="${sx.toFixed(2)} ${(sy + 2.5).toFixed(2)}" Justification="Center"><s font="3" size="8" color="3" face="1">••</s></t>`
      );
    }
  }

  for (const arr of Object.values(graph.reactionArrows || {})) {
    const aid = allocId();
    const x1 = toPt(shiftX(arr.start.x));
    const y1 = toPt(shiftY(arr.start.y));
    const x2 = toPt(shiftX(arr.end.x));
    const y2 = toPt(shiftY(arr.end.y));

    let headType = 'Angle';
    let arrowAttrs = 'ArrowheadHead="Full" ArrowheadType="Solid" HeadSize="1000" HeadCenterSize="875" HeadWidth="250"';
    if (arr.style === 'resonance') {
      arrowAttrs += ' ArrowheadTail="Full"';
    } else if (arr.style === 'equilibrium') {
      headType = 'Harpoon';
      arrowAttrs =
        'ArrowheadHead="HalfLeft" ArrowheadTail="HalfLeft" ArrowheadType="Solid" ArrowEquilibriumRatio="100" ArrowShaftSpacing="200" HeadSize="1000"';
    } else if (arr.style === 'retrosynthesis') {
      arrowAttrs =
        'ArrowheadHead="Full" ArrowheadType="Hollow" ArrowShaftSpacing="250" HeadSize="1000"';
    }
    void headType;

    pageElements.push(
      `    <arrow id="${aid}" BoundingBox="${x2} ${y2} ${x1} ${y1}" ZOrder="4" FillType="None" ${arrowAttrs} Head3D="${x2} ${y2} 0" Tail3D="${x1} ${y1} 0"/>`
    );
  }

  for (const m of Object.values(graph.mechanismArrows || {})) {
    const mid = allocId();
    const tailPt = {
      x: toPtNum(shiftX(m.tail.x)),
      y: toPtNum(shiftY(m.tail.y)),
    };
    const headPt = {
      x: toPtNum(shiftX(m.head.x)),
      y: toPtNum(shiftY(m.head.y)),
    };
    const apexRaw = computeMechanismApex(m);
    const apexPt = {
      x: toPtNum(shiftX(apexRaw.x)),
      y: toPtNum(shiftY(apexRaw.y)),
    };

    const colorIdx = m.color === '#CC0000' ? '4' : '3';
    const headStyle = m.electronCount === 1 ? 'HalfLeft' : 'Full';
    const arc = fitCircularArcForCDXML(tailPt, apexPt, headPt);

    if (arc && distance(tailPt, headPt) > 4) {
      pageElements.push(
        `    <arrow id="${mid}" color="${colorIdx}" FillType="None" ArrowheadHead="${headStyle}" ArrowheadType="Solid" HeadSize="850" HeadCenterSize="700" HeadWidth="240" Head3D="${headPt.x.toFixed(2)} ${headPt.y.toFixed(2)} 0" Tail3D="${tailPt.x.toFixed(2)} ${tailPt.y.toFixed(2)} 0" Center3D="${arc.center.x.toFixed(2)} ${arc.center.y.toFixed(2)} 0" MajorAxisEnd3D="${arc.majorEnd.x.toFixed(2)} ${arc.majorEnd.y.toFixed(2)} 0" MinorAxisEnd3D="${arc.minorEnd.x.toFixed(2)} ${arc.minorEnd.y.toFixed(2)} 0" AngularSize="${arc.angularSizeDeg.toFixed(2)}"/>`
      );
    } else {
      pageElements.push(
        `    <arrow id="${mid}" color="${colorIdx}" FillType="None" ArrowheadHead="${headStyle}" ArrowheadType="Solid" HeadSize="850" Head3D="${headPt.x.toFixed(2)} ${headPt.y.toFixed(2)} 0" Tail3D="${tailPt.x.toFixed(2)} ${tailPt.y.toFixed(2)} 0"/>`
      );
    }
  }

  for (const br of Object.values(graph.brackets || {})) {
    const bx1 = toPtNum(shiftX(Math.min(br.x1, br.x2)));
    const bx2 = toPtNum(shiftX(Math.max(br.x1, br.x2)));
    const by1 = toPtNum(shiftY(Math.min(br.y1, br.y2)));
    const by2 = toPtNum(shiftY(Math.max(br.y1, br.y2)));
    const lip = 3.0;

    const addLineSeg = (xA: number, yA: number, xB: number, yB: number) => {
      pageElements.push(
        `    <graphic id="${allocId()}" BoundingBox="${xB.toFixed(2)} ${yB.toFixed(2)} ${xA.toFixed(2)} ${yA.toFixed(2)}" GraphicType="Line"/>`
      );
    };

    addLineSeg(bx1 + lip, by1, bx1, by1);
    addLineSeg(bx1, by1, bx1, by2);
    addLineSeg(bx1, by2, bx1 + lip, by2);

    addLineSeg(bx2 - lip, by1, bx2, by1);
    addLineSeg(bx2, by1, bx2, by2);
    addLineSeg(bx2, by2, bx2 - lip, by2);

    if (br.label.trim()) {
      const lbl = br.label.trim().replace(/−/g, '-');
      const isCharge = /^[+-‡*]|^\d+[+-]$/.test(lbl);
      const ly = isCharge ? by1 + 4 : by2 + 2;
      const face = br.style === 'polymer' && /^[a-zA-Z]$/.test(lbl) ? '2' : '0';
      pageElements.push(
        `    <t id="${allocId()}" p="${(bx2 + 2.5).toFixed(2)} ${ly.toFixed(2)}"><s font="3" size="9" color="3" face="${face}">${xmlEscape(lbl)}</s></t>`
      );
    }
  }

  for (const tb of Object.values(graph.texts)) {
    const tx = toPt(shiftX(tb.x));
    const ty = toPt(shiftY(tb.y));
    const runs = buildCDXMLStyleRuns(tb.text);
    pageElements.push(`    <t id="${allocId()}" p="${tx} ${ty}">${runs}</t>`);
  }

  if (includeStereoLabels) {
    const stereo = perceiveStereochemistry(graph);
    for (const item of Object.values(stereo.atoms)) {
      const sx = toPt(shiftX(item.position.x));
      const sy = toPt(shiftY(item.position.y));
      pageElements.push(
        `    <t id="${allocId()}" p="${sx} ${sy}" Justification="Center"><s font="3" size="9" color="5" face="2">${xmlEscape(item.descriptor)}</s></t>`
      );
    }
    for (const item of Object.values(stereo.bonds)) {
      const sx = toPt(shiftX(item.position.x));
      const sy = toPt(shiftY(item.position.y));
      pageElements.push(
        `    <t id="${allocId()}" p="${sx} ${sy}" Justification="Center"><s font="3" size="9" color="5" face="2">${xmlEscape(item.descriptor)}</s></t>`
      );
    }
  }

  return [
    `<?xml version="1.0" encoding="UTF-8" ?>`,
    `<!DOCTYPE CDXML SYSTEM "http://www.cambridgesoft.com/xml/cdxml.dtd" >`,
    `<CDXML`,
    ` CreationProgram="ChemDraw Web 4.0 (ACS Document 1996)"`,
    ` BondLength="14.40"`,
    ` BoldWidth="2.00"`,
    ` LineWidth="0.60"`,
    ` MarginWidth="1.60"`,
    ` HashSpacing="2.50"`,
    ` ChainAngle="120"`,
    ` BondSpacing="18"`,
    ` LabelFont="3"`,
    ` LabelSize="10"`,
    ` LabelFace="96"`,
    ` CaptionFont="3"`,
    ` CaptionSize="10"`,
    ` color="3"`,
    ` bgcolor="2"`,
    `>`,
    `  <colortable>`,
    `    <color r="1" g="1" b="1"/>`,
    `    <color r="0.067" g="0.067" b="0.067"/>`,
    `    <color r="0.80" g="0" b="0"/>`,
    `    <color r="0.451" g="0.451" b="0.451"/>`,
    `  </colortable>`,
    `  <fonttable>`,
    `    <font id="3" charset="utf-8" name="Arial"/>`,
    `  </fonttable>`,
    `  <page id="1" WidthPages="1" HeightPages="1">`,
    ...fragmentXmlBlocks,
    ...pageElements,
    `  </page>`,
    `</CDXML>`,
  ].join('\n');
}
