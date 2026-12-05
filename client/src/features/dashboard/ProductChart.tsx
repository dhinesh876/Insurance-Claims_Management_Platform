import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'

/** Render a responsive chart of claim volume grouped by product. */
export default function ProductChart({ data }: { data: Array<{ name:string; count:number }> }) {
  return <ResponsiveContainer width="100%" height={240}>
    <BarChart data={data} margin={{ top: 12, left: -20, right: 10, bottom: 4 }}>
      <CartesianGrid vertical={false} stroke="#e2e8e6"/>
      <XAxis dataKey="name" tick={{fontSize:11}}/>
      <YAxis allowDecimals={false} tick={{fontSize:11}}/>
      <Tooltip/>
      <Bar name="Claims" dataKey="count" fill="#16857b" radius={[5,5,0,0]}/>
    </BarChart>
  </ResponsiveContainer>
}
