import serverless from "serverless-http";

let expressHandler: ReturnType<typeof serverless> | undefined;

export const handler: ReturnType<typeof serverless> = async (event, context) => {
  process.env.NETLIFY_FUNCTION = "true";
  if (!process.env.NODE_ENV) process.env.NODE_ENV = "production";
  if (!process.env.TRUST_PROXY_HOPS) process.env.TRUST_PROXY_HOPS = "1";

  if (!expressHandler) {
    const { app } = await import("../../server/index.js");
    expressHandler = serverless(app, { basePath: "/.netlify/functions/api" });
  }
  return expressHandler(event, context);
};
