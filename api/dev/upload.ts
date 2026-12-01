import { handleApi } from '../../serverless-api.js';

export default async function handler(request: Request): Promise<Response> {
  return handleApi(request, 'dev/upload');
}
