declare module "virtual:routes" {
  import type { ComponentType } from "react";
  export const routes: { pattern: string; layout: "mockup" | "publico"; Page: ComponentType }[];
}
