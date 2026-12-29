const readCjs = require("./cjs-dynamic.cjs");
readCjs().then((result) => console.log("CONSUMER_RESULT:" + JSON.stringify(result)));
