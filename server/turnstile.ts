import { z } from "zod";
import { ApiError } from "./security.js";

const verificationResponse = z.object({
  success: z.boolean(),
  hostname: z.string().optional(),
});

export function getTurnstileConfig() {
  const siteKey = process.env.TURNSTILE_SITE_KEY?.trim() ?? "";
  const secretKey = process.env.TURNSTILE_SECRET_KEY?.trim() ?? "";
  return {
    siteKey: siteKey && secretKey ? siteKey : null,
    configured: Boolean(siteKey && secretKey),
    required: process.env.NODE_ENV === "production" || Boolean(siteKey && secretKey),
  };
}

export async function verifyTurnstile(token: string | undefined, remoteIp?: string) {
  const siteKey = process.env.TURNSTILE_SITE_KEY?.trim();
  const secretKey = process.env.TURNSTILE_SECRET_KEY?.trim();
  if (!siteKey || !secretKey) {
    if (process.env.NODE_ENV !== "production") return;
    throw new ApiError(503, "captcha_unavailable", "Security verification is not configured.");
  }
  if (!token) {
    throw new ApiError(400, "captcha_required", "Complete the security check and try again.");
  }

  const form = new URLSearchParams({ secret: secretKey, response: token });
  if (remoteIp) form.set("remoteip", remoteIp);

  let response: Response;
  try {
    response = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      body: form,
      signal: AbortSignal.timeout(8_000),
    });
  } catch (error) {
    if (error instanceof TypeError || (error instanceof DOMException && error.name === "TimeoutError")) {
      throw new ApiError(503, "captcha_service_unavailable", "Security verification is temporarily unavailable.");
    }
    throw error;
  }
  if (!response.ok) {
    throw new ApiError(503, "captcha_service_unavailable", "Security verification is temporarily unavailable.");
  }

  let result: z.infer<typeof verificationResponse>;
  try {
    result = verificationResponse.parse(await response.json());
  } catch (error) {
    if (error instanceof z.ZodError || error instanceof SyntaxError || error instanceof TypeError) {
      throw new ApiError(503, "captcha_response_invalid", "Security verification could not be completed.");
    }
    throw error;
  }
  if (!result.success) {
    throw new ApiError(400, "captcha_invalid", "Security check failed. Please try again.");
  }

  if (process.env.NODE_ENV === "production") {
    const appOrigin = process.env.APP_ORIGIN;
    if (!appOrigin || !result.hostname) {
      throw new ApiError(503, "captcha_configuration_invalid", "Security verification is not configured correctly.");
    }
    let expectedHostname: string;
    try {
      expectedHostname = new URL(appOrigin).hostname;
    } catch (error) {
      if (error instanceof TypeError) {
        throw new ApiError(503, "captcha_configuration_invalid", "Security verification is not configured correctly.");
      }
      throw error;
    }
    if (result.hostname !== expectedHostname) {
      throw new ApiError(400, "captcha_hostname_invalid", "Security check failed. Please try again.");
    }
  }
}
