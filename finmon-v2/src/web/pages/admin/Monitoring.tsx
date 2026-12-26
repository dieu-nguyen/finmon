import { useEffect, useState } from "react";
import { Button, Panel } from "../../design-system";

type JobRun = {
  id: number;
  job: string;
  status: string;
  message: string;
  startedAt: string;
};

export function AdminMonitoring() {
  const [rows, setRows] = useState<JobRun[]>([]);

  useEffect(() => {
    fetch("/api/admin/jobs", { credentials: "include" })
      .then((r) => r.json())
      .then(setRows)
      .catch(() => setRows([]));
  }, []);

  return (
    <div className="page">
      <h1 className="page-title">Job monitoring</h1>
      <Panel>
        <table className="terminal-table" style={{ width: "100%" }}>
          <thead>
            <tr>
              <th>Job</th>
              <th>Status</th>
              <th>Message</th>
              <th>Started</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id}>
                <td>{row.job}</td>
                <td>{row.status}</td>
                <td>{row.message}</td>
                <td>{row.startedAt}</td>
                <td>
                  <Button
                    type="button"
                    onClick={() =>
                      fetch("/api/admin/jobs/retry", {
                        method: "POST",
                        credentials: "include",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({ job: row.job, run_id: row.id }),
                      })
                    }
                  >
                    Retry
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Panel>
    </div>
  );
}