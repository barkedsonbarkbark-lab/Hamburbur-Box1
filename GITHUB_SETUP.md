# Publish HamburburBox as a new GitHub repository

This project is ready to publish as `barkedsonbarkbark-lab/Hamburbur-Box`. The connected GitHub integration for this chat can update existing repositories but does not expose the create-repository API. Create it from an Ubuntu terminal with the GitHub CLI after installing `git` and `gh` and signing in once with `gh auth login`.

From the extracted `Hamburbur-Box` directory, run this single command:

```bash
git init && git add . && git commit -m "Initial HamburburBox platform" && git branch -M main && gh repo create barkedsonbarkbark-lab/Hamburbur-Box --private --source=. --remote=origin --push
```

The new repository's GitHub Actions workflow runs on pushes to `main` and on `v*` tags. It checks out the public `barkedsonbarkbark-lab/Hamburbur.AC-main` source, builds `libHamburburAC.so` for Android ARM64, builds the HamburburBox WebView launcher APK, and uploads both as a workflow artifact. Pushing a version tag also publishes a GitHub Release with both files.

The `.so` is currently the upstream Hamburbur.AC library built from its main branch; the HamburburBox-specific native Courier adapter is a separate future integration and is not included yet.

## Ubuntu first-time install and start — one line

```bash
sudo apt-get update && sudo apt-get install -y python3 python3-venv python3-tk python3-pip git gh openssl && chmod +x START_HAMBURBURBOX.sh && ./START_HAMBURBURBOX.sh
```

This opens the desktop launcher. On a headless server, use Docker Compose instead of Tkinter.

## Ubuntu one-line GitHub publish

After `gh auth login` has completed and the project folder is extracted:

```bash
git init && git add . && git commit -m "Initial HamburburBox platform" && git branch -M main && gh repo create barkedsonbarkbark-lab/Hamburbur-Box --private --source=. --remote=origin --push
```

## GitHub Actions builds

- Push to `main`: build and upload the APK and `.so` as a 30-day artifact.
- Push a tag such as `v0.1.0`: build and publish a GitHub Release containing both files.
- Manual run: GitHub → Actions → Build HamburburBox APK and Hamburbur.AC native library → Run workflow.

The Android launcher is a WebView client. Set the server URL in the app to your HamburburBox URL. It does not start a remote server from the headset.

No signing key, bot token, `.env`, user database or log file should be committed.
