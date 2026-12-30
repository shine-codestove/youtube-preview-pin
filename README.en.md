<img src="icons/icon128.png" width="96" alt="PinView icon">

# PinView (핀뷰)

[한국어](README.md) | **English**

PinView is a Chrome extension that **pins the preview YouTube plays when you hover over a video, so it keeps playing, enlarged, after you move the mouse away**.

The interface is in English, or in Korean when YouTube is set to Korean.

![Demo: pin a preview, move the mouse away, then switch to the small size and keep browsing](docs/demo.gif)

## Why

YouTube's hover preview lets you watch without leaving the list, but it is awkward for longer viewing.

| Problem | With this extension |
| --- | --- |
| You have to keep the mouse on the video | Pin it, and it keeps playing wherever the mouse goes |
| The preview is small, so you zoom the browser | Watch it at full window size or in full screen |
| Passing over another video switches the preview | The pinned video stays put |

## Installation

Requires Chrome 125 or later. The extension is not on the Chrome Web Store, so you install it manually.

1. Download `youtube-preview-pin.zip` from the [latest release](https://github.com/shine-codestove/youtube-preview-pin/releases/latest) and unzip it.
2. Move the unzipped `youtube-preview-pin` folder somewhere permanent. The extension stops working if you move or delete the folder after installing.
3. Open `chrome://extensions` in Chrome.
4. Turn on **Developer mode** in the top right.
5. Click **Load unpacked** and select the `youtube-preview-pin` folder.
6. Reload any open YouTube tabs.

### Updating

1. Overwrite the contents of the folder with the files from the new release.
2. On `chrome://extensions`, click the reload (↻) button for this extension.
3. Reload any open YouTube tabs.

## Usage

1. Hover over a video in a YouTube list and wait for the preview to start.
2. Click **Pin (P)** at the top left of the preview, or press `P`.
3. The video fills the window and the sound turns on. You can now move the mouse away.
4. Press `Esc` or click **Close** when you are done. When the video ends, you return to the list automatically.

Click the picture to play or pause. The bar at the bottom controls position and volume, and hides when the mouse is still for a moment.

### Sizes

- **Large:** fills the browser window.
- **Small:** sits in the bottom right corner, so you can keep browsing the list while you watch.
- **Full screen:** fills the whole display.

Your last choice of large or small is remembered for the next time you pin.

### Keyboard shortcuts

Apart from `P`, shortcuts work only while a video is pinned. They are ignored while you type in the search box or another text field.

| Key | Action |
| --- | --- |
| `P` | Pin / unpin |
| `Esc` | Unpin (leaves full screen first) |
| `Space`, `K` | Play / pause |
| `←` `→` | Back / forward 5 seconds |
| `J` `L` | Back / forward 10 seconds |
| `↑` `↓` | Volume up / down |
| `M` | Mute (opens the original page if preview sound is blocked) |
| `C` | Captions on / off |
| `S` | Large / small |
| `F` | Full screen |

## FAQ

### Some videos have no sound

YouTube decides for each video whether its preview may have sound. In the videos we compared, music videos and playlists were the ones mostly blocked. This extension does not remove that restriction.

When you pin such a video, a notice appears and the mute button changes to **Open with sound**. Click it to continue from the same position on the regular video page.

### Is this an ad blocker?

No. It does not block or skip ads. It only pins and enlarges the preview YouTube already shows. Ads may play as usual if you go to the regular video page.

### The pin button does not appear

- Make sure you reloaded the YouTube tab after installing or updating.
- It works only where YouTube plays a real video as the preview. When tested signed out, the Videos tab on a channel showed only a short moving image, which cannot be pinned.
- If inline playback is turned off in your YouTube settings, previews do not start.

### The picture quality is low

The extension uses whatever quality YouTube sends for previews. In testing that was 480p.

## Permissions and privacy

- It runs only on `https://www.youtube.com` and does not access other sites.
- It does not collect data or send it anywhere.
- It stores one thing, your last chosen size, in the browser's `localStorage`.

## How it works

The extension uses YouTube's own preview player instead of creating another one.

1. **Pin:** while pinned, it intercepts mouse enter and leave events before YouTube receives them. YouTube believes the mouse is still over the video and keeps playing.
2. **Enlarge:** it changes only the player's position and size with CSS, without moving the player in the page.
3. **Control:** play, seek, volume and captions call functions provided by YouTube's player.
4. **Unpin:** it passes the withheld "mouse left" event to YouTube, which returns the page to normal.

| File | Role |
| --- | --- |
| `manifest.json` | Extension settings (Manifest V3) |
| `content.js` | Pinning, controls and shortcuts |
| `content.css` | Styles for the enlarged view and controls |
| `_locales/` | Extension name and description per language |
| `icons/` | Extension icons |

There is no build step and there are no dependencies. Edit a file, then reload the extension on `chrome://extensions`.

## Known limitations

- It depends on YouTube's page structure, so a YouTube redesign may break it.
- If playback fails, it unpins the video and asks you to reload the page.
- It was tested mainly on search results while signed out.

If something goes wrong, please open an [issue](https://github.com/shine-codestove/youtube-preview-pin/issues) with the video link and your Chrome version.

## License

Released under the [MIT License](LICENSE). You are free to use, modify and redistribute it as long as you keep the copyright and license notice.

The video in the demo is [Coffee Run](https://www.youtube.com/watch?v=PVGeM40dABA) by Blender Studio, used under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The MIT License does not cover it.

Copyright (c) 2026 [CODESTOVE](https://www.codestove.io)

---

PinView is an unofficial extension and is not affiliated with YouTube or Google. YouTube is a trademark of Google LLC.
