# Snapmaker U1

Bespok3d on a Snapmaker U1, on the printer's own stock firmware. No custom firmware is flashed.

## What it does

- **Sets Bespok3d up on the printer.** The app logs in over SSH as root, with the password the U1
  ships with, and installs Bespok3d beside the stock system. The printer restarts once on the way.
- **Keeps it running.** Bespok3d starts with the printer, survives a restart, and after a firmware
  update the app offers to put it back with one click.
- **Switches it off and on.** Switching Bespok3d off stops it starting with the printer; switching
  it back on brings it back with your plugins.
- **Takes it off.** Removing Bespok3d deletes everything it put on the printer.

It also carries the printer half: a small process on the printer that knows the U1's board, its
services and its Wi-Fi, so plugins can be installed and kept healthy.

## Before you start

- The printer must be idle. Bespok3d refuses to set up while a print is running.
- The printer and the computer must be on the same network.

## Source

The code lives at <https://github.com/Bespok3d/adapters>, in the `snapmaker-u1` directory.
