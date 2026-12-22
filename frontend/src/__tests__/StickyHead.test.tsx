// @vitest-environment jsdom
import { afterEach, expect, test, vi } from 'vitest';

import { StickyHead } from '../StickyHead.tsx';

import { mount, unmountAll } from './dom.ts';

afterEach(() => {
  unmountAll();
  vi.restoreAllMocks();
});

function table() {
  return (
    <table>
      <StickyHead>
        <tr>
          <th>Who</th>
        </tr>
      </StickyHead>
      <tbody>
        <tr>
          <td>EPFL</td>
        </tr>
      </tbody>
    </table>
  );
}

test('the head may follow the page for the table height minus its own', () => {
  vi.spyOn(HTMLTableElement.prototype, 'offsetHeight', 'get').mockReturnValue(
    400,
  );
  vi.spyOn(
    HTMLTableSectionElement.prototype,
    'offsetHeight',
    'get',
  ).mockReturnValue(34);
  const head = mount(table()).host.querySelector('thead');

  expect(head?.className).toBe('monitor-sticky-head');
  expect(head?.style.getPropertyValue('--monitor-head-room')).toBe('366px');
});

test('a head as tall as its table does not move', () => {
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(34);
  const head = mount(table()).host.querySelector('thead');

  expect(head?.style.getPropertyValue('--monitor-head-room')).toBe('0px');
});
