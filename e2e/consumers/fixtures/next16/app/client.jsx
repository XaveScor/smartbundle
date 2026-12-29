"use client";

import { useEffect, useState } from "react";
import { readEsm } from "../esm.js";
import readCjs from "../cjs-dynamic.cjs";

export default function ClientConsumer() {
  const [result, setResult] = useState(null);
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => setHydrated(true), []);
  return (
    <section>
      <button
        id="consume"
        disabled={!hydrated}
        onClick={async () => setResult({ esm: await readEsm(), cjs: await readCjs() })}
      >
        Consume generated exports
      </button>
      <pre id="result" data-ready={result ? "true" : "false"}>
        {result ? JSON.stringify(result) : "Waiting for browser interaction"}
      </pre>
    </section>
  );
}
