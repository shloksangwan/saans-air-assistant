// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';
import { announce, byId, el, replaceChildren, svg } from '../../src/ui/dom.js';

describe('el', () => {
  it('treats text as text, never as markup', () => {
    const node = el('p', { text: '<img src=x onerror="alert(1)">' });
    expect(node.querySelector('img')).toBeNull();
    expect(node.textContent).toBe('<img src=x onerror="alert(1)">');
  });

  it('appends string children as text nodes', () => {
    const node = el('div', {}, '<b>bold?</b>', 42, null, false, el('span', { text: 'ok' }));
    expect(node.querySelector('b')).toBeNull();
    expect(node.textContent).toBe('<b>bold?</b>42ok');
  });

  it('sets attributes, skipping false and undefined', () => {
    const input = el('input', {
      attrs: { type: 'checkbox', checked: true, disabled: false, title: undefined },
    });
    expect(input.getAttribute('type')).toBe('checkbox');
    expect(input.hasAttribute('checked')).toBe(true);
    expect(input.hasAttribute('disabled')).toBe(false);
    expect(input.hasAttribute('title')).toBe(false);
  });

  it('sets custom properties through the CSSOM', () => {
    const bar = el('span', { style: { '--share': '42%' } });
    expect(bar.style.getPropertyValue('--share')).toBe('42%');
    expect(bar.hasAttribute('style') && bar.getAttribute('style')?.includes('<')).toBe(false);
  });

  it('wires event listeners', () => {
    const onClick = vi.fn();
    el('button', { on: { click: onClick } }).click();
    expect(onClick).toHaveBeenCalledTimes(1);
  });
});

describe('svg', () => {
  it('creates elements in the SVG namespace', () => {
    const circle = svg('circle', { r: 5 });
    expect(circle.namespaceURI).toBe('http://www.w3.org/2000/svg');
    expect(circle.getAttribute('r')).toBe('5');
  });
});

describe('replaceChildren and byId', () => {
  it('replaces every child', () => {
    const parent = el('div', {}, el('p'), el('p'));
    replaceChildren(parent, 'only');
    expect(parent.childNodes).toHaveLength(1);
    expect(parent.textContent).toBe('only');
  });

  it('fails loudly when the page is missing an element', () => {
    expect(() => byId('missing')).toThrow('Missing #missing');
  });
});

describe('announce', () => {
  it('writes to the shared live region', async () => {
    vi.useFakeTimers();
    document.body.append(el('p', { attrs: { id: 'announcer', 'aria-live': 'polite' } }));
    announce('Air quality in Pune: 89.');
    await vi.advanceTimersByTimeAsync(60);
    expect(byId('announcer').textContent).toBe('Air quality in Pune: 89.');
    vi.useRealTimers();
  });
});
