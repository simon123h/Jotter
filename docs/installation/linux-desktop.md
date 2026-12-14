# Setup Guide for Linux Desktop

> [!TIP]
> **Easiest option (AppImage):** Download `Jotter-<version>-x86_64.AppImage` from [GitHub Releases](https://github.com/simon123h/Jotter/releases), make it executable (`chmod +x Jotter-*.AppImage`), and double-click it to launch Jotter in your browser — no Python or `pipx` setup required.

*Contributed by [@davi-jorge-art](https://github.com/davi-jorge-art) in [issue #206](https://github.com/simon123h/Jotter/issues/206) (tested on Debian 13 with KDE Plasma).*

This guide documents installing Jotter on a Linux desktop, creating desktop launchers, stopping the background server, customizing icons, and synchronizing your vault.

## 1. Prerequisites

Jotter is installed using `pipx`, which keeps the application isolated from the system Python installation.

Check Python:

```bash
python3 --version
```

Install `pipx` (on Debian/Ubuntu; use your distro's package manager on Fedora, Arch, etc.):

```bash
sudo apt update
sudo apt install pipx
```

Check the installation:

```bash
pipx --version
```

## 2. Install Jotter

```bash
pipx install jotter-app
```

Check the installed package and executable:

```bash
pipx list
which jotter
```

Typically, the executable is at `~/.local/bin/jotter`.

## 3. Run Jotter

Start the application:

```bash
jotter
```

Alternatively:

```bash
pipx run jotter-app
```

The local server runs at `http://127.0.0.1:58271`. Open this address in your browser (e.g. Firefox). The terminal must remain open when running Jotter directly from the terminal; press `Ctrl+C` to stop a foreground instance.

- Default vault location: `~/.config/jotter/tasks`
- Log file: `~/.cache/jotter/jotter.log`

## 4. Create the startup script

This script starts the Jotter server in the background (if not already running) and opens Firefox automatically.

```bash
mkdir -p ~/.local/bin
nano ~/.local/bin/start-jotter.sh
```

Contents:

```bash
#!/bin/bash

if ! curl -s http://127.0.0.1:58271 >/dev/null; then
    jotter > ~/.cache/jotter/launcher.log 2>&1 &
fi

for i in {1..30}; do
    if curl -s http://127.0.0.1:58271 >/dev/null; then
        break
    fi
    sleep 1
done

firefox http://127.0.0.1:58271
```

Make it executable:

```bash
chmod +x ~/.local/bin/start-jotter.sh
```

## 5. Find the actual Desktop directory

Do not assume that the directory is named `Desktop` (on localized systems it may be translated, e.g. `Área de trabalho`).

Run:

```bash
xdg-user-dir DESKTOP
```

Create the directory if it does not exist:

```bash
mkdir -p "$(xdg-user-dir DESKTOP)"
```

## 6. Create the Jotter desktop launcher

```bash
nano "$(xdg-user-dir DESKTOP)/Jotter.desktop"
```

Contents (replace `$HOME` with your actual home directory path, e.g. `/home/youruser`, since `.desktop` `Exec=` does not expand `$HOME`):

```ini
[Desktop Entry]
Type=Application
Name=Jotter
Comment=Task manager
Exec=/home/YOUR_USER/.local/bin/start-jotter.sh
Icon=accessories-text-editor
Terminal=false
Categories=Office;
```

Make the launcher executable:

```bash
chmod +x "$(xdg-user-dir DESKTOP)/Jotter.desktop"
```

If KDE asks for permission, right-click the icon and select **Allow Launching**.

## 7. Create the shutdown script

```bash
nano ~/.local/bin/stop-jotter.sh
```

Contents (replace `YOUR_USER` with your username):

```bash
#!/bin/bash
pkill -f '^/home/YOUR_USER/.local/share/pipx/venvs/jotter-app/bin/python /home/YOUR_USER/.local/bin/jotter$'
```

Make it executable:

```bash
chmod +x ~/.local/bin/stop-jotter.sh
```

## 8. Create the shutdown desktop launcher

```bash
nano "$(xdg-user-dir DESKTOP)/Stop Jotter.desktop"
```

Contents (replace `YOUR_USER` with your username):

```ini
[Desktop Entry]
Type=Application
Name=Stop Jotter
Comment=Stop the Jotter server
Exec=/home/YOUR_USER/.local/bin/stop-jotter.sh
Icon=process-stop
Terminal=false
Categories=Office;
```

Make it executable:

```bash
chmod +x "$(xdg-user-dir DESKTOP)/Stop Jotter.desktop"
```

If necessary, right-click the icon and select **Allow Launching**. This launcher stops the Jotter server (it does not close Firefox).

## 9. Change desktop icons (KDE Plasma)

1. Right-click the desktop launcher and select **Properties**.
2. Click the current icon and choose another icon from the KDE icon library (for example `accessories-text-editor`, `view-calendar`, `application-exit`, `window-close`, or `process-stop`), or download `icon.svg` from [assets/icon](https://github.com/simon123h/Jotter/tree/main/assets/icon).
3. Click **Apply** or **OK**.

## Synchronization

The default Jotter vault is located at `~/.config/jotter/tasks`. This is the folder to share when configuring Syncthing synchronization between Debian and Android.

## Optional: Auto-start on login (`systemd --user`)

If you prefer Jotter to run continuously in the background from login (instead of using the start/stop desktop launchers), create `~/.config/systemd/user/jotter.service`:

```ini
[Unit]
Description=Jotter task manager
After=network.target

[Service]
ExecStart=%h/.local/bin/jotter
Restart=on-failure

[Install]
WantedBy=default.target
```

Then enable and start it:

```bash
systemctl --user daemon-reload
systemctl --user enable --now jotter.service
```

You can now open `http://127.0.0.1:58271` in your browser anytime.

