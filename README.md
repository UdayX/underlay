# Underlay

A panel for Adobe Illustrator that builds layout grids: columns, rows, gutters and margins, like the ones in InDesign and Photoshop. No more drawing them by hand.

![The Underlay panel beside a poster with a 6 by 9 grid over it](docs/hero.png)

Every grid sits on its own locked, non-printing layer, so it never gets in the way of the artwork. You can change it whenever you like, even after closing and reopening the file.

## See it move

![Setting columns and rows, then dragging one column line and one row line off-centre](docs/demo.gif)

## What it does

- **Three grid types.** Layout (columns and rows), baseline, and square with subdivisions.
- **Uneven columns and rows.** Drag the line between two columns, or type an exact size. Set a 20 mm header and the other rows share what's left.
- **Real units.** mm, cm, in, pt, px, pica or %. Fields also take sums and mixed units, such as `1/2 in` or `10 + 2`.
- **Any size, any shape.** Put a grid on one artboard, on all of them, or inside selected shapes. On a circle, the grid is clipped to the circle.
- **Preview first.** See the grid on the canvas before you add it, and see it change as you drag.
- **Several grids at once.** Each has its own layer. Show, hide, edit or delete them from the panel.
- **Presets.** Eleven to start from, plus any you save yourself.
- **Fill, lines or guides.** Guides are real Illustrator guides, so artwork can snap to them.

![Four grids on the same poster: modular, off-centre columns with 52 rows, baseline, and a square grid clipped to a circle](docs/grids.png)

## Install

You need Illustrator on Windows or macOS. The panel is set to load in version 25 (2021) and later. I've used it in Illustrator 2027 on a Mac. On Windows the installer is tested, but the panel hasn't been tried inside Illustrator yet, so please [open an issue](https://github.com/UdayX/underlay/issues) if something looks wrong.

### Windows

1. Download **[Underlay-Windows.zip](https://github.com/UdayX/underlay/releases/latest/download/Underlay-Windows.zip)**.
2. Right-click it, choose **Extract All**, and open the extracted `underlay` folder.
3. Double-click `install.bat`. The file isn't signed, so Windows may warn you: choose **More info**, then **Run anyway**.
4. Restart Illustrator, then open **Window > Extensions > Underlay**.

To update, download the zip again and run `install.bat`. To remove it, delete the folder `%APPDATA%\Adobe\CEP\extensions\com.gridtool`.

### macOS

```bash
git clone https://github.com/UdayX/underlay.git
cd underlay
./install.sh
```

Restart Illustrator, then open **Window > Extensions > Underlay**.

To update, run `git pull` and `./install.sh` again. To remove it, delete `~/Library/Application Support/Adobe/CEP/extensions/com.gridtool`.

### What the installer changes

> [!IMPORTANT]
> The panel isn't signed by Adobe, so the installer turns on Adobe's `PlayerDebugMode` setting for your user account. That lets Adobe apps load **any** unsigned extension, not only this one. Underlay stops loading if you turn it off again.

To turn it off on Windows, in Command Prompt:

```bat
for %v in (9 10 11 12 13) do reg delete HKCU\Software\Adobe\CSXS.%v /v PlayerDebugMode /f
```

On macOS, in Terminal:

```bash
for v in 9 10 11 12 13; do defaults delete com.adobe.CSXS.$v PlayerDebugMode; done
```

## Using it

1. Open a document, then pick a preset or set your own columns and rows.
2. Turn on **Preview** to see the grid on the canvas.
3. Click **Add grid**.
4. To change it later, click it in the **Grids** list. **Revert** undoes your changes, and **Refit** redraws it after the artboard or shape has changed size.

![Three views of the panel: the presets, a grid being edited, and the light theme](docs/panel.png)

| To do this | Do this |
|---|---|
| Move a line in fine steps | Hold `Shift` while dragging |
| Nudge a value | `↑` or `↓` in the field, with `Shift` for steps of 10 |
| Run lines across the whole artboard | **Extend lines to the edges** |
| Set each margin separately | Untick **Same on all sides** |

## Good to know

- **Hide the grid before exporting images.** The layer is non-printing, but Illustrator's PNG export still includes it.
- Guides can't be clipped, so on a curved shape they span its bounding box.
- One grid can have up to 3,000 cells or lines. Past that, Illustrator looks like it has hung.
- Your presets are saved in `Illustrator Grids/presets.json`, inside `%APPDATA%` on Windows or `~/Library/Application Support` on macOS. Reinstalling doesn't touch them.
- The panel makes no network requests.

## How it's built

A CEP panel in plain HTML and JavaScript, with no build step and no dependencies.

| File | What it does |
|---|---|
| `extension/index.html` | The panel |
| `extension/grid-math.js` | Grid geometry and unit parsing, shared by the panel and Illustrator |
| `extension/host.jsx` | Draws the grids inside Illustrator |

Check the geometry with `node extension/grid-math.js`. It prints `ok`.

## License

MIT
