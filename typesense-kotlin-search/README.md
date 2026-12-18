# Kotlin (Android) Search Bar with Typesense

A native Android search bar application built with Kotlin and Typesense, featuring instant search capabilities.

## Tech Stack

- Kotlin
- Android (View system with ViewBinding)
- Typesense
- typesense-java client
- Kotlin Coroutines
- Coil (image loading)

## Prerequisites

- Android Studio Iguana (2023.2.1) or newer, with Android SDK Platform 34.
- JDK 17 or newer. Android Studio's bundled JDK works.
- An Android emulator or device running Android 8.0 (API 26) or later.
- Docker (for running Typesense locally). Alternatively, you can use a Typesense Cloud cluster.
- Basic knowledge of Kotlin and Android development.

## Quick Start

### 1. Clone the repository

```bash
git clone https://github.com/typesense/code-samples.git
cd typesense-kotlin-search
```

### 2. Start Typesense

```bash
docker run -d -p 8108:8108 \
  -v /tmp/typesense-data:/data typesense/typesense:27.1 \
  --data-dir /data --api-key=xyz --enable-cors
```

### 3. Create the collection and import data

The app searches a `books` collection. Create it:

```bash
curl "http://localhost:8108/collections" \
  -X POST \
  -H "Content-Type: application/json" \
  -H "X-TYPESENSE-API-KEY: xyz" \
  -d '{
    "name": "books",
    "fields": [
      {"name": "title", "type": "string"},
      {"name": "authors", "type": "string[]"},
      {"name": "publication_year", "type": "int32"},
      {"name": "average_rating", "type": "float"},
      {"name": "ratings_count", "type": "int32"},
      {"name": "image_url", "type": "string", "optional": true}
    ]
  }'
```

Then download the sample books dataset and import it:

```bash
curl -O https://dl.typesense.org/datasets/books.jsonl.gz
gunzip books.jsonl.gz

curl "http://localhost:8108/collections/books/documents/import?action=create" \
  -X POST \
  -H "X-TYPESENSE-API-KEY: xyz" \
  --data-binary @books.jsonl
```

### 4. Configure the Typesense connection

The connection is configured in `setupViewModel()` in `app/src/main/java/org/typesense/samplekotlin/presentation/MainActivity.kt`:

```kotlin
val nodes = listOf(Node("http", "10.0.2.2", "8108"))
val configuration = Configuration(nodes, Duration.ofSeconds(2), "xyz")
```

**Note**:

- On the Android emulator, `10.0.2.2` maps to `localhost` on your machine, so the defaults work with the Docker container from step 2.
- On a physical device, replace `10.0.2.2` with your machine's local IP address (e.g., `192.168.1.100`), or use a Typesense Cloud cluster.

### 5. Project Structure

```text
├── app
│   ├── build.gradle.kts
│   └── src/main
│       ├── AndroidManifest.xml
│       ├── java/org/typesense/samplekotlin
│       │   ├── data/repository
│       │   │   └── TypesenseBookRepository.kt   # Typesense search query
│       │   ├── domain
│       │   │   ├── model/Book.kt
│       │   │   ├── repository/BookRepository.kt
│       │   │   └── usecase/SearchBooksUseCase.kt
│       │   └── presentation
│       │       ├── BookAdapter.kt
│       │       ├── BookViewModel.kt
│       │       └── MainActivity.kt              # Typesense client configuration
│       └── res/layout
│           ├── activity_main.xml
│           └── item_book.xml
├── gradle/libs.versions.toml                    # Dependency versions
├── build.gradle.kts
└── settings.gradle.kts
```

### 6. Build and run

Open the project in Android Studio, let Gradle sync, then run the `app` configuration on an emulator or device.

To build from the command line instead:

```bash
./gradlew assembleDebug
```

With an emulator running or a device connected, `./gradlew installDebug` installs the app.

The app shows all books on launch and searches by title and author as you type, with results sorted by average rating.

### 7. Deployment

The sample connects over plain HTTP for local development, so `AndroidManifest.xml` enables `usesCleartextTraffic`. For production, connect to your Typesense Cloud cluster over HTTPS on port 443, remove `usesCleartextTraffic`, and use a search-only API key. Never ship an admin API key in an app.
