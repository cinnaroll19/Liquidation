# Contributing / 參與開發

Thank you for taking a look. This is a small hobby project with one maintainer, so answers can take a few days. 可以用中文或英文，都歡迎。

## Licence of contributions

The project is under the [MIT License](LICENSE); [docs/LICENSING.md](docs/LICENSING.md) lists the exceptions. By sending a contribution you agree that it is published under the same licence. Please open an issue before starting on a large change, so that no work is wasted.

本專案採用 MIT License；送出貢獻，就表示同意用同一份授權公開。大範圍的修改請先開 Issue 討論。

## Report a bug

Reload the page first; it may still be an old version. Then use the bug report form, or the e-mail address in the [Chinese README](README.zh-TW.md#回報-bug). How to make it happen again, the device and the browser matter most.

## Set up

You need a browser and, for the tests, Node 22 or later.

```bash
git clone https://github.com/cinnaroll19/Liquidation.git
cd Liquidation
npm start            # http://localhost:8080
npm test             # under a minute, nothing to install
```

Browser tests: `npm ci && npx playwright install chromium && npm run test:browser`.

[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) explains where things are and has recipes for common changes.

## Rules of the house

- **No build step, no framework.** The page has to work by opening `index.html`.
- **Smooth play comes first.** Try visual changes on a phone. Expensive effects belong in the desktop profile.
- **Never break saves.** Keep the `cdj-*` names, and convert old maps instead of rejecting them.
- **Raise the protocol number** when the snapshot changes. [docs/NETWORK.md](docs/NETWORK.md#changing-the-snapshot) says how, and a test reminds you.
- **The AI does not cheat.** It may only use what a player could see.
- **Text goes into `js/text.js`**, in Traditional Chinese as used in Taiwan, **and into `js/text_en.js`** under the same key. A test compares the two. If you can only write one of them, say so in the pull request.
- **Only add material you have the rights to**: your own, or under a licence that allows it. Say where it comes from. No names, art, sound or maps from other games.
- **No secrets** in the repository.
- Say so if an AI tool wrote a substantial part of your change, and check it yourself first.

The code is dense in places. Follow the style of the file you are in, and please do not reformat lines you are not changing.

## Pull requests

1. One topic for each pull request. Open an issue first if it changes how the game plays.
2. Add a test for a rule or a bug fix. Tests are in `tests/*.test.mjs` and run the real game files.
3. Run `npm test`, and the browser tests if you touched the page, the controls or the 3D view.
4. Fill in the template. Screenshots help with anything visible.

Balance changes need numbers: `npm run match -- --games 20 --heroes 0,3`, once in each order.
