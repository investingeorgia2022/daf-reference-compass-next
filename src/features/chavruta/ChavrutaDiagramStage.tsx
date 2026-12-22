import React, { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Pause, Play, RotateCcw } from 'lucide-react';
import type { DiagramElement, DiagramSpec } from './visualTypes';

export interface ChavrutaDiagramStageProps {
  diagram: DiagramSpec;
  lang?: string;
}

function renderSvgElement(
  el: DiagramElement,
  activeStep: number,
  reducedMotion: boolean
): React.ReactNode {
  if (el.step > activeStep) return null;
  const isCurrentStep = el.step === activeStep;
  const baseOpacity = el.opacity ?? 1;
  const effectiveOpacity = isCurrentStep ? baseOpacity : Math.max(0.28, baseOpacity * 0.72);
  const transition = reducedMotion ? 'none' : 'opacity 360ms ease, stroke-width 240ms ease';

  const commonProps = {
    opacity: effectiveOpacity,
    fill: el.fill ?? (el.type === 'text' ? '#f5f0e3' : 'none'),
    stroke: el.stroke ?? (el.type === 'text' ? 'none' : '#f3cb77'),
    strokeWidth: el.strokeWidth ?? (el.type === 'text' ? 0 : 2),
    ...(el.strokeDasharray ? { strokeDasharray: el.strokeDasharray } : {}),
    style: { transition },
  };

  if (el.type === 'rect') {
    return (
      <rect
        key={el.id}
        x={el.x ?? 0}
        y={el.y ?? 0}
        width={el.width ?? 60}
        height={el.height ?? 40}
        rx={el.rx ?? 4}
        {...commonProps}
      />
    );
  }
  if (el.type === 'circle') {
    return (
      <circle
        key={el.id}
        cx={el.x ?? 0}
        cy={el.y ?? 0}
        r={el.r ?? 16}
        {...commonProps}
      />
    );
  }
  if (el.type === 'ellipse') {
    return (
      <ellipse
        key={el.id}
        cx={el.x ?? 0}
        cy={el.y ?? 0}
        rx={el.rx ?? 24}
        ry={el.ry ?? 14}
        {...commonProps}
      />
    );
  }
  if (el.type === 'line') {
    return (
      <line
        key={el.id}
        x1={el.x ?? 0}
        y1={el.y ?? 0}
        x2={el.x2 ?? (el.x ?? 0) + 40}
        y2={el.y2 ?? el.y ?? 0}
        strokeLinecap="round"
        {...commonProps}
      />
    );
  }
  if (el.type === 'polyline' && el.points) {
    return (
      <polyline
        key={el.id}
        points={el.points}
        strokeLinecap="round"
        strokeLinejoin="round"
        {...commonProps}
      />
    );
  }
  if (el.type === 'path' && el.d) {
    return (
      <path
        key={el.id}
        d={el.d}
        strokeLinecap="round"
        strokeLinejoin="round"
        {...commonProps}
      />
    );
  }
  if (el.type === 'text' && el.text) {
    return (
      <text
        key={el.id}
        x={el.x ?? 0}
        y={el.y ?? 0}
        fontSize={el.fontSize ?? 13}
        textAnchor={el.textAnchor ?? 'middle'}
        fontWeight={el.fontWeight ?? 'normal'}
        fill={el.fill && el.fill !== 'none' ? el.fill : '#f5f0e3'}
        opacity={isCurrentStep ? 1 : 0.72}
        style={{ transition, fontFamily: 'inherit' }}
      >
        {el.text}
      </text>
    );
  }
  return null;
}

export const ChavrutaDiagramStage: React.FC<ChavrutaDiagramStageProps> = ({ diagram, lang = 'ka' }) => {
  const totalSteps = Math.max(1, diagram.steps.length);
  const [activeStep, setActiveStep] = useState<number>(1);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);

  const reducedMotion = useMemo(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return false;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }, []);

  useEffect(() => {
    setActiveStep(1);
    setIsPlaying(false);
  }, [diagram]);

  useEffect(() => {
    if (!isPlaying || reducedMotion || totalSteps <= 1) return;
    const timer = window.setInterval(() => {
      setActiveStep((prev) => {
        if (prev >= totalSteps) {
          setIsPlaying(false);
          return totalSteps;
        }
        return prev + 1;
      });
    }, 2400);
    return () => window.clearInterval(timer);
  }, [isPlaying, reducedMotion, totalSteps]);

  const currentMeta = diagram.steps[Math.min(activeStep - 1, diagram.steps.length - 1)] ?? diagram.steps[0];

  return (
    <div className="flex h-full min-h-0 w-full flex-col gap-3">
      <div className="relative flex min-h-[260px] flex-1 items-center justify-center overflow-hidden rounded-xl border border-amber-200/20 bg-[#080e1c] p-2 sm:p-4">
        <svg
          role="img"
          aria-label={diagram.title}
          viewBox={`0 0 ${diagram.viewBoxWidth} ${diagram.viewBoxHeight}`}
          className="h-full max-h-[52vh] w-full max-w-full select-none"
          preserveAspectRatio="xMidYMid meet"
        >
          <defs>
            <pattern id="chavruta-grid-dots" width="28" height="28" patternUnits="userSpaceOnUse">
              <circle cx="1" cy="1" r="0.8" fill="rgba(243,203,119,0.08)" />
            </pattern>
          </defs>
          <rect
            x="0"
            y="0"
            width={diagram.viewBoxWidth}
            height={diagram.viewBoxHeight}
            fill="url(#chavruta-grid-dots)"
          />
          {diagram.elements.map((el) => renderSvgElement(el, activeStep, reducedMotion))}
        </svg>
      </div>

      {/* Step playback controls */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200/15 bg-[#0f172a]/85 px-3 py-2">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={activeStep <= 1}
            onClick={() => {
              setIsPlaying(false);
              setActiveStep((s) => Math.max(1, s - 1));
            }}
            aria-label={lang === 'ka' ? 'წინა ნაბიჯი' : 'Previous step'}
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-white/15 bg-[#151e34] text-amber-100 hover:bg-white/10 disabled:opacity-40 cursor-pointer"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <button
            type="button"
            data-testid="chavruta-diagram-play-btn"
            onClick={() => {
              if (activeStep >= totalSteps && !isPlaying) {
                setActiveStep(1);
                setIsPlaying(true);
                return;
              }
              setIsPlaying((p) => !p);
            }}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-amber-300/50 bg-amber-400/20 px-3 text-[12px] font-semibold text-amber-100 hover:bg-amber-400/30 cursor-pointer whitespace-nowrap"
          >
            {isPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
            <span>{isPlaying ? (lang === 'ka' ? 'პაუზა' : 'Pause') : lang === 'ka' ? 'გაშვება' : 'Play'}</span>
          </button>
          <button
            type="button"
            disabled={activeStep >= totalSteps}
            onClick={() => {
              setIsPlaying(false);
              setActiveStep((s) => Math.min(totalSteps, s + 1));
            }}
            aria-label={lang === 'ka' ? 'შემდეგი ნაბიჯი' : 'Next step'}
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-white/15 bg-[#151e34] text-amber-100 hover:bg-white/10 disabled:opacity-40 cursor-pointer"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => {
              setIsPlaying(false);
              setActiveStep(1);
            }}
            aria-label={lang === 'ka' ? 'განულება' : 'Reset'}
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-white/15 bg-[#151e34] text-amber-100/80 hover:bg-white/10 cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
        </div>

        <span className="text-[11.5px] font-medium text-amber-200/85 tabular-nums">
          {lang === 'ka' ? 'ნაბიჯი' : 'Step'} {activeStep} / {totalSteps}
        </span>
      </div>

      {currentMeta && (
        <div className="space-y-1 px-0.5">
          <h4 className="text-[13.5px] font-semibold text-amber-100">{currentMeta.title}</h4>
          {currentMeta.caption && (
            <p className="text-[12.5px] leading-relaxed text-amber-50/80">{currentMeta.caption}</p>
          )}
          {currentMeta.sourceNote && (
            <p className="text-[11px] text-amber-200/60">{currentMeta.sourceNote}</p>
          )}
        </div>
      )}
    </div>
  );
};
