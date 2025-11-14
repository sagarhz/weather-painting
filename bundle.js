// Neural Weather-to-Art — bold ribbons with dataset palettes,
// weather → anchor mapping done directly in JS (no ONNX).

const ASSETS = "/neuralweather/assets"; // adjust if folder name is different

let ANCHORS = [];   // [{id, pca:[...], palette:[hex,...], flow:{...}}] from styles.json

const state = {
    lat: 40.7128,
    lon: -74.0060,
    label: "New York",
    wx: null,
    target: null,
    current: null,
    last: 0,
};

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;

// ---------- UTIL ----------
function hsbToHex(h, s, v) {
    h = ((h % 360) + 360) % 360;
    const c = v * s;
    const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
    const m = v - c;
    let r = 0, g = 0, b = 0;

    if (0 <= h && h < 60) { r = c; g = x; b = 0; }
    else if (60 <= h && h < 120) { r = x; g = c; b = 0; }
    else if (120 <= h && h < 180) { r = 0; g = c; b = x; }
    else if (180 <= h && h < 240) { r = 0; g = x; b = c; }
    else if (240 <= h && h < 300) { r = x; g = 0; b = c; }
    else { r = c; g = 0; b = x; }

    const R = Math.round((r + m) * 255);
    const G = Math.round((g + m) * 255);
    const B = Math.round((b + m) * 255);

    return (
        "#" +
        R.toString(16).padStart(2, "0") +
        G.toString(16).padStart(2, "0") +
        B.toString(16).padStart(2, "0")
    );
}


function hexToRGB(hex) {
    const r = parseInt(hex.slice(1, 3), 16);
    const g = parseInt(hex.slice(3, 5), 16);
    const b = parseInt(hex.slice(5, 7), 16);
    return [r, g, b];
}
function hexToHSB(hex) {
    let [r, g, b] = hexToRGB(hex);
    r /= 255; g /= 255; b /= 255;
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
    let h = 0;
    if (d) {
        if (mx === r) h = ((g - b) / d) % 6;
        else if (mx === g) h = (b - r) / d + 2;
        else h = (r - g) / d + 4;
        h *= 60;
        if (h < 0) h += 360;
    }
    const s = mx === 0 ? 0 : d / mx;
    const v = mx;
    return { h, s, v };
}

function hsbFromHex(hex) {
    const c = hexToHSB(hex);
    let sat = c.s;
    let val = c.v;

    if (state.wx) {
        const T = state.wx.tempC;
        const clouds = clamp(state.wx.cloud / 100, 0, 1);
        const code = state.wx.code;

        const sunny =
            clouds < 0.3 &&
            (code === 0 || code === 1 || code === 2 || code === 3);

        const veryCloudy = clouds > 0.6;

        // ---- SUNNY & WARM (>15°C) → more vivid ----
        if (sunny && T > 15) {
            sat = Math.min(1, sat * 1.4);  // more saturation
            val = Math.min(1, val * 1.1);  // a bit brighter
        }

        // ---- CLOUDY & COLD (<13°C) → pastel / faded ----
        if (veryCloudy && T < 13) {
            sat = sat * 0.5;               // softer colors
            val = Math.min(1, val * 1.05); // slightly milky
        }
    }

    return p.color(
        c.h,
        Math.max(0.2, sat),   // keep a minimum saturation
        Math.max(0.2, val),   // and minimum brightness
        1
    );
}


// ---------- LOAD DATASET ANCHORS ----------
async function loadAnchors() {
    try {
        const res = await fetch(`${ASSETS}/styles.json`, { cache: "no-store" });
        const json = await res.json();
        ANCHORS = json.anchors || [];
        console.log("Loaded anchors:", ANCHORS.length);
    } catch (e) {
        console.warn("styles.json not found, using fallback palettes");
        ANCHORS = [
            { id: "A", palette: ["#1f3b73", "#b7c9ff", "#20304a", "#89a1ff", "#e8eefc"] },
            { id: "B", palette: ["#7a2d2d", "#e9b5a3", "#2f1815", "#d4705a", "#f2e2d6"] },
            { id: "C", palette: ["#184e3f", "#9fd9c0", "#0f2c24", "#4db08f", "#e6f4ef"] },
            { id: "D", palette: ["#3b2c59", "#b99ddb", "#241c38", "#8f77b5", "#efe8ff"] },
        ];
    }
}

// ---------- WEATHER ----------
async function geocodeCity(name) {
    const r = await fetch(
        `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(
            name
        )}&count=1&language=en&format=json`
    );
    const j = await r.json();
    const g = j.results?.[0];
    if (!g) throw new Error("No results");
    return { lat: g.latitude, lon: g.longitude, label: `${g.name}, ${g.country_code}` };
}

async function getWeather(lat, lon) {
    const r = await fetch(
        `https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(
            4
        )}&longitude=${lon.toFixed(
            4
        )}&current=temperature_2m,relative_humidity_2m,wind_speed_10m,cloud_cover,weather_code`,
        { cache: "no-store" }
    );
    const j = await r.json();
    const c = j.current;
    return {
        tempC: +c.temperature_2m,
        humidity: +c.relative_humidity_2m,
        wind: +c.wind_speed_10m,
        cloud: +c.cloud_cover,
        code: +c.weather_code,
    };
}

function setCaption(lat, lon, wx, label) {
    document.getElementById("loc").textContent =
        `${label} | Lat ${lat.toFixed(3)}°, Lon ${lon.toFixed(3)}°`;
    document.getElementById("wx").textContent =
        `Temp ${wx.tempC.toFixed(1)}°C, Hum ${wx.humidity}%, ` +
        `Wind ${wx.wind.toFixed(1)} m/s, Cloud ${wx.cloud}% (code ${wx.code})`;
}

// ---------- WEATHER → ANCHOR (NO ONNX, DIRECT MAPPING) ----------
// 🔥 Our custom temperature → palette rule
function paletteForTemp(wx) {
    const T = wx.tempC;

    // 1) T ≥ 28 → pure red / hot orange, bright & radiant
    if (T >= 28) {
        return [
            "#ff3b00", // hot orange-red
            "#ff0000", // pure red
            "#ff6b1a", // bright orange
            "#ff9248", // glowing orange
            "#ffd27f"  // warm highlight
        ];
    }

    // 2) 18 < T < 28 → gradient from green (18) to yellow-orange (28)
    if (T > 18 && T < 28) {
        const t = (T - 18) / 10; // 0 at 18°C, 1 at 28°C
        const baseHue = 120 + (45 - 120) * t; // 120 (green) → 45 (yellow-orange)
        const s = 0.8;                         // fairly saturated
        const v = 0.9;                         // bright

        // generate 5 colors around that hue
        return [
            hsbToHex(baseHue - 12, s, v * 0.85),
            hsbToHex(baseHue - 4, s, v),
            hsbToHex(baseHue, s, v),
            hsbToHex(baseHue + 6, s * 0.9, v * 0.95),
            hsbToHex(baseHue + 12, s * 0.8, v * 0.9),
        ];
    }

    // 3) T < 0 → whitish blue, blurred and faded
    if (T < 0) {
        return [
            "#e6f7ff", // very pale blue
            "#d0e7ff",
            "#c5dfff",
            "#f2fbff", // almost white
            "#b3d4ff"
        ];
    }

    // 4) 0 ≤ T < 8 → deeper blues
    if (T < 8) {
        return [
            "#0d47a1", // deep blue
            "#1976d2",
            "#2196f3",
            "#64b5f6",
            "#bbdefb"
        ];
    }

    // 5) 8 ≤ T ≤ 18 → in-between cool sea / teal
    // (you didn't specify this range; I give it a calm greenish-blue)
    return [
        "#006064", // teal
        "#00796b",
        "#0097a7",
        "#26a69a",
        "#80cbc4"
    ];
}


function paramsFromPalette(pal, wx) {
    const T = wx.tempC;
    const avgV = pal.map(hexToHSB).reduce((s, c) => s + c.v, 0) / pal.length;

    const clouds = clamp(wx.cloud / 100, 0, 1);
    const wind = clamp(wx.wind / 20, 0, 1);
    const code = wx.code;

    // ---- 1) BASE BRIGHTNESS ----
    let baseB = 0.28 + 0.45 * (1 - clouds) + 0.15 * (1 - avgV);

    // approximate “sunny”: low clouds + clear/mostly-clear codes
    const sunny =
        clouds < 0.3 &&
        (code === 0 || code === 1 || code === 2 || code === 3);

    // approximate “hard cloudy / dusty / foggy”
    const heavyCloud =
        clouds > 0.8 ||
        code === 45 || code === 48;  // fog / haze

    // if sunny → brighten
    if (sunny) {
        baseB *= 1.25;        // brighter
    }

    // if heavy cloudy / fog → darker
    if (heavyCloud) {
        baseB *= 0.7;         // dimmer
    }

    // clamp brightness into [0,1]
    baseB = clamp(baseB, 0.05, 1);

    // ---- 2) BLUR & ALPHA (for glass-like cold) ----
    let blur, alpha;
    if (T < 0) {
        // very cold → strong blur, more transparent
        blur = 4.0;
        alpha = 0.38;
    } else if (T < 8) {
        // cold but not freezing
        blur = 2.0;
        alpha = 0.45;
    } else {
        // warm / mild → clear
        blur = 0.0;
        alpha = 0.55;
    }

    return {
        palette: pal,
        baseBrightness: baseB,
        strokeCount: Math.floor(1800 + 2600 * wind),
        ribbonSteps: 36 + Math.floor(36 * wind),
        ribbonWidth: 2 + Math.floor(4 * (1 - clouds)),
        blur: blur,
        alpha: alpha,
        wobble: 0.005 + 0.01 * wind
    };
}



// ---------- LOCATION PIPELINE ----------
async function setLocation(lat, lon, label) {
    state.lat = lat;
    state.lon = lon;
    state.label = label || "Location";

    const wx = await getWeather(lat, lon);
    state.wx = wx;
    setCaption(lat, lon, wx, label || "");

    const palette = paletteForTemp(wx);

    state.target = paramsFromPalette(palette, wx);

    if (!state.current) state.current = { ...state.target };
    state.last = Date.now();
}

// ---------- UI ----------
function wireControls() {
    document.querySelectorAll("button[data-city]").forEach((btn) => {
        btn.onclick = async () => {
            const city = btn.getAttribute("data-city");
            document.getElementById("status").textContent = `Locating ${city}…`;
            try {
                const { lat, lon, label } = await geocodeCity(city);
                await setLocation(lat, lon, label);
                document.getElementById("status").textContent = "";
            } catch (e) {
                document.getElementById("status").textContent = `Failed ${city}`;
            }
        };
    });

    const input = document.getElementById("cityInput");
    const search = document.getElementById("searchBtn");
    async function go() {
        const q = input.value.trim();
        if (!q) return;
        document.getElementById("status").textContent = `Searching "${q}"…`;
        try {
            const { lat, lon, label } = await geocodeCity(q);
            await setLocation(lat, lon, label);
            document.getElementById("status").textContent = "";
        } catch (e) {
            document.getElementById("status").textContent = `No results for "${q}"`;
        }
    }
    search.onclick = go;
    input.addEventListener("keydown", (e) => {
        if (e.key === "Enter") go();
    });
}

// ---------- P5 RIBBON PAINTER ----------
new p5((p) => {
    let fieldZ = 0;
    let pg;

    p.setup = async () => {
        const c = p.createCanvas(p.windowWidth, p.windowHeight);
        c.parent("canvas-holder");
        p.colorMode(p.HSB, 360, 1, 1, 1);
        pg = p.createGraphics(p.width, p.height);
        pg.colorMode(p.HSB, 360, 1, 1, 1);
        p.frameRate(45);

        await loadAnchors();
        wireControls();

        // Try geolocation first
        try {
            await new Promise((res) => {
                navigator.geolocation.getCurrentPosition(
                    (pos) => {
                        state.lat = pos.coords.latitude;
                        state.lon = pos.coords.longitude;
                        state.label = "My Location";
                        res();
                    },
                    () => res(),
                    { timeout: 2500 }
                );
            });
        } catch { }

        await setLocation(state.lat, state.lon, state.label);

        // refresh same location every 90s
        setInterval(() => setLocation(state.lat, state.lon, state.label), 90000);
    };

    p.windowResized = () => {
        p.resizeCanvas(p.windowWidth, p.windowHeight);
        pg = p.createGraphics(p.width, p.height);
        pg.colorMode(p.HSB, 360, 1, 1, 1);
    };

    p.draw = () => {
        if (!state.current || !state.target) return;
        const cp = state.current;
        const tp = state.target;

        // interpolate painter parameters
        cp.baseBrightness = lerp(cp.baseBrightness, tp.baseBrightness, 0.06);
        cp.strokeCount = Math.floor(lerp(cp.strokeCount, tp.strokeCount, 0.06));
        cp.ribbonSteps = Math.floor(lerp(cp.ribbonSteps, tp.ribbonSteps, 0.06));
        cp.ribbonWidth = lerp(cp.ribbonWidth, tp.ribbonWidth, 0.06);
        cp.alpha = lerp(cp.alpha, tp.alpha, 0.06);
        cp.wobble = lerp(cp.wobble, tp.wobble, 0.06);
        cp.blur = tp.blur;
        cp.palette = tp.palette;

        // vivid background from middle palette color
        const mid = cp.palette[Math.floor(cp.palette.length / 2)];
        const bg = hsbFromHex(p, mid);
        pg.background(bg);
        pg.noFill();
        pg.strokeCap(p.ROUND);

        // draw ribbons
        const cols = cp.palette.map((hex) => hsbFromHex(p, hex));
        for (let i = 0; i < cp.strokeCount; i++) {
            const col = cols[i % cols.length];
            const a = cp.alpha * (0.65 + 0.35 * Math.random());
            col.setAlpha(a);
            pg.stroke(col);
            pg.strokeWeight(Math.max(1.5, cp.ribbonWidth + (i % 3) * 0.5));

            let x = (i * 9173) % p.width;
            let y = (i * 12553) % p.height;

            pg.beginShape();
            pg.vertex(x, y);
            for (let s = 0; s < cp.ribbonSteps; s++) {
                const ang =
                    p.noise(x * cp.wobble * 0.5, y * cp.wobble * 0.5, fieldZ) *
                    p.TWO_PI *
                    2.0;
                x += Math.cos(ang) * 4.0;
                y += Math.sin(ang) * 4.0;
                pg.vertex(x, y);
            }
            pg.endShape();
        }

        // apply blur like frosted glass
        if (cp.blur && cp.blur > 0) {
            pg.filter(p.BLUR, cp.blur);
        }

        p.image(pg, 0, 0, p.width, p.height);
        fieldZ += 0.004;

    };
});
