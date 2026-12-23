# Game Explorer

**不用在 Game Explorer 登入 Steam，也不用申請 API Key。** 只要這台電腦已有 Steam 遊戲庫快取，就能直接掃描清單與封面。掃描不到或想核對個人遊戲時，再選用 API Key。

遊戲買了幾百款，卻忘了每款在玩什麼？開啟商店資料下載後，可以用好評率、評論數、標籤和語言篩選，滑過封面就能看影片或截圖。收藏、筆記與遊戲庫都存在自己的電腦。

[產品介紹網站](https://craig7351.github.io/steam-game-explorer/) · **Windows x64**　[下載 GameExplorer.exe](https://github.com/craig7351/steam-game-explorer/releases/latest/download/GameExplorer.exe) · [全部發布檔案與校驗碼](https://github.com/craig7351/steam-game-explorer/releases/latest)

## 免登入開始使用

1. 雙擊 `GameExplorer.exe`，選擇 **純本機掃描 → 掃描本機遊戲庫**。不必安裝 Python、Node.js 或 AI 工具。
2. 想看介紹、評價與預覽影片，勾選「連線下載商店介紹、評價與預覽媒體」。**這些功能也不需要 API Key**。不勾選即可離線同步。
3. 確認遊戲數量，選擇預設位置或[自訂資料目錄](#自訂資料目錄)，按「開始同步」。日後按主畫面的「同步」即可重新掃描。程式不會安裝遊戲。
4. 在「設定 → 本機掃描」查看待確認、已加入及已忽略的遊戲。可以搜尋名稱或 AppID、加入、忽略及還原。程式會記住選擇，保留收藏和筆記。

![首次設定提供純本機掃描與選用 API Key 兩種方式](docs/media/local-setup.png)

### 掃描不到遊戲怎麼辦？

先在這台電腦開啟 Steam 客戶端，等遊戲庫載入後重試。沒有本機快取、清單不完整或想核對個人所有權時，可選 **本機 + API Key**。從 [Steam 帳戶資訊](https://store.steampowered.com/account/) 取得 17 位 SteamID64，從 [Steam Web API](https://steamcommunity.com/dev/apikey) 取得自己的金鑰，填入後按「驗證遊戲庫」。即使快取無法讀取，仍能透過 API 取得個人清單。

已完成設定的使用者可以在「設定 → Steam 帳號」儲存金鑰，再到「設定 → 本機掃描」切換模式。原先使用 API 的使用者會沿用原設定，切換到純本機掃描會保留已儲存的金鑰。

### 親友遊戲怎麼辨識？

本機掃描包含快取中可能來自親友共享的遊戲。可用「遊戲來源 → 本機推測」查看。共用電腦可能留下其他帳號或過期項目。只有單一 Steam 設定檔時才會讀取遊玩分鐘數。快取無法證明目前授權，也無法可靠區分親友獨有與雙方擁有的遊戲。

若已保存同一帳號的 `results/family.json`，可在 API 模式下從「設定 → 親友遊戲庫」匯入。快照只反映儲存當時的清單，不會自動連線更新。實際可玩的遊戲請以 Steam 為準。

## 操作影片

跟著台灣華語旁白與繁體中文字幕，從免登入掃描、指定資料目錄，一路看到如何切換現有遊戲庫。

[![觀看 Game Explorer 操作影片。依好評率與評論數篩選 Steam 遊戲並在右側預覽](docs/media/preview.jpg)](docs/media/GameExplorer-Quickstart-zh-TW.mp4)

[開啟操作影片（MP4）](docs/media/GameExplorer-Quickstart-zh-TW.mp4) · [繁體中文字幕（SRT）](docs/media/GameExplorer-Quickstart-zh-TW.srt) · [更新記錄](https://github.com/craig7351/steam-game-explorer/releases/latest)

影片長約 1 分 54 秒，使用台灣華語合成旁白和繁體中文字幕。畫面採用測試資料與示意路徑，省略下載等待時間及系統選擇資料夾的視窗。若無法直接播放，可[下載 MP4](https://github.com/craig7351/steam-game-explorer/releases/latest/download/GameExplorer-Quickstart-zh-TW.mp4)。

| 時間 | 操作 |
| --- | --- |
| 00:00 | 免登入掃描、商店資料下載與選用 API Key |
| 00:20 | 掃描清單、指定自訂資料夾 |
| 00:38 | 選擇是否開啟 AI 分析、開始同步 |
| 00:49 | 依好評率與評論數篩選 |
| 01:01 | 滑過封面看預告、固定預覽與翻看截圖 |
| 01:12 | 加入我的最愛 |
| 01:24 | 複製遊戲庫到另一顆硬碟或開啟原庫 |
| 01:42 | 原目錄失效時重新設定 |

## 執行需求

Windows 10 或 11 x64 需要 Microsoft Edge WebView2 Runtime。若缺少元件，可從 [Microsoft](https://developer.microsoft.com/microsoft-edge/webview2/) 安裝 Evergreen Runtime。EXE 沒有程式碼簽章，請確認下載來源。

## 自訂資料目錄

首次設定時按「手動指定資料夾或開啟現有遊戲庫」，或在主畫面開啟「設定 → 資料位置 → 選擇資料夾」。例如選擇空的 `D:\GameLibrary`，程式就會直接建立 `D:\GameLibrary\game_explorer.db`，不會再加一層 `data`，也不會移動 Steam 遊戲本體。

- 選空資料夾可建立新庫。從設定切換時，選「複製並切換」能帶走目前的遊戲庫、收藏、圖片快取及備份。若要重新設定，選「從空白遊戲庫開始」。兩種方式都會保留原資料夾。
- 選含有 `game_explorer.db` 的資料夾或原來的 `GameExplorerData`，可直接開啟既有遊戲庫，不會合併兩份清單。
- 若啟動時找不到指定的資料夾，會回到首次設定。需要原庫時先接上磁碟，再手動選擇原資料夾。Steam ID 和 API Key 仍由 Windows 使用者目錄中的設定檔管理。

## 本機資料與隱私

- 桌面程式使用 `%LOCALAPPDATA%\GameExplorerPublic`。若啟用 API，Steam ID 和金鑰以明文存入此處的 `.env`，即使選用另一個資料磁碟也一樣。請只分享 EXE，勿分享個人資料夾、金鑰、資料庫或備份。
- 預設資料庫、圖片與備份分別放在 `data`、`data\cache`、`data\backups`。手動選定資料夾後，資料庫直接存入該位置，圖片與備份分別在其下的 `cache` 和 `backups`。透過設定更改金鑰或帳號不會清空舊遊戲，建議一個 Windows 使用者只管理一個 Steam 帳號。
- 桌面服務只監聽本機 127.0.0.1 的 18866 埠。本機掃描可離線使用。API 查詢、商店資料下載與影片播放需要連網，會向 Steam 及其內容傳遞服務請求資料。先前快取的遊戲資料可離線瀏覽。
- AI 只透過已安裝並登入的 Claude、Codex 或 AGY CLI 執行。開啟後，遊戲名稱、AppID、簡介、標籤或搜尋文字可能傳往所選供應商並消耗額度。請先確認自己的方案。
- 在設定建立備份。換機時將自己建立的原始 ZIP 放入新電腦的備份資料夾，再開啟「從備份還原」。預設不含金鑰。若勾選帳號加密備份，須在原電腦同一 Windows 帳戶還原帳號。其他備份內容未加密。備份不含遊戲本體和存檔。

## 目前限制

Steam API 的個人清單可能不含親友共享項目。商店下架、地區限制或資料不完整時，部分介紹、評價、影片與圖片可能缺少。未附通關時間資料庫。大型遊戲庫第一次同步可能耗時較長。若驗證失敗，請檢查 ID、金鑰、遊戲清單可見性與網路。

## 回報問題

請提供使用的同步方式、操作步驟和錯誤訊息。請先遮住帳號、金鑰、個人路徑和通知，勿上傳 `.env`、資料庫、備份或整個程式資料夾。

## 自動建置

[Windows desktop 工作流程](https://github.com/craig7351/steam-game-explorer/actions/workflows/windows.yml) 會在 Windows 上建置 EXE、執行離線測試並檢查封裝內容。建置不需要 Steam 帳號或金鑰。README 和產品網站的下載連結會自動指向 GitHub 最新的公開發行檔案。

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
