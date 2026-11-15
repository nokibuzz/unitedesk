# Company sign-in and workspace access

The local/server version of UniteDesk requires OpenID Connect (OIDC) sign-in before the API or dashboard data can be used. The public GitHub Pages demo is separate and serves only synthetic data.

## 1. Choose an identity provider

Register UniteDesk as a **confidential web application** with one OIDC provider that your organization controls or trusts. Google Workspace, GitLab, and other providers that issue an ID token with a verified email can work. The provider must support authorization code flow, PKCE, discovery, and the `openid email profile` scopes. Use a dedicated tenant or organization provider when possible. UniteDesk pins one issuer per installation; a typed email address alone is never accepted as proof of identity.

For Google Workspace, create a web OAuth client in [Google Cloud Console](https://console.cloud.google.com/apis/credentials). Use issuer `https://accounts.google.com`. UniteDesk requires both a verified email in the configured domain and Google's matching `hd` hosted-domain claim; a personal Google account with a company-looking email is rejected. [Google explains why the `hd` claim matters](https://developers.google.com/identity/openid-connect/openid-connect).

For GitLab.com or self-managed GitLab, create an OAuth application in the GitLab instance's user or group application settings. Enable `openid`, `email`, and `profile`; use the GitLab instance root as issuer, such as `https://gitlab.com`. GitLab [publishes OIDC discovery and user claims](https://docs.gitlab.com/integration/openid_connect_provider/). Its email may be returned by the UserInfo endpoint, so the account must expose a verified primary email to the application. The company can also require membership in its GitLab group through its own identity-provider policy; UniteDesk currently checks the verified email domain and optional subject allowlist, not GitLab group membership.

## 2. Set the callback and private configuration

Register **exactly** `<AUTH_BASE_URL>/api/auth/callback` as the provider redirect URI. In your ignored `.env` file, set:

```dotenv
AUTH_BASE_URL=http://127.0.0.1:5173
AUTH_OIDC_ISSUER=https://gitlab.com
AUTH_OIDC_CLIENT_ID=your-app-client-id
AUTH_OIDC_CLIENT_SECRET=your-private-app-secret
AUTH_ALLOWED_DOMAINS=example.com
AUTH_ADMIN_SUBJECTS=
```

Use `http://127.0.0.1:5173` with `npm run dev` because Vite proxies `/api` to the local API. Use `http://127.0.0.1:3001` with `npm run build && npm start`. On a shared server, use the final HTTPS origin as `AUTH_BASE_URL`, register its matching callback, and terminate TLS at a trusted reverse proxy. HTTP is accepted only for loopback testing. Do not add an arbitrary path, query, or credentials to the base URL.

Set `AUTH_ALLOWED_DOMAINS` to one or more comma-separated company domains, without `@`. Accounts are created automatically in the ignored `data/auth-users.json` after the first successful login; passwords are never stored by UniteDesk. You can optionally set `AUTH_ALLOWED_SUBJECTS` to a comma-separated list of OIDC `sub` values to require an explicit user roster. This is useful when the company domain is broader than the team.

Everyone who passes the organization check starts as a **member**. Members can read connected work and use Poker and Retrospective. To grant **admin** access, first sign in, read your `subject` from `GET /api/auth/session` in your own authenticated browser, put it in `AUTH_ADMIN_SUBJECTS`, then restart the API and sign in again. Admins can change shared settings, useful links, provider connection settings, retrospective defaults, status mapping, and publish Jira story points from Poker. Role membership uses the stable OIDC subject, not a mutable email address.

If sign-in is not configured, the local/server app displays a setup message and its API refuses protected requests. `GET /api/health` and the sign-in endpoints are the only public API routes. Sessions are held in server memory for eight hours; restarting the server signs users out. Authentication is checked on every API request, including live room event streams. The session cookie is HttpOnly and SameSite=Lax; HTTPS deployments use a Secure `__Host-` cookie. Mutating API requests also require a session-specific CSRF header.

## 3. Connect Jira, GitHub, GitLab, and other tools separately

**Signing in to UniteDesk does not automatically grant API access to other providers.** Jira, GitHub, GitLab, Linear, Confluence, and Notion each enforce their own permissions. The current adapters use server-side tokens configured in `.env` or, for code review, saved by a workspace admin in Settings. All signed-in workspace members can see data available to those shared tokens. Use read-only, least-privilege service accounts and scopes that are appropriate for every member of this workspace. Do not configure a token with access to data that some members should not see.

- **Jira and Confluence:** Sign in with the relevant Atlassian account at [Atlassian API token settings](https://id.atlassian.com/manage-profile/security/api-tokens), create a short-lived token, and configure the corresponding values in `.env`. The token page is an Atlassian account page; the Jira and Confluence site URLs remain your company's URLs.
- **GitLab:** From the GitLab base URL configured for your company, open `/-/user_settings/personal_access_tokens` and create a token with the required read scope. An admin enters it under **Settings → Team → Code review source**. See [GitLab's token guide](https://docs.gitlab.com/user/profile/personal_access_tokens/).
- **GitHub:** Use [fine-grained personal access tokens](https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/managing-your-personal-access-tokens) for an explicitly selected organization and repositories. An admin enters it in the same Code review source settings. GitHub organization policy may require approval of the token or app.
- **Linear and Notion:** Follow the provider steps in [Connecting your tools](integrations.md) and keep their keys in `.env`.

Per-user delegated OAuth connections, automatic provider discovery, organization group claims, and per-source access rules remain future work. Until then, UniteDesk protects the workspace boundary and admin changes, while provider data access is governed by the shared adapter credentials.
