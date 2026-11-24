export default function DataResidencyPage() {
  return (
    <div className="max-w-2xl mx-auto p-6">
      <h1 className="text-2xl font-bold text-gray-900 mb-6">
        Data Residency
      </h1>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-8">
        <div>
          <h2 className="font-medium text-gray-900 mb-2">Regions</h2>
          <ul className="list-disc list-inside space-y-2 text-sm text-gray-600">
            <li>India (primary deployment region)</li>
            <li>EU (GDPR-compliant infrastructure)</li>
            <li>Optional regional deployments per customer</li>
          </ul>
        </div>

        <div>
          <h2 className="font-medium text-gray-900 mb-2">Residency Controls</h2>
          <ul className="list-disc list-inside space-y-2 text-sm text-gray-600">
            <li>Customer controls data region at workspace creation</li>
            <li>No cross-region data replication without explicit consent</li>
            <li>All backups region-locked to primary deployment</li>
            <li>Region cannot be changed after initial setup</li>
          </ul>
        </div>
      </div>

      <div className="border-t border-gray-200 pt-6">
        <h3 className="font-medium text-gray-900 mb-3">Evidence</h3>
        <p className="text-xs text-gray-500">
          Data residency confirmed via deployment architecture diagrams. 
          Full details in the procurement pack download.
        </p>
      </div>
    </div>
  )
}