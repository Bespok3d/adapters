// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// The bundle's entry: the app loads this in its sandbox, and the client answers the steps it is asked for.
import { serveAdapter } from '@bespok3d/contract/adapter-sdk'

import { SNAPMAKER_U1_CLIENT } from './adapter-client'

serveAdapter(SNAPMAKER_U1_CLIENT)
