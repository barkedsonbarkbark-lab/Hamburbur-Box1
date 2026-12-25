# HamburburBox repository and builds

The project lives at:

https://github.com/barkedsonbarkbark-lab/Hamburbur-Box1

The repository is already created. No GitHub repository creation step is needed.

## Build outputs

The GitHub Actions workflow at `.github/workflows/build.yml` checks out this repository and the public upstream Hamburbur.AC source, tests the web backend, builds the ARM64 native library, builds the Android launcher APK, verifies both outputs and uploads them together.

- Every push to `main`: runs checks and produces a 30-day workflow artifact containing `HamburburBox.apk` and `libHamburburAC.so`.
- A pushed tag such as `v0.1.0`: publishes a GitHub Release containing both files.
- Manual run: GitHub → Actions → **Build HamburburBox APK and Hamburbur.AC native library** → Run workflow.

The native library is currently the upstream Hamburbur.AC code. It does not yet include a HamburburBox-specific Courier bridge. The Android APK is a WebView client that connects to the configured HamburburBox server URL.

## Ubuntu Desktop install and start

From a clone of the repository:

```bash
git clone https://github.com/barkedsonbarkbark-lab/Hamburbur-Box1.git && cd Hamburbur-Box1 && sudo apt-get update && sudo apt-get install -y python3 python3-venv python3-tk python3-pip openssl && chmod +x START_HAMBURBURBOX.sh && ./START_HAMBURBURBOX.sh
```

## Docker server

Copy `.env.example` to `.env`, review the security settings, then run `docker compose up -d --build`. Use HTTPS and a strong `SECRET_KEY` before exposing the service publicly.
