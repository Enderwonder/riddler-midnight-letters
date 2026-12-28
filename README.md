# 謎語人｜午夜來信

使用 Node.js 24 執行 `node server.js`，再開啟 [本機遊戲](http://127.0.0.1:4173/)。點「新案件」後可用縣市、鄉鎮市區和地點類型篩選臺灣的 OpenStreetMap 地標，也可隨機抽題。每組條件至少要有兩個不同的答案，才能在答錯後換到另一個地點。

取證地點由伺服器從 `data/taiwan-osm.json` 挑選。完整來信中的案發場景與人物為虛構。舊版 Google 存檔可沿用原先的 Google Places 金鑰讀取。

## 來信難度與重解

| 模式 | 文本 | 編碼層數 |
| --- | --- | --- |
| 寶寶 | 單一取證地點，沿用原本填字 | 1 |
| 簡單 | 三個短句，依序嘲諷警方、指出地點、寫出目標 | 1 |
| 普通 | 三句自然英文，三種線索順序可以改變 | 2 |
| 困難 | 三句長信，地點降為類型或縣市 | 3 |
| 真實 | 三至六句，不同口吻，正文只出現部分姓名 | 1 至 8，預設 3 |
| 自訂 | 選擇上述文本層級 | 1 至 8 |

新舊信使用同一套編碼參數。每次開新案會抽取一個署名名字，信尾的 `Killer` 直接顯示，後方名字跟正文一起解碼。未解出的來信可在案件紀錄重解，當輪已知姓名與場景會顯示在舊信上方。符號對照表開始時留白，可自行新增列，同一案的筆記會跨信件保留。

AI 設定見 `.env.example`。在新案件勾選 AI 後，開案及換信會使用已設定的服務。程式安排虛構案情線索與每案的署名，並驗證模型回傳的正文句數和線索。AI 暫時無法使用時可使用內建信件繼續遊戲。

## 更新臺灣地點資料

下載 [Geofabrik 的臺灣 `.osm.pbf` 檔](https://download.geofabrik.de/asia/taiwan/)，再從專案目錄執行以下指令。這些套件只在匯入時使用。更新資料後重新啟動伺服器。

```powershell
npm.cmd install --no-save --no-package-lock --ignore-scripts osm-pbf-parser@2.3.0 osmtogeojson@3.0.0-beta.5 '@turf/bbox@7' '@turf/boolean-point-in-polygon@7' '@turf/point-on-feature@7'
node scripts/import-taiwan-osm.js C:/path/to/taiwan-latest.osm.pbf
```

匯入時用 OSM 行政邊界判定縣市及行政區。名稱以 OSM 的 `official_name:en` 為優先，否則使用 `name:en`。缺少這兩種英文標記，或英文名無法使用現有填字格的地點會略過。英文名稱依 OSM 的標記，店家和官方機關仍可能採用不同拼法。資料日期記錄在目錄的 `timestamp` 欄位。

`data/taiwan-osm.json` 的地點資料 © OpenStreetMap contributors，由 Geofabrik 區域擷取檔衍生，依 [Open Database License 1.0（ODbL）](https://opendatacommons.org/licenses/odbl/1-0/) 提供。 [OpenStreetMap 署名與授權說明](https://www.openstreetmap.org/copyright)
