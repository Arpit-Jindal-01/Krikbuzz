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

const UnionJack = ({ size }: { size: number }) => (
  <g>
    <rect width={size} height={size} fill="#012169" />
    <path d={`M0 0 L${size} ${size} M${size} 0 L0 ${size}`} stroke="#fff" strokeWidth={size * 0.2} />
    <path d={`M0 0 L${size} ${size} M${size} 0 L0 ${size}`} stroke="#C8102E" strokeWidth={size * 0.07} />
    <path d={`M${size / 2} 0 V${size} M0 ${size / 2} H${size}`} stroke="#fff" strokeWidth={size * 0.34} />
    <path d={`M${size / 2} 0 V${size} M0 ${size / 2} H${size}`} stroke="#C8102E" strokeWidth={size * 0.2} />
  </g>
);

export const FLAGS: Record<string, JSX.Element> = {
  IND: (
    <g>
      <rect width="48" height="16" fill="#FF9933" />
      <rect y="16" width="48" height="16" fill="#fff" />
      <rect y="32" width="48" height="16" fill="#138808" />
      <circle cx="24" cy="24" r="6" fill="none" stroke="#000080" strokeWidth="1.4" />
      <circle cx="24" cy="24" r="1" fill="#000080" />
      {Array.from({ length: 12 }, (_, i) => {
        const a = (i * Math.PI) / 6;
        return <line key={i} x1={24} y1={24} x2={24 + Math.cos(a) * 6} y2={24 + Math.sin(a) * 6} stroke="#000080" strokeWidth=".6" />;
      })}
    </g>
  ),
  AUS: (
    <g>
      <rect width="48" height="48" fill="#012169" />
      <UnionJack size={24} />
      <polygon points={star(12, 36, 7, 7)} fill="#fff" />
      <polygon points={star(36, 36, 2.6)} fill="#fff" />
      <polygon points={star(31, 22, 2.4)} fill="#fff" />
      <polygon points={star(41, 20, 2.4)} fill="#fff" />
      <polygon points={star(36, 10, 2.6)} fill="#fff" />
    </g>
  ),
  ENG: (
    <g>
      <rect width="48" height="48" fill="#fff" />
      <rect x="20" width="8" height="48" fill="#CE1124" />
      <rect y="20" width="48" height="8" fill="#CE1124" />
    </g>
  ),
  NZL: (
    <g>
      <rect width="48" height="48" fill="#00247D" />
      <UnionJack size={24} />
      {[[36, 12], [30, 24], [42, 22], [36, 38]].map(([x, y], i) => (
        <g key={i}>
          <polygon points={star(x, y, 4.2)} fill="#fff" />
          <polygon points={star(x, y, 3)} fill="#CC142B" />
        </g>
      ))}
    </g>
  ),
};
