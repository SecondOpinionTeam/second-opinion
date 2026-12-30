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

If you use VS Code, "Reopen in Container" does steps 1 and 2 for you.

### Enable browser checks in an existing copy

After pulling this change or upgrading Playwright, rebuild the workspace and verify it once. No browser installation is needed on your computer.

```bash
docker compose up -d --build workspace
docker compose exec workspace pnpm install --frozen-lockfile
docker compose exec workspace pnpm verify
```

The last command should finish with seven passing Playwright tests. If Chromium is missing, repeat the rebuild above.

## Daily use

Start the container, then the website and backend:

```bash
docker compose up -d
```

```bash
docker compose exec workspace pnpm dev
```

| What                 | Address                        |
| -------------------- | ------------------------------ |
| Website              | <http://localhost:3000>        |
| Backend              | <http://localhost:4000>        |
| Backend health check | <http://localhost:4000/health> |

Press `Ctrl+C` to stop the apps. To stop the container:

```bash
docker compose stop
```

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

The commands print some addresses with `host.docker.internal`. In your browser, use `localhost` instead.

Inside a container, `localhost` means the container itself, so the apps need the second address. [.env.example](.env.example) lists the settings the apps will use.

The settings are in [supabase/config.toml](supabase/config.toml). After changing them, stop and start Supabase again.

While Supabase is running, other devices on the same network can reach it, and its passwords are publicly known. Never put real data in it, and stop it when you are on public Wi-Fi.

The `supabase` container controls Docker, which is close to full control of your computer. Never give that access to the `workspace` container, where our apps run.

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
| `test:shell`       | Runs the seven Playwright tests against the built website                             |
| `build`            | Builds the website and backend                                                        |
| `verify`           | Runs style, types and non-browser tests, builds the apps, then runs `test:shell` once |

### Run only the browser tests

Build first so the tests see your latest changes. If you already have an up-to-date production build, run only the second command.

```bash
docker compose exec workspace pnpm build
docker compose exec workspace pnpm test:shell
```

Playwright starts a temporary production server at `127.0.0.1:3721` inside the container and stops it afterwards. The tests use headless Chromium. They do not need `pnpm dev`, a running API or Supabase.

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
