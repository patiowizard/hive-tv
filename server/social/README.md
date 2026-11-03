# Instagram automation backend

- `meta.ts`: Instagram Login client and sanitized read-only connection diagnostics; reads the existing token without owning refresh.
- `store.ts`: validated rules, revision checks, SQLite schema/migrations, durable ingress/outbox, simulations and retention. Keyword matching and private-message composition live in `src/lib/automation.ts`, shared with the admin preview so it shows exactly what is queued. Optional buttonLabel rules snapshot a separate URL-button object for the private action; old rules/actions retain text delivery. See the operation guide for the unverified live-test status.
- `service.ts`: signature/parser helpers and single-process worker, eligibility checks, backoff, sending and uncertain-outcome recovery.

The HTTP integration is in `../http.ts`; tests are in `../social.test.ts`. Configuration, operation, API contracts and backup/deletion procedures live in [the automation guide](../../docs/social-automation.md).
