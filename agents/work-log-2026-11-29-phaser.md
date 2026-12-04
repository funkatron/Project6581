# 2026-11-29 phaser / flanger

The master bus is now distortion, then a phaser or flanger, then the delay, with the compressor last. The compressor control stays at the top of the FX tab. The new block is under the delay, and turning it on keeps its rows in place so the other effects do not move.

Phaser mode is four all-pass stages. Flanger mode is a short delay around 4 ms. Stereo, off by default, runs the right side a half-cycle behind the left. Feedback reaches a loop gain of 1.5 and a tanh clip holds the scream. Dry stays full. Bypass is a dry wire. Schema stays v6 and a missing phaser block loads bypassed.

Checked in the browser at 1200px and 390px: the block sits under the delay, toggling it does not move the compressor, distortion, or delay, and the phone panel stays inside the screen. Audio was not heard here because the reSIDfp wasm artifact is not in this checkout. iPad listening is still open.
