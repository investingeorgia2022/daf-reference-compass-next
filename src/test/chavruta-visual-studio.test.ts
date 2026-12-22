import { describe, expect, it, vi } from 'vitest';
import {
  SHOW_VISUAL_TOOL_NAME,
  isSafeHttpsUrl,
  normalizeVisualKind,
  sanitizeDiagramSpec,
  sanitizeGalleryImages,
  sanitizeMapData,
  sanitizeVisualArtifact,
  validateVisualToolArgs,
} from '../features/chavruta/visualTypes';
import { processLiveToolCalls } from '../server/chavrutaLiveBridge';

describe('chavruta visual types & validation', () => {
  it('normalizes visual kind aliases across English, Hebrew, and Georgian', () => {
    expect(normalizeVisualKind('map')).toBe('map');
    expect(normalizeVisualKind('რუკა')).toBe('map');
    expect(normalizeVisualKind('რუქა ბაბილონის')).toBe('map');
    expect(normalizeVisualKind('מפה')).toBe('map');

    expect(normalizeVisualKind('diagram')).toBe('diagram');
    expect(normalizeVisualKind('ანიმირებული სქემა')).toBe('diagram');
    expect(normalizeVisualKind('תרשים')).toBe('diagram');

    expect(normalizeVisualKind('images')).toBe('images');
    expect(normalizeVisualKind('photo')).toBe('images');
    expect(normalizeVisualKind(undefined)).toBe('images');
  });

  it('validates show_visual_explanation tool arguments safely', () => {
    const okShow = validateVisualToolArgs({
      kind: 'map',
      mode: 'show',
      topic: 'ბაბილონის აკადემიები',
      prompt: 'Show Sura, Pumbedita, and Nehardea along the Euphrates.',
    });
    expect(okShow).toEqual({
      ok: true,
      kind: 'map',
      mode: 'show',
      topic: 'ბაბილონის აკადემიები',
      prompt: 'Show Sura, Pumbedita, and Nehardea along the Euphrates.',
    });

    const fallbackOffer = validateVisualToolArgs({
      kind: 'სქემა',
      mode: 'invalid_mode',
      topic: 'ციცითის კვანძები',
    });
    expect(fallbackOffer.ok).toBe(true);
    if (fallbackOffer.ok) {
      expect(fallbackOffer.kind).toBe('diagram');
      expect(fallbackOffer.mode).toBe('offer');
      expect(fallbackOffer.prompt).toBe('ციცითის კვანძები');
    }

    expect(validateVisualToolArgs(undefined)).toEqual({ ok: false, reason: 'missing_args' });
    expect(validateVisualToolArgs({ kind: 'images', mode: 'show', topic: '   ', prompt: '' })).toEqual({
      ok: false,
      reason: 'missing_topic',
    });
  });

  it('enforces HTTPS-only URLs and deduplicates Wikimedia gallery images', () => {
    expect(isSafeHttpsUrl('https://upload.wikimedia.org/a.jpg')).toBe(true);
    expect(isSafeHttpsUrl('http://upload.wikimedia.org/a.jpg')).toBe(false);
    expect(isSafeHttpsUrl('javascript:alert(1)')).toBe(false);
    expect(isSafeHttpsUrl('data:image/svg+xml,<svg/>')).toBe(false);

    const imgs = sanitizeGalleryImages([
      {
        id: '1',
        title: 'Temple Model',
        imageUrl: 'https://upload.wikimedia.org/temple.jpg',
        thumbUrl: 'https://upload.wikimedia.org/temple_thumb.jpg',
        sourcePageUrl: 'javascript:alert(1)',
        description: 'Second Temple model in Jerusalem',
        credit: 'Author',
        license: 'CC BY-SA 4.0',
        width: 1200,
        height: 800,
      },
      {
        id: '1-dup',
        title: 'Duplicate',
        imageUrl: 'https://upload.wikimedia.org/temple.jpg',
        thumbUrl: 'https://upload.wikimedia.org/temple_thumb.jpg',
      },
      {
        id: 'bad',
        title: 'Insecure',
        imageUrl: 'http://example.com/a.jpg',
        thumbUrl: 'https://example.com/a_t.jpg',
      },
    ]);

    expect(imgs).toHaveLength(1);
    expect(imgs[0]?.sourcePageUrl).toBe('https://upload.wikimedia.org/temple.jpg');
    expect(imgs[0]?.width).toBe(1200);
  });

  it('sanitizes diagram specs and strips unsafe SVG elements/paths/colors', () => {
    const spec = sanitizeDiagramSpec({
      title: 'ბეთ ჰამიკდაშის გეგმა',
      subtitle: 'ნაბიჯ-ნაბიჯ',
      viewBoxWidth: 800,
      viewBoxHeight: 500,
      steps: [
        { step: 1, title: 'გარე ეზო', caption: 'ეზრათ ნაშიმ' },
        { step: 2, title: 'წმინდა ადგილი', caption: 'ჰეიხალი' },
      ],
      elements: [
        {
          id: 'r1',
          type: 'rect',
          step: 1,
          x: 40,
          y: 40,
          width: 300,
          height: 200,
          fill: 'url(javascript:alert(1))',
          stroke: '#f3cb77',
          animate: 'fade',
        },
        {
          id: 'bad-path',
          type: 'path',
          step: 1,
          d: 'M10 10 L20 20; onclick=alert(1)',
        },
        {
          id: 'good-path',
          type: 'path',
          step: 2,
          d: 'M 100 100 L 200 100 L 200 200 Z',
          stroke: '#ffe8a6',
          animate: 'draw',
        },
        {
          id: 'bad-script',
          type: 'script',
          step: 1,
        },
        {
          id: 't1',
          type: 'text',
          step: 2,
          x: 150,
          y: 150,
          text: 'היכל',
          fill: '#ffffff',
        },
      ],
    });

    expect(spec).not.toBeNull();
    expect(spec?.elements).toHaveLength(3);
    expect(spec?.elements[0]?.fill).toBe('#d4a44a');
    expect(spec?.elements.some((el) => el.id === 'bad-path')).toBe(false);
    expect(spec?.elements.some((el) => el.id === 'bad-script')).toBe(false);
    expect(spec?.elements[1]?.id).toBe('good-path');

    expect(
      sanitizeDiagramSpec({
        title: 'Empty',
        steps: [{ step: 1, title: 'Only bad', caption: 'x' }],
        elements: [{ id: 'x', type: 'foreignObject', step: 1 }],
      })
    ).toBeNull();
  });

  it('sanitizes map data, drops invalid coords, and validates route pin references', () => {
    const map = sanitizeMapData({
      title: 'იერუსალიმი და ბაბილონი',
      pins: [
        { id: 'jer', label: 'იერუსალიმი', lat: 31.778, lng: 35.235, description: 'Beit HaMikdash' },
        { id: 'sura', label: 'სურა', lat: 32.16, lng: 44.52, description: 'Yeshiva of Rav' },
        { id: 'bad', label: 'Invalid', lat: 199, lng: 35, description: 'Out of bounds' },
      ],
      routes: [
        { id: 'r1', label: 'Route', pinIds: ['jer', 'sura'], color: '#f3cb77' },
        { id: 'r2', label: 'Broken', pinIds: ['jer', 'missing'] },
      ],
    });

    expect(map).not.toBeNull();
    expect(map?.pins).toHaveLength(2);
    expect(map?.routes).toHaveLength(1);
    expect(map?.routes[0]?.pinIds).toEqual(['jer', 'sura']);
    expect(map?.center.lat).toBeCloseTo((31.778 + 32.16) / 2, 2);
  });

  it('rejects empty visual artifacts without images, diagram, or map', () => {
    expect(
      sanitizeVisualArtifact({
        id: 'vis_1',
        kind: 'images',
        topic: 'Empty',
      })
    ).toBeNull();

    const valid = sanitizeVisualArtifact({
      id: 'vis_2',
      kind: 'images',
      topic: 'Menorah',
      images: [
        {
          id: 'm1',
          title: 'Menorah',
          imageUrl: 'https://upload.wikimedia.org/menorah.jpg',
          thumbUrl: 'https://upload.wikimedia.org/menorah_t.jpg',
        },
      ],
    });
    expect(valid?.id).toBe('vis_2');
    expect(valid?.images).toHaveLength(1);
  });

  it('processes show_visual_explanation live tool calls and rejects invalid payloads', () => {
    const emit = vi.fn();
    const responses = processLiveToolCalls(
      [
        {
          id: 'tc-1',
          name: SHOW_VISUAL_TOOL_NAME,
          args: {
            kind: 'diagram',
            mode: 'offer',
            topic: 'ციცითის კვანძები',
            prompt: 'Step by step tying 7-8-11-13 windings',
          },
        },
        {
          id: 'tc-2',
          name: SHOW_VISUAL_TOOL_NAME,
          args: {
            kind: 'map',
            mode: 'show',
            topic: '',
            prompt: '',
          },
        },
      ],
      emit
    );

    expect(emit).toHaveBeenCalledTimes(1);
    expect(emit).toHaveBeenCalledWith({
      type: 'visual_explanation',
      kind: 'diagram',
      mode: 'offer',
      topic: 'ციცითის კვანძები',
      prompt: 'Step by step tying 7-8-11-13 windings',
    });
    expect(responses[0]?.response).toMatchObject({ result: 'ok', kind: 'diagram', mode: 'offer' });
    expect(responses[1]?.response).toMatchObject({ result: 'rejected', reason: 'missing_topic' });
  });
});
