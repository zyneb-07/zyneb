export default function EncryptionPage() {
  return (
    <div className="max-w-2xl mx-auto p-6">
      <h1 className="text-2xl font-bold text-gray-900 mb-6">
        Encryption
      </h1>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-8">
        <div>
          <h2 className="font-medium text-gray-900 mb-2">At Rest</h2>
          <ul className="list-disc list-inside space-y-2 text-sm text-gray-600">
            <li>AES-256 encryption for all stored data</li>
            <li>Customer-managed keys (CMK) via KMS</li>
            <li>Automatic key rotation every 90 days</li>
            <li>Separate keys per tenant for isolation</li>
          </ul>
        </div>

        <div>
          <h2 className="font-medium text-gray-900 mb-2">In Transit</h2>
          <ul className="list-disc list-inside space-y-2 text-sm text-gray-600">
            <li>TLS 1.3+ for all connections</li>
            <li>HSTS preload enabled</li>
            <li>Perfect forward secrecy</li>
            <li>Certificate pinning for API endpoints</li>
          </ul>
        </div>
      </div>

      <div className="border-t border-gray-200 pt-6">
        <h3 className="font-medium text-gray-900 mb-3">Evidence</h3>
        <p className="text-xs text-gray-500">
          Encryption configurations and key management policies available 
          in the full procurement pack.
        </p>
      </div>
    </div>
  )
}