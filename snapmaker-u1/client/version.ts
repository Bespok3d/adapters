// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import jinniVersion from '../jinni/version.json'

// The jinni version lives in ONE place: version.json in the jinni dir. The device-side jinni reads it
// at runtime and the client bundles the same file, so the two halves can never drift. The build
// writes it into the package manifest from here, so there is no app-side constant to keep in sync.
export const JINNI_VERSION: string = jinniVersion.jinni_version
