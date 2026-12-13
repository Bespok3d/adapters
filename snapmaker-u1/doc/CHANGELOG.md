# Changelog

## 1.2.0

The Snapmaker U1 now comes as one package. The app downloads it like a plugin, and it carries both
halves: the steps that set Bespok3d up on the printer, and the printer half that used to ship on its
own. A U1 update no longer needs a new app. Up to 0.3.0 below, this was the changelog of that
printer half.

Setting Bespok3d up again from the computer that first set it up no longer turns that computer from
the printer's admin into a plain user.

The app now makes sure it is still talking to your U1 before it sends a password. It keeps the SSH
key the printer shows while Bespok3d is set up, and refuses a later connection that shows another
key. A firmware update or a factory reset gives the printer a new key: run Recover and the app keeps
the new one. Setting up and Recover work as before.

A plugin can now ask for its service to run as a less powerful user than root, for example the user
Klipper runs as. The U1 tells the daemon which of these users it has, and starts the service as that
user, with that user's home folder as its home. Plugins that ask for nothing still run as root, as
before.

A plugin that asks for the web, service or nobody kind of user can no longer end up running as
root. If a printer's adapter pairs one of them with root, that printer says it cannot run the
plugin's service, and the plugin is not installed there. The U1 never did this, so nothing changes
on it.

The Bespok3d folder on the printer now belongs to root, as the system folders do. Before, setting
Bespok3d up gave the whole folder to the user Klipper runs as, so anything running as that user could
change what root starts. Printers set up earlier are fixed at every start and when Bespok3d is set up
again after a firmware update, once the printer runs a Bespok3d daemon that brings this fix. The log
folder Bespok3d's Klipper add-ons write to stays with Klipper.

The package no longer carries a second list of its step names. The app shows the names from the
step list, as it always did, so nothing changes on screen.

This version also brings everything listed under 0.3.0, which was never released on its own.

The check that a release tag carries the same version as the adapter is now tested in this repo,
next to the script itself. Nothing changes on the printer.

The adapter guides now point to the Bespok3d Discord, where Botspok3d answers questions.

The adapter is built against the same published release of the rules the app uses to talk to it.
Nothing changes on the printer.

The adapter is now built by the builder release that knows adapter packages. Nothing changes on the
printer.

The adapter is now built by a builder release that installs faster in the release pipeline, because it
no longer pulls in the builder's own test tools. Nothing changes on the printer.

The bundler that builds the adapter package moved to a release the test tools support, so the
adapter's tools no longer disagree on which one to use. The built package is the same byte for byte.
Nothing changes on the printer.

The adapter's computer half is now checked in this repo the same way the app checks it: types, the
app's code rules, its tests, and the rules the app applies to the adapter's description. A new
adapter added to this repo gets the same checks with no extra setup. Nothing changes on the printer.

The repo's checks now run on their own, from any folder: they fetch the one daemon version the
adapter is checked against, instead of using whatever daemon copy sits next to the repo. A check
also catches a test device path the adapter does not declare. Nothing changes on the printer.

The release now builds whichever adapter its tag names, so a second adapter in this repo releases
with no change to the release setup. Nothing changes on the printer.

The release and the pull-request check now build the adapter's description the same way, from one
script, and a test fails if the release stops using it. The tests for the daemon's startup script
moved to the daemon, where that script lives. Nothing changes on the printer.

The publishing guide now says how an adapter reaches users today: one signed package, picked up by
the app without an app release.

A release of an adapter with no manifest.json now stops with one line saying the file is missing,
instead of a crash report.

The guide to writing an adapter's client now describes the client as the app runs it today: the steps
it serves, the facts it declares for the manifest, and the steps the app asks for by name.

## 0.3.0

A plugin can now add a small module to the printer's web interface. The printer says it can take
these modules, and each one has its own place on the printer.

Nothing changes on the U1. The printer half now tells Bespok3d where the printer's start-up scripts
go, so Bespok3d can also run plugins on printers that start their services another way.

When a plugin puts a file in a folder that does not exist yet, the printer now gives each new folder
the same owner as the folder it sits in. Before, the new folders belonged to root only, so Moonraker
could not see the plugin's files in them.

Switching Bespok3d off, or removing it from the printer, left an empty line in the printer's own
settings files, where Bespok3d had added itself: one in printer.cfg, one in printer_v2.cfg on the
newer mainboard, and one at the end of moonraker.conf. That empty line now goes too, so the files
go back to how they were.

Removing a plugin that adds its own code to Klipper or Moonraker left a small compiled copy of that
code behind in the printer's own Klipper or Moonraker folders. It did nothing, since the code it
came from was gone, but those folders should be left as they shipped. Removing the plugin now
takes that copy away too.

Removing Bespok3d left its settings folder in the printer's config folder, with two empty files
Bespok3d had made there. Those two files now go, and the folder too when nothing else is in it.
Plugin data and your own config files there stay, unless you choose to remove settings and data
along with Bespok3d: the printer can now take the whole folder away, once the app and the
printer's Bespok3d service offer that choice.

## 0.2.0

When the screen wakes up black and only a restart brings it back, the printer now notices and says
it needs a restart.

A printer on a cable, through a USB Ethernet adapter, whose Wi-Fi could not connect had its Wi-Fi
restarted by Bespok3d every 30 seconds for as long as it ran. Each restart also made the printer
drop its cloud connection and connect again, more than a hundred times an hour. Bespok3d now
leaves the Wi-Fi alone while the printer is online another way, and while every Wi-Fi network
saved on it is switched off. A printer that has only its Wi-Fi still gets it back as before.

A Wi-Fi network forgotten on the printer's screen came back within 30 seconds: Bespok3d took the
lost connection for a fault and put the network back. The printer now reads the screen's own log,
and when the screen says the network was forgotten, Bespok3d leaves the Wi-Fi alone, after a
restart too, until a network is saved again. A firmware update that clears the Wi-Fi is still
healed as before. If the printer is switched off within 30 seconds of the forget, the network
comes back once.

A printer on firmware 2.0 lost its Bespok3d plugins after every reboot, and "Put it back" never
stuck. On every boot that firmware puts back its own saved copy of the printer and Moonraker
settings, and that copy did not know about Bespok3d. "Put it back" now adds Bespok3d to that copy
too, and switching Bespok3d off takes it out of both. A printer that already had Bespok3d shows the
banner once, and "Put it back" then fixes it for good. Printers on other firmware work as before.
Thanks to olavgm.

A printer on the newer mainboard loaded no Bespok3d plugins. That board starts Klipper from its
own settings file, and Bespok3d was never added there. Bespok3d is now added to that file too, and
to the copy the firmware puts back on every boot. A printer that already had Bespok3d shows the
banner once, and "Put it back" then fixes it.

When the printer lost its Wi-Fi, Bespok3d put back the network saved on the screen, and that could
replace the network Bespok3d keeps. The kept network now stays, and if the screen's network
cannot be put back, the printer says so in its log. If restarting the Wi-Fi fails, the printer
now says so in its log and tries again 30 seconds later. Before, some failures made it stop trying
until the printer was restarted.

A Wi-Fi network changed on the printer's screen after Bespok3d was set up was lost after a firmware
update. Saving it on the screen stopped the printer from keeping it where updates do not reach. The
printer now notices within 30 seconds and keeps the network there again. When the printer loses
its Wi-Fi, it goes back to that kept network instead of overwriting it with an older one. If
keeping the network fails, the printer says so in its own log line.

After a restart the screen could show Wi-Fi off while the printer was connected. When that happens,
the printer now restarts the screen app once, and the screen shows Wi-Fi on.

When a plugin stopped Klipper from starting, Bespok3d sometimes failed to notice which plugin it
was, so it did not switch that plugin off and the printer stayed stopped. On firmware 2.1 it was
reading an old Klipper log that the printer no longer writes. It now reads the log the running
Klipper and Moonraker really write, starts from the error Klipper itself reports, and never trusts
an old log. When a plugin's code made Klipper's own code fail, Bespok3d now still finds the plugin,
instead of looking only at the last file in the error.

When Klipper had stopped, the printer waited about 25 seconds before saying so, at every check.
It now says so at once, and while Klipper is still starting it checks every second, so a plugin
that stops Klipper is switched off within seconds.

## 0.1.11

Nothing changes on the printer. This release is what lets the store show what each version of the
printer half changed, which it could not do before.

## 0.1.10

The printer stops asking to be switched off and on again because its screen had gone to sleep. It
reports a screen that only a power cycle will bring back when it can tell a sleeping panel from a
dead one, and says nothing when it cannot, so the app offers a power cycle only where one is really
needed.

This is the first version of the printer half released as its own package, so it is where this
changelog starts. What came before it is in the repository history.
