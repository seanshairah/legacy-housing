import { activeStudentBilling } from "../domain/billing";
import { money } from "../domain/finance";
import { Badge } from "./ui";
import type { Actor } from "../domain/access";
// The count Corelith invoices against, shown to the Fund's own administrator
// so every semester invoice can be checked line by line.
export async function BillingPanel({
  actor,
  propertyId,
  currency,
  start,
  months,
}: {
  actor: Actor;
  propertyId: string;
  currency: string;
  start?: string;
  months?: string;
}) {
  const now = new Date();
  const semester =
    start && /^\d{4}-\d{2}$/.test(start)
      ? start
      : `${now.getUTCFullYear()}-${now.getUTCMonth() < 6 ? "01" : "07"}`;
  let report: Awaited<ReturnType<typeof activeStudentBilling>> | null = null,
    problem = "";
  try {
    report = await activeStudentBilling(actor, propertyId, {
      start: semester,
      months: months || "6",
    });
  } catch {
    problem = "Choose a valid first month and a length of 1 to 12 months.";
  }
  const query = `propertyId=${encodeURIComponent(propertyId)}&start=${semester}&months=${report?.months ?? 6}`;
  return (
    <section className="panel">
      <div className="panel-head">
        <h2>Active students for platform billing</h2>
        <Badge>System administration</Badge>
      </div>
      <p className="small muted">
        Counts each resident with a room allocated at any time in the period,
        once. Applicants on a hold, past residents outside the period and empty
        rooms are not counted.
      </p>
      <form method="get" className="inline-fields">
        <input type="hidden" name="property" value={propertyId} />
        <label>
          First month
          <input type="month" name="billingStart" defaultValue={semester} />
        </label>
        <label>
          Months
          <input
            type="number"
            name="billingMonths"
            min={1}
            max={12}
            defaultValue={report?.months ?? 6}
          />
        </label>
        <button className="button secondary">Show period</button>
      </form>
      {problem && (
        <p role="alert" className="notice error">
          {problem}
        </p>
      )}
      {report && (
        <>
          <div className="table-wrap">
            <table>
              <tbody>
                <tr>
                  <th scope="row">Period</th>
                  <td>
                    {report.from.toISOString().slice(0, 10)} to{" "}
                    {new Date(report.to.getTime() - 1)
                      .toISOString()
                      .slice(0, 10)}{" "}
                    ({report.months} months)
                  </td>
                </tr>
                <tr>
                  <th scope="row">Active students</th>
                  <td>
                    {report.activeStudents} ({report.byType.STUDENT} students,{" "}
                    {report.byType.PRIVATE} private residents)
                  </td>
                </tr>
                <tr>
                  <th scope="row">Platform and support</th>
                  <td>
                    {report.activeStudents} ×{" "}
                    {money(report.rates.perStudentMonthlyMinor, currency)} ×{" "}
                    {report.months} months ={" "}
                    <strong>{money(report.platformMinor, currency)}</strong>
                  </td>
                </tr>
                <tr>
                  <th scope="row">Hosting</th>
                  <td>
                    {money(report.rates.hostingMonthlyMinor, currency)} ×{" "}
                    {report.months} months ={" "}
                    {money(report.hostingMinor, currency)}{" "}
                    <span className="muted">
                      (one fee for the whole deployment, not per property)
                    </span>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
          <a className="text-link" href={`/api/v1/billing?${query}`}>
            Download the resident list (CSV) ↗
          </a>
        </>
      )}
    </section>
  );
}
