import { summarizeRegistroCharts, type RegistroChartCustomer } from "@/lib/registro-filters";

export function RegistroCharts({
  customers,
  title = "Gráficas del registro",
  subtitle = "Incluye a todos los clientes que ya abonaron, aunque la racha se haya cortado. Los abonos totales no son la racha.",
}: {
  customers: RegistroChartCustomer[];
  title?: string;
  subtitle?: string;
}) {
  const summary = summarizeRegistroCharts(customers);

  return (
    <section className="space-y-4">
      <div>
        <h2 className="font-display text-2xl font-semibold">{title}</h2>
        <p className="mt-1 text-sm text-muted">{subtitle}</p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi label="Clientes en el registro" value={summary.clientes} />
        <Kpi label="Abonos totales (hasta hoy)" value={summary.abonosTotales} />
        <Kpi label="Clientes que ya abonaron" value={summary.clientesQueAbonaron} />
        <Kpi label="Clientes con racha activa" value={summary.clientesConRacha} />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <BarCard
          title="Abonos totales por usuario de alta"
          empty="Todavía no hay abonos para graficar."
          rows={summary.byUser.map((row) => ({ label: row.label, value: row.abonos }))}
        />
        <BarCard
          title="Clientes que ya abonaron, por usuario de alta"
          empty="Nadie ha abonado todavía."
          rows={summary.byUser.map((row) => ({ label: row.label, value: row.abonaron }))}
        />
        <BarCard
          title="Abonos totales por plataforma"
          empty="Todavía no hay datos de plataforma."
          rows={summary.byPlatform.map((row) => ({ label: row.label, value: row.abonos }))}
        />
        <BarCard
          title="Suma de rachas actuales por usuario de alta"
          empty="Nadie tiene racha ahora mismo."
          rows={summary.byUser.map((row) => ({ label: row.label, value: row.racha }))}
        />
      </div>
    </section>
  );
}

function Kpi({ label, value }: { label: string; value: number }) {
  return (
    <article className="rounded-xl border border-line bg-white p-5 shadow-sm">
      <p className="text-sm text-muted">{label}</p>
      <p className="font-display text-4xl font-semibold">{value}</p>
    </article>
  );
}

function BarCard({
  title,
  rows,
  empty,
}: {
  title: string;
  rows: { label: string; value: number }[];
  empty: string;
}) {
  const max = Math.max(0, ...rows.map((row) => row.value));
  const visible = rows.filter((row) => row.value > 0);

  return (
    <article className="rounded-xl border border-line bg-white p-5 shadow-sm">
      <h3 className="font-display text-xl font-semibold">{title}</h3>
      {visible.length === 0 ? (
        <p className="mt-4 text-sm text-muted">{empty}</p>
      ) : (
        <ul className="mt-4 space-y-3">
          {visible.map((row) => {
            const width = max > 0 ? Math.max(6, Math.round((row.value / max) * 100)) : 0;
            return (
              <li key={row.label}>
                <div className="mb-1 flex items-center justify-between gap-3 text-sm">
                  <span className="font-medium">{row.label}</span>
                  <span className="tabular-nums text-muted">{row.value}</span>
                </div>
                <div className="h-2.5 overflow-hidden rounded-full bg-page">
                  <div className="h-full rounded-full bg-brand" style={{ width: `${width}%` }} />
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </article>
  );
}
