import { Router } from "express";
import { accountRouter } from "./routes/account.js";
import { adminRouter } from "./routes/admin.js";
import { authRouter } from "./routes/auth.js";
import { assistantRouter } from "./routes/assistant.js";
import { adminConsultationsRouter, consultationsRouter } from "./routes/consultations.js";
import { ideasRouter } from "./routes/ideas.js";
import { publicRouter } from "./routes/public.js";

export const apiRouter = Router();

apiRouter.get("/", (_request, response) => {
  response.json({ name: "Ideas to Parliament API", version: "0.1.0" });
});
apiRouter.use("/auth", authRouter);
apiRouter.use("/assistant", assistantRouter);
apiRouter.use("/ideas", ideasRouter);
apiRouter.use("/consultations", consultationsRouter);
apiRouter.use("/admin/consultations", adminConsultationsRouter);
apiRouter.use(publicRouter);
apiRouter.use("/admin", adminRouter);
apiRouter.use("/account", accountRouter);
