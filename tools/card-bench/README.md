# Card reader benchmark

The business-card reader (`app.js` image pipeline + `card.js` parser) is measured on synthetic cards, because real
cards cannot be committed.

```
mkdir /tmp/cards && cd /tmp/cards && cp <repo>/tools/card-bench/* . && python3 gen_cards.py
(cd <repo> && python3 -m http.server 8765 &)
node run_bench.js http://localhost:8765/ photo photo.json 3
node run_bench.js http://localhost:8765/ flat  flat.json 3
```
It prints, per field (name, company, title, email, phone): exact / close / empty / wrong / misrouted, and how many cards
have **all five** fields right. Last measured (Dec 2026): old reader 7-12 of 24 cards, current reader 23-24 of 24.

Pipeline: find the card on the table -> straighten (deskew) -> OCR passes (normal grey + a colour "ink map" for coloured
text / bands; more passes only when the result is not convincing) -> `card.js` merges the passes and classifies each line
(email / phone / web / address / name / title / company) from text patterns in several languages and from layout.
Sideways or upside-down cards are detected by the amount of horizontal text. Each pass is time-boxed (50 s total).
Dev hooks: `window.__cardDev = true` makes `readCard` run all 5 passes and keep them in `window.__cardPasses`.
