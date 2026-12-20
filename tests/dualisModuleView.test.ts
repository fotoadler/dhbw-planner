import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { DualisView } from '../src/ui/DualisView';
import type { UseDualis } from '../src/ui/useDualis';

it.each(['overview', 'exams'] as const)('opens details in %s, retries failures and retains results', async page => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const host = document.createElement('div');
  const root = createRoot(host);
  const module = { id: 'A', name: 'Mathe', credits: '5', grade: '1,7', passed: true };
  const loadModuleExams = vi.fn().mockRejectedValueOnce(new Error('timeout')).mockResolvedValue([
    { name: 'Klausur (100%)', moduleName: 'Modulabschlussleistungen', semester: 'SoSe 2025', grade: '1,7' },
    { name: 'Kosten- und Leistungsrechnung (Prof. Dr. Muster)', moduleName: 'Modulabschlussleistungen', semester: '', grade: '', points: '25,0' },
    { name: 'Finanzierung und Investition (Prof. Dr. Beispiel)', moduleName: 'Modulabschlussleistungen', semester: '', grade: '', points: '28,0' },
    { name: 'Medien (30 Punkte)', moduleName: '', semester: '', grade: '', points: '26,5', maxPoints: '30' },
    { name: 'Praxis (2)', moduleName: '', semester: 'WS', grade: 'b' },
    { name: 'Klausur (50%)', moduleName: '', semester: 'SoSe 2025', grade: '1,9' },
    { name: 'Klausur oder Portfolio (50%)', moduleName: 'W3BW_601.2 Statistik (MA-WG22A)', semester: 'WS', grade: '1,3', points: '28' },
    { name: 'Klausur', moduleName: 'Analysis', semester: 'WS', grade: '2,0' },
  ]);
  const dualis = { loginState: 'logged-in', loadExams: vi.fn(), loadModuleExams,
    dashboard: { modules: [module], semesters: ['WS'] }, semesterModules: [module],
    selectedSemester: 'WS' } as unknown as UseDualis;
  try {
    act(() => root.render(createElement(DualisView, { dualis, page })));
    expect(loadModuleExams).not.toHaveBeenCalled();
    const button = host.querySelector<HTMLButtonElement>('.dualis-module__button')!;
    await act(async () => button.click());
    expect(button.getAttribute('aria-expanded')).toBe('true');
    await act(async () => host.querySelector<HTMLButtonElement>('.dualis-exams button')!.click());
    expect(Array.from(host.querySelectorAll('.dualis-exam'), row =>
      Array.from(row.children, cell => cell.textContent))).toEqual([
      ['Kosten- und Leistungsrechnung', '25 Pkt.'], ['Finanzierung und Investition', '28 Pkt.'],
      ['Medien', '26,5/30 Pkt.'], ['Praxis', 'Bestanden'], ['Klausur (SoSe 2025)', '1,9'],
      ['Statistik', '1,3'], ['Analysis', '2,0'],
    ]);
    act(() => button.click());
    expect(host.textContent).not.toContain('Statistik');
    act(() => button.click());
    expect(loadModuleExams).toHaveBeenCalledTimes(2);
  } finally {
    act(() => root.unmount());
    vi.unstubAllGlobals();
  }
});
