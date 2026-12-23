# DwellHunt project rules

- Preserve the user's working tree. Website files currently appear as tracked deletions and `workflows/` is untracked; do not restore, stage, or commit them without an explicit request.
- Work from current local source and configuration. Label claims as local, deployed, runtime-configured, or historical; prior-session destinations are not current evidence until checked.
- Make the smallest change that meets the request, then run the relevant existing local checks. Do not submit a live booking during development unless explicitly authorized for that specific test.
- Keep all work Development-only by default. Do not deploy Production, change Production credentials, or enable schedules without explicit authorization. Keep schedule execution disabled while booking work is in progress.
- Keep booking authentication, Turnstile validation, property availability, authorization, and idempotency checks intact. Never route a demo property to fictional agent contacts.
- Never print, log, commit, or copy secrets into website code, chat, or reports. Verify configuration by presence/shape without displaying values.
- Follow a request through the active route and inspect business output and downstream effects. A successful HTTP status or completed task alone does not prove a booking succeeded.
- Batch independent read-only checks. After two identical failures, switch diagnostic method. Finish with `COMPLETE` or `INCOMPLETE`, evidence, and the next executable action.
- The existing Trigger.dev project also contains listing tasks. Deploy viewing and listing tasks together using the root workflows/trigger.config.ts; preserve listing/Auth variables and never replace a Production deployment with only one task directory.
