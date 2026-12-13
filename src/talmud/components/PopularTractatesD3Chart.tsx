import React, { useMemo, useState } from "react";
import * as d3 from "d3";
import { motion, useReducedMotion } from "motion/react";
import { TrendingUp, ArrowUpRight } from "lucide-react";
import type { AppTheme } from "../types/talmud";
import type { TopTractateStat } from "../utils/tractateSearchStats";

interface PopularTractatesD3ChartProps {
  stats: TopTractateStat[];
  onSelectTractate: (tractateId: string) => void;
  theme?: AppTheme;
  isDark?: boolean;
}

interface PackRootDatum {
  children: TopTractateStat[];
}

const CHART_WIDTH = 132;
const CHART_HEIGHT = 56;

const PALETTE_DARK = [
  { fill: "#B58932", edge: "#DFC27C", text: "#FFFBEB", sub: "#DFC27C" },
  { fill: "#C69E4B", edge: "#E4CFA3", text: "#F0F9FF", sub: "#E4CFA3" },
  { fill: "#818CF8", edge: "#C7D2FE", text: "#EEF2FF", sub: "#C7D2FE" },
  { fill: "#34D399", edge: "#A7F3D0", text: "#ECFDF5", sub: "#A7F3D0" },
  { fill: "#FB7185", edge: "#FECDD3", text: "#FFF1F2", sub: "#FECDD3" },
];

const PALETTE_LIGHT = [
  { fill: "#D97706", edge: "#92400E", text: "#202430", sub: "#78350F" },
  { fill: "#B88624", edge: "#075985", text: "#0C2D48", sub: "#9A6F1C" },
  { fill: "#6366F1", edge: "#4338CA", text: "#1E1B4B", sub: "#4338CA" },
  { fill: "#059669", edge: "#065F46", text: "#064E3B", sub: "#047857" },
  { fill: "#E11D48", edge: "#9F1239", text: "#4C0519", sub: "#BE123C" },
];

export const PopularTractatesD3Chart: React.FC<PopularTractatesD3ChartProps> = ({
  stats,
  onSelectTractate,
  theme = "sanctuary-3d",
  isDark = true,
}) => {
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const reduceMotion = useReducedMotion();

  const isCelestial = theme === "celestial-slate";
  const useDarkPalette = isDark && !isCelestial;
  const palette = useDarkPalette ? PALETTE_DARK : PALETTE_LIGHT;

  const packedNodes = useMemo(() => {
    if (!stats.length) return [];
    const hierarchy = d3
      .hierarchy<PackRootDatum | TopTractateStat>({ children: stats })
      .sum((d) => ("count" in d ? Math.pow(Math.max(d.count, 1), 0.65) : 0))
      .sort((a, b) => (b.value ?? 0) - (a.value ?? 0));

    const packLayout = d3
      .pack<PackRootDatum | TopTractateStat>()
      .size([CHART_WIDTH, CHART_HEIGHT])
      .padding(3);

    const packed = packLayout(hierarchy);
    const fallbackColors = palette[0] ?? {
      fill: "#B58932",
      edge: "#DFC27C",
      text: "#FFFBEB",
      sub: "#DFC27C",
    };
    return packed.leaves().map((leaf, idx) => {
      const datum = leaf.data as TopTractateStat;
      return {
        ...datum,
        x: leaf.x,
        y: leaf.y,
        r: leaf.r,
        rank: idx + 1,
        colors: palette[idx % palette.length] ?? fallbackColors,
      };
    });
  }, [stats, palette]);

  const activeStat = useMemo(() => {
    if (!packedNodes.length) return null;
    if (!hoveredId) return packedNodes[0];
    return packedNodes.find((n) => n.tractateId === hoveredId) ?? packedNodes[0];
  }, [packedNodes, hoveredId]);

  if (!stats.length) return null;

  return (
    <div
      data-d3-tractates-chart="true"
      className={`crystal-window-trough rounded-xl px-2.5 py-1.5 transition-colors ${
        useDarkPalette ? "text-slate-100" : "text-[#202430]"
      }`}
    >
      <div className="flex items-center justify-between gap-2 mb-1">
        <div className="flex items-center gap-1 min-w-0">
          <TrendingUp
            className={`w-3 h-3 shrink-0 ${
              useDarkPalette ? "text-amber-300" : "text-amber-700"
            }`}
          />
          <span
            className={`text-[10px] font-extrabold tracking-tight truncate ${
              useDarkPalette ? "text-amber-100/90" : "text-[#202430]"
            }`}
          >
            ბოლო 30 დღის ტოპ 5 ტრაქტატი
          </span>
        </div>
        {activeStat && (
          <button
            type="button"
            data-raw-btn="true"
            data-flat-btn="true"
            onClick={() => onSelectTractate(activeStat.tractateId)}
            className={`inline-flex items-center gap-0.5 text-[10px] font-extrabold cursor-pointer transition-opacity hover:opacity-85 shrink-0 tabular-nums ${
              useDarkPalette ? "text-amber-300" : "text-amber-700"
            }`}
          >
            <span>
              {activeStat.shortNameKa} · {activeStat.count} ({activeStat.sharePct}%)
            </span>
            <ArrowUpRight className="w-2.5 h-2.5" />
          </button>
        )}
      </div>

      <div className="w-full flex flex-row items-center gap-2">
        <svg
          viewBox={`0 0 ${CHART_WIDTH} ${CHART_HEIGHT}`}
          role="img"
          aria-label="ბოლო 30 დღის ტოპ 5 ძიებული ტრაქტატის D3 დიაგრამა"
          className="w-[108px] sm:w-[132px] h-[46px] sm:h-[52px] overflow-visible select-none shrink-0"
        >
          <defs>
            {packedNodes.map((node) => (
              <radialGradient
                key={`grad-${node.tractateId}`}
                id={`d3-tractate-bubble-${node.tractateId}`}
                cx="35%"
                cy="26%"
                r="72%"
              >
                <stop
                  offset="0%"
                  stopColor={node.colors.fill}
                  stopOpacity={useDarkPalette ? 0.52 : 0.32}
                />
                <stop
                  offset="100%"
                  stopColor={node.colors.fill}
                  stopOpacity={useDarkPalette ? 0.16 : 0.12}
                />
              </radialGradient>
            ))}
          </defs>
          {packedNodes.map((node, i) => {
            const isActive = hoveredId === node.tractateId;
            const showCount = node.r >= 15;
            const maxLabelWidth = Math.max(12, node.r * 1.65);
            const charFitFont = maxLabelWidth / Math.max(node.shortNameKa.length * 0.65, 1);
            const nameFontSize = Math.max(4.8, Math.min(7.4, node.r * 0.34, charFitFont));
            return (
              <motion.g
                key={node.tractateId}
                initial={reduceMotion ? { opacity: 1 } : { opacity: 0, scale: 0.88 }}
                animate={{
                  opacity: 1,
                  scale: isActive && !reduceMotion ? 1.06 : 1,
                }}
                transition={{
                  duration: reduceMotion ? 0 : 0.25,
                  delay: reduceMotion ? 0 : i * 0.03,
                  ease: [0.37, 0, 0.63, 1],
                }}
                style={{
                  transformOrigin: `${node.x}px ${node.y}px`,
                  cursor: "pointer",
                }}
                role="button"
                tabIndex={0}
                aria-label={`${node.nameKa} — ${node.count} ძიება ბოლო 30 დღეში`}
                onMouseEnter={() => setHoveredId(node.tractateId)}
                onFocus={() => setHoveredId(node.tractateId)}
                onMouseLeave={() => setHoveredId(null)}
                onClick={() => onSelectTractate(node.tractateId)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    onSelectTractate(node.tractateId);
                  }
                }}
              >
                <circle
                  cx={node.x}
                  cy={node.y}
                  r={node.r}
                  fill={`url(#d3-tractate-bubble-${node.tractateId})`}
                  stroke={node.colors.edge}
                  strokeWidth={isActive ? 1.6 : 1}
                  strokeOpacity={isActive ? 0.96 : 0.72}
                />
                <text
                  x={node.x}
                  y={showCount ? node.y - node.r * 0.14 : node.y}
                  textAnchor="middle"
                  dominantBaseline="central"
                  fill={node.colors.text}
                  fontSize={nameFontSize}
                  fontWeight={800}
                >
                  {node.shortNameKa}
                </text>
                {showCount && (
                  <text
                    x={node.x}
                    y={node.y + node.r * 0.34}
                    textAnchor="middle"
                    dominantBaseline="central"
                    fill={node.colors.sub}
                    fontSize={5.5}
                    fontWeight={700}
                    style={{ fontVariantNumeric: "tabular-nums" }}
                  >
                    {node.count}
                  </text>
                )}
              </motion.g>
            );
          })}
        </svg>

        <div className="flex-1 min-w-0 flex flex-wrap items-center gap-1">
          {packedNodes.map((node) => {
            const isActive = activeStat?.tractateId === node.tractateId;
            return (
              <button
                key={`legend-${node.tractateId}`}
                type="button"
                data-raw-btn="true"
                data-flat-btn="true"
                onMouseEnter={() => setHoveredId(node.tractateId)}
                onFocus={() => setHoveredId(node.tractateId)}
                onClick={() => onSelectTractate(node.tractateId)}
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border text-[10px] leading-tight cursor-pointer transition-all active:scale-[0.98] ${
                  isActive
                    ? useDarkPalette
                      ? "bg-amber-400/20 border-amber-300/70 text-amber-100"
                      : "bg-amber-600/15 border-amber-500/70 text-[#202430]"
                    : useDarkPalette
                      ? "bg-[#0A1E3D]/70 border-amber-300/20 hover:bg-amber-400/12 hover:border-amber-300/35 text-slate-200"
                      : "bg-white/75 border-amber-200/80 hover:bg-amber-50 text-[#202430]"
                }`}
              >
                <span
                  className="w-1.5 h-1.5 rounded-full shrink-0"
                  style={{ backgroundColor: node.colors.fill }}
                />
                <span className="font-bold truncate max-w-[76px]">{node.shortNameKa}</span>
                <span className="font-semibold opacity-80 tabular-nums shrink-0">
                  {node.count}·{node.sharePct}%
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
