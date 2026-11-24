import { useEffect, useState } from "react"

import { getStatusPageData } from "./route"

interface ComponentStatus {
  id: string
  name: string
  status: "operational" | "degraded" | "partial_outage" | "major_outage" | "unknown"
  lastChecked: string
  details?: string
}

interface Incident {
  id: string
  title: string
  severity: "sev1" | "sev2" | "sev3" | "sev4"
  status: "identified" | "investigating" | "monitoring" | "resolved"
  startedAt: string
  resolvedAt?: string
}

export default function StatusPage() {
  const [componentStatus, setComponentStatus] = useState<ComponentStatus[]>([])
  const [incidents, setIncidents] = useState<Incident[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    fetch("/api/status")
      .then((res) => res.json())
      .then((data) => {
        setComponentStatus(
          data.components.map((c: any) => ({
            id: c.id,
            name: c.name,
            status: c.status,
            lastChecked: c.lastChecked.toLocaleString(),
            details: c.details,
          }))
        )
        setIncidents(data.incidents.map((i: any) => ({
          id: i.id,
          title: i.title,
          severity: i.severity,
          status: i.status,
          startedAt: i.startedAt.toLocaleString(),
          resolvedAt: i.resolvedAt?.toLocaleString(),
        })))
        setLoading(false)
      })
      .catch((err) => {
        console.error("Failed to fetch status:", err)
        setLoading(false)
      })
  }, [])

  if (loading) {
    return (
      <div className="min-h-screen p-8">
        <div className="text-center">
          <div className="spinner animate-spin w-16 h-16 mx-auto mb-4"></div>
          <h1>Loading Status...</h1>
          <p>Fetching real-time component health data</p>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <nav className="bg-white border-b border-gray-200">
        <div className="max-w-7xl mx-auto px-6 py-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <svg
                className="h-6 w-6 text-green-500"
                viewBox="0 0 24 24"
                fill="currentColor"
              >
                <path d="M12 2L2 7l10 5 10-5-10-5z" />
              </svg>
              <span className="text-xl font-semibold">Ledgerly Status</span>
            </div>
            <a
              href="https://status.ledgerly.example.com/updates"
              className="text-sm text-gray-600 hover:text-gray-800"
              target="_blank"
              rel="noopener noreferrer"
            >
              View Updates
            </a>
          </div>
        </div>
      </nav>

      <main className="max-w-7xl mx-auto px-6 py-8">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 mb-8">
          {/* Status Summary Cards */}
          <div className="space-y-4">
            <div>
              <h2 className="text-sm font-medium text-gray-500 uppercase tracking-wider">
                Component Health
              </h2>
              <div className="grid grid-cols-3 gap-2">
                {componentStatus.map((comp) => (
                  <div
                    key={comp.id}
                    className={`p-3 rounded border ${
                      comp.status === "operational"
                        ? "bg-green-100 text-green-800"
                        : comp.status === "degraded"
                        ? "bg-yellow-100 text-yellow-800"
                        : comp.status === "partial_outage"
                        ? "bg-orange-100 text-orange-800"
                        : "bg-red-100 text-red-800"
                    }`}
                  >
                    <div className="text-xs font-medium">{comp.name}</div>
                    <div className="text-lg font-bold">{comp.status}</div>
                  </div>
                ))}
              </div>
            </div>

            <div>
              <h2 className="text-sm font-medium text-gray-500 uppercase tracking-wider">
                Active Incidents
              </h2>
              {incidents.length === 0 && (
                <p className="text-sm text-gray-500">No active incidents</p>
              )}
              <ul className="space-y-2 text-sm">
                {incidents.map((incident) => (
                  <li
                    key={incident.id}
                    className={`flex items-start gap-3 ${
                      incident.severity === "sev1"
                        ? "text-red-600"
                        : incident.severity === "sev2"
                        ? "text-orange-600"
                        : incident.severity === "sev3"
                        ? "text-yellow-600"
                        : "text-green-600"
                    }`}
                  >
                    <svg
                      className="h-4 w-4 mt-1"
                      viewBox="0 0 24 24"
                      fill="currentColor"
                    >
                      <path d="M12 2L2 7l10 5 10-5-10-5z" />
                    </svg>
                    <div>
                      <div className="font-medium">{incident.title}</div>
                      <div className="text-xs text-gray-500">
                        {incident.severity}: {incident.status}
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>

        {/* Components Detail Section */}
        <div className="mt-8">
          <h2 className="text-sm font-medium text-gray-500 uppercase tracking-wider mb-4">
            Component Details
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {componentStatus.map((comp) => (
              <div
                key={comp.id}
                className={`p-4 rounded border border-gray-200 ${comp.status === "operational" ? "bg-white" : "bg-gray-50"} transition-colors`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-sm font-medium">{comp.name}</span>
                  <span
                    className={`text-xs font-bold ${
                      comp.status === "operational"
                        ? "text-green-600"
                        : comp.status === "degraded"
                        ? "text-yellow-600"
                        : comp.status === "partial_outage"
                        ? "text-orange-600"
                        : "text-red-600"
                    }`}
                  >
                    {comp.status}
                  </span>
                </div>
                <p className="text-xs text-gray-500 mt-1">Last checked: {comp.lastChecked}</p>
                {comp.details && (
                  <p className="text-xs text-gray-500 mt-1">{comp.details}</p>
                )}
              </div>
            ))}
          </div>
        </div>
      </main>

      <footer className="bg-white border-t border-gray-200 pt-6">
        <div className="max-w-7xl mx-auto px-6 py-4">
          <p className="text-sm text-gray-500">
            Last updated:{" "}
            <span id="last-updated">{new Date().toLocaleString()}</span>
          </p>
          <p className="text-xs text-gray-400">
            {" "}
            {" "}
            {" "}
          </p>
        </div>
      </footer>
    </div>
  )
}