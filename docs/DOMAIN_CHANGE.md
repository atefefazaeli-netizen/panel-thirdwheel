# Domain change: 3thwheel.com → thirdwheeel.com (pending)

**Status (26 Nov):** the production API is still `https://api.3thwheel.com`; the new API domain is not
live. Keep building the panel with the current URL until the new endpoint answers. Nothing below is
switched yet.

## Panel (this repo)

The panel has no production URL in its code. The API address is set once, at build time.

| What                                               | Today                             | After the switch                            |
| -------------------------------------------------- | --------------------------------- | ------------------------------------------- |
| `VITE_API_URL` (build time, baked into the bundle) | `https://api.3thwheel.com/api/v1` | `https://api.thirdwheeel.com/api/v1`        |
| Where the panel is served (Caddy site, DNS, TLS)   | `https://panel.3thwheel.com`      | `https://panel.thirdwheeel.com` (suggested) |
| README build example                               | `api.3thwheel.com`                | the new API host                            |

Changing `VITE_API_URL` means a new build (`npm run build`) and a redeploy of `dist/`. An old build
keeps calling the old API.

## API server (Vahid)

| Setting                 | Change                                                                                                                                                                                                                                                    |
| ----------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `PANEL_ORIGINS`         | Add the new panel origin. During the move list both: `https://panel.3thwheel.com,https://panel.thirdwheeel.com` (exact origins, no path, no trailing slash).                                                                                              |
| `PANEL_URL`             | The new panel URL (links in n8n alerts for safety flags and support tickets).                                                                                                                                                                             |
| `STAFF_COOKIE_SAMESITE` | `strict` works only while the panel and the API share a site. Move the panel and the API to the new domain **together**. If the panel moves first (new panel, old API), sign-in breaks unless this is set to `none` (forces `Secure`) for the transition. |
| `CORS_ORIGINS`          | Only if it lists old web origins.                                                                                                                                                                                                                         |
| n8n webhook targets     | Any workflow that links to the old panel or API host.                                                                                                                                                                                                     |

Staff sessions are cookies on the API host, so everyone signs in again after the API host changes.

## Order that avoids downtime

1. New API host live (same server), both hosts answering.
2. `PANEL_ORIGINS` lists old and new panel origins.
3. Build the panel with the new `VITE_API_URL`, deploy it to the new panel host.
4. Check sign-in and one content save on the new panel.
5. Point the old panel host at the new one (redirect), then remove the old origin from `PANEL_ORIGINS`.
