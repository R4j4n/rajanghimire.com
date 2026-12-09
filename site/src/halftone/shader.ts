/**
 * The whole page background is this one fragment shader.
 *
 * It draws two things through the same halftone screen:
 *
 *   1. The paper. Sections marked `data-paper` are white; the rest are black.
 *      The edge between them is not a line but a ramp of coverage, so the
 *      screen turns it into dots that grow until they close up.
 *
 *   2. The portrait. `uTone` is a continuous-tone reconstruction of the three
 *      halftone prints — R holds white-ink coverage for a black ground, G holds
 *      black-ink coverage for a white ground, so the figure reads as a positive
 *      on either paper.
 *
 * Output is strictly ink or no ink (plus one pixel of antialiasing). Every
 * grey is made of dots. The three screens — dot, line, square — are blended as
 * threshold fields *before* the cut, so moving between them is a morph of the
 * shapes, never a cross-fade through grey.
 *
 * The line screen is the engraving: concentric rules whose weight carries the
 * tone and whose path is pushed out of true by `uForm`, a heavily blurred
 * height map of the figure. Everything that moves in it moves the *rules* —
 * where they run, how far along they have been drawn — never their opacity:
 *
 *   · uDraw    each rule is stroked in along its arc, like a pen plotter;
 *   · uRelief  how far the form bends the rules, flat to embossed;
 *   · pointer  parts the rules like strings and sends a wobble down them;
 *   · clicks   travel outward as a displacement wave.
 */

export const VERT = /* glsl */ `
attribute vec2 aPos;
void main() {
    gl_Position = vec4(aPos, 0.0, 1.0);
}
`

export const FRAG = /* glsl */ `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif

uniform vec2 uRes;          // drawing buffer, px
uniform float uDpr;
uniform sampler2D uTone;
uniform vec4 uRect;         // portrait: x, y (from the top), w, h — px
uniform float uCell;        // screen pitch, px
uniform vec2 uRot;          // cos, sin of the screen angle
uniform vec2 uShift;        // lattice phase, in cells
uniform vec3 uMode;         // dot, line, square — sums to 1
uniform float uGain;
uniform float uGamma;
uniform float uTime;
uniform float uLinePhase;
uniform vec2 uBands[6];     // white paper: top, bottom — px from the top
uniform float uRamp;        // height of a paper edge, px
uniform vec3 uPointer;      // x, y, strength
uniform float uPointerR;
uniform vec4 uRipples[3];   // x, y, age (s), amplitude
uniform sampler2D uForm;    // R: wide dome of the silhouette, G: soft tone, B: soft silhouette
uniform float uDraw;        // 0..1 — how much of the engraving has been stroked in
uniform float uRelief;      // 0..1 — how far the form bends the rules
uniform float uLineTurn;    // whole turns of the line phase, so a rule keeps its number
uniform float uTouch;       // 0..1 — is there a pointer to part the rules
uniform float uFoot;        // 0..1 — vignette the rules toward the foot of the figure

// Left behind by cover() for the line screen, which composes its own tone
// from the parts: paper, figure on black, figure on white, disturbance.
float gPaper;
float gLum;
float gInk;
float gPush;
float gRing;

float hash(float n) {
    return fract(sin(n * 12.9898 + 4.1414) * 43758.5453);
}

// Noise floor: without it JPEG crumbs in the empty ground become specks.
float settle(float c) {
    return clamp((c - 0.02) / 0.96, 0.0, 1.0);
}

float paper(vec2 q) {
    // The edge is not ruled straight — it drifts, slowly.
    float x = q.x / uDpr;
    float wob = (sin(x * 0.0031 + uTime * 0.4) + 0.5 * sin(x * 0.0083 - uTime * 0.27)) * uRamp * 0.1;
    float y = q.y + wob;
    float w = 0.0;
    for (int i = 0; i < 6; i++) {
        vec2 b = uBands[i];
        float a = clamp((y - b.x) / uRamp + 0.5, 0.0, 1.0) * clamp((b.y - y) / uRamp + 0.5, 0.0, 1.0);
        w = max(w, a);
    }
    return w;
}

// Coverage of white ink wanted at q, 0..1.
float cover(vec2 q) {
    float pa = paper(q);

    vec2 uv = (q - uRect.xy) / uRect.zw;
    vec3 t = texture2D(uTone, clamp(uv, 0.0, 1.0)).rgb;
    float inside = step(0.0, uv.x) * step(uv.x, 1.0) * step(0.0, uv.y) * step(uv.y, 1.0);
    // The source prints are cropped hard on the left and at the bottom; let
    // the figure run out into smaller and smaller dots instead of a cut.
    float fade = inside * smoothstep(0.0, 0.1, uv.x) * (1.0 - smoothstep(0.9, 1.0, uv.y)) * uGain;
    float breathe = 1.0 + 0.05 * sin(uv.y * 9.0 - uTime * 0.8);

    float lum = pow(t.r, uGamma) * breathe * fade;
    float ink = t.g * fade;

    // Pointer and clicks push the paper toward its opposite.
    float e = uPointer.z * (1.0 - smoothstep(0.0, 1.0, length(q - uPointer.xy) / uPointerR));
    float rings = 0.0;
    for (int i = 0; i < 3; i++) {
        vec4 r = uRipples[i];
        float front = r.z * 620.0 * uDpr;
        float width = (26.0 + r.z * 70.0) * uDpr;
        float ring = (length(q - r.xy) - front) / width;
        rings += r.w * exp(-ring * ring) * exp(-r.z * 1.7);
    }
    e += rings;

    gPaper = pa;
    gLum = lum;
    gInk = ink;
    gPush = e;
    gRing = rings;

    return settle(mix(lum, 1.0 - ink, pa) + e * (1.0 - 2.0 * pa));
}

void main() {
    vec2 p = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y);

    // Lattice coordinates, and the screen position of this cell's centre.
    vec2 rel = (p - 0.5 * uRes) / uCell;
    vec2 g = vec2(uRot.x * rel.x + uRot.y * rel.y, -uRot.y * rel.x + uRot.x * rel.y) + uShift;
    vec2 id = floor(g) + 0.5;
    vec2 f = g - id;
    vec2 back = id - uShift;
    vec2 centre = vec2(uRot.x * back.x - uRot.y * back.y, uRot.y * back.x + uRot.x * back.y) * uCell + 0.5 * uRes;

    float aa = 1.1 / uCell;
    // Thresholds overshoot both ends so 0 is truly empty and 1 truly solid.
    float m0 = 2.0 * aa;
    float d = 0.0;

    if (uMode.x + uMode.z > 0.001) {
        // Dots and squares take one tone per cell, so every mark is whole.
        float cc = cover(centre);

        // Round dot: radius from area, then a straight run-in once dots touch.
        float vd = length(f) * 1.41421;
        float td = cc < 0.785 ? 0.798 * sqrt(cc) : 0.707 + (cc - 0.785) * 1.363;

        // Diamond in lattice space — at a 45° screen angle these are upright
        // squares on a diagonal grid, a chequerboard at half tone.
        float vs = abs(f.x) + abs(f.y);
        float ts = cc < 0.5 ? sqrt(cc * 0.5) : 1.0 - sqrt((1.0 - cc) * 0.5);

        d += uMode.x * (mix(-m0, 1.0 + m0, td) - vd);
        d += uMode.z * (mix(-m0, 1.0 + m0, ts) - vs);
    }

    if (uMode.y > 0.001) {
        // Paper, figure and disturbance at this pixel; the tone is put
        // together below, once it is known how much of this rule is drawn.
        cover(p);

        float pitch = uCell * 2.0;

        // Strings. The pointer parts the rules: the field is read from a
        // point pulled toward it, so the rules bow away on both sides.
        vec2 toPointer = p - uPointer.xy;
        float reach = length(toPointer) / (uPointerR * 0.72);
        float part = uTouch * exp(-reach * reach);
        vec2 q = p - toPointer * part * 0.42;

        // Concentric rules struck from a point well below the figure, and
        // counted from the figure's own middle so a change of pitch opens
        // them like a fan rather than sweeping them past.
        vec2 origin = uRect.xy + uRect.zw * vec2(0.56, 1.95);
        // …and never nearer than most of a screen below the fold: once the
        // figure has scrolled away the rules must not close into rings.
        origin.y = max(origin.y, uRes.y * 1.8);
        vec2 arm = q - origin;
        float radius = length(arm);
        float mid = length(uRect.zw * vec2(0.06, 1.45));
        float bearing = atan(arm.x, -arm.y);

        // The form: a soft height map of the figure. It lifts the rules over
        // the head and shoulders, which is what makes flat lines read as a
        // body. One extra texture read.
        vec2 fuv = (q - uRect.xy) / uRect.zw;
        vec3 form = texture2D(uForm, clamp(fuv, 0.0, 1.0)).rgb;
        float lift = (form.r * 3.1 + form.g * 1.25) * uRelief * uGain;

        // Minus: a raised form pushes its rules outward, up the screen.
        float phi = (radius - mid) / pitch - lift + uLinePhase;

        // Idle: a slow swell running along the rules.
        phi += 0.07 * sin(bearing * 52.0 + radius / pitch * 0.55 - uTime * 0.75);

        // Plucked: a wobble that runs out along the rule from the pointer and
        // dies with distance and with the pointer's speed.
        float across = toPointer.y / (pitch * 3.2);
        float along = abs(toPointer.x) / uDpr;
        phi += uPointer.z * 0.6 * exp(-across * across) * exp(-along / 260.0) * sin(along * 0.05 - uTime * 13.0);

        // Clicks travel through the rules as a displacement, not a fade.
        phi += gRing * 1.15;

        float n = floor(phi);
        float vl = abs(phi - n - 0.5) * 2.0;

        // Draw-in. Each rule has its own start and its own direction, and is
        // stroked along its arc; the pen leaves a little too much ink where
        // it is still moving.
        float id = n + uLineTurn;
        float run = clamp(fuv.x, 0.0, 1.0);
        run = hash(id) > 0.5 ? run : 1.0 - run;
        float prog = clamp((uDraw - hash(id + 57.0) * 0.58) / 0.42, 0.0, 1.0);
        prog = prog * prog * (3.0 - 2.0 * prog);
        float pen = prog * 1.1 - run;
        float drawn = smoothstep(0.0, 0.045, pen);
        float blot = (1.0 - step(0.999, prog)) * exp(-pen * pen / 0.0009);

        // A band of light that climbs the figure and swells the rules as it
        // passes. Parked off the top of the map when time stands still.
        float sweep = (fuv.y - 1.3 + fract(uTime * 0.085) * 1.7) / 0.055;
        float scan = exp(-sweep * sweep);

        // Rules run out to a point at the silhouette instead of being cut.
        // …and, where the look asks for it, thin away toward the foot of the
        // bust the way an engraved portrait is vignetted, so the plate has no
        // bottom edge to show when it scrolls clear.
        float taper = smoothstep(0.22, 0.72, form.b) * (1.0 - uFoot * smoothstep(0.66, 0.93, fuv.y));
        float weight = taper * drawn * (0.72 + 0.5 * blot + 0.2 * scan);

        float lum = min(gLum * weight, 0.9);
        float ink = min(gInk * 1.25 * weight, 0.9);
        float cp = settle(mix(lum, 1.0 - ink, gPaper) + gPush * (1.0 - 2.0 * gPaper));

        // A rule's edge is shallower than a dot's, so the cut is steepened to
        // keep it one pixel wide.
        d += uMode.y * 1.7 * (mix(-m0, 1.0 + m0, cp) - vl);
    }

    float a = clamp(d / aa * 0.5 + 0.5, 0.0, 1.0);
    gl_FragColor = vec4(vec3(a), 1.0);
}
`
