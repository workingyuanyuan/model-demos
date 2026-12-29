# 測試模型能力的 Demo

用來測試 AI 模型能力的網頁 demo，全部放在這個 repo，一件一個資料夾。

本庫視同封存，跨專案維護時請跳過，不開 PR 或 issue，只有擁有者點名修改某件作品或要求加入新 demo 時才動手。

合集首頁：<https://yuanaruru.com/model-demos/>

<!-- DEMOS:START -->
| Demo | 模型 | 首次提交 | 程式碼 |
|---|---|---|---|
| [The Ninth Shop](https://yuanaruru.com/model-demos/the-ninth-shop/) | GPT-6.3 Astra | 2026-12-17 | [demos/the-ninth-shop](demos/the-ninth-shop/) |
| [iPhone 18 Pro 拆解](https://yuanaruru.com/model-demos/iphone-18-pro-teardown/) | Claude Opus 5.5 | 2026-11-12 | [demos/iphone-18-pro-teardown](demos/iphone-18-pro-teardown/) |
| [戰鬥陀螺實驗室](https://yuanaruru.com/model-demos/beyblade-physics-lab/) | GPT-5.6 Sol | 2026-11-21 | [demos/beyblade-physics-lab](demos/beyblade-physics-lab/) |
<!-- DEMOS:END -->

## 新增一件作品

1. 把作品整個資料夾放進 `demos/<名稱>/`。資料夾名稱就是網址的最後一段。
2. 放一張 `cover.jpg`。一般用正方形，排第一的作品用橫幅，約 2.4:1。
3. 照別件作品寫一份 `demo.json`。查不到的欄位填 `null`，首頁會顯示「未知」。
4. 執行 `node build.mjs --index` 更新上面的目錄表，提交後推上 `main`，GitHub Actions 會建置並上線。

已經有自己 repo 的作品，用 `git subtree add --prefix=demos/<名稱> <repo 網址> main` 搬進來，會保留原本的提交紀錄。

作品的連結要用相對路徑，因為網址在 `/model-demos/<名稱>/` 底下。

| `demo.json` 欄位 | 內容 |
|---|---|
| `order` | 首頁順序，數字小的在前面 |
| `runs[].model`、`effort`、`date` | 模型、推理強度、首次提交日期 |
| `runs[].basis` | 模型名稱從哪裡查到，不會顯示在首頁 |
| `runs[].path` | 同一題給多個模型做時，每個模型的版本放在哪個子資料夾 |
| `prompt` | 完整提示詞 |
| `colors` | 這件作品的底色、文字、按鈕顏色 |
| `build` | 建置指令，不用建置就不寫 |
| `output` | 建置好的資料夾，或要公開的檔案清單 |

在本機看整個合集：`node build.mjs`，再執行 `npx vite preview --outDir _site`，或用任何靜態伺服器開 `_site/`。
