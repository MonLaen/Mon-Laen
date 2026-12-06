import { useState } from 'react'

/** Graphique simple à une série (ligne ou barres), avec infobulle au survol et ligne de seuil facultative */
export function Chart({
  data,
  type = 'line',
  format = (v) => String(Math.round(v)),
  threshold,
  thresholdLabel,
  height = 160,
  color = '#11694a',
  min,
}: {
  data: { label: string; value: number }[]
  type?: 'line' | 'bar'
  format?: (v: number) => string
  threshold?: number
  thresholdLabel?: string
  height?: number
  color?: string
  min?: number
}) {
  const [hover, setHover] = useState<number | null>(null)
  const W = 600
  const H = height
  const pad = { l: 44, r: 8, t: 10, b: 22 }
  const values = data.map((d) => d.value)
  const lo = min ?? 0
  const hi = Math.max(...values, threshold ?? -Infinity) * 1.08 || 1
  const x = (i: number) => pad.l + (data.length <= 1 ? 0 : (i * (W - pad.l - pad.r)) / (data.length - 1))
  const y = (v: number) => pad.t + (H - pad.t - pad.b) * (1 - (v - lo) / (hi - lo))
  const ticks = [lo, lo + (hi - lo) / 2, hi]
  const bw = Math.max(2, (W - pad.l - pad.r) / data.length - 2)
  const bx = (i: number) => pad.l + (i * (W - pad.l - pad.r)) / data.length + 1
  const path = data.map((d, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(d.value).toFixed(1)}`).join(' ')
  const h = hover !== null ? data[hover] : null
  return (
    <div className="relative">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" onMouseLeave={() => setHover(null)}>
        {ticks.map((t, i) => (
          <g key={i}>
            <line x1={pad.l} x2={W - pad.r} y1={y(t)} y2={y(t)} stroke="#e5e5e0" strokeWidth={1} />
            <text x={pad.l - 6} y={y(t) + 4} textAnchor="end" fontSize={10} fill="#69716d">
              {format(t)}
            </text>
          </g>
        ))}
        {type === 'line' ? (
          <path d={path} fill="none" stroke={color} strokeWidth={2} strokeLinejoin="round" />
        ) : (
          data.map((d, i) => {
            const top = y(d.value)
            const base = y(lo)
            const hgt = Math.max(0, base - top)
            const rr = Math.min(4, bw / 2, hgt)
            return <path key={i} d={`M${bx(i)},${base} V${top + rr} Q${bx(i)},${top} ${bx(i) + rr},${top} H${bx(i) + bw - rr} Q${bx(i) + bw},${top} ${bx(i) + bw},${top + rr} V${base} Z`} fill={color} opacity={hover === null || hover === i ? 1 : 0.55} />
          })
        )}
        {threshold !== undefined && (
          <g>
            <line x1={pad.l} x2={W - pad.r} y1={y(threshold)} y2={y(threshold)} stroke="#c23b2e" strokeWidth={1.5} strokeDasharray="5 4" />
            {thresholdLabel && (
              <text x={W - pad.r} y={y(threshold) - 4} textAnchor="end" fontSize={10} fill="#c23b2e">
                {thresholdLabel}
              </text>
            )}
          </g>
        )}
        {[0, Math.floor((data.length - 1) / 2), data.length - 1].map((i) =>
          data[i] ? (
            <text key={i} x={type === 'bar' ? bx(i) + bw / 2 : x(i)} y={H - 6} textAnchor={i === 0 ? 'start' : i === data.length - 1 ? 'end' : 'middle'} fontSize={10} fill="#69716d">
              {data[i].label}
            </text>
          ) : null,
        )}
        {hover !== null && type === 'line' && (
          <g>
            <line x1={x(hover)} x2={x(hover)} y1={pad.t} y2={H - pad.b} stroke="#69716d" strokeWidth={1} />
            <circle cx={x(hover)} cy={y(data[hover].value)} r={4.5} fill={color} stroke="#fff" strokeWidth={2} />
          </g>
        )}
        {data.map((_, i) => (
          <rect key={i} x={(type === 'bar' ? bx(i) : x(i)) - (type === 'bar' ? 1 : (W - pad.l - pad.r) / data.length / 2)} y={0} width={(W - pad.l - pad.r) / data.length + 2} height={H} fill="transparent" onMouseEnter={() => setHover(i)} onTouchStart={() => setHover(i)} />
        ))}
      </svg>
      {h && (
        <div className="pointer-events-none absolute top-0 right-0 rounded-lg bg-ink px-2.5 py-1.5 text-xs text-white shadow">
          {h.label} · <b>{format(h.value)}</b>
        </div>
      )}
    </div>
  )
}
