#!/usr/bin/env node
/**
 * Figma API CLI: extract token-relevant data (variables, styles, explicitVariableModes)
 * and convert to Design Tokens Community Group (DTCG) format 2025.10.
 */

import { createRequire } from "node:module";
import "dotenv/config";
import { mkdir, writeFile } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import cliProgress from "cli-progress";
import { program } from "commander";
import ora from "ora";
import { runOAuthLogin } from "@/auth/oauth-login.js";
import { createFigmaClient } from "@/client.js";
import { toDTCG } from "@/convert/to-dtcg.js";
import {
  extractDesignSpecs,
  extractFile,
  type TokenDesignSpec,
} from "@/extract/index.js";
import { logger, pathLabel, setDebug } from "@/logger.js";

const require = createRequire(import.meta.url);
const pkg = require("../package.json") as { version: string };

let currentSpinner: ReturnType<typeof ora> | null = null;
let currentProgressBar: cliProgress.SingleBar | null = null;

process.on("SIGINT", () => {
  if (currentSpinner) {
    currentSpinner.stop();
    currentSpinner = null;
  }
  if (currentProgressBar) {
    currentProgressBar.stop();
    currentProgressBar = null;
  }
  logger.info("Cancelled.");
  process.exit(130);
});

async function runFileTest(
  client: ReturnType<typeof createFigmaClient>,
  fileId: string,
  nodeId?: string,
  context?: string,
) {
  if (nodeId) {
    const response = await client.fileNodes(fileId, {
      ids: [nodeId],
      depth: 1,
    });
    const node = response.data?.nodes?.[nodeId]?.document as
      | { type?: string; name?: string }
      | undefined;
    if (!node) {
      throw new Error(`Node ${nodeId} was not found in file ${fileId}.`);
    }
    logger.success(
      `Figma API test passed${context ? ` for ${context}` : ""}: node ${nodeId} (${node.type ?? "node"}: ${node.name ?? "—"}).`,
    );
    return;
  }

  await extractFile(client, fileId, { depth: 1 });
  logger.success(`Figma API test passed${context ? ` for ${context}` : ""}.`);
}

program
  .name("figma-tokens")
  .description(
    "CLI for Figma API: extract design specs and convert to DTCG format 2025.10",
  )
  .enablePositionalOptions()
  .option("--debug", "Show debug output")
  .option(
    "--test",
    "Quick auth test mode (validates token via current user endpoint)",
  )
  .option(
    "--token <token>",
    "Figma personal access token (or set FIGMA_ACCESS_TOKEN)",
  )
  .action(async (opts) => {
    setDebug(!!opts.debug);
    if (!opts.test) {
      return;
    }
    try {
      const client = createFigmaClient({ token: opts.token });
      const me = await client.me();
      logger.success(`Auth test passed for ${me.data.handle} (${me.data.id}).`);
    } catch (err) {
      logger.error(err instanceof Error ? err.message : String(err));
      process.exit(1);
    }
  })
  .version(pkg.version);

program
  .command("login")
  .description(
    "Obtain an OAuth2 access token (opens browser). Register an app at figma.com/developers/apps and set redirect URI to http://localhost:8412/callback",
  )
  .option("--debug", "Show debug output")
  .option("--client-id <id>", "OAuth client ID (or set FIGMA_OAUTH_CLIENT_ID)")
  .option(
    "--client-secret <secret>",
    "OAuth client secret (or set FIGMA_OAUTH_CLIENT_SECRET)",
  )
  .option(
    "--write-env",
    "Append FIGMA_ACCESS_TOKEN to .env in current directory",
  )
  .option("--port <number>", "Callback server port", "8412")
  .action(async (opts) => {
    setDebug(!!opts.debug);
    try {
      const clientId = opts.clientId ?? process.env.FIGMA_OAUTH_CLIENT_ID;
      const clientSecret =
        opts.clientSecret ?? process.env.FIGMA_OAUTH_CLIENT_SECRET;
      if (!clientId || !clientSecret) {
        throw new Error(
          "Set FIGMA_OAUTH_CLIENT_ID and FIGMA_OAUTH_CLIENT_SECRET, or pass --client-id and --client-secret. Register an OAuth app at figma.com/developers/apps.",
        );
      }
      const port = parseInt(opts.port, 10) || 8412;
      logger.info("Opening browser for Figma authorization...");
      const result = await runOAuthLogin({
        clientId,
        clientSecret,
        port,
      });
      logger.success("Access token obtained successfully.");
      if (opts.writeEnv) {
        const envLine = `\nFIGMA_ACCESS_TOKEN=${result.accessToken}\n`;
        const envPath = join(process.cwd(), ".env");
        const { readFile } = await import("node:fs/promises");
        let existing = "";
        try {
          existing = await readFile(envPath, "utf-8");
          if (!existing.endsWith("\n")) existing += "\n";
        } catch {
          // no .env yet
        }
        await writeFile(envPath, existing + envLine, "utf-8");
        logger.success(`Wrote FIGMA_ACCESS_TOKEN to ${pathLabel(envPath)}`);
      } else {
        logger.info(
          "Set FIGMA_ACCESS_TOKEN in your environment or use --write-env to append to .env:",
        );
        logger.info(result.accessToken);
      }
    } catch (err) {
      logger.error(err instanceof Error ? err.message : String(err));
      process.exit(1);
    }
  });

program
  .command("extract")
  .description(
    "Fetch token-relevant data (variables, styles, explicitVariableModes) for a node; write slim token spec to output directory",
  )
  .requiredOption("--file-id <id>", "Figma file ID (from file URL)")
  .option("--debug", "Show debug output")
  .option(
    "--token <token>",
    "Figma personal access token (or set FIGMA_ACCESS_TOKEN)",
  )
  .option(
    "--output-dir <dir>",
    "Directory to write extracted JSON files",
    "./output",
  )
  .option(
    "--cache-dir <dir>",
    "Directory for API response cache",
    ".figma-cache",
  )
  .option("--no-cache", "Disable reading/writing API cache")
  .option(
    "--preserve-aliases",
    "Keep variable aliases as DTCG refs {group.token} instead of resolving",
  )
  .option(
    "--fetch-typography",
    "Fetch TEXT style details for typography tokens",
  )
  .requiredOption(
    "--node-id <id>",
    "Node ID to scope token extraction (e.g. 483:318)",
  )
  .option("--test", "Test API access and token validity, then exit")
  .action(async (opts) => {
    setDebug(!!opts.debug);
    try {
      const client = createFigmaClient({
        token: opts.token,
      });
      if (opts.test) {
        await runFileTest(client, opts.fileId, opts.nodeId, "extract");
        return;
      }
      const spinner = ora("Fetching design specs...").start();
      currentSpinner = spinner;
      try {
        const specs = await extractDesignSpecs(client, opts.fileId, {
          nodeId: opts.nodeId,
          cacheDir: opts.cacheDir,
          noCache: opts.noCache,
          preserveVariableAliases: opts.preserveAliases,
          fetchTypographyDetails: opts.fetchTypography,
          onProgress: (current, total) => {
            if (total <= 1) return;
            if (!currentProgressBar) {
              currentProgressBar = new cliProgress.SingleBar({
                format: "Fetching linked files: {bar} {value}/{total}",
                barCompleteChar: "\u2588",
                barIncompleteChar: "\u2591",
              });
              currentProgressBar.start(total, 0);
            }
            currentProgressBar.update(current);
            if (current === total) {
              currentProgressBar.stop();
              currentProgressBar = null;
            }
          },
        });
        const outDir = opts.outputDir;
        await mkdir(outDir, { recursive: true });
        const specPath = join(outDir, "design-specs.json");
        await writeFile(specPath, JSON.stringify(specs, null, 2), "utf-8");
        currentSpinner = null;
        spinner.succeed(`Wrote token spec to ${pathLabel(specPath)}`);
      } catch (e) {
        currentSpinner = null;
        spinner.fail();
        throw e;
      }
    } catch (err) {
      logger.error(err instanceof Error ? err.message : String(err));
      process.exit(1);
    }
  });

program
  .command("tokens")
  .description("Extract design specs and convert to DTCG 2025.10 JSON")
  .requiredOption("--file-id <id>", "Figma file ID")
  .option("--debug", "Show debug output")
  .option(
    "--token <token>",
    "Figma personal access token (or set FIGMA_ACCESS_TOKEN)",
  )
  .option("--output <path>", "Output JSON path", "./tokens.json")
  .option(
    "--from-cache <dir>",
    "Read token spec from this directory instead of calling API (node-id not required)",
  )
  .option(
    "--cache-dir <dir>",
    "Directory for API response cache",
    ".figma-cache",
  )
  .option("--no-cache", "Disable reading/writing API cache")
  .option(
    "--preserve-aliases",
    "Keep variable aliases as DTCG refs {group.token} instead of resolving",
  )
  .option(
    "--fetch-typography",
    "Fetch TEXT style details for typography tokens",
  )
  .option(
    "--node-id <id>",
    "Node ID to scope token extraction (required when not using --from-cache)",
  )
  .option("--test", "Test API or cache access, then exit")
  .option("--with-resolver", "Include resolver structure for mode-based themes")
  .action(async (opts) => {
    setDebug(!!opts.debug);
    try {
      let specs: TokenDesignSpec;
      if (opts.fromCache) {
        const specPath = join(opts.fromCache, "design-specs.json");
        const { readFile } = await import("node:fs/promises");
        const data = await readFile(specPath, "utf-8");
        specs = JSON.parse(data) as TokenDesignSpec;
        if (opts.test) {
          logger.success(`Cache test passed: loaded ${pathLabel(specPath)}`);
          return;
        }
      } else {
        if (!opts.nodeId) {
          throw new Error("--node-id is required when not using --from-cache");
        }
        const client = createFigmaClient({
          token: opts.token,
        });
        if (opts.test) {
          await runFileTest(client, opts.fileId, opts.nodeId, "tokens");
          return;
        }
        const spinner = ora(
          "Extracting design specs and converting to DTCG...",
        ).start();
        currentSpinner = spinner;
        try {
          specs = await extractDesignSpecs(client, opts.fileId, {
            nodeId: opts.nodeId,
            cacheDir: opts.cacheDir,
            noCache: opts.noCache,
            preserveVariableAliases: opts.preserveAliases,
            fetchTypographyDetails: opts.fetchTypography,
            onProgress: (current, total) => {
              if (total <= 1) return;
              if (!currentProgressBar) {
                currentProgressBar = new cliProgress.SingleBar({
                  format: "Fetching linked files: {bar} {value}/{total}",
                  barCompleteChar: "\u2588",
                  barIncompleteChar: "\u2591",
                });
                currentProgressBar.start(total, 0);
              }
              currentProgressBar.update(current);
              if (current === total) {
                currentProgressBar.stop();
                currentProgressBar = null;
              }
            },
          });
          const result = toDTCG(specs, {
            includeResolver: opts.withResolver,
            resolverTokenFileRef: basename(opts.output),
          });
          const document = "document" in result ? result.document : result;
          const outDir = dirname(opts.output);
          if (outDir) await mkdir(outDir, { recursive: true });
          await writeFile(
            opts.output,
            JSON.stringify(document, null, 2),
            "utf-8",
          );
          if (opts.withResolver && "resolver" in result && result.resolver) {
            const resolverPath = join(outDir, "resolver.json");
            await writeFile(
              resolverPath,
              JSON.stringify(result.resolver, null, 2),
              "utf-8",
            );
          }
          currentSpinner = null;
          spinner.succeed(`Wrote DTCG 2025.10 to ${pathLabel(opts.output)}`);
        } catch (e) {
          currentSpinner = null;
          spinner.fail();
          throw e;
        }
        return;
      }
      const outPath = opts.output;
      const outDir = dirname(outPath);
      if (outDir) await mkdir(outDir, { recursive: true });
      const result = toDTCG(specs, {
        includeResolver: opts.withResolver,
        resolverTokenFileRef: basename(outPath),
      });
      const document = "document" in result ? result.document : result;
      await writeFile(outPath, JSON.stringify(document, null, 2), "utf-8");
      logger.success(`Wrote DTCG 2025.10 to ${pathLabel(outPath)}`);
      if (opts.withResolver && "resolver" in result && result.resolver) {
        const resolverPath = join(outDir, "resolver.json");
        await writeFile(
          resolverPath,
          JSON.stringify(result.resolver, null, 2),
          "utf-8",
        );
        logger.success(`Wrote resolver to ${pathLabel(resolverPath)}`);
      }
    } catch (err) {
      logger.error(err instanceof Error ? err.message : String(err));
      process.exit(1);
    }
  });

program.parse();
