# Game Explorer · Windows 正式版

用繁體中文整理 Steam 遊戲庫。想挑一款今晚就玩的遊戲，可以先選「90%+」好評率和「1,000+」評論數，再把滑鼠移到封面上看預告片。

## 從測試版升級

關閉舊版後，以新的 `GameExplorer.exe` 取代舊檔。原有資料位置不變，請保留個人資料夾。日後可從[產品網站](https://craig7351.github.io/steam-game-explorer/)或 [README](https://github.com/craig7351/steam-game-explorer#readme) 下載最新正式版。

## 下載與啟動

1. 從本版本的 **Assets** 下載 `GameExplorer.exe`。一般使用者只需這個檔案。
2. 在 Windows 10 或 11 x64 開啟 EXE。需有 Microsoft Edge WebView2 Runtime。本版未簽署程式碼，請確認下載來源。
3. 使用自己的 SteamID64 和 Steam Web API Key 驗證，選擇儲存位置並開始同步。不需要輸入 Steam 密碼。

想先看操作，可下載 `GameExplorer-Quickstart-zh-TW.mp4`。影片已附繁中提示，另提供 SRT 字幕。可用 PowerShell 執行 `Get-FileHash .\GameExplorer.exe -Algorithm SHA256`，與 `SHA256SUMS.txt` 中的檔案摘要比對。

## 本版功能

- 首次建立遊戲庫時可邊同步邊瀏覽、暫停與接續。日後同步會加入新遊戲並更新遊玩時間。
- 依評價、評論數、標籤、語言和遊玩時間篩選。停留半秒預覽影片，沒有影片時輪播截圖。
- 管理最愛、收藏集、個人評分與筆記，支援本機備份及還原。
- AI 預設關閉。可選用已登入的 Claude、Codex 或 AGY CLI，可能傳送遊戲資訊至供應商並使用模型額度。

## 使用前請留意

Steam ID 與 API Key 以明文儲存在目前 Windows 使用者的 `%LOCALAPPDATA%\GameExplorerPublic\.env`。請勿公開個人資料夾、備份或金鑰。遊戲資料採累加方式更新，切換帳號會保留舊遊戲。親友共享項目不一定包含在 Steam 清單內。本版尚未支援自動擷取親友快照，也未內附通關時間資料庫。

這是非官方工具，與 Valve 無隸屬關係。
