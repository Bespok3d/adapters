# SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
"""The U1's own users behind the runas classes a klipper printer does not already cover.

Read from the U1 firmware's /etc/passwd: nginx runs as `www-data`, `daemon` is the stock system
service account, and `nobody` is the unprivileged account. `klipper` and `default` are not here:
the klipper tier maps them to the user that runs Klipper (`RUNTIME_USER`, in paths.json).
"""
U1_FIXED_USERS = {
    "web": "www-data",
    "service": "daemon",
    "unprivileged": "nobody",
    "guest": "nobody",
    "nobody": "nobody",
}
