// Both maps resolve the same published day, without requesting a new itinerary.
async function readFeatures(url) {
    try {
        const response = await fetch(url, {cache: "no-store"});
        if (!response.ok) return [];
        const {features} = await response.json();
        return Array.isArray(features) ? features : [];
    } catch {
        return [];
    }
}

export async function publishedRoute(day, source) {
    const stops = day.stops || [];
    const features = [];
    const covered = new Set();
    let incomplete = false;
    const url = new URL(source, location.href);
    url.search = "";
    url.pathname = url.pathname.replace("/data/", "/routes/").replace(/\.json$/, ".geojson");
    const hasRail = stops.some(s => s.transportToNext === "train");
    const [main, rail] = await Promise.all([
        stops.length > 1 ? readFeatures(url.href) : [],
        hasRail ? readFeatures(url.href.replace(/\.geojson$/, "-rail.geojson")) : []
    ]);
    const append = (geometry, props) => features.push({
        type: "Feature", geometry,
        properties: {...props, dayNumber: day.dayNumber, title: day.title}
    });
    for (const feature of [...main, ...rail]) {
        const props = feature?.properties || {};
        const geometry = feature?.geometry;
        const line = geometry?.coordinates;
        if (geometry?.type !== "LineString" || !Array.isArray(line) || line.length < 2 ||
            !line.every(p => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]))) continue;
        const start = Number(props.fromStopIndex);
        const end = Math.min(Number(props.toStopIndex), stops.length - 1);
        if (props.mode === "drive" && (line.length < 3 ||
            line.length <= end - start + 1 || /waypoint overview/i.test(props.routeNote || ""))) continue;
        append(geometry, props);
        if (props.mode === "train" && rail.includes(feature)) {
            stops.forEach((s, i) => { if (s.transportToNext === "train") covered.add(i); });
        } else if (Number.isInteger(start) && start >= 0 && Number.isInteger(end)) {
            for (let i = start; i < end; i++) covered.add(i);
        }
    }
    for (let i = 0; i + 1 < stops.length; i++) {
        if (covered.has(i)) continue;
        const mode = stops[i].transportToNext || "drive";
        if (mode === "local") continue;
        // Flight and cable lines connect terminals. Roads and trails require saved paths.
        const coordinates = stops.slice(i, i + 2).map(s => [Number(s.longitude), Number(s.latitude)]);
        if (["flight", "cable"].includes(mode) && coordinates.every(p => p.every(Number.isFinite))) {
            append({type: "LineString", coordinates}, {mode});
        } else {
            incomplete = true;
        }
    }
    return {features, incomplete};
}

export function routeNotice(element, message) {
    if (!element || !message) return;
    const note = document.createElement("p");
    note.className = "route-coverage-note";
    note.textContent = message;
    element.insertAdjacentElement("afterend", note);
}
