# Meaning model (bundled)

Ask PDFBrick's meaning search uses Model2Vec's `potion-base-8M` (MinishLab, MIT). Its two files, `tokenizer.json`
and `model.safetensors`, are fetched by `npm run bundle:fetch` (scripts/fetch-meaning.mjs) when the installer is
built, and shipped inside it. They are not kept in git. Without them the app still answers, by word search only.
