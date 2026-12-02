import { DurableObject } from "cloudflare:workers";
import { initializePool, updatePool } from "./match-pool.mjs";

export { default } from "./handler.mjs";

export class MatchPool extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    initializePool(ctx.storage.sql);
  }

  exchange(input) {
    return this.ctx.storage.transactionSync(() => updatePool(this.ctx.storage.sql, input, Date.now()));
  }
}
