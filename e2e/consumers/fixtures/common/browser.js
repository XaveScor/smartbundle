import { readEsm } from "./esm.js";
import readCjs from "./cjs-dynamic.cjs";

Promise.all([readEsm(), readCjs()]).then(([esm, cjs]) => {
  document.querySelector("#result").textContent = JSON.stringify({ esm, cjs });
  document.querySelector("#result").dataset.ready = "true";
});
