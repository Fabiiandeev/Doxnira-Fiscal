import assert from "node:assert/strict";
import test from "node:test";

import { healthRouter } from "../../src/routes/health.routes.js";

test("health.routes expõe um router do Express", () => {
  assert.ok(healthRouter);
  assert.equal(typeof healthRouter.handle, "function");
});

test("health.routes tem a rota GET / registrada", () => {
  const routes = [];
  healthRouter.stack.forEach((layer) => {
    if (layer.route) {
      routes.push(Object.keys(layer.route.methods).join(",").toUpperCase() + " " + layer.route.path);
    }
  });
  assert.ok(routes.some((r) => r === "GET /"), "rota GET / ausente: " + JSON.stringify(routes));
});
