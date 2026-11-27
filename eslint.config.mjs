import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

export default [
  { ignores: [".next/**", ".next-*/**", "node_modules/**", "playwright-report/**", "test-results/**", "next-env.d.ts", "demo/**"] },
  ...nextVitals,
  ...nextTs,
  {
    rules: {
      "@typescript-eslint/no-explicit-any": "off",
      // Regras novas do eslint-plugin-react-hooks 7 (React Compiler), trazidas pelo Next 16. O código existente
      // funciona, mas usa padrões que elas desaconselham (ex.: setState em efeito ao abrir um modal).
      // Ficam como aviso até a refatoração dedicada; ver README → Limitações.
      "react-hooks/set-state-in-effect": "warn",
      "react-hooks/refs": "warn",
      "react-hooks/purity": "warn",
      "react-hooks/use-memo": "warn",
      "react-hooks/preserve-manual-memoization": "warn",
    },
  },
];
