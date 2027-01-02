// @ts-expect-error Node typings are intentionally excluded from frontend app code.
import { readdirSync, readFileSync } from 'node:fs';
import '@testing-library/jest-dom/vitest';
import { cleanup, configure } from '@testing-library/react';
import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import { afterEach, beforeEach, vi } from 'vitest';

// Mock ResizeObserver for happy-dom (needed by TutorialOverlay)
if (typeof globalThis.ResizeObserver === 'undefined') {
  globalThis.ResizeObserver = class ResizeObserver {
    observe = vi.fn();
    unobserve = vi.fn();
    disconnect = vi.fn();
  } as unknown as typeof globalThis.ResizeObserver;
}

// Mock matchMedia for happy-dom (needed by useReducedMotion)
Object.defineProperty(window, 'matchMedia', {
  writable: true,
  value: vi.fn().mockImplementation((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  })),
});

// Global framer-motion mock: render motion.* as plain HTML elements
vi.mock('framer-motion', async () => {
  const React = await import('react');
  function createMotionProxy() {
    return new Proxy(
      {},
      {
        get: (_target: Record<string, unknown>, prop: string) =>
          React.forwardRef((props: Record<string, unknown>, ref: React.Ref<HTMLElement>) => {
            const {
              initial: _i,
              animate: _a,
              exit: _e,
              transition: _t,
              whileHover: _wh,
              whileTap: _wt,
              layout: _l,
              layoutId: _li,
              ...rest
            } = props;
            return React.createElement(prop, { ...rest, ref });
          }),
      },
    );
  }
  const AnimatePresence = ({ children }: { children: React.ReactNode }) =>
    React.createElement(React.Fragment, null, children);
  return { motion: createMotionProxy(), AnimatePresence };
});

// Global howler mock: keep the 200+ page/hook tests that render inside
// SoundProvider (via renderWithProviders) from hitting real Web Audio in
// jsdom/happy-dom once the central sound taps fire on every exec.
// Files that need to assert on Howl behavior re-mock 'howler' locally,
// which overrides this global mock.
vi.mock('howler', () => {
  class MockHowl {
    play = vi.fn(() => 1);
    volume = vi.fn();
    rate = vi.fn();
    stop = vi.fn();
    on = vi.fn();
    once = vi.fn();
    unload = vi.fn();
  }
  return {
    Howl: MockHowl,
    Howler: { ctx: { state: 'running' }, autoUnlock: true },
  };
});

import { buildResources } from '../i18n/buildResources';

// Read the locale JSON straight from disk. import.meta.glob turns each of the
// ~800 files into its own module, and every test file paid for that again:
// it was about 90% of the setup time.
function readLocale(lang: 'ja' | 'en'): Record<string, Record<string, string>> {
  const dir = `src/i18n/locales/${lang}`;
  const files: string[] = readdirSync(dir).filter((file: string) => file.endsWith('.json'));
  return Object.fromEntries(files.map((file) => [file, JSON.parse(readFileSync(`${dir}/${file}`, 'utf8'))]));
}

const jaModules = readLocale('ja');
const enModules = readLocale('en');

// Tests include the lazy namespaces eagerly so callers don't have to
// orchestrate dynamic imports inside jsdom — the runtime path that
// loads `discover` on /discover mount is covered by a dedicated test.
const jaResources = buildResources(jaModules, { skipLazy: false });
const enResources = buildResources(enModules, { skipLazy: false });

i18n.use(initReactI18next).init({
  lng: 'ja',
  fallbackLng: 'ja',
  defaultNS: 'common',
  ns: Object.keys(jaResources),
  resources: {
    ja: jaResources,
    en: enResources,
  },
  interpolation: { escapeValue: false },
});

configure({ asyncUtilTimeout: 5000 });

// Suppress first-visit tutorial suggestion dialog in all tests by default.
// Uses beforeEach so the flag survives tests that call localStorage.clear() in
// their own afterEach; individual tests that need the dialog can clear it
// inside their own beforeEach (runs after this one).
beforeEach(() => {
  localStorage.setItem('tutorial_no_suggest', 'true');
});

// vi.useFakeTimers() also fakes setImmediate by default, so this await can stall until hookTimeout
// if a test leaves fake timers enabled; restore real timers in the test or a describe-level afterEach.
const yieldToEventLoop = () =>
  new Promise<void>((resolve) => {
    const fn = (globalThis as unknown as { setImmediate?: (cb: () => void) => void }).setImmediate;
    if (typeof fn === 'function') {
      fn(resolve);
    } else {
      setTimeout(resolve, 0);
    }
  });

afterEach(async () => {
  cleanup();
  // Allow the Node.js event loop to turn so V8 / libuv clears
  // `weak_refs_keep_during_job` (via Environment::RunWeakRefCleanup), releasing
  // happy-dom's WeakRef query caches and detached DOM/FiberNode trees.
  await yieldToEventLoop();
});
