import { organizationRouter } from "./routes/organization/route";
import { router } from "./trpc";

import { healthRouter } from "./routes/health/route";
import { authRouter } from "./routes/auth/route";
import { formRouter } from "./routes/form/route";
import { aiRouter } from "./routes/ai/route";
import { adminRouter } from "./routes/admin/route";
import { suiteRouter } from "./routes/suite/route";

export const serverRouter = router({
  health: healthRouter,
  auth: authRouter,
  form: formRouter,
  admin: adminRouter,
  organization: organizationRouter,
  ai: aiRouter,
  suite: suiteRouter,
});

export { createContext } from "./context";
export type ServerRouter = typeof serverRouter;
