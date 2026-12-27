# Licensing inventory / 授權盤點

**Status: proposal, not in force.** Nothing in this table is licensed until a `LICENSE` file is added to the repository. Last reviewed on 27 December 2026.

**狀態：提案，尚未生效。** 在 `LICENSE` 檔案加入之前，這裡列的內容都沒有授權給任何人。

| What | Files | Where it came from | Proposed licence |
|---|---|---|---|
| Game code, page, styles | `js/*.js`, `index.html`, `style.css`, `manifest.json` | Written for this project | MIT |
| Tests, tools, examples, workflow | `tests/`, `tools/`, `examples/`, `.github/`, `package.json` | Written for this project | MIT |
| Documentation | `README*.md`, `CONTRIBUTING.md`, `CHANGELOG.md`, `docs/*.md` | Written for this project | MIT |
| Built-in maps | `js/map_data.js` | Designed for this project | MIT, together with the code |
| Textures and interface icons | `js/textures.js` | Drawn by code at run time; no image files | MIT, together with the code |
| Sounds | `js/audio.js` | Synthesised by code at run time; no audio files | MIT, together with the code |
| In-game 3D models | `js/game.js` | Built from shapes in code | MIT, together with the code |
| Blender scripts | `blender/*.py` | Written for this project; no imported meshes or textures | MIT |
| Showcase model | `js/models/magician.js` | Output of the Blender scripts | To be confirmed |
| Hero names, titles, lines and world text | `js/text.js` | Written for this project | To be confirmed: the file is code and story at once |
| Screenshots | `img/mech/*.webp`, `docs/images/*.webp` | Taken from this game | To be confirmed. The lobby picture shows the logo below |
| **App icon and logo** | `icons/*`, and `icons/logo.jpg` in the lobby | An hourglass picture supplied by the maintainer; its origin is not documented | **Excluded** until the origin is confirmed |
| Title lettering 清算 | Font embedded in `style.css` | Noto Serif TC, two characters | SIL OFL 1.1, not ours to change |
| three.js, GLTFLoader, PeerJS | Loaded from CDNs, not in the repository | Third parties | MIT, see the [notices](../THIRD_PARTY_NOTICES.md) |

## AI-assisted work

Most of the code, documentation and text was produced with an AI coding assistant, on the maintainer's instructions and with the maintainer's choices. The commit history shows this: such commits name the assistant as author or co-author. How far copyright covers AI-assisted work differs between countries. An MIT licence can only cover the rights the maintainer actually holds.

## Names and style

- The spawn points in the map editor used to carry the names of two factions from another game. They were renamed in December 2026.
- No names, art, audio or map layouts from other games are knowingly included. The map 零號清算所 has a clean, high-tech look that was inspired by modern tactical shooters in general; its geometry and layout were made for this project.
- A copyright licence such as MIT does not grant rights in the name or logo of the project.

## If something here is yours

Please open an issue. Material whose rights are unclear will be removed first and discussed afterwards.
