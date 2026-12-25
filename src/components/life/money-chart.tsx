import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

export default function MoneyChart({ data }: { data: { name: string; value: number }[] }) {
  return (
    <div className="mt-4 h-56 rounded-2xl bg-card p-4 shadow-card">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data}>
          <XAxis dataKey="name" stroke="var(--muted)" fontSize={12} />
          <YAxis stroke="var(--muted)" fontSize={12} />
          <Tooltip />
          <Bar dataKey="value" fill="var(--accent)" radius={6} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
