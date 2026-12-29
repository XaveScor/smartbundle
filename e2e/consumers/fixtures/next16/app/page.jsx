import ClientConsumer from "./client.jsx";
import { readEsm } from "../esm.js";
import readCjs from "../cjs-dynamic.cjs";

export const dynamic = "force-dynamic";

export default async function Page() {
  const server = { esm: await readEsm(), cjs: await readCjs() };
  return (
    <main>
      <pre id="server-result">{JSON.stringify(server)}</pre>
      <ClientConsumer />
    </main>
  );
}
