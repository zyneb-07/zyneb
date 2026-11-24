export default function SecurityArchitecturePage() {
  return (
    <div className="max-w-2xl mx-auto p-6">
      <h1 className="text-2xl font-bold text-gray-900 mb-6">
        Security Architecture
      </h1>

      <div className="space-y-4 text-sm text-gray-600">
        <div>
          <h2 className="font-medium text-gray-900 mb-2">Network Security</h2>
          <ul className="list-disc list-inside space-y-1">
            <li>VPC isolation with private subnets</li>
            <li>Security groups with least-privilege rules</li>
            <li>Web application firewall (WAF)</li>
            <li>DDoS protection</li>
          </ul>
        </div>

        <div>
          <h2 className="font-medium text-gray-900 mb-2">Application Security</h2>
          <ul className="list-disc list-inside space-y-1">
            <li>Input validation and sanitization</li>
            <li>CSRF protection</li>
            <li>HTTP security headers (HSTS, CSP, X-Frame-Options)</li>
            <li>Rate limiting per tenant</li>
          </ul>
        </div>

        <div>
          <h2 className="font-medium text-gray-900 mb-2">Data Protection</h2>
          <ul className="list-disc list-inside space-y-1">
            <li>Encryption at rest (AES-256)</li>
            <li>Encryption in transit (TLS 1.3+)</li>
            <li>Key management via KMS</li>
            <li>No third-party data sharing</li>
          </ul>
        </div>
      </div>

      <div className="mt-8 p-6 bg-gray-50 rounded-lg">
        <h3 className="font-medium text-gray-900 mb-3">Evidence</h3>
        <p className="text-xs text-gray-500">
          SOC 2 Type II report available in the full procurement pack. 
          <a href="/trust" className="text-indigo-600 underline">View trust centre</a>.
        </p>
      </div>
    </div>
  )
}