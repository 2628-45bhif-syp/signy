# Design

## Context

See [proposal.md](proposal.md) for motivation. The pure-TypeScript classifier `createFacialStateClassifier()` (`frontend/src/tracking/facialStateClassifier.ts`) is stateful and expects strictly increasing frame timestamps. The frontend runs React 19 with `eslint-plugin-react-hooks` v7 (`reactHooks.configs.flat.recommended.rules`), which enforces both `react-hooks/refs` (no reading or writing refs during render) and `react-hooks/set-state-in-effect` (no synchronous `setState` inside `useEffect`).

## Goals / Non-Goals

**Goals:**
- Provide a clean `useFacialExpression(frame: TrackingFrame | null, options?: Partial<FacialStateOptions>): FacialExpressionState | null` hook owned by a single classifier ref per mounted consumer.
- Comply strictly with React 19 and `eslint-plugin-react-hooks` v7 without disabling lint rules.
- Prevent 30 FPS React state updates when discrete expression fields (`sentenceType`, `tone`, `headShakeActive`) are unchanged.
- Guarantee zero stale state when `frame` is `null` or lacks face/blendshape data.

**Non-Goals:**
- Wiring `useFacialExpression` into `LiveCamera` or rendering `FacialExpressionPanel` (scoped to Task #39).
- Changing classifier thresholds, hysteresis timings, or `FacialExpressionState` types.
- Subscribing directly to `useTracker.subscribeFrame` (the hook accepts `frame: TrackingFrame | null` as specified in Issue #38 so it remains decoupled and trivially testable).

## Decisions

### D1: `useRef`-owned mini-store + `useSyncExternalStore` over `useEffect` + `useState`
- **Choice:** Store `{ classifier, lastFrame, state, listeners }` in a single lazily-created ref (or `useState` initializer holding a stable store object), feed each new `frame` inside `useEffect`, and subscribe with `useSyncExternalStore(subscribe, getSnapshot)`.
- **Why:**
  1. Satisfies `eslint-plugin-react-hooks` v7 cleanly: no `setState` inside `useEffect` and no ref access during render (the store object returned by `useState(() => createStore(options))` is immutable as a React value while encapsulating mutable classifier state).
  2. Notifies subscribers only when the discrete state meaningfully changes, eliminating redundant follow-up re-renders during 30 FPS tracking.
  3. Deduplicates identical `frame` references via `store.lastFrame === frame` so React StrictMode double-invoked effects never advance the classifier twice on the same frame.
- **Alternatives considered:**
  - `useState` + `useEffect` calling `setState`: triggers `react-hooks/set-state-in-effect` in `eslint-plugin-react-hooks` v7 and schedules an extra render whenever `setState` runs.
  - Calling `classifier.update(frame)` inside render via `useRef`: violates `react-hooks/refs` and makes render impure (StrictMode double-renders would feed duplicate timestamps and trigger the classifier's `dt <= 0` reset!).

### D2: Discrete equality check (`sentenceType`, `tone`, `headShakeActive`)
- **Choice:** Treat two non-null `FacialExpressionState` values as unchanged when `prev.sentenceType === next.sentenceType && prev.tone === next.tone && prev.headShakeActive === next.headShakeActive`.
- **Why:** `scores` and `confidence` drift smoothly on every 33 ms frame due to EMA filtering. Comparing those floats would defeat render suppression at 30 FPS. Comparing the discrete fields matches `FacialExpressionPanel`'s memo comparator while keeping `headShakeActive` synchronized for future grammar consumers (#34/#35).

### D3: Immediate `null` return on missing face/blendshapes
- **Choice:** In `useEffect`, pass `frame` directly to `classifier.update(frame)` (which resets and returns `null` when `frame` is `null`, `frame.face.length === 0`, or `frame.blendshapes.length === 0`). Additionally, when `frame === null || frame.face.length === 0 || frame.blendshapes.length === 0`, return `null` directly from the hook return value so not even a single intermediate paint displays a stale expression before the effect flushes.
- **Why:** Prevents any transient stale frame if a parent renders with `frame = null` before the post-commit effect runs, while the effect still calls `classifier.reset()` to wipe internal hysteresis and head-shake buffers.

### D4: Classifier options captured at mount
- **Choice:** Pass `options` into `createFacialStateClassifier(options)` once when the store is initialized.
- **Why:** Callers typically pass inline object literals (e.g. `{ tauMs: 50 }`) or omit `options`; recreating the classifier on every render would wipe smoothing history. Keeping one classifier instance per mount matches Issue #38's requirement.

## Risks / Trade-offs

- **Stale `scores` / `confidence` between discrete transitions** -> Consumers reading `useFacialExpression` see the `scores`/`confidence` snapshot from the frame that triggered the current discrete state. Acceptable for Story #26 (`FacialExpressionPanel` displays only `sentenceType` and `tone`) and documented in JSDoc; future consumers needing per-frame continuous scores can call `createFacialStateClassifier` directly or subscribe via `useTracker.subscribeFrame`.
- **Options changes after mount are ignored** -> Documented in JSDoc; prevents accidental history resets from inline options objects.
