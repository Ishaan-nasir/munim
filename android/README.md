# Munim Android (Kotlin + Jetpack Compose + Material 3)

Native Android client for **Munim** — AI Accounts & GST Audit Shield — connecting directly to the live Cloud Run backend (`https://munim-cwwm3j2fea-el.a.run.app`).

## Requirements

- **Android Studio**: Ladybug (2024.2.1) or newer (Meerkat / Narwhal recommended)
- **JDK**: 17 or higher (bundled JetBrains Runtime 17/21 in Android Studio works out of the box)
- **Android SDK**: `compileSdk = 35`, `targetSdk = 35`, `minSdk = 26`

## Project Structure

- `app/build.gradle.kts` — Kotlin 2.0.21 + Compose Compiler plugin, Compose BOM (`2024.10.01`), Material 3, Material Icons Extended, OkHttp `4.12.0`, Kotlinx Coroutines `1.9.0`, and `BuildConfig.MUNIM_BASE_URL`.
- `app/src/main/java/com/munim/app/data/`
  - `MunimModels.kt` — Data models for workspace summary, supplier memory, invoice verdicts, 3-layer GSTIN & deterministic checks, duplicate proof diffs, advisor Q&A, and voice turns.
  - `MunimApiClient.kt` — OkHttp + `org.json` + `Dispatchers.IO` client sending `X-Munim-Client: web-v1` on all `POST` requests.
  - `MunimAudioHelper.kt` — Push-to-talk `MediaRecorder` (`audio/mp4`) and `MediaPlayer` Base64 WAV/audio playback.
- `app/src/main/java/com/munim/app/ui/`
  - `theme/Theme.kt` — Archival Warm Beige (`#F5EFE6`, `#FBF8F3`, `#EAE0CE`), Deep Forest Green (`#14532D`, `#15803D`, `#DCFCE7`), Vermilion (`#C2352B`), Amber (`#B45309`).
  - `components/PulsatingVoiceOrb.kt` — Animated concentric Forest Green pulsing rings + live waveform bars.
  - `screens/HomeScreen.kt` — Protected `₹` / Eligible ITC / Blocked ITC hero banner, 1-tap Camera scan (`TakePicture`), Gallery/PDF picker (`GetContent`), Demo samples (`60s Trap`, `Clean 18%`, `Inflated`), and Needs Action list.
  - `screens/VerdictScreen.kt` — `HOLD`/`SAFE` verdict stamp, `₹ at Risk` & `Blocked ITC` strip, Duplicate Proof diff card, 6+ deterministic check rows + 3-layer GSTIN check, Hinglish/English toggle, and sticky Approve / Reject actions.
  - `screens/AdvisorScreen.kt` — Persistent multi-bill Q&A, deterministic figures strip, quick Hindi/English chips, and clickable citation chips opening `VerdictScreen`.
  - `screens/LedgerSuppliersScreen.kt` — Filterable bill ledger and supplier memory cards.
  - `screens/VoiceSheet.kt` — ModalBottomSheet with `PulsatingVoiceOrb`, push-to-talk mic, Hinglish quick-ask chips, and tool provenance pill.
- `app/src/main/java/com/munim/app/MainActivity.kt` — Bottom navigation bar (`Home`, `Advisor`, center pulsing `Mic` FAB, `Ledger`, `Vendors`) and runtime permission launchers (`CAMERA`, `RECORD_AUDIO`).

## Opening & Running in Android Studio

1. Open **Android Studio** and select **File -> Open...**
2. Choose the `android/` directory (`/Users/kamalnasir/Downloads/Gemini Sprint/android`).
3. Ensure Gradle JDK is **17+** (**Settings -> Build, Execution, Deployment -> Build Tools -> Gradle -> Gradle JDK**).
4. Let **Gradle Sync** finish (downloads AGP 8.7.3, Kotlin 2.0.21, Compose BOM, and OkHttp 4.12.0).
5. Select an **Android Emulator (API 26+)** or a **physical Android device** with USB Debugging enabled:
   - **Physical Phone**: Grant Camera and Microphone permissions when prompted so 1-tap bill scanning and push-to-talk voice work natively against the Cloud Run backend.
   - **Emulator**: Use the emulator's virtual camera or Gallery/PDF picker, or tap **60s Trap / Clean 18% / Inflated** on the Home screen to test instantly without needing a camera bill.
6. Click **Run** (`▶`).

## Changing the Backend URL

By default, `app/build.gradle.kts` sets:

```kotlin
buildConfigField(
    "String",
    "MUNIM_BASE_URL",
    "\"https://munim-cwwm3j2fea-el.a.run.app\""
)
```

Update that `buildConfigField` and re-sync Gradle if pointing to a staging or tunnel URL.
