# Steam 親友遊戲庫同步

開啟「設定 → 親友遊戲庫 → 立即同步個人與親友庫」，在 Steam 官方視窗登入與設定相同的本人帳號。勾選一併更新後，往後按頂端「同步」即可同時更新兩份清單。

- 自動展開「包含的遊戲」，排除免費及不共享區。依 AppID 去重，顯示共享、重疊、僅親友與已退出共享的數量。
- 支援同帳號的 `results/family.json` 舊快照。僅親友提供的遊戲退出共享時會隱藏，保留收藏與筆記。
- 若帳號不符、清單為空或未讀完整，保留舊快照。缺少封面時請先讓 Steam 客戶端更新遊戲資料再重試。Steam 網頁改版可能影響線上匯入。
- 沿用原有的 AI 設定。若希望避免大量新遊戲消耗額度，請先關閉自動分析。

## 從舊版升級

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

Steam ID 與 API Key 以明文儲存在目前 Windows 使用者的 `%LOCALAPPDATA%\GameExplorerPublic\.env`。請勿公開個人資料夾、備份或金鑰。遊戲資料採累加方式更新，切換帳號會保留舊遊戲。WebView2 可能保留 Steam 的登入狀態，請使用自己的 Windows 帳戶。

這是非官方工具，與 Valve 無隸屬關係。
