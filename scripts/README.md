# App scripts

- `dev.mjs`: combined local frontend/backend launcher.
- `setup-admin.mjs`: provisions a separate strong admin code in protected configuration without printing it.
- `copy-admin-code.mjs`: copies that code through clipboard stdin for sign-in; never logs it.
- `production.mjs`: supervises the API and an initial/ten-minute, non-overlapping social refresh in the deployed container.
- `init-config.mjs` and `check-slack.mjs`: private local Slack configuration and read checks.
- `fetch-social.mjs`: ten-minute Instagram/LinkedIn fetch, atomic public display state and old-media cleanup.
- `instagram-carousel.mjs`: ordered child-media fetch and complete-post cache cleanup, shared with the carousel preview preparation.
- `instagram-carousel.test.mjs`: pagination/cache/failure-retention regression checks, included in `npm test`.
- `update-emoji-map.mjs`: standard Slack shortcode dataset maintenance.

See [social operation](../docs/social.md) and [Slack setup](../docs/slack.md) for credentials and runtime requirements. Keep credentials and the live cache outside git.
