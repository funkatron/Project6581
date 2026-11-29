# 2026-11-29 keys and drums insert buses

Both keeps today's chain: the mixed SID output runs through distortion, the phaser, and the delay, and the compressor is last. Split gives SID 1–3 (keys) and SID 4–6 (drums) their own copy of that chain. The two meet in front of the same compressor. A bypassed split bus is a straight wire, so its waveshaper and sweep stay out of the graph.

The native mix still writes the same stereo buffer. It also writes a keys stem and a drums stem, each divided by six. The worklet keeps output 0 as the mix and adds the stems on outputs 1 and 2. Until those exports exist, Split keeps playing the Both path.

The FX tab keeps one set of knobs. Both / Keys / Drums sits in the Master FX header. The first split copies the chain you were hearing onto both buses. After that, each bus remembers its own inserts. The compressor always edits the shared compressor.

Checked in the browser at 1200px and 390px: switching buses does not move the compressor, distortion, delay, or phaser, and the selector stays inside the panel. Audio was not heard here. iPad listening is still open.
