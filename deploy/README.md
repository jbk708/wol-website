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
- **Cutover**: the moment weboflife3.org starts to show the new site.

The container runs as a non-root user with a read-only root filesystem. Only `/data` and `/tmp`
are writable. The pages in `content/` are part of the image for now (T8 moves them to a volume).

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
   echo WOL_WEBSITE_IMAGE=ghcr.io/jbk708/wol-website:sha-<short commit> > ~/wol-website/.env
   ~/wol-website/wol-website-update.sh
   ```
2. To track `main` again:
   ```sh
   rm ~/wol-website/.env && ~/wol-website/wol-website-update.sh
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
