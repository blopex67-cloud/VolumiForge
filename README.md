# VolumiForge

Editor 3D en Three.js con compilación para Android mediante Cordova.

## Obtener el APK

En cada push a `main`, GitHub Actions compila el APK debug. En GitHub abre **Actions → Build VolumiForge APK**, entra a la ejecución más reciente y descarga el artefacto `VolumiForge-debug-apk`.

El APK debug sirve para instalar y probar; no está firmado para publicar en Google Play.

## Desarrollo web

Requiere Node.js 20 o posterior:

```sh
npm install
npm run dev
```
