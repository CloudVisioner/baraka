# Deploying Baraka on the shared server

Baraka shares the server with other people's live projects. **Touch only what is ours:**
`/opt/baraka`, `/etc/baraka/backend.env`, compose project `-p baraka`, ports 5200 (web) and 5201 (api) on 127.0.0.1.
Never stop, restart or edit anything else. Never use `apt upgrade`, `pm2`, `docker prune`, `docker compose down` without `-p baraka`, or an nginx restart (`nginx -t`, then reload).

Real secrets are typed by the owner on the server (with `nano`). They never go into a file in this repo, a commit, or a chat.

## Before the first deploy

**GitHub (once):**
1. In both repos: Settings → Actions → General → Workflow permissions → "Read and write".
2. After the first successful publish: the organization's Packages → `baraka-backend` and `baraka-web` → Package settings → Change visibility → **Public** (the server logs in to nothing).
3. Optional: repository variable `REACT_APP_API_URL` in the frontend repo (default `https://baraka.best`).

**Atlas (once, in the Atlas web console; cannot be done from here):**
1. Network Access: the list contains the server's IP `187.53.137.216` and **only that exact IP** (as a single address). Never `0.0.0.0/0`.
2. Database Access: the user in `MONGO_URL` has the role **readWrite on the `Baraka` database only** (a custom role or "Specific privileges" → `readWrite` on `Baraka`), not "Atlas admin", not "read and write to any database".
3. The user's password is the one you paste into `/etc/baraka/backend.env`. If it was ever shared in a chat, rotate it first.

## Commands (run on the server unless it says laptop)

Lines ending in `# read-only` only read; they change nothing. (The `#` part is a comment, so you can paste the line as it is.)

### Pre-flight (all read-only)

```
ls -l /etc/nginx/sites-available /etc/nginx/sites-enabled   # read-only
grep -rIl -i baraka /etc/nginx/   # read-only
ls -l /etc/nginx/sites-available/baraka.best   # read-only
ss -ltn | grep -E ':(5200|5201)\b'   # read-only
ls -l /etc/letsencrypt/live/   # read-only
docker ps -a --filter name=baraka --format '{{.Names}} {{.Status}}'   # read-only
```

What each line checks, in order:
1. Lists the nginx site files and links, so you can see what is there.
2. Lists every nginx file that mentions "baraka" in any way.
3. Confirms `/etc/nginx/sites-available/baraka.best` does not exist (the answer must be "No such file").
4. Confirms nothing listens on ports 5200 or 5201 (the output must be empty).
5. Shows which certificates exist; we need `baraka.best` to be there.
6. Confirms no container with a name containing `baraka` exists (the output must be empty).

**If ANY old nginx file or link mentions baraka.best (line 2 or 3 prints something), STOP and show it to the owner. Never remove, edit or overwrite it, because it may belong to someone else.**
If ports 5200/5201 are used, or `baraka-*` containers exist, or there is no certificate for `baraka.best`: stop as well and ask.

### Install

```
mkdir -p /opt/baraka/deploy /etc/baraka
```
Creates our two folders (does nothing to anything that exists).

```
scp -P 2222 /Users/mynewlife2778gmail.com/Documents/PROJECTS/PORTFOLIO/BARAKA/backend/docker-compose.prod.yml /Users/mynewlife2778gmail.com/Documents/PROJECTS/PORTFOLIO/BARAKA/backend/deploy/nginx/baraka.best /Users/mynewlife2778gmail.com/Documents/PROJECTS/PORTFOLIO/BARAKA/backend/deploy/nginx/baraka.best.http-only /Users/mynewlife2778gmail.com/Documents/PROJECTS/PORTFOLIO/BARAKA/backend/deploy/backend.env.template root@187.53.137.216:/opt/baraka/deploy/
```
**Run on your laptop**, not on the server: copies the four files into `/opt/baraka/deploy/` (the repo is private, so nothing is cloned on the server).

```
cp -n /opt/baraka/deploy/backend.env.template /etc/baraka/backend.env
chmod 600 /etc/baraka/backend.env
nano /etc/baraka/backend.env
```
Creates the env file from the template without overwriting an existing one, makes it private, and you paste the real values yourself.

```
cd /opt/baraka/deploy && docker compose -p baraka -f docker-compose.prod.yml pull
cd /opt/baraka/deploy && docker compose -p baraka -f docker-compose.prod.yml up -d
```
Downloads the two public images, then starts the web and api containers (only ours).

```
curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:5201/event/all   # read-only
curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:5200/   # read-only
cd /opt/baraka/deploy && docker compose -p baraka -f docker-compose.prod.yml logs --tail 30 api   # read-only
```
Checks both containers answer (200 each) and that the API log shows "MongoDB connection succeed".

### Event images (optional, no database access)

```
cd /opt/baraka/deploy && docker compose -p baraka -f docker-compose.prod.yml exec -T api sh -c 'for f in dist/seed/images/*.webp; do cp -n "$f" "uploads/events/seed-$(basename "$f")"; done'
```
Copies the 5 sample-event pictures from inside the image into the uploads volume, never overwriting. Atlas is already seeded; **do not run the seed again.**

### Old book pictures (optional; ask first)

The books in Atlas point to pictures that live in the old deployment's `uploads` folder. Only continue if the owner confirms the source path is Baraka's own. **Do not copy from anything under another person's home folder without asking the owner.**

```
ls -ld /home/baraka-project/baraka/uploads   # read-only
ls /home/baraka-project/baraka/uploads   # read-only
```
Shows who owns the source folder and what is in it (the path is a guess from the old nginx file; correct it if needed).

```
docker cp /home/baraka-project/baraka/uploads/. baraka-api:/app/uploads/
```
Only after the owner says yes: copies the pictures into our container's uploads volume.

### nginx (never overwrite, never remove)

```
ls -l /etc/nginx/sites-available/baraka.best /etc/nginx/sites-enabled/baraka.best   # read-only
cp -n /opt/baraka/deploy/baraka.best /etc/nginx/sites-available/baraka.best
ln -s /etc/nginx/sites-available/baraka.best /etc/nginx/sites-enabled/baraka.best
nginx -t
systemctl reload nginx
```
Repeat the "does not exist" check, then copy our site file without overwriting, link it (`ln -s` refuses if the name exists), test the whole nginx config, and reload (not restart).

`baraka.best.http-only` is only for getting a first certificate when none exists. Do not use it without asking the owner, because switching it later would mean replacing a file.

```
curl -sI https://baraka.best/ | head -3   # read-only
curl -sI https://www.baraka.best/ | grep -i location   # read-only
```
Checks the site answers and `www` redirects to `https://baraka.best`.

## Updating later

```
cd /opt/baraka/deploy && docker compose -p baraka -f docker-compose.prod.yml pull
cd /opt/baraka/deploy && docker compose -p baraka -f docker-compose.prod.yml up -d
```

## Stopping Baraka only

```
cd /opt/baraka/deploy && docker compose -p baraka -f docker-compose.prod.yml down
```
