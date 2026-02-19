/**
 * OAuth 2.0 authorization code flow for Figma.
 * Opens browser, receives callback, exchanges code for access token.
 * @see https://www.figma.com/developers/api#oauth2
 */

import { createServer } from "node:http";
import { URL } from "node:url";
import open from "open";

const FIGMA_AUTHORIZE = "https://www.figma.com/oauth";
const FIGMA_TOKEN = "https://api.figma.com/oauth/token";
const DEFAULT_SCOPE = "file_content:read file_variables:read";
const DEFAULT_REDIRECT_PORT = 8412;

export interface OAuthLoginOptions {
  clientId: string;
  clientSecret: string;
  redirectUri?: string;
  scope?: string;
  port?: number;
}

export interface OAuthLoginResult {
  accessToken: string;
  refreshToken?: string;
  expiresIn?: number;
}

function getRedirectUri(port: number): string {
  return `http://localhost:${port}/callback`;
}

export async function runOAuthLogin(
  options: OAuthLoginOptions,
): Promise<OAuthLoginResult> {
  const port = options.port ?? DEFAULT_REDIRECT_PORT;
  const redirectUri = options.redirectUri ?? getRedirectUri(port);
  const scope = options.scope ?? DEFAULT_SCOPE;

  const state = Math.random().toString(36).slice(2);
  const authorizeUrl = new URL(FIGMA_AUTHORIZE);
  authorizeUrl.searchParams.set("client_id", options.clientId);
  authorizeUrl.searchParams.set("redirect_uri", redirectUri);
  authorizeUrl.searchParams.set("scope", scope);
  authorizeUrl.searchParams.set("state", state);
  authorizeUrl.searchParams.set("response_type", "code");

  const codePromise = new Promise<string>((resolve, reject) => {
    const server = createServer((req, res) => {
      const url = req.url ? new URL(req.url, `http://localhost:${port}`) : null;
      if (!url || url.pathname !== "/callback") {
        res.writeHead(404);
        res.end("Not found");
        return;
      }
      const queryState = url.searchParams.get("state");
      const code = url.searchParams.get("code");
      const error = url.searchParams.get("error");
      if (error) {
        res.writeHead(200, { "Content-Type": "text/html" });
        res.end(
          `<p>Authorization failed: ${error}</p><p>You can close this tab.</p>`,
        );
        reject(new Error(`OAuth error: ${error}`));
        server.close();
        return;
      }
      if (queryState !== state) {
        res.writeHead(400);
        res.end("Invalid state");
        reject(new Error("OAuth state mismatch"));
        server.close();
        return;
      }
      if (!code) {
        res.writeHead(400);
        res.end("Missing code");
        reject(new Error("OAuth callback missing code"));
        server.close();
        return;
      }
      res.writeHead(200, { "Content-Type": "text/html" });
      res.end("<p>Authorization successful. You can close this tab.</p>");
      resolve(code);
      server.close();
    });
    server.listen(port, "127.0.0.1", () => {
      open(authorizeUrl.toString()).catch(() => {
        console.warn(
          "Could not open browser. Open this URL manually:\n",
          authorizeUrl.toString(),
        );
      });
    });
    server.on("error", reject);
  });

  const code = await codePromise;

  const body = new URLSearchParams({
    client_id: options.clientId,
    client_secret: options.clientSecret,
    redirect_uri: redirectUri,
    code,
    grant_type: "authorization_code",
  });
  const tokenRes = await fetch(FIGMA_TOKEN, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: body.toString(),
  });

  if (!tokenRes.ok) {
    const text = await tokenRes.text();
    throw new Error(`Token exchange failed (${tokenRes.status}): ${text}`);
  }

  const tokenData = (await tokenRes.json()) as {
    access_token: string;
    refresh_token?: string;
    expires_in?: number;
  };
  return {
    accessToken: tokenData.access_token,
    refreshToken: tokenData.refresh_token,
    expiresIn: tokenData.expires_in,
  };
}
