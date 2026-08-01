import '@testing-library/jest-dom/vitest'
import {cleanup} from '@testing-library/react'
import {afterEach, expect, vi} from 'vitest'
// vitest-axe@0.1.0 predates Vitest's current `declare module 'vitest'`
// matcher-typing convention (it still augments the old `Vi` namespace, which
// this Vitest version no longer reads) and its root matchers.d.ts/
// extend-expect.js ship broken (type-only export / empty file). Pull the
// real function from the nested dist path and register both the matcher and
// its type by hand.
import {toHaveNoViolations} from 'vitest-axe/dist/matchers.js'

// Type parameter must match vitest's own `Assertion<T = any>` signature exactly.
declare module 'vitest' {
  interface Assertion<T = any> {
    toHaveNoViolations(): T
  }
}

expect.extend({toHaveNoViolations})

afterEach(() => {
  cleanup()
})

// jsdom doesn't implement matchMedia; components read prefers-color-scheme.
if (!window.matchMedia) {
  window.matchMedia = vi.fn().mockImplementation((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }))
}

// jsdom doesn't implement ResizeObserver; Radix primitives probe layout with it.
class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}
if (!window.ResizeObserver) {
  window.ResizeObserver = ResizeObserverStub
}

// jsdom's pointer-capture APIs are missing; Radix Dialog/Switch/Tooltip use them.
if (!Element.prototype.hasPointerCapture) {
  Element.prototype.hasPointerCapture = () => false
}
if (!Element.prototype.setPointerCapture) {
  Element.prototype.setPointerCapture = () => {}
}
if (!Element.prototype.releasePointerCapture) {
  Element.prototype.releasePointerCapture = () => {}
}
if (!Element.prototype.scrollIntoView) {
  Element.prototype.scrollIntoView = () => {}
}
