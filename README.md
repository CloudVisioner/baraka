# Baraka: online bookstore (backend)

Express + TypeScript API and server-rendered admin panel for Baraka, a small online bookstore with a **manual payment-approval** order flow: a customer places an order, uploads a payment receipt, and the shop owner approves or rejects it before the order is fulfilled.

The React storefront lives in a separate repo: [baraka-react](https://github.com/CloudVisioner/baraka-react).

## Features

**Customers (JSON API)**
- Sign up, log in, log out, edit profile and avatar
- Browse books with search, type filter, sorting and paging; book detail pages count views
- Create orders (delivery fee of 5 for orders under 100, free above)
- Upload a payment receipt for an order, and re-upload after a rejection
- Order history by status; a finished order gives the customer a loyalty point
- Top-members list and the shop owner's public profile
- Community events (read-only)

**Shop owner (admin panel at `/admin`, EJS pages)**
- One owner account (the first sign-up; later sign-ups are refused)
- Create and edit books, with up to 5 cover images each
- Create and edit events with an image
- Manage members: change status (active, blocked, deleted)
- Review orders: see the receipt, then **approve** or **reject**

## Stack, and why

| Piece | Why it is used |
| --- | --- |
| Node.js 20, Express 4, TypeScript (strict) | A small REST API and an admin site in one process; types catch mistakes between the controllers, services and database models |
| MongoDB with Mongoose | Orders hold a variable number of line items and several status changes; documents and `$lookup` aggregations fit that well, and Atlas hosts it for free at this size |
| EJS for the admin | The admin is a handful of tables and forms, so server-rendered pages avoid building and deploying a second single-page app |
| `express-session` with a MongoDB session store | The admin uses a classic cookie session that survives restarts |
| JWT in an `accessToken` cookie (`jsonwebtoken`, 24 h) | The storefront is a separate origin, so customers authenticate with a token instead of the admin's session |
| `bcryptjs` | Passwords are stored only as salted hashes |
| `multer` (memory storage) | The upload is checked before anything touches the disk: real file type from the first bytes (jpg, png, webp), 5 MB limit, extension picked by the server |
| `socket.io` | A WebSocket endpoint is in place for live updates; today the server only counts connections |
| Docker (multi-stage), GitHub Actions, GHCR | The image is built once in CI and the server only pulls it |

## Architecture

```
src/
  server.ts            loads .env, connects to MongoDB, starts the HTTP server
  app.ts               middleware, sessions, /uploads, routers, socket.io
  router.ts            public + customer API
  router-admin.ts      admin panel routes (/admin/...)
  controller/          request handling: read input, call a service, send the response
  models/              services: business rules (Member, Product, Order, Event, Auth, View)
  schema/              Mongoose models: Member, Product, Order, OrderItem, Event, View
  libs/                enums, types, error codes, upload helpers
  views/               EJS templates for the admin
  seed/                re-runnable content seed (see below)
test/                  node:test suites (admin auth, uploads, seed)
nginx/baraka.conf      reverse-proxy config for a plain VPS install
Dockerfile             production image
```

Request path: **router, then controller, then service, then Mongoose model**. Controllers never touch the database directly.

### API overview

| Area | Endpoints |
| --- | --- |
| Members | `POST /member/signup`, `POST /member/login`, `POST /member/logout`, `GET /member/detail`, `POST /member/update` (with avatar), `GET /member/top-users`, `GET /member/seller` (the old `/member/restaurant` still answers) |
| Products | `GET /product/all` (search, type, order, page, limit), `GET /product/:id` |
| Orders | `POST /order/create`, `GET /order/all`, `POST /order/update` (receipt upload) |
| Events | `GET /event/all`, `GET /event/:id` |
| Admin | `/admin/login`, `/admin/product/*`, `/admin/event/*`, `/admin/user/*`, `/admin/order/all`, `/admin/order/approve`, `/admin/order/reject` |

Order, event and design notes: [ORDER_DATA_FLOW_EXPLANATION.md](./ORDER_DATA_FLOW_EXPLANATION.md), [CORRECT_ORDER_STATUS_DESIGN.md](./CORRECT_ORDER_STATUS_DESIGN.md), [ORDER_APPROVE_REJECT_RESPONSE.md](./ORDER_APPROVE_REJECT_RESPONSE.md), [EVENTS_API_DOCUMENTATION.md](./EVENTS_API_DOCUMENTATION.md).

## Flows

**Order status**

```
PAUSE ──(receipt uploaded)──> PENDING ──(admin approves)──> PROCESS ──> FINISH
                                 │
                                 └──(admin rejects)──> REJECTED ──(new receipt)──> PENDING
```

- `PAUSE`: order created, waiting for a payment receipt
- `PENDING`: receipt uploaded, waiting for the owner
- `PROCESS`: payment accepted, order is being prepared
- `REJECTED`: receipt refused, the customer can upload another
- `FINISH`: the customer confirms the order arrived and gets one loyalty point

**Customer login**: `POST /member/login` returns the member and sets the `accessToken` cookie. Protected routes read that cookie (`verifyAuth`); the book detail route uses an optional check so views can be counted for logged-in members.

**Admin login**: `/admin/login` creates a server-side session stored in MongoDB (6 h). Every `/admin` page and action goes through `verifySeller`.

**Uploads**: the file is read into memory, its type is detected from its bytes, and only then it is written to `uploads/<folder>/<uuid>.<ext>`. Files are served from `/uploads` with the detected content type and `nosniff`.

## Run it locally

You need Node 20+ and a MongoDB. The quickest local one:

```bash
docker run -d --name baraka-mongo -p 127.0.0.1:27017:27017 mongo:6
```

Create `.env` in this folder (it is git-ignored). **Never commit it.**

```
MONGO_URL=mongodb://127.0.0.1:27017/Baraka
SESSION_SECRET=<a long random string>
SECRET_TOKEN=<another long random string>
PORT=3003          # optional, 3003 is the default
```

```bash
yarn install
yarn start:dev     # nodemon + ts-node, http://localhost:3003
```

Open `http://localhost:3003/admin/signup` once to create the owner account, then log in at `/admin/login`.

Optional sample content (5 events for 2027 and a tidier book list):

```bash
MONGO_URL=mongodb://127.0.0.1:27017/Baraka yarn seed --dry-run   # preview
MONGO_URL=mongodb://127.0.0.1:27017/Baraka yarn seed             # apply
```

The seed can be run again safely. It hides test products that already appear in orders instead of deleting them, and it never overwrites an event or description that was edited in the admin. Event cards in `src/seed/images` are simple designed graphics (see `CREDITS.md`).

### Tests

The tests use a throw-away database whose name must end in `_test`, and refuse to run on anything else.

```bash
MONGO_URL=mongodb://127.0.0.1:27017/baraka_test yarn test
```

## Build and deploy

```bash
yarn build         # tsc into dist/, then copies views, public files and seed images
yarn start:prod    # node dist/server.js
```

**Docker (how the live site runs).** Pushing to `master` runs [.github/workflows/publish.yml](./.github/workflows/publish.yml): it runs the tests against a throw-away MongoDB, then builds the image and pushes it to GitHub Container Registry (`ghcr.io/cloudvisioner/baraka-backend`; the storefront repo publishes `baraka-web`). The server never builds; it only pulls and restarts, using [docker-compose.prod.yml](./docker-compose.prod.yml) (runbook: [deploy/DEPLOY.md](./deploy/DEPLOY.md); project name `baraka`, web on `127.0.0.1:5200`, API on `127.0.0.1:5201`, uploads in a named volume):

```bash
docker compose -p baraka -f docker-compose.prod.yml pull
docker compose -p baraka -f docker-compose.prod.yml up -d
```

Secrets are read from an env file stored **outside** the project on the server (`/etc/baraka/backend.env`); [deploy/backend.env.template](./deploy/backend.env.template) lists the variables with placeholders. In production the app refuses to start if `MONGO_URL`, `SESSION_SECRET` or `SECRET_TOKEN` is missing or if the database is a local one (production uses MongoDB Atlas). Login cookies are `Secure` and `SameSite=Lax`, the app trusts nginx's `X-Forwarded-*` headers, and CORS only allows `FRONTEND_URL` (default `https://baraka.best` and `https://www.baraka.best`).

The seed refuses a non-local database without `--confirm-live`; run it on the server with a dry run first:

```bash
docker compose -p baraka -f docker-compose.prod.yml exec api node dist/seed/content.js --dry-run
```

The server's nginx sends `/member`, `/product`, `/order`, `/event`, `/admin`, `/uploads` and `/socket.io` to the API and everything else to the storefront; see [deploy/nginx/baraka.best](./deploy/nginx/baraka.best).

## Security notes

- No secrets are stored in the repository; `.env*` files are git-ignored and excluded from the Docker image.
- Passwords are hashed with bcrypt, and password values are not logged.
- Upload type and size are checked on the server, not taken from the browser.
- The admin and customer sides use separate authentication (session vs token cookie).

## License

MIT
