import Link from "next/link"

export default function TrustPage() {
  return (
    <div className="max-w-7xl mx-auto p-6">
      <h1 className="text-3xl font-bold tracking-tighter text-gray-900">
        Trust Centre
      </h1>
      <p className="text-lg text-gray-600">
        Evidence-based security and compliance information for enterprise buyers
      </p>
      <nav className="grid grid-cols-2 gap-6 mb-8">
        <Link
          href="/trust/security-architecture"
          className="group flex items-center gap-2 rounded-md px-4 py-2 text-sm font-medium transition-colors hover:bg-gray-50"
        >
          Security Architecture
        </Link>
        <Link
          href="/trust/data-residency"
          className="group flex items-center gap-2 rounded-md px-4 py-2 text-sm font-medium transition-colors hover:bg-gray-50"
        >
          Data Residency
        </Link>
        <Link
          href="/trust/encryption"
          className="group flex items-center gap-2 rounded-md px-4 py-2 text-sm font-medium transition-colors hover:bg-gray-50"
        >
          Encryption
        </Link>
      </nav>
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="group border rounded-lg p-6 border-gray-200 hover:bg-gray-50 transition-colors">
          <h2 className="text-xl font-semibold text-gray-900 mb-3">Security Claims</h2>
          <ul className="space-y-3 text-sm text-gray-600">
            <li>
              <span className="font-medium">SOC 2 Type II</span>
              <span className="text-green-600">Certified</span>
            </li>
            <li>
              <span className="font-medium">Data Encryption</span>
              <span className="text-green-600">Certified</span>
            </li>
            <li>
              <span className="font-medium">Access Controls</span>
              <span className="text-green-600">Certified</span>
            </li>
            <li>
              <span className="font-medium">Subprocessors</span>
              <span className="text-gray-500">See list</span>
            </li>
          </ul>
        </div>
        <div className="group border rounded-lg p-6 border-gray-200 hover:bg-gray-50 transition-colors">
          <h2 className="text-xl font-semibold text-gray-900 mb-3">Data Residency</h2>
          <p className="text-sm text-gray-600">
            All customer data is stored in the customer&apos;s self-hosted deployment.
            Ledgerly does not host customer data or have access to it.
          </p>
        </div>
        <div className="group border rounded-lg p-6 border-gray-200 hover:bg-gray-50 transition-colors">
          <h2 className="text-xl font-semibold text-gray-900 mb-3">Certifications</h2>
          <p className="text-sm text-gray-600">
            Trust centre pages with owner and last-reviewed dates. Every claim links to
            evidence or is marked not certified.
          </p>
        </div>
      </div>
      <section className="mt-8 border-t border-gray-200 pt-8">
        <h2 className="text-xl font-semibold text-gray-900 mb-4">
          Questionnaire Library
        </h2>
        <p className="text-sm text-gray-600 mb-4">
          Consistent answers linked to evidence. Download the full procurement pack.
        </p>
        <div className="space-y-3">
          <div className="px-4 py-3 border rounded-md hover:bg-gray-50 transition-colors">
            <h3 className="font-medium text-sm text-gray-900">Security Questionnaire</h3>
            <p className="text-xs text-gray-500">40 questions covering network security, application security, and data protection</p>
          </div>
          <div className="px-4 py-3 border rounded-md hover:bg-gray-50 transition-colors">
            <h3 className="font-medium text-sm text-gray-900">Privacy Questionnaire</h3>
            <p className="text-xs text-gray-500">30 questions covering GDPR, DPDP, and data subject rights</p>
          </div>
        </div>
      </section>
      <section className="mt-8">
        <h2 className="text-xl font-semibold text-gray-900 mb-4">
          Gated Download - Full Procurement Pack
        </h2>
        <p className="text-sm text-gray-600 mb-4">
          Access-controlled and logged download for the complete trust centre pack.
        </p>
        <div className="bg-gray-50 rounded-lg p-6">
          <p className="text-sm text-gray-600">
            Access to the full procurement pack is restricted to verified enterprise buyers.
            Request access below or contact your Ledgerly representative.
          </p>
          <button
            className="w-full py-3 px-6 mt-4 bg-indigo-600 text-white rounded-md font-medium hover:bg-indigo-700 transition-colors"
          >
            Request Access
          </button>
        </div>
      </section>
    </div>
  )
}
