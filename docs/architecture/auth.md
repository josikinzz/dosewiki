# Auth and roles

Auth.js owns browser identity and sessions. The Postgres `memberships` table owns roles. Authorization comes from a session plus the current membership row. A credential alone authorizes only a few scoped callers, listed under [Token-checked exceptions](#token-checked-exceptions).

## Where it lives

- `lib/auth/authOptions.ts` configures Auth.js. Its credentials provider checks a username and password against `memberships`, and its `jwt` callback re-reads the stored role on every refresh.
- `lib/auth/passwords.ts` hashes and verifies passwords with scrypt.
- `lib/auth/runtimePolicy.ts` resolves the Auth.js secret from `AUTH_SECRET`, then `NEXTAUTH_SECRET`, then a fallback under `NODE_ENV=development` only, and reports whether sessions are available.
- `src/lib/auth/roles.ts` defines the roles and what each one may do.
- `src/middleware.ts` gates `/dev` and other protected routes.
- `src/lib/http/protectedRouteOperation.ts` wraps each session-protected API route.
- `server/lib/auth.ts` resolves the actor and checks the role floor inside each Postgres handler.

## Roles

`src/lib/auth/roles.ts` defines seven roles: `admin`, `editor_translator`, `editor`, `translator`, `contributor`, `proofreader`, and `viewer`. Editor and Translator are independent capabilities. A banned account resolves to `viewer`, which passes no floor. When the membership read fails (for example, no database connection is free), the session keeps the role it last read and is marked unverified: every route answers a retryable 503 (`SESSION_CHECK_UNAVAILABLE`) and the editor shell shows an error page until a read succeeds. A database error never grants a floor and never rewrites the stored role. `proofreader` is the lowest floor a route can require, and only the proofreading routes require it: `/api/dev/translation-suggestions` and `/api/dev/translation-credit`. Every other role passes it. A member whose role is `proofreader` passes no other floor, so the contributor routes (own profile, replication playlists, trip reports, index layouts, publication status) refuse them. The editor session gate in `src/middleware.ts` uses `editorPathFloor`: the `/dev` shell and the two proofreading routes need `proofreader`, every other editor path needs `contributor`.

Two language grants sit beside the role on `memberships`. `glossaryLocales` lists the languages a Translator works in (`approvedGlossaryLocales`, `canAccessGlossaryLocale`). `proofreadLocales` lists the languages a member proofreads (`approvedProofreadLocales`, `canProofreadLocale`). Any managed role can hold proofreading languages, a language the member already translates is dropped from the proofreading grant, and the `proofreader` role must hold at least one. A proofreading grant lets a member suggest corrections through `/api/dev/translation-suggestions`, and never passes the `translator` floor or the glossary language check that approval, page locks, the glossary, the style guide and runs require. Accepting or declining a suggestion requires `canAccessGlossaryLocale` for its language. Both grants are re-read with the role on every request.

## Accounts

Browser sign-in requires both a username and a password. Password-only sign-in and OAuth providers are outside this account model.

Accounts come from two paths.

- `scripts/auth/seed-admin-accounts.mjs` seeds the first admins from a workstation. Only that script or an existing admin grants `admin`.
- Everyone else redeems an invite at `/invite?code=...` and chooses a username and password. An admin mints the invite in `/dev/people`, and the invite fixes one of the `MANAGED_ROLES`: `editor`, `translator`, `editor_translator`, `contributor`, or `proofreader`. The invite also fixes the Translator languages and the proofreading languages. A proofreader is invited as a Proofreader (untick Contributor in the invite form) with the language chosen at invite time, which grants the proofreading tool and their own credit setting and nothing else.

An admin manages roles, bans, and password-reset links in `/dev/people`, beside each account's public contributor profile. The profile's membership email links the two. A ban or role change applies within three seconds on every instance, and at once on the instance that made it: the `jwt` callback re-reads the role through `readSessionMembership` in `lib/auth/memberships.ts`, which shares one read per email and password revision for three seconds and drops every cached row when the instance commits a `memberships:*` or `inviteCodes:*` mutation. Membership reads use their own one-connection pool (`getAuthPostgresClient`), so a heavy editor read cannot starve sign-in checks. A ban, or a role change that leaves no translation and no proofreading language, also deletes the member's public translation credit name and expires the public credit cache. An admin can clear any member's credit name from the member's page (`/api/dev/members/translation-credit`).

## Protected routes

`protectedRouteOperation({ auth: <floor> })` calls `requireRoleSession(floor)` before the handler runs, and `auth` is a required option. Routes at the `contributor` floor then check ownership in the data backend. Every session route write passes the session's `actorEmail`, and `server/lib/auth.ts` checks the actor's current membership row, so a misconfigured route cannot escalate.

## Token-checked exceptions

These callers authenticate a credential in the handler instead of a session.

- `/api/dev/revalidate-article` accepts only a bearer `articleRevalidate` admin-intent token (`DATA_ADMIN_TOKEN_ARTICLE_REVALIDATE`), checked by `validateAdminIntentToken` with `allowLegacyFallback: false`, so `DATA_ADMIN_KEY` and every other scoped token are refused. It fails closed when that variable is unset. `src/middleware.ts` lets only its POST past the editor session gate.
- The cron routes under `src/app/api/cron/` and `src/app/api/warm/route.ts` accept `CRON_SECRET` through `cronRoute` in `lib/http/cronAuthorization.ts`. `src/middleware.ts` lets the service cron GETs listed in `lib/http/serviceCronPaths.ts` past the editor session gate.
- `/api/public-cache/revalidate` runs on public hosts and accepts a body signed with the publication secret. It can only expire caches.
- The public intake routes take anonymous reader posts: `/api/article-feedback`, `/api/site-feedback`, `/api/glossary-feedback` (comments and reactions), `/api/trip-report-submissions`, and `/api/subscribe`. Each writes through `getPublicIntakeWriteCapability` in `lib/data/serverWriteCapability.ts`, which holds the server's `DATA_ADMIN_TOKEN_PUBLIC_INTAKE_CREATE`. The feedback and submission handlers check that token as the `publicIntakeCreate` intent. `mailingList:subscribe` checks no token itself. Its only caller is `/api/subscribe`, which answers 503 when the capability is missing. `mutationAsService` refuses any mutation outside `SERVICE_MUTATION_NAMES`: these creates, `mailingList:subscribe`, and the two publication-delivery mutations the cron calls.
- On dose.wiki, Edit loads the published fields for the current language from `GET /api/article-feedback/fields`. The browser holds the draft in memory. On submit, `POST /api/article-feedback` reads the public article again, checks its version and field names, then records the original and suggested passages in the private feedback queue. This uses the same create-only capability, rate limit and spam trap as a feedback note. The queue treats both passages as untrusted text. An editor can start a linked correction through the existing authenticated workflow. Reader input cannot publish an article or set its review status.
- Workstation scripts call Postgres handlers with an admin-intent token. A call that names an `actorEmail` acts with that member's role. A call that names nobody resolves to `admin` in `server/lib/auth.ts`.

Adding another exception is a judgment call. Public source code grants no access to editorial systems and does not authorize data writes.

## Deployment secrets

Vercel previews and production need `AUTH_SECRET`. Preview sign-in uses a real account. There is no preview-only credential.
