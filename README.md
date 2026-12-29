# Second Opinion

A free web app that connects laptop shoppers with verified experts for a short call.

## What you need

- Git
- Docker, with Docker Compose

You don't need Node or pnpm on your computer. They run inside the project's container.

## First-time setup

Run these from the project folder.

1. Build and start the container:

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

## Commands

Run these as `docker compose exec workspace pnpm <command>`, or just `pnpm <command>` inside the container.

| Command     | What it does                                  |
| ----------- | --------------------------------------------- |
| `dev`       | Runs the website and backend                  |
| `check`     | Looks for style problems and likely mistakes  |
| `check:fix` | Fixes what it safely can                      |
| `typecheck` | Looks for data-type mistakes                  |
| `test`      | Runs the unit tests                           |
| `test:e2e`  | Tests the whole backend                       |
| `build`     | Builds the website and backend                |
| `verify`    | Runs all the checks and tests, then the build |

## Automatic checks

These run by themselves, whether you use Git on your computer or inside the container. The container must be running.

| When       | What is checked                                                                         |
| ---------- | --------------------------------------------------------------------------------------- |
| You commit | The files you are committing: JavaScript, TypeScript, JSON, CSS and SVG                 |
| You commit | The message: one line, up to 72 characters, such as `feat(calls): allow audio fallback` |
| You push   | Everything in `pnpm verify`                                                             |

GitHub also runs `pnpm verify` on every pull request, and again after a merge into `main`. The result appears on the pull request as `pilot-quality`. If it fails, open **Details** to see why, then push a fix to the same branch.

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
