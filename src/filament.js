// Filament types, ready-made colours and finishes. Colours are 0xRRGGBB numbers.

export const KINDS = { single: 'Single', gradient: 'Gradient', dual: 'Dual', tri: 'Triple' };
export const COLOUR_COUNT = { single: 1, gradient: 5, dual: 2, tri: 3 };
export const FINISHES = { silk: 'Silk', satin: 'Satin', matte: 'Matte' };

export const PRESETS = {
  single: {
    Pearl: [0xf1ece4], Black: [0x1b1b1e], Silver: [0xb4b8be], Gold: [0xd6a33a], Copper: [0xc26b42], Red: [0xc8202f],
    Rose: [0xe98fa8], Cobalt: [0x1746c8], Petrol: [0x0c6b78], Emerald: [0x0d8a55], Lilac: [0xa99be0], Sand: [0xd8c3a0],
  },
  gradient: {
    Pastel: [0x5fc3d8, 0xf0dd7a, 0xf09cc0, 0xa9a0e6, 0x6cc6da],
    Rainbow: [0xe0322f, 0xf3a21b, 0x35a852, 0x1f6fdc, 0x8a3fc4],
    Lagoon: [0x0b4fd6, 0x0aa5a0, 0x2fbf71, 0x14b3b8, 0x1573e6],
    Sunset: [0xf6c445, 0xf28a3c, 0xe04f5f, 0xa13f8f, 0x4b3fa0],
    Forest: [0x1f5c3a, 0x5f9e3f, 0xd3cf6a, 0x8fb04a, 0x2f7a55],
    Galaxy: [0x241a4a, 0x5a2d91, 0xc04a9b, 0x3a62c9, 0x18254f],
    Metals: [0xd6a33a, 0xc9ccd1, 0xc26b42, 0xe9dcc3, 0x8f7a5a],
    Greys: [0xf0f0f0, 0xb5b6ba, 0x6d6f75, 0x2a2b2f, 0x8c8e94],
  },
  dual: {
    'Blue and green': [0x0a56d8, 0x12a86a], 'Pink and gold': [0xe8629a, 0xe0aa3c], 'Purple and teal': [0x7a35c9, 0x12a5a8],
    'Black and red': [0x1c1b20, 0xc91f34], 'Gold and silver': [0xd9a334, 0xc3c7cd], 'Pink and blue': [0xf089b4, 0x4f9fe6],
    'Copper and petrol': [0xc9703f, 0x0d6f7d], 'Black and gold': [0x1d1c1f, 0xd8a235], 'Lilac and lime': [0xa794ea, 0xb9d64a],
  },
  tri: {
    'Red, gold and blue': [0xd2283a, 0xe2ab35, 0x1f5fd6], 'Pink, teal and violet': [0xf07fae, 0x1fb0ad, 0x7b46cf],
    'Gold, silver and copper': [0xdaa537, 0xc5c9cf, 0xc46c42], 'Blue, green and purple': [0x1c62e0, 0x1fae6c, 0x7f3fcb],
    'Black, red and gold': [0x1c1b1f, 0xc9202f, 0xdaa431], 'Peach, mint and sky': [0xf7b08c, 0x8fdcc0, 0x86bff2],
  },
};

export const hex = (n) => `#${n.toString(16).padStart(6, '0')}`;

/** Settings for a type and its colours. Unused colour slots repeat the first colours. */
export function filament(kind, colours) {
  const c = Object.fromEntries([1, 2, 3, 4, 5].map((n, i) => [`c${n}`, colours[i % colours.length]]));
  return { kind, ...c };
}

/** A CSS background that shows how a filament looks. */
export function swatch(kind, colours) {
  const c = colours.slice(0, COLOUR_COUNT[kind]).map(hex);
  if (kind === 'single') return c[0];
  if (kind === 'gradient') return `linear-gradient(0deg, ${c})`;
  if (kind === 'dual') return `linear-gradient(90deg, ${c[0]} 38%, ${c[1]} 62%)`;
  return `conic-gradient(${c[0]} 25%, ${c[1]} 42% 58%, ${c[2]} 75% 92%, ${c[0]})`;
}
