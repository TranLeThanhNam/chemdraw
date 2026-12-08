import React, { useState } from 'react';
import { TOOL_METADATA } from '../core/constants';
import { useChemStore } from '../core/store';
import { ToolType } from '../core/types';

function regularPolygonPoints(
  n: number,
  cx: number,
  cy: number,
  r: number,
  startAngle: number = -Math.PI / 2
): Array<{ x: number; y: number }> {
  const pts: Array<{ x: number; y: number }> = [];
  for (let i = 0; i < n; i++) {
    const a = startAngle + (i * 2 * Math.PI) / n;
    pts.push({ x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) });
  }
  return pts;
}

function renderToolSvgIcon(tool: ToolType): React.ReactNode {
  switch (tool) {
    case 'marquee':
      return (
        <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]">
          <rect
            x="4"
            y="5"
            width="16"
            height="14"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeDasharray="2.5 2"
          />
          <circle cx="4" cy="5" r="1.3" fill="currentColor" />
          <circle cx="20" cy="5" r="1.3" fill="currentColor" />
          <circle cx="4" cy="19" r="1.3" fill="currentColor" />
          <circle cx="20" cy="19" r="1.3" fill="currentColor" />
        </svg>
      );

    case 'eraser':
      return (
        <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]">
          <path
            d="M14.5 4.5L19.5 9.5L10.5 18.5H5.5L3.5 16.5L14.5 4.5Z"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinejoin="round"
          />
          <line
            x1="9.5"
            y1="9.5"
            x2="14.5"
            y2="14.5"
            stroke="currentColor"
            strokeWidth="1.5"
          />
          <line
            x1="4"
            y1="19.5"
            x2="20"
            y2="19.5"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
        </svg>
      );

    case 'bond_single':
      return (
        <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]">
          <line
            x1="4.5"
            y1="17.5"
            x2="19.5"
            y2="6.5"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
          />
        </svg>
      );

    case 'bond_double':
      return (
        <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]">
          <line
            x1="3.5"
            y1="15.8"
            x2="18.2"
            y2="5.0"
            stroke="currentColor"
            strokeWidth="1.7"
            strokeLinecap="round"
          />
          <line
            x1="6.0"
            y1="19.0"
            x2="20.7"
            y2="8.2"
            stroke="currentColor"
            strokeWidth="1.7"
            strokeLinecap="round"
          />
        </svg>
      );

    case 'bond_triple':
      return (
        <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]">
          <line
            x1="3.0"
            y1="14.5"
            x2="17.2"
            y2="4.1"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
          <line
            x1="4.9"
            y1="17.2"
            x2="19.1"
            y2="6.8"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
          <line
            x1="6.8"
            y1="19.9"
            x2="21.0"
            y2="9.5"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
        </svg>
      );

    case 'bond_wedged':
      return (
        <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]">
          <polygon points="4,18 18,5 21,9.2" fill="currentColor" />
        </svg>
      );

    case 'bond_hashed':
      return (
        <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]">
          <line x1="4.5" y1="17.5" x2="5.3" y2="18.5" stroke="currentColor" strokeWidth="1.5" />
          <line x1="7.3" y1="14.7" x2="8.7" y2="16.4" stroke="currentColor" strokeWidth="1.5" />
          <line x1="10.1" y1="11.9" x2="12.1" y2="14.3" stroke="currentColor" strokeWidth="1.5" />
          <line x1="12.9" y1="9.1" x2="15.6" y2="12.3" stroke="currentColor" strokeWidth="1.5" />
          <line x1="15.7" y1="6.3" x2="19.1" y2="10.3" stroke="currentColor" strokeWidth="1.5" />
          <line x1="18.2" y1="3.8" x2="22.0" y2="8.5" stroke="currentColor" strokeWidth="1.5" />
        </svg>
      );

    case 'bond_wavy':
      return (
        <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]">
          <path
            d="M 4 17 Q 5.5 13, 8 14.5 Q 10.5 16, 12 12 Q 13.5 8, 16 9.5 Q 18.5 11, 20 7"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.7"
            strokeLinecap="round"
          />
        </svg>
      );

    case 'acyclic_chain':
      return (
        <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]">
          <polyline
            points="2.5,16 7.5,9.5 12.5,15 17.5,8.5 21.5,13"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.7"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );

    case 'text':
      return (
        <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]">
          <text
            x="12"
            y="17.5"
            textAnchor="middle"
            fontSize="15"
            fontWeight="700"
            fontFamily="Arial, Helvetica, sans-serif"
            fill="currentColor"
          >
            A
          </text>
        </svg>
      );

    case 'ring_3': {
      const pts = regularPolygonPoints(3, 12, 13.5, 7.8, -Math.PI / 2);
      return (
        <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]">
          <polygon
            points={pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')}
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinejoin="round"
          />
        </svg>
      );
    }

    case 'ring_4':
      return (
        <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]">
          <rect
            x="5.5"
            y="5.5"
            width="13"
            height="13"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinejoin="round"
          />
        </svg>
      );

    case 'ring_5': {
      const pts = regularPolygonPoints(5, 12, 12.6, 7.8, -Math.PI / 2);
      return (
        <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]">
          <polygon
            points={pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')}
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinejoin="round"
          />
        </svg>
      );
    }

    case 'ring_6': {
      const pts = regularPolygonPoints(6, 12, 12, 7.8, -Math.PI / 2);
      return (
        <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]">
          <polygon
            points={pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')}
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinejoin="round"
          />
        </svg>
      );
    }

    case 'ring_7': {
      const pts = regularPolygonPoints(7, 12, 12.2, 8.0, -Math.PI / 2);
      return (
        <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]">
          <polygon
            points={pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')}
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
        </svg>
      );
    }

    case 'ring_8': {
      const pts = regularPolygonPoints(8, 12, 12, 8.0, -Math.PI / 2 + Math.PI / 8);
      return (
        <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]">
          <polygon
            points={pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')}
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
        </svg>
      );
    }

    case 'ring_cyclopentadiene': {
      const pts = regularPolygonPoints(5, 12, 12.6, 7.8, -Math.PI / 2);
      const inner = regularPolygonPoints(5, 12, 12.6, 5.2, -Math.PI / 2);
      return (
        <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]">
          <polygon
            points={pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')}
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
          <line x1={inner[1].x} y1={inner[1].y} x2={inner[2].x} y2={inner[2].y} stroke="currentColor" strokeWidth="1.3" />
          <line x1={inner[3].x} y1={inner[3].y} x2={inner[4].x} y2={inner[4].y} stroke="currentColor" strokeWidth="1.3" />
        </svg>
      );
    }

    case 'ring_benzene': {
      const pts = regularPolygonPoints(6, 12, 12, 8.0, -Math.PI / 2);
      const inner = regularPolygonPoints(6, 12, 12, 5.3, -Math.PI / 2);
      return (
        <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]">
          <polygon
            points={pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')}
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
          <line x1={inner[0].x} y1={inner[0].y} x2={inner[1].x} y2={inner[1].y} stroke="currentColor" strokeWidth="1.3" />
          <line x1={inner[2].x} y1={inner[2].y} x2={inner[3].x} y2={inner[3].y} stroke="currentColor" strokeWidth="1.3" />
          <line x1={inner[4].x} y1={inner[4].y} x2={inner[5].x} y2={inner[5].y} stroke="currentColor" strokeWidth="1.3" />
        </svg>
      );
    }

    case 'ring_chair':
      return (
        <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]">
          <polygon
            points="2.5,15.5 7.5,8.5 14.5,11 21.5,8.5 16.5,15.5 9.5,13"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
        </svg>
      );

    case 'ring_chair_flip':
      return (
        <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]">
          <polygon
            points="21.5,15.5 16.5,8.5 9.5,11 2.5,8.5 7.5,15.5 14.5,13"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
        </svg>
      );

    case 'arrow_straight':
      return (
        <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]">
          <line x1="3" y1="12" x2="17" y2="12" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
          <polygon points="21.5,12 15,8.6 16.5,12 15,15.4" fill="currentColor" />
        </svg>
      );

    case 'arrow_equilibrium':
      return (
        <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]">
          <line x1="3" y1="9.5" x2="18" y2="9.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          <polygon points="21,10.2 15.5,6.2 16.8,10.2" fill="currentColor" />
          <line x1="21" y1="14.5" x2="6" y2="14.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          <polygon points="3,13.8 8.5,17.8 7.2,13.8" fill="currentColor" />
        </svg>
      );

    case 'arrow_resonance':
      return (
        <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]">
          <line x1="6.5" y1="12" x2="17.5" y2="12" stroke="currentColor" strokeWidth="1.6" />
          <polygon points="21.5,12 16,8.8 17.3,12 16,15.2" fill="currentColor" />
          <polygon points="2.5,12 8,8.8 6.7,12 8,15.2" fill="currentColor" />
        </svg>
      );

    case 'arrow_retrosynthesis':
      return (
        <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]">
          <line x1="3" y1="9.5" x2="17.5" y2="9.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          <line x1="3" y1="14.5" x2="17.5" y2="14.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          <polyline
            points="14.5,6.5 20.5,12 14.5,17.5"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );

    case 'mech_2e':
      return (
        <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]">
          <path
            d="M 4 17 Q 11 4, 18.5 13"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
          />
          <polygon points="20.8,16.5 15.5,13.6 18.2,13.2 19.6,10.5" fill="currentColor" />
        </svg>
      );

    case 'mech_1e':
      return (
        <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]">
          <path
            d="M 4 17 Q 11 4, 19.2 14.5"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
          />
          <polygon points="20.8,16.8 19.8,10.4 18.4,13.8" fill="currentColor" />
        </svg>
      );

    case 'sym_plus':
      return (
        <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]">
          <circle cx="12" cy="12" r="7.5" fill="none" stroke="currentColor" strokeWidth="1.5" />
          <line x1="8.2" y1="12" x2="15.8" y2="12" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
          <line x1="12" y1="8.2" x2="12" y2="15.8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
        </svg>
      );

    case 'sym_minus':
      return (
        <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]">
          <circle cx="12" cy="12" r="7.5" fill="none" stroke="currentColor" strokeWidth="1.5" />
          <line x1="8.2" y1="12" x2="15.8" y2="12" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
        </svg>
      );

    case 'sym_radical':
      return (
        <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]">
          <text x="8.5" y="16.5" fontSize="11" fontWeight="700" fill="currentColor">C</text>
          <circle cx="17.5" cy="9.5" r="2.6" fill="currentColor" />
        </svg>
      );

    case 'sym_lone_pair':
      return (
        <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]">
          <text x="12" y="18" textAnchor="middle" fontSize="11" fontWeight="700" fill="currentColor">O</text>
          <circle cx="9.2" cy="6.2" r="1.9" fill="currentColor" />
          <circle cx="14.8" cy="6.2" r="1.9" fill="currentColor" />
        </svg>
      );

    case 'bracket_square':
      return (
        <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]">
          <path
            d="M 8.5 5 H 5 V 19 H 8.5 M 15.5 5 H 19 V 19 H 15.5"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );

    case 'bracket_polymer':
      return (
        <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]">
          <path
            d="M 8 5 Q 4 12, 8 19 M 15 5 Q 19 12, 15 19"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
          />
          <text x="19" y="20" fontSize="8.5" fontStyle="italic" fontWeight="700" fill="currentColor">n</text>
        </svg>
      );
  }
}

const UPPER_TOOLS: ToolType[] = [
  'marquee',
  'eraser',
  'bond_single',
  'bond_double',
  'bond_triple',
  'bond_wedged',
  'bond_hashed',
  'bond_wavy',
  'acyclic_chain',
  'text',
];

const RING_TOOLS: ToolType[] = [
  'ring_3',
  'ring_4',
  'ring_5',
  'ring_6',
  'ring_7',
  'ring_8',
  'ring_cyclopentadiene',
  'ring_benzene',
  'ring_chair',
  'ring_chair_flip',
];

const PHASE3_TOOLS: ToolType[] = [
  'arrow_straight',
  'arrow_equilibrium',
  'arrow_resonance',
  'arrow_retrosynthesis',
  'mech_2e',
  'mech_1e',
  'sym_plus',
  'sym_minus',
  'sym_radical',
  'sym_lone_pair',
  'bracket_square',
  'bracket_polymer',
];

export const Toolbar: React.FC = () => {
  const activeTool = useChemStore((s) => s.activeTool);
  const setActiveTool = useChemStore((s) => s.setActiveTool);
  const [hoveredTool, setHoveredTool] = useState<{
    tool: ToolType;
    top: number;
  } | null>(null);

  const renderButton = (tool: ToolType) => {
    const isActive = activeTool === tool;
    const meta = TOOL_METADATA[tool];
    return (
      <button
        key={tool}
        type="button"
        aria-label={meta.label}
        onClick={() => setActiveTool(tool)}
        onMouseEnter={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          setHoveredTool({ tool, top: rect.top + rect.height / 2 });
        }}
        onMouseLeave={() => setHoveredTool(null)}
        className={`flex h-7 w-8 items-center justify-center rounded border transition-all ${
          isActive
            ? 'border-blue-600 bg-blue-100/90 text-blue-950 shadow-inner'
            : 'border-transparent bg-white/75 text-neutral-800 hover:border-neutral-300 hover:bg-white'
        }`}
      >
        {renderToolSvgIcon(tool)}
      </button>
    );
  };

  return (
    <aside className="relative flex w-[78px] shrink-0 flex-col border-r border-neutral-300 bg-[#ECEEF1] select-none z-20">
      <div className="flex h-5 shrink-0 items-center justify-center border-b border-neutral-300 bg-[#DFE2E7]">
        <div className="flex gap-0.5">
          <span className="h-1 w-1 rounded-full bg-neutral-500" />
          <span className="h-1 w-1 rounded-full bg-neutral-500" />
          <span className="h-1 w-1 rounded-full bg-neutral-500" />
          <span className="h-1 w-1 rounded-full bg-neutral-500" />
        </div>
      </div>

      <div className="flex-1 overflow-y-auto overflow-x-hidden py-1">
        <div className="grid grid-cols-2 gap-1 px-1.5">
          {UPPER_TOOLS.map(renderButton)}
        </div>

        <div className="mx-2 my-1 border-t border-neutral-300" />

        <div className="grid grid-cols-2 gap-1 px-1.5">
          {RING_TOOLS.map(renderButton)}
        </div>

        <div className="mx-2 my-1 border-t border-neutral-300" />

        <div className="grid grid-cols-2 gap-1 px-1.5 pb-1">
          {PHASE3_TOOLS.map(renderButton)}
        </div>
      </div>

      {hoveredTool && (
        <div
          style={{ top: hoveredTool.top }}
          className="pointer-events-none fixed left-[84px] -translate-y-1/2 rounded-md border border-neutral-800 bg-neutral-900 px-2.5 py-1.5 text-xs text-white shadow-lg z-50 whitespace-nowrap"
        >
          <div className="font-medium">
            {TOOL_METADATA[hoveredTool.tool].label}
          </div>
          <div className="text-[10px] text-neutral-300">
            Phím tắt: {TOOL_METADATA[hoveredTool.tool].shortcut}
          </div>
        </div>
      )}
    </aside>
  );
};
