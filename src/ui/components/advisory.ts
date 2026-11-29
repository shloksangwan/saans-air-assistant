import { el, replaceChildren } from '../dom.js';

/** The community message, with copy and (where supported) native share. */
export function renderAdvisory(root: HTMLElement, text: string | null): void {
  if (!text) {
    replaceChildren(
      root,
      el('p', {
        className: 'muted',
        text: 'A message for your neighbours appears here once the air has been read.',
      }),
    );
    return;
  }
  const status = el('p', { className: 'advisory__status', attrs: { role: 'status' } });
  const copy = el('button', {
    className: 'button',
    text: 'Copy message',
    attrs: { type: 'button' },
    on: {
      click: async () => {
        try {
          await navigator.clipboard.writeText(text);
          status.textContent = 'Copied. Paste it into your society, school or family group.';
        } catch {
          status.textContent =
            'Copying is blocked in this browser. Select the text and copy it by hand.';
        }
      },
    },
  });
  const share =
    typeof navigator.share === 'function'
      ? el('button', {
          className: 'button button--quiet',
          text: 'Share',
          attrs: { type: 'button' },
          on: {
            click: () => {
              navigator.share({ title: 'Air update', text }).catch(() => undefined);
            },
          },
        })
      : null;

  replaceChildren(
    root,
    el('pre', {
      className: 'advisory__text',
      text,
      attrs: { tabindex: 0, 'aria-label': 'Message for your neighbours' },
    }),
    el('div', { className: 'advisory__actions' }, copy, share),
    status,
  );
}
