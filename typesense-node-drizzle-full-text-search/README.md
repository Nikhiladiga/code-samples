# Typesense Node.js Drizzle ORM Full-Text Search App

A production-ready RESTful search API built with Node.js, Express, Drizzle ORM, PostgreSQL, and Typesense.

This application maintains PostgreSQL as the primary source of truth while keeping Typesense synchronously and asynchronously updated to handle fast, typo-tolerant full-text searches.

## Features
- **Drizzle ORM Integration**: High performance, strongly-typed PostgreSQL queries.
- **Batched Incremental Sync**: Handles millions of rows without memory bloat using cursor-based pagination.
- **Soft Delete Support**: Properly handles `deleted_at` fields and purges ghosts from Typesense.
- **Cron Jobs**: Background worker keeps the database and Typesense index synchronized automatically.

## Prerequisites
- Node.js v24 LTS (recommended). Supported Node.js range: `>=20.0.0`
- Docker

## Setup & Running

1. **Start Typesense and PostgreSQL:**
```bash
docker run -d -p 8108:8108 \
  -v "$(pwd)"/typesense-data:/data \
  typesense/typesense:30.2 \
  --data-dir /data \
  --api-key=xyz \
  --enable-cors

docker run -d \
  --name local_postgres \
  -e POSTGRES_USER=admin \
  -e POSTGRES_PASSWORD=admin123 \
  -e POSTGRES_DB=testdb \
  -p 5432:5432 \
  postgres:16
```

2. **Install dependencies:**
```bash
npm ci
```

`npm ci` installs the exact versions from `package-lock.json`. Use `npm install` only when adding or updating dependencies.

3. **Set up environment variables:**
Create a `.env` file in the project root by copying `.env.example`. The default values match the containers from step 1:
```bash
cp .env.example .env
```
The app requires `DATABASE_URL`, `TYPESENSE_HOST`, `TYPESENSE_PORT`, `TYPESENSE_PROTOCOL`, `TYPESENSE_API_KEY`, and `TYPESENSE_COLLECTION`. `PORT` is optional and defaults to `3000`.

4. **Generate and Run Migrations:**
Generate Drizzle migrations from `src/db/schema.ts` and push them to the database.
```bash
npx drizzle-kit generate
npx drizzle-kit push
```

5. **Start the application:**
```bash
npm run dev
```

The app will connect to PostgreSQL, initialize Typesense schemas, run a paginated full sync on startup to pick up changes made while the app was offline, start the cron worker, and bind to `http://localhost:3002`.

## Recovering from an import failure

The sync scans books in ID order. If Typesense rejects a book, the worker still processes later pages and soft deletes. It keeps the previous sync time and retries on the next run. A failed startup import leaves the API available. Once PostgreSQL saves a write, the API logs any indexing error and returns the database result. A successful delete returns HTTP 204 even if Typesense is offline.

## Running the sync tests

After installing dependencies, run `npm test` from this directory. It compiles the app and runs the tests with PostgreSQL and Typesense calls stubbed out. You don't need either service running.
