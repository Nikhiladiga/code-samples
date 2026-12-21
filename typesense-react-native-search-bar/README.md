# React Native Search Bar with Typesense

A modern search bar application built with React Native (Expo) and Typesense, featuring instant search capabilities for mobile devices.

## Tech Stack

- React Native (Expo)
- Typesense
- react-instantsearch-core
- typesense-instantsearch-adapter
- TypeScript

## Prerequisites

- Node.js 24 LTS (recommended) and npm 10+. Supported Node.js range: `>=22.0.0`.
- Docker (for running Typesense locally). Alternatively, you can use a Typesense Cloud cluster.
- Expo Go app on your mobile device or an iOS/Android simulator.
- Basic knowledge of React Native.

## Quick Start

### 1. Clone the repository

```bash
git clone https://github.com/typesense/code-samples.git
cd typesense-react-native-search-bar
```

### 2. Install dependencies

```bash
npm ci
```

`npm ci` installs the exact versions from `package-lock.json`. Use `npm install` only when adding or updating dependencies.

### 3. Set up environment variables

Create a `.env` file in the project root with the following content:

```env
EXPO_PUBLIC_TYPESENSE_API_KEY=xyz
EXPO_PUBLIC_TYPESENSE_HOST=10.0.2.2
EXPO_PUBLIC_TYPESENSE_PORT=8108
EXPO_PUBLIC_TYPESENSE_PROTOCOL=http
```

**Note**:

- For Android emulator, use `10.0.2.2` as the host (this maps to `localhost` on your machine).
- For iOS simulator, use `localhost` as the host.
- For physical devices, use your machine's local IP address (e.g., `192.168.1.100`) or use Typesense Cloud cluster.
- `.gitignore` already ignores `.env`, so your API key stays out of version control.
- Expo writes `EXPO_PUBLIC_` values into the JavaScript bundle. Whenever you change `.env`, stop the development server and start it again with `npx expo start --clear`.

### 4. Project Structure

```text
├── assets
├── components
│   ├── BookCard.tsx
│   ├── BookList.tsx
│   ├── Heading.tsx
│   └── SearchInput.tsx
├── types
│   └── Book.ts
├── utils
│   └── typesense.ts
├── .env
├── .nvmrc
├── App.tsx
├── app.json
├── index.ts
├── package-lock.json
├── package.json
└── tsconfig.json
```

### 5. Start the development server

```bash
npx expo start
```

This will start the Expo development server. You can then:

- Scan the QR code with Expo Go app (Android) or Camera app (iOS).
- Press `a` to open in Android emulator.
- Press `i` to open in iOS simulator. Set `EXPO_PUBLIC_TYPESENSE_HOST=localhost` in `.env` first, then restart the server with `npx expo start --clear`.

#### Xcode 27

Xcode 27 replaces the Simulator app with Device Hub. The Expo CLI in SDK 54 still looks for the Simulator app, so pressing `i` fails with `CommandError: Can't determine id of Simulator app`. While `npx expo start` is running, install Expo Go in the simulator and open the app yourself instead:

```bash
# Boot an iPhone simulator (skip this if one is already booted;
# see `xcrun simctl list devices` for the names) and show it in Device Hub
xcrun simctl boot "iPhone 17"
open -a DeviceHub

# Install Expo Go for SDK 54 (only needed once)
curl -L -o /tmp/expo-go.tar.gz https://github.com/expo/expo-go-releases/releases/download/Expo-Go-54.0.7/Expo-Go-54.0.7.tar.gz
mkdir -p /tmp/Exponent.app && tar -xzf /tmp/expo-go.tar.gz -C /tmp/Exponent.app
xcrun simctl install booted /tmp/Exponent.app

# Open the app in Expo Go
xcrun simctl launch booted host.exp.Exponent
sleep 5
xcrun simctl openurl booted exp://127.0.0.1:8081
```

### 6. Deployment

For production deployment, we don't recommend storing sensitive information in the environment variables. Instead, use a backend service to handle the API requests with some form of authentication.
