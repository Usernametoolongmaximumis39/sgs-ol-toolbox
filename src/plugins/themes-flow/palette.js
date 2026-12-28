const fields = ['bg', 'bg2', 'surface', 'raised', 'text', 'muted', 'accent', 'accent2', 'border', 'danger'];

// Each row supplies complete foreground/background pairs. Scheme, fonts,
// corner radius and the selected theme ID remain owned by the base theme.
const dark = {
  neutral: ['#1a1d21', '#262a30', '#22262c', '#2d333b', '#f7f8fa', '#b9c0c9', '#e4d5b8', '#b4cfe0', '#616971', '#ffaaa2'],
  own: ['#241b10', '#412b15', '#2c2115', '#392a18', '#fff2d9', '#d4c0a2', '#ffd07c', '#ffe4a9', '#896840', '#ffaaa2'],
  fire: ['#261319', '#481d22', '#341b20', '#422128', '#fff0e9', '#e0bcb9', '#ffac8b', '#f6d083', '#965757', '#ffafbd'],
  shanhe: ['#102128', '#143743', '#142b33', '#1b3540', '#ebf8f5', '#afd2d2', '#86e0d1', '#a0d1f4', '#547e83', '#ffb7a6'],
};
const light = {
  neutral: ['#f7f7f6', '#e7e9ed', '#ffffff', '#ebeef1', '#232934', '#4e5866', '#475369', '#40596a', '#959fa9', '#922333'],
  own: ['#fff9ee', '#ffe9bf', '#fffdf6', '#fff0d3', '#352614', '#69502c', '#824200', '#753e1b', '#b78a4c', '#972421'],
  fire: ['#fff7f3', '#ffdfcf', '#fffdf9', '#ffece4', '#391921', '#694047', '#992b18', '#843925', '#c58075', '#94123b'],
  shanhe: ['#f3faf8', '#d7eee9', '#fbfffe', '#e2f2ef', '#143139', '#385b60', '#075e5b', '#1b526a', '#73a29e', '#922b31'],
};

function mix(from, to, amount) {
  if (!/^#[\da-f]{6}$/i.test(from) || amount === 1) return to;
  let result = '#';
  for (const offset of [1, 3, 5]) {
    const a = parseInt(from.slice(offset, offset + 2), 16), b = parseInt(to.slice(offset, offset + 2), 16);
    result += Math.round(a + (b - a) * amount).toString(16).padStart(2, '0');
  }
  return result;
}

export function palette(mode, scheme, strength, reduced, start, step = 1) {
  const table = scheme === 'light' ? light : dark;
  const family = mode === 'first' || mode === 'finale' ? 'fire' : mode;
  const tokens = {};
  fields.forEach((key, i) => {
    const color = mix(table.neutral[i], table[family][i], strength === 'vivid' ? 1 : 0.57);
    tokens[key] = mix(start?.[key], color, step);
  });
  const { bg, bg2, surface, raised } = tokens;
  const angle = family === 'shanhe' ? '152deg' : family === 'fire' ? '128deg' : '115deg';
  tokens.backdrop = 'radial-gradient(ellipse at 100% 0%,' + bg2 + ',transparent 70%),linear-gradient(' + angle + ',' + bg + ',' + surface + ')';
  tokens.card = 'linear-gradient(' + angle + ',' + surface + ' 24%,' + raised + ')';
  tokens.compact = 'linear-gradient(' + angle + ',' + raised + ',' + bg2 + ')';
  tokens.motion = reduced ? '0ms' : '180ms';
  return tokens;
}
