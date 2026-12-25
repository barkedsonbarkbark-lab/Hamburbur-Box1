# HamburburBox Android launcher

This is a small Android WebView client for the HamburburBox web service. It remembers the server URL you enter and opens the full Forge / Workshop / Courier / Helper application. The app starts at the configured public HamburburBox Funnel URL (`https://hamburburbox.taile72e9a.ts.net`). You can still change it to a reachable LAN URL or another HTTPS deployment.

The app does not run the Python web server itself. Start the server on your Ubuntu/Windows machine first, then connect the headset app to that machine's IP and port.

GitHub Actions builds a debug-signed APK as `HamburburBox.apk`. Install it on a Quest or Android device with `adb install -r HamburburBox.apk`.
