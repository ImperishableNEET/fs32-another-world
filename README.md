# Another World for Field Station 32

Build the DOS adapter locally with your own game files, then open **private/Another World.private.html**. It boots at the playable pool. **Hold Up to swim to the surface**, then hold **Right + Space** to run along the shore into the next room. The arrows move, Up also jumps, Down crouches and Space performs the contextual action. The footer can restart the pool or play the laboratory intro. Click **Enable sound** if the browser requires a gesture. Mount **private/Another World.private.fc32** in the standalone FS32 player to use the cartridge separately.

After enabling sound, use **Stereo reply** to compare the original tracker and effects in place through the FS32 mix. Stereo reply is on when you enable sound.

The local installation uses Interplay's DOS preview under its included personal, noncommercial license. The browser player embeds its files and works offline. Keep game-bearing cartridges and HTML private. The DOS license and README are inside the cartridge. The verification archive SHA-256 is `84631d1af62a6a4f50861fba740813773330a663498a3245ebea6b6afa68465a`. [DOS preview archive](https://www.dosgamesarchive.com/download/out-of-this-world)

## How it runs

The build reads MEMLIST.BIN, extracts the selected installation's banks and decodes the ByteKiller blocks with their checksums. FS32 boots native cartridge firmware, then its browser SDK runs the DOS bytecode interpreter. Up to 64 cooperative tasks share 256 signed 16-bit registers. Scene changes select script, shapes and palette resources. Four 320 × 200 indexed sheets occupy the FS32 display banks. The game emits clipped polygon spans, palette changes, page copies, and source-page reveals.

The sound path decodes signed 8-bit samples, loop points, period-based pitches and volume. Four channels handle effects and the original music modules. Music sync markers reach the script even when the browser's audio output is locked. Audio uses the FS32 mix bus.

Firefox verified surfacing from the pool, running across the bank and entering room 3 with keyboard input while measuring output audio. A separate accelerated-clock pass let the complete laboratory intro hand off to the pool through the DOS script. The DOS preview bounds the available parts. A retail playthrough, DOS text rendering, original-gamepad input and FPGA execution remain unverified or incomplete. The current cartridge consumes the draw-string opcode without painting text, which leaves lettering out of the laboratory screens. Keyboard controls and sampled/tracker output were tested. Standard-mapped gamepads use the D-pad or left stick and A; a physical controller was unavailable for verification. The FPGA would need a native VM interpreter and sample player.

## Build and verify

Clone [Field Station 32](https://github.com/ImperishableNEET/field-station-32) alongside this repository for the cartridge firmware and portable player builder. Set `FS32_STATION_DIR` to use a different checkout location. Supply your own unmodified DOS preview ZIP or installed bank directory. Use a separate output directory for each edition.

```
python dos.py path/to/ootwdemo.zip --out private
python test_dos_firefox.py
```

The Firefox test boots the standalone HTML, swims out of the pool with keyboard input, runs into the next room, samples the audio output, and checks intro animation and tracker playback.

## Original motion study

**Motion Study.html** contains original bytecode, shapes and colors. Use the arrow keys to fly the sail between two masts. A two-part foreground silhouette restores the landscape through the FS32 surface tag plane and leaves the gap untouched. **Light the near masts** remaps the restored mast pixels through the indexed shade table by default. Clear the checkbox to see the original color. The DOS interpreter uses the same masked page restore for its background-copy polygons. The accompanying **motion-study.fc32** mounts in FS32. Rebuild with `python build.py` and verify with `python test_firefox.py`.

An individual compatible scene can also be packaged from three unpacked resources.

```
python build.py --scene script.bin shapes.bin palette.bin --out my-scene.private.fc32
```

The standalone scene starts at byte zero. Shape addresses count pairs of bytes. Each palette contains sixteen big-endian RGB444 colors. [VM format reference](https://github.com/cyxx/another_js/blob/405adb391566093dd020da17c0fd60b69307bfd3/another.js) · [DOS resources and audio format reference](https://github.com/cyxx/rawgl)


## License

The FS32 interpreter, builders and original motion study are distributed under the [MIT license](LICENSE). The bundled station runtime and its dependencies carry their own notices in the portable HTML. DOS data remains under its original license.
