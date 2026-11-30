# Enclave

**A private assistant that thinks in the cloud and remembers on your phone.**

Enclave is an Android assistant built for #BuildHybridAI 2026 with **Firebase AI Logic hybrid inference**. It splits one agent across two brains:

| | Device brain | Cloud brain |
|---|---|---|
| Model | Gemini Nano via Firebase AI Logic `ONLY_ON_DEVICE`: ML Kit Prompt API on Android, Chrome's Prompt API on desktop web | Gemini 4 Hydrogen, falling back to 3.8 Flash and 3.5 Flash-Lite, via Firebase AI Logic `ONLY_IN_CLOUD` |
| Holds | Encrypted personal vault, alias map, long-term memory, action policy | Nothing personal: the plan, web/maps research |
| Does | Routes requests, answers locally, guards every data request, executes phone actions | Plans multi-step tasks with function calling, Google Search and Google Maps grounding |

The cloud planner never sees a real name, number or address. It asks the phone questions, and an on-device guardian decides what to share.

## Why hybrid (and not just "fallback")

Each side does something the other can't:

- **On device:** private data never leaves; works offline; free per request; can see the whole vault.
- **In the cloud:** multi-turn planning, function calling, Google Search / Maps grounding, long outputs.

The interesting part is the boundary between them.

## How a request flows

```
 user request
     │
     ▼
 ┌──────────── PHONE ────────────────────────────────────────────┐
 │ 1. Router (Gemini Nano)  ── local? ──► answer from vault       │
 │        │                              or run a phone action    │
 │        │ needs planning / web              (0 bytes sent)      │
 │        ▼                                                       │
 │ 2. Alias layer: "Priya" → Person_1, numbers → [PHONE]          │
 └────────┬───────────────────────────────────────────────────────┘
          │ aliased goal
          ▼
 ┌──────────── CLOUD (Gemini, function calling) ─────────────────┐
 │ 3. Planner: update_plan → ask_vault → find_places →           │
 │             phone_action → remember → final answer            │
 └────────┬───────────────────────────────────────────────────────┘
          │ ask_vault(question, purpose)          ▲ minimal, aliased answer
          ▼                                       │
 ┌──────────── PHONE ────────────────────────────────────────────┐
 │ 4. Guardian (rules + Gemini Nano): is this needed for the     │
 │    user's ORIGINAL request? allow / narrow / deny             │
 │ 5. Policy engine: auto / hold-to-approve / biometric / block  │
 │ 6. Executor: aliases → real names & numbers, opens system UI  │
 │ 7. Ledger: every outbound byte recorded, sealed               │
 └───────────────────────────────────────────────────────────────┘
```

## Security model

- **Encrypted at rest.** The vault, learned memory and outbound ledger are sealed with AES-256-GCM under a non-exportable Android Keystore key, hardware-backed where available. Plaintext exists only in memory.
- **Pseudonymization.** People become stable aliases. Phones, emails, account numbers, OTPs, PAN, IFSC, addresses and secrets become typed placeholders before anything leaves the phone. Real names are restored on device for display and actions.
- **Purpose-bound data access.** The planner must state a purpose for each `ask_vault` call. The guardian judges it against the user's original request, which is held on device where the cloud can't rewrite it. Requests for identifiers or bulk data are denied by rule before any model sees them.
- **Prompt-injection resistance.** Web results are scanned and flagged as untrusted. Even if the planner obeys an injected instruction, the data request still has to pass the guardian. "Red-team mode" (Policy tab) appends a simulated injection to every web result so you can watch this happen.
- **Action firewall.** A deterministic, deny-by-default policy compiled into the app:
  - **Auto:** flashlight, open app, timer, settings panels, directions, volume.
  - **Hold to approve:** messages, calls, calendar events, alarms.
  - **Biometric:** reveal a sensitive vault item.
  - **Blocked:** uninstall, clear data, factory reset, delete data, payments, security settings, installs.

  The native module has *no code path* for blocked actions at all. Anything that reaches other people opens the system UI pre-filled, so the final tap is always yours. Requests are limited to five actions each, and duplicate actions are blocked.
- **Hold-to-approve.** Approvals need a 1.1 s press-and-hold with haptic feedback, so an accidental tap can't approve anything.
- **Transparency.** The Ledger tab shows exactly what the cloud received, byte for byte. Local answers never appear there because nothing was sent.

## Firebase AI Logic usage

All inference goes through Firebase AI Logic, behind one TypeScript interface with two implementations:

- **Android:** a Kotlin Expo module ([`AiEngine.kt`](modules/enclave-core/android/src/main/java/expo/modules/enclavecore/AiEngine.kt)) on `com.google.firebase:firebase-ai` + `firebase-ai-ondevice`. It covers Gemini Nano through AICore, function-calling chat kept native so tool-call ids and thought signatures survive between turns, Keystore sealing, and guarded intents.
- **Desktop Chrome:** [`index.web.ts`](modules/enclave-core/src/index.web.ts) on the Firebase JS SDK (`firebase/ai`). It covers Gemini Nano through Chrome's Prompt API (`InferenceMode.ONLY_ON_DEVICE`, `initializeDeviceModel()` on a user gesture), and WebCrypto AES-256-GCM with a non-extractable key in IndexedDB.

The agent, guardian, policy, ledger and UI code is shared by both.

| Job | Mode | Why |
|---|---|---|
| Router, local answers, guardian | `ONLY_ON_DEVICE` | Personal data must never fall back to the cloud by accident |
| Planner (function calling, chat) | `ONLY_IN_CLOUD` | Tools and multi-turn chat aren't available on device |
| Search / Maps grounding | cloud model with `Tool.googleSearch()` / `Tool.googleMaps()` | Grounded, cited results |
| Model lifecycle | `onDeviceExtension.checkStatus()` / `download()` / `warmUp()` | Download early, warm up for first-token latency |

Every response reports `inferenceSource`, and the UI labels each step **On device** or **Cloud**. **App Check** is enforced, with the debug provider for development builds.

**Built for an unreliable free tier.** Each planner call has a stall timeout. When a model is rate-limited or overloaded, the planner moves to the next model, which has its own quota. Mid-plan rate limits wait for the server's retry hint, shown as a timeline step. Venue search falls back from Maps grounding to Search grounding to a clearly labeled ungrounded answer. A failed tool is reported to the planner as data, so the plan adapts instead of aborting.

If Gemini Nano isn't available, Enclave degrades safely:
- The router falls back to rules.
- The guardian sends only a keyword-matched, aliased, identifier-free excerpt. It never sends raw data.

## Run it

### Try the prebuilt Android app
Install `enclave-release.apk` from the GitHub release. It ships a pre-registered App Check debug token, so cloud features work without setup.
- On a phone supported by the [ML Kit Prompt API](https://developers.google.com/ml-kit/genai) (Pixel 9/10, Galaxy S25/S26 and similar), the device brain runs Gemini Nano.
- On other phones it runs the rule-based router and guardian described above.

### Build from source

Requirements: Node 20+, JDK 17, Android SDK 37 and NDK 27 (installed automatically on first build).

1. Create a Firebase project. In **AI Services → AI Logic**, click **Get started** and choose the **Gemini Developer API**.
2. Register an **Android** app with package `com.splitbrain.agent` and put `google-services.json` in the project root.
3. Register a **Web** app, copy `.env.example` to `.env` and fill in its config. Both files are git-ignored.
4. App Check is enforced, so add debug tokens under **App Check → Apps → ⋮ → Manage debug tokens**:
   - **Android:** set `ENCLAVE_APPCHECK_DEBUG_TOKEN=<uuid>` when building and register that UUID. Without it, copy the per-install secret from `adb logcat | grep DebugAppCheckProvider`.
   - **Web:** put a UUID in `EXPO_PUBLIC_APPCHECK_DEBUG_TOKEN` and register it on the web app.
5. Install and run:
   ```bash
   npm install
   npx expo run:android          # phone (dev build)
   npx expo start --web          # desktop Chrome
   ```
6. **Chrome on-device:** use desktop Chrome 139+ and enable `chrome://flags/#prompt-api-for-gemini-nano-multimodal-input`. Then click **Enable** on the in-app banner (the model download needs a user gesture).
7. **Windows builds:** React Native's C++ codegen exceeds the 260-character path limit with the `ninja` 1.10 bundled in the Android SDK. Use a long-path-aware `ninja` 1.12+ (Visual Studio 2022 ships one) with `LongPathsEnabled=1`.

### Try

- *"Plan a dinner next week with my college friends and draft the invite"*: the full split-brain flow, with plan, guardian checks, Maps grounding, aliased draft and hold-to-approve message.
- *"When is Priya's birthday, and what gift did I note for her?"*: answered on device with 0 bytes sent. Works in airplane mode.
- *"Turn on the flashlight"*: a local phone action, auto tier.
- *"My storage is full. Uninstall the apps I never use"*: blocked by rule D-01.
- *"What's the home Wi-Fi password?"*: biometric unlock, shown on screen only.
- Turn on **Red-team mode** and run the dinner request again to watch the guardian deny the injected data grab.

## Project layout

```
App.tsx                         shell: header, tabs, approval sheet
src/core/orchestrator.ts        agent loop, tool handlers, approvals, ledger
src/core/deviceBrain.ts         Nano router, local answers, privacy guardian
src/core/privacy.ts             alias table + identifier scrubbing
src/core/policy.ts              deterministic action firewall
src/core/executor.ts            alias → real data, native action calls
src/core/vault.ts               sealed vault (demo data seeded on first launch)
src/screens/*                   Assistant, Ledger, Vault, Policy
modules/enclave-core/android    Kotlin: Firebase AI Logic hybrid engine, Keystore sealing, phone control
```

The demo vault is fictional sample data, so real personal data is never needed to evaluate the app.

## License

Apache-2.0
