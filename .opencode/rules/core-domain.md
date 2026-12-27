## Core Package

This subtree is for platform-agnostic domain logic in `packages/core`.

### Responsibilities

- Flashcard domain logic
- FSRS scheduling and review behavior
- Persistence and backup logic
- AI generation and grading
- Metrics and analytics calculations
- RAG and retrieval services
- Validation, types, helpers, and domain interfaces

### Rules

- Keep Obsidian-specific behavior out of this package
- Prefer pure domain services and explicit interfaces over plugin-coupled utilities
- When adding new behavior, place it in the closest domain slice instead of growing generic utility files
- Update or add tests under `packages/core/tests` with non-trivial core changes

### ts-fsrs

- Scheduling runs on ts-fsrs 6's deprecated legacy `FSRS` class (FSRS-6 model), not on `DefaultScheduler` (FSRS-7). Moving to FSRS-7 needs new weights and a memory rebuild from full history, so it is a product decision, not a dependency bump.
- `FSRSService.createFSRS` keeps ts-fsrs 5 behaviour: configured learning steps lose their fraction (1.5 min is 1), computed ones round to whole minutes (`StrategyMode.LEARNING_STEPS`), and two patched internals seed fuzz with card id + reps (preview on the rating buttons equals the answer) and cap the model interval at `maximum_interval` before fuzz. `floorInitialStability` keeps the initial stability at 0.1 or more and must wrap every `FSRS` instance that computes memory states (scheduler, simulator, optimizer). Weights of an unsupported length fall back to the defaults (`usableWeights`) because ts-fsrs 6 throws on them. Tests in `fsrs.service.test.ts` fail if a ts-fsrs update breaks any of this; check them first after bumping ts-fsrs.
- `Rating`/`State` are const objects, not enums: no reverse lookup (`Rating[3]`), use `gradeName()`.

### Database file

- Replace or remove the live database file only through `SqliteStoreService.swapDbFile` (`replaceDbFile` for new contents). A store that keeps saving writes its old memory over the new file.
- Queries over `review_log` that count reviews need `notPreviewSql()`: Custom study previews are logged there too.
