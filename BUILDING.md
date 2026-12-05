# Building Chronocarp

Chronocarp is a native Android wrapper (WebView) around a web app that lives in
`app/src/main/assets/www/`.

## Requirements
- JDK 17+
- Gradle 8.9+
- Android SDK with `platforms;android-35` and `build-tools;35.0.0`

## Build
```bash
export ANDROID_HOME=/path/to/android-sdk
gradle assembleRelease
# APK: app/build/outputs/apk/release/app-release.apk
```

## Signing
Official releases are signed with the project's private key, which is **not** in this
repository. To sign your own build, create a `keystore.properties` file in the project
root:

```properties
storeFile=keystore/your-key.keystore
storePassword=...
keyAlias=...
keyPassword=...
```

Without that file the project still builds, but the APK is not signed with the official key
and cannot be installed over the official app.
