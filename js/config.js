/* ============================================================
   Pokémon Photobooth — configuration
   Edit this file to change the event name, add Pokémon or frames.
   ============================================================ */

window.BOOTH_CONFIG = {
  // Landing page title / subtitle
  title: 'Polaroid Photobooth',
  titleBadge: '(Free!)',
  subtitle: 'Take 3 photos with your favourite Pokemon!',

  // Small text printed under the date on the polaroid
  eventName: 'EOY',

  // Countdown (seconds) before each shot, and number of shots per session
  countdownSeconds: 5,
  shotsPerSession: 3,

  // How long (ms) the video freezes on each captured shot
  shotHoldMs: 1500,
  // How long (ms) the captured shot stays on screen before moving to the film strip
  shotPreviewMs: 1000,

  // Label on the review-screen print button; the print file is a plain 3:4 photo
  // (camera + Pokémon, no frame) added to the share alongside everything else.
  printLabel: 'Print +$6',
  printSub: 'Take a real polaroid home :)',      // small line under the Print button; '' to hide
  printWidth: 1200,            // 3:4 -> 1200 x 1600

  // Shown on the review screen after AirDrop / Print
  shareDoneText: 'Your photo has been shared!',
  printDoneText: 'Your photo is being printed!',

  // Thank-you screen shown after "Back to Home" (tap or wait to dismiss)
  thanks: {
    title: 'Thank you!!',
    kaomoji: ':D',                 // drawn in a system font so it renders properly
    body: 'Feel free to look around the booth for more hidden gems hehe >:D',
    ms: 6000,
  },

  // Subtle chromatic aberration on the captured photo (camera + Pokémon only, not the frame)
  chromatic: {
    enabled: true,
    amount: 0.004,             // max red/blue shift at the image edge, as a fraction of width (0.004 ≈ 5 px on 1200)
  },

  // Mirror the camera like a selfie (preview AND final photo)
  mirror: true,

  // Output sizes
  photoWidth: 1332,            // polaroid PNG/JPEG width  (frame is 444x683 -> x3)
  videoWidth: 1080,            // 9:16 video
  videoHeight: 1920,
  videoFps: 30,

  // Background image behind the polaroid in both videos (9:16, cover-fit). null = flat light grey
  videoBackground: 'assets/video-bg.png',

  // Session video: frames are captured during the shoot and rendered afterwards
  video: {
    speed: 2,                  // playback speed of the shoot footage
    captureFps: 15,            // frames grabbed per second during the shoot (×speed ≈ playback fps)
    captureWidth: 360,         // size of the captured frames (3:4)
    flashMs: 320,              // white flash length before each freeze
    bitrate: 4_000_000,        // H.264 bitrate (lower = less encoder work, smaller file)
  },

  // GIF-style loop video: the finished shots cycling 1 → 2 → 3 → 1 …
  loop: {
    enabled: true,
    totalSeconds: 15,          // length of the loop video
    perShotMs: 500,            // how long each shot stays on screen before switching
    fps: 24,                   // lower fps = faster render (the loop has no motion, so 24 is plenty)
    scale: 0.667,              // render at 720x1280 instead of 1080x1920 — stills don't need more
    bitrate: 2_500_000,
  },

  // Watermark stamp placement (bottom-right of the polaroid). The image itself is set per frame.
  stamp: {
    src: 'assets/stamp.png',   // fallback if a frame has no `stamp`
    cx: 0.77,                  // centre, as a fraction of frame width
    cy: 0.85,                  // centre, as a fraction of frame height
    width: 0.32,               // width, as a fraction of frame width
    rotateDeg: -5,
    shadow: { blur: 0.012, offsetY: 0.006, color: 'rgba(0,0,0,0.35)' }, // fractions of frame width
  },

  // Date + event text (fractions of frame width/height)
  text: {
    x: 0.075,
    dateY: 0.905,              // baseline of the big date
    dateSize: 0.135,           // font size as fraction of frame height
    dateRotateDeg: 3.5,        // tilt, right side lower
    eventY: 0.935,             // baseline of the small event name (tucked right under the date)
    eventSize: 0.03,
    color: '#111111',          // fallback if a frame has no `textColor`
  },

  // Polaroid frames. `window` = where the photo sits (fractions of the frame image).
  // Measured from the transparent cut-out of the PNG.
  frames: [
    {
      id: 'classic',
      name: 'Classic',
      src: 'assets/frames/classic.png',
      aspect: 444 / 683,
      // Slightly larger than the cut-out (≈8px bleed, more at the top) so the
      // frame's soft inner edge always covers the photo — no gaps.
      window: { x: 36 / 444, y: 56 / 683, w: 371 / 444, h: 502 / 683 },
      textColor: '#111111',      // date + event name
      stamp: 'assets/stamp.png', // watermark for this frame
    },
    {
      id: 'ghost',
      name: 'Ghost',
      src: 'assets/frames/ghost.png',
      aspect: 444 / 683,
      window: { x: 36 / 444, y: 56 / 683, w: 371 / 444, h: 502 / 683 },
      textColor: '#ffffff',
      stamp: 'assets/stamp-ghost.png',
    },
  ],

  // Pokémon. `overlay` sits inside the photo window above the camera;
  // `guide` is an optional pose guide (shown on screen only, never in the output).
  // Multiple Pokémon per photo. Each layout entry: cx = horizontal centre (0–1 of the
  // window width), w = overlay width as a fraction of the window width. Overlays are
  // bottom-anchored and drawn in array order (later = in front).
  party: {
    max: 3,
    layouts: {
      1: [{ cx: 0.50, w: 1.00 }],
      2: [{ cx: 0.27, w: 0.78 }, { cx: 0.73, w: 0.78 }],
      3: [{ cx: 0.18, w: 0.66 }, { cx: 0.82, w: 0.66 }, { cx: 0.50, w: 0.70 }],
    },
  },

  pokemon: [
    {
      id: 'oshawott',
      name: 'Oshawott',
      icon: 'assets/pokemon/oshawott-icon.png',
      overlay: 'assets/pokemon/oshawott.png',
      guide: 'assets/pokemon/oshawott-guide.png',
    },
    {
      id: 'eevee',
      name: 'Eevee',
      icon: 'assets/pokemon/eevee-icon.png',
      overlay: 'assets/pokemon/eevee.png',
      guide: 'assets/pokemon/eevee-guide.png',
    },
    {
      id: 'mimikyu',
      name: 'Mimikyu',
      icon: 'assets/pokemon/mimikyu-icon.png',
      overlay: 'assets/pokemon/mimikyu.png',
      guide: null,               // no pose guide yet
    },
    {
      id: 'maushold',
      name: 'Maushold',
      icon: 'assets/pokemon/maushold-icon.png',
      overlay: 'assets/pokemon/maushold.png',
      guide: null,               // no pose guide yet
    },
    {
      id: 'rowlet',
      name: 'Rowlet',
      icon: 'assets/pokemon/rowlet-icon.png',
      overlay: 'assets/pokemon/rowlet.png',
      guide: null,               // no pose guide yet
    },
    {
      id: 'tinkaton',
      name: 'Tinkaton',
      icon: 'assets/pokemon/tinkaton-icon.png',
      overlay: 'assets/pokemon/tinkaton frame.png',
      guide: null,               // no pose guide yet
    },
    {
      id: 'wooper',
      name: 'Wooper',
      icon: 'assets/pokemon/wooper-icon.png',
      overlay: 'assets/pokemon/wooper.png',
      guide: null,               // no pose guide yet
    },
    {
      id: 'psyduck',
      name: 'Psyduck',
      icon: 'assets/pokemon/psyduck-icon.png',
      overlay: 'assets/pokemon/psyduck.png',
      guide: null,               // no pose guide yet
    },
    {
      id: 'gengar',
      name: 'Gengar',
      icon: 'assets/pokemon/gengar-icon.png',
      overlay: 'assets/pokemon/gengar.png',
      guide: null,               // no pose guide yet
    },
  ],
};
