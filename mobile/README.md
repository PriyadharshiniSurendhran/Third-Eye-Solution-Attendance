# Staff Management for Android

This Expo app gives employees access to the same accounts, attendance, tasks, requests and inbox as the web app. Administrators continue to use the web console. The inbox shows in-app notifications from the existing API.

## Connect and run

1. Run the Staff Management backend and use an HTTPS origin reachable from the phone. On the server, set `APP_ORIGIN` to that origin and run behind a TLS reverse proxy. Use an empty demo database for shared development environments.
2. In this directory, copy `.env.example` to `.env` and set `EXPO_PUBLIC_API_URL` to the backend origin, without `/api/v1`. This value is public app configuration.
3. With Node.js and npm installed, run `npm ci` and then `npm start`. Open the project on an Android phone with an Expo Go build compatible with SDK 55, or build locally with `npm run android` once Android Studio and the Android SDK are installed.
4. Sign in with an existing employee ID. Initial or reset passwords must be changed in the app before continuing.

For Android emulator development only, `EXPO_PUBLIC_API_URL=http://10.0.2.2:3000` is supported by the JavaScript client when the Android development runtime permits cleartext localhost traffic. An APK for distribution requires an HTTPS origin.

## Build an installable APK

Use an Expo account and run `npx eas-cli build:configure` to link this directory to your Expo project. Set `EXPO_PUBLIC_API_URL` in the project's EAS preview environment to the reachable HTTPS backend. Run `npx eas-cli build --platform android --profile preview` and install the resulting APK on the test phone. The `production` profile produces an Android App Bundle for Play distribution. Set the same backend variable in the production environment before that build.

## Verify the bundle

Run `npx expo export --platform android`. Test sign-in, mandatory password changes, task reports, leave submission, and sign-out on a phone before distribution.
