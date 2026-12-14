# Changelog — SUPRIYA AI

All notable changes, file edits, and versioned APK builds are tracked in this file.

## [1.0.1] - 2026-12-14
### Changed
- Renamed assistant identity and web HUD from Yesmin to **SUPRIYA AI** (female Gemini Live voice, JARVIS-style assistant).
- `/index.html`: Updated page title and OpenGraph metadata to SUPRIYA AI.
- `/server.ts`: Added automatic screen-read-first system directive, `/api/export-project` archive download route, and Gemini Live tools (`read_screen`, `tap_screen`, `swipe_screen`, `scroll_screen`, `play_youtube_music`, `skip_youtube_ad`, `read_notifications`, `make_phone_call`, `send_whatsapp_message`).
- `/src/App.tsx`: Added **Echo Shield** (prevents Supriya from hearing her own voice while speaking), Device HUD sync, and live tool execution handlers.
- `/src/components/PreferencesPanel.tsx`: Added Settings controls for Gemini Live female voice, Echo Shield, Auto Read Screen First, Auto-Skip YouTube Ads, and one-tap **Download Project (.tar.gz)** button.
- `/src/components/JarvisOrbCanvas.tsx`, `/src/components/TranscriptFeed.tsx`, `/src/components/MemoriesPanel.tsx`: Rebranded UI and prompts for SUPRIYA AI.

### Added
- `/src/types/supriya.ts`: TypeScript definitions for Supriya preferences, Echo Shield, and device automation state (removed `/src/types/yesmin.ts`).
- `/src/components/DeviceControlPanel.tsx`: Interactive Device & Accessibility HUD for screen state, YouTube Skip Ad, Notification Listener, Phone Dialer, and WhatsApp status.
- `/android/`: Native Android Kotlin project with `SupriyaAccessibilityService.kt`, `SupriyaNotificationService.kt`, `SupriyaLiveClient.kt` (supports standalone direct `v1beta` Gemini Live WebSocket + Echo Shield), `DeviceCommandRouter.kt`, `MainActivity.kt`, and `proguard-rules.pro`.
- `/termux-setup.sh` & `/termux-build.sh`: Single-command Termux environment setup and versioned APK build pipeline (`releases/SupriyaAI-v<version>.apk`).
- `/VERSION` & `/CHANGE.md`: Automated version tracking and changelog entries.

## [1.0.0] - 2026-12-14
### Added
- Initial release of Gemini Live Voice web console with Express + WebSocket bridge and JARVIS acoustic visualizer.
