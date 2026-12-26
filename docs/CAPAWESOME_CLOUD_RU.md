# Сборка Kubik Party 3D через Capawesome Cloud (Windows)

## Важно: архитектура проекта

Репозиторий содержит Capacitor WebView-клиент. Исходное приложение Node.js + Electron, а игровой сервер `server.js` не может работать внутри iOS WebView. Мобильное приложение подключается к отдельному публичному серверу по WebSocket. До публичного запуска необходимо развернуть сервер с HTTPS/WSS и провести аудит безопасности: текущий сервер не имеет полноценной пользовательской авторизации.

## 1. Адрес игрового сервера

Файл `public/mobile-config.js` содержит адрес отдельного сервера:

```js
window.KUBIK_MOBILE_CONFIG = { serverUrl: 'wss://ВАШ-ДОМЕН' };
```

Не используйте `ws://` в production. Не помещайте в этот файл пароли, токены или другие секреты: он доступен всем пользователям приложения. Пока у вас нет домена и работающего WSS-сервера, оставьте значение пустым и не запускайте публичную сборку для игроков.

## 2. Подготовка на Windows

Установите Node.js LTS и Git. Откройте PowerShell в корне репозитория и выполните:

```powershell
git pull origin main
npm install
npm run web:check
npx cap add ios
npx cap sync ios
```

Платформа `@capacitor/ios` уже добавлена в `package.json`. Команда `npx cap add ios` создаёт нативный проект. Папку `ios/` нужно сохранить в Git: она намеренно не исключена из `.gitignore`. После успешного создания проекта:

```powershell
git add package.json package-lock.json ios
git commit -m "Add Capacitor iOS project"
git push origin main
```

Если `ios/` уже существует, не запускайте `cap add ios` повторно; выполните `npx cap sync ios`.

## 3. Capawesome Cloud

1. Войдите в https://console.capawesome.io/.
2. Создайте приложение и подключите GitHub-репозиторий `iljuha9088/kubik-party-3d-org`.
3. Выберите ветку `main` и платформу iOS.
4. После того как папка `ios/` появится в GitHub, запустите первую сборку типа Simulator. Она предназначена только для iOS Simulator и не устанавливается на обычный iPhone.
5. Для установки на iPhone и TestFlight настройте Apple signing credentials в защищённом хранилище Capawesome.
6. Для публикации подготовьте Release build и App Store Connect.

Официальные инструкции:
- https://capawesome.io/docs/cloud/native-builds/setup/
- https://capawesome.io/docs/cloud/native-builds/certificates/ios/
- https://capawesome.io/docs/cloud/app-store-publishing/setup/

## 4. Что ещё не готово для публичного запуска

- Публичный игровой сервер, домен и TLS/WSS ещё не настроены.
- До открытия сервера в интернет нужен аудит безопасности и полноценная авторизация игроков.
- Не проверены на реальном iPhone жесты, производительность, safe areas и WebGL.
- Bundle ID `com.kubikparty3d.game` — предложенный идентификатор; проверьте его доступность и зарегистрируйте в Apple Developer.
- Simulator build не является IPA для реального устройства и не готов к публикации.

Для App Store нужна активная Apple Developer Program, запись приложения в App Store Connect, подпись, privacy details, возрастной рейтинг, скриншоты и прохождение App Review.
