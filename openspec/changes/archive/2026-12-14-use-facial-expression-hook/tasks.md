# Tasks

## 1. Implement `useFacialExpression` Hook and Unit Tests

- [x] 1.1 Create `frontend/src/hooks/useFacialExpression.ts` exporting `useFacialExpression(frame: TrackingFrame | null, options?: Partial<FacialStateOptions>): FacialExpressionState | null` backed by a mount-scoped `createFacialStateClassifier(options)` store + `useSyncExternalStore`, deduplicating identical `frame` references, notifying subscribers only when `null`-ness, `sentenceType`, `tone`, or `headShakeActive` changes, and returning `null` immediately when `frame` is `null` or lacks face/blendshape data. Verify with `cd frontend && npm run lint && npm run build`.
- [x] 1.2 Create `frontend/src/hooks/useFacialExpression.test.tsx` covering: initial `null` frame, multi-frame sustained `question` / `positive` / `urgent` / `negation` detection, immediate reset to `null` without carry-over when `frame` becomes `null` or `frame.face` / `frame.blendshapes` becomes empty, duplicate same-reference frame handling, and reference/render stability across consecutive frames with unchanged discrete expression state. Verify with `cd frontend && npm test`.

## 2. Integration Verification

- [x] 2.1 Run full frontend verification (`cd frontend && npm run lint && npm test && npm run build`) and OpenSpec validation (`openspec validate use-facial-expression-hook --strict`) and verify all checks pass on branch `feat/38-use-facial-expression-hook`.
