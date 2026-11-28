# Covenant-Cyber Windows Standalone Desktop Build (`desktop/`)

## 1. Instant Windows GUI Desktop Launcher (In-App Download)
Clicking **Download .exe (Win)** in the Covenant-Cyber web interface downloads `covenant_cyber_x64.exe`:
- Built as a native 64-bit Windows GUI PE32+ executable (`IMAGE_SUBSYSTEM_WINDOWS_GUI`, zero console window).
- Opens the entire Covenant-Cyber workstation in a dedicated frameless Microsoft Edge App Mode window (`msedge.exe --app=<URL> --window-size=1440,900`), with automatic fallback to your default browser.
- Connects to the hosted workstation URL (requires network access to the server).

## 2. Offline Self-Contained Portable / Installer `.exe` (Built on Windows)
To bundle the complete Next.js server, Node.js runtime, and Chromium into an offline standalone Windows `.exe` (`Covenant-Cyber-1.0.0-x64-portable.exe` and NSIS installer):

```powershell
# 1. From repository root: install deps and build Next.js standalone server
npm install
npm run build

# 2. Package the full standalone app into a Windows .exe via Electron
cd desktop
npm install
npm run dist:win
```

Outputs are created in `desktop\dist\`:
- `Covenant-Cyber-1.0.0-x64-portable.exe` (single portable executable)
- `Covenant-Cyber-1.0.0-x64-nsis.exe` (Windows installer)
