// @ts-nocheck
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ShasSearchWorkspace } from '../talmud/components/ShasSearchWorkspace';
import { ShasSearchModal } from '../talmud/components/ShasSearchModal';
import { DafSearchPanel } from '../talmud/components/DafSearchPanel';
import { GeminiSettingsSection } from '../talmud/components/GeminiSettingsSection';
import type { DafPageData } from '../talmud/types/talmud';

const sampleDafData: DafPageData = {
  tractateId: 'Taanit',
  dafId: '2a',
  title: 'Taanit 2a',
  mishnah: [
    {
      id: 'taanit-2a-m1',
      source: 'mishnah',
      hebrewText: 'מֵאֵימָתַי מַזְכִּירִין גְּבוּרוֹת גְּשָׁמִים',
      translationKa: 'რა დროიდან იხსენიებენ წვიმის ძლიერებას',
    },
  ],
  gemara: [
    {
      id: 'taanit-2a-g1',
      source: 'gemara',
      hebrewText: 'תנא היכא קאי דקתני מאימתי',
      translationKa: 'საიდან გამოდის თანა, რომ ამბობს რა დროიდანო',
    },
  ],
  rashi: [
    {
      id: 'taanit-2a-r1',
      source: 'rashi',
      dibburHamatchil: 'מאימתי מזכירין',
      hebrewText: 'משיב הרוח ומוריד הגשם בברכה שניה',
      translationKa: 'ქარის მობერვისა და წვიმის მოვლენის ხსენება',
    },
  ],
  tosafot: [
    {
      id: 'taanit-2a-t1',
      source: 'tosafot',
      dibburHamatchil: 'תנא היכא קאי',
      hebrewText: 'קאי אברכות דאמרינן פרק אין עומדין',
      translationKa: 'თოსაფოთი განმარტავს თანას კითხვის საწყის კონტექსტს',
    },
  ],
};

describe('Shas Search UI & Integration Entry Points', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('filters sections, narrows tractates by Seder, previews context, and jumps with focus option', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () =>
      new Response(
        JSON.stringify({
          items: [
            {
              id: 'sef:rashi:Taanit:2a:1',
              tractateId: 'Taanit',
              tractateNameHe: 'תענית',
              tractateNameKa: 'თაანითი',
              sederId: 'moed',
              dafId: '2a',
              section: 'rashi',
              refHe: 'תענית דף ב ע״א · רש״י',
              sefariaRef: 'Rashi on Taanit 2a:1:1',
              snippetSegments: [
                { text: 'מאימתי ', match: true },
                { text: 'מזכירין משיב הרוח', match: false },
              ],
              plainSnippetHe: 'מאימתי מזכירין משיב הרוח',
              matchedPhraseHe: 'מאימתי מזכירין',
              translationKa: 'რაშის განმარტება წვიმის ხსენებაზე',
              sourceOrigin: 'sefaria',
              score: 18,
            },
          ],
          totalHits: 1,
          countsBySection: { mishnah: 0, gemara: 0, rashi: 1, tosafot: 0 },
          hasMore: false,
          degradedOffline: false,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );

    const onJumpToResult = vi.fn();
    render(
      <ShasSearchWorkspace
        currentDafData={sampleDafData}
        isDark={false}
        onJumpToResult={onJumpToResult}
      />
    );

    const input = screen.getByLabelText('მთელ შასში საძიებო ველი');
    expect(input).toHaveAttribute('data-crystal-input', 'true');
    fireEvent.change(input, { target: { value: 'משיב הרוח' } });

    // Open Crystal SearchableSelect for Seder and pick Seder Moed
    const sederTrigger = screen.getByRole('button', { name: 'სედერის ფილტრი' });
    fireEvent.click(sederTrigger);
    const moedOption = await screen.findByRole('option', { name: /სედერ მოყედი/i });
    fireEvent.click(moedOption);

    // Open Crystal SearchableSelect for Tractate and confirm Seder Moed narrowed out Berakhot
    const tractateTrigger = screen.getByRole('button', { name: 'ტრაქტატის ფილტრი' });
    fireEvent.click(tractateTrigger);
    expect(screen.getByRole('option', { name: /თაყანითი/i })).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: /ბერახოთი/i })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('option', { name: /თაყანითი/i }));

    fireEvent.submit(input.closest('form')!);

    await waitFor(() => {
      expect(screen.getAllByText('תענית דף ב ע״א · רש״י').length).toBeGreaterThan(0);
    });

    // Trigger Rashi focus CTA
    const focusBtns = screen.getAllByRole('button', { name: 'რაშის ფოკუს-რეჟიმით გახსნა' });
    fireEvent.click(focusBtns[0]);
    expect(onJumpToResult).toHaveBeenCalledTimes(1);
    expect(onJumpToResult.mock.calls[0][1]).toEqual({ focusCommentary: true });
  });

  it('opens ShasSearchModal via Ctrl+Shift+F / custom event and switches DafSearchPanel between tabs', () => {
    const onJump = vi.fn();
    render(<ShasSearchModal currentDafData={sampleDafData} isDark={false} onJumpToResult={onJump} />);

    act(() => {
      window.dispatchEvent(new CustomEvent('talmud-open-shas-search', { detail: { query: 'מאימתי' } }));
    });

    expect(screen.getByRole('dialog', { name: 'მთელ შასში ტექსტის ძიება' })).toBeInTheDocument();

    render(<DafSearchPanel spots={[]} onPick={vi.fn()} onHits={vi.fn()} />);
    act(() => {
      window.dispatchEvent(new CustomEvent('talmud-open-daf-search'));
    });

    const shasTab = screen.getByRole('tab', { name: 'მთელ შასში' });
    fireEvent.click(shasTab);
    expect(
      screen.getByText(/ძიება მთელ შასში \(37 ტრაქტატი/i)
    ).toBeInTheDocument();
  });

  it('uses Crystal Glass shell, collapsible starter phrases, and modern SearchableSelect in Settings', async () => {
    render(
      <>
        <ShasSearchModal currentDafData={sampleDafData} isDark onJumpToResult={vi.fn()} />
        <GeminiSettingsSection isDark />
      </>
    );

    act(() => {
      window.dispatchEvent(new CustomEvent('talmud-open-shas-search'));
    });

    const dialog = screen.getByRole('dialog', { name: 'მთელ შასში ტექსტის ძიება' });
    expect(dialog.className).toContain('crystal-window-shell');
    expect(dialog).toHaveAttribute('data-crystal-dark', 'true');

    const toggleHelpers = screen.getByRole('button', { name: /სწრაფი ფრაზები და ისტორია/i });
    const wasExpanded = toggleHelpers.getAttribute('aria-expanded') === 'true';
    fireEvent.click(toggleHelpers);
    expect(toggleHelpers).toHaveAttribute('aria-expanded', String(!wasExpanded));

    // Settings model picker is rendered as Crystal SearchableSelect instead of raw <select>
    const modelBtn = screen.getByRole('button', { name: 'მოდელის არჩევა' });
    expect(modelBtn).toHaveAttribute('aria-haspopup', 'listbox');
    fireEvent.click(modelBtn);
    expect(await screen.findByRole('option', { name: /ჭკვიანი ავტო-განაწილება/i })).toBeInTheDocument();
  });
});
