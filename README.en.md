# Face Appearance Analysis

Analyze a front-facing photo from a webcam or a local JPEG, PNG, or WebP file. The browser shows face-shape estimates, visible skin appearance, and an optional apparent-age range for people aged 18–75. Turn off the age option before analyzing a photo outside that range. The results are for entertainment and general reference.

[Live demo](https://wenjialei15.github.io/face-appearance-mvp/) · [Model licenses, setup, and validation in Chinese](README.md)

## Run locally

Use Node.js 20.19 or later on the 20.x line, or Node.js 22.12 or newer.

```sh
npm ci
npm run models
npm run dev
```

Open the localhost URL printed by Vite. Webcam access requires localhost or HTTPS and browser permission. Local photos work without camera access. The optional age model requires the one-time Python conversion steps in the [Chinese setup guide](README.md#安装可选的年龄模型).

Images and results stay in page memory. The app does not upload photos. Retaking clears the previous result and can reuse the age session. Clearing a local photo, closing the camera, or leaving the page releases the active resources.
