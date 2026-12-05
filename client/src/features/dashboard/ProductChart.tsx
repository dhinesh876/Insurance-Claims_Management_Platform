import { useState } from 'react'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'

/** Render a responsive chart of claim volume grouped by product. */
export default function ProductChart({ data }: { data: Array<{ name:string; count:number }> }) {
  const [compact,setCompact] = useState(false)
  return <ResponsiveContainer width="100%" height={240} onResize={width => setCompact(width < 460)}>
    <BarChart data={data} layout={compact ? 'vertical' : 'horizontal'} margin={{ top: 12, left: compact ? 0 : -20, right: 10, bottom: 4 }}>
      <CartesianGrid vertical={compact} horizontal={!compact} stroke="#e2e8e6"/>
      <XAxis type={compact ? 'number' : 'category'} dataKey={compact ? undefined : 'name'} allowDecimals={false} tick={{fontSize:11}}/>
      <YAxis type={compact ? 'category' : 'number'} dataKey={compact ? 'name' : undefined} width={compact ? 108 : 60}
        tickFormatter={value => typeof value === 'string' ? value.replace(/ Insurance$/, '') : value}
        allowDecimals={false} tick={{fontSize:11}}/>
      <Tooltip/>
      <Bar name="Claims" dataKey="count" fill="#16857b" radius={compact ? [0,5,5,0] : [5,5,0,0]}/>
    </BarChart>
  </ResponsiveContainer>
}
