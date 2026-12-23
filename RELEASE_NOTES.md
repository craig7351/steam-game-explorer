# 自訂遊戲庫資料夾

首次設定時，按「手動指定資料夾或開啟現有遊戲庫」，即可選擇遊戲庫的儲存位置。已有遊戲庫的使用者可從「設定 → 資料位置」切換。

- **換硬碟**　選空資料夾，按「複製並切換」。遊戲庫、收藏、圖片快取和備份會一起複製，原資料夾保留。Steam 遊戲本體不會搬動。
- **開啟原庫**　選擇含有 `game_explorer.db` 的資料夾或原來的 `GameExplorerData`，確認遊戲數量後開啟。兩份清單不會合併。
- **重新開始**　修正找不到原資料夾時程式無法啟動的問題。現在會回到首次設定，可以建立空白遊戲庫，也能接上原磁碟後重新指定位置。

## 中文語音教學

[觀看操作示範](https://craig7351.github.io/steam-game-explorer/#start) 或下載隨附的 MP4 和繁體中文字幕。影片從免登入掃描開始，示範選擇資料夾、篩選、預覽、加入最愛及切換遊戲庫。採用台灣華語合成旁白、測試資料和示意路徑。

## 下載與升級

從 Assets 下載 **GameExplorer.exe**，關閉程式後替換 EXE 即可。請保留遊戲庫資料夾。若曾設定 Steam ID 和 API Key，它們仍由 Windows 使用者目錄中的設定檔管理。

適用於 Windows 10 或 11 x64，需 Microsoft Edge WebView2 Runtime。EXE 未簽署程式碼，可用 PowerShell 執行 `Get-FileHash .\GameExplorer.exe -Algorithm SHA256`，對照 `SHA256SUMS.txt`。
