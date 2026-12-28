# Vega Rey — native app

The phone app for Vega Rey, in Paper & Oxblood. Expo SDK 58, React Native 0.88,
expo-router, TanStack Query. No Zustand, no component kit.

## What is built

Six screens, working end to end: sign in, ask Vega, watch the answer arrive.

| # | Screen | Route | State |
|---|---|---|---|
| 1 | Sign in | `app/(auth)/sign-in.tsx` | done |
| 2 | Home | `app/(tabs)/index.tsx` | done |
| 3 | Chats | `app/(tabs)/chat.tsx` | done |
| 4 | Chat thread | `app/chat/[id].tsx` | done — streaming, stop, resume |
| 5 | Requests | `app/(tabs)/requests.tsx` | done |
| 6 | Request detail | `app/request/[id].tsx` | done — conversation, timeline, cost, trace |
| — | Tasks, Task detail, Approval detail, More, Monitoring | | scaffolds: real types, real calls, not designed yet |

The scaffolds compile and fetch the right things. They are not the finished
screens — do not read them as the design.

### api.ts is a port, not a rewrite

`src/lib/api.ts` is `Vega_rey_ui/src/lib/api.ts` with four changes, all marked
at the top of the file. Every type and endpoint is identical, so a screen moved
over from the web keeps calling the same name with the same arguments. When a
shape changes on the web, copy it across rather than reworking it here.

Writing those types by hand instead would have been wrong in a dozen places —
`Me.designation` is an object, `Message` has `senderType` not `role`,
`RequestRow` has `description` and `asker` and `sentAt`. The port is also what
surfaces `me.pages`, the permission map the tab bar and Home now gate on.

### One decision still open

Assistant replies carry markdown, and the chat bubble renders it as plain text.
The web app has `Markdown.tsx` (210 lines, DOM-bound). Options: port it to
`<Text>` runs, or take `react-native-markdown-display`. Nothing else in the
data layer is undecided.

## Running it

```bash
npm install
npm start          # then scan the QR code with Expo Go
```

**It runs in Expo Go.** No development build, no Android SDK, no Xcode. Every
native module it uses ships inside Expo Go — checked against
`node_modules/expo/bundledNativeModules.json`, not assumed:

```bash
node -e "
const bundled = require('./node_modules/expo/bundledNativeModules.json');
const deps = Object.keys(require('./package.json').dependencies);
console.log(deps.filter(d => !(d in bundled)));
"
```

Anything that prints is either pure JavaScript (the fonts, bottom-sheet,
react-query, date-fns) or a problem. Run it before adding a native dependency.

`npm run dev` starts against a development build instead, once there is one.

### Why not MMKV

The first version of this app used `react-native-mmkv`, which is faster.
MMKV v4 is a Nitro module: it needs native code compiled into the app, so in
Expo Go it throws on launch —

```
Failed to get NitroModules: The native "NitroModules" Turbo/Native-Module
could not be found.
```

— and because it is imported from `storage.ts` -> `query.ts` -> `auth.tsx` ->
`app/_layout.tsx`, nothing downstream evaluates. The symptom is a wall of
"Route is missing the required default export" warnings, which is misleading:
the routes are fine, the import threw before they ran.

`expo-sqlite/kv-store` ships inside Expo Go and has the same synchronous shape
(`getItemSync` / `setItemSync` / `removeItemSync`). Nothing here is
performance-critical — three settings values and one cache blob — so the swap
costs nothing. To go back to MMKV, change `src/lib/storage.ts` and build a dev
client; no other file touches the store directly.

### Pointing it at the backend

The web app never needed a base URL — `next.config.ts` rewrote `/api/*` to the
backend, so every call was relative. A phone has no dev server in front of it,
so the host is explicit. In order of precedence:

1. `EXPO_PUBLIC_API_URL` in `.env` (copy `.env.example`)
2. `extra.apiBaseUrl` in `app.json`
3. the machine serving the bundle, on port 5100 — so a device on the same Wi-Fi
   finds your laptop without configuration

## Auth: nothing is needed from the backend

An earlier draft of this file claimed `POST /auth/login` returned only `{ me }`
and that the backend had to be changed. That was wrong. It already does both
halves of bearer auth:

- `Vega_rey/src/modules/auth/auth.routes.ts` — `res.json(ok({ token, me }))`,
  the token in the body *and* the cookie set. The web client just ignores the
  token and lets the cookie work.
- `Vega_rey/src/modules/auth/token.service.ts` — `tokenFrom()` reads
  `Authorization: Bearer …` **first**, falling back to the cookie, and
  `auth.middleware.ts` calls it on every protected route.

So the native app is a first-class caller as things stand: it keeps the token
in the keychain and sends it as a bearer header. No cookie jar, no backend
change, no caveat.

## Shape of the data layer

```
PersistQueryClientProvider     all server state, persisted to expo-sqlite
  └ AuthProvider               token + who you are, Context + keychain
      └ ThemeProvider          Paper & Oxblood tokens
          └ Stack              expo-router
```

Three pieces are easy to get wrong and are worth reading before changing:

- **`src/lib/query.ts`** — a browser gives react-query `window.focus` and
  `navigator.onLine` for free. React Native gives neither, so `onlineManager`
  is wired to NetInfo and `focusManager` to AppState by hand. Without those two
  blocks the app never refetches on return and fails instead of queueing.
- **`src/lib/session.ts`** — `api.ts` is a plain module with no hooks, but every
  request needs the token. `AuthProvider` writes it here; `call()` reads it.
  This is the direct replacement for what the cookie did on the web.
- **`readStream` in `src/lib/api.ts`** — React Native's built-in `fetch` has no
  streaming body, so the web reader hangs on a reply still arriving. That one
  function uses `expo/fetch`, which has a real `ReadableStream`. **Keep the
  stream out of react-query**: drive it from the chat screen and write the
  finished message in with `setQueryData`.

### Offline

`networkMode: "offlineFirst"` plus a persisted mutation cache means a send made
on the tube is replayed on reconnect. That is only safe because every send
already carries an `idempotencyKey` the backend de-duplicates on — it is not a
property of react-query, and removing the key breaks it silently.

Only list endpoints are persisted (`PERSISTED_PREFIXES`). Approvals and
monitoring deliberately are not: a stale budget figure, or a decision somebody
already made, is worse than an empty screen.

## Layout

```
app/                      routes (expo-router, file = URL)
  _layout.tsx             providers, fonts, splash
  index.tsx               the gate: loading / locked / signed out
  (auth)/sign-in.tsx
  (tabs)/                 Home · Requests · Tasks · More
  approval/[id].tsx       approve, revise, reject
  request/[id].tsx
  task/[id].tsx           progress slider, notes
  monitoring.tsx          leaders only
src/
  lib/     api.ts  query.ts  auth.tsx  session.ts  storage.ts  config.ts
  theme/   tokens.ts (Paper & Oxblood)  index.tsx
  components/  ui.tsx (Screen, Row, Pill, Button, Field, states)  Icon.tsx
```

## Decisions, so they are not relitigated

- **No component kit.** The look is hairline rules, flat surfaces and radii of
  2–3. React Native Paper and NativeBase are Material-shaped and fight that;
  the primitives in `ui.tsx` are about 200 lines and do not.
- **No Zustand.** Three values are genuinely global — token, workspace, theme —
  all slow-changing and persisted. The running work timer looks like client
  state and is not: `timerStart` returns `startedAt`, so react-query owns it and
  the ticking is derived display. Add a store when a cross-screen draft or a
  global timer widget appears; it is a twenty-minute change.
- **No chart library.** The monitoring bars are plain `View`s with a width.
- **No icon font.** Twelve paths in `Icon.tsx` instead of 500 kB of glyphs.
- **The chat stream is not in react-query.** `useChat` derives the thread from
  the query plus what this session added, and the stream drives local state.
  Pushing hundreds of deltas through `setQueryData` would invalidate, re-render
  and re-persist the cache every few milliseconds.
- **Dark mode is not done.** Oxblood on a dark ground reads as rust, so it needs
  its own palette rather than an inverted one. `ThemeProvider` exists so that
  lands in one file.

## Checks

```bash
npm run typecheck     # tsc --noEmit
npm run lint          # eslint
npm run doctor        # expo-doctor, 20 checks
```

All three pass as committed, and `npx expo export --platform ios` bundles clean.

## Two things about where this folder lives

- **The folder name has spaces.** `create-expo-app` refuses them outright, and
  Gradle has a long history of failing on them. EAS cloud builds are unaffected
  (they build at a clean path), but `npx expo run:android` locally may not be.
  Renaming to `native-vega-rey` costs nothing now and avoids the question.
- **It is inside OneDrive.** `node_modules` is tens of thousands of files;
  OneDrive will sync them and intermittently turn files into cloud-only
  placeholders, which has already broken tooling in this project. Right-click
  the folder → *Always keep on this device*, or move the project outside
  OneDrive.
