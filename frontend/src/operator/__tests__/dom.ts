import type { ReactNode } from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { onTestFinished, vi } from 'vitest';

// A test file mounts more than once, and React reports every update outside
// `act` unless the environment says it is one for the whole file.
vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);

/**
 * Render a tree into a fresh element of the page, unmounted when the test
 * finishes, and let what it asks for land.
 * @param tree - what to render
 * @returns the element it renders into
 */
export async function mount(tree: ReactNode): Promise<HTMLElement> {
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  onTestFinished(async () => {
    await act(async () => {
      root.unmount();
    });
    host.remove();
  });
  await act(async () => {
    root.render(tree);
  });
  await settle();
  return host;
}

/**
 * Let every pending request, every code split downloaded, and the renders they
 * cause finish.
 */
export async function settle(): Promise<void> {
  for (let round = 0; round < 8; round++) {
    // eslint-disable-next-line no-await-in-loop -- each round lets the answers of the last land
    await act(async () => {
      await new Promise<void>((resolve) => {
        setTimeout(resolve, 0);
      });
    });
  }
}

/**
 * Type a value into a field the way React hears it: through the native setter,
 * then an `input` event.
 * @param input - the field
 * @param value - what is typed
 */
export async function type(
  input: HTMLInputElement | null,
  value: string,
): Promise<void> {
  if (input === null) throw new Error('there is no such field');
  await act(async () => {
    Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      'value',
    )?.set?.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await settle();
}

/**
 * Click an element, then let what it asked for land.
 * @param element - what is clicked
 */
export async function click(
  element: Element | null | undefined,
): Promise<void> {
  if (!(element instanceof HTMLElement)) {
    throw new Error('there is nothing to click');
  }
  await act(async () => {
    element.click();
  });
  await settle();
}
