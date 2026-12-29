import { readEsm } from "./esm.js";
readEsm().then((result) => console.log("CONSUMER_RESULT:" + JSON.stringify(result)));
