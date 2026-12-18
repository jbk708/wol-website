# Deploying the WoL3 website to kl-remote

```
push to main ─▶ GitHub Actions (publish.yml) ─▶ ghcr.io/jbk708/wol-website:main (+ :sha-<commit>)
                                                        │
kl-remote: wol-website-update.timer (every 5 min) ── docker compose pull / up -d
                                                        │
Internet ─▶ Cloudflare (weboflife3.org) ─▶ cloudflared tunnel qiita-explore ─▶ 127.0.0.1:8097 ─▶ wol-website
```

The new site runs next to the old Jekyll site. The Jekyll container `wol` (from `~/wol/`) keeps
port 8096. The new container `wol-website` (from `~/wol-website/`) uses port 8097. Both listen on
loopback only. Cloudflare decides which one the public sees. This makes cutover and rollback a
one-line change in the cloudflared config.

Terms used on this page:

- **Image**: the built container, published to GHCR (GitHub Container Registry).
- **Release data**: the Parquet tables and file lists built from one FTP release, for example
  `wol3_rc4_ftp`. They live in the Docker volume `wol-website_data`, mounted at `/data`.
  The same volume holds `settings.json`: the announcement banner and the pinned release.
- **Content**: the markdown pages (home, about, manuals) and their edit history. They live in
  the Docker volume `wol-website_content`, mounted at `/content`.
- **Cutover**: the moment weboflife3.org starts to show the new site.

The container runs as a non-root user with a read-only root filesystem. Only `/data`, `/content`
and `/tmp` are writable.

The image also holds a copy of the repo's `content/` folder in `/app/content`. On the first start,
the content volume is empty, so the start script (`deploy/start.sh`) copies these pages into it.
After that, the volume is the only source of the pages. Admins edit them on the `/admin` page.
A change to `content/` in the repo does not reach the live site after the first start. See
"Content pages" below.

## 1. First install

Run steps 1 to 3 on your laptop, from the root of this repo. Run the other steps on kl-remote.

1. Check that the publish workflow has pushed an image. Expect `completed  success`:
   ```sh
   gh run list --workflow publish.yml --branch main --limit 1
   ```
   The package must be readable by kl-remote. kl-remote logs in to GHCR as `jbk708`, so a private
   package works. To be safe, make it public under the package settings on GitHub.
2. Create the directories on kl-remote:
   ```sh
   ssh kl-remote 'mkdir -p ~/wol-website ~/.config/systemd/user'
   ```
3. Copy the files:
   ```sh
   scp deploy/compose.yml deploy/wol-website-update.sh deploy/wol-website-data.sh kl-remote:wol-website/
   scp deploy/wol-website-update.service deploy/wol-website-update.timer kl-remote:.config/systemd/user/
   ```
4. Check that port 8097 is free. Expect no output:
   ```sh
   ss -ltn | grep ':8097 '
   ```
   If the port is in use, put `WOL_WEBSITE_PORT=<free port>` in `~/wol-website/.env` and use that
   port in every later step.
5. Pull the image and start the container:
   ```sh
   ~/wol-website/wol-website-update.sh
   ```
   Expect `wol-website updated: none -> sha256:...`.
6. Check the API. Expect `{"status":"ok"}`:
   ```sh
   curl -sS http://127.0.0.1:8097/api/health
   ```
7. Start the update timer:
   ```sh
   systemctl --user daemon-reload
   systemctl --user enable --now wol-website-update.timer
   systemctl --user list-timers wol-website-update.timer
   ```
   Expect one line with the next run time.

## 2. Build the release data

The site has no release data after the first install. Build it once. Run the same command again
to refresh the data, for example after the FTP release changes (T13 will automate this).

1. Build the data for one release (default `wol3_rc4_ftp`). This takes about 2 minutes:
   ```sh
   ~/wol-website/wol-website-data.sh wol3_rc4_ftp
   ```
   Expect two lines:
   ```
   wrote /data/wol3_rc4_ftp in 10.0 s
   wol3_rc4_ftp: 8139 entries crawled, wrote /data/wol3_rc4_ftp/files.json
   ```
2. Check that the API sees the release. Expect `{"releases":["wol3_rc4_ftp"]}`:
   ```sh
   curl -sS http://127.0.0.1:8097/api/releases
   ```

The data stays in the volume when the container is updated or recreated. A failed build leaves
the old data in place.

## 3. Update

The timer pulls `ghcr.io/jbk708/wol-website:main` every 5 minutes. It recreates the container
only when the image changed. To update now:

```sh
systemctl --user start wol-website-update
journalctl --user -u wol-website-update --since today
```

## 4. Cutover (not done yet)

Do this only after the new site is approved. weboflife3.org and www.weboflife3.org now point
to the Jekyll site on port 8096.

1. Check the new site on kl-remote. Each line must start with `200`:
   ```sh
   for p in /api/health / /downloads /api/releases; do
       curl -sS -o /dev/null -w "%{http_code} $p\n" "http://127.0.0.1:8097$p"
   done
   ```
2. Back up the cloudflared config:
   ```sh
   cp ~/.cloudflared/config.yml ~/.cloudflared/config.yml.bak-$(date +%Y%m%d-%H%M%S)
   ```
3. Edit `~/.cloudflared/config.yml`. In the two weboflife3.org entries, change port 8096 to 8097:
   ```yaml
   - hostname: weboflife3.org
     service: http://localhost:8097
   - hostname: www.weboflife3.org
     service: http://localhost:8097
   ```
4. Check the config. Expect `OK`:
   ```sh
   ~/.local/bin/cloudflared tunnel ingress validate
   ```
5. Restart cloudflared. All hostnames on this tunnel drop for a second or two:
   ```sh
   systemctl --user restart cloudflared
   ```
6. Check the public site. Expect `200` for each line:
   ```sh
   for p in /api/health / /downloads; do
       curl -sS -o /dev/null -w "%{http_code} $p\n" "https://weboflife3.org$p"
   done
   ```
7. Check that every other hostname in `~/.cloudflared/config.yml` still answers.
8. Leave the Jekyll container running for at least one week, so rollback stays fast.

The Jekyll nginx sent `www.weboflife3.org` to the apex domain. The new site serves the same pages
on both names. To keep the redirect, add a Cloudflare Redirect Rule from `www.weboflife3.org/*`
to `https://weboflife3.org/${1}`.

## 5. Roll back

**To the Jekyll site** (ghcr.io/lucaspatel/wol:wol3):

1. Check that the Jekyll container runs. Expect `ok`:
   ```sh
   curl -sS http://127.0.0.1:8096/healthz
   ```
   If it does not answer, start it: `~/wol/wol-update.sh`.
2. Edit `~/.cloudflared/config.yml` and change the two weboflife3.org entries back to port 8096.
   Or restore the backup from cutover step 2.
3. Check and restart cloudflared:
   ```sh
   ~/.local/bin/cloudflared tunnel ingress validate
   systemctl --user restart cloudflared
   ```
4. Check the public site. Expect `200`:
   ```sh
   curl -sS -o /dev/null -w "%{http_code}\n" https://weboflife3.org/
   ```

**To an older image of the new site:**

1. Pin the image. Find commit SHAs with `git log --oneline` in this repo:
   ```sh
   echo WOL_WEBSITE_IMAGE=ghcr.io/jbk708/wol-website:sha-<short commit> >> ~/wol-website/.env
   ~/wol-website/wol-website-update.sh
   ```
2. To track `main` again:
   ```sh
   sed -i '/^WOL_WEBSITE_IMAGE=/d' ~/wol-website/.env && ~/wol-website/wol-website-update.sh
   ```

An older image keeps the edited pages: they are in the content volume, not in the image.

## 6. Admin sign-in (GitHub OAuth)

Admins sign in on https://weboflife3.org/admin with their GitHub account. Terms used here:

- **OAuth app**: a GitHub setting that lets this site ask GitHub "who is this user?". OAuth means
  Open Authorization.
- **Client ID** and **client secret**: the name and the password of the OAuth app. The client
  secret is a secret. Never put it in git, in chat, or in a ticket.
- **Session secret**: a random key that the site uses to sign the sign-in cookie.

Admins are the GitHub users in `WOL_ADMINS`. The default is `jbk708,sherlyn99`. Case does not
matter. Without the three secrets, the site runs, but admin sign-in is off and `/admin` says so.

You must create the OAuth app yourself. Only a GitHub account owner can do this step.

1. Open https://github.com/settings/applications/new while signed in to GitHub. To let the lab
   own the app instead, use the organization's settings: Developer settings, then OAuth Apps,
   then New OAuth App.
2. Fill in the form:
   - Application name: `WoL3 website admin`
   - Homepage URL: `https://weboflife3.org`
   - Authorization callback URL: `https://weboflife3.org/api/auth/callback`
   - Enable Device Flow: leave it off.

   Click **Register application**.
3. On the app page, copy the **Client ID**. Click **Generate a new client secret** and copy the
   secret. GitHub shows the secret only once.
4. On kl-remote, create `~/wol-website/admin.env`. Only your user can read the file. The editor
   opens an empty file; paste the two lines with your values, then save:
   ```sh
   umask 077 && touch ~/wol-website/admin.env && nano ~/wol-website/admin.env
   ```
   ```
   GITHUB_CLIENT_ID=<client ID from step 3>
   GITHUB_CLIENT_SECRET=<client secret from step 3>
   ```
5. Add a new random session secret to the same file. Expect no output:
   ```sh
   echo "WOL_SESSION_SECRET=$(openssl rand -hex 32)" >> ~/wol-website/admin.env
   ```
6. Check the file. Expect `-rw-------` and three names:
   ```sh
   ls -l ~/wol-website/admin.env && cut -d= -f1 ~/wol-website/admin.env
   ```
7. Recreate the container with the new settings:
   ```sh
   cd ~/wol-website && docker compose up -d
   ```
8. Check that sign-in is on. Expect `"login_enabled":true`:
   ```sh
   curl -sS http://127.0.0.1:8097/api/auth/me
   ```
9. Open https://weboflife3.org/admin and click **Sign in with GitHub**. GitHub asks you to allow
   the app once. Expect the page to show "Signed in to GitHub as <your name>" and the editors.

Sign-in needs the callback URL to reach this site. Before cutover (section 4), weboflife3.org
shows the Jekyll site, so sign-in works only after cutover.

**Change the admin list.** Put the full list in `~/wol-website/.env`, then recreate the container.
The change applies to the next request, also for users who are signed in:
```sh
touch ~/wol-website/.env && sed -i '/^WOL_ADMINS=/d' ~/wol-website/.env
echo "WOL_ADMINS=jbk708,sherlyn99,<new user>" >> ~/wol-website/.env
cd ~/wol-website && docker compose up -d
```

**Sign everyone out.** Replace `WOL_SESSION_SECRET` in `admin.env` (step 5, after you delete the
old line), then run `docker compose up -d`. A sign-in lasts at most 8 hours in any case.

**A secret leaked.** On the OAuth app page, generate a new client secret and delete the old one.
Put the new one in `admin.env`, replace the session secret too, and run `docker compose up -d`.

## 7. Content pages

Admins edit pages on `/admin`. Each save keeps the old text in `/content/.history/<page>/`, with
the time and the GitHub user who saved over it. The admin page lists these versions and can
restore one. The history is never served to the public.

| Task | Command (on kl-remote) |
| --- | --- |
| Back up pages and history | `docker exec wol-website tar -C /content -czf - . > ~/wol-website-content-$(date +%F).tar.gz` |
| List pages | `docker exec wol-website find /content -name '*.md' -not -path '*/.history/*'` |

To replace all pages with the copy in the newest image, back up first, then delete the volume.
This deletes every edit and the whole history:
```sh
cd ~/wol-website && docker compose down && docker volume rm wol-website_content && docker compose up -d
```

## Operating

| Task | Command (on kl-remote) |
| --- | --- |
| What runs | `docker inspect wol-website --format '{{index .Config.Labels "org.opencontainers.image.revision"}}'` |
| Health | `curl -sS http://127.0.0.1:8097/api/health` |
| Container log | `docker logs --since 1h wol-website` |
| Update log | `journalctl --user -u wol-website-update --since today` |
| Deploy now | `systemctl --user start wol-website-update` |
| Refresh data | `~/wol-website/wol-website-data.sh wol3_rc4_ftp` |
| Pause updates | `systemctl --user stop wol-website-update.timer` |
| Admin sign-in on? | `curl -sS http://127.0.0.1:8097/api/auth/me` |
| Live release | `curl -sS http://127.0.0.1:8097/api/release \| grep -o '"name":"[^"]*","pinned":[a-z]*'` |
