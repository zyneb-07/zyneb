import type { NextApiRequest, NextApiResponse } from 'next';

import { legacyRoute } from "@/lib/server/app-route-adapter";
import coaHandler from '@/lib/server/coa-hierarchy';


async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  return coaHandler(req, res);
}

export async function GET(request: Request) {
  return legacyRoute(handler, request);
}
export async function POST(request: Request) {
  return legacyRoute(handler, request);
}
