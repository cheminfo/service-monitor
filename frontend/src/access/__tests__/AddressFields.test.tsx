// @vitest-environment jsdom
import { act, useState } from 'react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

import {
  byText,
  click,
  mount,
  textsOf,
  typeInto,
  unmountAll,
} from '../../__tests__/dom.ts';
import { AddressFields } from '../AddressFields.tsx';

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
});

afterEach(() => {
  unmountAll();
  vi.unstubAllGlobals();
});

test('a range shows what is fixed in it, and the addresses it holds', () => {
  const { host } = open('128.178.0.0/15');

  expect(textsOf(host, '.monitor-bits__values')).toStrictEqual([
    '128',
    '178–179',
    '0–255',
    '0–255',
  ]);
  expect(host.querySelectorAll('.monitor-bit--fixed')).toHaveLength(15);
  expect(host.querySelectorAll('.monitor-bit--free')).toHaveLength(17);
  expect(host.querySelector('.monitor-span')?.textContent).toBe(
    '128.178.0.0 – 128.179.255.255131,072 addresses',
  );
});

test('a click on a bit fixes the range up to it, or frees it', () => {
  const { host, value } = open('128.178.4.7/15');

  press(host, 23);

  expect(value()).toBe('128.178.4.7/24');

  press(host, 16);

  expect(value()).toBe('128.178.4.7/16');
});

test('the arrow keys move the limit by one bit, and stop at its ends', () => {
  const { host, value } = open('192.0.2.0/31');

  strike(host, 'ArrowRight');
  strike(host, 'ArrowRight');

  expect(value()).toBe('192.0.2.0/32');
  expect(host.querySelector('.monitor-span__count')?.textContent).toBe(
    'This address alone',
  );

  strike(host, 'ArrowLeft');

  expect(value()).toBe('192.0.2.0/31');
});

test('a host name and a text that is neither are said in words', () => {
  const { host } = open('lab.example.org\n192.0.2\n');

  expect(textsOf(host, '.monitor-address__words')).toStrictEqual([
    'A host name, looked up every five minutes.',
    'Not an address, a range or a host name yet.',
  ]);
});

test('an address is added, a list pasted fills a field for each, one is removed', () => {
  const { host, value } = open('192.0.2.1');
  click(byText(host, 'button', 'Add an address'));

  expect(value()).toBe('192.0.2.1\n');
  expect(document.activeElement?.getAttribute('aria-label')).toBe('Address 2');

  paste(host, 1, '198.51.100.0/24\nlab.example.org');

  expect(value()).toBe('192.0.2.1\n198.51.100.0/24\nlab.example.org');

  typeInto(host.querySelector('[aria-label="Address 3"]'), '203.0.113.9');
  click(host.querySelector('[aria-label="Remove 198.51.100.0/24"]'));

  expect(value()).toBe('192.0.2.1\n203.0.113.9');
});

function open(addresses: string) {
  let current = addresses;
  function Form() {
    const [value, setValue] = useState(addresses);
    return (
      <AddressFields
        id="addresses"
        addresses={value}
        onChange={(changed) => {
          current = changed;
          setValue(changed);
        }}
      />
    );
  }
  const { host } = mount(<Form />);
  return { host, value: () => current };
}

/**
 * Press a bit: jsdom lays nothing out, so what is under the pointer is told.
 * @param host - where the range is drawn
 * @param index - the bit
 */
function press(host: HTMLElement, index: number) {
  const bits = host.querySelector<HTMLElement>('.monitor-bits');
  const bit = host.querySelectorAll('.monitor-bit')[index];
  if (!bits || !bit) throw new Error('there is no such bit');
  bits.setPointerCapture = () => undefined;
  document.elementFromPoint = () => bit;
  act(() => {
    bit.dispatchEvent(
      new MouseEvent('pointerdown', { bubbles: true, button: 0 }),
    );
  });
}

function strike(host: HTMLElement, key: string) {
  act(() => {
    host
      .querySelector('.monitor-bits')
      ?.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
  });
}

function paste(host: HTMLElement, index: number, text: string) {
  const event = new Event('paste', { bubbles: true, cancelable: true });
  Object.assign(event, { clipboardData: { getData: () => text } });
  act(() => {
    host.querySelectorAll('input')[index]?.dispatchEvent(event);
  });
}
