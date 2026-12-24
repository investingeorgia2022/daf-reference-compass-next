import { describe, expect, it, vi, beforeEach } from 'vitest';
import {
  buildDibburHamatchilLinks,
  wordsMatch,
  type DhHotspotLike,
} from '../talmud/utils/dibburHamatchilMatcher';
import { computeHoverTooltipPosition } from '../talmud/utils/tooltipPosition';
import {
  clearSearchReturnSnapshot,
  getSearchReturnSnapshot,
  RESTORE_DAF_SEARCH_EVENT,
  saveSearchReturnSnapshot,
  triggerReturnToSearch,
} from '../talmud/utils/searchReturnSnapshot';
import { getTargetScrollTop } from '../talmud/utils/scrollToTarget';

let seq = 0;
function makeWord(
  section: DhHotspotLike['section'],
  word: string,
  rowId: string,
  x: number,
  extra: Partial<DhHotspotLike> = {}
): DhHotspotLike {
  seq += 1;
  return {
    id: `${section}-${seq}-${word}`,
    section,
    word,
    rowId,
    leftPct: x,
    topPct: Number(rowId.replace(/\D/g, '') || 1) * 3,
    widthPct: 6,
    heightPct: 2,
    ...extra,
  };
}

function row(
  section: DhHotspotLike['section'],
  rowNum: number,
  words: Array<string | { w: string; stop?: '.' | ':'; marker?: boolean; quote?: boolean }>
): DhHotspotLike[] {
  return words.map((entry, idx) => {
    const obj = typeof entry === 'string' ? { w: entry } : entry;
    const extra: Partial<DhHotspotLike> = {};
    if (obj.stop !== undefined) extra.stopAfter = obj.stop;
    if (obj.marker !== undefined) extra.isSmallMarker = obj.marker;
    if (obj.quote) extra.quoteAfter = '"';
    return makeWord(section, obj.w, `${section}-${rowNum}`, 90 - idx * 8, extra);
  });
}

describe('Ta’anit 6a Rashi ↔ Gemara DH linking fixes', () => {
  beforeEach(() => {
    seq = 0;
  });

  it('links all 6 Ta’anit 6a ink pairs cleanly without breaking global wordsMatch', () => {
    // Global wordsMatch must NEVER substitute ס↔ש indiscriminately
    expect(wordsMatch('מסיר', 'משיר')).toBe(false);
    expect(wordsMatch('סור', 'שור')).toBe(false);

    const hotspots: DhHotspotLike[] = [
      // Gemara main text
      ...row('gemara', 1, ['ת"ר', 'יורה', 'שמורה', 'את', 'הבריות', 'ולהכניס', 'את', 'פירותיהן']),
      ...row('gemara', 2, ['או', 'אינו', 'אלא', 'שמשיר', 'את', 'הפירות', 'ומשטיף', 'את', 'הזרעים']),
      ...row('gemara', 3, ['מה', 'מלקוש', 'לברכה', 'שמפיל', 'את', 'הבתים', 'ומעלה', 'את', 'הסקאין']),
      ...row('gemara', 4, ['איזו', 'היא', 'רביעה', 'ראשונה', 'הבכירה', 'בשלשה', 'במרחשון']),
      ...row('gemara', 5, ['אין', 'היחידים', 'מתענין', 'עד', 'שיגיע', 'ראש', 'חדש', 'כסליו']),
      ...row('gemara', 6, ['אמר', 'רב', 'חסדא', 'הלכה', "כר'", 'יוסי', 'אמימר', 'מתני', 'להא']),
      ...row('gemara', 7, ['שבעה', 'ימים', 'זה', 'אחר', 'זה', 'אמר', 'רב', 'חסדא', 'הלכה', "כר'", 'יוסי', 'בשלמא']),

      // Rashi commentary (chronological stream)
      ...row('rashi', 10, ['ולהכניס', { w: 'פירותיהן', stop: '.' }, 'שלא', { w: 'יתקלקלו', stop: ':' }]),
      ...row('rashi', 11, ['מסיר', { w: 'פירותיהן', stop: '.' }, 'כגון', { w: 'אתרוגים', stop: ':' }]),
      ...row('rashi', 12, ['מה', 'מלקוש', { w: 'לברכה', stop: '.' }, { w: 'שואל', stop: ':' }]),
      ...row('rashi', 13, ['שמעלה', { w: 'סקאים', stop: '.' }, 'מיני', { w: 'עופות', stop: ':' }]),
      ...row('rashi', 14, ['הי', { w: 'רביעה', stop: '.' }, 'איזה', { w: 'זמן', stop: ':' }]),
      ...row('rashi', 15, [
        'אין',
        'היחידים',
        'מתענין',
        { w: "כו'", stop: '.' },
        'שמתענין',
        { w: 'יחידים', stop: ':' },
      ]),
      ...row('rashi', 16, [{ w: '(ה)', marker: true }, { w: 'יחידים', stop: '.' }, { w: 'הצבור', stop: ':' }]),
      ...row('rashi', 17, ['אמר', 'רב', 'חסדא', 'הלכה', "כר'", { w: 'יוסי', stop: '.' }, { w: 'הלכה', stop: ':' }]),
      ...row('rashi', 18, [
        'נראה',
        'לרבי',
        'דהכי',
        'גרסינן',
        'אמר',
        'רב',
        'חסדא',
        'הלכה',
        "כר'",
        { w: 'יוסי', stop: '.' },
        { w: 'כך', stop: ':' },
      ]),
    ];

    const byId = new Map(hotspots.map((h) => [h.id, h]));
    const { links, roles } = buildDibburHamatchilLinks(hotspots);
    const rashiLinks = links.filter((l) => l.commentator === 'rashi');
    const findLink = (dhContains: string) =>
      rashiLinks.find((l) =>
        l.dhIds
          .map((id) => byId.get(id)?.word || '')
          .join(' ')
          .includes(dhContains)
      );
    const mainText = (link?: typeof rashiLinks[number]) =>
      link ? link.mainIds.map((id) => byId.get(id)?.word || '').join(' ') : '';

    // 1. Red: ולהכניס פירותיהן <-> ולהכניס את פירותיהן
    expect(mainText(findLink('ולהכניס פירותיהן'))).toBe('ולהכניס את פירותיהן');

    // 2. Blue: מסיר פירותיהן <-> שמשיר את הפירות
    expect(mainText(findLink('מסיר פירותיהן'))).toBe('שמשיר את הפירות');

    // 3. Brown (upper): שמעלה סקאים <-> ומעלה את הסקאין
    expect(mainText(findLink('שמעלה סקאים'))).toBe('ומעלה את הסקאין');

    // 4. Brown (lower): הי רביעה <-> איזו היא רביעה
    expect(mainText(findLink('הי רביעה'))).toBe('איזו היא רביעה');

    // 5. Black (lower): יחידים sub-phrase drill-down points to Gemara היחידים inside אין היחידים מתענין
    const yechidimLink = rashiLinks.find(
      (l) => l.dhIds.length === 1 && l.dhIds[0] !== undefined && byId.get(l.dhIds[0])?.word === 'יחידים'
    );
    expect(mainText(yechidimLink)).toBe('היחידים');
    const gemaraYechidim = hotspots.find((h) => h.section === 'gemara' && h.word === 'היחידים')!;
    expect(roles.get(gemaraYechidim.id)?.rashi).toBe(yechidimLink?.key);

    // 6. Yellow (lower): נראה לרבי דהכי גרסינן אמר רב חסדא הלכה כר' יוסי -> 2nd occurrence
    const hgLink = findLink('נראה לרבי דהכי גרסינן');
    expect(hgLink).toBeTruthy();
    expect(hgLink?.hachiGarsinan).toBe(true);
    const firstAmr = hotspots.find((h) => h.rowId === 'gemara-6' && h.word === 'אמר')!;
    const secondAmr = hotspots.find((h) => h.rowId === 'gemara-7' && h.word === 'אמר')!;
    expect(hgLink?.mainIds.includes(secondAmr.id)).toBe(true);
    expect(hgLink?.mainIds.includes(firstAmr.id)).toBe(false);
  });

  it('also links משיר פירותיהן (shin) to שמשיר את הפירות', () => {
    const hotspots: DhHotspotLike[] = [
      ...row('gemara', 1, ['יורה', 'שמורה', 'שמשיר', 'את', 'הפירות', 'ומשטיף', 'מלקוש', 'לברכה']),
      ...row('rashi', 10, ['משיר', { w: 'פירותיהן', stop: '.' }, { w: 'כגון', stop: ':' }]),
      ...row('rashi', 11, ['מלקוש', { w: 'לברכה', stop: '.' }, { w: 'שואל', stop: ':' }]),
    ];
    const byId = new Map(hotspots.map((h) => [h.id, h]));
    const { links } = buildDibburHamatchilLinks(hotspots);
    const mashir = links.find((l) => l.dhIds.some((id) => byId.get(id)?.word === 'משיר'));
    expect(mashir?.mainIds.map((id) => byId.get(id)?.word).join(' ')).toBe('שמשיר את הפירות');
  });
});

describe('Hover tooltip live positioning', () => {
  it('places a short tooltip flush (8px) above a bottom-edge quote without floating gap', () => {
    const anchor = { left: 500, top: 610, right: 620, bottom: 632, width: 120, height: 22 };
    const pos = computeHoverTooltipPosition({
      anchorRect: anchor,
      tipSize: { width: 390, height: 125 },
      viewport: { width: 1280, height: 720 },
      gap: 8,
      edgePad: 12,
    });
    expect(pos.placement).toBe('above');
    // Tooltip bottom = pos.top + 125 must equal anchor.top - 8 = 602
    expect(pos.top + 125).toBe(anchor.top - 8);
    // Caret aims right at anchor center X (560)
    expect(pos.left + pos.arrowLeft).toBe(560);
  });

  it('places tooltip flush (8px) below when room below is sufficient and avoids top obstruction', () => {
    const anchor = { left: 100, top: 130, right: 200, bottom: 152, width: 100, height: 22 };
    const pos = computeHoverTooltipPosition({
      anchorRect: anchor,
      tipSize: { width: 320, height: 140 },
      viewport: { width: 1024, height: 768 },
      topObstruction: 72,
      gap: 8,
      edgePad: 12,
    });
    expect(pos.placement).toBe('below');
    expect(pos.top).toBe(anchor.bottom + 8);
    expect(pos.left).toBe(12); // clamped to viewport edge
    expect(pos.left + pos.arrowLeft).toBe(150);
  });
});

describe('Search return snapshot & scroll obstruction', () => {
  beforeEach(() => {
    clearSearchReturnSnapshot();
  });

  it('restores in-daf search snapshot with exact scrollTop', () => {
    const listener = vi.fn();
    window.addEventListener(RESTORE_DAF_SEARCH_EVENT, listener);
    saveSearchReturnSnapshot({
      scope: 'daf',
      query: 'מלקוש',
      activeIndex: 2,
      listScrollTop: 184,
      listHeight: 220,
      listCollapsed: false,
    });
    expect(getSearchReturnSnapshot()?.query).toBe('מלקוש');
    expect(triggerReturnToSearch()).toBe(true);
    expect(listener).toHaveBeenCalledTimes(1);
    const detail = (listener.mock.calls[0]?.[0] as CustomEvent).detail;
    expect(detail.snapshot.listScrollTop).toBe(184);
    expect(detail.snapshot.activeIndex).toBe(2);
    window.removeEventListener(RESTORE_DAF_SEARCH_EVENT, listener);
  });

  it('restores Shas search modal snapshot with filters and scroll positions', () => {
    const listener = vi.fn();
    window.addEventListener('talmud-open-shas-search', listener);
    saveSearchReturnSnapshot({
      scope: 'shas',
      source: 'modal',
      query: 'רביעה ראשונה',
      workspace: {
        query: 'רביעה ראשונה',
        selectedSections: ['gemara', 'rashi'],
        sederId: 'moed',
        tractateId: 'taanit',
        matchMode: 'exact',
        includeAiSemantic: false,
        page: 1,
        selectedItemId: 'item-4',
        workspaceScrollTop: 95,
        resultsScrollTop: 310,
      },
    });
    expect(triggerReturnToSearch()).toBe(true);
    expect(listener).toHaveBeenCalledTimes(1);
    const detail = (listener.mock.calls[0]?.[0] as CustomEvent).detail;
    expect(detail.restoreSnapshot.resultsScrollTop).toBe(310);
    expect(detail.restoreSnapshot.tractateId).toBe('taanit');
    window.removeEventListener('talmud-open-shas-search', listener);
  });

  it('accounts for open [data-daf-search-panel] in getTargetScrollTop', () => {
    const container = document.createElement('div');
    const target = document.createElement('div');
    const searchPanel = document.createElement('div');
    searchPanel.setAttribute('data-daf-search-panel', 'true');
    container.appendChild(target);
    document.body.appendChild(searchPanel);
    document.body.appendChild(container);

    Object.defineProperties(container, {
      offsetHeight: { value: 600 },
      clientHeight: { value: 600 },
      scrollHeight: { value: 2000 },
      scrollTop: { value: 200, writable: true },
      clientTop: { value: 0 },
    });
    container.getBoundingClientRect = () =>
      ({ top: 0, bottom: 600, left: 0, right: 800, width: 800, height: 600 }) as DOMRect;
    target.getBoundingClientRect = () =>
      ({ top: 200, bottom: 224, left: 100, right: 200, width: 100, height: 24 }) as DOMRect;
    searchPanel.getBoundingClientRect = () =>
      ({ top: 0, bottom: 120, left: 0, right: 800, width: 800, height: 120 }) as DOMRect;

    const topWithPanel = getTargetScrollTop(target, container, 0.42);
    searchPanel.remove();
    const topWithoutPanel = getTargetScrollTop(target, container, 0.42);
    expect(topWithPanel).toBeLessThan(topWithoutPanel);

    container.remove();
  });
});
