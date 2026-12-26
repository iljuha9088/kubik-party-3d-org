# Сборка Kubik Party 3D через Capawesome Cloud (Windows)

## Важно: состояние проекта

Этот репозиторий подготовлен как Capacitor WebView-клиент. Исходный проект из архива — Node.js + Electron, а игровой сервер `server.js` не может работать внутри iOS WebView. Мобильное приложение подключается к отдельному публичному серверу по WebSocket. До публикации нужно развернуть сервер с HTTPS/WSS, проверить авторизацию и сетевую безопасность.

## 1. Настройка адреса сервера

Откройте `public/mobile-config.js` и укажите публичный адрес, например:

```js
window.KUBIK_MOBILE_CONFIG = { serverUrl: 'wss://play.example.com' };
```

Не используйте `ws://` для production. Не помещайте секреты, пароли или админские токены в этот файл: он доступен всем пользователям приложения.

## 2. Создание Git-репозитория

1. Создайте приватный репозиторий GitHub.
2. Загрузите содержимое папки `kubik_party` в корень репозитория.
3. Не добавляйте `.env`, сертификаты `.p12`, provisioning profiles или секреты.

## 3. Локальная подготовка на Windows

Установите Node.js LTS и Git. В PowerShell из корня проекта:

```powershell
npm install
npm run web:check
npx cap add ios
npx cap sync ios
```

`cap add ios` создаёт нативную папку iOS; для этого шага локальный Xcode не нужен, но сборка/подпись выполняется в облаке.

## 4. Capawesome Cloud

1. Создайте аккаунт в https://console.capawesome.io/.
2. Создайте приложение и подключите GitHub-репозиторий.
3. Выберите платформу iOS.
4. Для первой проверки запустите Simulator build. Он не устанавливается на физический iPhone.
5. Для установки на iPhone и TestFlight настройте Apple signing credentials и App Store Connect API key в защищённом хранилище Capawesome.
6. Запустите signed Development/Ad Hoc build для тестирования, затем Release build для App Store.

Официальные инструкции:
- https://capawesome.io/docs/cloud/native-builds/setup/
- https://capawesome.io/docs/cloud/native-builds/certificates/ios/
- https://capawesome.io/docs/cloud/app-store-publishing/setup/

## 5. Apple

Для распространения через App Store нужна активная Apple Developer Program, App Store Connect app record, bundle ID, подпись, заполненные privacy details, возрастной рейтинг, скриншоты и прохождение App Review. Цена приложения задаётся в App Store Connect.

## Ограничения, которые нельзя считать решёнными этим пакетом

- Публичный сервер не развёрнут; домен и TLS/WSS не настроены.
- Текущий сервер требует отдельного аудита безопасности перед открытием в интернет.
- Не проверены на реальном iPhone жесты, производительность, safe areas и поведение WebGL.
- Bundle ID `com.kubikparty3d.game` — предложенный идентификатор; проверьте его доступность и владение перед регистрацией.
- Simulator build не является IPA для реального устройства и не готов к App Store.
