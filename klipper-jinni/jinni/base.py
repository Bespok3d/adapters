# SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
"""The base Jinni tier: a generic linux box, composed from the concern facets.

The jinni interface spans five concerns, one facet module each: the filesystem `layout` contract,
the install-intent `realization` (placement / restart / service scripts), the init system's own
`services` (where a boot script is registered and how it is driven), the reported target `facts`,
and the live `probing` (reachability, print state, the permission gate). This tier wires
them together (so the daemon talks to one flat object), guarantees the core path variables by
construction, and assembles the reports the daemon relays. It makes no klipper assumptions; the
klipper tier (`jinni/klipper.py`) overrides the facets that talk to Klipper/Moonraker.
"""
from abc import ABC

from protocol import DeviceHealth

from . import inspection, installed
from .actuation import Actuation
from .device_files import DeviceFiles
from .facts import Facts
from .integration import Integration
from .layout import Layout
from .oom_probe import OomProbe
from .probing import Probing
from .realization import Realization
from .reboot_needs import RebootNeeds
from .runas import MANAGED_SERVICE_FLAG, Runas
from .services import Services
from .wiring import Wiring


class Jinni(
    Runas, Layout, Realization, Services, Actuation, Wiring, DeviceFiles, Integration, Facts,
    Probing, OomProbe, RebootNeeds, ABC,
):
    id: str = "generic"

    def installed_plugins(self) -> dict[str, str]:
        return installed.list_installed(self._plugin_root())

    def deactivated_plugins(self) -> list[str]:
        return installed.list_deactivated(self._plugin_root())

    def inspect(self) -> dict:
        open_ports = [
            port for port in sorted(self._candidate_ports()) if self.port_listening(port)
        ]
        active, state = self.print_active()
        return {
            "open_ports": open_ports,
            "endpoints": inspection.visible_endpoints(self._plugin_root(), open_ports),
            "print_active": active,
            "state": state,
        }

    def diagnose(self) -> dict:
        return {
            "web": self.port_listening(inspection.HTTP_PORT),
            "daemon": self.port_listening(inspection.DAEMON_PORT),
        }

    def health(self) -> DeviceHealth:
        """A generic box declares no critical services, so it is vacuously healthy; a printer tier
        overrides this to probe its real services. The daemon asks the loaded jinni for the verdict
        without knowing which tier answered, so the seam never narrows to a klipper printer."""
        return DeviceHealth(services={})

    def capability_flags(self) -> set[str]:
        """A jinni that runs managed services advertises the runas classes it maps, so a device
        jinni cannot map a class and forget to tell the daemon. One that runs none advertises no
        class, since it would promise a user no service ever starts as."""
        mechanisms = self.mechanism_flags()
        if MANAGED_SERVICE_FLAG not in mechanisms:
            return mechanisms
        return mechanisms | self.runas_flags()

    def capabilities(self) -> dict:
        """The target facts the daemon relays. A custom jinni may extend this."""
        return {
            "adapter": self.id,
            "hardware": self.hardware(),
            "installed": self.installed_plugins(),
            "deactivated": self.deactivated_plugins(),
            "firmware_version": self.firmware_version(),
            "arch": self.arch(),
            "board_class": self.board_class(),
            "kernel": self._kernel_facts(),
            "jinni_version": self.version(),
            "capability_flags": sorted(self.capability_flags()),
            "preferred_registries": self.preferred_registries(),
            "endpoints": self.inspect()["endpoints"],
        }

    def _kernel_facts(self) -> dict[str, str]:
        """The running kernel's identity from modinfo (release + version magic), the ground truth a
        kernel-module plugin builds against. The release is the first field of the magic, so both
        come from the one authoritative read; 'unknown' when the box reports no magic."""
        vermagic = self.kernel_vermagic()
        release = vermagic.split()[0] if vermagic and vermagic != "unknown" else "unknown"
        return {"release": release, "vermagic": vermagic}

    def variant_facts(self) -> dict[str, str]:
        """The facts the variant engine matches a manifest's `when` against, kept apart from the
        full capabilities report so an install can read them without the port scan `inspect()`."""
        return {
            "adapter": self.id,
            "firmware_version": self.firmware_version(),
            "arch": self.arch(),
            "board_class": self.board_class(),
            "kernel_release": self.kernel_release(),
            "vermagic": self.kernel_vermagic(),
        }
