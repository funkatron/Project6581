SID Audio Lab · iPad test build

Unzip on a computer connected to the same trusted network as the iPad.
From the extracted directory, run python3 -m http.server 8765.
In iPad Safari, open http://COMPUTER-LAN-IP:8765/ and tap Lab after FX.
Choose Open demo or open a single-chip PAL PSID file.
Try Find instruments, Audition on keyboard and Use on keyboard.
This build auditions the first 20 seconds of a single-chip PAL PSID subtune.

Corresponding source and build scripts:
https://github.com/funkatron/Project6581/tree/f6f1324f65929e9e6453d9e2edcfd17fdf6df7d6
libsidplayfp v2.14.0 and libresidfp v1.1.2 are GPL-2.0-or-later.
