// The standalone Node worker is server-only. Select the package's server export
// without changing React's conditions for transitive Next.js imports.
import { registerHooks } from "node:module";
registerHooks({
  resolve(specifier, context, next) {
    return next(
      specifier,
      specifier === "server-only"
        ? { ...context, conditions: [...context.conditions, "react-server"] }
        : context,
    );
  },
});
