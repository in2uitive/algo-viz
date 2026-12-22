import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { AiSystemDesignView } from './AiSystemDesignView';

afterEach(cleanup);

const openTab = () => {
  render(<AiSystemDesignView />);
  fireEvent.click(screen.getByRole('tab', { name: 'LLM Serving' }));
};
const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
const setSlots = (value: string) => fireEvent.change(screen.getByLabelText('Slots'), { target: { value } });
const cells = (testId: string) => within(screen.getByTestId(testId)).getAllByRole('row').map((row) => [...row.children].map((c) => c.textContent).join('|'));

describe('LlmServingView', () => {
  it('opens from its tab with the banner, controls, queue, timeline, totals for both modes, code and playback', () => {
    openTab();
    expect(screen.getByRole('tab', { name: 'LLM Serving' })).toHaveAttribute('aria-selected', 'true');
    for (const id of ['serving-banner', 'serving-queue', 'code-panel', 'step-counter']) expect(screen.getByTestId(id)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Static' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Continuous' })).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByLabelText('Slots')).toHaveValue('3');

    expect(cells('serving-timeline')).toEqual([
      'tick|1|2|3|4|5|6|7|8|9|10|11|12',
      'slot 1|A|A|×|×|×|×|×|×|D|D|D|D',
      'slot 2|B|B|B|B|B|B|B|B|E|E||',
      'slot 3|C|C|C|×|×|×|×|×|F|F|F|',
    ]);
    expect(cells('serving-totals')).toEqual(['|Static|Continuous', 'Ticks to finish|12|8', 'Slots busy|61%|92%', 'Average wait|4.0 ticks|1.7 ticks']);
  });

  it('updates the timeline and totals when the mode, slot count or scenario changes', () => {
    openTab();
    click('Continuous');
    expect(cells('serving-timeline').slice(1)).toEqual([
      'slot 1|A|A|D|D|D|D||||||',
      'slot 2|B|B|B|B|B|B|B|B||||',
      'slot 3|C|C|C|E|E|F|F|F||||',
    ]);
    setSlots('4');
    expect(cells('serving-timeline')).toHaveLength(5);
    expect(cells('serving-totals')[1]).toBe('Ticks to finish|11|8');
    click('Same Length');
    expect(cells('serving-totals')[1]).toBe('Ticks to finish|8|8');
  });

  it('jumps to the finished run when a control changes partway through', () => {
    openTab();
    for (const change of [() => click('Continuous'), () => setSlots('2'), () => click('Late Arrivals')]) {
      click('Reset');
      expect(screen.getByTestId('step-narration')).not.toHaveTextContent('finished in');
      change();
      expect(screen.getByTestId('step-narration')).toHaveTextContent('finished in');
    }
  });

  it('steps through a run: the queue, the current tick and the code line follow each phase', () => {
    openTab();
    const activeLine = () => document.querySelector('[data-code-active="true"]');
    const slotOne = () => cells('serving-timeline')[1];
    expect(screen.getByTestId('serving-queue')).toHaveTextContent('empty');

    click('Reset');
    expect(screen.getByTestId('serving-queue')).toHaveTextContent('D: 4 tokensE: 2 tokensF: 3 tokens');
    expect(activeLine()).toHaveTextContent('queue.take');
    click('Step Forward');
    expect(activeLine()).toHaveTextContent('model.next_token');
    expect(slotOne()).toBe('slot 1|A|||||||||||');

    click('Step Forward');
    click('Step Forward');
    expect(activeLine()).toHaveTextContent('if not r.done');
    expect(slotOne()).toBe('slot 1|A|A||||||||||'); // A has left, but tick 3 has not run yet
    click('Step Forward');
    expect(slotOne()).toBe('slot 1|A|A|×|||||||||');
  });
});
