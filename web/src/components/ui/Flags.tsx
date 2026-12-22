/** Simplified national flags drawn in SVG (square, to be clipped to a circle). Recognisable at 24px. */
const star = (cx: number, cy: number, r: number, n = 5, rot = -90) => {
  const pts: string[] = [];
  for (let i = 0; i < n * 2; i++) {
    const a = ((rot + (i * 180) / n) * Math.PI) / 180;
    const rad = i % 2 ? r * (n === 5 ? 0.4 : 0.5) : r;
    pts.push(`${(cx + Math.cos(a) * rad).toFixed(2)},${(cy + Math.sin(a) * rad).toFixed(2)}`);
  }
  return pts.join(' ');
};

/** Union Jack at w x h (the real flag is 2:1, so it is drawn for any box and not clipped). */
const UnionJack = ({ w, h }: { w: number; h: number }) => (
  <g>
    <rect width={w} height={h} fill="#012169" />
    <path d={`M0 0 L${w} ${h} M${w} 0 L0 ${h}`} stroke="#fff" strokeWidth={h * 0.2} />
    <path d={`M0 0 L${w} ${h} M${w} 0 L0 ${h}`} stroke="#C8102E" strokeWidth={h * 0.07} />
    <path d={`M${w / 2} 0 V${h} M0 ${h / 2} H${w}`} stroke="#fff" strokeWidth={h * 0.34} />
    <path d={`M${w / 2} 0 V${h} M0 ${h / 2} H${w}`} stroke="#C8102E" strokeWidth={h * 0.2} />
  </g>
);

/** Flags are drawn whole at their true 3:2 proportions (72 x 48). TeamCrest scales the entire flag to sit inside the circle. */
export const FLAG_W = 72;
export const FLAG_H = 48;
export const FLAGS: Record<string, JSX.Element> = {
  IND: (
    <g>
      <rect width="72" height="16" fill="#FF9933" />
      <rect y="16" width="72" height="16" fill="#fff" />
      <rect y="32" width="72" height="16" fill="#138808" />
      <circle cx="36" cy="24" r="6.4" fill="none" stroke="#000080" strokeWidth="1.3" />
      <circle cx="36" cy="24" r="1" fill="#000080" />
      {Array.from({ length: 12 }, (_, i) => {
        const a = (i * Math.PI) / 6;
        return <line key={i} x1={36} y1={24} x2={36 + Math.cos(a) * 6.4} y2={24 + Math.sin(a) * 6.4} stroke="#000080" strokeWidth=".6" />;
      })}
    </g>
  ),
  AUS: (
    <g>
      <rect width="72" height="48" fill="#012169" />
      <UnionJack w={36} h={24} />
      <polygon points={star(18, 36, 7.5, 7)} fill="#fff" />
      <polygon points={star(54, 38, 3.4)} fill="#fff" />
      <polygon points={star(46, 24, 3)} fill="#fff" />
      <polygon points={star(62, 22, 3)} fill="#fff" />
      <polygon points={star(54, 10, 3.4)} fill="#fff" />
    </g>
  ),
  ENG: (
    <g>
      <rect width="72" height="48" fill="#fff" />
      <rect x="31" width="10" height="48" fill="#CE1124" />
      <rect y="19" width="72" height="10" fill="#CE1124" />
    </g>
  ),
  NZL: (
    <g>
      <rect width="72" height="48" fill="#00247D" />
      <UnionJack w={36} h={24} />
      {[[54, 12], [45, 24], [63, 22], [54, 38]].map(([x, y], i) => (
        <g key={i}>
          <polygon points={star(x, y, 4.4)} fill="#fff" />
          <polygon points={star(x, y, 3.1)} fill="#CC142B" />
        </g>
      ))}
    </g>
  ),
};
