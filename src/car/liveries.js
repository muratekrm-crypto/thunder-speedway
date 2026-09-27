// The field: ten fictional teams in schemes that nod to classic stock-car
// paint jobs. Palettes are sRGB hex; `livery` selects the GLSL design,
// `make` indexes MAKES (0 VORTEX SS, 1 ARROWHEAD GT, 2 KESTREL XR).
// Stats (0..1) tune the car in the sim: power, handling (grip), drafting.
export const CARS = [
  {
    number: '43', driver: 'Riley Vance', team: 'Sunline Motorsports', sponsor: 'SUNTRACK', make: 0, livery: 0,
    palette: ['#1d8fd8', '#ff2b2b', '#ffffff'],
    numStyle: { font: 'Archivo Black', fill: '#ffffff', outlines: [['#ff2b2b', 0.1], ['#0b1f3a', 0.2]], shadow: null, skew: 0.1 },
    logo: 'suntrack', logoColors: { red: '#e8161b', blue: '#12357a' },
    swatch: ['#1d8fd8', '#ff2b2b'], stats: { power: 0.84, handling: 0.9, draft: 0.86 }, grime: 0.9,
  },
  {
    number: '3', driver: 'Dana Cole', team: 'Blackwing Racing', sponsor: 'NIGHTHAWK', make: 0, livery: 1,
    palette: ['#0b0c0e', '#b9bec6', '#d0101c'],
    numStyle: { font: 'Russo One', fill: '#e9edf2', outlines: [['#d0101c', 0.09], ['#0b0c0e', 0.15]], shadow: null, skew: 0.18 },
    logo: 'nighthawk', logoColors: { red: '#d0101c' },
    swatch: ['#0b0c0e', '#b9bec6'], stats: { power: 0.92, handling: 0.86, draft: 0.9 }, grime: 1,
  },
  {
    number: '24', driver: 'Marcus Webb', team: 'Prism Motorsports', sponsor: 'VOLT', make: 0, livery: 2,
    palette: ['#15215a', '#e8161b', '#ff8c1a', '#ffd21f', '#1fb24a', '#1aa3e8'],
    numStyle: { font: 'Racing Sans One', fill: '#ffd21f', outlines: [['#e8161b', 0.1], ['#0b0f22', 0.18]], shadow: null, skew: 0.08 },
    logo: 'volt', logoColors: { yellow: '#ffd21f', red: '#e8161b' },
    swatch: ['#15215a', '#ffd21f'], stats: { power: 0.88, handling: 0.88, draft: 0.88 }, grime: 0.9,
  },
  {
    number: '18', driver: 'Kai Tanaka', team: 'Candy Lane Racing', sponsor: 'SUGAR RUSH', make: 2, livery: 3,
    palette: ['#ffcf12', '#e21a2c', '#2156c9', '#1d9b47', '#ff7a12', '#6b3a1f'],
    numStyle: { font: 'Archivo Black', fill: '#15171b', outlines: [['#ffffff', 0.1], ['#e21a2c', 0.18]], shadow: null, skew: 0.06 },
    logo: 'sugarrush', logoColors: { red: '#e21a2c', brown: '#4a2512' },
    swatch: ['#ffcf12', '#e21a2c'], stats: { power: 0.86, handling: 0.87, draft: 0.9 }, grime: 0.8,
  },
  {
    number: '48', driver: 'Wyatt Boone', team: 'Summit Racing Group', sponsor: 'POWERPRO', make: 1, livery: 4,
    palette: ['#0a4aa6', '#f4f6f8', '#aab2bd'],
    numStyle: { font: 'Barlow Condensed', weight: 'italic 900', fill: '#ffffff', outlines: [['#0a2a66', 0.12]], shadow: 'rgba(0,0,0,0.35)', skew: 0.04 },
    logo: 'powerpro', logoColors: { blue: '#0a4aa6' },
    swatch: ['#0a4aa6', '#f4f6f8'], stats: { power: 0.9, handling: 0.91, draft: 0.84 }, grime: 0.9,
  },
  {
    number: '9', driver: 'Elena Cruz', team: 'Keystone Motorsports', sponsor: 'AUTOCORE', make: 0, livery: 5,
    palette: ['#0b3c9c', '#ffd21f', '#ffffff'],
    numStyle: { font: 'Russo One', fill: '#ffffff', outlines: [['#ffd21f', 0.1], ['#06205a', 0.18]], shadow: null, skew: 0.14 },
    logo: 'autocore', logoColors: { blue: '#0b3c9c', yellow: '#ffd21f' },
    swatch: ['#0b3c9c', '#ffd21f'], stats: { power: 0.87, handling: 0.92, draft: 0.87 }, grime: 0.9,
  },
  {
    number: '66', driver: 'Jesse Hart', team: 'Phantom Works', sponsor: 'PHANTOM', make: 1, livery: 6,
    palette: ['#3a3e45', '#d0101c', '#16181c'],
    numStyle: { font: 'Racing Sans One', fill: '#d0101c', outlines: [['#ffffff', 0.08], ['#101114', 0.16]], shadow: null, skew: 0.1 },
    logo: 'phantom', logoColors: { red: '#d0101c' },
    swatch: ['#3a3e45', '#d0101c'], stats: { power: 0.93, handling: 0.83, draft: 0.88 }, grime: 1.1,
  },
  {
    number: '11', driver: 'Nova Reyes', team: 'Crossroads Racing', sponsor: 'SWIFTSHIP', make: 2, livery: 7,
    palette: ['#4d148c', '#f4f5f7', '#ff6a00'],
    numStyle: { font: 'Anton', fill: '#ffffff', outlines: [['#ff6a00', 0.09], ['#2a0a52', 0.17]], shadow: null, skew: 0.12 },
    logo: 'swiftship', logoColors: { purple: '#4d148c', orange: '#ff6a00' },
    swatch: ['#4d148c', '#ff6a00'], stats: { power: 0.89, handling: 0.89, draft: 0.89 }, grime: 0.9,
  },
  {
    number: '88', driver: 'Colt Maddox', team: 'Greenfield Racing', sponsor: 'MEADOW', make: 1, livery: 8,
    palette: ['#2e7d32', '#ffd900', '#10301a'],
    numStyle: { font: 'Barlow Condensed', weight: 'italic 900', fill: '#ffd900', outlines: [['#10301a', 0.14]], shadow: 'rgba(0,0,0,0.3)', skew: 0.04 },
    logo: 'meadow', logoColors: { yellow: '#ffd900', green: '#2e7d32' },
    swatch: ['#2e7d32', '#ffd900'], stats: { power: 0.85, handling: 0.9, draft: 0.91 }, grime: 1,
  },
  {
    number: '20', driver: 'Sam Whitaker', team: 'Buildline Racing', sponsor: 'BUILDMART', make: 2, livery: 9,
    palette: ['#f96302', '#ffffff', '#141414'],
    numStyle: { font: 'Archivo Black', fill: '#ffffff', outlines: [['#141414', 0.12]], shadow: 'rgba(0,0,0,0.3)', skew: 0.08 },
    logo: 'buildmart', logoColors: { orange: '#f96302' },
    swatch: ['#f96302', '#ffffff'], stats: { power: 0.9, handling: 0.86, draft: 0.88 }, grime: 1,
  },
];

// Pace car: white with red and blue stripes, light bar added in the game.
export const PACE_CAR = {
  number: 'PACE CAR', driver: 'Race Control', team: 'Thunder Speedway', sponsor: 'THUNDER CUP', make: 0, livery: 10,
  palette: ['#f2f3f5', '#c8102e', '#0a3a8a'],
  numStyle: { font: 'Barlow Condensed', weight: 'italic 900', fill: '#0a3a8a', outlines: [['#ffffff', 0.06]], shadow: null, skew: 0.12 },
  numSize: [1.3, 0.36], numY: 0.52, roofX: -0.52,
  logo: 'suntrack', logoColors: { red: '#c8102e', blue: '#0a3a8a' },
  swatch: ['#f2f3f5', '#c8102e'], stats: { power: 0.5, handling: 0.9, draft: 0.5 }, grime: 0.15, nutColor: '#9aa0a8',
};
