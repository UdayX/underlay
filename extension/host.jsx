// host.jsx: runs inside Illustrator (ExtendScript, ES3: no JSON, no nested ternaries).
// Every grid is one top-level layer, locked and non-printing, holding one group. The group
// carries two hidden tags: gridId, and gridData (its settings as JSON, so it can be edited later).
// gridData is only ever parsed by the panel with JSON.parse. Never eval it here: a document
// from someone else could carry anything in its tags.

var GROUP = "Grid artwork";
var DRAFT = "draft"; // gridId of the on-canvas preview; at most one per document

// ---- helpers ----

function json(v) {
    var a = [], k;
    if (v === null || v === undefined) return "null";
    if (typeof v === "string") {
        return '"' + v.replace(/["\\]/g, "\\$&").replace(/[\x00-\x1f\u2028\u2029]/g, " ") + '"';
    }
    if (v instanceof Array) {
        for (k = 0; k < v.length; k++) a.push(json(v[k]));
        return "[" + a.join(",") + "]";
    }
    if (typeof v === "object") {
        for (k in v) if (v.hasOwnProperty(k)) a.push(json(k) + ":" + json(v[k]));
        return "{" + a.join(",") + "}";
    }
    return String(v);
}

function getTag(item, name) {
    for (var i = 0; i < item.tags.length; i++) if (item.tags[i].name === name) return item.tags[i].value;
    return null;
}

function addTag(item, name, value) {
    var t = item.tags.add();
    t.name = name;
    t.value = value;
}

function docUnit(doc) {
    var u = String(doc.rulerUnits);
    if (/Millimeters/.test(u)) return "mm";
    if (/Centimeters/.test(u)) return "cm";
    if (/Meters/.test(u)) return "m";
    if (/Inches/.test(u)) return "in";
    if (/Feet/.test(u)) return "ft";
    if (/Yards/.test(u)) return "yd";
    if (/Picas/.test(u)) return "pc";
    if (/Pixels/.test(u)) return "px";
    return "pt";
}

// Illustrator refuses roughly one quick redraw in a hundred for no reason; the same call works straight after.
function retry(fn) {
    try { return fn(); } catch (e) {
        if (e.number === 1302) throw e; // "No such element" is a real answer
        return fn();
    }
}

function gridOn(layer) {
    try {
        return retry(function () {
            var g = layer.groupItems.getByName(GROUP), id = getTag(g, "gridId");
            return id ? { layer: layer, group: g, id: id } : null;
        });
    } catch (e) { return null; }
}

// Costs about half a millisecond per layer, so scan once per call and pass the result along.
function gridLayers(doc) {
    var out = [], layers = doc.layers, n = layers.length, g;
    for (var i = 0; i < n; i++) {
        g = gridOn(layers[i]);
        if (g) out.push(g);
    }
    return out;
}

function findGrid(all, id) {
    for (var i = 0; i < all.length; i++) if (all[i].id === id) return all[i];
    return null;
}

function selectedShapes(doc) {
    var sel = doc.selection, out = [];
    if (!sel || sel.typename === "TextRange") return out;
    for (var i = 0; i < sel.length; i++) out.push(sel[i]);
    return out;
}

// The path that gives an item its visible outline, or null when only its box is usable.
function outlineOf(item) {
    if (item.typename === "PathItem" || item.typename === "CompoundPathItem") return item;
    if (item.typename === "GroupItem" && item.clipped) {
        for (var i = 0; i < item.pageItems.length; i++) {
            var p = item.pageItems[i];
            if (p.typename === "PathItem" && p.clipping) return p;
            if (p.typename === "CompoundPathItem" && p.pathItems.length && p.pathItems[0].clipping) return p;
        }
    }
    return null;
}

function boxOf(b, name, outline) {
    return { l: b[0], t: b[1], w: b[2] - b[0], h: b[1] - b[3], name: name, outline: outline };
}

// ---- where the grid goes ----

// Finds a shape again from "tag|uuid". The hidden tag is saved in the file but gets copied when
// the shape is duplicated; the uuid tells copies apart but only lasts until the file is closed.
function findShape(doc, ref) {
    var parts = ref.split("|"), found = null, i, t;
    for (i = 0; i < doc.tags.length; i++) {
        t = doc.tags[i];
        if (t.name !== "gridShape" || t.value !== parts[0]) continue;
        found = t.parent;
        if (found.uuid === parts[1]) break;
    }
    return found;
}

function shapeRef(item) {
    var key = getTag(item, "gridShape");
    if (!key) {
        key = "s" + new Date().getTime() + "-" + item.uuid;
        addTag(item, "gridShape", key);
    }
    return key + "|" + item.uuid;
}

// refs: [artboard index] or [shape ref, ...], from the last time this grid was drawn.
// move: use the current artboard or selection instead (falls back to refs if nothing is selected).
// Fills s.refs so a later edit lands in the same place. Returns boxes or an error string.
function findAreas(doc, s, refs, move) {
    var out = [], i, a, item, outline, items;
    if (s.on === "shapes") {
        items = move || !refs ? selectedShapes(doc) : [];
        if (!items.length && refs) {
            for (i = 0; i < refs.length; i++) {
                item = findShape(doc, String(refs[i]));
                if (item) items.push(item);
            }
            if (!items.length) return "The shape this grid was on is gone. Select another shape.";
        }
        if (!items.length) return "Select a shape first.";
        s.refs = [];
        for (i = 0; i < items.length; i++) {
            outline = outlineOf(items[i]);
            s.refs.push(shapeRef(items[i]));
            out.push(boxOf((outline || items[i]).geometricBounds, "Shape " + (i + 1), outline));
        }
        return out;
    }
    s.refs = s.on === "all" ? [] : [refs && !move ? refs[0] : doc.artboards.getActiveArtboardIndex()];
    for (i = 0; i < doc.artboards.length; i++) {
        if (s.on !== "all" && i !== s.refs[0]) continue;
        a = doc.artboards[i];
        out.push(boxOf(a.artboardRect, a.name, null));
    }
    if (!out.length) return "The artboard this grid was on is gone. Add a new grid.";
    return out;
}

// ---- drawing ----

function hexColor(hex) {
    var c = new RGBColor(), n = parseInt(hex.substr(1), 16);
    c.red = (n >> 16) & 255;
    c.green = (n >> 8) & 255;
    c.blue = n & 255;
    return c;
}

function drawArea(parent, s, area, geo) {
    var g = parent.groupItems.add(), color = hexColor(s.color), i, p, r;
    // Hairline that stays visible on a poster and thin on an icon.
    var weight = Math.max(0.1, Math.min(area.w, area.h) / 800);
    g.name = area.name;
    for (i = 0; i < geo.rects.length; i++) {
        r = geo.rects[i];
        p = g.pathItems.rectangle(area.t - r[1], area.l + r[0], r[2], r[3]);
        p.filled = s.style === "fill";
        p.stroked = s.style !== "fill";
        if (p.filled) {
            p.fillColor = color;
        } else {
            p.strokeColor = color;
            p.strokeWidth = weight;
        }
    }
    for (i = 0; i < geo.lines.length; i++) {
        r = geo.lines[i];
        p = g.pathItems.add();
        p.setEntirePath([[area.l + r[0], area.t - r[1]], [area.l + r[2], area.t - r[3]]]);
        p.filled = false;
        if (s.style === "guides") {
            p.guides = true;
        } else {
            p.stroked = true;
            p.strokeColor = color;
            p.strokeWidth = r[4] ? weight / 2 : weight;
        }
    }
    // Guides can't be clipped, so on a curved shape they span its box.
    if (area.outline && s.style !== "guides") {
        p = area.outline.duplicate(g, ElementPlacement.PLACEATBEGINNING);
        p.selected = false;
        for (i = p.tags.length - 1; i >= 0; i--) p.tags[i].remove(); // or findShape would match this copy
        if (p.typename === "CompoundPathItem") {
            // Illustrator only makes a mask from a plain path, but lets a compound path take its place.
            r = g.pathItems.rectangle(area.t, area.l, 1, 1);
            r.move(g, ElementPlacement.PLACEATBEGINNING);
            g.clipped = true;
            p.move(g, ElementPlacement.PLACEATBEGINNING);
            p = p.pathItems[0];
            p.clipping = true;
            r.remove();
        } else {
            p.clipping = true;
            g.clipped = true;
        }
        p.filled = false;
        p.stroked = false;
    }
}

function drawGrid(layer, id, s, areas, geos) {
    var root = layer.groupItems.add(), i;
    root.name = GROUP;
    try {
        for (i = 0; i < areas.length; i++) drawArea(root, s, areas[i], geos[i]);
        if (s.style !== "guides") root.opacity = s.opacity;
        addTag(root, "gridId", id);
        addTag(root, "gridData", json(s));
    } catch (e) {
        root.remove();
        throw e;
    }
}

// ---- called by the panel; each returns JSON ----

function fail(msg) { return json({ ok: false, msg: msg }); }

function gridInfo(savedId) {
    if (!app.documents.length) return fail("Open a document to start.");
    var doc = app.activeDocument, grids = [], draft = null, all = gridLayers(doc), i, b;
    var ab = doc.artboards.getActiveArtboardIndex(), box = boxOf(doc.artboards[ab].artboardRect, "", null);
    var shapes = selectedShapes(doc), shape = null;
    for (i = 0; i < all.length; i++) {
        if (all[i].id === DRAFT) draft = getTag(all[i].group, "gridData");
        else grids.push({ id: all[i].id, name: all[i].layer.name, visible: all[i].layer.visible, data: getTag(all[i].group, "gridData") });
    }
    if (shapes.length) {
        b = outlineOf(shapes[0]) || shapes[0];
        shape = boxOf(b.geometricBounds, "", null);
    }
    return json({
        ok: true, doc: doc.name, unit: docUnit(doc), scale: doc.scaleFactor || 1,
        artboard: doc.artboards[ab].name, artboards: doc.artboards.length, box: box,
        shapes: shapes.length, shape: shape, grids: grids, draft: draft, saved: savedId || null
    });
}

function selected(doc) { return doc.selection ? doc.selection.length : 0; }

// Runs fn(doc, its grids) with the document's coordinate system, active layer and selection put back afterwards.
function safely(fn) {
    if (!app.documents.length) return fail("Open a document to start.");
    var doc = app.activeDocument, coords = app.coordinateSystem, prev = doc.activeLayer;
    var sel = doc.selection, isText = sel && sel.typename === "TextRange", err = null, i, id;
    var all = gridLayers(doc), count = selected(doc);
    // Keep the user off the grid layers: go back to their layer, or the nearest one that isn't a grid.
    for (i = 0; i < all.length; i++) if (all[i].layer === prev) { prev = null; break; }
    app.coordinateSystem = CoordinateSystem.DOCUMENTCOORDINATESYSTEM;
    try {
        err = fn(doc, all);
        if (typeof err === "object" && err) { id = err.id; err = null; }
    } catch (e) {
        err = "Couldn't change the grid. If you're in isolation mode, press Esc and try again. (" + e.message + ")";
    }
    app.coordinateSystem = coords;
    try {
        if (!prev) {
            for (i = 0; i < doc.layers.length && !prev; i++) {
                if (!doc.layers[i].locked && doc.layers[i].visible) prev = doc.layers[i];
            }
        }
        if (prev && doc.activeLayer !== prev) doc.activeLayer = prev;
        // Selecting 1,500 objects again takes 9 s and drops all but 1,000, so only when something changed.
        if (!isText && selected(doc) !== count) doc.selection = sel;
    } catch (e2) {}
    return err ? fail(err) : gridInfo(id);
}

// id "" adds a grid (replacing the preview); DRAFT draws or redraws the preview; any other id redraws that grid.
function gridSave(id, s, move) {
    return safely(function (doc, all) {
        var old = id ? findGrid(all, id) : null, layer, shown, areas, geos = [], i, g, auto, n;
        if (id && !old && id !== DRAFT) return "That grid isn't in this document any more.";
        areas = findAreas(doc, s, s.refs, move);
        if (typeof areas === "string") return areas;
        for (i = 0; i < areas.length; i++) {
            g = gridGeometry(s, areas[i].w, areas[i].h);
            if (typeof g === "string") return (areas.length > 1 ? areas[i].name + ": " : "") + g;
            geos.push(g);
        }
        if (old) {
            layer = old.layer;
            shown = layer.visible;
            layer.visible = true;
            layer.locked = false;
            doc.activeLayer = layer; // Illustrator refuses to add artwork while the active layer is locked
            try {
                auto = "Grid " + s.n + ": " + s.was;
                if (id !== DRAFT && layer.name === auto) layer.name = "Grid " + s.n + ": " + s.label; // leave names the user typed
                s.was = s.label;
                retry(function () { drawGrid(layer, id, s, areas, geos); });
                retry(function () { old.group.remove(); });
            } finally {
                layer.locked = true;
                layer.visible = shown;
            }
            return { id: id };
        }
        id = id || "g" + new Date().getTime();
        n = 1;
        for (i = 0; i < all.length; i++) {
            g = /^Grid (\d+)/.exec(all[i].layer.name);
            if (g && Number(g[1]) >= n) n = Number(g[1]) + 1;
        }
        s.n = n;
        s.was = s.label;
        layer = doc.layers.add();
        try {
            layer.name = id === DRAFT ? "Grid preview" : "Grid " + n + ": " + s.label;
            retry(function () { drawGrid(layer, id, s, areas, geos); });
            layer.printable = false;
            layer.locked = true;
        } catch (e) {
            layer.remove();
            throw e;
        }
        if (id !== DRAFT) removeGrid(doc, all, DRAFT);
        return { id: id };
    });
}

function gridShow(id, on) {
    return safely(function (doc, all) {
        for (var i = 0; i < all.length; i++) if (!id || all[i].id === id) all[i].layer.visible = on;
        return null;
    });
}

// Removes the layer, unless the user put artwork of their own on it: then only the grid goes.
function removeGrid(doc, all, id) {
    var g = findGrid(all, id);
    if (!g) return;
    g.layer.visible = true;
    g.layer.locked = false;
    if (g.layer.pageItems.length > 1 || g.layer.layers.length || doc.layers.length === 1) g.group.remove();
    else g.layer.remove();
}

function gridDelete(id) {
    return safely(function (doc, all) { removeGrid(doc, all, id); return null; });
}

// ---- presets file: the user's own work, so it lives outside CEP's cache and survives reinstalls ----

// The folder keeps the plugin's first name, so presets saved before the rename still load.
function presetsFile() { return new File(Folder.userData + "/Illustrator Grids/presets.json"); }

function presetsRead() {
    var f = presetsFile(), text;
    f.encoding = "UTF-8";
    if (!f.exists) return json({ ok: true, text: "" });
    if (!f.open("r")) return fail("Couldn't read your presets. " + f.error);
    text = f.read();
    f.close();
    return json({ ok: true, text: text });
}

// Writes beside the old file and swaps it in, so a failed write can't lose existing presets.
function presetsWrite(text) {
    var f = presetsFile(), tmp = new File(f.fsName + ".new"), done;
    if (!f.parent.exists && !f.parent.create()) return fail("Couldn't save the preset. The presets folder can't be created.");
    tmp.encoding = "UTF-8";
    if (!tmp.open("w")) return fail("Couldn't save the preset. " + tmp.error);
    done = tmp.write(text);
    done = tmp.close() && done;
    if (!done) return fail("Couldn't save the preset. " + tmp.error);
    if (f.exists && !f.remove()) return fail("Couldn't save the preset. The old file is locked.");
    if (!tmp.rename("presets.json")) return fail("Couldn't save the preset. It is in " + tmp.fsName);
    return json({ ok: true });
}
