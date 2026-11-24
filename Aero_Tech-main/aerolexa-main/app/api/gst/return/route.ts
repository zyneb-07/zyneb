import type { NextApiRequest, NextApiResponse } from 'next';
import { z } from 'zod';

import { legacyRoute } from "@/lib/server/app-route-adapter";
import { generateGstReturn } from '@/lib/server/gst-return-generator';


const bodySchema = z.object({
  workspaceId: z.string(),
  period: z.string().regex(/^\d{4}-\d{2}$/, 'period must be yyyy-mm'),
  formType: z.enum(['gstr1', 'gstr3b']),
});

async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'POST only' });
  }

  const result = bodySchema.safeParse(req.body);
  if (!result.success) {
    return res.status(400).json({ error: result.error.format() });
  }

  const { workspaceId, period, formType } = result.data;

  try {
    const payload = await generateGstReturn({ workspaceId, period, formType });
    return res.status(200).json(payload);
  } catch (e: any) {
    console.error('GST return generation error', e);
    return res.status(500).json({ error: e.message });
  }
}

export async function POST(request: Request) {
  return legacyRoute(handler, request);
}
