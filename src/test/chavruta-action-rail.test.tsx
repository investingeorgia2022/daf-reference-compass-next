import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render } from '@testing-library/react';
import { ChavrutaActionRail } from '../features/chavruta/ChavrutaActionRail';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function mockHorizontalMetrics(
  el: HTMLElement,
  { scrollWidth, clientWidth, scrollLeft }: { scrollWidth: number; clientWidth: number; scrollLeft: number },
) {
  Object.defineProperty(el, 'scrollWidth', { configurable: true, get: () => scrollWidth });
  Object.defineProperty(el, 'clientWidth', { configurable: true, get: () => clientWidth });
  let currentScrollLeft = scrollLeft;
  Object.defineProperty(el, 'scrollLeft', {
    configurable: true,
    get: () => currentScrollLeft,
    set: (val: number) => {
      currentScrollLeft = val;
    },
  });
  Object.defineProperty(el, 'scrollBy', {
    configurable: true,
    value: ({ left }: { left?: number }) => {
      currentScrollLeft += left ?? 0;
    },
  });
}

describe('ChavrutaActionRail', () => {
  it('hides edge arrows when all buttons fit without overflow', () => {
    const { getByTestId, queryByTestId } = render(
      <ChavrutaActionRail>
        <button type="button" className="chavruta-medallion-chip">ტექსტი</button>
        <button type="button" className="chavruta-medallion-chip">ვიზუალი</button>
      </ChavrutaActionRail>,
    );
    const scroller = getByTestId('chavruta-action-scroll-rail');
    mockHorizontalMetrics(scroller, { scrollWidth: 220, clientWidth: 320, scrollLeft: 0 });
    fireEvent.scroll(scroller);

    expect(queryByTestId('chavruta-rail-scroll-prev')).toBeNull();
    expect(queryByTestId('chavruta-rail-scroll-next')).toBeNull();
  });

  it('shows subtle edge arrows when overflowing and scrolls on click (LTR)', () => {
    const { getByTestId, queryByTestId } = render(
      <ChavrutaActionRail>
        <button type="button" className="chavruta-medallion-chip">ტექსტი</button>
        <button type="button" className="chavruta-medallion-chip">ვიზუალი</button>
        <button type="button" className="chavruta-medallion-chip">დაფთან სინქი</button>
        <button type="button" className="chavruta-medallion-chip">ეკრანი</button>
        <button type="button" className="chavruta-medallion-chip">მოწვევა</button>
      </ChavrutaActionRail>,
    );

    const scroller = getByTestId('chavruta-action-scroll-rail');
    mockHorizontalMetrics(scroller, { scrollWidth: 520, clientWidth: 220, scrollLeft: 0 });
    fireEvent.scroll(scroller);

    expect(queryByTestId('chavruta-rail-scroll-prev')).toBeNull();
    const nextBtn = getByTestId('chavruta-rail-scroll-next');
    expect(nextBtn.getAttribute('aria-label')).toBe('Scroll right');

    fireEvent.click(nextBtn);
    fireEvent.scroll(scroller);
    expect(scroller.scrollLeft).toBeGreaterThan(0);
    expect(getByTestId('chavruta-rail-scroll-prev')).toBeTruthy();
  });

  it('mirrors scroll arrow labels and direction in RTL mode', () => {
    const { getByTestId } = render(
      <ChavrutaActionRail isRtl>
        <button type="button" className="chavruta-medallion-chip">טקסט</button>
        <button type="button" className="chavruta-medallion-chip">ויזואלי</button>
        <button type="button" className="chavruta-medallion-chip">הזמנה</button>
      </ChavrutaActionRail>,
    );
    const scroller = getByTestId('chavruta-action-scroll-rail');
    mockHorizontalMetrics(scroller, { scrollWidth: 460, clientWidth: 200, scrollLeft: 0 });
    fireEvent.scroll(scroller);

    const nextBtn = getByTestId('chavruta-rail-scroll-next');
    expect(nextBtn.getAttribute('aria-label')).toBe('Scroll left');
    fireEvent.click(nextBtn);
    expect(scroller.scrollLeft).toBeLessThan(0);
  });
});
