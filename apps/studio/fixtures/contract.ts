import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { ComponentSpecSchema, type TokenTree } from "@dvl/core";
import type { Contract } from "../src/core/types.js";

/** A snapshot of the dvl-demo design system, so tests never touch the network. */
export function demoContract(): Contract {
  const root = execFileSync("git", ["rev-parse", "--show-toplevel"], { encoding: "utf-8" }).trim();
  const dir = join(root, "apps", "studio", "fixtures", "contract");
  const specs = readdirSync(join(dir, "components"))
    .sort()
    .map((id) => ComponentSpecSchema.parse(JSON.parse(readFileSync(join(dir, "components", id, "spec.json"), "utf-8"))));
  const tokens = JSON.parse(readFileSync(join(dir, "tokens", "tokens.json"), "utf-8")) as TokenTree;
  return { specs, tokens, ref: "fixture" };
}
