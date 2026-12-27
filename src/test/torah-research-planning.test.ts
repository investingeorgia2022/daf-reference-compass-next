import { describe, expect, it } from 'vitest';
import { buildTorahResearchPlan } from '@/server/torahRetrieval';

describe('multi-part Torah research planning', () => {
  it('adds tradition comparison and timing/condition analysis when asked', () => {
    const plan = buildTorahResearchPlan(
      'האם יש הבדל בין מנהג ספרדי ואשכנזי, ומה הדין אם עשתה תנאי לפני הדלקת נרות שבת?',
    );
    expect(plan.some((step) => step.includes('Compare Sephardic'))).toBe(true);
    expect(plan.some((step) => step.includes('timing, conditions'))).toBe(true);
    expect(plan.some((step) => step.includes('do not omit any numbered part'))).toBe(true);
  });

  it('requires contemporary tradition sources to be text-verified before citation', () => {
    const plan = buildTorahResearchPlan('Compare Sephardic and Ashkenazic Shabbat candle customs.');
    expect(plan.some((step) => step.includes('Seek relevant contemporary responsa'))).toBe(true);
    expect(plan.some((step) => step.includes('exact retrieved text'))).toBe(true);
  });

  it('adds dispute mapping only when the question raises a dispute', () => {
    const plan = buildTorahResearchPlan('Compare the disputed opinions about this halacha.');
    expect(plan.some((step) => step.includes('Map each dispute'))).toBe(true);
  });

  it('always requires explicit evidence and an unresolved-evidence statement', () => {
    const plan = buildTorahResearchPlan('What is the rule?');
    expect(plan[1]).toContain('exact passages');
    expect(plan.at(-1)).toContain('what remains unresolved');
  });
});
