# Node.js Express Full-Text Search with Typesense

A production-ready RESTful search API built with Node.js, Express, PostgreSQL (Prisma), and Typesense. Features full-text search, CRUD operations, real-time indexing, and background sync workers.

## Tech Stack

- Node.js
- Express
- PostgreSQL with Prisma ORM
- Typesense
- TypeScript
- Docker

## Prerequisites

- Node.js v24 LTS installed (recommended). Supported Node.js range: `^22.12.0 || >=24.0.0`
- Docker (for Typesense and PostgreSQL)
- Basic knowledge of REST APIs and SQL

## Quick Start

### 1. Clone the repository

```bash
git clone https://github.com/typesense/code-samples.git
cd code-samples/typesense-node-prisma-full-text-search
```

### 2. Install dependencies

```bash
npm ci
```

`npm ci` installs the exact versions from `package-lock.json`. Use `npm install` only when adding or updating dependencies.

### 3. Start Typesense and PostgreSQL

Run Typesense and PostgreSQL using Docker:

```bash
# Start Typesense
docker run -d \
  -p 8108:8108 \
  -v typesense-data:/data \
  typesense/typesense:30.2 \
  --data-dir /data \
  --api-key=xyz \
  --enable-cors

# Start PostgreSQL
docker run -d \
  -p 5432:5432 \
  -e POSTGRES_USER=postgres \
  -e POSTGRES_PASSWORD=password \
  -e POSTGRES_DB=typesense_books \
  -v postgres-data:/var/lib/postgresql/data \
  postgres:16
```

### 4. Set up environment variables

Create a `.env` file in the project root by copying `.env.example`:

```bash
cp .env.example .env
```

`DATABASE_URL` is the PostgreSQL connection string used by Prisma Client and the Prisma CLI. The default value matches the PostgreSQL container from step 3:

```env
DATABASE_URL=postgresql://postgres:password@localhost:5432/typesense_books
```

### 5. Project Structure

```text
├── prisma/
│   └── schema.prisma        # Prisma schema and model definitions
├── src/
│   ├── config/
│   │   ├── database.ts      # Prisma Client instantiation
│   │   └── env.ts           # Environment variable validation
│   ├── routes/
│   │   ├── books.ts         # CRUD endpoints for books
│   │   └── search.ts        # Search and sync endpoints
│   ├── search/
│   │   ├── client.ts        # Typesense client initialization
│   │   ├── collections.ts   # Typesense collection schema
│   │   ├── sync.ts          # Sync logic (incremental, full, soft delete)
│   │   └── worker.ts        # Background sync worker
│   └── server.ts            # Main application entry point
├── package.json
├── tsconfig.json
└── .env
```

### 6. Database Migrations

**Development Environment:**
When building out your schema or making changes during development, use the `db push` command. It pushes your schema state directly to the database without generating history:
```bash
npx prisma db push
```

**Production Environment:**
For production, you should use Prisma Migrate to generate and apply consistent database migrations.
Generate a migration (run this in dev when ready):
```bash
npx prisma migrate dev --name init_books
```
Apply migrations safely in production (e.g., during your CI/CD pipeline):
```bash
npx prisma migrate deploy
```

**Generate Prisma Client:**
The server imports the generated Prisma Client, which Prisma 7 does not generate automatically. Run this after pushing the schema or applying migrations, and again whenever `prisma/schema.prisma` changes:
```bash
npx prisma generate
```

### 7. Start the development server

```bash
npm run dev
```

The server will automatically restart when you make changes to any TypeScript file.

Open [http://localhost:3000](http://localhost:3000) in your browser.

### 8. API Endpoints

#### Search

```bash
GET /search?q=<query>
```

Example:

```bash
curl "http://localhost:3000/search?q=harry"
```

#### CRUD Operations

**Create a book:**

```bash
POST /books
Content-Type: application/json

{
  "title": "The Go Programming Language",
  "authors": ["Alan Donovan", "Brian Kernighan"],
  "publication_year": 2015,
  "average_rating": 4.5,
  "image_url": "https://example.com/image.jpg",
  "ratings_count": 1000
}
```

**Get a book:**

```bash
GET /books/:id
```

**Get all books (with pagination):**

```bash
GET /books?page=1&limit=10
```

**Update a book:**

```bash
PUT /books/:id
Content-Type: application/json

{
  "title": "Updated Title",
  "authors": ["Author Name"],
  "publication_year": 2024,
  "average_rating": 4.8,
  "image_url": "https://example.com/updated.jpg",
  "ratings_count": 1500
}
```

**Delete a book (soft delete):**

```bash
DELETE /books/:id
```

#### Sync Operations

**Trigger manual sync:**

```bash
POST /sync
```

**Check sync status:**

```bash
GET /sync/status
```

### 9. How It Works

#### Architecture

```plaintext
User Request
    ↓
Express API (CRUD)
    ↓
PostgreSQL (Source of Truth)
    ↓
Sync → Typesense (Search Index)
    ↑
Background Worker (Every 60s)
```

#### Sync Strategies

The sync scans books in ID order. If Typesense rejects a book, the worker still processes later pages and soft deletes. It keeps the previous sync time and retries on the next run. A failed startup import leaves the API available. Once PostgreSQL saves a write, the API logs any indexing error and returns the database result. A successful delete returns HTTP 204 even if Typesense is offline.

##### 1. Startup Sync

The server runs a paginated full sync on startup because the last successful sync time is stored in memory. This also picks up changes made while the server was offline.

##### 2. Real-time Sync

Create, update and delete handlers await the Typesense operation before responding.

##### 3. Background Periodic Sync

Runs every 60 seconds automatically, doing incremental sync.

##### 4. Manual Sync

Endpoint: `POST /sync`

## Running the sync tests

After installing dependencies, run `npm test` from this directory. It generates the Prisma client, compiles the app and runs the tests with PostgreSQL and Typesense calls stubbed out. You don't need either service running.
