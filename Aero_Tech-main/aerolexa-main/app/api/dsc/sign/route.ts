import type { NextApiRequest, NextApiResponse } from 'next';

import { ApiError, requireAuth } from '@/lib/auth/guard';
import { signatureCapability } from '@/lib/compliance/capability';
import { legacyRoute } from "@/lib/server/app-route-adapter";
import { signPdf } from '@/lib/server/dsc-signer';


async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  if (req.method !== 'POST') {
    return res.status(405).end();
  }

  // Expect multipart form‑data with fields: pdf (file), gstin, pan, certId
  const { pdf, gstin, pan, certId } = req.body as {
    pdf: { buffer: Buffer; name: string; mimetype: string };
    gstin: string;
    pan: string;
    certId: string;
  };

  if (!pdf || !gstin || !pan || !certId) {
    return res.status(400).json({ error: 'missing required fields (pdf, gstin, pan, certId)' });
  }

  // Ensure pdf.buffer exists; if the body came as a Base64 string we decode it here.
  let buffer: Buffer;
  if (typeof pdf === 'object' && pdf.buffer) {
    buffer = pdf.buffer;
  } else if (typeof pdf === 'string') {
    // assume base64
    buffer = Buffer.from(pdf, 'base64');
  } else {
    return res.status(400).json({ error: 'invalid pdf payload' });
  }

  try {
    await requireAuth();
    const { signedBuffer, metadata } = await signPdf(buffer, { gstin, pan, certId });
    const base64 = signedBuffer.toString('base64');
    return res.status(200).json({
      signedPdfBase64: base64,
      metadata,
      meta: { capability: signatureCapability(metadata.vendor) },
    });
  } catch (e: unknown) {
    if (e instanceof ApiError) return res.status(e.status).json({ error: e.message });
    console.error('DSC sign error', e);
    return res.status(500).json({ error: e instanceof Error ? e.message : 'Internal server error' });
  }
}

export async function POST(request: Request) {
  return legacyRoute(handler, request);
}
