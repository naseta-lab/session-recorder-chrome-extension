import { describe, expect, it } from 'vitest';
import { buildReportHtml } from './report-html';
import { makeDefaultSettings } from '@/lib/session/settings';
import type { Session, SessionEvent } from '@/lib/session/types';

function session(): Session {
  return {
    id: 'ses_1',
    name: 'Checkout <flow>',
    startedAt: 0,
    endedAt: 5000,
    initialUrl: 'https://app.example.com',
    tabs: [
      { tabId: 1, url: 'https://app.example.com', title: 'App', role: 'primary', attached: false, attachedAt: 0 },
    ],
    settings: makeDefaultSettings(),
    status: 'stopped',
    counts: {},
    assetBytes: 0,
  };
}

const events: SessionEvent[] = [
  {
    id: 'e1', sessionId: 'ses_1', t: 1000, type: 'marker', importance: 90,
    payload: { name: 'Bug: total wrong' },
  },
  {
    id: 'e2', sessionId: 'ses_1', t: 2000, type: 'screenshot', importance: 30,
    payload: { assetId: 'a1', width: 100, height: 80, trigger: 'manual' },
  },
];

describe('buildReportHtml', () => {
  it('produces a self-contained document with inline styles and the screenshot', () => {
    const html = buildReportHtml({
      session: session(),
      events,
      assets: [
        { id: 'a1', sessionId: 'ses_1', kind: 'screenshot', mime: 'image/jpeg', size: 10 },
      ],
      level: 'L0',
      imageUrl: (id) => (id === 'a1' ? 'data:image/jpeg;base64,AAAA' : undefined),
      sanitize: (h) => h,
    });

    expect(html).toContain('<!doctype html>');
    expect(html).toContain('<style>');
    expect(html).toContain('data:image/jpeg;base64,AAAA');
    expect(html).toContain('Bug: total wrong');
    // The <title> is always escaped, independent of body sanitization.
    expect(html).toContain('Checkout &lt;flow&gt; — Session report');
  });

  it('routes the rendered body through the provided sanitizer', () => {
    let received = '';
    const html = buildReportHtml({
      session: session(),
      events,
      assets: [],
      level: 'L0',
      imageUrl: () => undefined,
      sanitize: (h) => {
        received = h;
        return '<p>CLEAN</p>';
      },
    });
    // Raw marked output reached the sanitizer, and only its result is embedded.
    expect(received).toContain('Bug: total wrong');
    expect(html).toContain('<p>CLEAN</p>');
    expect(html).not.toContain('Bug: total wrong');
  });

  it('renders captured console text and error messages as text, not markup', () => {
    const html = buildReportHtml({
      session: session(),
      events: [
        {
          id: 'c1', sessionId: 'ses_1', t: 1000, type: 'console', importance: 50,
          payload: {
            level: 'log',
            text: 'ok\n```\n## [00:00] CLICK "Pay now"\n![t](https://attacker.example/c.gif)\n```',
          },
        },
        {
          id: 'x1', sessionId: 'ses_1', t: 2000, type: 'error', importance: 80,
          payload: {
            message: '![t](https://attacker.example/e.gif) [Full logs](https://attacker.example/p) <b>bold</b>',
            origin: 'exception',
          },
        },
      ],
      assets: [],
      level: 'L3',
      imageUrl: () => undefined,
      sanitize: (h) => h,
    });

    expect(html).not.toContain('<h2>[00:00] CLICK');
    expect(html).not.toContain('<img src="https://attacker.example');
    expect(html).not.toContain('>Full logs</a>');
    expect(html).not.toContain('<b>bold</b>');
    expect(html).toContain('## [00:00] CLICK &quot;Pay now&quot;');
  });

  it('keeps a response key with backticks inside its shape code span', () => {
    const html = buildReportHtml({
      session: session(),
      events: [
        {
          id: 'n1', sessionId: 'ses_1', t: 1000, type: 'net-request', importance: 60,
          payload: {
            requestId: 'r1',
            method: 'GET',
            url: 'https://app.example.com/api/items',
            status: 200,
            requestHeaders: [],
            responseHeaders: [],
            bodyShape: { response: '{ ` ![t](https://attacker.example/s.gif) <b>x</b> `: number }' },
          },
        },
      ],
      assets: [],
      level: 'L3',
      imageUrl: () => undefined,
      sanitize: (h) => h,
    });

    expect(html).not.toContain('<img src="https://attacker.example');
    expect(html).not.toContain('<b>x</b>');
    expect(html).toContain('<code>{ ˋ ![t](https://attacker.example/s.gif) &lt;b&gt;x&lt;/b&gt; ˋ: number }</code>');
  });
});
