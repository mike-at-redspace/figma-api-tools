# Figma API Tools

CLI for the Figma API: extract design specs, variables, and styles, then convert to **Design Tokens Community Group (DTCG) format 2025.10**.

## Setup

- **Node.js** 18+
- **Figma token**: [Personal access token](https://developers.figma.com/docs/rest-api/authentication/#personal-access-tokens), or use the `login` command for OAuth.

```bash
pnpm install
pnpm run build
```

## Environment

- `FIGMA_ACCESS_TOKEN` – Personal access token (sent as `X-Figma-Token`). Override with `--token <value>` on any command.
- `FIGMA_OAUTH_CLIENT_ID` / `FIGMA_OAUTH_CLIENT_SECRET` – For `login` (or use `--client-id` / `--client-secret`).

The CLI auto-loads `.env` for local runs.

## Global options

Available on the root and (where relevant) on subcommands:

| Option | Description |
|--------|-------------|
| `--debug` | Show debug output |
| `--token <token>` | Figma personal access token (or set `FIGMA_ACCESS_TOKEN`) |
| `-V`, `--version` | Output version |
| `-h`, `--help` | Show help |

## Commands

### Auth test (root)

Validate token and API access without writing files:

```bash
npx figma-tokens --test [--token <TOKEN>]
```

### `login`

Obtain an OAuth2 access token (opens browser). Register an app at [figma.com/developers/apps](https://www.figma.com/developers/apps) and set redirect URI to `http://localhost:8412/callback`.

```bash
npx figma-tokens login [options]
```

| Option | Description |
|--------|-------------|
| `--client-id <id>` | OAuth client ID (or set `FIGMA_OAUTH_CLIENT_ID`) |
| `--client-secret <secret>` | OAuth client secret (or set `FIGMA_OAUTH_CLIENT_SECRET`) |
| `--write-env` | Append `FIGMA_ACCESS_TOKEN` to `.env` in current directory |
| `--port <number>` | Callback server port (default: `8412`) |
| `--debug` | Show debug output |

### `extract`

Fetch token-relevant data (variables, styles, explicit variable modes) for a node and write a slim design spec to an output directory.

```bash
npx figma-tokens extract --file-id <FILE_ID> --node-id <NODE_ID> [options]
```

| Option | Description |
|--------|-------------|
| `--file-id <id>` | **(Required)** Figma file ID from the file URL |
| `--node-id <id>` | **(Required)** Node ID to scope extraction (e.g. `483:318`) |
| `--output-dir <dir>` | Directory for extracted JSON (default: `./output`) |
| `--cache-dir <dir>` | API response cache directory (default: `.figma-cache`) |
| `--no-cache` | Disable reading/writing API cache |
| `--preserve-aliases` | Keep variable aliases as DTCG refs `{group.token}` instead of resolving |
| `--fetch-typography` | Fetch TEXT style details for typography tokens |
| `--token <token>` | Figma token (overrides env) |
| `--test` | Test API access and token validity, then exit (no files written) |
| `--debug` | Show debug output |

**Output:** `design-specs.json` in the output directory (file metadata, variable sources, styles, explicit variable modes).

### `tokens`

Extract design specs and convert to DTCG 2025.10 JSON, or read from a previous extract.

```bash
# From Figma API (requires --file-id and --node-id)
npx figma-tokens tokens --file-id <FILE_ID> --node-id <NODE_ID> [options]

# From previous extract (no API call)
npx figma-tokens tokens --from-cache <DIR> --output ./tokens.json [options]
```

| Option | Description |
|--------|-------------|
| `--file-id <id>` | **(Required unless `--from-cache`)** Figma file ID |
| `--node-id <id>` | **(Required when not using `--from-cache`)** Node ID to scope extraction |
| `--output <path>` | Output JSON path (default: `./tokens.json`) |
| `--from-cache <dir>` | Read `design-specs.json` from this directory instead of calling API |
| `--cache-dir <dir>` | API response cache directory (default: `.figma-cache`) |
| `--no-cache` | Disable reading/writing API cache |
| `--preserve-aliases` | Keep variable aliases as DTCG refs `{group.token}` instead of resolving |
| `--fetch-typography` | Fetch TEXT style details for typography tokens |
| `--with-resolver` | Include resolver structure for mode-based themes (writes `resolver.json`) |
| `--token <token>` | Figma token (overrides env) |
| `--test` | Test API or cache access, then exit (no output written) |
| `--debug` | Show debug output |

**Output:** DTCG JSON at `--output`; if `--with-resolver`, also `resolver.json` in the same directory.

## Output format (DTCG 2025.10)

Output conforms to the [Design Tokens Community Group Format](https://www.designtokens.org/TR/2025.10/format/):

- Nested **groups** (e.g. by variable collection, or by style type: `color`, `typography`, `effect`, `grid`).
- Each **token** has `$type` (e.g. `color`, `dimension`, `string`, `number`) and `$value`.
- **Colors**: `colorSpace: "srgb"`, `components` (RGB/optional alpha), and `hex`.
- **Variables**: Figma variable types (COLOR, FLOAT, STRING, BOOLEAN) are mapped to DTCG types; default mode is used unless resolver is enabled.

References:

- [Design Tokens Format 2025.10](https://www.designtokens.org/TR/2025.10/)
- [gridaco/figma-sdk](https://github.com/gridaco/figma-sdk) – `@design-sdk/figma-remote-api`

## Development

```bash
npm run dev -- extract --file-id <FILE_ID>   # run CLI without building
npm run typecheck
npm run test
npm run lint
npm run check:fix   # lint and format with Biome
```

If the project is a git repository, a pre-commit hook (Husky + lint-staged) runs `biome check --write` on staged `.ts`, `.tsx`, and `.json` files so commits stay formatted and lint-clean.

## License

MIT
