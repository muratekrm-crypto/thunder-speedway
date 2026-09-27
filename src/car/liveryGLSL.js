// Livery designs as 3D paint functions (GLSL). p is the car-space point
// (x fwd, y up, z right), n its normal. Shapes are defined in side view
// (x, y) or plan view (x, |z|) so a stripe that crosses from a door onto the
// hood lines up exactly. uC[] is the car's palette (linear RGB).
// Each function returns the paint colour and may set fin = (roughness, metalness).
export const LIVERY_GLSL = /* glsl */`
float fillSd(float sd) { return clamp(0.5 - sd / (uTexel * 1.1), 0.0, 1.0); }
float band(float sd, float w) { return fillSd(abs(sd) - w); }
// smooth S-curve y(x) between (x0,y0) and (x1,y1)
float sweepY(float x, float x0, float y0, float x1, float y1) { return mix(y0, y1, smoothstep(x0, x1, x)); }
float segD(vec2 p, vec2 a, vec2 b) { vec2 pa = p - a, ba = b - a; float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0); return length(pa - ba * h); }
// signed distance to line a->b, positive on its right-hand side
float lineSd(vec2 p, vec2 a, vec2 b) { vec2 d = normalize(b - a); return (p.x - a.x) * d.y - (p.y - a.y) * d.x; }
float hash21(vec2 p) { p = fract(p * vec2(233.34, 851.73)); p += dot(p, p + 23.45); return fract(p.x * p.y); }

// #43 — light "sun" blue over a day-glo red lower body and nose
vec3 liv0(vec3 p, vec3 n, inout vec2 fin) {
  vec3 blue = uC[0], red = uC[1], white = uC[2];
  float az = abs(p.z);
  float edge = sweepY(p.x, -2.2, 0.44, 2.0, 0.84);
  float sdS = p.y - edge;
  float hoodCut = p.x - (1.62 + 0.42 * (1.0 - smoothstep(0.0, 0.85, az)));
  float red_ = max(fillSd(sdS), fillSd(-hoodCut));
  vec3 col = mix(blue, red, red_);
  col = mix(col, white, band(sdS - 0.035, 0.012) * (1.0 - fillSd(-hoodCut)));
  col = mix(col, white, band(hoodCut + 0.035, 0.012) * fillSd(sdS + 0.05 - 0.2));
  fin = vec2(0.26, 0.0);
  return col;
}

// #3 — gloss black, brushed-silver lower band with red pinstripes, V on the hood
vec3 liv1(vec3 p, vec3 n, inout vec2 fin) {
  vec3 black = uC[0], silver = uC[1], red = uC[2];
  float az = abs(p.z);
  float top = sweepY(p.x, -2.3, 0.50, 2.2, 0.62);
  float bot = sweepY(p.x, -2.3, 0.30, 2.2, 0.36);
  float sdTop = p.y - top, sdBot = bot - p.y;
  float inBand = fillSd(max(sdTop, sdBot));
  // hood V: silver arrow pointing forward
  float v = (p.x - 1.1) - (0.9 - az * 1.25);
  float hoodV = fillSd(-v) * fillSd(0.86 - p.x + az * 0.9 - 0.55);
  float sil = max(inBand, hoodV * step(0.62, p.y));
  vec3 col = mix(black, silver, sil);
  col = mix(col, red, max(band(sdTop - 0.028, 0.009), band(sdBot - 0.028, 0.009)));
  col = mix(col, red, band(v - 0.03, 0.009) * step(0.62, p.y) * fillSd(0.86 - p.x + az * 0.9 - 0.55 - 0.03));
  fin = mix(vec2(0.14, 0.0), vec2(0.32, 0.85), sil);
  return col;
}

// #24 — navy with a rainbow of diagonal flames across the nose and doors
vec3 liv2(vec3 p, vec3 n, inout vec2 fin) {
  vec3 navy = uC[0];
  vec3 cols[5];
  cols[0] = uC[1]; cols[1] = uC[2]; cols[2] = uC[3]; cols[3] = uC[4]; cols[4] = uC[5];
  vec3 col = navy;
  float az = abs(p.z);
  // stripes run diagonally rearward/downward on the sides and fan out on the hood
  float s = p.x * 0.55 + p.y * 1.25 + az * 0.35;
  float fade = smoothstep(-1.4, 0.2, p.x) * (1.0 - smoothstep(1.02, 1.12, p.y));
  for (int i = 0; i < 5; i++) {
    float c = 1.28 - float(i) * 0.105;
    float w = 0.034;
    col = mix(col, cols[i], band(s - c, w) * fade);
  }
  fin = vec2(0.22, 0.0);
  return col;
}

// #18 — candy yellow with scattered candy dots on the lower body
vec3 liv3(vec3 p, vec3 n, inout vec2 fin) {
  vec3 yellow = uC[0];
  vec3 col = yellow;
  float az = abs(p.z);
  // dots projected along the dominant axis of the surface
  vec2 q = abs(n.z) > 0.55 ? vec2(p.x, p.y) : vec2(p.x, az + 3.0);
  float cell = 0.34;
  vec2 g = floor(q / cell);
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 id = g + vec2(float(i), float(j));
    float h = hash21(id);
    if (h > 0.8) continue;
    vec2 c = (id + 0.5 + (vec2(hash21(id + 7.1), hash21(id + 3.3)) - 0.5) * 0.6) * cell;
    float r = 0.06 + 0.075 * hash21(id + 1.7);
    float dens = abs(n.z) > 0.55 ? 0.25 + 0.75 * smoothstep(0.95, 0.35, p.y) : (p.x > 1.0 || p.x < -1.9 ? 0.55 : 0.0);
    if (hash21(id + 9.9) > dens) continue;
    float d = length(q - c) - r;
    int k = int(hash21(id + 4.2) * 5.0);
    vec3 dc = k == 0 ? uC[1] : k == 1 ? uC[2] : k == 2 ? uC[3] : k == 3 ? uC[4] : uC[5];
    col = mix(col, dc * 0.55, fillSd(d + 0.004) * 0.6);
    col = mix(col, dc, fillSd(d));
    col = mix(col, vec3(1.0), fillSd(length(q - c + vec2(r * 0.35, -r * 0.4)) - r * 0.22) * fillSd(d) * 0.7);
  }
  fin = vec2(0.24, 0.0);
  return col;
}

// #48 — deep blue top, white lower sides with a swept silver divider
vec3 liv4(vec3 p, vec3 n, inout vec2 fin) {
  vec3 blue = uC[0], white = uC[1], silver = uC[2];
  float edge = sweepY(p.x, -2.4, 0.64, 1.6, 0.30) + 0.05 * sin(p.x * 1.4);
  float sd = p.y - edge;
  vec3 col = mix(blue, white, fillSd(sd));
  col = mix(col, silver, band(sd - 0.04, 0.02));
  float az = abs(p.z);
  col = mix(col, white, band(az - 0.30, 0.035) * step(0.9, p.y) * (1.0 - smoothstep(-1.9, -2.2, p.x)));
  fin = vec2(0.25, band(sd - 0.04, 0.02) * 0.8);
  return col;
}

// #9 — royal blue with a big yellow nose sweep and yellow side spear
vec3 liv5(vec3 p, vec3 n, inout vec2 fin) {
  vec3 blue = uC[0], yellow = uC[1], white = uC[2];
  float az = abs(p.z);
  float nose = p.x - (1.35 + 0.55 * smoothstep(0.1, 0.95, az)) + (p.y - 0.6) * 0.8;
  float spearTop = sweepY(p.x, -2.4, 0.38, 1.4, 0.72);
  float spearBot = sweepY(p.x, -2.4, 0.34, 1.4, 0.44);
  float spear = fillSd(max(p.y - spearTop, spearBot - p.y)) * smoothstep(-2.3, -1.9, p.x);
  float yel = max(fillSd(-nose), spear);
  vec3 col = mix(blue, yellow, yel);
  col = mix(col, white, band(nose + 0.03, 0.01));
  fin = vec2(0.24, 0.0);
  return col;
}

// #66 — satin graphite with red slashes and a red nose
vec3 liv6(vec3 p, vec3 n, inout vec2 fin) {
  vec3 grey = uC[0], red = uC[1], dark = uC[2];
  float az = abs(p.z);
  float s1 = lineSd(p.xy, vec2(-0.2, 0.2), vec2(0.45, 0.95));
  float s2 = lineSd(p.xy, vec2(-0.55, 0.2), vec2(0.1, 0.95));
  float slash = fillSd(max(-s1, s2)) * step(0.0, -s2 + 1.0);
  float slash2 = fillSd(max(-lineSd(p.xy, vec2(-0.75, 0.2), vec2(-0.1, 0.95)), lineSd(p.xy, vec2(-0.86, 0.2), vec2(-0.21, 0.95))));
  float nose = fillSd(-(p.x - 2.05 + az * 0.35));
  float r = max(max(slash, slash2), nose) * step(p.y, 1.0);
  vec3 col = mix(grey, red, r);
  col = mix(col, dark, fillSd(-(p.x + 1.9)) * step(0.85, p.y));
  fin = mix(vec2(0.36, 0.55), vec2(0.24, 0.0), r);
  return col;
}

// #11 — purple top, white sides, orange stripe
vec3 liv7(vec3 p, vec3 n, inout vec2 fin) {
  vec3 purple = uC[0], white = uC[1], orange = uC[2];
  float edge = sweepY(p.x, -2.4, 0.74, 2.2, 0.66);
  float sd = p.y - edge;
  vec3 col = mix(purple, white, fillSd(sd));
  float st = sweepY(p.x, -2.4, 0.36, 2.2, 0.28);
  col = mix(col, orange, band(p.y - st, 0.035));
  col = mix(col, orange, band(sd + 0.045, 0.012));
  fin = vec2(0.24, 0.0);
  return col;
}

// #88 — tractor green with yellow lower sweep and yellow hood stripes
vec3 liv8(vec3 p, vec3 n, inout vec2 fin) {
  vec3 green = uC[0], yellow = uC[1], dark = uC[2];
  float az = abs(p.z);
  float edge = sweepY(p.x, -2.4, 0.36, 2.2, 0.52);
  float sd = p.y - edge;
  vec3 col = mix(green, yellow, fillSd(sd));
  col = mix(col, dark, band(sd - 0.03, 0.01));
  float hs = band(az - 0.42, 0.045) * step(0.62, p.y) * step(p.x, 2.3);
  col = mix(col, yellow, hs * step(p.x, 2.3) * (1.0 - step(-1.8, p.x) * step(p.x, 0.7) * step(1.02, p.y)));
  fin = vec2(0.26, 0.0);
  return col;
}

// #20 — orange with a white side band and black rocker accents
vec3 liv9(vec3 p, vec3 n, inout vec2 fin) {
  vec3 orange = uC[0], white = uC[1], black = uC[2];
  float az = abs(p.z);
  float c = sweepY(p.x, -2.4, 0.46, 2.2, 0.52);
  vec3 col = orange;
  col = mix(col, white, band(p.y - c, 0.06));
  col = mix(col, black, band(p.y - c - 0.085, 0.012));
  col = mix(col, black, band(p.y - c + 0.085, 0.012));
  // white hood & roof centre stripe
  col = mix(col, white, band(az, 0.10) * step(0.66, p.y));
  col = mix(col, black, band(az - 0.125, 0.012) * step(0.66, p.y));
  fin = vec2(0.24, 0.0);
  return col;
}

// pace car — white with twin red / blue side stripes and a blue roof
vec3 liv10(vec3 p, vec3 n, inout vec2 fin) {
  vec3 white = uC[0], red = uC[1], blue = uC[2];
  vec3 col = white;
  float c = sweepY(p.x, -2.4, 0.33, 2.2, 0.36);
  col = mix(col, red, band(p.y - c, 0.03));
  col = mix(col, blue, band(p.y - c - 0.075, 0.02));
  col = mix(col, blue, fillSd(1.12 - p.y) * step(abs(p.z), 0.8));
  fin = vec2(0.2, 0.1);
  return col;
}

vec3 livery(int id, vec3 p, vec3 n, inout vec2 fin) {
  if (id == 10) return liv10(p, n, fin);
  if (id == 0) return liv0(p, n, fin);
  if (id == 1) return liv1(p, n, fin);
  if (id == 2) return liv2(p, n, fin);
  if (id == 3) return liv3(p, n, fin);
  if (id == 4) return liv4(p, n, fin);
  if (id == 5) return liv5(p, n, fin);
  if (id == 6) return liv6(p, n, fin);
  if (id == 7) return liv7(p, n, fin);
  if (id == 8) return liv8(p, n, fin);
  return liv9(p, n, fin);
}
`;
