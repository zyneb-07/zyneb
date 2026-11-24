/**
 * DSC (Digital Signature Certificate) signing stub.
 *
 * In production this would call a vendor SDK (e.g. eMudhra, NCrypted).
 * For now it computes a SHA‑256 hash of the PDF buffer and returns a
 * mock signed buffer together with metadata so that the API route can
 * be used without a real certificate.
 *
 * Interface:
 *   signPdf(buffer: Buffer, certInfo: { gstin: string; pan: string; certId: string })
 *     => Promise<{ signedBuffer: Buffer; metadata: { signatureHash: string; certSerial: string; timestamp: string; vendor: string } }>
 */
import { createHash } from 'crypto';
import type { Buffer } from 'node:buffer';

export interface DscCertInfo {
  gstin: string;
  pan: string;
  certId: string; // vendor‑specific identifier
}

export interface SignResult {
  signedBuffer: Buffer;
  metadata: {
    signatureHash: string;
    certSerial: string;
    timestamp: string;
    vendor: string;
  };
}

/**
 * Stub implementation – hashes the original PDF and returns a deterministic
 * "signed" copy (the same buffer) together with metadata.
 */
export async function signPdf(
  pdfBuffer: Buffer,
  certInfo: DscCertInfo
): Promise<SignResult> {
  const hash = createHash('sha256').update(pdfBuffer).digest('hex');
  const metadata = {
    signatureHash: hash,
    certSerial: certInfo.certId,
    timestamp: new Date().toISOString(),
    vendor: 'stub-eMudhra',
  };

  // In a real integration the buffer would be transformed (e.g. plugin‑based
  // signature). Here we just return the original buffer so the UI can display
  // / download the "signed" PDF.
  return { signedBuffer: pdfBuffer, metadata };
}