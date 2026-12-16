import"./chunk-SBRLHIXV.js";var r=/\b(?:fine|all good|all ok|ok|okay|healthy|normal|no problems?|nothing wrong|looks good)\b/i;function l(o,n,t){return{kind:"say",text:[o.filter(e=>!r.test(e)).map(e=>e.replace(/\bNaN\b/g,"not measured yet")).join(`
`),n].filter(Boolean).join(`

`),measured:!0,lead:"Still checking: some figures are not measured yet.",...t?{offer:t}:{}}}export{l as notFine};
