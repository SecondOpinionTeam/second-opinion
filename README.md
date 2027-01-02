# Second Opinion

A free web app that connects laptop shoppers with verified experts for a short call.

## What you need

- Git
- Docker, with Docker Compose

You don't need Node or pnpm on your computer. They run inside the project's container.

## First-time setup

Run these from the project folder.

1. Build and start the container. The image includes headless Chromium and its system libraries, installed by the project's locked Playwright version.

   ```bash
   docker compose up -d --build
   ```

2. Install the packages. This also switches on the commit and push checks:

   ```bash
   docker compose exec workspace pnpm install --frozen-lockfile
   ```

3. Check that the hooks are on. This should print `.husky/_`:

   ```bash
   git config --get core.hooksPath
   ```

4. Create your settings file. The website and backend need it to start:

   ```bash
   cp .env.example .env
   ```

   Then start Supabase and copy its "Publishable" key into `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` in `.env`:

   ```bash
   docker compose run --rm supabase start
   ```

   Create the tables and give the app its database account, as in [Apply changes to local Supabase](#apply-changes-to-local-supabase).

5. Run the full suite, including the browser tests.

   ```bash
   docker compose exec workspace pnpm verify
   ```

If you use VS Code, "Reopen in Container" does steps 1 and 2 for you.

### If you already have a copy

After pulling the migration changes, run these once from the project folder.

```bash
docker compose up -d --build --wait
docker compose exec workspace pnpm install --frozen-lockfile
docker compose exec workspace pnpm test:db
```

This starts `migration-test` and connects `workspace` to it. Without this PostgreSQL service, `pnpm verify` fails and the pre-push hook blocks pushes. If it stops, run `docker compose up -d --wait` and check `docker compose ps`. These checks run independently of Supabase.

## Daily use

Start the container and the database, then the website and backend. The backend stops if the database is not running or a setting is missing from `.env`:

```bash
docker compose up -d
```

```bash
docker compose run --rm supabase start
```

```bash
docker compose exec workspace pnpm dev
```

| What                 | Address                        |
| -------------------- | ------------------------------ |
| Website              | <http://localhost:3000>        |
| Backend              | <http://localhost:4000>        |
| Backend health check | <http://localhost:4000/health> |

"Free." on the home page appears only after the backend confirms the price, so seeing it means both are working together.

Press `Ctrl+C` to stop the apps. To stop the container:

```bash
docker compose stop
```

## How the website and backend talk

```text
browser -> website -> /v1/... -> backend -> database
```

- **Addresses.** Every backend address starts with `/v1`, except `/health`. The browser only talks to the website, which passes `/v1` on to the backend. Set `API_INTERNAL_URL` if the backend is not at `http://127.0.0.1:4000`.
- **Calling the backend.** Screens use `callBackend` from `apps/web/src/lib/backend.ts`, never `fetch` directly.
- **Checking input.** Declare it with a schema, such as `@Body({ schema: questionSchema })`. Bad input is refused with 422.
- **Errors.** Every failed request returns `status`, `code` and `requestId`, defined in `packages/contracts/src/errors`. For a more precise code, throw `new ConflictException({ code: 'OFFER_TAKEN' })`. Unexpected failures are logged with the same `requestId`.
- **Limit.** Each network address may send 100 requests a minute. After that it gets 429, and `Retry-After` says how many seconds to wait.
- **Sign-in.** Every backend address is private unless it is marked `@Public()`. A private one gets the signed-in person's id with `@PersonId()`, or email with `@PersonEmail()`. Never take these from the request itself. Screens call private addresses with `callPrivate` from `apps/web/src/features/auth/accounts.ts`.
- **Database.** A feature asks for `DataSource` from `@second-opinion/database` in its constructor. It describes its table with an `EntitySchema`, as in `apps/api/src/auth/profiles.ts`, and lists it in `app.module.ts`.

## Asking for an expert

| Address                      | What it does                                                |
| ---------------------------- | ----------------------------------------------------------- |
| `POST /v1/consultations`     | Saves a shopper's question and starts the two-minute search |
| `GET /v1/consultations/open` | The shopper's request that is still going on, or `null`     |
| `GET /v1/consultations/:id`  | One of the shopper's own requests                           |

- **Sending twice is safe.** The page makes a new UUID for each request and sends it as `Idempotency-Key`. Trying again with the same key returns the first request. The same key with different details gets 409 `KEY_REUSED`.
- **One open request.** A second one gets 409 `REQUEST_ALREADY_OPEN`. A request closes two minutes after it was made if no call has started. See [Timed work](#timed-work).
- **The backend decides** the price, the times and the status. The database also refuses a price above zero, a longer deadline, a second open request for a shopper and a second active one for an expert.
- **Private.** Someone else's request gets 404, the same as one that doesn't exist.

The form is at `/ask`, and its code is in `apps/web/src/features/ask`.

- **Before signing in,** people can fill in the form. Sending it takes them to `/sign-in?next=ask` and back.
- **The browser tab keeps the draft** through a refresh and the sign-in. It belongs to the person who typed it: signing out in any tab clears it in all of them, and nobody else who signs in gets it. Closing the tab clears it too.
- **After a lost reply,** sending again uses the same key. If that request is already over, the page starts a new search with a new key.
- No expert can answer yet, so every request ends with "No expert is free right now".

## Timed work

Work that must happen at a certain time is a row in `app.jobs`, called a job. It is in the database, so a restart loses nothing. For now there is one kind: `EXPIRE_REQUEST` closes a request after two minutes.

- The worker runs inside the backend and looks for due jobs every second. Several copies of the backend can run at once.
- A worker reserves a job for 30 seconds. If it crashes, the reservation ends and another worker takes the job. While a worker is still working, its job stays locked, so nobody else can take it, however slow it is.
- The change and the job's `DONE` are saved together, or not at all. A worker that lost its job changes nothing.
- A job that fails is tried again after 2, 4, 8 and 16 seconds. After five tries its status is `FAILED`, and `last_error` and the backend's log say why.

To add a kind, add it to `JobKind` in `apps/api/src/jobs/jobs.ts` and its action to `worker.ts`. Save the job with `jobs.add` in the same transaction as the change it belongs to. The action must make every change with the `manager` it gets, and check that the change still makes sense. It must not call another service, such as email: a database transaction is open, and a call can't be undone.

## Signing in

People type their email and get a 6-digit code. There is no password. Locally, the code arrives in the fake inbox at <http://localhost:54324>.

- Supabase keeps the email and the sign-in. Our own `app.profiles` table keeps the account's id, the name, and when the person joined, accepted the terms and last changed something.
- The sign-in page says the same thing whether or not an account exists, so nobody can use it to find out who has one. Keep it that way.
- **The backend sends every code.** Each time Supabase wants to send an email, it asks `POST /v1/hooks/send-email` (its "Send Email Hook"), signed with `EMAIL_HOOK_SECRET`. So the backend must be running before anyone can sign in, and nobody can get around the limit by asking Supabase directly. Supabase gives us 5 seconds.
- **The limit:** one code a minute for each email, and three in any hour. Signing in starts the count again, except for the minute after the last code. The backend counts them under a scrambled form of the email, made with `CODE_LIMIT_SECRET`.
- **If an email can't be sent,** it doesn't count, and the page says so. If the connection breaks after the email left, nobody can know: it counts, and the code stays valid in case it arrives.
- `POST /v1/sign-in/codes/wait` says how long until an email may have another code, for the countdown on the page.
- While someone waits for a code, their browser tab remembers the email and name for 10 minutes, so loading the page again doesn't lose them. It never keeps the code.
- The Terms of Service and Privacy Policy pages are empty for now. Write them before real people sign up.
- The email's text is in `apps/api/src/email/code-email.ts`. `SMTP_URL` says which email service sends it. Locally, that is the fake inbox.
- The online Supabase project needs the same settings as [supabase/config.toml](supabase/config.toml), including `enable_confirmations`, `max_frequency` and the Send Email Hook. Without the hook, Supabase sends the emails itself and only the minute is enforced.

## Who may do what

Everyone who signs up is a shopper. `app.profiles` also says whether someone is an admin, and an expert's status: `WAITING`, `APPROVED`, `REJECTED` or `SUSPENDED`. It is empty for people who never applied.

- Put `@OnlyFor('ADMIN')` or `@OnlyFor('APPROVED_EXPERT')` above a backend route or a whole controller. Everyone else gets 403 `FORBIDDEN`. Without it, every signed-in person may use the route.
- The backend looks the role up on every request, so taking it away works at once.
- `GET /v1/me` includes the role, so pages know what to show. Nobody can change their own.
- Everyone lands on their own home: admins at `/admin/applications`, approved and suspended experts at `/expert`, and everyone else at `/`. The browser remembers the role so that the wrong page doesn't flash by. In a screen, use `myHome()` from `apps/web/src/features/auth/role.ts` instead of `/`.
- Experts can still ask for advice themselves, with "Ask another expert" on their own page. Admins can't.

**Make someone an admin.** They must have an account first. Use `remove` instead of `add` to undo it. This is for local Supabase:

```sh
docker compose exec -e MIGRATION_DATABASE_URL=postgresql://postgres:postgres@host.docker.internal:54322/postgres workspace pnpm admin add you@example.com
```

**Add test people to local Supabase,** one for each role. Keep `pnpm dev` running, because the backend sends their codes. You can repeat it to put everyone back in their own role:

```sh
docker compose exec workspace pnpm db:people
```

It adds `shopper@`, `waiting@`, `expert@` and `admin@example.test`. The two experts get a made-up application. Sign in as them the normal way, with the code from <http://localhost:54324>. There is no shortcut around the sign-in, so none can end up in the real app.

## Becoming an expert

The page is `/apply`, and its code is in `apps/web/src/features/experts`. It shows the form, or how the application is going.

- People sign in first, so the draft belongs to someone and can be finished on another device.
- `app.expert_applications` keeps one application per person. Sending it sets their expert status to `WAITING`.
- An application can only be changed before it is sent, or after it was rejected.
- Admins decide at `/admin/applications`, which has a link on their Account page. To everyone else it looks like a page that doesn't exist, but it is the backend that keeps them out.
- `app.expert_decisions` records every decision: who, when, the status before and after, and the reason. Nobody can decide on their own application, and if two admins decide at once, only the first counts. A decision also says which one the admin saw last, so an old screen can't undo a newer decision, even when the status is the same again.
- Admins see an expert's email and WhatsApp number. The number is in `app.expert_applications`. The email stays in Supabase's `auth.users`. The backend reads it through the view `app.accounts`, which has only the id and the email.
- An expert sees why they were rejected. Only admins see why someone was suspended.
- Experts don't get an email about a decision yet. They see it at `/apply`.
- The expert terms are not written yet (#54). Don't accept real experts before they are.

## Shared look

Colours, text sizes and the button and link styles live in `packages/ui/src/theme.css`. Use them by name, such as `text-title`, `bg-mint`, `main-button`, `second-button` or `text-link`. Use `Field` for a box to type in, `TextArea` for longer text, `Choices` to pick one of a few options, `ManyChoices` to pick any number and `Checkbox` for a box to tick. They all show a red star when required, and their own error. Other colours don't exist, so to add or change one, edit that file. Each screen has one `main-button`; in a form, use `SubmitButton`. While a page or list loads, show its shape in grey with `Skeleton` and `Bone`. While a button works, `SubmitButton` and `TextButton` show a spinner. The animations, such as `animate-appear`, are in the same file. They take 0.2 seconds and switch off for people who turned movement off on their device.

## Database and accounts

Supabase provides the local database, the accounts service (signing up and signing in) and a fake inbox. It is for development only, so use made-up data.

Start it. The first time downloads several large images:

```bash
docker compose run --rm supabase start
```

See the addresses and keys:

```bash
docker compose run --rm supabase status
```

Stop it and keep the data:

```bash
docker compose run --rm supabase stop
```

| What             | From your computer       | From inside the project's container |
| ---------------- | ------------------------ | ----------------------------------- |
| Accounts service | <http://localhost:54321> | `http://host.docker.internal:54321` |
| Database         | `localhost:54322`        | `host.docker.internal:54322`        |
| Fake inbox       | <http://localhost:54324> | `http://host.docker.internal:54324` |
| Sending to it    | `localhost:54325`        | `smtp://host.docker.internal:54325` |

The commands print some addresses with `host.docker.internal`. In your browser, use `localhost` instead.

Inside a container, `localhost` means the container itself, so the apps need the second address. [.env.example](.env.example) lists the settings the apps use.

The settings are in [supabase/config.toml](supabase/config.toml). After changing them, stop and start Supabase again. Run its commands from the project folder, not a subfolder.

While Supabase is running, other devices on the same network can reach it, and its passwords are publicly known. Never put real data in it, and stop it when you are on public Wi-Fi.

The `supabase` container controls Docker, which is close to full control of your computer. Never give that access to the `workspace` container, where our apps run.

## Database migrations

Open a shell with `docker compose exec workspace sh` from the project folder. Run the following commands inside that shell. Export the CLI settings explicitly. Copying [.env.example](.env.example) to `.env` alone does not set them inside `workspace`.

| Command                                   | Purpose                                                                                                                  |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `pnpm db:create CreateExpertApplications` | Generate a timestamped file in `packages/database/migrations/`. Implement both `up` and `down` before applying it.       |
| `pnpm db:status`                          | Check the recorded history and list applied and pending migrations.                                                      |
| `pnpm db:up`                              | Apply pending changes in timestamp order, one transaction per migration.                                                 |
| `pnpm db:down`                            | Reverse only the latest applied migration. Dropping a table deletes its rows.                                            |
| `pnpm db:login`                           | Give the app's own account the password in `DATABASE_URL`. Needed once for each database, and after changing it.         |
| `pnpm db:seed`                            | Add one synthetic shopper to `fixtures.shoppers` on the disposable service. Repeating it does not duplicate the shopper. |
| `pnpm test:db`                            | Run the PostgreSQL tests in fresh, automatically removed databases. No application credentials are needed.               |

### Rehearse on disposable PostgreSQL

Use a fresh `migration-test` service for this example. Stopping it discards all of its data. The automated tests use separate databases on that service.

Our migrations read Supabase's table of accounts, so first add a stand-in for it, from the host:

```sh
docker compose exec migration-test psql -U migration_test -c 'CREATE SCHEMA auth' -c 'CREATE TABLE auth.users (id uuid PRIMARY KEY, email text)'
```

```sh
export NODE_ENV=test
export MIGRATION_DATABASE_URL=postgresql://migration_test:disposable-test-only@migration-test:5432/migration_test
export SEED_DATABASE_URL="$MIGRATION_DATABASE_URL"
pnpm db:status
pnpm db:up
pnpm db:down
pnpm db:up
pnpm db:seed
pnpm test:db
```

One test deliberately fails halfway through a migration. The log includes `intentional migration failure` and the test passes only if PostgreSQL undoes the change.

### Apply changes to local Supabase

Start Supabase as described above. In a fresh workspace shell, use its internal address.

```sh
export NODE_ENV=development
export MIGRATION_DATABASE_URL=postgresql://postgres:postgres@host.docker.internal:54322/postgres
export DATABASE_URL=postgresql://second_opinion_app:local-development-only@host.docker.internal:54322/postgres
pnpm db:status
pnpm db:up
pnpm db:login
```

**Two accounts.** The app uses `DATABASE_URL`, with the account `second_opinion_app`. It can read and change rows, but not tables, the list of migrations or past decisions. The backend refuses to start with any other account. The CLI uses `MIGRATION_DATABASE_URL`, which can change everything, so never give it to the app. A migration that adds a table must also `GRANT` the app what it needs, as in the `RestrictAppAccount` migration. Keep application tables in `app` and leave `app_migrations` to TypeORM.

**Before rolling back**, check the target and read the migration's `down` method. Reversing a schema change cannot recover deleted data.

- `db:down` accepts the local Supabase target above only with `NODE_ENV=development`. It also accepts the disposable service in test or development. CI reaches that service at `127.0.0.1:55432`.
- The CLI refuses rollback if the mode is missing, is production or staging, or the target falls outside that list.
- `db:seed` requires its own `SEED_DATABASE_URL` on the disposable service and never seeds Supabase.

### Concurrent migrations

If a newer change has already run and an older file arrives later, `db:status`, `db:up` and `db:down` stop with **Migration history diverged**. The database has a different order from the files.

1. Sync your branch with `main` before merging. Restore missing committed files. Never renumber a merged migration or edit the history table by hand. If a shared database has applied your change, stop and agree on a forward fix or recovery plan together.
2. If you already applied your unpublished change locally, use the original matching checkout to reverse it only if safe. Otherwise rehearse on an empty disposable database and preserve any data you need.
3. Move only the out-of-order, unpublished file aside. Run `pnpm db:create CreateExpertApplications` using your migration's name. Transfer both methods into the new file. Keep the new, later timestamp in the filename and exported class. Remove the old copy from the migrations directory.
4. Run `pnpm db:status`, `pnpm db:up` and `pnpm test:db` again. Check that your change works after the migrations already on `main`.

To reset only the throwaway service, run `docker compose stop migration-test` then `docker compose up -d --wait migration-test` from the host. This deletes its test data.

## Commands

Run these as `docker compose exec workspace pnpm <command>`, or just `pnpm <command>` inside the container.

| Command            | What it does                                                                          |
| ------------------ | ------------------------------------------------------------------------------------- |
| `dev`              | Runs the website and backend                                                          |
| `check`            | Looks for style problems and likely mistakes                                          |
| `check:fix`        | Fixes what it safely can                                                              |
| `typecheck`        | Looks for data-type mistakes                                                          |
| `test`             | Runs the unit tests                                                                   |
| `test:integration` | Runs integration suites in packages that define them                                  |
| `test:e2e`         | Runs backend end-to-end tests                                                         |
| `test:shell`       | Runs the Playwright tests against the built website and backend                       |
| `build`            | Builds the website and backend                                                        |
| `verify`           | Runs style, types and non-browser tests, builds the apps, then runs `test:shell` once |

### Run only the browser tests

**Existing copies.** After pulling this change or upgrading Playwright, repeat steps 1 and 2 of [First-time setup](#first-time-setup) to rebuild the workspace and install the locked packages. Chromium runs inside Docker. You don't need to install a browser on your computer.

Build first so the tests see your latest changes. If you already have an up-to-date production build, run only the second command.

```bash
docker compose exec workspace pnpm build
docker compose exec workspace pnpm test:shell
```

Playwright starts the built website at `127.0.0.1:3721` and the built backend at `127.0.0.1:3722` inside the container, and stops both afterwards. The tests use headless Chromium and the throwaway `migration-test` database. Small stand-ins for the accounts service and the email service run at `127.0.0.1:3723` and `127.0.0.1:3724`. They do not need `pnpm dev` or Supabase.

## Automatic checks

These run by themselves, whether you use Git on your computer or inside the container. The container must be running.

| When       | What is checked                                                                         |
| ---------- | --------------------------------------------------------------------------------------- |
| You commit | The files you are committing: JavaScript, TypeScript, JSON, CSS and SVG                 |
| You commit | The message: one line, up to 72 characters, such as `feat(calls): allow audio fallback` |
| You push   | Everything in `pnpm verify`                                                             |

If any test fails, the pre-push hook stops the push. On pull requests and pushes to `main`, GitHub installs the matching Chromium runtime and runs the same `pnpm verify` command. Browser failures fail `pilot-quality`. Open **Details** to see the failing test, then push a fix to the same branch.

A message starts with one of: `feat`, `fix`, `chore`, `refactor`, `docs`, `test`, `style`, `perf`, `build`, `ci`, `revert`. Longer explanations go in the pull request.

`pnpm check` covers every file type Biome supports, except installed packages, build output and the lockfile.

## Fixing problems

**The checks say the container is not running.** Start it with `docker compose up -d`.

**The hooks are not on.** Run this once. A repeat `pnpm install` skips it when there is nothing new to install:

```bash
docker compose exec workspace pnpm run prepare
```

**"Permission denied" in a copy made before the container ran as a normal user.** Rebuild the container, then hand the old files over to that user:

```bash
docker compose up -d --build
```

```bash
docker compose exec -u root workspace find /workspace -user root -exec chown -h node:node {} +
```

**On Linux with a user ID other than 1000.** The container writes files as user 1000, so it may not be able to change yours. Run `id -u` to see your ID.
