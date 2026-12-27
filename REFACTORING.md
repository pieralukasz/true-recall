# Architecture and responsibility boundaries

This refactor separates editor state, application workflows, persistence, and UI
integration across the six areas identified in the audit. Existing plugin entry
points and FlashcardManager methods remain available as delegating APIs.

## Quick Note Editor

The editor lives in `packages/obsidian/src/modals/study/quick-note-editor`.

- `QuickNoteEditorApp.tsx` composes the action bar, formatting tools, fields, and
  footer.
- `hooks/useQuickNoteEditor.ts` owns the draft reducer, note type selection,
  source selection, and field management.
- `hooks/useQuickNotePersistence.ts` coordinates saving and the mobile Done action.
- `hooks/useQuickNoteUndo.ts` connects Save & Add to the command history.
- `hooks/useQuickNoteAI.ts` registers the open draft with the AI chat and opens the chat over the editor.
- `hooks/useQuickNoteShortcuts.ts` registers keyboard handlers on the owning document.
- `domain/quick-note-state.ts` defines draft transitions, field mapping, and pins.
- `domain/quick-note-validation.ts` derives dirty state and save eligibility.
- `components/QuickNoteFooter.tsx` renders the footer.

The reducer is the single definition of draft transitions. A synchronous ref
tracks the same transitions because CodeMirror can commit its live value and
submit before Preact renders again. It does not hold a second, independently
managed form. Dirty state and save eligibility are computed from the draft.

Changing note types retains matching fields and carries the first nonempty value
into an empty primary field. Save & Add clears unpinned fields and the comment.
Undo is intercepted only when the creation command is still the next command
and the user has not edited the draft.

The refactor also closes several timing gaps:

- A failed mobile save leaves the modal open with its draft.
- Keyboard saves obey the source picker requirement.
- Completing a save or undo does not overwrite newer typing.
- Creation undo restores the user comment as well as the fields.
- Closing the editor prevents a pending AI context read from opening its window.

### Quick Note popout window

The desktop popout is hosted by
`packages/obsidian/src/views/modal-window/QuickNoteEditorView.tsx`. It is the
Obsidian adapter: it maps leaf lifecycle, Escape and window events onto three
collaborators and mounts `QuickNoteEditorApp`. The form, saving and undo stay
in the editor hooks above; the window layer only sees `onDone`,
`onRequestClose` and `onDirtyChange`. Mobile and other contexts without popouts
use `QuickNoteEditorModal` and never reach this view.

| Module | Responsibility |
| --- | --- |
| `editor-request-session.ts` | Adopts the request named in view state, settles it exactly once, cancels a request it replaces |
| `editor-close-guard.ts` | Dirty state, one discard confirmation at a time, the `beforeunload` prompt on the OS close button |
| `editor-window-geometry.ts` | Centring, width lock, fit-to-content via ResizeObserver, `resize` guard and animation frames |
| `QuickNoteEditorView.tsx` | Leaf lifecycle, Escape scope, workspace marker, window migration, discard overlay UI |

Lifecycle: `openQuickNoteEditor` registers `{mode, resolve}` under a request id
and opens a popout leaf with `{requestId}` as view state. `setState` adopts the
request, mounts the editor and binds the geometry controller and close guard to
the popout window. Done settles the request with the editor's result and
detaches the leaf. A close request (the editor's close action or Escape outside
text inputs) goes through the guard, then settles as cancelled. `onClose`
releases every window resource and settles an unsettled request as cancelled.
An unknown request id shows the fallback text and detaches the leaf.

Close paths:

| Path | Clean | Dirty | Discard already confirmed | Dialog open |
| --- | --- | --- | --- | --- |
| Close action, Escape | Close now | Ask once | Close now | Ignored; the open dialog decides |
| OS close button | Close | Native unload prompt | Close | Native unload prompt |
| Leaf closed by Obsidian | Close, request cancelled | Same | Same | Dialog dismissed, request cancelled |

Window resources (resize listener, ResizeObserver, pending frame,
`beforeunload`) are always removed from the window they were registered on. On
window migration they are rebound to the new window without re-centring; after
the session ended they are only released. A frame that fires after detaching
does nothing. An embedded view sharing the main window is never resized.

Behaviour changes, each covered by a test in the "fixed edge cases" group of
`QuickNoteEditorView.test.ts` that fails against the previous implementation:

- Re-applying the same view state no longer rebuilds the editor, which used to
  discard typed content.
- A new request adopted by a view that already served one settles the previous
  request as cancelled instead of leaving its caller waiting, and starts with a
  clean dirty state and a re-centring first fit.
- Closing the leaf while the discard dialog is open now dismisses the dialog
  and ends its pending confirmation. Previously the confirmation promise was
  left pending with the "confirming" flag set. The request is settled as
  cancelled once.

Clean close requests are handled synchronously instead of one microtask later.
Migrating the view after its session ended no longer installs listeners on the
new window.

Tests: `editor-request-session.test.ts`, `editor-close-guard.test.ts` and
`editor-window-geometry.test.ts` test the collaborators against window doubles
in `tests/views/modal-window/fake-popout.ts`. `QuickNoteEditorView.test.ts`
characterizes the adapter; apart from the fixed edge cases it passed unchanged
against the code before the split.

Remaining risks:

- Closing a dirty editor while a save is running settles the request as
  cancelled. If the save still succeeds the note exists, but the caller only
  sees the cancellation. The guard does not know about saving; fixing this
  needs the editor to report its saving state.
- The window doubles model only the properties the view reads. Real
  Electron geometry (zoom, multiple monitors, stale `outerHeight`) is covered by
  `popout-helpers.test.ts` and `popout-fit.test.ts` and needs a manual check.
- Not yet exercised in a running Obsidian: popout open, fit and re-fit while
  typing, Escape inside the note picker, discard dialog, OS close button with
  unsaved text, dragging the popout into another window, and the embedded view.

## Review

`packages/obsidian/src/views/review` now contains focused collaborators:

| Module | Responsibility |
| --- | --- |
| `ReviewView` | Obsidian lifecycle, dependency composition, keyboard and UI wiring |
| `ReviewSessionOrchestrator` | Preparing and starting queues, finishing sessions, top-up |
| `TypeInController` | Typed answers, reveal and grading flow, rating eligibility |
| `ReviewPresenter` | Mapping session state and adapters to ReviewApp props |
| `ReviewSessionSubscriptions` | Incremental mutations and notifications from other sessions |
| `ReviewPresetController` | Preset resolution, cache, and changes |
| `ReviewSourceNavigator` | Source lookup, grading context, and navigation |
| `ReviewActionsMenu` | Native card action menu |

The session store remains under `features/study/store`. Its composition function
delegates to `review-session-actions`, `review-queue-actions`,
`review-edit-actions`, and `review-selectors`. Initial state and review result
construction live in `review-state`. Queue transitions still use the existing
`review-queue.engine`.

Card actions under `features/study/ui/review/handlers` are split into
`CardLifecycleActions`, `CardEditingActions`, and `CardCreationActions`.
`CardActionContext` centralizes command selection, preview refresh, and removal
from temporary decks. `CardActionsHandler` preserves its existing public methods.

The patch-first mutation path, sibling handling, command undo, and pending
learning queue semantics are preserved. Type-in now rejects a late grading
result after resetting the session, including when the new session shows the
same card ID. Top-up rejects non-finite counts before building a queue.

## Flashcard panel

`packages/obsidian/src/views/panel` splits the sidebar adapter by concern:

| Module | Responsibility |
| --- | --- |
| `FlashcardPanelView` | Obsidian lifecycle, header actions, mobile pane menu, Preact mount, public API for `PluginEventHandlers` |
| `PanelSourceController` | Which note is shown: active note, review source, restored or pinned note |
| `PanelDataLoader` | Card info, uncollected blocks, highlights; debounced reloads and editor rescans; stale-result guard |
| `panel-refresh-policy` | Whether a data change needs a reload (FSRS ratings while following a review do not) |
| `PanelActions` | Open note, delete all with undo, copy to clipboard, CSV export |
| `features/library/ui/panel/utils/panel-csv` | CSV serializer, shared with `usePanelActions` |

The public methods (`handleFileChange`, `isFollowingReview`,
`clearReviewFollowState`, `syncWithReviewState`) and the persisted view state
(`{ file }`) are unchanged. The panel store and its UI hooks are unchanged.

Source states and transitions:

| Event | Result |
| --- | --- |
| Open, review active | Source of the current review card |
| Open, no review | Restored note, else active note, else (mobile) last opened markdown note |
| Review starts or moves to a card from another note | That note, `isFollowingReview` on |
| Review ends | Active note, following off |
| Card without a source, or its note no longer exists | Active note, following off |
| Workspace file change | That file; on mobile a non-file tab keeps the pinned note |
| View state restored after open | That note, unless the panel follows a review |

Subscriptions and timers: the review store subscription and the DataLayer
effect are owned by the controller and loader and disposed in `onClose`; the
`editor-change` listener is registered through the view, so Obsidian drops it
when the view unloads. The reload (100 ms) and rescan (500 ms) timers are
cleared on close.

Loads are ordered by the panel's `renderVersion`. Every load bumps it, also
those that end early for a non-markdown or deleted note, and closing the view
invalidates loads still in flight. An editor rescan never bumps the version, so
a full load started meanwhile wins, and a rescan whose note is no longer shown
is dropped.

Behaviour changes, each covered by a test in
`tests/views/panel/flashcard-panel-view.test.ts` marked "Regression" that
failed against the previous implementation:

- A review card whose source note was deleted no longer leaves the panel in
  follow mode showing an unrelated note (with "Open Source Note" and FSRS reload
  suppression active).
- A persisted view state applied after `onOpen` no longer replaces the review
  source. Obsidian calls `setState` after opening a view, so this happened when
  the panel was restored during a review.
- Switching from a note to a non-markdown file, or closing the panel, while a
  load was in flight no longer publishes the old note's cards.
- A slow editor rescan no longer writes one note's uncollected count to another.
- Header actions are rebuilt only when status or file change. The selector
  returned a new object each time, so every store change (review, search) used
  to remove and re-add them.

Tests: `flashcard-panel-view.test.ts` characterizes the view against an in-memory
app, store and DataLayer (`panel-test-harness.ts`), including desktop and mobile,
start and end of review, rapid switching, close during load, reopening, and the
refresh policy. `panel-actions.test.ts` and `panel-csv.test.ts` cover delete with
undo, clipboard, and CSV escaping of commas, quotes, and line breaks.

Remaining risks:

- Undo after "Delete all" calls `commandService.undo()`, which undoes the most
  recent command, not necessarily the deletion. Six places use this pattern;
  it needs a command-scoped undo in `CommandService`.
- `usePanelActions` keeps its own delete, copy, and export handlers for the
  in-panel menu, which duplicate `PanelActions`. Merging them means passing
  `PanelActions` into the Preact tree.
- `PluginEventHandlers.updatePanelView` still decides when to leave or
  re-enter follow mode on leaf changes; it only calls the public API.
- Not yet exercised in a running Obsidian: desktop and mobile panel while
  switching notes and during a review, restore after restart, header actions.

## Plugin bootstrap

`main.ts` remains the Obsidian facade. The implementation lives in
`packages/obsidian/src/plugin/runtime`:

- `PluginRuntime` orders startup and owns the shared-vault sync lifecycle.
- `StorageLifecycle` constructs the core app and its platform adapters.
- `SyncLifecycle` owns device lock, background scheduler, coordinator wiring,
  and cloud sync initialization.
- `FeatureRegistry` registers views, commands, settings, and event handlers.
- `ViewNavigator` opens plugin views and editors.
- `StudySessionLauncher` validates and launches review sessions.
- `TemporaryStudyDeckService` creates, rebuilds, and manages custom study decks.
- `ImportExportCoordinator` coordinates import and export dialogs.
- `NoteActions` implements actions against the active note.

Startup order remains core initialization, device/store initialization, sync
wiring, then feature registration. Existing `PluginInitializers` continues to
provide device/store setup; the new modules do not reorder its layout-ready
callbacks. Startup sync remains deferred until layout readiness. The local API
retains its platform and unload guards.

## AI chat

All AI requests except card generation, grading and image regions run in the chat under
`features/ai-chat`. `AiChatController` owns the conversations; `engine/` holds the model,
tools and proposals and knows nothing about the UI. The model only proposes: `chat-apply.ts`
is the single place that writes an accepted proposal.

- A card open in the editor is addressed by a `draft:` id (`engine/draft-cards.ts`), so
  the same edit tool works on it.
- `engine/import-assistant-inbox.ts` moves proposals of the removed assistant into the
  chat history. The `assistant_*` tables exist only for it.

## FlashcardManager

The existing manager delegates to services in `packages/core/src/flashcard`:

| Service | Responsibility |
| --- | --- |
| `NoteCreationService` | Creating notes and generated cards |
| `NoteMutationService` | Field/comment updates and note type changes |
| `ImageOcclusionReconciler` | Image occlusion fields and card reconciliation |
| `CardLifecycleService` | Cascade deletion and reviewed-card bookkeeping |
| `CardAssignmentService` | Assigning cards to source notes |

Public parameter/result types live in `flashcard.types.ts` and are re-exported
from the manager module. Dependencies read the current store and repository so
later `setStore`, event bus wiring, and session persistence wiring continue to
work. Query and repository APIs retain their existing specialized services.

## ProjectsTab

`ProjectsTab` renders selection controls and composes `ProjectTree`.
`useProjectsTabModel` supplies expansion, filtering, virtualization, selection,
bulk operations, drag-and-drop, and the shared `ProjectActions` object.

`ProjectRow` and `ProjectNoteRow` render individual rows.
`useProjectRowActions` and `useProjectNoteActions` build their contextual
actions. `ProjectDropZones` renders the root drop target. Note row keys now use
the project and note paths to distinguish identical note names.

## Card Browser

`CardBrowserApp` only composes the toolbar, bulk actions bar, sidebar, table
and preview. State and behaviour live in
`packages/obsidian/src/features/library/ui/browser`:

| Module | Responsibility |
| --- | --- |
| `hooks/useCardBrowserQuery` | Search text, state chips, sidebar facets, archive toggle, sort, paging, gated query results, facet counts, suggestions |
| `hooks/useBrowserSelection` | Selected ids, click/shift/ctrl selection, Select all, reconciliation with the current query |
| `hooks/useBrowserActions` | Preview card, inline save, full edit, move, bulk move, orphan cleanup |
| `helpers/browser-filters` | Pure filter merge, sort toggling, list toggling |
| `helpers/browser-selection` | Pure selection transitions |
| `helpers/browser-actions` | Action workflows behind a narrow `BrowserActionDeps` interface |

`useGatedComputed` still gates every query on view visibility and throttles
recomputation to 2 s while visible; direct user input recomputes immediately.

Behaviour decisions and fixes:

- **Select all** selects every card matching the query, including pages that
  are not loaded. The selection is reconciled after each query or data change,
  so ids that stop matching (filter change, deletion, move) are dropped and
  bulk actions never touch hidden cards.
- **Sidebar Flags** were ignored: the merged filter did not carry
  `flags`. Search and sidebar flags are now combined.
- **Content-only edits** invalidated the `BROWSER` query group, which had no
  registered query, so the table kept stale text. `Q.BROWSER_REVISION` is
  bumped by every `BROWSER` invalidation and is a dependency of the browser
  query. `DataLayer` now publishes one invalidation's reloads in a single
  signal batch.
- **Inline save** builds the undo entry and the untouched field from the
  stored card rather than the preview snapshot, awaits the command, and
  reports duplicate/write errors without marking the edit as saved.
- **Bulk move** was a loop of single moves without undo. `MoveCardsCommand`
  moves the selection as one undo step and reports how many cards moved.
  Single and bulk moves no longer report success for cancelled or failed
  moves.
- **Preview** follows the store after undo, bulk actions and external edits,
  and closes when its card is deleted. Async results only update the preview
  when the same card is still open.
- **Keyboard shortcuts** only act while the browser's workspace leaf is
  active (`mod-active`), listen on the view's own document (popouts), and
  `/` focuses the search box again (its ref was never attached).
- `CardBrowserQueryService.getBrowserCard` returns one row as rendered by the
  table.

Tests: `packages/obsidian/tests/features/library/browser/` (filters,
selection, actions, keyboard helpers), `tests/commands/card-move.test.ts`,
`tests/data/browser-revision.test.ts`, and the query service test. Hooks and
components have no DOM test environment; they are covered by TypeScript and
manual checks.

## Package boundaries and verification

The note-priority tests import the existing core dashboard types. The forget
integration test now lives in the Obsidian package because it exercises panel
badges. Obsolete Obsidian imports/mocks were also removed from core tests.
`packages/core/tests/architecture/platform-boundary.test.ts` guards that boundary.

Verification performed:

- Full Vitest suite: **282 files, 3246 tests passed**.
- Biome check for all 83 files changed or added by this refactor: passed.
- Production build, including TypeScript checking: passed.
- `git diff --check`: passed.

Commands:

```sh
bun run test --maxWorkers=4
VAULT='' bun run build
```

The HTTP integration tests require permission to listen on localhost.
Bun loads the repository's `.env`, so an explicitly empty `VAULT` is needed for
a build without installation. Unsetting the variable alone allows the configured
vault target to be loaded again. The initial production build refreshed the
configured development plugin in the Learning vault.

New regression tests cover draft transitions, immediate editor commits,
duplicate submission, save failures, creation undo, edits during asynchronous
operations, the streaming adapter, type-in grading, top-up, bootstrap order,
and the core package boundary.

Interactive Obsidian smoke testing remains useful for keyboard handling in
popout windows, mobile keyboard layout, and dragging project rows; those surfaces
were not exercised in a running Obsidian UI during this change.
