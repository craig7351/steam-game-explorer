# Game Explorer

Windows 上的繁體中文 Steam 個人遊戲庫。依玩家好評率、評論數、標籤、語言與遊玩時間找遊戲，停留在封面上預覽影片或截圖。可自行建立收藏集、寫筆記和備份。

[產品介紹網站](https://craig7351.github.io/steam-game-explorer/) · **Windows x64**　[下載最新版 GameExplorer.exe](https://github.com/craig7351/steam-game-explorer/releases/latest/download/GameExplorer.exe) · [全部發布檔案與校驗碼](https://github.com/craig7351/steam-game-explorer/releases/latest)

已有 EXE 就可以直接開始，不需要下載原始碼。

## 79 秒看懂操作

[![觀看 Game Explorer 操作影片。依好評率與評論數篩選 Steam 遊戲並在右側預覽](docs/media/preview.jpg)](docs/media/GameExplorer-Quickstart-zh-TW.mp4)

[開啟操作影片（MP4）](docs/media/GameExplorer-Quickstart-zh-TW.mp4) · [繁體中文字幕（SRT）](docs/media/GameExplorer-Quickstart-zh-TW.srt) · [版本說明](https://github.com/craig7351/steam-game-explorer/releases/latest)

影片有繁中操作提示，沒有旁白。點選圖片後若未播放，可[下載 MP4](https://github.com/craig7351/steam-game-explorer/releases/latest/download/GameExplorer-Quickstart-zh-TW.mp4) 在本機觀看。示範使用測試帳號的遊戲清單，帳號欄位使用示意值，已剪短同步等待時間。

| 時間 | 操作 |
| --- | --- |
| 00:00 | 設定 Steam ID 與 API Key |
| 00:14 | 驗證遊戲數量、選擇資料夾 |
| 00:21 | 選擇是否啟用 AI |
| 00:26 | 開始、暫停與繼續同步 |
| 00:42 | 篩選好評率至少 90%、評論至少 1,000 則的遊戲 |
| 00:49 | 停留預覽影片，點選封面固定預覽並翻看截圖 |
| 01:02 | 加入最愛與更新遊戲庫 |

## 第一次使用

Windows 10 或 11 x64 需要 Microsoft Edge WebView2 Runtime。若系統缺少元件，可從 [Microsoft](https://developer.microsoft.com/microsoft-edge/webview2/) 安裝 Evergreen Runtime。目前的 EXE 沒有程式碼簽章，請確認檔案來源。

1. 雙擊 `GameExplorer.exe`。使用者不必安裝 Python、Node.js 或 AI 工具。
2. 從 [Steam 帳戶資訊](https://store.steampowered.com/account/) 取得 17 位 SteamID64，從 [Steam Web API](https://steamcommunity.com/dev/apikey) 取得自己的金鑰。只在程式內填入這兩項，按「驗證遊戲庫」。不需要 Steam 密碼或 Steam Guard 驗證碼。
3. 確認遊戲數量與資料位置。預設存入目前的 Windows 使用者資料夾。也可選擇 EXE 旁的 GameExplorerData 資料夾，請選擇不與他人共用的磁碟位置，之後請保留原路徑。
4. 自動 AI 分析預設關閉。確認後按「開始同步」。程式只下載遊戲資訊和圖片，不會安裝遊戲。

同步先建立清單，每 25 款更新進度。可一邊瀏覽一邊下載，按「暫停同步」後須等目前請求結束。意外關閉後重開並按同步即可接續。網路中斷或 Steam 限流時，請稍後再試。後續同步會更新遊玩時間、補齊未完成項目並處理新遊戲，保留既有資料。空清單可日後再同步。

## Steam 親友遊戲庫

1. 先完成個人遊戲庫同步。開啟「設定 → 親友遊戲庫」，按「立即同步個人與親友庫」。
2. 在彈出的 [Steam 官方收藏庫](https://store.steampowered.com/account/familymanagement/?tab=library) 登入與設定相同的帳號。程式會自動展開「包含的遊戲」並捲動讀取。請勿操作篩選或捲動，讀取完成後視窗會關閉。隨時可關閉視窗取消。
3. 勾選「按頂端『同步』時一併更新親友庫」，日後按一次「同步」即可更新兩份清單。若 Steam 登入到期，需重新登入。未勾選時，普通同步會沿用上次匯入的親友快照。
4. 在「遊戲來源」選擇「僅親友新增」或「兩者都有」，可分別查看親友獨有或與個人重疊的項目。

桌面版透過 WebView2 顯示 Steam 網頁，登入狀態由 WebView2 管理。程式比對頁面上的個人檔案連結，從共享區封面取得 AppID，缺少封面時以先前快照或本機 Steam 遊戲資料核對名稱。沒有讀到完整清單、找不到唯一對應、登入帳號不符或清單為空時，不會以這次結果取代快照。請開啟 Steam 客戶端更新遊戲資料，確認親友群組狀態後重試。網站改版可能影響辨識。

也可以選取同一帳號先前匯出的 `results/family.json`，確認日期及筆數後匯入。快照取代後，已退出共享且自己未擁有的遊戲會隱藏，收藏、筆記和已下載資料保留。親友庫僅供整理，實際可玩項目依 Steam 當下授權為準。若有開啟 AI 自動分析，新增的親友遊戲也會套用相同設定。

## 本機資料與隱私

- 桌面程式使用 `%LOCALAPPDATA%\GameExplorerPublic`。Steam ID 和金鑰以明文存入此處的 `.env`，即使選用另一個資料磁碟也一樣。請只分享 EXE，勿分享個人資料夾、金鑰、資料庫或備份。
- 預設資料庫、圖片與備份分別放在 `data`、`data\cache`、`data\backups`。選用另一磁碟時，這些目錄位於 GameExplorerData 下。透過設定更改金鑰或帳號不會清空舊遊戲，建議一個 Windows 使用者只管理一個 Steam 帳號。
- 桌面服務只監聽本機 127.0.0.1 的 18866 埠。同步與影片播放需要連網，會向 Steam 及其內容傳遞服務請求資料。先前快取的遊戲資料可離線瀏覽。
- AI 只透過已安裝並登入的 Claude、Codex 或 AGY CLI 執行。開啟後，遊戲名稱、AppID、簡介、標籤或搜尋文字可能傳往所選供應商並消耗額度。請先確認自己的方案。
- 在設定建立備份。換機時將自己建立的原始 ZIP 放入新電腦的備份資料夾，再開啟「從備份還原」。預設不含金鑰。若勾選帳號加密備份，須在原電腦同一 Windows 帳戶還原帳號。其他備份內容未加密。備份不含遊戲本體和存檔。

## 目前限制

Steam 回傳的個人清單可能不含親友共享項目，請另外啟用親友同步。商店下架、地區限制或資料不完整時，部分介紹、評價、影片與圖片可能缺少。未附通關時間資料庫。大型遊戲庫第一次同步可能耗時較長。若驗證失敗，請檢查 ID、金鑰、遊戲清單可見性與網路。

## 回報問題

請提供 Windows 版本、程式版本、操作步驟和錯誤訊息。請先遮住帳號、金鑰、個人路徑和通知，勿上傳 `.env`、資料庫、備份或整個程式資料夾。

## 自動建置

[Windows desktop 工作流程](https://github.com/craig7351/steam-game-explorer/actions/workflows/windows.yml) 在推送 main、推送版本標籤或手動執行時，以 Windows x64 建置 EXE、執行離線測試並檢查封裝內容。成功後可下載 GameExplorer-windows-x64 建置產物。推送與前端版本一致的 v 開頭標籤，還會建立供維護者檢查的發布草稿。帶有預發布識別碼的標籤會建立預發布草稿，正式版發布後首頁和網站的下載連結會自動指向最新正式版。建置不需要 Steam 帳號或金鑰。

## 從原始碼建置

在 Windows x64 準備 Python 3.13、Node.js 與 npm，於專案根目錄執行 `BuildDesktop.cmd`。腳本建立 .venv、安裝依賴、編譯前端，最後以 PyInstaller 輸出 `release\GameExplorer.exe`。開發用的 `GameExplorer.cmd` 另使用專案根目錄作為資料目錄，服務埠為 18865。

建置後可在 PowerShell 執行下列測試。瀏覽器測試使用模擬資料，需要 Microsoft Edge 和可從 PATH 啟動的 FFmpeg。

```powershell
.\.venv\Scripts\python.exe -m unittest -q
Set-Location frontend
npm test
Set-Location ..
.\release\GameExplorer.exe --smoke-test | Out-Null
Get-Content "$env:LOCALAPPDATA\GameExplorerPublic\smoke.json"
```

此專案為非官方工具，與 Valve 無隸屬關係。Steam 與遊戲素材權利歸各權利人所有。
