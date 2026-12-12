import { isIP } from "node:net";
import { ipKeyGenerator } from "express-rate-limit";

type ClientRequest = {
  ip?: string;
  get(name: string): string | undefined;
};

export function getClientRateLimitKey(request: ClientRequest) {
  const netlifyIp = request.get("x-nf-client-connection-ip");
  const clientIp = netlifyIp && isIP(netlifyIp) ? netlifyIp : request.ip;
  if (!clientIp || !isIP(clientIp)) {
    throw new Error("Unable to determine a valid client IP for API rate limiting.");
  }
  return ipKeyGenerator(clientIp);
}
