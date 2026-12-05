# ClaimFlow

ClaimFlow is a multi-tenant platform for configuring insurance products and processing claims. An Organization Admin can publish product rules, dynamic forms, and approval workflows. Customers submit evidence, staff verify claims, and assigned approvers make decisions using the exact rules pinned at submission.

## Local setup

Use Docker Desktop with Docker Compose. From the repository root, create the local environment file.

```sh
cp .env.example .env
```

In PowerShell, use `Copy-Item .env.example .env`. Set `JWT_SECRET` to a unique random value of at least 32 characters and set `DEMO_PASSWORD` to a fictional password of at least 10 characters. Keep the local file private.

```sh
docker compose up --build --wait
docker compose exec app npm run seed
```

Open http://localhost:3000. The Docker database is bound to local loopback and is intended for development. For a hot-reload development session, start the MongoDB service with the configured environment, run `npm ci`, then run `npm run seed` and `npm run dev`. Open http://localhost:5173.

### Run without Docker

Use Node.js 22 or newer and a MongoDB replica set. A local single-node replica set works, and so does an Atlas cluster. Transactions used when publishing products and provisioning organizations require replica-set or sharded-cluster support.

For Atlas, allow your machine's IP in the Atlas project and create a database user with read/write permissions on a dedicated demo database such as `claimflow`. Paste the cluster's driver URI into `MONGODB_URI` in the ignored `.env` file, and include the demo database name in the URI. Keep `PORT=3000` and `COOKIE_SECURE=false` for the local HTTP development server. Set `JWT_SECRET` and `DEMO_PASSWORD` as described above.

```powershell
npm.cmd ci
npm.cmd run seed
npm.cmd run dev
```

Open http://localhost:5173.

## Demo logins

All seeded accounts use the password you entered in `DEMO_PASSWORD`. The seeder adds three fictional organizations, 22 user accounts, 15 products, 15 published forms and workflows, and 105 claims. Rerunning it preserves claims and existing accounts. The other tenant domains are `cedar.example` and `summit.example`.

| Role | Demo email |
| --- | --- |
| Super Admin | `super@claimflow.example` |
| Organization Admin | `admin@harbor.example` |
| Claims Officer | `officer@harbor.example` |
| Reviewer | `reviewer@harbor.example` |
| Customer | `customer@harbor.example` |

To register a fresh customer, choose **Create an account** on the sign-in page, enter a fictional email, and use `harbor`, `cedar`, or `summit` as the organization code. The code links the account to the chosen insurer and grants Customer access. Staff accounts are created through the admin directory.

## Architecture

React and Express run in one application with MongoDB and Mongoose. The Vite development server proxies API calls to Express. In the Docker build, Express serves both the compiled React app and the API. Passwords are hashed with bcrypt. Sign-in and signup issue a 15-minute JWT access token and a rotating JWT refresh token with a seven-day session limit. Both use HTTP-only cookies. MongoDB stores a digest of the current refresh token, and sign-out revokes the session. Set `COOKIE_SECURE=true` when serving over HTTPS. Existing sessions from earlier versions require a fresh sign-in. Every organization-scoped API query derives the tenant from the active account. Customer claim access is further scoped to ownership, and only assigned staff can act on a stage.

| Area | Location | Responsibility |
| --- | --- | --- |
| Configuration engines | `shared/engines.ts` | JSON Schema generation and rendering metadata, field dependencies, shared validation, structured rules, and workflow route selection |
| API | `server/app.ts` | Authentication, tenant directories, product publication, uploads, notifications, claim search, and reporting |
| Claims | `server/claims.ts` | Drafts, eligibility checks, assignments, permitted transitions, decisions, escalation and audit events |
| Client | `src/` | Role-specific navigation, builders, dynamic claim forms, dashboard and approval queue |

Publishing creates an immutable release that binds the form schema, approval stages, product rules and coverage. A MongoDB transaction inserts that release and advances the product pointer. Draft claims check the current release. When a new release appears, customers review it before saving and submitting. Submitted claims always resolve their pinned release. A claim revision protects concurrent writes. Each action records audit data and any notification with the same claim update.

## Tests

With Node.js 22 or newer:

```sh
npm ci
npm test
npm run build
```

The integration tests use a disposable MongoDB replica set. The first run may download a MongoDB binary. Set `MONGOMS_SYSTEM_BINARY` to the path to a compatible local `mongod` or set `TEST_MONGODB_URI` to a local replica set to reuse it. Tests create and drop a uniquely named test database. Test coverage includes tenant isolation, role and assignment checks, evidence access, server-side validation, conditional and calculated fields, information requests, duplicate decisions, and both v1 and v2 approval paths.

## Decisions

- **Modular monolith.** Four reusable TypeScript engines share stable definitions and run without external APIs. The app uses React Hook Form where it fits, dnd-kit for keyboard-accessible field ordering, Recharts for the dashboard, plain CSS for the interface, and Vitest and Supertest for tests.
- **Safe configuration.** The rule evaluator accepts structured comparisons and arithmetic. The publisher checks references, dependencies, and workflow graph integrity. The Organization Admin can escalate an overdue stage manually when the workflow defines an escalation role.
- **Evidence and notifications.** For a local demo, evidence is stored privately on the claim, with six files capped at 2 MB each. This lets evidence metadata, verification and audit changes share the claim revision. Files are served as authorized downloads. Notifications are an in-app feed derived from the corresponding claim events.
- **Bonus scope.** The workflow editor uses a stage list with configurable routes. Graph editing, automatic escalation, parallel stages, webhooks, reusable templates, claim PDF exports, and deployment automation remain outside this implementation.

## Demo walkthrough

1. Sign in as the Harbor admin. Open Vehicle Insurance and review the form, conditional evidence rule, and workflow. In version 1, a claim above INR 1,00,000 requires an extra approval.
2. Sign in as the Harbor customer. Create a Vehicle claim for INR 1,20,000, fill the published form, upload a test file under **Repair estimate**, and submit.
3. Publish version 2 as the admin. Rename a form field and change the Standard review conditional threshold to INR 2,00,000.
4. As the officer, verify and forward the first claim. As the reviewer, forward it to high-value approval. As the Organization Admin, approve it. The first claim still shows version 1.
5. Submit another INR 1,20,000 Vehicle claim. Verify and forward it. Version 2 allows the standard reviewer to finish approval. Check customer notifications and the dashboard.

