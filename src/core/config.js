// Real-world reference: NASCAR Cup "Next Gen" car (2022+) and a 2.5-mile
// superspeedway. Units: meters, kilograms, seconds, radians.
export const CAR = {
  length: 4.93,          // 193.9 in
  width: 1.994,          // 78.5 in
  height: 1.283,         // 50.5 in
  wheelbase: 2.794,      // 110 in
  frontOverhang: 1.03,
  tireRadius: 0.345,     // 18 in wheel + low-profile slick
  tireWidth: 0.305,
  rimRadius: 0.2286,     // 18 in
  trackHalf: 0.80,       // wheel-center half track
};
CAR.axleF = CAR.length / 2 - CAR.frontOverhang;          //  1.435
CAR.axleR = CAR.axleF - CAR.wheelbase;                   // -1.359

export const PHYS = {
  mass: 1590,            // car + driver + fuel
  inertiaZ: 2750,
  cgHeight: 0.42,
  frontWeight: 0.51,
  powerKW: 380,          // ~510 hp tapered-spacer superspeedway package
  redline: 9000,
  shiftUp: 8600,
  shiftDown: 5600,
  gears: [2.87, 1.93, 1.45, 1.15, 0.96],
  finalDrive: 3.80,
  drivetrainEff: 0.91,
  cdA: 0.92,             // drag area (m^2)
  clA: 1.20,             // downforce area (m^2)
  aeroBalance: 0.42,     // front share of downforce
  rho: 1.225,
  mu: 1.45,              // peak tire friction at nominal load
  loadSens: 0.08,
  cornerStiff: 17.5,     // per-radian cornering stiffness / axle load
  relaxLen: 0.55,        // tire relaxation length (m)
  brakeG: 1.45,
  brakeBias: 0.57,
  rollRes: 0.013,
};

export const TRACK = {
  surfaceWidth: 15.0,    // racing surface (d = 0 .. 15)
  apronWidth: 7.0,
  wallOffset: 0.25,      // SAFER barrier face beyond the surface edge
  bankTurn: 31,
  bankTriOval: 18,
  bankBack: 3,
};

// Graphics presets. "ultra" renders a drawing buffer of at least 2560x1440.
export const PRESETS = {
  ultra: { label: '2K Ultra', minBuffer: [2560, 1440], msaa: 4, gtao: true, bloom: true, shadowMap: 4096, liveryPPM: 256, heroPPM: 400 },
  high: { label: 'High', maxDpr: 2, msaa: 4, gtao: false, bloom: true, shadowMap: 2048, liveryPPM: 256, heroPPM: 360 },
  performance: { label: 'Performance', fixedDpr: 0.8, msaa: 0, gtao: false, bloom: false, shadowMap: 1024, liveryPPM: 192, heroPPM: 256 },
};
