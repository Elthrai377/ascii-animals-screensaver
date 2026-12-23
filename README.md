# ASCII Animals Screensaver

A screensaver for the GNOME desktop environment: eighteen pixel and ASCII
animals, each in its own scenery, behind a clock and the date.

<img src="docs/screenshots/saver.jpeg" alt="The screensaver: pixel jellyfish rising behind the clock and the date" width="800" />

The animals come from the
[ASCII Animals New Tab](https://github.com/Elthrai377/Ascii-Animals-extension#gallery)
extension, where all of them can be previewed. It is a fork of the
[original extension](https://github.com/Pawan-webdeveloper/Ascii-Animals-extension)
by Pawan-webdeveloper.

## Installation

1. Download the `.deb` file from the
   [latest release](https://github.com/Elthrai377/ascii-animals-screensaver/releases/latest).
2. In the folder that contains it, run:
   ```bash
   sudo apt install ./ascii-animals-screensaver_*_all.deb
   ```
3. Open **ASCII Animals Screensaver** from the applications menu once. The
   screensaver then starts automatically at each login.

To update, install the new `.deb` file in the same way. To uninstall, run
`sudo apt remove ascii-animals-screensaver`.

| System | Status |
| --- | --- |
| Debian 13 with GNOME | Tested |
| Ubuntu 24.04 with GNOME | Installation verified; not tested in a desktop session |
| Other desktop environments | Can be installed; automatic start is not supported |

## Usage

The screensaver appears after three minutes of inactivity and closes on any key,
click or mouse movement. It does not appear while a video is playing or while the
session is locked.

<img src="docs/screenshots/settings.jpeg" alt="The settings window, with the animal menu open on the left and the settings on the right" width="800" />

The application sets the delay, the animal (chosen or random), the clock, the
language (English or French) and the appearance. In this window, clicking empty
space triggers the animal's interaction.

- GNOME turns the screen off after five minutes by default (**Settings › Power ›
  Screen Blank**). The delay must be shorter, or the screensaver never appears.
- The screensaver does not lock the session. Locking remains handled by GNOME.
- If the animation is slow, increase **Cell size**.

## License

[MIT](LICENSE). Original code © 2026 Pawan-webdeveloper; adaptation © 2026
Elthrai377. [Geist and Geist Mono](https://vercel.com/font) are © Vercel, under
the SIL Open Font License 1.1.
