// Pure grid geometry plus unit parsing. Loaded by both the panel and Illustrator, so this
// file stays ES3. `node grid-math.js` runs the self-check.

var MAX_PARTS = 3000; // Illustrator draws a few hundred paths a second; past this it looks hung

// ---- lengths ----

var MM = {
    "mm": 1, "cm": 10, "m": 1000, "in": 25.4, "\"": 25.4, "ft": 304.8, "'": 304.8,
    "yd": 914.4, "pt": 25.4 / 72, "px": 25.4 / 72, "pc": 25.4 / 6, "q": 0.25
};

// "5mm", "1/2 in", "3'2\"", "10 + 2" (bare numbers are in `unit`) -> number in `unit`. Unreadable -> null.
function parseLength(text, unit) {
    var s = String(text).toLowerCase().replace(/(\d*\.?\d+)\s*(mm|cm|in|ft|yd|pt|px|pc|m|q|"|')/g, function (_, n, u) {
        return "[" + n + "*" + MM[u] / MM[unit] + "]";
    });
    // 1/2 in: the unit belongs to the whole fraction, and 1/[2*k] would divide by it.
    s = s.replace(/(\d*\.?\d+)\s*\/\s*\[(\d*\.?\d+)\*([^\]]+)\]/g, "[$1/$2*$3]");
    s = s.replace(/\]\s*\[/g, "]+[").replace(/\[/g, "(").replace(/\]/g, ")");
    if (!/^[\d+\-*\/().e\s]+$/.test(s)) return null;
    try {
        var v = Function("return (" + s + ");")();
        return typeof v === "number" && isFinite(v) ? v : null;
    } catch (e) {
        return null;
    }
}

// ---- geometry: all in points, origin top left, y down ----

// A stored length is points, or "5%" of the area's shorter side (so margins stay even).
function resolve(v, w, h) {
    return typeof v === "string" ? parseFloat(v) / 100 * Math.min(w, h) : v || 0;
}

// Tracks along one axis -> [[start, size], ...] or an error string. n = 0 is one full track.
// widths: optional proportions, one per track, e.g. [31, 37]; ignored unless there are exactly n.
function tracks(from, to, n, gutter, fixed, center, what, widths) {
    var inner = to - from;
    if (!n) return [[from, inner]];
    var size = fixed || (inner - gutter * (n - 1)) / n;
    var total = size * n + gutter * (n - 1);
    if (size <= 0) return "Gutters leave no room for " + n + " " + what + ".";
    if (total > inner + 0.01) return n + " " + what + " at that size don't fit.";
    var start = from + (fixed && center ? (inner - total) / 2 : 0), out = [];
    var i, sum = 0, own = !fixed && widths && widths.length === n;
    if (own) for (i = 0; i < n; i++) sum += widths[i];
    for (i = 0; i < n; i++) {
        var w = own ? widths[i] / sum * size * n : size;
        out.push([start, w]);
        start += w + gutter;
    }
    return out;
}

// Grid for a w x h area -> {rects: [[x, y, w, h]], lines: [[x1, y1, x2, y2, minor]]} or an error string.
function gridGeometry(s, w, h) {
    var l = resolve(s.ml, w, h), r = w - resolve(s.mr, w, h);
    var t = resolve(s.mt, w, h), b = h - resolve(s.mb, w, h);
    var out = { rects: [], lines: [] }, i, j, k;
    if (r - l < 0.01 || b - t < 0.01) return "Margins leave no room for the grid.";

    if (s.type === "layout") {
        var xs = tracks(l, r, s.cols, resolve(s.gx, w, h), resolve(s.cw, w, h), s.center, "columns", s.widths);
        var ys = tracks(t, b, s.rows, resolve(s.gy, w, h), resolve(s.rh, w, h), s.center, "rows", s.heights);
        if (typeof xs === "string") return xs;
        if (typeof ys === "string") return ys;
        if (s.style !== "guides" && !(s.style === "lines" && s.bleed)) {
            if (xs.length * ys.length > MAX_PARTS) return "Too many cells. Use fewer columns or rows.";
            for (j = 0; j < ys.length; j++) for (i = 0; i < xs.length; i++) {
                out.rects.push([xs[i][0], ys[j][0], xs[i][1], ys[j][1]]);
            }
            return out;
        }
        // Guides and extended lines run edge to edge, like InDesign's: margins plus both sides of every track.
        var gx = edges(xs, l, r), gy = edges(ys, t, b);
        for (i = 0; i < gx.length; i++) out.lines.push([gx[i], 0, gx[i], h, false]);
        for (i = 0; i < gy.length; i++) out.lines.push([0, gy[i], w, gy[i], false]);
    } else {
        var step = resolve(s.step, w, h);
        // bleed: margins still say where lines start and stop, but each line crosses the whole area.
        var x0 = s.bleed ? 0 : l, x1 = s.bleed ? w : r, top = s.bleed ? 0 : t, bottom = s.bleed ? h : b;
        if (step <= 0) return "Spacing must be more than 0.";
        if (s.type === "baseline") {
            var y0 = t + resolve(s.start, w, h);
            if ((b - y0) / step > MAX_PARTS) return "Too many lines. Use a larger spacing.";
            for (k = 0; y0 + k * step <= b + 0.01; k++) out.lines.push([x0, y0 + k * step, x1, y0 + k * step, false]);
        } else {
            var sub = Math.max(1, s.sub || 1), d = step / sub;
            if ((r - l + b - t) / d > MAX_PARTS) return "Too many lines. Use a larger spacing.";
            for (k = 0; l + k * d <= r + 0.01; k++) out.lines.push([l + k * d, top, l + k * d, bottom, k % sub !== 0]);
            for (k = 0; t + k * d <= b + 0.01; k++) out.lines.push([x0, t + k * d, x1, t + k * d, k % sub !== 0]);
        }
    }
    if (out.lines.length > MAX_PARTS) return "Too many lines. Use fewer columns or rows.";
    if (!out.lines.length) return "No lines fit in this area.";
    return out;
}

// Sorted unique edges of the tracks plus the two margins.
function edges(ts, from, to) {
    var a = [from, to], out = [], i;
    for (i = 0; i < ts.length; i++) a.push(ts[i][0], ts[i][0] + ts[i][1]);
    a.sort(function (p, q) { return p - q; });
    for (i = 0; i < a.length; i++) if (!out.length || a[i] - out[out.length - 1] > 0.01) out.push(a[i]);
    return out;
}

if (typeof module !== "undefined") {
    var assert = require("assert");
    var near = function (a, b) { assert(Math.abs(a - b) < 1e-6, a + " != " + b); };
    var base = { type: "layout", style: "fill", cols: 0, rows: 0, gx: 0, gy: 0, cw: 0, rh: 0, mt: 0, mr: 0, mb: 0, ml: 0 };
    var g = function (o, w, h) { return gridGeometry(Object.assign({}, base, o), w, h); };

    near(parseLength("5 mm", "cm"), 0.5);
    near(parseLength("1/2 in", "pt"), 36);
    near(parseLength("3'2\"", "in"), 38);
    near(parseLength("10 + 2", "mm"), 12);
    near(parseLength("0.0001mm", "m"), 1e-7);
    assert.strictEqual(parseLength("alert(1)", "mm"), null);
    assert.strictEqual(parseLength("", "mm"), null);

    // 12 columns fill the space between margins exactly
    var r = g({ cols: 12, gx: 20, ml: 50, mr: 30 }, 1000, 500).rects;
    assert.strictEqual(r.length, 12);
    near(r[0][0], 50); near(r[11][0] + r[11][2], 970); near(r[1][0] - r[0][0] - r[0][2], 20); near(r[0][3], 500);
    assert.strictEqual(g({ cols: 3, rows: 4 }, 300, 400).rects.length, 12);
    near(g({ ml: "10%" }, 2000, 500).rects[0][0], 50); // % of the shorter side
    r = g({ cols: 2, cw: 100, gx: 10, center: true }, 1000, 500).rects;
    near(r[0][0], 395); near(r[1][0] + r[1][2], 605);
    // uneven columns keep their proportions, gutters and outer edges; a stale count falls back to equal
    r = g({ cols: 2, widths: [30, 70], gx: 10, ml: 20, mr: 20 }, 150, 100).rects;
    near(r[0][2], 30); near(r[1][0], 60); near(r[1][0] + r[1][2], 130);
    near(g({ cols: 3, widths: [30, 70] }, 300, 100).rects[0][2], 100);
    r = g({ cols: 2, rows: 3, heights: [1, 2, 1], gy: 10, mt: 20 }, 100, 120).rects;
    near(r[2][1], 50); near(r[2][3], 40); near(r[4][1] + r[4][3], 120);
    // guides: zero gutter shares edges, gutters double them
    assert.strictEqual(g({ style: "guides", cols: 3 }, 300, 300).lines.length, 4 + 2);
    assert.strictEqual(g({ style: "guides", cols: 3, gx: 10 }, 300, 300).lines.length, 6 + 2);
    assert.strictEqual(g({ type: "baseline", step: 12 }, 100, 120).lines.length, 11);
    var q = g({ type: "square", step: 50, sub: 5 }, 100, 100).lines;
    assert.strictEqual(q.length, 22); assert.strictEqual(q.filter(function (x) { return !x[4]; }).length, 6);
    // extended lines cross the margins but still start at the top one and stop at the bottom one
    q = g({ type: "baseline", step: 10, mt: 20, mb: 30, ml: 15, mr: 15, bleed: true }, 100, 100).lines;
    assert.deepStrictEqual(q[0], [0, 20, 100, 20, false]); near(q[q.length - 1][1], 70);
    q = g({ style: "lines", cols: 2, rows: 5, mt: 20, ml: 10, mr: 10, bleed: true }, 100, 100).lines;
    assert.strictEqual(q.length, 3 + 6); assert.deepStrictEqual(q[0], [10, 0, 10, 100, false]); assert.deepStrictEqual(q[3], [0, 20, 100, 20, false]);
    // impossible grids explain themselves
    [[{ cols: 12, gx: 20 }, 100, 100], [{ ml: 60, mr: 60 }, 100, 100], [{ cols: 3, cw: 50 }, 100, 100],
     [{ type: "baseline", step: 0 }, 100, 100], [{ type: "square", step: 0.001 }, 100, 100], [{ cols: 100, rows: 100 }, 900, 900]
    ].forEach(function (c) { assert.strictEqual(typeof g.apply(null, c), "string", JSON.stringify(c)); });
    console.log("ok");
}
