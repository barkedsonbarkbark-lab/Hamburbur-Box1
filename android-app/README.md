# HamburburBox Android launcher

This is a small Android WebView client for the HamburburBox web service. It remembers the server URL you enter and opens the full Forge / Workshop / Courier / Helper application. The app starts with a blank server field so it does not accidentally point at the headset itself. Enter your server's reachable LAN URL (for example `http://192.168.1.20:8765`) or its HTTPS address for public hosting.

The app does not run the Python web server itself. Start the server on your Ubuntu/Windows machine first, then connect the headset app to that machine's IP and port.

GitHub Actions builds a debug-signed APK as `HamburburBox.apk`. Install it on a Quest or Android device with `adb install -r HamburburBox.apk`.
