# 不用登入 Steam，也不用申請 API Key

開啟 Game Explorer，選「純本機掃描」就能從電腦上的 Steam 快取讀取遊戲和封面。預設離線同步。想看介紹、玩家評價和影片，勾選商店資料下載即可，無需金鑰。

- 掃描不到或想核對個人清單時，選「本機 + API Key」，填入自己的 SteamID64 和 Steam Web API Key。沒有快取仍可查詢個人庫。
- 按「同步」重新掃描。在「設定 → 本機掃描」可搜尋、加入、忽略或還原候選遊戲，這些選擇也會隨遊戲庫備份。
- 移除程式內的 Steam 登入視窗和親友網頁抓取。快取可能包含親友遊戲或過期項目，無法確認即時共享授權。API 模式仍可匯入同帳號先前保存的親友快照。

## 下載與升級

從 Assets 下載 **GameExplorer.exe**，在 Windows 10 或 11 x64 開啟。需要 Microsoft Edge WebView2 Runtime。EXE 未簽署程式碼，可用 PowerShell 執行 `Get-FileHash .\GameExplorer.exe -Algorithm SHA256`，對照 `SHA256SUMS.txt`。

已有遊戲庫請先備份，關閉程式後替換 EXE，保留原資料夾。既有 API 設定會沿用，可到「設定 → 本機掃描」改用純本機模式。

[快速上手](https://craig7351.github.io/steam-game-explorer/#start) · [使用說明](https://github.com/craig7351/steam-game-explorer#readme) · 隨附影片開頭示範選用的 API 設定，免金鑰使用者可從 00:42 開始看篩選與預覽。
